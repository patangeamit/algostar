from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from google.auth import exceptions as google_exceptions
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .serializers import (
    AdminSetPremiumSerializer,
    AdminUserSummarySerializer,
    GoogleLoginSerializer,
    RegistrationSerializer,
    UserProfileSerializer,
)
from .services import set_user_premium


class RegistrationView(generics.CreateAPIView):
    permission_classes = (AllowAny,)
    serializer_class = RegistrationSerializer


class GoogleLoginView(APIView):
    permission_classes = (AllowAny,)

    def post(self, request):
        if not settings.GOOGLE_CLIENT_ID:
            return Response(
                {"detail": "Google sign-in is not configured."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = GoogleLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_token = serializer.validated_data["id_token"]

        try:
            idinfo = google_id_token.verify_oauth2_token(
                raw_token,
                google_requests.Request(),
                settings.GOOGLE_CLIENT_ID,
            )
        except google_exceptions.TransportError:
            return Response(
                {"detail": "Unable to reach Google verification service."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except (ValueError, google_exceptions.GoogleAuthError):
            return Response(
                {"detail": "Invalid Google ID token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if idinfo.get("email_verified") is not True:
            return Response(
                {"detail": "Google account email must be verified."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        email = str(idinfo.get("email") or "").strip().lower()
        if not email:
            return Response(
                {"detail": "Google account did not provide an email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        first_name = str(idinfo.get("given_name") or "").strip()[:150]
        last_name = str(idinfo.get("family_name") or "").strip()[:150]

        user_model = get_user_model()
        with transaction.atomic():
            user = user_model.objects.filter(email__iexact=email).first()
            if user is None:
                user = user_model(
                    email=email,
                    first_name=first_name,
                    last_name=last_name,
                )
                user.set_unusable_password()
                user.save()
            else:
                if not user.is_active:
                    return Response(
                        {"detail": "User account is disabled."},
                        status=status.HTTP_401_UNAUTHORIZED,
                    )
                update_fields = []
                if not user.first_name and first_name:
                    user.first_name = first_name
                    update_fields.append("first_name")
                if not user.last_name and last_name:
                    user.last_name = last_name
                    update_fields.append("last_name")
                if update_fields:
                    user.save(update_fields=update_fields)

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "email": user.email,
            },
            status=status.HTTP_200_OK,
        )


class CurrentUserView(generics.RetrieveUpdateAPIView):
    permission_classes = (IsAuthenticated,)
    serializer_class = UserProfileSerializer
    http_method_names = ("get", "patch", "head", "options")

    def get_object(self):
        return self.request.user


class AdminUserListView(generics.ListAPIView):
    permission_classes = (IsAuthenticated, IsAdminUser)
    serializer_class = AdminUserSummarySerializer

    def get_queryset(self):
        queryset = get_user_model().objects.order_by("email")
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(email__icontains=search)
        return queryset[:50]


class AdminSetPremiumView(APIView):
    permission_classes = (IsAuthenticated, IsAdminUser)

    def post(self, request):
        serializer = AdminSetPremiumSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target_user = serializer.validated_data["target_user"]
        updated_user = set_user_premium(
            target_user,
            is_premium=serializer.validated_data["is_premium"],
            days=serializer.validated_data.get("days"),
            premium_until=serializer.validated_data.get("premium_until"),
        )
        return Response(
            AdminUserSummarySerializer(updated_user).data,
            status=status.HTTP_200_OK,
        )
