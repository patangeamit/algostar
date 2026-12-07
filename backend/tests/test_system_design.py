from datetime import timedelta

import pytest
from apps.accounts.models import User
from apps.system_design.models import SystemDesignArticle
from common.enums import SystemDesignCategory
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient


@pytest.fixture
def free_user(db):
    return User.objects.create_user(
        email="free-reader@example.com",
        password="valid-strong-pass-349!",
    )


@pytest.fixture
def premium_user(db):
    return User.objects.create_user(
        email="pro-reader@example.com",
        password="valid-strong-pass-349!",
        is_premium=True,
        premium_until=timezone.now() + timedelta(days=30),
    )


@pytest.fixture
def admin_user(db):
    return User.objects.create_superuser(
        email="sd-admin@example.com",
        password="valid-strong-pass-349!",
    )


@pytest.fixture
def sample_articles(db):
    whatsapp = SystemDesignArticle.objects.create(
        title="Build WhatsApp",
        slug="build-whatsapp",
        category=SystemDesignCategory.QUESTION_WALKTHROUGH,
        summary="Chat architecture.",
        preview_markdown="Free intro for WhatsApp.",
        content="Full WhatsApp walkthrough content.",
        tags=["websockets", "chat"],
        estimated_read_minutes=14,
        is_premium=False,
        display_order=1,
        is_published=True,
    )
    youtube = SystemDesignArticle.objects.create(
        title="Build YouTube",
        slug="build-youtube",
        category=SystemDesignCategory.QUESTION_WALKTHROUGH,
        summary="Video streaming architecture.",
        preview_markdown="Free teaser for YouTube.",
        content="Secret YouTube transcoding DAG.",
        tags=["video", "cdn"],
        estimated_read_minutes=18,
        is_premium=True,
        display_order=2,
        is_published=True,
    )
    hashing = SystemDesignArticle.objects.create(
        title="Consistent Hashing",
        slug="consistent-hashing",
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Hash rings and vnodes.",
        preview_markdown="",
        content="Full consistent hashing discussion.",
        tags=["caching", "partitioning"],
        estimated_read_minutes=10,
        is_premium=False,
        display_order=3,
        is_published=True,
    )
    draft = SystemDesignArticle.objects.create(
        title="Unpublished Draft",
        slug="unpublished-draft",
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Draft.",
        content="Secret draft.",
        is_premium=False,
        is_published=False,
    )
    return {
        "whatsapp": whatsapp,
        "youtube": youtube,
        "hashing": hashing,
        "draft": draft,
    }


@pytest.mark.django_db
def test_system_design_endpoints_require_authentication(sample_articles):
    list_res = APIClient().get(reverse("system-design-list"))
    detail_res = APIClient().get(
        reverse("system-design-detail", kwargs={"slug": "build-whatsapp"})
    )

    assert list_res.status_code == 401
    assert detail_res.status_code == 401


@pytest.mark.django_db
def test_system_design_list_filters_hides_drafts_and_omits_content(
    free_user,
    sample_articles,
):
    client = APIClient()
    client.force_authenticate(user=free_user)

    res = client.get(reverse("system-design-list"))
    assert res.status_code == 200
    assert res.data["count"] == 3
    by_slug = {item["slug"]: item for item in res.data["results"]}
    assert "unpublished-draft" not in by_slug
    assert "content" not in by_slug["build-whatsapp"]
    assert by_slug["build-whatsapp"]["is_locked"] is False
    assert by_slug["build-youtube"]["is_locked"] is True

    walkthroughs = client.get(
        reverse("system-design-list"),
        {"category": "question_walkthrough", "is_premium": "true"},
    )
    assert walkthroughs.status_code == 200
    assert [a["slug"] for a in walkthroughs.data["results"]] == ["build-youtube"]

    tagged = client.get(reverse("system-design-list"), {"tags": "caching"})
    assert tagged.status_code == 200
    assert [a["slug"] for a in tagged.data["results"]] == ["consistent-hashing"]

    bad_cat = client.get(reverse("system-design-list"), {"category": "invalid"})
    assert bad_cat.status_code == 400

    bad_prem = client.get(reverse("system-design-list"), {"is_premium": "maybe"})
    assert bad_prem.status_code == 400


@pytest.mark.django_db
def test_paywall_redacts_content_for_free_or_expired_users_and_unlocks_for_pro_or_staff(
    free_user,
    premium_user,
    admin_user,
    sample_articles,
):
    youtube_url = reverse("system-design-detail", kwargs={"slug": "build-youtube"})
    whatsapp_url = reverse("system-design-detail", kwargs={"slug": "build-whatsapp"})

    # Free user gets free article content, but paywalled article content is redacted
    free_client = APIClient()
    free_client.force_authenticate(user=free_user)

    free_res = free_client.get(whatsapp_url)
    assert free_res.status_code == 200
    assert free_res.data["is_locked"] is False
    assert free_res.data["content"] == "Full WhatsApp walkthrough content."

    locked_res = free_client.get(youtube_url)
    assert locked_res.status_code == 200
    assert locked_res.data["is_locked"] is True
    assert locked_res.data["content"] is None
    assert locked_res.data["preview_markdown"] == "Free teaser for YouTube."

    # Active premium user unlocks paywalled content
    pro_client = APIClient()
    pro_client.force_authenticate(user=premium_user)
    pro_res = pro_client.get(youtube_url)
    assert pro_res.status_code == 200
    assert pro_res.data["is_locked"] is False
    assert pro_res.data["content"] == "Secret YouTube transcoding DAG."

    # Expired premium reverts to locked
    premium_user.premium_until = timezone.now() - timedelta(minutes=1)
    premium_user.save(update_fields=["premium_until"])
    expired_res = pro_client.get(youtube_url)
    assert expired_res.status_code == 200
    assert expired_res.data["is_locked"] is True
    assert expired_res.data["content"] is None

    # Staff always has access and sees drafts
    admin_client = APIClient()
    admin_client.force_authenticate(user=admin_user)
    staff_res = admin_client.get(youtube_url)
    assert staff_res.status_code == 200
    assert staff_res.data["is_locked"] is False
    assert staff_res.data["content"] == "Secret YouTube transcoding DAG."

    draft_res = admin_client.get(
        reverse("system-design-detail", kwargs={"slug": "unpublished-draft"})
    )
    assert draft_res.status_code == 200


@pytest.mark.django_db
def test_system_design_writes_require_admin(free_user, admin_user):
    free_client = APIClient()
    free_client.force_authenticate(user=free_user)
    forbidden = free_client.post(
        reverse("system-design-list"),
        {
            "title": "Rate Limiter",
            "slug": "rate-limiter",
            "category": "PATTERNS",
            "summary": "Token bucket.",
            "content": "Essay.",
        },
        format="json",
    )
    assert forbidden.status_code == 403

    admin_client = APIClient()
    admin_client.force_authenticate(user=admin_user)
    created = admin_client.post(
        reverse("system-design-list"),
        {
            "title": "Rate Limiter",
            "slug": "rate-limiter",
            "category": "PATTERNS",
            "summary": "Token bucket.",
            "content": "Essay.",
            "tags": ["Networking", "Reliability"],
            "is_premium": True,
            "is_published": True,
        },
        format="json",
    )
    assert created.status_code == 201
    assert created.data["tags"] == ["networking", "reliability"]

    # Prevent self-parenting or cycles
    cycle = admin_client.patch(
        reverse("system-design-detail", kwargs={"slug": "rate-limiter"}),
        {"parent_id": created.data["id"]},
        format="json",
    )
    assert cycle.status_code == 400
    assert "parent_id" in cycle.data


@pytest.mark.django_db
def test_system_design_tree_endpoint_hierarchy_and_locks(free_user, premium_user):
    unauth = APIClient().get(reverse("system-design-tree"))
    assert unauth.status_code == 401

    root = SystemDesignArticle.objects.create(
        title="Foundations",
        slug="foundations",
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Root.",
        content="Root essay.",
        is_premium=False,
        display_order=1,
        is_published=True,
    )
    child = SystemDesignArticle.objects.create(
        title="Consistent Hashing",
        slug="consistent-hashing",
        parent=root,
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Child.",
        content="Child essay.",
        is_premium=False,
        display_order=2,
        is_published=True,
    )
    grandchild = SystemDesignArticle.objects.create(
        title="Virtual Nodes",
        slug="virtual-nodes",
        parent=child,
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Grandchild.",
        content="Pro grandchild essay.",
        is_premium=True,
        display_order=3,
        is_published=True,
    )
    SystemDesignArticle.objects.create(
        title="Hidden Child",
        slug="hidden-child",
        parent=root,
        category=SystemDesignCategory.CORE_CONCEPTS,
        summary="Draft.",
        content="Draft.",
        is_premium=False,
        display_order=4,
        is_published=False,
    )

    free_client = APIClient()
    free_client.force_authenticate(user=free_user)
    tree_res = free_client.get(reverse("system-design-tree"))
    assert tree_res.status_code == 200
    assert len(tree_res.data) == 1
    assert tree_res.data[0]["slug"] == "foundations"
    assert "content" not in tree_res.data[0]
    assert len(tree_res.data[0]["children"]) == 1
    assert tree_res.data[0]["children"][0]["slug"] == "consistent-hashing"
    assert tree_res.data[0]["children"][0]["is_locked"] is False
    assert tree_res.data[0]["children"][0]["children"][0]["slug"] == grandchild.slug
    assert tree_res.data[0]["children"][0]["children"][0]["is_locked"] is True

    pro_client = APIClient()
    pro_client.force_authenticate(user=premium_user)
    pro_tree = pro_client.get(reverse("system-design-tree"))
    assert pro_tree.status_code == 200
    assert pro_tree.data[0]["children"][0]["children"][0]["is_locked"] is False
