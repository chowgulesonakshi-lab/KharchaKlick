from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.api.routes.ai import router as ai_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.auth import router as auth_router
from app.api.routes.budgets import router as budgets_router
from app.api.routes.receipts import router as receipts_router
from app.api.routes.transactions import router as transactions_router
from app.core.config import settings
from app.core.database import Base, engine
from app.models.ai_conversation import AIChatMessage, AIConversation  # noqa: F401 - registers model metadata
from app.models.budget import Budget  # noqa: F401 - registers model metadata
from app.models.transaction import Transaction  # noqa: F401 - registers model metadata
from app.models.receipt_scan import ReceiptScan  # noqa: F401 - registers model metadata
from app.models.user import User  # noqa: F401 - registers model metadata
from app.models.savings_goal import SavingsContribution, SavingsGoal  # noqa: F401 - registers model metadata

app = FastAPI(
    title="KharchaKlick API",
    description="AI-powered personal expense companion",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def create_database_tables():
    Base.metadata.create_all(bind=engine)
    # create_all does not alter existing tables; add the new optional column safely.
    columns = {column["name"] for column in inspect(engine).get_columns("transactions")}
    if "recurrence" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE transactions ADD COLUMN recurrence VARCHAR(10) NOT NULL DEFAULT 'none'"))


app.include_router(auth_router)
app.include_router(transactions_router)
app.include_router(budgets_router)
app.include_router(analytics_router)
app.include_router(ai_router)
app.include_router(receipts_router)


@app.get("/")
def root():
    return {
        "message": "Welcome to KharchaKlick API",
        "status": "running",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}
