import logging

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from common.enums import SubmissionStatus

from .models import Submission
from .producer import KafkaPublishError, publish_submission
from .serializers import (
    SubmissionCreateSerializer,
    SubmissionDetailSerializer,
)

logger = logging.getLogger(__name__)


class SubmissionCreateView(APIView):

    permission_classes = (AllowAny,)

    def post(self, request):
        serializer = SubmissionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            submission = serializer.save()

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
            SubmissionDetailSerializer(submission).data,
            status=status.HTTP_202_ACCEPTED,
        )


class SubmissionDetailView(APIView):

    permission_classes = (AllowAny,)

    def get(self, request, submission_id):
        submission = get_object_or_404(
            Submission,
            id=submission_id,
        )

        return Response(
            SubmissionDetailSerializer(submission).data
        )
