from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import app

test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture()
def client():
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.router.on_startup.clear()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture()
def user_headers(client):
    client.post(
        "/auth/register",
        json={"name": "Savings User", "email": "savings@example.com", "password": "Password123!"},
    )
    token = client.post(
        "/auth/login",
        json={"email": "savings@example.com", "password": "Password123!"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def other_user_headers(client):
    client.post(
        "/auth/register",
        json={"name": "Other User", "email": "other-savings@example.com", "password": "Password123!"},
    )
    token = client.post(
        "/auth/login",
        json={"email": "other-savings@example.com", "password": "Password123!"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def goal_payload():
    return {
        "name": "New laptop",
        "target_amount": "50000.00",
        "target_date": (date.today() + timedelta(days=120)).isoformat(),
    }


def test_create_goal_and_add_contributions_updates_progress(client, user_headers):
    created = client.post("/savings-goals/", json=goal_payload(), headers=user_headers)
    assert created.status_code == 201
    goal = created.json()
    assert goal["name"] == "New laptop"
    assert goal["saved_amount"] == "0.00"
    assert goal["remaining_amount"] == "50000.00"
    assert goal["progress_percentage"] == 0

    first = client.post(
        f"/savings-goals/{goal['id']}/contributions",
        json={"amount": "5000.00", "note": "First deposit"},
        headers=user_headers,
    )
    assert first.status_code == 201
    assert first.json()["saved_amount"] == "5000.00"
    assert first.json()["remaining_amount"] == "45000.00"
    assert first.json()["progress_percentage"] == 10
    assert first.json()["contributions"][0]["note"] == "First deposit"

    second = client.post(
        f"/savings-goals/{goal['id']}/contributions",
        json={"amount": "45000.00"},
        headers=user_headers,
    )
    assert second.status_code == 201
    assert second.json()["status"] == "completed"
    assert second.json()["progress_percentage"] == 100


def test_goal_crud_and_user_isolation(client, user_headers, other_user_headers):
    created = client.post("/savings-goals/", json=goal_payload(), headers=user_headers)
    goal_id = created.json()["id"]

    assert client.get("/savings-goals/", headers=user_headers).json()[0]["id"] == goal_id
    assert client.get("/savings-goals/", headers=other_user_headers).json() == []
    assert client.get(f"/savings-goals/{goal_id}", headers=other_user_headers).status_code == 404
    assert client.patch(
        f"/savings-goals/{goal_id}",
        json={"name": "Updated laptop"},
        headers=user_headers,
    ).status_code == 200
    assert client.delete(f"/savings-goals/{goal_id}", headers=user_headers).status_code == 204
    assert client.get("/savings-goals/", headers=user_headers).json() == []


def test_goal_rejects_past_date_and_non_positive_contribution(client, user_headers):
    past_goal = {**goal_payload(), "target_date": (date.today() - timedelta(days=1)).isoformat()}
    assert client.post("/savings-goals/", json=past_goal, headers=user_headers).status_code == 422

    created = client.post("/savings-goals/", json=goal_payload(), headers=user_headers).json()
    invalid = client.post(
        f"/savings-goals/{created['id']}/contributions",
        json={"amount": "0"},
        headers=user_headers,
    )
    assert invalid.status_code == 422
