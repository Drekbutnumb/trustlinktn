"""The saved page "Enregistrés" (build map 8c, SAV-1 and SAV-2): everything a member kept, the lists
and private notes around it, what changed since, and "Depuis votre dernière visite".

What is saved keeps its own routes (a product: `PUT /market/products/{id}/save`; a post:
`PUT /posts/{id}/reactions/save`; a public dispute: `PUT /public/disputes/{case}/follow`; a store:
`PUT /stores/{id}/follow`); a saved search has its own (`/me/saved/searches`). This router only
reads them together and keeps what the page adds. Private to the member: nobody sees another's
saves, lists or notes. Never a person: only products, posts, public disputes (through their masked
card), stores and searches. Facts only (a price "dropped", never "a good deal"), nothing ranked.
Logic: app.services.saved.
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.saved_schemas import (
    SavedGoneRemovedOut,
    SavedItemAnyOut,
    SavedItemIn,
    SavedItemRemovedOut,
    SavedItemsOut,
    SavedListIn,
    SavedListOut,
    SavedListPatchIn,
    SavedListRemovedOut,
    SavedListsOut,
    SavedSeenIn,
    SavedSeenOut,
)
from app.services.saved.items import UNSET, SavedService
from app.services.saved.lists import SavedListService
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["saved"])


def get_service(
    request: Request, session: DbSession, settings: AppSettings, user: CurrentUser, redis: RedisDep
) -> SavedService:
    return SavedService(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )


Service = Annotated[SavedService, Depends(get_service)]
SavedType = Annotated[
    Literal["product", "post", "dispute", "store"],
    Path(alias="type", description="what is saved (a saved search has its own routes)"),
]
Ident = Annotated[
    str,
    Path(
        alias="ident",
        min_length=1,
        max_length=64,
        description="its id; for a public dispute its case number (TL-2026-0143)",
    ),
]

# ---------- the items ----------


@router.get("/me/saved/items", response_model=SavedItemsOut, summary="My saved things")
async def list_saved_items(
    svc: Service,
    kind: Annotated[
        Literal["all", "product", "post", "dispute", "store", "search"],
        Query(description="one tab of the page"),
    ] = "all",
    list_: Annotated[
        str | None,
        Query(
            alias="list",
            max_length=40,
            description="a list id, `none` (in no list) or `all` (default)",
        ),
    ] = None,
    q: Annotated[
        str | None,
        Query(max_length=100, description="search inside: every word in the name or the note"),
    ] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=60)] = 20,
) -> SavedItemsOut:
    """Signed-in, active member. Everything you saved, newest saved first: products, posts, public
    disputes (their masked card), the stores you follow and your saved searches. Each item has its
    card (`item`), what changed on it as facts (`changes`) and `unseen` (changed since your last
    look, else since you saved it). `counts` (the tabs and the strip "Depuis votre dernière
    visite") and `lists` are over everything you saved, whatever the filters. A thing that is no
    longer shown (a product off sale, a hidden post, a dispute that left the public list) stays
    with `available: false` and no card, so you can take it off. Pass `next_cursor` back as
    `?cursor=`.

    Errors: `404 list_not_found`, `422 invalid_cursor`."""
    return await svc.page(kind=kind, list_param=list_, q=q, cursor=cursor, limit=limit)


@router.put(
    "/me/saved/items/{type}/{ident}",
    response_model=SavedItemAnyOut,
    summary="Change a saved thing: list, note, price alert",
)
async def put_saved_item(
    type_: SavedType, ident: Ident, body: SavedItemIn, session: DbSession, svc: Service
) -> SavedItemAnyOut:
    """Signed-in, active member. Only for a thing you saved. `list_id` puts it in one of your lists
    (`null` takes it out), `note` is your private note (`""` clears it), `alert_price` turns on
    "tell me when the price drops" (products only). Send only what changes. Returns the item.

    Errors: `404 not_saved`, `list_not_found`; `422 alert_price_only_products`."""
    sent = body.model_fields_set
    item = await svc.update(
        type_,
        ident,
        note=body.note if "note" in sent else UNSET,
        list_id=body.list_id if "list_id" in sent else UNSET,
        alert_price=body.alert_price,
    )
    await session.commit()
    return item


@router.delete(
    "/me/saved/items/{type}/{ident}",
    response_model=SavedItemRemovedOut,
    summary="Take something off my saved things",
)
async def remove_saved_item(
    type_: SavedType, ident: Ident, session: DbSession, svc: Service
) -> SavedItemRemovedOut:
    """Signed-in, active member. Takes it off the page through the path each kind already has (the
    save is removed, the dispute or the store is unfollowed); its list and note go with it. Works
    on a thing that is no longer shown too.

    Errors: `404 not_saved`."""
    key = await svc.remove(type_, ident)
    await session.commit()
    return SavedItemRemovedOut(key=key, saved=False)


@router.delete(
    "/me/saved/gone",
    response_model=SavedGoneRemovedOut,
    summary="Take off everything that is no longer for sale",
)
async def remove_saved_gone(session: DbSession, svc: Service) -> SavedGoneRemovedOut:
    """Signed-in, active member. "Retirer tout ce qui n'est plus en vente": takes off every saved
    product the Marché no longer shows (removed, paused or not published, its store closed or no
    longer verified), the same way each one is taken off by hand: the save goes, and its list and
    note with it. A product that is only sold out stays (it can come back in stock), and so does
    a paused store's. Nothing else you saved is touched. Answers how many went (0 when nothing
    was gone)."""
    removed = await svc.remove_gone()
    await session.commit()
    return SavedGoneRemovedOut(removed=removed)


@router.post("/me/saved/seen", response_model=SavedSeenOut, summary="I looked at my saved things")
async def mark_saved_seen(body: SavedSeenIn, session: DbSession, svc: Service) -> SavedSeenOut:
    """Signed-in, active member. "Depuis votre dernière visite" starts again: the things in `keys`
    (`"product:<id>"`; all of them when `keys` is empty or missing) stop counting as changed until
    something new happens. A saved search takes its results as counted now. Keys that are not
    saved things are ignored.

    Errors: `422 invalid_key`."""
    at, marked, still = await svc.seen(body.keys)
    await session.commit()
    return SavedSeenOut(seen_at=at, marked=marked, unseen=still)


# ---------- the lists ----------


@router.get("/me/saved/lists", response_model=SavedListsOut, summary="My saved lists")
async def list_saved_lists(session: DbSession, svc: Service) -> SavedListsOut:
    """Signed-in, active member. Your lists ("Cadeaux", "Pour la maison") with how many saved
    things are in each, and how many lists you can keep."""
    return SavedListsOut(
        lists=await svc.lists(), max=int(await get_setting(session, "saved_lists_max"))
    )


@router.post(
    "/me/saved/lists",
    response_model=SavedListOut,
    status_code=201,
    summary="Make a saved list",
)
async def create_saved_list(
    body: SavedListIn, session: DbSession, user: CurrentUser
) -> SavedListOut:
    """Signed-in, active member. A new list, last in your order.

    Errors: `409 too_many_lists` (`saved_lists_max`), `list_name_taken` (same name, any case);
    `422 invalid_name`."""
    row = await SavedListService(session).create(user, body.name)
    await session.commit()
    return SavedListOut(id=row.id, name=row.name, sort=row.sort, count=0)


@router.patch(
    "/me/saved/lists/{list_id}", response_model=SavedListOut, summary="Rename or move a saved list"
)
async def update_saved_list(
    list_id: uuid.UUID, body: SavedListPatchIn, session: DbSession, user: CurrentUser, svc: Service
) -> SavedListOut:
    """Signed-in, active member. Rename a list and / or change its place. Send only what changes.

    Errors: `404 list_not_found`; `409 list_name_taken`; `422 invalid_name`."""
    row = await SavedListService(session).update(user, list_id, name=body.name, sort=body.sort)
    await session.commit()
    count = next((x.count for x in await svc.lists() if x.id == row.id), 0)
    return SavedListOut(id=row.id, name=row.name, sort=row.sort, count=count)


@router.delete(
    "/me/saved/lists/{list_id}", response_model=SavedListRemovedOut, summary="Delete a saved list"
)
async def delete_saved_list(
    list_id: uuid.UUID, session: DbSession, user: CurrentUser
) -> SavedListRemovedOut:
    """Signed-in, active member. Deletes the list (kept with a removal date); what was in it goes
    back to "no list": nothing you saved is lost.

    Errors: `404 list_not_found`."""
    released = await SavedListService(session).remove(user, list_id)
    await session.commit()
    return SavedListRemovedOut(id=list_id, released=released)
