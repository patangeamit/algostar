from common.enums import SystemDesignCategory
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from .models import SystemDesignArticle
from .pagination import SystemDesignPagination
from .serializers import (
    SystemDesignArticleDetailSerializer,
    SystemDesignArticleListSerializer,
    SystemDesignArticleWriteSerializer,
    build_system_design_tree,
)


class SystemDesignArticleViewSet(viewsets.ModelViewSet):
    lookup_field = "slug"
    pagination_class = SystemDesignPagination

    def _visible_queryset(self):
        queryset = SystemDesignArticle.objects.select_related("parent")
        user = self.request.user
        if not user.is_authenticated or not user.is_staff:
            queryset = queryset.filter(is_published=True)
        return queryset

    def get_queryset(self):
        queryset = self._visible_queryset()

        category = self.request.query_params.get("category")
        if category:
            normalized_category = category.strip().upper()
            if normalized_category not in SystemDesignCategory.values:
                valid = ", ".join(SystemDesignCategory.values)
                raise ValidationError(
                    {"category": [f"A valid system design category is required ({valid})."]}
                )
            queryset = queryset.filter(category=normalized_category)

        is_premium = self.request.query_params.get("is_premium")
        if is_premium is not None and is_premium != "":
            normalized_premium = is_premium.strip().lower()
            if normalized_premium == "true":
                queryset = queryset.filter(is_premium=True)
            elif normalized_premium == "false":
                queryset = queryset.filter(is_premium=False)
            else:
                raise ValidationError(
                    {"is_premium": ["is_premium must be 'true' or 'false'."]}
                )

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
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return SystemDesignArticleWriteSerializer
        if self.action == "retrieve":
            return SystemDesignArticleDetailSerializer
        return SystemDesignArticleListSerializer

    @action(
        detail=False,
        methods=["get"],
        url_path="tree",
        permission_classes=[IsAuthenticated],
    )
    def tree(self, request):
        articles = list(self._visible_queryset().order_by("display_order", "title"))
        return Response(build_system_design_tree(articles, request))
