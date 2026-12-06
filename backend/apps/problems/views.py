from common.enums import ProblemDifficulty
from django.db.models import F, OuterRef, Prefetch, Subquery
from django.db.models.deletion import ProtectedError
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from .models import Problem, TestCase, UserProblemProgress
from .pagination import ProblemPagination
from .retention import RETENTION_DAYS_BY_DIFFICULTY
from .serializers import ProblemReadSerializer, ProblemWriteSerializer

ALLOWED_ORDERINGS = {"title", "-title", "expires_at", "-expires_at"}


class ProblemViewSet(viewsets.ModelViewSet):
    lookup_field = "slug"
    pagination_class = ProblemPagination

    def _base_visible_queryset(self):
        queryset = Problem.objects.all()
        user = self.request.user
        if not user.is_authenticated or not user.is_staff:
            queryset = queryset.filter(is_published=True)
        return queryset

    def get_queryset(self):
        user = self.request.user
        now = timezone.now()

        queryset = self._base_visible_queryset().prefetch_related(
            Prefetch(
                "test_cases",
                queryset=TestCase.objects.filter(is_sample=True),
                to_attr="sample_test_cases",
            )
        )

        if user.is_authenticated:
            queryset = queryset.prefetch_related(
                Prefetch(
                    "user_progress",
                    queryset=UserProblemProgress.objects.filter(user=user),
                    to_attr="current_user_progress",
                )
            )

        difficulty = self.request.query_params.get("difficulty")
        if difficulty:
            normalized_difficulty = difficulty.strip().upper()
            if normalized_difficulty not in ProblemDifficulty.values:
                raise ValidationError(
                    {"difficulty": ["A valid problem difficulty is required."]}
                )
            queryset = queryset.filter(difficulty=normalized_difficulty)

        tags = self.request.query_params.get("tags")
        if tags:
            for tag in tags.split(","):
                tag = tag.strip().lower()
                if tag:
                    queryset = queryset.filter(tags__contains=[tag])

        retention = self.request.query_params.get("retention")
        if retention and user.is_authenticated:
            normalized_retention = retention.strip().lower()
            if normalized_retention == "solved":
                queryset = queryset.filter(
                    user_progress__user=user,
                    user_progress__expires_at__gt=now,
                )
            elif normalized_retention == "due":
                queryset = queryset.filter(
                    user_progress__user=user,
                    user_progress__expires_at__lte=now,
                )
            elif normalized_retention == "unsolved":
                queryset = queryset.exclude(user_progress__user=user)
            else:
                raise ValidationError(
                    {
                        "retention": [
                            "A valid retention status is required (solved, due, unsolved)."
                        ]
                    }
                )

        ordering = self.request.query_params.get("ordering")
        if ordering:
            normalized_ordering = ordering.strip()
            if normalized_ordering not in ALLOWED_ORDERINGS:
                raise ValidationError(
                    {"ordering": ["Unsupported ordering parameter."]}
                )
            if normalized_ordering in {"expires_at", "-expires_at"} and user.is_authenticated:
                queryset = queryset.annotate(
                    user_expires_at=Subquery(
                        UserProblemProgress.objects.filter(
                            user=user,
                            problem=OuterRef("pk"),
                        ).values("expires_at")[:1]
                    )
                )
                order_expr = (
                    F("user_expires_at").asc(nulls_last=True)
                    if normalized_ordering == "expires_at"
                    else F("user_expires_at").desc(nulls_last=True)
                )
                queryset = queryset.order_by(order_expr, "title")
            else:
                queryset = queryset.order_by(normalized_ordering)

        return queryset

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsAdminUser()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return ProblemWriteSerializer
        return ProblemReadSerializer

    @action(
        detail=False,
        methods=["get"],
        url_path="retention-summary",
        permission_classes=[IsAuthenticated],
    )
    def retention_summary(self, request):
        now = timezone.now()
        visible = self._base_visible_queryset()
        total_problems = visible.count()

        progress_qs = UserProblemProgress.objects.filter(
            user=request.user,
            problem__in=visible,
        )
        solved_count = progress_qs.filter(expires_at__gt=now).count()
        due_count = progress_qs.filter(expires_at__lte=now).count()
        unsolved_count = max(0, total_problems - solved_count - due_count)
        attempted_count = solved_count + due_count
        retention_rate = (
            round((solved_count / attempted_count) * 100, 1)
            if attempted_count > 0
            else 0.0
        )

        return Response(
            {
                "total_problems": total_problems,
                "solved_count": solved_count,
                "due_count": due_count,
                "unsolved_count": unsolved_count,
                "retention_rate": retention_rate,
                "retention_days_by_difficulty": dict(RETENTION_DAYS_BY_DIFFICULTY),
            }
        )

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {"detail": "A problem with submissions cannot be deleted."},
                status=status.HTTP_409_CONFLICT,
            )
