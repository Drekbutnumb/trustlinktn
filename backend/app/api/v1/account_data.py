"""Hidden accounts, "Mes données" and account deletion (build map 8b-2, ACC-7): the settings page's
Confidentialité section.

Everything is the signed-in person's own (a suspended account too: her data and her right to leave
stay). Logic lives in `app.services.account_data`; these routes only translate.
"""

from typing import Annotated

from fastapi import APIRouter, Path, Request, status

from app.api.deps import (
    AppSettings,
    CurrentUserAllowSuspended,
    DbSession,
    EmailSenderDep,
    RedisDep,
)
from app.api.v1.account_data_schemas import (
    AccountDeletionIn,
    AccountDeletionOut,
    DataExportOut,
    DataExportQueuedOut,
    HiddenAccountOut,
    HiddenAccountsOut,
    HideAccountIn,
)
from app.core.crypto import get_crypto
from app.models.users import DataExport
from app.services.account_data.deletion import DeletionService
from app.services.account_data.export import ExportService, shown_status
from app.services.account_data.hidden_accounts import HiddenAccount, HiddenAccountsService
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1/me", tags=["account"])

Nickname = Annotated[
    str, Path(description='a nickname of `GET /me/hidden-accounts` (with or without the "@")')
]


def _hidden_out(item: HiddenAccount) -> HiddenAccountOut:
    return HiddenAccountOut(nickname=item.nickname, name=item.name, since=item.since)


# ---------- the accounts she hides ----------


@router.get(
    "/hidden-accounts",
    response_model=HiddenAccountsOut,
    summary="The accounts I no longer want to see",
)
async def list_hidden_accounts(
    user: CurrentUserAllowSuspended, session: DbSession
) -> HiddenAccountsOut:
    """Signed-in user (a suspended account too). The accounts you hide, the latest first, and how
    many you may hide (`limit`). A hidden account's posts, comments, answers and questions no
    longer show to you in the communities, the search and under products, and you are not told
    of what it writes. Nothing else changes: orders, messages around an order, disputes, reports,
    Vérifier and a store's facts stay as they are."""
    service = HiddenAccountsService(session)
    items = await service.listing(user)
    return HiddenAccountsOut(items=[_hidden_out(i) for i in items], limit=await service.limit())


@router.post("/hidden-accounts", response_model=HiddenAccountOut, summary="Hide an account")
async def hide_account(
    body: HideAccountIn, user: CurrentUserAllowSuspended, session: DbSession
) -> HiddenAccountOut:
    """Signed-in user (a suspended account too). Hides a member by nickname (with or without the
    "@"). Hiding twice is fine (the first date stays). It changes only what you read.

    Errors: `404 not_found` (no member with this nickname), `422 cannot_hide_self`, `409
    too_many_hidden` (over `hidden_accounts_max`, 200: show one again first)."""
    item = await HiddenAccountsService(session).hide(user, body.nickname)
    await session.commit()
    return _hidden_out(item)


@router.delete(
    "/hidden-accounts/{nickname}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Show an account again",
)
async def show_account_again(
    nickname: Nickname, user: CurrentUserAllowSuspended, session: DbSession
) -> None:
    """Signed-in user (a suspended account too). Takes the hide off: the account shows to you
    again (the row stays, with the date it ended). Nothing happens when you were not hiding it.
    No body.

    Errors: `404 not_found` (no member with this nickname)."""
    await HiddenAccountsService(session).show_again(user, nickname)
    await session.commit()


# ---------- Mes données ----------


def _export_out(request: Request, settings, row: DataExport, minutes: int) -> DataExportOut:
    state = shown_status(row)
    url = None
    if state == "ready" and row.object_key:
        url = request.app.state.s3_public.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.s3_bucket_evidence, "Key": row.object_key},
            ExpiresIn=minutes * 60,
        )
    return DataExportOut(
        id=row.id,
        status=state,  # type: ignore[arg-type]
        created_at=row.created_at,
        ready_at=row.ready_at,
        expires_at=row.expires_at,
        size_bytes=row.size_bytes,
        download_url=url,
    )


@router.post(
    "/data-export",
    response_model=DataExportQueuedOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Ask for a copy of my data",
)
async def request_data_export(
    user: CurrentUserAllowSuspended, session: DbSession
) -> DataExportQueuedOut:
    """Signed-in user (a suspended account too). Asks for ONE zip of JSON files with what
    TrustLinkTN keeps on you: your account, addresses, notification choices, devices, the disputes
    you filed and the answers you wrote, your orders, ratings and messages, your posts and comments,
    what you saved, your tickets, who looked at your record, and, for a store, its products and
    orders (without any buyer). It holds nobody else's phone number or address, nobody who reported
    you, and nobody's evidence but your own: the files you uploaded yourself are listed and their
    originals are in `files/` (never a masked copy, never another person's file; above
    `data_export_files_max_mb`, 200, the zip holds the lists only and `manifest.json` says so). A
    job builds it; you are told in the bell (`account.data_export_ready`) and `GET /me/data-export`
    gives the link. One copy every `data_export_every_hours` (24).

    Errors: `409 export_too_soon` (with `next_at`)."""
    row = await ExportService(session, get_crypto()).request(user)
    await session.commit()
    return DataExportQueuedOut(id=row.id, status="queued", created_at=row.created_at)


@router.get(
    "/data-export",
    response_model=DataExportOut | None,
    summary="My latest copy of my data",
)
async def get_data_export(
    request: Request, user: CurrentUserAllowSuspended, session: DbSession, settings: AppSettings
) -> DataExportOut | None:
    """Signed-in user (a suspended account too). Your latest copy (or `null` when you never asked
    for one): `queued` (being built), `ready` (with a `download_url` valid
    `data_export_link_minutes`, 15: ask again for a new link), `failed` (ask again) or `expired`
    (the file was deleted after `data_export_ttl_hours`, 72)."""
    row = await ExportService(session, get_crypto()).latest(user)
    if row is None:
        return None
    minutes = int(await get_setting(session, "data_export_link_minutes"))
    return _export_out(request, settings, row, minutes)


# ---------- Supprimer mon compte ----------


@router.post(
    "/deletion",
    response_model=AccountDeletionOut,
    summary="Delete my account (in 14 days)",
)
async def request_account_deletion(
    body: AccountDeletionIn,
    user: CurrentUserAllowSuspended,
    session: DbSession,
    redis: RedisDep,
    settings: AppSettings,
    sender: EmailSenderDep,
) -> AccountDeletionOut:
    """Signed-in user (a suspended account too). Asks to delete your account: type your own
    nickname and your password. Every device is signed out (this one too), an e-mail notice goes to
    your address when it is confirmed, and the account is deleted `account_deletion_days` (14)
    later. **Signing in again before that date cancels it** (password or SMS code: the sign-in
    answer then says `deletion_cancelled: true`). Once deleted: your name, e-mail, bio and nickname
    are gone (the nickname is free again), your addresses, saved things, lists, follows, basket,
    devices and sessions are removed, your posts and comments are removed. Your disputes, their
    entries and evidence, your ratings and your orders stay, without your name. The number cannot
    sign up again (`409 phone_account_deleted`) until a moderator frees it.

    Errors: `422 nickname_mismatch`, `400 wrong_password`, `429 rate_limited` (tries at the
    password), `409 store_must_close_first` (you run a verified store that is not closed: close it
    first), `409 orders_in_progress` (an order of yours is still on its way)."""
    due = await DeletionService(session, redis, get_crypto(), settings).request(
        user, body.nickname, body.password, sender
    )
    await session.commit()
    return AccountDeletionOut(due_at=due)
