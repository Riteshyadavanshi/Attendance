from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.core.deps import CurrentUser, CurrentUserDep, DbSession, require_roles
from app.core.exceptions import NotFoundError
from app.core.roles import HR_ROLES
from app.models import OfficeLocation
from app.schemas import APIResponse, OfficeLocationCreate, OfficeLocationOut, OfficeLocationUpdate
from app.services import GeofenceService

router = APIRouter()


async def _active_locations(db: DbSession, org_id: UUID) -> list[OfficeLocation]:
    result = await db.execute(
        select(OfficeLocation)
        .where(OfficeLocation.organization_id == org_id, OfficeLocation.is_active.is_(True))
        .order_by(OfficeLocation.name, OfficeLocation.id)
    )
    return list(result.scalars())


@router.get("/current")
async def get_current_office_location(
    db: DbSession,
    user: CurrentUserDep,
    latitude: float | None = Query(None, ge=-90, le=90),
    longitude: float | None = Query(None, ge=-180, le=180),
):
    """The office that applies at the given position: one that contains it, else the nearest."""
    locations = await _active_locations(db, user.organization_id)
    if not locations:
        return APIResponse(data=None)
    if latitude is None or longitude is None:
        return APIResponse(data=_loc_data(locations[0]))

    def rank(loc: OfficeLocation) -> tuple[bool, float]:
        distance = GeofenceService.haversine_distance_m(
            latitude, longitude, float(loc.latitude), float(loc.longitude)
        )
        return distance > loc.radius_meters, distance

    return APIResponse(data=_loc_data(min(locations, key=rank)))


@router.get("")
async def list_office_locations(db: DbSession, user: CurrentUserDep):
    user.require_role(*HR_ROLES)
    locations = await _active_locations(db, user.organization_id)
    return APIResponse(data=[_loc_data(loc) for loc in locations])


@router.post("")
async def save_office_location(
    body: OfficeLocationCreate,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    """Add an office, or update the one that already has this name."""
    name = body.name.strip()
    locations = await _active_locations(db, user.organization_id)
    loc = next((item for item in locations if item.name.lower() == name.lower()), None)
    if not loc:
        loc = OfficeLocation(organization_id=user.organization_id)
        db.add(loc)
    loc.name = name
    loc.latitude = body.latitude
    loc.longitude = body.longitude
    loc.radius_meters = body.radius_meters
    loc.is_active = True
    await db.flush()
    return APIResponse(data=_loc_data(loc), message="Office saved")


def _loc_data(loc: OfficeLocation) -> dict:
    return {
        **OfficeLocationOut.model_validate(loc).model_dump(),
        "latitude": float(loc.latitude),
        "longitude": float(loc.longitude),
    }


@router.patch("/{location_id}")
async def update_office_location(
    location_id: UUID,
    body: OfficeLocationUpdate,
    db: DbSession,
    user: Annotated[CurrentUser, Depends(require_roles(*HR_ROLES))],
):
    loc = await db.get(OfficeLocation, location_id)
    if not loc or loc.organization_id != user.organization_id:
        raise NotFoundError("Office location")
    if body.name is not None:
        loc.name = body.name
    if body.latitude is not None:
        loc.latitude = body.latitude
    if body.longitude is not None:
        loc.longitude = body.longitude
    if body.radius_meters is not None:
        loc.radius_meters = body.radius_meters
    if body.is_active is not None:
        loc.is_active = body.is_active
    await db.flush()
    return APIResponse(data=_loc_data(loc))
