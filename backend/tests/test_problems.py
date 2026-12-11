import pytest
from apps.accounts.models import User
from apps.problems.models import Problem
from apps.problems.models import TestCase as ProblemTestCase
from django.urls import reverse
from rest_framework.test import APIClient


@pytest.fixture
def problem(db):
    return Problem.objects.create(
        title="Array Sum",
        slug="array-sum",
        description="Find two array elements with a target sum.",
        difficulty="EASY",
        constraints="2 <= n <= 1000",
        tags=["arrays", "hash-map"],
        is_published=True,
    )


@pytest.fixture
def user_client(db):
    user = User.objects.create_user(
        email="learner@example.com",
        password="valid-strong-pass-349!",
    )
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def admin_client(db):
    admin = User.objects.create_superuser(
        email="admin@example.com",
        password="valid-strong-pass-349!",
    )
    client = APIClient()
    client.force_authenticate(user=admin)
    return client


@pytest.mark.django_db
def test_problems_endpoints_require_authentication(problem):
    list_response = APIClient().get(reverse("problem-list"))
    detail_response = APIClient().get(
        reverse("problem-detail", kwargs={"slug": problem.slug})
    )

    assert list_response.status_code == 401
    assert detail_response.status_code == 401


@pytest.mark.django_db
def test_problem_list_filters_and_paginates(problem, user_client):
    Problem.objects.create(
        title="Array Search",
        slug="array-search",
        description="Search a sorted array.",
        difficulty="EASY",
        tags=["arrays", "binary-search"],
        is_published=True,
    )
    Problem.objects.create(
        title="Draft Array Problem",
        slug="draft-array-problem",
        description="Not yet public.",
        difficulty="EASY",
        tags=["arrays"],
        is_published=False,
    )

    response = user_client.get(
        reverse("problem-list"),
        {"difficulty": "easy", "tags": "arrays", "page_size": 1},
    )

    assert response.status_code == 200
    assert response.data["count"] == 2
    assert len(response.data["results"]) == 1
    assert all(item["is_published"] for item in response.data["results"])


@pytest.mark.django_db
def test_problem_list_rejects_invalid_difficulty(user_client):
    response = user_client.get(reverse("problem-list"), {"difficulty": "extreme"})

    assert response.status_code == 400
    assert "difficulty" in response.data


@pytest.mark.django_db
def test_problem_detail_exposes_sample_cases_only(problem, user_client):
    ProblemTestCase.objects.create(
        problem=problem,
        input="[1, 2, 3]\n4",
        expected_output="1 3",
        is_sample=True,
        weight=1,
    )
    ProblemTestCase.objects.create(
        problem=problem,
        input="secret input",
        expected_output="secret output",
        is_sample=False,
        weight=5,
    )

    response = user_client.get(
        reverse("problem-detail", kwargs={"slug": problem.slug})
    )

    assert response.status_code == 200
    assert len(response.data["sample_test_cases"]) == 1
    assert response.data["sample_test_cases"][0]["input"] == "[1, 2, 3]\n4"
    assert "secret input" not in str(response.data)
    assert "secret output" not in str(response.data)


@pytest.mark.django_db
def test_draft_problem_is_not_visible_to_regular_users(user_client):
    draft = Problem.objects.create(
        title="Private Problem",
        slug="private-problem",
        description="Draft.",
        difficulty="HARD",
        is_published=False,
    )

    response = user_client.get(
        reverse("problem-detail", kwargs={"slug": draft.slug})
    )

    assert response.status_code == 404


@pytest.mark.django_db
def test_problem_writes_require_admin(problem):
    response = APIClient().patch(
        reverse("problem-detail", kwargs={"slug": problem.slug}),
        {"title": "Changed title"},
        format="json",
    )

    assert response.status_code == 401
    problem.refresh_from_db()
    assert problem.title == "Array Sum"


@pytest.mark.django_db
def test_authenticated_non_admin_cannot_write_problems(problem):
    user = User.objects.create_user(
        email="learner@example.com",
        password="valid-strong-pass-349!",
    )
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.patch(
        reverse("problem-detail", kwargs={"slug": problem.slug}),
        {"title": "Changed title"},
        format="json",
    )

    assert response.status_code == 403


@pytest.mark.django_db
def test_admin_can_create_update_and_delete_problem(admin_client):
    create_response = admin_client.post(
        reverse("problem-list"),
        {
            "title": "Linked List Cycle",
            "slug": "linked-list-cycle",
            "description": "Detect a cycle.",
            "difficulty": "MEDIUM",
            "constraints": "1 <= n <= 1000",
            "tags": ["linked-list"],
            "is_published": True,
        },
        format="json",
    )

    assert create_response.status_code == 201
    problem_id = create_response.data["id"]
    detail_url = reverse(
        "problem-detail",
        kwargs={"slug": "linked-list-cycle"},
    )

    update_response = admin_client.patch(
        detail_url,
        {"title": "Linked List Cycle Detection"},
        format="json",
    )
    assert update_response.status_code == 200
    assert update_response.data["title"] == "Linked List Cycle Detection"

    delete_response = admin_client.delete(detail_url)
    assert delete_response.status_code == 204
    assert not Problem.objects.filter(id=problem_id).exists()


@pytest.mark.django_db
def test_problem_guide_create_update_and_retrieve(admin_client, user_client):
    create_response = admin_client.post(
        reverse("problem-list"),
        {
            "title": "Binary Search",
            "slug": "binary-search",
            "description": "Find target in sorted array.",
            "guide": "## Approach\n\nHalve the search space each iteration.",
            "difficulty": "EASY",
            "is_published": True,
        },
        format="json",
    )

    assert create_response.status_code == 201
    assert create_response.data["guide"] == "## Approach\n\nHalve the search space each iteration."

    detail_url = reverse("problem-detail", kwargs={"slug": "binary-search"})
    read_response = user_client.get(detail_url)
    assert read_response.status_code == 200
    assert read_response.data["guide"] == "## Approach\n\nHalve the search space each iteration."

    patch_response = admin_client.patch(
        detail_url,
        {"guide": "## Updated Guide\n\nUse `mid = (left + right) // 2`."},
        format="json",
    )
    assert patch_response.status_code == 200
    assert (
        patch_response.data["guide"]
        == "## Updated Guide\n\nUse `mid = (left + right) // 2`."
    )


@pytest.mark.django_db
def test_problem_starter_code_validation_and_persistence(admin_client, user_client):
    create_response = admin_client.post(
        reverse("problem-list"),
        {
            "title": "Valid Anagram",
            "slug": "valid-anagram",
            "description": "Check whether two strings are anagrams.",
            "starter_code": {
                " PYTHON ": "def is_anagram(s, t):\n    return False\n",
                "cpp": "bool isAnagram() { return false; }\n",
            },
            "difficulty": "EASY",
            "is_published": True,
        },
        format="json",
    )

    assert create_response.status_code == 201
    assert create_response.data["starter_code"] == {
        "python": "def is_anagram(s, t):\n    return False\n",
        "cpp": "bool isAnagram() { return false; }\n",
    }

    detail_url = reverse("problem-detail", kwargs={"slug": "valid-anagram"})
    read_response = user_client.get(detail_url)
    assert read_response.status_code == 200
    assert read_response.data["starter_code"]["python"].startswith("def is_anagram")

    bad_lang = admin_client.patch(
        detail_url,
        {"starter_code": {"rust": "fn main() {}"}},
        format="json",
    )
    assert bad_lang.status_code == 400
    assert "starter_code" in bad_lang.data

    bad_type = admin_client.patch(
        detail_url,
        {"starter_code": ["not", "a", "dict"]},
        format="json",
    )
    assert bad_type.status_code == 400
    assert "starter_code" in bad_type.data
