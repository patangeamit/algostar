from common.enums import SystemDesignCategory
from django.db import models


class SystemDesignArticle(models.Model):
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=200, unique=True)
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="children",
    )
    category = models.CharField(
        max_length=32,
        choices=SystemDesignCategory.choices,
        db_index=True,
    )
    summary = models.TextField()
    preview_markdown = models.TextField(blank=True)
    content = models.TextField()
    tags = models.JSONField(default=list, blank=True)
    estimated_read_minutes = models.PositiveSmallIntegerField(default=10)
    is_premium = models.BooleanField(default=False, db_index=True)
    display_order = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("display_order", "title")

    def __str__(self):
        return self.title
