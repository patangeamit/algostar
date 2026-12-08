import importlib
from datetime import timedelta
from unittest.mock import patch

import config.urls as root_urls
import pytest
from apps.accounts.models import User
from apps.problems.models import Problem
from apps.submissions.models import Submission
from common.enums import ProgrammingLanguage, ThemePreference
from django.core.management import call_command
from django.test import override_settings
from django.urls import clear_url_caches, reverse
from django.utils import timezone
from google.auth import exceptions as google_exceptions
from rest_framework.test import APIClient


@pytest.fixture
def user(db):
    return User.objects.create_user(
        email="jwt@example.com",
        password="valid-strong-pass-349!",
    )


@pytest.fixture
def api_client():
    return APIClient()


@pytest.mark.django_db
def test_register_user_normalizes_email_and_hashes_password(api_client):
    password = "valid-strong-pass-349!"
    response = api_client.post(
        reverse("register"),
        {"email": "New.User@example.com", "password": password},
        format="json",
    )

    assert response.status_code == 201
    assert response.data["email"] == "new.user@example.com"
    assert response.data["theme"] == ThemePreference.DARK
    assert "password" not in response.data

    created_user = User.objects.get(email="new.user@example.com")
    assert created_user.theme == ThemePreference.DARK
    assert created_user.check_password(password)
    assert created_user.password != password


@pytest.mark.django_db
def test_registration_rejects_duplicate_email_case_insensitively(api_client, user):
    response = api_client.post(
        reverse("register"),
        {"email": "JWT@EXAMPLE.COM", "password": "another-strong-pass-349!"},
        format="json",
    )

    assert response.status_code == 400
    assert User.objects.count() == 1


@pytest.mark.django_db
@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": "valid-strong-pass-349!"},
        {"email": "new@example.com", "password": "password"},
        {"email": "newuser@example.com", "password": "newuser@example.com"},
        {"email": "new@example.com"},
    ],
)
def test_registration_rejects_invalid_details(api_client, payload):
    response = api_client.post(reverse("register"), payload, format="json")

    assert response.status_code == 400
    assert not User.objects.exists()


@pytest.mark.django_db
def test_registration_rejects_password_similar_to_email(api_client):
    response = api_client.post(
        reverse("register"),
        {"email": "algostar.user@example.com", "password": "algostar.user"},
        format="json",
    )

    assert response.status_code == 400
    assert not User.objects.exists()


@pytest.mark.django_db
def test_login_returns_access_and_refresh_tokens(api_client, user):
    response = api_client.post(
        reverse("token_obtain_pair"),
        {"email": user.email, "password": "valid-strong-pass-349!"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["access"]
    assert response.data["refresh"]


@pytest.mark.django_db
def test_login_normalizes_email_case_and_whitespace(api_client, user):
    response = api_client.post(
        reverse("token_obtain_pair"),
        {"email": "  JWT@EXAMPLE.COM ", "password": "valid-strong-pass-349!"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["access"]
    assert response.data["refresh"]


@pytest.mark.django_db
@pytest.mark.parametrize(
    "credentials",
    [
        {"email": "jwt@example.com", "password": "incorrect-password"},
        {"email": "unknown@example.com", "password": "valid-strong-pass-349!"},
    ],
)
def test_login_rejects_invalid_credentials(api_client, user, credentials):
    response = api_client.post(
        reverse("token_obtain_pair"),
        credentials,
        format="json",
    )

    assert response.status_code == 401


@pytest.mark.django_db
def test_refresh_returns_a_new_access_token(api_client, user):
    login_response = api_client.post(
        reverse("token_obtain_pair"),
        {"email": user.email, "password": "valid-strong-pass-349!"},
        format="json",
    )

    response = api_client.post(
        reverse("token_refresh"),
        {"refresh": login_response.data["refresh"]},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["access"]


def test_refresh_rejects_invalid_token(api_client):
    response = api_client.post(
        reverse("token_refresh"),
        {"refresh": "not-a-valid-token"},
        format="json",
    )

    assert response.status_code == 401


@pytest.mark.django_db
def test_submission_endpoints_require_authentication(api_client):
    create_response = api_client.post(
        reverse("submission-create"),
        {},
        format="json",
    )
    history_response = api_client.get(reverse("submission-create"))
    detail_response = api_client.get(
        reverse(
            "submission-detail",
            kwargs={"submission_id": "00000000-0000-0000-0000-000000000001"},
        )
    )

    assert create_response.status_code == 401
    assert history_response.status_code == 401
    assert detail_response.status_code == 401


@pytest.mark.django_db
def test_access_token_authenticates_submission_creation(api_client, user):
    problem = Problem.objects.create(
        title="JWT Problem",
        slug="jwt-problem",
        description="A published problem for the JWT submission test.",
        difficulty="EASY",
        is_published=True,
    )
    login_response = api_client.post(
        reverse("token_obtain_pair"),
        {"email": user.email, "password": "valid-strong-pass-349!"},
        format="json",
    )
    api_client.credentials(
        HTTP_AUTHORIZATION=f"Bearer {login_response.data['access']}"
    )

    with patch("apps.submissions.views.publish_submission"):
        response = api_client.post(
            reverse("submission-create"),
            {
                "problem_id": problem.id,
                "language": ProgrammingLanguage.PYTHON,
                "code": "print('authenticated')",
            },
            format="json",
        )

    assert response.status_code == 202
    assert Submission.objects.get(id=response.data["id"]).user == user


@pytest.mark.django_db
def test_account_me_requires_authentication(api_client):
    get_res = api_client.get(reverse("account-me"))
    patch_res = api_client.patch(
        reverse("account-me"),
        {"theme": ThemePreference.LIGHT},
        format="json",
    )

    assert get_res.status_code == 401
    assert patch_res.status_code == 401


@pytest.mark.django_db
def test_account_me_returns_and_persists_user_theme(api_client, user):
    api_client.force_authenticate(user=user)

    get_res = api_client.get(reverse("account-me"))
    assert get_res.status_code == 200
    assert get_res.data == {
        "id": user.id,
        "email": user.email,
        "theme": ThemePreference.DARK,
        "is_premium": False,
        "premium_until": None,
        "is_staff": False,
    }

    patch_light = api_client.patch(
        reverse("account-me"),
        {"theme": ThemePreference.LIGHT, "email": "hijack@example.com", "is_premium": True},
        format="json",
    )
    assert patch_light.status_code == 200
    assert patch_light.data["theme"] == ThemePreference.LIGHT
    assert patch_light.data["email"] == user.email
    assert patch_light.data["is_premium"] is False

    user.refresh_from_db()
    assert user.theme == ThemePreference.LIGHT
    assert user.email == "jwt@example.com"

    patch_dark = api_client.patch(
        reverse("account-me"),
        {"theme": ThemePreference.DARK},
        format="json",
    )
    assert patch_dark.status_code == 200
    user.refresh_from_db()
    assert user.theme == ThemePreference.DARK


@pytest.mark.django_db
def test_user_has_active_premium_and_set_premium_command(user):
    assert user.has_active_premium is False

    call_command("set_premium", user.email, days=30)
    user.refresh_from_db()
    assert user.has_active_premium is True

    # Expired premium_until revokes active access
    user.premium_until = timezone.now() - timedelta(minutes=5)
    user.save(update_fields=["premium_until"])
    assert user.has_active_premium is False

    call_command("set_premium", user.email, revoke=True)
    user.refresh_from_db()
    assert user.is_premium is False
    assert user.has_active_premium is False


@pytest.mark.django_db
@pytest.mark.parametrize("bad_theme", ["neon", "", None])
def test_account_me_rejects_invalid_theme(api_client, user, bad_theme):
    api_client.force_authenticate(user=user)

    res = api_client.patch(
        reverse("account-me"),
        {"theme": bad_theme},
        format="json",
    )

    assert res.status_code == 400
    assert "theme" in res.data
    user.refresh_from_db()
    assert user.theme == ThemePreference.DARK


@pytest.mark.django_db
def test_admin_premium_endpoints_require_staff_and_manage_user_access(api_client, user):
    unauth_list = api_client.get(reverse("admin-users-list"))
    unauth_post = api_client.post(
        reverse("admin-users-premium"),
        {"email": user.email, "is_premium": True},
        format="json",
    )
    assert unauth_list.status_code == 401
    assert unauth_post.status_code == 401

    member_client = APIClient()
    member_client.force_authenticate(user=user)
    assert member_client.get(reverse("admin-users-list")).status_code == 403
    assert (
        member_client.post(
            reverse("admin-users-premium"),
            {"email": user.email, "is_premium": True},
            format="json",
        ).status_code
        == 403
    )

    admin = User.objects.create_superuser(
        email="admin@example.com",
        password="valid-strong-pass-349!",
    )
    admin_client = APIClient()
    admin_client.force_authenticate(user=admin)

    filtered = admin_client.get(reverse("admin-users-list"), {"search": "jwt@"})
    assert filtered.status_code == 200
    assert [row["email"] for row in filtered.data] == ["jwt@example.com"]
    assert filtered.data[0]["is_premium"] is False

    # Grant 30-day Pro via email
    grant_timed = admin_client.post(
        reverse("admin-users-premium"),
        {"email": "  JWT@example.com ", "is_premium": True, "days": 30},
        format="json",
    )
    assert grant_timed.status_code == 200
    assert grant_timed.data["is_premium"] is True
    assert grant_timed.data["premium_until"] is not None
    user.refresh_from_db()
    assert user.has_active_premium is True

    # Grant lifetime Pro via user_id
    grant_lifetime = admin_client.post(
        reverse("admin-users-premium"),
        {"user_id": user.id, "is_premium": True},
        format="json",
    )
    assert grant_lifetime.status_code == 200
    assert grant_lifetime.data["is_premium"] is True
    assert grant_lifetime.data["premium_until"] is None

    # Revoke Pro
    revoked = admin_client.post(
        reverse("admin-users-premium"),
        {"email": user.email, "is_premium": False},
        format="json",
    )
    assert revoked.status_code == 200
    assert revoked.data["is_premium"] is False
    user.refresh_from_db()
    assert user.is_premium is False
    assert user.has_active_premium is False

    bad_payload = admin_client.post(
        reverse("admin-users-premium"),
        {"is_premium": True},
        format="json",
    )
    assert bad_payload.status_code == 400


@pytest.mark.django_db
def test_disable_dsa_features_hides_problems_and_submissions_routes(api_client, user):
    api_client.force_authenticate(user=user)

    with override_settings(ENABLE_DSA_FEATURES=False):
        clear_url_caches()
        importlib.reload(root_urls)
        try:
            assert api_client.get("/api/problems/").status_code == 404
            assert api_client.get("/api/submissions/").status_code == 404
            assert api_client.get("/api/system-design/").status_code == 200
            assert api_client.get("/api/accounts/me/").status_code == 200
        finally:
            clear_url_caches()

    importlib.reload(root_urls)


@pytest.mark.django_db
def test_google_login_requires_google_client_id(api_client):
    with override_settings(GOOGLE_CLIENT_ID=""):
        res = api_client.post(
            reverse("google-login"),
            {"id_token": "some-token"},
            format="json",
        )
    assert res.status_code == 503


@pytest.mark.django_db
def test_google_login_creates_and_links_users_with_unusable_password(api_client, user):
    url = reverse("google-login")

    with override_settings(GOOGLE_CLIENT_ID="test-google-client-id.apps.googleusercontent.com"):
        # Invalid token or issuer -> 401
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            side_effect=ValueError("Bad signature"),
        ):
            bad_res = api_client.post(url, {"id_token": "bad"}, format="json")
        assert bad_res.status_code == 401

        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            side_effect=google_exceptions.GoogleAuthError("Wrong issuer"),
        ):
            issuer_res = api_client.post(url, {"id_token": "bad-iss"}, format="json")
        assert issuer_res.status_code == 401

        # Transport error -> 503
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            side_effect=google_exceptions.TransportError("Cert fetch failed"),
        ):
            transport_res = api_client.post(url, {"id_token": "tok"}, format="json")
        assert transport_res.status_code == 503

        # Unverified email -> 401
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            return_value={"email": "unverified@example.com", "email_verified": False},
        ):
            unverified_res = api_client.post(url, {"id_token": "tok"}, format="json")
        assert unverified_res.status_code == 401
        assert not User.objects.filter(email="unverified@example.com").exists()

        # Brand new verified Google user -> creates user with unusable password + JWTs
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            return_value={
                "email": "Google.User@Gmail.com",
                "email_verified": True,
                "given_name": "Ada",
                "family_name": "Lovelace",
            },
        ):
            new_res = api_client.post(url, {"id_token": "valid-google-token"}, format="json")

        assert new_res.status_code == 200
        assert new_res.data["email"] == "google.user@gmail.com"
        assert new_res.data["access"]
        assert new_res.data["refresh"]

        google_user = User.objects.get(email="google.user@gmail.com")
        assert google_user.first_name == "Ada"
        assert google_user.last_name == "Lovelace"
        assert google_user.has_usable_password() is False

        # Password login against a Google-only account is rejected
        pw_res = api_client.post(
            reverse("token_obtain_pair"),
            {"email": "google.user@gmail.com", "password": ""},
            format="json",
        )
        assert pw_res.status_code in (400, 401)

        # Returned access token works with /api/accounts/me/
        auth_client = APIClient()
        auth_client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_res.data['access']}")
        me_res = auth_client.get(reverse("account-me"))
        assert me_res.status_code == 200
        assert me_res.data["email"] == "google.user@gmail.com"

        # Existing verified user links cleanly without creating duplicates
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            return_value={
                "email": "JWT@example.com",
                "email_verified": True,
                "given_name": "Existing",
            },
        ):
            existing_res = api_client.post(url, {"id_token": "valid-tok-2"}, format="json")
        assert existing_res.status_code == 200
        assert existing_res.data["email"] == user.email
        assert User.objects.filter(email=user.email).count() == 1

        # Disabled user is rejected
        user.is_active = False
        user.save(update_fields=["is_active"])
        with patch(
            "apps.accounts.views.google_id_token.verify_oauth2_token",
            return_value={"email": user.email, "email_verified": True},
        ):
            disabled_res = api_client.post(url, {"id_token": "valid-tok-3"}, format="json")
        assert disabled_res.status_code == 401
