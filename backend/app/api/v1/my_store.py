"""A store owner's store: where its verification and set-up stand, skip the first product, open
(build map section 1: STO-4, STO-6 set-up part; drawing `start-desktop`). Shapes:
`my_store_schemas.py`. Which store: `app/services/my_store.py` (one account = one store).
Logic: `app/services/store_setup.py`.
"""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import Response

from app.api.deps import AppSettings, CurrentUser, CurrentUserAllowSuspended, DbSession
from app.api.v1.my_store_schemas import StoreSetupOut
from app.core.crypto import get_crypto
from app.services.store_setup import StoreSetupService

router = APIRouter(prefix="/api/v1", tags=["my store"])


def get_store_setup(session: DbSession, settings: AppSettings) -> StoreSetupService:
    return StoreSetupService(session, get_crypto(), settings.public_base_url)


Setup = Annotated[StoreSetupService, Depends(get_store_setup)]


@router.get("/me/store", response_model=StoreSetupOut, summary="My store: verification and set-up")
async def get_my_store(user: CurrentUserAllowSuspended, svc: Setup) -> StoreSetupOut:
    """Signed-in user. Where the account's store stands: its verification (code, e-mail,
    screenshot, moderator), what verification unlocks, the four set-up steps, the store's state.
    A buyer account answers `kind: null`."""
    return await svc.view(user)


@router.get(
    "/me/store/qr.png",
    response_class=Response,
    responses={200: {"content": {"image/png": {"schema": {"type": "string", "format": "binary"}}}}},
    summary="QR code of my open store's page",
)
async def get_my_store_qr(user: CurrentUser, svc: Setup) -> Response:
    """The store owner, once the store is open. PNG QR code to the store's public page (the
    open screen's "À partager"; print it, put it on parcels).

    Errors: `404 no_store`, `403 store_not_verified`, `409 store_not_open`."""
    return Response(await svc.share_qr(user), media_type="image/png")


@router.post(
    "/me/store/skip-first-product",
    response_model=StoreSetupOut,
    summary="Open without a product for now",
)
async def skip_first_product(user: CurrentUser, svc: Setup) -> StoreSetupOut:
    """The store owner. "Passer pour l'instant": the fourth step counts as done (skipped).

    Errors: `404 no_store`, `403 store_not_verified`."""
    out = await svc.skip_first_product(user)
    await svc.s.commit()
    return out


@router.post("/me/store/open", response_model=StoreSetupOut, summary="Open the store")
async def open_my_store(user: CurrentUser, svc: Setup) -> StoreSetupOut:
    """The store owner. "Lever le rideau": the store goes from `in_preparation` to `open` and
    buyers can order.

    Errors: `404 no_store`, `403 store_not_verified`, `409 setup_incomplete` (with the missing
    steps in the message), `409 already_open` (also a paused store), `409 store_closed` (reopen it
    with `POST /me/store/reopen`)."""
    out = await svc.open(user)
    await svc.s.commit()
    return out
