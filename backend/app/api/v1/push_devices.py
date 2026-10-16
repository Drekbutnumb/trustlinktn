"""The phones of the app that get push notifications (Expo): register this one, stop it.

The phone sends its Expo push token once signed in (and again at every start: it says "still
here"); the token belongs to that sign-in and stops with it (the sign-out, signing the device out,
signing the others out, an account deletion asked for). What is pushed follows the notification
choices (`push` channel of `GET /me/notification-settings`, quiet hours included). Logic lives in
`app.services.push`; these routes only translate.
"""

from typing import Annotated

from fastapi import APIRouter, Path, Response, status

from app.api.deps import Claims, CurrentUserAllowSuspended, DbSession
from app.api.v1.preferences_schemas import PushDeviceIn, PushDeviceOut
from app.services.push import devices

router = APIRouter(prefix="/api/v1/me", tags=["notification settings"])


@router.post(
    "/push-devices",
    response_model=PushDeviceOut,
    responses={201: {"model": PushDeviceOut, "description": "registered now (`created: true`)"}},
    summary="Register this phone for push notifications",
)
async def register_push_device(
    body: PushDeviceIn,
    response: Response,
    user: CurrentUserAllowSuspended,
    claims: Claims,
    session: DbSession,
) -> PushDeviceOut:
    """Signed-in user (a suspended account too: disputes and appeals still reach her). Registers
    the Expo push token of the phone making the request, for this sign-in. Idempotent: sending the
    same token again answers `200` with `created: false` (it refreshes `last_seen_at`); a new
    registration answers `201`. A token another sign-in had (the phone signed in to another
    account) moves here; a new token of this sign-in replaces its previous one.

    Errors: `422 invalid_push_token` (not `ExponentPushToken[...]` / `ExpoPushToken[...]`),
    `422 invalid_input`."""
    device, created = await devices.register(
        session, user.id, claims.session_id, body.token, body.platform
    )
    await session.commit()
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return PushDeviceOut(
        id=device.id,
        platform=device.platform,  # type: ignore[arg-type]
        created_at=device.created_at,
        last_seen_at=device.last_seen_at,
        created=created,
    )


@router.delete(
    "/push-devices/{key}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="This phone stops getting push notifications",
)
async def unregister_push_device(
    key: Annotated[
        str,
        Path(
            min_length=10,
            max_length=255,
            description="the Expo push token (URL-encoded) or the id the registration returned",
        ),
    ],
    user: CurrentUserAllowSuspended,
    session: DbSession,
) -> None:
    """Signed-in user (a suspended account too). The phone stops getting pushes (its row is kept,
    stopped). Saying it again is fine. No body.

    Errors: `404 push_device_not_found` (no phone of hers with that token or id),
    `422 invalid_push_token`."""
    await devices.unregister(session, user.id, key)
    await session.commit()
