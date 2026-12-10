from datetime import date, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes.ai import get_ai_service
from app.core.database import Base, get_db
from app.main import app
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.ai import NaturalLanguageQueryRequest, NaturalLanguageQueryResponse
from app.services.ai.client import OllamaClient
from app.services.ai.service import AIService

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


def register_and_login(client, name: str, email: str) -> dict[str, str]:
    response = client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": "Password123!"},
    )
    assert response.status_code == 201
    token = client.post(
        "/auth/login",
        json={"email": email, "password": "Password123!"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


class FakeAIService:
    def __init__(self):
        self.queries = []

    def answer_query(self, db, user_id, request):
        self.queries.append(request.query)
        return NaturalLanguageQueryResponse(
            query=request.query,
            intent="summary",
            filters_applied={"period": "monthly"},
            answer="Your recorded income is INR 0.00 and expenses are INR 0.00.",
            data={"total_income": "0.00", "total_expenses": "0.00"},
            source="fallback",
            model=None,
        )

    def chat_response(self, db, user_id, message, history=None):
        previous_messages = [
            item["content"]
            for item in (history or [])
            if item.get("role") == "user"
        ]
        combined_query = " ".join(previous_messages + [message])

        return self.answer_query(
            db=db,
            user_id=user_id,
            request=NaturalLanguageQueryRequest(query=combined_query),
        )


def test_chat_persists_conversation_and_messages(client):
    headers = register_and_login(client, "Chat User", "chat-user@example.com")
    app.dependency_overrides[get_ai_service] = lambda: FakeAIService()

    response = client.post("/ai/chat", json={"message": "How much did I spend this month?"}, headers=headers)
    assert response.status_code == 200
    payload = response.json()
    conversation_id = payload["conversation_id"]
    assert payload["message"]["role"] == "assistant"
    assert payload["source"] == "fallback"

    detail = client.get(f"/ai/conversations/{conversation_id}", headers=headers)
    assert detail.status_code == 200
    assert [message["role"] for message in detail.json()["messages"]] == ["user", "assistant"]

    listed = client.get("/ai/conversations", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1


def test_chat_follow_up_uses_server_stored_prior_question(client):
    headers = register_and_login(client, "Followup User", "followup@example.com")
    fake_ai = FakeAIService()
    app.dependency_overrides[get_ai_service] = lambda: fake_ai

    first = client.post("/ai/chat", json={"message": "How much did I spend this month?"}, headers=headers)
    conversation_id = first.json()["conversation_id"]
    second = client.post(
        "/ai/chat",
        json={"conversation_id": conversation_id, "message": "What about food?"},
        headers=headers,
    )
    assert second.status_code == 200
    assert "How much did I spend this month?" in fake_ai.queries[-1]
    assert "What about food?" in fake_ai.queries[-1]


def test_conversation_cannot_be_read_or_deleted_by_another_user(client):
    owner_headers = register_and_login(client, "Owner", "owner-chat@example.com")
    other_headers = register_and_login(client, "Other", "other-chat@example.com")
    app.dependency_overrides[get_ai_service] = lambda: FakeAIService()

    created = client.post("/ai/chat", json={"message": "Show my spending"}, headers=owner_headers)
    conversation_id = created.json()["conversation_id"]

    assert client.get(f"/ai/conversations/{conversation_id}", headers=other_headers).status_code == 404
    assert client.post(
        "/ai/chat",
        json={"conversation_id": conversation_id, "message": "Continue this conversation"},
        headers=other_headers,
    ).status_code == 404
    assert client.delete(f"/ai/conversations/{conversation_id}", headers=other_headers).status_code == 404
    assert client.get("/ai/conversations", headers=other_headers).json() == []


def test_chat_requires_auth_and_rejects_blank_messages(client):
    assert client.post("/ai/chat", json={"message": "hello"}).status_code == 401
    headers = register_and_login(client, "Validation User", "validation-chat@example.com")
    assert client.post("/ai/chat", json={"message": "   "}, headers=headers).status_code == 422
    assert client.post("/ai/chat", json={"message": "x" * 301}, headers=headers).status_code == 422


def test_user_can_delete_own_conversation(client):
    headers = register_and_login(client, "Delete User", "delete-chat@example.com")
    app.dependency_overrides[get_ai_service] = lambda: FakeAIService()
    created = client.post("/ai/chat", json={"message": "Summarise my finances"}, headers=headers)
    conversation_id = created.json()["conversation_id"]

    deleted = client.delete(f"/ai/conversations/{conversation_id}", headers=headers)
    assert deleted.status_code == 204
    assert client.get(f"/ai/conversations/{conversation_id}", headers=headers).status_code == 404



def test_fallback_chat_supports_deterministic_monthly_comparison(client):
    register_and_login(client, "Compare User", "compare-chat@example.com")
    db = TestingSessionLocal()
    try:
        user = db.query(User).filter(User.email == "compare-chat@example.com").first()
        assert user is not None
        db.add_all([
            Transaction(
                user_id=user.id, amount=Decimal("100.00"), description="Previous month",
                category="Food", payment_method="UPI", transaction_type="expense",
                transaction_date=datetime(2026, 11, 10),
            ),
            Transaction(
                user_id=user.id, amount=Decimal("200.00"), description="Current month",
                category="Food", payment_method="UPI", transaction_type="expense",
                transaction_date=datetime(2026, 12, 1),
            ),
        ])
        db.commit()

        service = AIService(client=OllamaClient(enabled=False))
        result = service.answer_query(
            db=db,
            user_id=user.id,
            request=NaturalLanguageQueryRequest(
                query="Compare this month with last month",
                reference_date=date(2026, 12, 1),
            ),
        )
        assert result.intent == "period_comparison"
        assert result.data["current_expenses"] == "200.00"
        assert result.data["previous_expenses"] == "100.00"
        assert result.data["expense_change_percentage"] == 100.0
        assert "100.0% higher" in result.answer
    finally:
        db.close()



def test_fallback_chat_returns_largest_expenses_in_amount_order(client):
    register_and_login(client, "Largest User", "largest-chat@example.com")
    db = TestingSessionLocal()
    try:
        user = db.query(User).filter(User.email == "largest-chat@example.com").first()
        assert user is not None
        db.add_all([
            Transaction(
                user_id=user.id, amount=Decimal("45.00"), description="Small snack",
                category="Food", payment_method="UPI", transaction_type="expense",
                transaction_date=datetime(2026, 12, 1),
            ),
            Transaction(
                user_id=user.id, amount=Decimal("950.00"), description="Large grocery bill",
                category="Food", payment_method="UPI", transaction_type="expense",
                transaction_date=datetime(2026, 12, 2),
            ),
        ])
        db.commit()

        service = AIService(client=OllamaClient(enabled=False))
        result = service.answer_query(
            db=db,
            user_id=user.id,
            request=NaturalLanguageQueryRequest(
                query="What are my biggest expenses?",
                reference_date=date(2026, 12, 2),
            ),
        )
        assert result.intent == "top_transactions"
        assert result.data["transactions"][0]["description"] == "Large grocery bill"
        assert "INR 950.00" in result.answer
    finally:
        db.close()


def test_savings_goal_chat_uses_goal_evaluation_before_financial_summary(client):
    headers = register_and_login(client, "Savings User", "savings-goal@example.com")
    app.dependency_overrides[get_ai_service] = lambda: AIService(client=OllamaClient(enabled=False))

    response = client.post(
        "/ai/chat",
        json={
            "message": (
                "Assess my savings goal. I need to save ₹45,000 over 3 months. "
                "Total goal ₹50,000; already saved ₹5,000. Check my recorded income and expenses."
            )
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "fallback"
    assert "₹45,000 over 3 months" in payload["message"]["content"]
    assert "₹15,000 per month" in payload["message"]["content"]
