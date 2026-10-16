"""Settings page, the notification choices and the saved addresses (build map ACC-4, ACC-5).

Notifications: what the account is told and where (the bell, WhatsApp, e-mail, push), by group of
events, and its quiet hours; the choices apply to every notification the app sends (`notify_user`
and the senders read them). Addresses: up to five delivery addresses, one default, each with its
governorate, a second number and a word for the delivery person; they are encrypted and read in
clear only by their owner. Logic lives in `app.services.preferences` and `app.services.addresses`;
these routes only translate.
"""

import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import CurrentUser, DbSession
from app.api.v1.preferences_schemas import (
    DeliveryNoteIn,
    DeliveryNoteOut,
    NotificationSettingsIn,
    NotificationSettingsOut,
    SavedAddressesOut,
    SavedAddressIn,
    SavedAddressOut,
    SavedAddressPatchIn,
)
from app.core.crypto import get_crypto
from app.services.addresses.service import AddressService
from app.services.preferences.service import NotificationSettingsService

router = APIRouter(prefix="/api/v1/me")


@router.get(
    "/notification-settings",
    response_model=NotificationSettingsOut,
    tags=["notification settings"],
    summary="My notification choices",
)
async def get_notification_settings(
    user: CurrentUser, session: DbSession
) -> NotificationSettingsOut:
    """Signed-in. The groups of events of my audience (a verified store has the store's groups,
    anyone else the buyer's), each with its channels (`app` = the bell, `whatsapp`, `email`,
    `push` = the phone app) and the channels that cannot be switched off (`locked`: a dispute is
    always shown in the app); which channels exist for me (`email`: only with a confirmed address;
    `push`: only with a phone of the app signed in and registered, `POST /me/push-devices`; a
    choice is kept until then); and my quiet hours (hours of the day in Tunisian time, `null` =
    none): inside them WhatsApp, e-mail and push wait until they end, the bell does not (a new
    sign-in alert is a security alert: it is sent at once)."""
    return await NotificationSettingsService(session).get(user)


@router.put(
    "/notification-settings",
    response_model=NotificationSettingsOut,
    tags=["notification settings"],
    summary="Change my notification choices",
)
async def put_notification_settings(
    body: NotificationSettingsIn, user: CurrentUser, session: DbSession
) -> NotificationSettingsOut:
    """Signed-in. Send only what changes: `groups` as `{group code: {channel: on or off}}` and/or
    `quiet_hours` as `{start, end}` (0-23; `null` removes them, leaving the key out keeps them).
    All or nothing. Returns the whole state, like the GET.

    Errors: `422 unknown_group` (not a group of my audience), `422 unknown_channel`,
    `422 locked_channel` (`disputes.app` cannot be switched off), `422 invalid_quiet_hours`
    (the start and the end must differ), `422 invalid_input` (hours outside 0-23)."""
    out = await NotificationSettingsService(session).update(user, body)
    await session.commit()
    return out


@router.get(
    "/addresses",
    response_model=SavedAddressesOut,
    tags=["saved addresses"],
    summary="My saved delivery addresses",
)
async def list_my_addresses(user: CurrentUser, session: DbSession) -> SavedAddressesOut:
    """Signed-in. My addresses in clear (the default first, then the oldest first) and the default
    word for the delivery person (`default_note`). The ordering page starts from the default
    address and its note (else `default_note`); an order keeps its own copy."""
    return await AddressService(session, get_crypto()).listing(user)


@router.post(
    "/addresses",
    response_model=SavedAddressOut,
    status_code=status.HTTP_201_CREATED,
    tags=["saved addresses"],
    summary="Save a delivery address",
)
async def create_my_address(
    body: SavedAddressIn, user: CurrentUser, session: DbSession
) -> SavedAddressOut:
    """Signed-in. Address and recipient are required; the governorate is a code of the 24. The
    second number is normalized (Tunisian numbers by default). The first address becomes the
    default; `is_default: true` makes this one the default.

    Errors: `409 addresses_full` (at most `addresses_max`, 5), `422 invalid_governorate`,
    `422 invalid_phone`, `422 own_phone` (the second number is my own), `422 invalid_input`."""
    out = await AddressService(session, get_crypto()).create(user, body)
    await session.commit()
    return out


@router.patch(
    "/addresses/{address_id}",
    response_model=SavedAddressOut,
    tags=["saved addresses"],
    summary="Change a delivery address",
)
async def update_my_address(
    address_id: uuid.UUID, body: SavedAddressPatchIn, user: CurrentUser, session: DbSession
) -> SavedAddressOut:
    """Signed-in. Send only the fields to change (`label`, `city`, `phone2` and `note`
    accept null to clear). The default moves with `POST /me/addresses/{id}/default`.

    Errors: `404 address_not_found`, `422 invalid_governorate`, `422 invalid_phone`,
    `422 own_phone`, `422 address_required` (address, recipient or governorate sent as null),
    `422 invalid_input`."""
    out = await AddressService(session, get_crypto()).update(user, address_id, body)
    await session.commit()
    return out


@router.delete(
    "/addresses/{address_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["saved addresses"],
    summary="Delete a delivery address",
)
async def delete_my_address(
    address_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    """Signed-in. The address is kept out of sight (soft delete). When it was the
    default, the oldest address left becomes the default.

    Errors: `404 address_not_found`."""
    await AddressService(session, get_crypto()).remove(user, address_id)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/addresses/{address_id}/default",
    response_model=SavedAddressOut,
    tags=["saved addresses"],
    summary="Make a delivery address the default",
)
async def set_default_address(
    address_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> SavedAddressOut:
    """Signed-in. This address becomes the default (the previous one stops being it).
    Doing it twice is fine. Errors: `404 address_not_found`."""
    out = await AddressService(session, get_crypto()).make_default(user, address_id)
    await session.commit()
    return out


@router.put(
    "/delivery-note",
    response_model=DeliveryNoteOut,
    tags=["saved addresses"],
    summary="Set my default word for the delivery person",
)
async def put_delivery_note(
    body: DeliveryNoteIn, user: CurrentUser, session: DbSession
) -> DeliveryNoteOut:
    """Signed-in. The word an order starts from ("sonner deux fois"): at most 200 characters;
    `null` or an empty text removes it. An address's own note comes first when it has one."""
    note = await AddressService(session, get_crypto()).set_default_note(user, body.note)
    await session.commit()
    return DeliveryNoteOut(note=note)
