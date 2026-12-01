from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class AIChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=300)
    conversation_id: int | None = Field(default=None, gt=0)
    screen_context: str | None = Field(default=None, max_length=600)

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank")
        return value


class AIChatMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime


class AIConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    created_at: datetime
    updated_at: datetime


class AIConversationDetail(AIConversationSummary):
    messages: list[AIChatMessageResponse]


class AIChatResponse(BaseModel):
    conversation_id: int
    message: AIChatMessageResponse
    source: Literal["ai", "fallback"]
    model: str | None = None
    filters_applied: dict[str, Any] = Field(default_factory=dict)
    data: dict[str, Any] = Field(default_factory=dict)
