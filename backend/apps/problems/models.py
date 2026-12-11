from common.enums import ProblemDifficulty
from django.conf import settings
from django.db import models


class Problem(models.Model):
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=200, unique=True)
    description = models.TextField()
    guide = models.TextField(blank=True)
    starter_code = models.JSONField(default=dict, blank=True)
    difficulty = models.CharField(
        max_length=16,
        choices=ProblemDifficulty.choices,
    )
    constraints = models.TextField(blank=True)
    tags = models.JSONField(default=list, blank=True)
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("title",)

    def __str__(self):
        return self.title


class TestCase(models.Model):
    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="test_cases",
    )
    input = models.TextField()
    expected_output = models.TextField()
    is_sample = models.BooleanField(default=False)
    weight = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("id",)

    def __str__(self):
        visibility = "sample" if self.is_sample else "hidden"
        return f"{self.problem.slug} ({visibility} test case {self.pk})"


class UserProblemProgress(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="problem_progress",
    )
    problem = models.ForeignKey(
        Problem,
        on_delete=models.CASCADE,
        related_name="user_progress",
    )
    last_solved_at = models.DateTimeField()
    expires_at = models.DateTimeField()
    solve_count = models.PositiveIntegerField(default=0)
    last_submission = models.ForeignKey(
        "submissions.Submission",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user", "problem"),
                name="unique_user_problem_progress",
            ),
        ]
        indexes = [
            models.Index(
                fields=("user", "expires_at"),
                name="idx_progress_user_expires",
            ),
        ]

    def __str__(self):
        return f"{self.user_id} - {self.problem.slug} (until {self.expires_at.isoformat()})"
