from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.ai import (
    AIHealthResponse,
    CategorySuggestionRequest,
    CategorySuggestionResponse,
    NaturalLanguageQueryRequest,
    NaturalLanguageQueryResponse,
    SpendingExplanationRequest,
    SpendingExplanationResponse,
)
from app.services.ai.service import AIService

router = APIRouter(prefix="/ai", tags=["AI Companion"])


def get_ai_service() -> AIService:
    """Dependency provider for the centralised AI service."""
    return AIService()


@router.get("/health", response_model=AIHealthResponse)
def ai_health(
    current_user: User = Depends(get_current_user),
    ai_service: AIService = Depends(get_ai_service),
):
    """Check availability of the configured Ollama server and model."""
    return ai_service.get_health()


@router.post("/suggest-category", response_model=CategorySuggestionResponse)
def suggest_transaction_category(
    payload: CategorySuggestionRequest,
    current_user: User = Depends(get_current_user),
    ai_service: AIService = Depends(get_ai_service),
):
    """Suggest a transaction category from sanitized description and merchant details."""
    return ai_service.suggest_category(payload)


@router.post("/explain-spending", response_model=SpendingExplanationResponse)
def explain_user_spending(
    payload: SpendingExplanationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    ai_service: AIService = Depends(get_ai_service),
):
    """Explain the authenticated user's spending using deterministic backend metrics."""
    return ai_service.explain_spending(db=db, user_id=current_user.id, request=payload)


@router.post("/query", response_model=NaturalLanguageQueryResponse)
def query_financial_data(
    payload: NaturalLanguageQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    ai_service: AIService = Depends(get_ai_service),
):
    """Answer a natural-language financial question using controlled, user-scoped queries."""
    return ai_service.answer_query(db=db, user_id=current_user.id, request=payload)
