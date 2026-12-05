from django.urls import path

from .views import SubmissionCreateView, SubmissionDetailView

urlpatterns = [
    path("", SubmissionCreateView.as_view(), name="submission-create"),
    path(
        "<uuid:submission_id>/",
        SubmissionDetailView.as_view(),
        name="submission-detail",
    ),
]