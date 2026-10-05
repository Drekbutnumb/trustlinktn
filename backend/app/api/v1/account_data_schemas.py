"""Request and answer shapes of the hidden accounts, "Mes données" and the account deletion
(`account_data.py`)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HiddenAccountOut(BaseModel):
    nickname: str
    name: str | None = Field(
        description="the public name of the store this account runs (a verified one), else null"
    )
    since: datetime = Field(description="when you hid it")


class HiddenAccountsOut(BaseModel):
    items: list[HiddenAccountOut] = Field(description="the latest first")
    limit: int = Field(description="how many accounts one member may hide")


class HideAccountIn(BaseModel):
    nickname: str = Field(
        min_length=1,
        max_length=40,
        description='the member\'s nickname, with or without the "@", any case',
    )


class DataExportQueuedOut(BaseModel):
    id: uuid.UUID
    status: Literal["queued"]
    created_at: datetime


class DataExportOut(BaseModel):
    id: uuid.UUID
    status: Literal["queued", "ready", "failed", "expired"]
    created_at: datetime
    ready_at: datetime | None
    expires_at: datetime | None = Field(description="the file is deleted from this moment")
    size_bytes: int | None
    download_url: str | None = Field(
        description="a link to the zip while it is ready (valid a few minutes: ask again for a "
        "new one), else null"
    )


class AccountDeletionIn(BaseModel):
    nickname: str = Field(
        min_length=1,
        max_length=40,
        description="your own nickname, typed to confirm",
    )
    password: str | None = Field(
        default=None,
        max_length=256,
        description="your password; may be left out only while the account has none",
    )


class AccountDeletionOut(BaseModel):
    due_at: datetime = Field(
        description="when the account will be deleted; signing in again before cancels it"
    )
