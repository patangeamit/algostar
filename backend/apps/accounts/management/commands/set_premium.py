from apps.accounts.services import set_user_premium
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError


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
            set_user_premium(user, is_premium=False)
            self.stdout.write(self.style.SUCCESS(f"Revoked premium for {user.email}."))
            return

        days = options["days"]
        set_user_premium(user, is_premium=True, days=days)
        until = user.premium_until.isoformat() if user.premium_until else "lifetime"
        self.stdout.write(
            self.style.SUCCESS(f"Granted premium to {user.email} ({until}).")
        )
