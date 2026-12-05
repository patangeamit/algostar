from common.enums import ProblemDifficulty
from django.db import models


class Problem(models.Model):
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=200, unique=True)
    description = models.TextField()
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
