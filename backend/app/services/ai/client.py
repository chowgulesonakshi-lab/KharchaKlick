import json
import logging
import re
import time
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import settings
from app.services.ai.sanitizer import sanitize_url_for_display

logger = logging.getLogger("kharchaklick.ai")

T = TypeVar("T", bound=BaseModel)
_JSON_FENCE_RE = re.compile(r"^```(?:json)?\s*(.*?)\s*```$", re.DOTALL | re.IGNORECASE)


class AIServiceError(Exception):
    """Base exception for AI integration failures."""


class AIServiceDisabledError(AIServiceError):
    """Raised when AI features are disabled via configuration."""


class AIConnectionError(AIServiceError):
    """Raised when the Ollama server cannot be reached."""


class AITimeoutError(AIServiceError):
    """Raised when an Ollama request exceeds the configured timeout."""


class AIModelUnavailableError(AIServiceError):
    """Raised when the requested Ollama model is not available."""


class AIInvalidResponseError(AIServiceError):
    """Raised when the Ollama response cannot be parsed or fails Pydantic validation."""


class OllamaClient:
    """Centralised HTTP client for interacting with Ollama using structured JSON outputs."""

    def __init__(
        self,
        base_url: str | None = None,
        model: str | None = None,
        timeout_seconds: float | None = None,
        max_retries: int | None = None,
        retry_backoff_seconds: float | None = None,
        temperature: float | None = None,
        enabled: bool | None = None,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model or settings.OLLAMA_MODEL
        self.timeout_seconds = timeout_seconds if timeout_seconds is not None else settings.AI_TIMEOUT_SECONDS
        self.max_retries = max_retries if max_retries is not None else settings.AI_MAX_RETRIES
        self.retry_backoff_seconds = (
            retry_backoff_seconds
            if retry_backoff_seconds is not None
            else settings.AI_RETRY_BACKOFF_SECONDS
        )
        self.temperature = temperature if temperature is not None else settings.AI_TEMPERATURE
        self.enabled = enabled if enabled is not None else settings.AI_ENABLED
        self._injected_http_client = http_client

    def _get_client(self, timeout: float) -> tuple[httpx.Client, bool]:
        if self._injected_http_client is not None:
            return self._injected_http_client, False
        return httpx.Client(timeout=timeout), True

    @staticmethod
    def _extract_json_text(raw_content: str) -> str:
        stripped = raw_content.strip()
        fenced = _JSON_FENCE_RE.match(stripped)
        if fenced:
            return fenced.group(1).strip()
        return stripped

    @staticmethod
    def _model_matches(target_model: str, available_names: list[str]) -> bool:
        normalized_target = target_model.strip().lower()
        for name in available_names:
            candidate = name.strip().lower()
            if candidate == normalized_target:
                return True
            if ":" not in normalized_target and candidate == f"{normalized_target}:latest":
                return True
        return False

    def check_health(self) -> dict[str, Any]:
        """Check Ollama reachability and whether the configured model is installed."""
        safe_url = sanitize_url_for_display(self.base_url)
        if not self.enabled:
            return {
                "status": "disabled",
                "ai_enabled": False,
                "model": self.model,
                "model_available": False,
                "base_url": safe_url,
                "message": "AI integration is disabled by configuration.",
            }

        client, should_close = self._get_client(timeout=min(self.timeout_seconds, 5.0))
        try:
            response = client.get(f"{self.base_url}/api/tags")
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict):
                raise AIInvalidResponseError("Invalid /api/tags payload structure")

            models = payload.get("models")
            if not isinstance(models, list):
                raise AIInvalidResponseError("Invalid /api/tags models collection")

            model_names: list[str] = []
            for item in models:
                if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                    raise AIInvalidResponseError("Invalid model entry in /api/tags response")
                if item["name"].strip():
                    model_names.append(item["name"])
            model_available = self._model_matches(self.model, model_names)
            if not model_available:
                return {
                    "status": "unavailable",
                    "ai_enabled": True,
                    "model": self.model,
                    "model_available": False,
                    "base_url": safe_url,
                    "message": f"Ollama is reachable, but model '{self.model}' is not available.",
                }

            return {
                "status": "available",
                "ai_enabled": True,
                "model": self.model,
                "model_available": True,
                "base_url": safe_url,
                "message": "AI service and configured model are available.",
            }
        except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError, ValueError, AIInvalidResponseError) as exc:
            logger.warning("AI health check failed: error_type=%s", type(exc).__name__)
            return {
                "status": "unavailable",
                "ai_enabled": True,
                "model": self.model,
                "model_available": False,
                "base_url": safe_url,
                "message": "Ollama service is currently unreachable or returned an invalid status.",
            }
        finally:
            if should_close:
                client.close()

    def generate_text(
        self,
        messages: list[dict[str, str]],
        operation: str = "chat_response",
    ) -> str:
        """Generate a natural-language assistant reply from a bounded chat history."""
        if not self.enabled:
            raise AIServiceDisabledError("AI integration is disabled by configuration.")

        payload = {
            "model": self.model,
            "messages": messages[-12:],
            "stream": False,
            "options": {
                "temperature": max(self.temperature, 0.3),
                "num_predict": 256,
            },
            "keep_alive": "5m",
        }
        last_error: AIServiceError | None = None
        for attempt in range(1, self.max_retries + 2):
            started = time.monotonic()
            client, should_close = self._get_client(timeout=self.timeout_seconds)
            try:
                response = client.post(
                    f"{self.base_url}/api/chat",
                    json=payload,
                    timeout=self.timeout_seconds,
                )
                if response.status_code == 404:
                    raise AIModelUnavailableError(f"Requested model '{self.model}' was not found on Ollama.")
                if response.status_code >= 500:
                    raise AIConnectionError(f"Ollama server returned HTTP {response.status_code}.")
                if response.status_code >= 400:
                    raise AIInvalidResponseError(f"Ollama rejected request with HTTP {response.status_code}.")
                body = response.json()
                message = body.get("message") if isinstance(body, dict) else None
                content = message.get("content") if isinstance(message, dict) else None
                if not isinstance(content, str) or not content.strip():
                    raise AIInvalidResponseError("Ollama response omitted message.content.")
                logger.info(
                    "AI chat succeeded: operation=%s model=%s attempt=%d duration_ms=%.1f",
                    operation, self.model, attempt, (time.monotonic() - started) * 1000,
                )
                return content.strip()
            except (AIModelUnavailableError, AIInvalidResponseError):
                raise
            except httpx.TimeoutException as exc:
                last_error = AITimeoutError("Ollama chat request timed out.")
            except (httpx.HTTPError, AIConnectionError) as exc:
                last_error = AIConnectionError("Unable to reach Ollama service.")
            finally:
                if should_close:
                    client.close()
            if attempt <= self.max_retries and self.retry_backoff_seconds > 0:
                time.sleep(self.retry_backoff_seconds * attempt)
        assert last_error is not None
        raise last_error

    def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        operation: str = "ai_generate",
        model: str | None = None,
    ) -> T:
        """
        Send a chat completion request to Ollama with JSON output formatting,
        retry transient errors, and strictly validate the response using Pydantic.
        """
        if not self.enabled:
            raise AIServiceDisabledError("AI integration is disabled by configuration.")

        target_model = model or self.model
        request_payload = {
            "model": target_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "format": "json",
            "options": {
                "temperature": self.temperature,
            },
        }

        last_error: AIServiceError | None = None
        total_attempts = self.max_retries + 1

        for attempt in range(1, total_attempts + 1):
            started = time.monotonic()
            client, should_close = self._get_client(timeout=self.timeout_seconds)
            try:
                response = client.post(
                    f"{self.base_url}/api/chat",
                    json=request_payload,
                    timeout=self.timeout_seconds,
                )

                if response.status_code == 404:
                    raise AIModelUnavailableError(
                        f"Requested model '{target_model}' was not found on Ollama."
                    )

                if response.status_code >= 500:
                    raise AIConnectionError(
                        f"Ollama server returned transient HTTP {response.status_code}."
                    )

                if response.status_code >= 400:
                    raise AIInvalidResponseError(
                        f"Ollama rejected request with HTTP {response.status_code}."
                    )

                raw_body = response.json()
                message = raw_body.get("message") if isinstance(raw_body, dict) else None
                content = message.get("content") if isinstance(message, dict) else None
                if not isinstance(content, str) or not content.strip():
                    raise AIInvalidResponseError("Ollama response omitted message.content.")

                json_text = self._extract_json_text(content)
                parsed_json = json.loads(json_text)
                validated = response_model.model_validate(parsed_json)

                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.info(
                    "AI request succeeded: operation=%s model=%s attempt=%d duration_ms=%.1f",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                )
                return validated

            except (AIModelUnavailableError, AIInvalidResponseError) as exc:
                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.warning(
                    "AI request failed (non-retryable): operation=%s model=%s attempt=%d duration_ms=%.1f error_type=%s",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                    type(exc).__name__,
                )
                raise
            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.warning(
                    "AI output validation failed: operation=%s model=%s attempt=%d duration_ms=%.1f error_type=%s",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                    type(exc).__name__,
                )
                raise AIInvalidResponseError("AI output failed structured validation.") from exc
            except httpx.TimeoutException as exc:
                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.warning(
                    "AI request timed out: operation=%s model=%s attempt=%d duration_ms=%.1f",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                )
                last_error = AITimeoutError("Ollama request timed out.")
            except (httpx.ConnectError, httpx.RemoteProtocolError, httpx.NetworkError, AIConnectionError) as exc:
                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.warning(
                    "AI connection error: operation=%s model=%s attempt=%d duration_ms=%.1f error_type=%s",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                    type(exc).__name__,
                )
                last_error = AIConnectionError("Unable to reach Ollama service.")
            except httpx.HTTPError as exc:
                elapsed_ms = round((time.monotonic() - started) * 1000, 1)
                logger.warning(
                    "AI HTTP client error: operation=%s model=%s attempt=%d duration_ms=%.1f error_type=%s",
                    operation,
                    target_model,
                    attempt,
                    elapsed_ms,
                    type(exc).__name__,
                )
                last_error = AIConnectionError("HTTP transport error communicating with Ollama.")
            finally:
                if should_close:
                    client.close()

            if attempt < total_attempts and self.retry_backoff_seconds > 0:
                time.sleep(self.retry_backoff_seconds * attempt)

        assert last_error is not None
        raise last_error
