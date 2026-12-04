import logging
import uuid
from typing import ClassVar

from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .producer import KafkaPublishError, publish_submission
from .serializers import SubmissionSerializer

logger = logging.getLogger(__name__)


class SubmissionCreateView(APIView):

    permission_classes: ClassVar = [AllowAny]
    
    def post(self, request):
        serializer = SubmissionSerializer(data=request.data)

        if not serializer.is_valid():
            return Response(
                serializer.errors,
                status=status.HTTP_400_BAD_REQUEST,
            )

        event = {
            "submission_id": str(uuid.uuid4()),
            "problem_id": serializer.validated_data["problem_id"],
            "language": serializer.validated_data["language"],
            "code": serializer.validated_data["code"],
            "status": "PENDING",
            "submitted_at": timezone.now().isoformat(),
        }

        try:
            publish_submission(event)

        except KafkaPublishError:
            logger.exception("Failed to publish submission to Kafka")

            return Response(
                {"error": "Unable to queue submission"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {
                "submission_id": event["submission_id"],
                "status": "QUEUED",
            },
            status=status.HTTP_202_ACCEPTED,
        )