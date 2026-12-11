import math

from common.enums import ProgrammingLanguage
from django.utils import timezone
from rest_framework import serializers

from .models import Problem, TestCase
from .retention import get_retention_days


class SampleTestCaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = TestCase
        fields = ("id", "input", "expected_output", "weight")


def serialize_problem_retention(problem, request, now=None):
    retention_days = get_retention_days(problem.difficulty)
    current_time = now or timezone.now()

    progress = None
    prefetched = getattr(problem, "current_user_progress", None)
    if prefetched is not None:
        progress = prefetched[0] if prefetched else None
    elif request is not None and request.user.is_authenticated:
        progress = problem.user_progress.filter(user=request.user).first()

    if progress is None:
        return {
            "status": "UNSOLVED",
            "last_solved_at": None,
            "expires_at": None,
            "solve_count": 0,
            "retention_days": retention_days,
            "days_remaining": None,
        }

    remaining_seconds = (progress.expires_at - current_time).total_seconds()
    if remaining_seconds > 0:
        retention_status = "SOLVED"
        days_remaining = math.ceil(remaining_seconds / 86_400)
    else:
        retention_status = "DUE"
        days_remaining = 0

    return {
        "status": retention_status,
        "last_solved_at": progress.last_solved_at.isoformat(),
        "expires_at": progress.expires_at.isoformat(),
        "solve_count": progress.solve_count,
        "retention_days": retention_days,
        "days_remaining": days_remaining,
    }


class ProblemReadSerializer(serializers.ModelSerializer):
    sample_test_cases = serializers.SerializerMethodField()
    retention = serializers.SerializerMethodField()

    class Meta:
        model = Problem
        fields = (
            "id",
            "title",
            "slug",
            "description",
            "guide",
            "starter_code",
            "difficulty",
            "constraints",
            "tags",
            "is_published",
            "sample_test_cases",
            "retention",
        )

    def get_sample_test_cases(self, problem):
        sample_cases = getattr(problem, "sample_test_cases", None)
        if sample_cases is None:
            sample_cases = problem.test_cases.filter(is_sample=True)
        return SampleTestCaseSerializer(sample_cases, many=True).data

    def get_retention(self, problem):
        return serialize_problem_retention(
            problem,
            self.context.get("request"),
            now=self.context.get("now"),
        )


class ProblemWriteSerializer(serializers.ModelSerializer):
    sample_test_cases = serializers.SerializerMethodField(read_only=True)
    retention = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Problem
        fields = (
            "id",
            "title",
            "slug",
            "description",
            "guide",
            "starter_code",
            "difficulty",
            "constraints",
            "tags",
            "is_published",
            "sample_test_cases",
            "retention",
        )
        read_only_fields = ("id", "sample_test_cases", "retention")

    def get_sample_test_cases(self, problem):
        sample_cases = getattr(problem, "sample_test_cases", None)
        if sample_cases is None:
            sample_cases = problem.test_cases.filter(is_sample=True)
        return SampleTestCaseSerializer(sample_cases, many=True).data

    def get_retention(self, problem):
        return serialize_problem_retention(
            problem,
            self.context.get("request"),
            now=self.context.get("now"),
        )

    def validate_tags(self, tags):
        if not isinstance(tags, list) or not all(
            isinstance(tag, str) and tag.strip() for tag in tags
        ):
            raise serializers.ValidationError("Tags must be a list of non-empty strings.")
        return list(dict.fromkeys(tag.strip().lower() for tag in tags))

    def validate_starter_code(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError(
                "Starter code must be an object mapping language keys to templates."
            )
        allowed = set(ProgrammingLanguage.values)
        normalized = {}
        for key, template in value.items():
            if not isinstance(key, str):
                raise serializers.ValidationError("Language keys must be strings.")
            lang = key.strip().lower()
            if lang not in allowed:
                valid = ", ".join(sorted(allowed))
                raise serializers.ValidationError(
                    f"Unsupported starter_code language '{key}' (expected one of: {valid})."
                )
            if not isinstance(template, str):
                raise serializers.ValidationError(
                    f"Starter code for '{lang}' must be a string."
                )
            normalized[lang] = template
        return normalized
