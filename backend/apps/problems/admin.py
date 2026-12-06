from django.contrib import admin

from .models import Problem, TestCase, UserProblemProgress


class TestCaseInline(admin.TabularInline):
    model = TestCase
    extra = 0


@admin.register(Problem)
class ProblemAdmin(admin.ModelAdmin):
    list_display = ("title", "difficulty", "is_published", "updated_at")
    list_filter = ("difficulty", "is_published")
    search_fields = ("title", "slug", "description")
    prepopulated_fields = {"slug": ("title",)}
    inlines = (TestCaseInline,)


@admin.register(TestCase)
class TestCaseAdmin(admin.ModelAdmin):
    list_display = ("problem", "is_sample", "weight")
    list_filter = ("is_sample", "problem")


@admin.register(UserProblemProgress)
class UserProblemProgressAdmin(admin.ModelAdmin):
    list_display = ("user", "problem", "solve_count", "last_solved_at", "expires_at")
    list_filter = ("problem__difficulty",)
    search_fields = ("user__email", "problem__title", "problem__slug")
    list_select_related = ("user", "problem")
