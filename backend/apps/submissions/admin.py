from django.contrib import admin

from .models import Submission


@admin.register(Submission)
class SubmissionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "problem",
        "status",
        "language",
        "execution_time_ms",
        "memory_usage_kb",
        "test_cases_passed",
        "total_test_cases",
        "created_at",
    )
    list_filter = ("status", "language", "created_at")
    search_fields = (
        "user__email",
        "problem__title",
        "problem__slug",
    )
    date_hierarchy = "created_at"
    list_select_related = ("user", "problem")
    readonly_fields = (
        "id","created_at",
        "updated_at",
    )
    fieldsets = (
        (None, {"fields": ("id", "user", "problem", "status")}),
        ("Submission", {"fields": ("language", "code")}),
        (
            "Execution result",
            {
                "fields": (
                    "execution_time_ms",
                    "memory_usage_kb",
                    "error_output",
                    "test_cases_passed",
                    "total_test_cases",
                )
            },
        ),
        ("Timestamps", {"fields": ("created_at", "updated_at")}),
    )

    def has_add_permission(self, request):
        return True

    def has_delete_permission(self, request, obj=None):
        return True
