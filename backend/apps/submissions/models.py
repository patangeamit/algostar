import uuid

from apps.problems.models import Problem
from common.enums import ProgrammingLanguage, SubmissionStatus
from django.conf import settings
from django.db import models


class Submission(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="submissions",
    )
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    problem = models.ForeignKey(
        Problem,
        on_delete=models.PROTECT,
        related_name="submissions",
    )

    language = models.CharField(
        max_length=32,
        choices=ProgrammingLanguage.choices,
    )

    code = models.TextField()

    status = models.CharField(
        max_length=32,
        choices=SubmissionStatus.choices,
        default=SubmissionStatus.PENDING,
    )
    execution_time_ms = models.PositiveIntegerField(null=True, blank=True)
    memory_usage_kb = models.PositiveBigIntegerField(null=True, blank=True)
    error_output = models.TextField(blank=True)
    test_cases_passed = models.PositiveIntegerField(default=0)
    total_test_cases = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.id} - {self.status}"
