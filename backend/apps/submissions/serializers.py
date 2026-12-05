from apps.problems.models import Problem
from common.enums import ProgrammingLanguage
from rest_framework import serializers

from .models import Submission


class SubmissionSerializer(serializers.Serializer):
    problem_id = serializers.IntegerField(min_value=1)
    language = serializers.CharField(max_length=32)
    code = serializers.CharField(
        max_length=100_000,
        trim_whitespace=False,
    )

class SubmissionCreateSerializer(serializers.ModelSerializer):
    problem_id = serializers.PrimaryKeyRelatedField(
        source="problem",
        queryset=Problem.objects.filter(is_published=True),
    )

    class Meta:
        model = Submission
        fields = (
            "problem_id",
            "language",
            "code",
        )

    def validate_language(self, value):
        allowed_languages = ProgrammingLanguage.values

        if value not in allowed_languages:
            raise serializers.ValidationError(
                "Unsupported programming language."
            )

        return value


class SubmissionDetailSerializer(serializers.ModelSerializer):
    problem_id = serializers.IntegerField(source="problem.pk", read_only=True)

    class Meta:
        model = Submission
        fields = (
            "id",
            "problem_id",
            "language",
            "status",
            "execution_time_ms",
            "memory_usage_kb",
            "error_output",
            "test_cases_passed",
            "total_test_cases",
            "created_at",
            "updated_at",
        )
