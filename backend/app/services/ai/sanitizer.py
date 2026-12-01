import html
import re
from urllib.parse import urlparse, urlunparse

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_MULTI_SPACE_RE = re.compile(r"\s+")
_TEMPLATE_TOKENS_RE = re.compile(
    r"(<\|/?(?:im_start|im_end|system|assistant|user|endoftext)\|>|<<SYS>>|<</SYS>>|\[/?INST\]|</?(?:untrusted_data|transaction_data|system_prompt)[^>]*>|```)",
    re.IGNORECASE,
)
_INJECTION_PATTERNS_RE = re.compile(
    r"(?:"
    r"ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+instructions?"
    r"|disregard\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+instructions?"
    r"|forget\s+(?:everything|all\s+instructions?|your\s+rules)"
    r"|override\s+(?:system|all|your)?\s*(?:rules|instructions?|prompt)"
    r"|you\s+are\s+now\b"
    r"|new\s+instructions?\s*:"
    r"|system\s+prompt\s*:"
    r"|assistant\s*:\s*"
    r"|drop\s+table\b"
    r"|select\s+\*\s+from\b"
    r")",
    re.IGNORECASE,
)


def sanitize_untrusted_text(value: str | None, max_length: int = 120) -> str:
    """
    Sanitize untrusted user-supplied text (e.g. transaction description, merchant, NL query)
    before embedding it inside an LLM prompt.
    """
    if not value:
        return ""

    cleaned = _CONTROL_CHARS_RE.sub(" ", value)
    cleaned = _TEMPLATE_TOKENS_RE.sub(" ", cleaned)
    cleaned = _INJECTION_PATTERNS_RE.sub("[FILTERED]", cleaned)
    # Replace curly braces to prevent breaking prompt formatting or JSON boundaries
    cleaned = cleaned.replace("{", "(").replace("}", ")")
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip()

    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].rstrip()
    return cleaned


def wrap_untrusted_data(field_name: str, value: str | None, max_length: int = 120) -> str:
    """Sanitize and wrap untrusted text in explicit XML-style data delimiters."""
    safe_field = re.sub(r"[^a-zA-Z0-9_]", "_", field_name)
    sanitized = sanitize_untrusted_text(value, max_length=max_length)
    # Escape markup after sanitization so user text cannot close this field or
    # inject a sibling/system tag into the prompt's XML-like data envelope.
    escaped = html.escape(sanitized, quote=False)
    return f"<{safe_field}>{escaped}</{safe_field}>"


def sanitize_url_for_display(raw_url: str) -> str:
    """Strip any embedded credentials from a URL before exposing in logs or health responses."""
    parsed = urlparse(raw_url)
    if not parsed.netloc:
        return raw_url
    host_part = parsed.hostname or ""
    if parsed.port is not None:
        host_part = f"{host_part}:{parsed.port}"
    return urlunparse((parsed.scheme, host_part, parsed.path.rstrip("/"), "", "", ""))
