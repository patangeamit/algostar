from rest_framework import serializers


class SubmissionSerializer(serializers.Serializer):
    problem_id = serializers.IntegerField(min_value=1)
    language = serializers.CharField(max_length=32)
    code = serializers.CharField(
        max_length=100_000,
        trim_whitespace=False,
    )