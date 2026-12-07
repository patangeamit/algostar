from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone


class Command(BaseCommand):
    help = "Grant or revoke premium access for a user account."

    def add_arguments(self, parser):
        parser.add_argument("email", type=str)
        parser.add_argument("--days", type=int, default=None)
        parser.add_argument("--revoke", action="store_true")

    def handle(self, *args, **options):
        user_model = get_user_model()
        email = options["email"].strip().lower()
        try:
            user = user_model.objects.get(email__iexact=email)
        except user_model.DoesNotExist as exc:
            raise CommandError(f"User with email '{email}' not found.") from exc

        if options["revoke"]:
            user.is_premium = False
            user.premium_until = None
            user.save(update_fields=["is_premium", "premium_until"])
            self.stdout.write(self.style.SUCCESS(f"Revoked premium for {user.email}."))
            return

        days = options["days"]
        user.is_premium = True
        user.premium_until = (
            timezone.now() + timedelta(days=days) if days is not None else None
        )
        user.save(update_fields=["is_premium", "premium_until"])
        until = user.premium_until.isoformat() if user.premium_until else "lifetime"
        self.stdout.write(
            self.style.SUCCESS(f"Granted premium to {user.email} ({until}).")
        )
