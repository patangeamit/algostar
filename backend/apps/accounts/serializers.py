from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer


class RegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={"input_type": "password"},
    )

    class Meta:
        model = get_user_model()
        fields = ("id", "email", "password", "theme")
        read_only_fields = ("id", "theme")

    def validate_email(self, value):
        value = value.strip().lower()
        if get_user_model().objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate(self, attrs):
        user_model = get_user_model()
        candidate_user = user_model(email=attrs.get("email", ""))
        try:
            password_validation.validate_password(attrs["password"], user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs

    def create(self, validated_data):
        return get_user_model().objects.create_user(**validated_data)


class EmailTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        email = attrs.get(self.username_field)
        if isinstance(email, str):
            attrs[self.username_field] = email.strip().lower()
        return super().validate(attrs)


class GoogleLoginSerializer(serializers.Serializer):
    id_token = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
    )


class UserProfileSerializer(serializers.ModelSerializer):
    is_premium = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = ("id", "email", "theme", "is_premium", "premium_until", "is_staff")
        read_only_fields = ("id", "email", "is_premium", "premium_until", "is_staff")

    def get_is_premium(self, user):
        return user.has_active_premium


class AdminUserSummarySerializer(serializers.ModelSerializer):
    is_premium = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = (
            "id",
            "email",
            "is_premium",
            "premium_until",
            "is_staff",
            "is_active",
            "date_joined",
        )
        read_only_fields = fields

    def get_is_premium(self, user):
        return user.has_active_premium


class AdminSetPremiumSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(required=False, min_value=1)
    email = serializers.EmailField(required=False)
    is_premium = serializers.BooleanField(default=True)
    days = serializers.IntegerField(required=False, min_value=1, max_value=3650, allow_null=True)
    premium_until = serializers.DateTimeField(required=False, allow_null=True)

    def validate(self, attrs):
        user_id = attrs.get("user_id")
        email = attrs.get("email")
        if user_id is None and not email:
            raise serializers.ValidationError("Provide either 'user_id' or 'email'.")
        if user_id is not None and email:
            raise serializers.ValidationError("Provide only one of 'user_id' or 'email'.")

        if attrs.get("days") is not None and attrs.get("premium_until") is not None:
            raise serializers.ValidationError(
                "Provide either 'days' or 'premium_until', not both."
            )

        user_model = get_user_model()
        if user_id is not None:
            target = user_model.objects.filter(id=user_id).first()
        else:
            normalized_email = email.strip().lower()
            target = user_model.objects.filter(email__iexact=normalized_email).first()

        if target is None:
            raise serializers.ValidationError("Target user not found.")

        attrs["target_user"] = target
        return attrs
