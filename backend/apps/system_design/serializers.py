from rest_framework import serializers

from .models import SystemDesignArticle


def _is_article_locked(article, request) -> bool:
    if not article.is_premium:
        return False
    if request is None or not request.user.is_authenticated:
        return True
    return not request.user.has_active_premium


class SystemDesignArticleListSerializer(serializers.ModelSerializer):
    is_locked = serializers.SerializerMethodField()
    parent_id = serializers.IntegerField(source="parent.pk", read_only=True, allow_null=True)
    parent_slug = serializers.CharField(source="parent.slug", read_only=True, allow_null=True)

    class Meta:
        model = SystemDesignArticle
        fields = (
            "id",
            "title",
            "slug",
            "parent_id",
            "parent_slug",
            "category",
            "summary",
            "tags",
            "estimated_read_minutes",
            "is_premium",
            "is_locked",
            "display_order",
            "is_published",
            "updated_at",
        )

    def get_is_locked(self, article):
        return _is_article_locked(article, self.context.get("request"))


class SystemDesignArticleDetailSerializer(SystemDesignArticleListSerializer):
    content = serializers.SerializerMethodField()

    class Meta(SystemDesignArticleListSerializer.Meta):
        fields = (
            *SystemDesignArticleListSerializer.Meta.fields,
            "preview_markdown",
            "content",
        )

    def get_content(self, article):
        if _is_article_locked(article, self.context.get("request")):
            return None
        return article.content


class SystemDesignArticleWriteSerializer(serializers.ModelSerializer):
    is_locked = serializers.SerializerMethodField(read_only=True)
    parent_id = serializers.PrimaryKeyRelatedField(
        source="parent",
        queryset=SystemDesignArticle.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = SystemDesignArticle
        fields = (
            "id",
            "title",
            "slug",
            "parent_id",
            "category",
            "summary",
            "preview_markdown",
            "content",
            "tags",
            "estimated_read_minutes",
            "is_premium",
            "is_locked",
            "display_order",
            "is_published",
            "updated_at",
        )
        read_only_fields = ("id", "is_locked", "updated_at")

    def get_is_locked(self, article):
        return _is_article_locked(article, self.context.get("request"))

    def validate_parent_id(self, parent):
        if parent is not None and self.instance is not None:
            cursor = parent
            while cursor is not None:
                if cursor.pk == self.instance.pk:
                    raise serializers.ValidationError(
                        "An article cannot be its own ancestor."
                    )
                cursor = cursor.parent
        return parent

    def validate_tags(self, tags):
        if not isinstance(tags, list) or not all(
            isinstance(tag, str) and tag.strip() for tag in tags
        ):
            raise serializers.ValidationError("Tags must be a list of non-empty strings.")
        return list(dict.fromkeys(tag.strip().lower() for tag in tags))


def build_system_design_tree(articles, request):
    """Build a nested tree list from flat ordered SystemDesignArticle rows."""
    nodes_by_id = {}
    roots = []

    for article in articles:
        nodes_by_id[article.id] = {
            "id": article.id,
            "title": article.title,
            "slug": article.slug,
            "parent_id": article.parent_id,
            "category": article.category,
            "estimated_read_minutes": article.estimated_read_minutes,
            "is_premium": article.is_premium,
            "is_locked": _is_article_locked(article, request),
            "display_order": article.display_order,
            "children": [],
        }

    for article in articles:
        node = nodes_by_id[article.id]
        parent_node = nodes_by_id.get(article.parent_id)
        if parent_node is not None:
            parent_node["children"].append(node)
        else:
            roots.append(node)

    return roots
