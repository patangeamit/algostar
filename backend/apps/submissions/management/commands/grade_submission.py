from apps.problems.retention import record_problem_solved
from apps.submissions.models import Submission
from common.enums import SubmissionStatus
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Update a submission status (for local testing) and record retention on ACCEPTED."

    def add_arguments(self, parser):
        parser.add_argument("submission_id", type=str)
        parser.add_argument(
            "--status",
            default=SubmissionStatus.ACCEPTED,
            choices=SubmissionStatus.values,
        )
        parser.add_argument("--passed", type=int, default=4)
        parser.add_argument("--total", type=int, default=4)
        parser.add_argument("--time-ms", type=int, default=25)
        parser.add_argument("--memory-kb", type=int, default=14336)

    def handle(self, *args, **options):
        try:
            submission = Submission.objects.select_related("problem").get(
                id=options["submission_id"]
            )
        except Submission.DoesNotExist as exc:
            raise CommandError("Submission not found.") from exc

        submission.status = options["status"]
        submission.test_cases_passed = options["passed"]
        submission.total_test_cases = options["total"]
        submission.execution_time_ms = options["time_ms"]
        submission.memory_usage_kb = options["memory_kb"]
        submission.save(
            update_fields=[
                "status",
                "test_cases_passed",
                "total_test_cases",
                "execution_time_ms",
                "memory_usage_kb",
                "updated_at",
            ]
        )

        progress = record_problem_solved(submission)
        if progress:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Submission {submission.id} ACCEPTED; "
                    f"problem '{submission.problem.slug}' retained until {progress.expires_at.isoformat()}."
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Submission {submission.id} updated to {submission.status}."
                )
            )
