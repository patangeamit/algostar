from datetime import datetime, timedelta

from django.utils import timezone

from .models import User


def set_user_premium(
    user: User,
    *,
    is_premium: bool,
    days: int | None = None,
    premium_until: datetime | None = None,
) -> User:
    """Update a user's premium status and expiration timestamp."""
    if not is_premium:
        user.is_premium = False
        user.premium_until = None
    else:
        user.is_premium = True
        if days is not None:
            user.premium_until = timezone.now() + timedelta(days=days)
        elif premium_until is not None:
            user.premium_until = premium_until
        else:
            user.premium_until = None

    user.save(update_fields=["is_premium", "premium_until"])
    return user
