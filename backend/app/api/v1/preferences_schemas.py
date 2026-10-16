"""Shapes of the notification choices (ACC-4) and the saved delivery addresses (ACC-5)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.api.v1.profile_schemas import GovernorateOut

# ---------- notification choices ----------


ChannelCode = Literal["app", "whatsapp", "email", "push"]


class NotificationChannelOut(BaseModel):
    code: ChannelCode
    # app: always; whatsapp: always (the account's own number); email: only with a confirmed
    # address; push: only with a phone of the app registered (POST /me/push-devices) and signed in.
    # A choice can still be kept: it applies once the channel exists.
    available: bool


class NotificationGroupOut(BaseModel):
    """One line of the mixing desk: a group of events and its channels."""

    code: str = Field(examples=["orders"])
    app: bool
    whatsapp: bool
    email: bool
    push: bool = Field(description="the phone app's notifications (on by default)")
    locked: list[ChannelCode] = Field(
        description="channels that cannot be switched off (a dispute is always shown in the app)"
    )


class QuietHoursOut(BaseModel):
    """Hours of the day in Tunisian time: `start` is the first quiet hour, `end` the first hour
    that is not (22 -> 7: from 22:00 to 06:59)."""

    start: int = Field(ge=0, le=23)
    end: int = Field(ge=0, le=23)


class QuietHoursIn(QuietHoursOut):
    """The same two hours, sent."""


class NotificationSettingsOut(BaseModel):
    audience: Literal["buyer", "store"] = Field(
        description="which groups the account has: a verified store the store's, else the buyer's"
    )
    channels: list[NotificationChannelOut]
    groups: list[NotificationGroupOut]
    quiet_hours: QuietHoursOut | None


class NotificationSettingsIn(BaseModel):
    """Send only what changes. Unknown groups and channels are refused; `disputes.app` cannot be
    switched off. `quiet_hours: null` removes the quiet hours; leaving the key out keeps them."""

    groups: dict[str, dict[str, bool]] | None = Field(
        default=None,
        description="{group code: {channel: on or off}}",
        examples=[{"orders": {"whatsapp": False}}],
    )
    quiet_hours: QuietHoursIn | None = None


# ---------- the phones of the app (push notifications) ----------


PushToken = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=255)]


class PushDeviceIn(BaseModel):
    token: PushToken = Field(
        description="the Expo push token of this phone (getExpoPushTokenAsync)",
        examples=["ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"],
    )
    platform: Literal["android", "ios"]


class PushDeviceOut(BaseModel):
    """This phone, registered for push notifications for the sign-in that made the request (the
    token is not sent back)."""

    id: uuid.UUID = Field(description="send it back to `DELETE /me/push-devices/{id}`")
    platform: Literal["android", "ios"]
    created_at: datetime
    last_seen_at: datetime
    created: bool = Field(description="true: registered now; false: it already was (refreshed)")


# ---------- saved addresses ----------


class SavedAddressIn(BaseModel):
    label: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=40)] = Field(
        default=None, examples=["Maison"]
    )
    governorate_code: Annotated[str, StringConstraints(min_length=1, max_length=32)] = Field(
        description="a code of the governorates lookup (24)", examples=["sfax"]
    )
    city: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=80)] = None
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]
    recipient: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
    phone2: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=32)] = Field(
        default=None, description="a second number for the delivery person (never your own)"
    )
    note: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=200)] = Field(
        default=None, description="a word for the delivery person, kept with this address"
    )
    is_default: bool = Field(
        default=False, description="make it the default (the first address always is)"
    )


class SavedAddressPatchIn(BaseModel):
    """Send only the fields to change. `label`, `city`, `phone2` and `note` accept null (or an
    empty text) to clear; `address` and `recipient` cannot be empty. The default moves with
    `POST /me/addresses/{id}/default`."""

    label: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=40)] = None
    governorate_code: Annotated[str | None, StringConstraints(min_length=1, max_length=32)] = None
    city: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=80)] = None
    address: Annotated[
        str | None, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)
    ] = None
    recipient: Annotated[
        str | None, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)
    ] = None
    phone2: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=32)] = None
    note: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=200)] = None


class SavedAddressOut(BaseModel):
    id: uuid.UUID
    label: str | None
    governorate: GovernorateOut
    city: str | None
    address: str
    recipient: str
    phone2: str | None = Field(description="E.164, as you gave it")
    note: str | None
    is_default: bool


class SavedAddressesOut(BaseModel):
    items: list[SavedAddressOut] = Field(description="the default first, then the oldest first")
    default_note: str | None = Field(
        description="the word for the delivery person an order starts from"
    )


class DeliveryNoteIn(BaseModel):
    note: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=200)] = Field(
        description="null or an empty text removes it"
    )


class DeliveryNoteOut(BaseModel):
    note: str | None
