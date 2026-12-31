"""Official training feedback form used as the organisation default."""

from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import FeedbackForm, Training

DEFAULT_FORM_TITLE = "Training Feedback Form"
DEFAULT_FORM_DESCRIPTION = (
    "Maharashtra State Electricity Transmission Co. Ltd. (MSETCL) training feedback. "
    "1=Poor, 2=Fair, 3=Good, 4=Very good, 5=Excellent."
)

DEFAULT_QUESTIONS: list[dict] = [
    {
        "id": "a_design",
        "type": "rating",
        "label": "a) Design of training programme",
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_objectives",
        "type": "rating",
        "label": (
            "b) Does the training help you accomplish your objectives of performing "
            "better in your work responsibility?"
        ),
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_knowledge",
        "type": "rating",
        "label": "c) Did training help you gain new knowledge required to do your job effectively?",
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_methodology",
        "type": "rating",
        "label": (
            "d) Was the course methodology appropriate e.g. lectures, discussions at "
            "the classroom, case work etc?"
        ),
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_safety",
        "type": "rating",
        "label": "e) Will training improve your ability to follow related workplace safety practices?",
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_material",
        "type": "rating",
        "label": "f) Was the course material relevant and related to my work responsibility?",
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "a_depth",
        "type": "rating",
        "label": "g) Were topics covered in appropriate details and its depth?",
        "required": True,
        "section": "A) Training Content",
    },
    {
        "id": "b_accommodation",
        "type": "rating",
        "label": "a) Residential Accommodation including Housekeeping",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_food",
        "type": "rating",
        "label": "b) Food Quality and Service",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_classroom",
        "type": "rating",
        "label": "c) Classroom facilities and cleanliness",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_library",
        "type": "rating",
        "label": "d) Library Facilities",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_computer",
        "type": "rating",
        "label": "e) Computer facilities",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_recreation",
        "type": "rating",
        "label": "f) Recreation Facilities",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_admin",
        "type": "rating",
        "label": "g) Administrative support",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_recommend",
        "type": "rating",
        "label": "h) Will you recommend this training to a friend or a colleague?",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "b_overall",
        "type": "rating",
        "label": "i) How satisfied are you overall with this training program?",
        "required": True,
        "section": "B) To what extent are you satisfied with the following?",
    },
    {
        "id": "c_faculty",
        "type": "text",
        "label": "Topic / Faculty",
        "required": True,
        "section": "C) Faculty Evaluation",
    },
    {
        "id": "c_faculty_score",
        "type": "rating",
        "label": "Faculty Evaluation",
        "required": True,
        "section": "C) Faculty Evaluation",
    },
    {
        "id": "q1",
        "type": "text",
        "label": "Q1. What other topics would you like us to cover in future training program?",
        "required": True,
        "section": "Suggestions",
    },
    {
        "id": "q2",
        "type": "text",
        "label": "Q2. Do you have any suggestion regarding Faculty?",
        "required": True,
        "section": "Suggestions",
    },
    {
        "id": "q3",
        "type": "text",
        "label": "Q3. What are your suggestions to improving the training program?",
        "required": True,
        "section": "Suggestions",
    },
    {
        "id": "q4",
        "type": "text",
        "label": (
            "Q4. What are the immediate organizational improvements you will make by "
            "incorporating knowledge from this training program?"
        ),
        "required": True,
        "section": "Suggestions",
    },
    {
        "id": "signature",
        "type": "text",
        "label": "Participants Signature",
        "required": True,
        "section": "Suggestions",
    },
]


async def ensure_default_feedback_form(
    db: AsyncSession,
    org_id: UUID,
    created_by_id: UUID | None = None,
    *,
    attach_missing: bool = False,
) -> FeedbackForm:
    result = await db.execute(
        select(FeedbackForm).where(
            FeedbackForm.organization_id == org_id,
            FeedbackForm.is_default.is_(True),
        )
    )
    form = result.scalar_one_or_none()
    if form is None:
        existing = await db.execute(
            select(FeedbackForm).where(
                FeedbackForm.organization_id == org_id,
                FeedbackForm.title == DEFAULT_FORM_TITLE,
            )
        )
        form = existing.scalar_one_or_none()
    if form is None:
        form = FeedbackForm(
            organization_id=org_id,
            title=DEFAULT_FORM_TITLE,
            description=DEFAULT_FORM_DESCRIPTION,
            questions=DEFAULT_QUESTIONS,
            is_active=True,
            is_default=True,
            created_by_id=created_by_id,
        )
        db.add(form)
        await db.flush()
    elif not form.is_default:
        form.is_default = True
        await db.flush()

    if attach_missing:
        await db.execute(
            update(Training)
            .where(Training.organization_id == org_id, Training.feedback_form_id.is_(None))
            .values(feedback_form_id=form.id)
        )
        await db.flush()
    return form


async def ensure_default_forms_for_all_orgs(db: AsyncSession) -> None:
    from app.models import Organization

    result = await db.execute(select(Organization.id))
    for org_id in result.scalars():
        await ensure_default_feedback_form(db, org_id, attach_missing=True)
