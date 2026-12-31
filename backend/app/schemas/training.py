from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

Category = Literal["Technical/Functional", "Behavioral"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=255)]
Location = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=255)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
Ids = Annotated[list[UUID], Field(min_length=1, max_length=500)]


class CatalogTrainingOut(BaseModel):
    """Everything an employee may see before selecting. Do not add duration, location,
    dates or trainer here: that would break the blind selection rule."""

    id: UUID
    title: str
    category: str
    description: str | None
    my_status: str | None = None


class TrainingIn(BaseModel):
    title: Title
    category: Category
    description: str | None = Field(default=None, max_length=5000)
    duration_days: int = Field(ge=1, le=60)
    location: Location
    status: Literal["Active", "Archived"] = "Active"
    feedback_form_id: UUID | None = None


class TrainingPatch(BaseModel):
    title: Title | None = None
    category: Category | None = None
    description: str | None = Field(default=None, max_length=5000)
    duration_days: int | None = Field(default=None, ge=1, le=60)
    location: Location | None = None
    status: Literal["Active", "Archived"] | None = None
    feedback_form_id: UUID | None = None


class ScheduleIn(BaseModel):
    ids: Ids
    start_date: date
    end_date: date | None = None


class CompleteIn(BaseModel):
    ids: Ids
    completion_date: date | None = None


class CancelIn(BaseModel):
    ids: Ids
    reason: Reason


class TrainingFeedbackIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comments: str | None = Field(default=None, max_length=2000)


class AssignIn(BaseModel):
    employee_id: UUID
    training_id: UUID


class TrainingFormFeedbackIn(BaseModel):
    answers: dict


class ReminderIn(BaseModel):
    cadre: str | None = None
    zone: str | None = None
