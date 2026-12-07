from django.contrib.auth import get_user_model
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import (
    AdminSetPremiumSerializer,
    AdminUserSummarySerializer,
    RegistrationSerializer,
    UserProfileSerializer,
)
from .services import set_user_premium


class RegistrationView(generics.CreateAPIView):
    permission_classes = (AllowAny,)
    serializer_class = RegistrationSerializer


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
