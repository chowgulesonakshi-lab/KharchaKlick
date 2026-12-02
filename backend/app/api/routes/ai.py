from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.ai_conversation import AIChatMessage, AIConversation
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
from app.schemas.ai_chat import (
    AIChatMessageResponse,
    AIChatRequest,
    AIChatResponse,
    AIConversationDetail,
    AIConversationSummary,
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


@router.get("/conversations", response_model=list[AIConversationSummary])
def list_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List only the authenticated user's saved AI conversations."""
    return (
        db.query(AIConversation)
        .filter(AIConversation.user_id == current_user.id)
        .order_by(AIConversation.updated_at.desc(), AIConversation.id.desc())
        .limit(50)
        .all()
    )


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetail)
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve a conversation and its messages, enforcing ownership on every lookup."""
    conversation = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id,
            AIConversation.user_id == current_user.id,
        )
        .first()
    )
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    messages = (
        db.query(AIChatMessage)
        .filter(
            AIChatMessage.conversation_id == conversation.id,
            AIChatMessage.user_id == current_user.id,
        )
        .order_by(AIChatMessage.created_at.asc(), AIChatMessage.id.asc())
        .all()
    )
    return AIConversationDetail(
        id=conversation.id,
        title=conversation.title,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=messages,
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a conversation only when it belongs to the authenticated user."""
    conversation = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id,
            AIConversation.user_id == current_user.id,
        )
        .first()
    )
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    db.delete(conversation)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/chat", response_model=AIChatResponse)
def chat_with_finance_assistant(
    payload: AIChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    ai_service: AIService = Depends(get_ai_service),
):
    """
    Persist a user-scoped chat turn and answer with the existing safe financial query engine.
    The LLM interprets the question; all financial figures are calculated by controlled queries.
    """
    conversation = None
    if payload.conversation_id is not None:
        conversation = (
            db.query(AIConversation)
            .filter(
                AIConversation.id == payload.conversation_id,
                AIConversation.user_id == current_user.id,
            )
            .first()
        )
        if conversation is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    else:
        title = payload.message.strip()
        if len(title) > 117:
            title = title[:117].rstrip() + "..."
        conversation = AIConversation(user_id=current_user.id, title=title)
        db.add(conversation)
        db.flush()

    prior_user_message = (
        db.query(AIChatMessage)
        .filter(
            AIChatMessage.conversation_id == conversation.id,
            AIChatMessage.user_id == current_user.id,
            AIChatMessage.role == "user",
        )
        .order_by(AIChatMessage.created_at.desc(), AIChatMessage.id.desc())
        .first()
    )

    # Carry the most recent user question into follow-ups so references such as
    # "what about food?" retain the earlier period without trusting client history.
    contextual_query = payload.message
    if prior_user_message is not None:
        prefix = "Previous question: "
        suffix = f". Current question: {payload.message}"
        available = max(0, 300 - len(prefix) - len(suffix))
        if available:
            prior_text = prior_user_message.content[:available]
            contextual_query = f"{prefix}{prior_text}{suffix}"

    user_message = AIChatMessage(
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="user",
        content=payload.message,
    )
    db.add(user_message)
    db.flush()

    history_rows = (
        db.query(AIChatMessage)
        .filter(
            AIChatMessage.conversation_id == conversation.id,
            AIChatMessage.user_id == current_user.id,
            AIChatMessage.id != user_message.id,
        )
        .order_by(AIChatMessage.created_at.desc(), AIChatMessage.id.desc())
        .limit(8)
        .all()
    )
    history = [
        {"role": item.role, "content": item.content}
        for item in reversed(history_rows)
    ]
    answer = ai_service.chat_response(
        db=db,
        user_id=current_user.id,
        message=payload.message,
        history=history,
    )

    assistant_message = AIChatMessage(
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="assistant",
        content=answer.answer,
    )
    db.add(assistant_message)
    conversation.updated_at = user_message.created_at
    db.commit()
    db.refresh(assistant_message)
    db.refresh(conversation)

    return AIChatResponse(
        conversation_id=conversation.id,
        message=AIChatMessageResponse.model_validate(assistant_message),
        source=answer.source,
        model=answer.model,
        filters_applied=answer.filters_applied,
        data=answer.data,
    )
