from app.api.routes.ai import router as ai_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.auth import router as auth_router
from app.api.routes.budgets import router as budgets_router
from app.api.routes.transactions import router as transactions_router
from app.api.routes.receipts import router as receipts_router
from app.api.routes.savings_goals import router as savings_goals_router

__all__ = [
    "ai_router",
    "analytics_router",
    "auth_router",
    "budgets_router",
    "transactions_router",
    "receipts_router",
    "savings_goals_router",
]
