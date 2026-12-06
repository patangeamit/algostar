import logging

from common.enums import SubmissionStatus
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Submission
from .producer import KafkaPublishError, publish_submission
from .serializers import (
    SubmissionCreateSerializer,
    SubmissionDetailSerializer,
    SubmissionListSerializer,
)

logger = logging.getLogger(__name__)

MAX_BIGINT_ID = 9_223_372_036_854_775_807


class SubmissionCreateView(APIView):
    permission_classes = (IsAuthenticated,)

    class Pagination(PageNumberPagination):
        page_size = 20
        page_size_query_param = "page_size"
        max_page_size = 100

    def get(self, request):
        queryset = Submission.objects.filter(user=request.user).select_related("problem")

        problem_id = request.query_params.get("problem_id")
        if problem_id:
            if not (problem_id.isascii() and problem_id.isdecimal()):
                return Response(
                    {"problem_id": ["A valid problem ID is required."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            parsed_problem_id = int(problem_id)
            if parsed_problem_id < 1 or parsed_problem_id > MAX_BIGINT_ID:
                return Response(
                    {"problem_id": ["A valid problem ID is required."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            queryset = queryset.filter(problem_id=parsed_problem_id)

        submission_status = request.query_params.get("status")
        if submission_status:
            normalized_status = submission_status.strip().upper()
            if normalized_status not in SubmissionStatus.values:
                return Response(
                    {"status": ["A valid submission status is required."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            queryset = queryset.filter(status=normalized_status)

        paginator = self.Pagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = SubmissionListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = SubmissionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            submission = serializer.save(user=request.user)

        event = {
            "submission_id": str(submission.id),
            "problem_id": submission.problem_id,
            "language": submission.language,
            "code": submission.code,
        }

        try:
            publish_submission(event)

        except KafkaPublishError:
            logger.exception(
                "Failed to publish submission %s",
                submission.id,
            )

            return Response(
                {
                    "submission_id": str(submission.id),
                    "status": submission.status,
                    "error": "Unable to queue submission",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        submission.status = SubmissionStatus.QUEUED
        submission.save(update_fields=["status", "updated_at"])

        return Response(
            SubmissionListSerializer(submission).data,
            status=status.HTTP_202_ACCEPTED,
        )


class SubmissionDetailView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request, submission_id):
        submission = get_object_or_404(
            Submission,
            id=submission_id,
            user=request.user,
        )

        return Response(
            SubmissionDetailSerializer(submission).data
        )
