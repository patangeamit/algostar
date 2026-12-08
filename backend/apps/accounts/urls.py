from django.urls import path

from .views import (
    AdminSetPremiumView,
    AdminUserListView,
    CurrentUserView,
    GoogleLoginView,
    RegistrationView,
)

urlpatterns = [
    path("register/", RegistrationView.as_view(), name="register"),
    path("google/", GoogleLoginView.as_view(), name="google-login"),
    path("me/", CurrentUserView.as_view(), name="account-me"),
    path("admin/users/", AdminUserListView.as_view(), name="admin-users-list"),
    path("admin/users/premium/", AdminSetPremiumView.as_view(), name="admin-users-premium"),
]
