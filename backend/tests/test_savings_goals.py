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


def test_savings_goal_routes_are_retired_and_legacy_tables_remain_registered():
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.router.on_startup.clear()
    try:
        with TestClient(app) as client:
            assert client.get("/savings-goals/").status_code == 404
            assert "savings_goals" in Base.metadata.tables
            assert "savings_contributions" in Base.metadata.tables
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=test_engine)
