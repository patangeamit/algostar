from rest_framework import serializers

from .models import Problem, TestCase


class SampleTestCaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = TestCase
        fields = ("id", "input", "expected_output", "weight")


class ProblemReadSerializer(serializers.ModelSerializer):
    sample_test_cases = serializers.SerializerMethodField()

    class Meta:
        model = Problem
        fields = (
            "id",
            "title",
            "slug",
            "description",
            "difficulty",
            "constraints",
            "tags",
            "is_published",
            "sample_test_cases",
        )

    def get_sample_test_cases(self, problem):
        sample_cases = getattr(problem, "sample_test_cases", None)
        if sample_cases is None:
            sample_cases = problem.test_cases.filter(is_sample=True)
        return SampleTestCaseSerializer(sample_cases, many=True).data


class ProblemWriteSerializer(serializers.ModelSerializer):
    sample_test_cases = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Problem
        fields = (
            "id",
            "title",
            "slug",
            "description",
            "difficulty",
            "constraints",
            "tags",
            "is_published",
            "sample_test_cases",
        )
        read_only_fields = ("id", "sample_test_cases")

    def get_sample_test_cases(self, problem):
        sample_cases = getattr(problem, "sample_test_cases", None)
        if sample_cases is None:
            sample_cases = problem.test_cases.filter(is_sample=True)
        return SampleTestCaseSerializer(sample_cases, many=True).data

    def validate_tags(self, tags):
        if not isinstance(tags, list) or not all(
            isinstance(tag, str) and tag.strip() for tag in tags
        ):
            raise serializers.ValidationError("Tags must be a list of non-empty strings.")
        return list(dict.fromkeys(tag.strip().lower() for tag in tags))
