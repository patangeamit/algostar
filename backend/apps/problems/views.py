from django.db.models import Prefetch
from django.db.models.deletion import ProtectedError
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from .models import Problem, TestCase
from .pagination import ProblemPagination
from .serializers import ProblemReadSerializer, ProblemWriteSerializer


class ProblemViewSet(viewsets.ModelViewSet):
    lookup_field = "slug"
    pagination_class = ProblemPagination

    def get_queryset(self):
        queryset = Problem.objects.prefetch_related(
            Prefetch(
                "test_cases",
                queryset=TestCase.objects.filter(is_sample=True),
                to_attr="sample_test_cases",
            )
        )
        user = self.request.user
        if not user.is_authenticated or not user.is_staff:
            queryset = queryset.filter(is_published=True)

        difficulty = self.request.query_params.get("difficulty")
        if difficulty:
            queryset = queryset.filter(difficulty=difficulty.upper())

        tags = self.request.query_params.get("tags")
        if tags:
            for tag in tags.split(","):
                tag = tag.strip().lower()
                if tag:
                    queryset = queryset.filter(tags__contains=[tag])

        return queryset

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsAdminUser()]
        return [AllowAny()]

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return ProblemWriteSerializer
        return ProblemReadSerializer

    def create(self, request, *args, **kwargs):
        response = super().create(request, *args, **kwargs)
        problem = Problem.objects.get(pk=response.data["id"])
        response.data = ProblemReadSerializer(problem, context=self.get_serializer_context()).data
        return response

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {"detail": "A problem with submissions cannot be deleted."},
                status=status.HTTP_409_CONFLICT,
            )
