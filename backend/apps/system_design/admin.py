from django.contrib import admin

from .models import SystemDesignArticle


@admin.register(SystemDesignArticle)
class SystemDesignArticleAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "parent",
        "category",
        "is_premium",
        "is_published",
        "display_order",
        "updated_at",
    )
    list_filter = ("category", "is_premium", "is_published")
    search_fields = ("title", "slug", "summary")
    list_select_related = ("parent",)
    prepopulated_fields = {"slug": ("title",)}
    ordering = ("display_order", "title")
