from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.savings_goal import SavingsContribution, SavingsGoal
from app.models.user import User
from app.schemas.savings_goal import (
    SavingsContributionCreate,
    SavingsGoalCreate,
    SavingsGoalResponse,
    SavingsGoalUpdate,
)

router = APIRouter(prefix="/savings-goals", tags=["Savings Goals"])


def serialize_goal(goal: SavingsGoal, db: Session) -> SavingsGoalResponse:
    saved = db.query(func.coalesce(func.sum(SavingsContribution.amount), 0)).filter(
        SavingsContribution.goal_id == goal.id
    ).scalar()
    saved_amount = Decimal(str(saved or 0)).quantize(Decimal("0.01"))
    remaining = max(Decimal("0.00"), goal.target_amount - saved_amount).quantize(Decimal("0.01"))
    progress = round(float(saved_amount / goal.target_amount * 100), 2) if goal.target_amount else 0.0
    return SavingsGoalResponse(
        id=goal.id,
        name=goal.name,
        target_amount=goal.target_amount,
        target_date=goal.target_date,
        saved_amount=saved_amount,
        remaining_amount=remaining,
        progress_percentage=progress,
        status="completed" if saved_amount >= goal.target_amount else "active",
        created_at=goal.created_at,
        contributions=goal.contributions,
    )


def get_owned_goal(goal_id: int, db: Session, user: User) -> SavingsGoal:
    goal = (
        db.query(SavingsGoal)
        .options(selectinload(SavingsGoal.contributions))
        .filter(SavingsGoal.id == goal_id, SavingsGoal.user_id == user.id)
        .first()
    )
    if goal is None:
        raise HTTPException(status_code=404, detail="Savings goal not found")
    return goal


@router.post("/", response_model=SavingsGoalResponse, status_code=status.HTTP_201_CREATED)
def create_savings_goal(
    payload: SavingsGoalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Goal name cannot be blank")
    if payload.target_date < date.today():
        raise HTTPException(status_code=422, detail="Target date must be today or later")
    goal = SavingsGoal(
        user_id=current_user.id,
        name=name,
        target_amount=payload.target_amount,
        target_date=payload.target_date,
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return serialize_goal(goal, db)


@router.get("/", response_model=list[SavingsGoalResponse])
def list_savings_goals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goals = (
        db.query(SavingsGoal)
        .options(selectinload(SavingsGoal.contributions))
        .filter(SavingsGoal.user_id == current_user.id)
        .order_by(SavingsGoal.target_date.asc(), SavingsGoal.created_at.desc())
        .all()
    )
    return [serialize_goal(goal, db) for goal in goals]


@router.get("/{goal_id}", response_model=SavingsGoalResponse)
def get_savings_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return serialize_goal(get_owned_goal(goal_id, db, current_user), db)


@router.patch("/{goal_id}", response_model=SavingsGoalResponse)
def update_savings_goal(
    goal_id: int,
    payload: SavingsGoalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goal = get_owned_goal(goal_id, db, current_user)
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates:
        updates["name"] = updates["name"].strip()
        if not updates["name"]:
            raise HTTPException(status_code=422, detail="Goal name cannot be blank")
    if updates.get("target_date") and updates["target_date"] < date.today():
        raise HTTPException(status_code=422, detail="Target date must be today or later")
    for field, value in updates.items():
        if value is None:
            raise HTTPException(status_code=422, detail=f"{field} cannot be null")
        setattr(goal, field, value)
    db.commit()
    db.refresh(goal)
    return serialize_goal(get_owned_goal(goal_id, db, current_user), db)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_savings_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goal = get_owned_goal(goal_id, db, current_user)
    db.delete(goal)
    db.commit()


@router.post("/{goal_id}/contributions", response_model=SavingsGoalResponse, status_code=status.HTTP_201_CREATED)
def add_savings_contribution(
    goal_id: int,
    payload: SavingsContributionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goal = get_owned_goal(goal_id, db, current_user)
    contribution = SavingsContribution(
        goal_id=goal.id,
        amount=payload.amount,
        note=payload.note.strip() if payload.note else None,
    )
    db.add(contribution)
    db.commit()
    return serialize_goal(get_owned_goal(goal_id, db, current_user), db)
