from rest_framework.routers import DefaultRouter

from .views import SystemDesignArticleViewSet

router = DefaultRouter()
router.register("", SystemDesignArticleViewSet, basename="system-design")

urlpatterns = router.urls
