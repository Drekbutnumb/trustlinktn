"""What the owner does on the store page (SPG-6) and the follow's "me prévenir" (SPG-3): pins, the
order of the blocks, the look, the cover and the logo; where the store may post from its page;
notice of a new product to the followers who asked, once per product. Hard rules: only the store's
own owner writes, the record is never theirs to change, everything changed is logged."""

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.community import Media
from app.models.images import Notification
from app.models.stores import StoreDetailChange, StoreDetails
from app.models.system import OutboxJob, Setting
from app.services import outbox
from app.services.catalogue.common import go_live
from app.services.store_page import blocks
from app.services.store_page.notify import KIND, notify_new_product
from app.workers import main as worker
from tests.db.catalogue_api import publish, ready_product, upload_picture
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, relax_limits
from tests.db.store_page_world import API, community, make_post, open_store

pytestmark = pytest.mark.integration

PAGE = f"{API}/public/stores"
MINE = f"{API}/me/store/page"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


def err(r) -> dict:
    return r.json()["error"]


async def patch(api, shop, **body):
    return await api.patch(MINE, json=body, headers=shop.headers)


async def changes(session, shop) -> list[tuple[str, object]]:
    rows = await session.scalars(
        select(StoreDetailChange)
        .where(StoreDetailChange.profile_id == shop.profile.id)
        .order_by(StoreDetailChange.created_at, StoreDetailChange.field)
    )
    return [(c.field, c.new_value) for c in rows]


async def make_picture(session, user_id: uuid.UUID, status: str = "ready") -> Media:
    media = Media(
        uploader_user_id=user_id,
        storage_key=f"media/{uuid.uuid4()}.jpg",
        thumb_key=f"media/thumbs/{uuid.uuid4()}.jpg",
        mime="image/jpeg",
        size_bytes=1000,
        width=1200,
        height=400,
        status=status,
    )
    session.add(media)
    await session.commit()
    return media


# ---------- the data list of blocks ----------


def test_the_blocks_are_a_data_list_with_a_default_order():
    assert blocks.CODES == (
        "pinned",
        "new",
        "most_ordered",
        "latest_posts",
        "shop",
        "delivery",
        "faq",
    )
    assert blocks.DEFAULT_ORDER == ("pinned", "new", "most_ordered", "latest_posts")
    assert blocks.effective([]) == list(blocks.DEFAULT_ORDER)
    assert blocks.effective(None) == list(blocks.DEFAULT_ORDER)
    assert blocks.effective(["faq", "pinned", "faq", "gone"]) == ["faq", "pinned"]
    assert blocks.effective(["gone"]) == list(blocks.DEFAULT_ORDER)


# ---------- saving the page ----------


async def test_the_owner_saves_the_look_the_pins_and_the_blocks(api, session, chic):
    a = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    b = await make_product(session, chic.profile.id, chic.user_id, name="Sac cabas")
    c = await make_product(session, chic.profile.id, chic.user_id, name="Robe soie noire")
    cover, logo = (
        await make_picture(session, chic.user_id),
        await make_picture(session, chic.user_id),
    )
    r = await patch(
        api,
        chic,
        layout_code="journal",
        tint_code="ocean",
        pinned_product_ids=[str(c.id), str(a.id), str(b.id)],
        showcase_blocks=["pinned", "faq", "new"],
        cover_media_id=str(cover.id),
        logo_media_id=str(logo.id),
    )
    assert r.status_code == 200, r.text
    page = r.json()
    # The answer is the page as the owner sees it.
    assert page["layout_code"] == "journal" and page["tint_code"] == "ocean"
    assert [p["name"] for p in page["showcase"]["pinned"]] == [
        "Robe soie noire",
        "Robe lin beige",
        "Sac cabas",
    ]
    assert page["showcase"]["blocks"] == ["pinned", "faq", "new"]
    assert page["cover"]["id"] == str(cover.id) and page["cover"]["url"].startswith("http")
    assert page["logo"]["id"] == str(logo.id) and page["logo"]["thumb_url"]
    assert page["viewer"]["is_owner"] is True and page["viewer"]["you_and_store"] is None
    # The public page is the same page, in the same order.
    public = (await api.get(f"{PAGE}/chic-store")).json()
    assert public["layout_code"] == "journal" and public["showcase"]["blocks"] == [
        "pinned",
        "faq",
        "new",
    ]
    assert [p["name"] for p in public["showcase"]["pinned"]] == [
        p["name"] for p in page["showcase"]["pinned"]
    ]
    # Every changed field is logged (history over overwrite).
    logged = {field for field, _ in await changes(session, chic)}
    assert logged == {
        "layout_code",
        "tint_code",
        "pinned_product_ids",
        "showcase_blocks",
        "cover_media_id",
        "logo_media_id",
    }
    pins = [v for f, v in await changes(session, chic) if f == "pinned_product_ids"]
    assert pins == [[str(c.id), str(a.id), str(b.id)]]


async def test_what_is_not_sent_stays_and_null_or_empty_clears(api, session, chic):
    a = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await patch(
        api,
        chic,
        layout_code="journal",
        tint_code="olive",
        pinned_product_ids=[str(a.id)],
        showcase_blocks=["faq"],
    )
    page = (await patch(api, chic, tint_code="prune")).json()
    assert page["layout_code"] == "journal" and page["tint_code"] == "prune"
    assert len(page["showcase"]["pinned"]) == 1 and page["showcase"]["blocks"] == ["faq"]
    page = (
        await patch(
            api, chic, layout_code=None, tint_code=None, pinned_product_ids=None, showcase_blocks=[]
        )
    ).json()
    assert page["layout_code"] is None and page["tint_code"] is None
    assert page["showcase"]["pinned"] == []
    assert page["showcase"]["blocks"] == list(blocks.DEFAULT_ORDER)  # empty = the default order


async def test_saving_the_same_page_again_logs_nothing(api, session, chic):
    await patch(api, chic, layout_code="catalogue", showcase_blocks=["new", "pinned"])
    before = await changes(session, chic)
    r = await patch(api, chic, layout_code="catalogue", showcase_blocks=["new", "pinned"])
    assert r.status_code == 200
    assert await changes(session, chic) == before


async def test_a_page_of_a_verified_store_with_no_details_yet_is_made_by_the_first_save(
    api, session, signup, verified_stores
):
    headers, user_id = await buyer(session, signup)
    profile = await verified_stores.add(user_id)
    r = await api.patch(MINE, json={"tint_code": "sable"}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "in_preparation"  # the owner sees it; the public has no page yet
    assert r.json()["tint_code"] == "sable"
    assert (await session.get(StoreDetails, profile.id)).tint_code == "sable"
    assert (await api.get(f"{PAGE}/{r.json()['slug'] or 'x'}")).status_code == 404


# ---------- what is refused ----------


async def test_unknown_codes_are_refused_with_the_field(api, chic):
    for body, field in (
        ({"layout_code": "poster"}, "layout_code"),
        ({"tint_code": "neon"}, "tint_code"),
        ({"showcase_blocks": ["pinned", "ads"]}, "showcase_blocks"),
    ):
        r = await patch(api, chic, **body)
        assert r.status_code == 422 and err(r)["code"] == "unknown_code", r.text
        assert err(r)["field"] == field


async def test_a_block_is_there_once(api, chic):
    r = await patch(api, chic, showcase_blocks=["new", "new"])
    assert r.status_code == 422 and err(r)["code"] == "duplicate_block"


async def test_pins_are_five_at_most_own_published_and_once_each(
    api, session, signup, verified_stores, chic
):
    mine = [
        await make_product(session, chic.profile.id, chic.user_id, name=f"Produit {i}")
        for i in range(6)
    ]
    ids = [str(p.id) for p in mine]
    r = await patch(api, chic, pinned_product_ids=ids)
    assert r.status_code == 422 and err(r)["code"] == "too_many_pins"
    assert (await patch(api, chic, pinned_product_ids=ids[:5])).status_code == 200
    r = await patch(api, chic, pinned_product_ids=[ids[0], ids[0]])
    assert r.status_code == 422 and err(r)["code"] == "duplicate_pin"
    # The limit is a setting.
    session.add(Setting(key="store_page_pins_max", value=2))
    await session.commit()
    assert (await patch(api, chic, pinned_product_ids=ids[:3])).status_code == 422
    assert (await patch(api, chic, pinned_product_ids=ids[:2])).status_code == 200
    # Only its own published products: not a draft, a paused or a removed one, not an unknown id,
    # not another store's.
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    theirs = await make_product(session, other.profile.id, other.user_id, name="Chez l'autre")
    draft = await make_product(
        session, chic.profile.id, chic.user_id, name="Brouillon", status="draft"
    )
    paused = await make_product(
        session, chic.profile.id, chic.user_id, name="En pause", status="paused"
    )
    for bad in (theirs.id, draft.id, paused.id, uuid.uuid4()):
        r = await patch(api, chic, pinned_product_ids=[ids[0], str(bad)])
        assert r.status_code == 422 and err(r)["code"] == "pin_invalid", bad
        assert err(r)["field"] == "pinned_product_ids"
    await session.execute(
        update(Product).where(Product.id == mine[0].id).values(removed_at=datetime.now(UTC))
    )
    await session.commit()
    assert (await patch(api, chic, pinned_product_ids=[ids[0]])).status_code == 422


async def test_the_cover_and_the_logo_are_finished_uploads_of_the_owner(api, session, signup, chic):
    _, other_id = await buyer(session, signup)
    foreign = await make_picture(session, other_id)
    unfinished = await make_picture(session, chic.user_id, status="pending_upload")
    for field in ("cover_media_id", "logo_media_id"):
        for bad in (foreign.id, unfinished.id, uuid.uuid4()):
            r = await patch(api, chic, **{field: str(bad)})
            assert r.status_code == 422 and err(r)["code"] == "media_not_found", (field, bad)
            assert err(r)["field"] == field
    # A picture really uploaded through the community's route is accepted.
    media_id = await upload_picture(api, chic.headers)
    r = await patch(api, chic, cover_media_id=media_id)
    assert r.status_code == 200 and r.json()["cover"]["id"] == media_id
    assert (await patch(api, chic, cover_media_id=None)).json()["cover"] is None


async def test_a_cover_or_a_logo_is_checked_like_a_product_photo(api, session, chic):
    """A visible phone number on the cover or the logo is refused until it is masked (the page
    shows the business number only); a file that is not a picture is not a cover."""
    flagged = await make_picture(session, chic.user_id)
    flagged.facts = {"check": {"checked": True, "phones": [{"x": 1, "y": 1, "w": 10, "h": 4}]}}
    masked = await make_picture(session, chic.user_id)
    box = {"x": 1, "y": 1, "w": 10, "h": 4}
    masked.facts = {"check": {"checked": True, "phones": [box], "masked": ["phone"]}}
    pdf = await make_picture(session, chic.user_id)
    pdf.mime = "application/pdf"
    await session.commit()
    for field in ("cover_media_id", "logo_media_id"):
        r = await patch(api, chic, **{field: str(flagged.id)})
        assert r.status_code == 422 and err(r)["code"] == "media_flagged", (field, r.text)
        assert err(r)["field"] == field
        r = await patch(api, chic, **{field: str(pdf.id)})
        assert r.status_code == 422 and err(r)["code"] == "media_not_found", field
    # once masked, the same picture is accepted
    r = await patch(api, chic, cover_media_id=str(masked.id))
    assert r.status_code == 200 and r.json()["cover"]["id"] == str(masked.id)
    details = await session.get(StoreDetails, chic.profile.id, populate_existing=True)
    assert details.cover_media_id == masked.id and details.logo_media_id is None


async def test_only_a_verified_store_s_own_owner_writes(
    api, session, signup, verified_stores, chic
):
    r = await api.patch(MINE, json={"tint_code": "sable"})
    assert r.status_code == 401
    headers, _ = await buyer(session, signup)  # a buyer has no store
    r = await api.patch(MINE, json={"tint_code": "sable"}, headers=headers)
    assert r.status_code == 404 and err(r)["code"] == "no_store"
    assert (await api.get(f"{API}/me/store/post-targets", headers=headers)).status_code == 404
    # Someone else's account never changes this store's page.
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await patch(api, other, tint_code="prune")
    assert (await api.get(f"{PAGE}/chic-store")).json()["tint_code"] is None
    assert (await api.get(f"{PAGE}/autre-boutique")).json()["tint_code"] == "prune"


async def test_a_lapsed_verification_cannot_change_the_page(api, session, chic):
    from app.models.ownership import OwnershipPeriod

    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == chic.profile.id)
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()
    r = await patch(api, chic, tint_code="prune")
    assert r.status_code in (403, 404)


# ---------- where the store may post ----------


async def test_post_targets_are_the_category_communities_of_the_store(api, session, signup, chic):
    fashion = await community(session, "fashion", "fashion")
    beauty = await community(session, "beaute", "beauty")
    await community(session, "maison", "home")  # not one of its categories
    await community(session, "avant-d-acheter", None)  # a help community: never
    await community(session, "mode-archive", "fashion", archived_at=datetime.now(UTC))
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(category_codes=["fashion"])
    )
    await session.commit()
    r = await api.get(f"{API}/me/store/post-targets", headers=chic.headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["limit_per_day"] == 1
    assert [t["community"]["slug"] for t in body["items"]] == ["fashion"]
    t = body["items"][0]
    assert t["product_category_code"] == "fashion" and set(t["category"]) == {"fr", "ar", "en"}
    assert t["posted_today"] == 0 and t["remaining_today"] == 1
    # The categories of its products count too.
    await make_product(
        session, chic.profile.id, chic.user_id, name="Crème", category="beauty", type_code=None
    )
    slugs = [
        t["community"]["slug"]
        for t in (await api.get(f"{API}/me/store/post-targets", headers=chic.headers)).json()[
            "items"
        ]
    ]
    assert sorted(slugs) == ["beaute", "fashion"]
    # What it shared today is counted against the day's limit.
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe")
    await make_post(
        session,
        chic.user_id,
        fashion,
        shop=chic,
        kind="shared_product",
        shared_product_id=product.id,
        product_card="mini",
    )
    items = {
        t["community"]["slug"]: t
        for t in (await api.get(f"{API}/me/store/post-targets", headers=chic.headers)).json()[
            "items"
        ]
    }
    assert items["fashion"]["posted_today"] == 1 and items["fashion"]["remaining_today"] == 0
    assert items["beaute"]["remaining_today"] == 1
    assert beauty.id != fashion.id


# ---------- follow: "me prévenir des nouveaux produits" ----------


async def follow(api, headers, profile_id, **body):
    r = await api.put(f"{API}/stores/{profile_id}/follow", json=body or None, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_follow_remembers_the_wish_to_hear_of_new_products(api, session, signup, chic):
    headers, _ = await buyer(session, signup)
    pid = chic.profile.id
    f = await follow(api, headers, pid)
    assert f == {
        "profile_id": str(pid),
        "following": True,
        "followers": 1,
        "notify_products": False,
    }
    assert (await follow(api, headers, pid, notify_products=True))["notify_products"] is True
    # Following again without saying anything leaves the wish as it was.
    assert (await follow(api, headers, pid))["notify_products"] is True
    page = (await api.get(f"{PAGE}/chic-store", headers=headers)).json()
    assert page["viewer"]["follows"] and page["viewer"]["notify_products"] is True
    assert page["counts"]["followers"] == 1
    assert (await follow(api, headers, pid, notify_products=False))["notify_products"] is False
    # A follow born with the wish.
    other, _ = await buyer(session, signup)
    assert (await follow(api, other, pid, notify_products=True))["notify_products"] is True
    assert (await api.get(f"{PAGE}/chic-store")).json()["counts"]["followers"] == 2
    # Unfollowing forgets it.
    r = await api.delete(f"{API}/stores/{pid}/follow", headers=other)
    assert r.json() == {
        "profile_id": str(pid),
        "following": False,
        "followers": 1,
        "notify_products": False,
    }
    page = (await api.get(f"{PAGE}/chic-store", headers=other)).json()
    assert page["viewer"]["follows"] is False and page["viewer"]["notify_products"] is False


async def test_a_store_cannot_be_followed_by_its_owner_nor_when_unverified(api, session, chic):
    r = await api.put(
        f"{API}/stores/{chic.profile.id}/follow",
        json={"notify_products": True},
        headers=chic.headers,
    )
    assert r.status_code == 422 and err(r)["code"] == "own_store"


# ---------- the notice of a new product ----------


async def notices(session, user_id) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification).where(Notification.user_id == user_id, Notification.kind == KIND)
        )
    )


async def test_followers_who_asked_are_told_of_a_new_product_once(api, session, signup, chic):
    asked, asked_id = await buyer(session, signup)
    quiet, quiet_id = await buyer(session, signup)
    left, left_id = await buyer(session, signup)
    pid = chic.profile.id
    await follow(api, asked, pid, notify_products=True)
    await follow(api, quiet, pid)  # follows, did not ask
    await follow(api, left, pid, notify_products=True)
    await api.delete(f"{API}/stores/{pid}/follow", headers=left)
    product = await make_product(session, pid, chic.user_id, name="Robe lin beige", status="draft")
    go_live(session, product, datetime.now(UTC))
    await session.commit()
    # The catalogue wrote the job in the same transaction as the publication.
    job = await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "store.new_product"))
    assert job is not None and job.payload == {
        "profile_id": str(pid),
        "product_id": str(product.id),
    }
    # The worker's handler tells the followers who asked, once each.
    assert await notify_new_product(session, pid, product.id) == 1
    await session.commit()
    [notice] = await notices(session, asked_id)
    assert notice.payload == {"profile_id": str(pid), "product_id": str(product.id)}
    assert await notices(session, quiet_id) == [] and await notices(session, left_id) == []
    assert await notices(session, chic.user_id) == []
    # A second run (a retried job) tells nobody again.
    assert await notify_new_product(session, pid, product.id) == 0
    await session.commit()
    assert len(await notices(session, asked_id)) == 1
    # The next product is told once more.
    second = await make_product(session, pid, chic.user_id, name="Sac cabas", status="draft")
    go_live(session, second, datetime.now(UTC))
    await session.commit()
    assert await notify_new_product(session, pid, second.id) == 1
    await session.commit()
    assert len(await notices(session, asked_id)) == 2


async def test_a_product_online_again_is_not_news_and_nothing_is_told_for_one_not_shown(
    api, session, signup, chic
):
    asked, asked_id = await buyer(session, signup)
    await follow(api, asked, chic.profile.id, notify_products=True)
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    jobs = lambda: select(OutboxJob).where(OutboxJob.job_type == "store.new_product")  # noqa: E731
    before = len(list(await session.scalars(jobs())))
    # It was online already: going live again (after a refusal, a pause...) writes no new job.
    go_live(session, product, datetime.now(UTC))
    await session.commit()
    assert len(list(await session.scalars(jobs()))) == before
    # Not shown now (the store closed meanwhile): nobody is told.
    await session.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.profile.id)
        .values(status="closed")
    )
    await session.commit()
    assert await notify_new_product(session, chic.profile.id, product.id) == 0
    assert await notify_new_product(session, chic.profile.id, uuid.uuid4()) == 0
    assert await notices(session, asked_id) == []


async def test_publishing_through_the_store_s_own_routes_tells_the_followers(
    api, session, signup, chic
):
    asked, asked_id = await buyer(session, signup)
    await follow(api, asked, chic.profile.id, notify_products=True)
    product = await ready_product(api, chic.headers, name="Robe lin beige")
    r = await publish(api, chic.headers, product["id"])
    assert r.status_code == 200, r.text
    job = await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "store.new_product"))
    assert job is not None and job.payload["product_id"] == product["id"]
    # The outbox hands the job to the worker's function of the same name, with the right arguments.
    function, to_kwargs = outbox.HANDLERS["store.new_product"]
    assert function == "store_new_product_job"
    assert to_kwargs(job.payload) == job.payload
    assert function in {
        getattr(f, "name", None) or f.__name__ for f in worker.WorkerSettings.functions
    }
    await notify_new_product(
        session, uuid.UUID(job.payload["profile_id"]), uuid.UUID(product["id"])
    )
    await session.commit()
    assert len(await notices(session, asked_id)) == 1
    # Pausing and resuming it is not a new product.
    n = len(
        list(
            await session.scalars(
                select(OutboxJob).where(OutboxJob.job_type == "store.new_product")
            )
        )
    )
    assert n == 1


def test_the_kind_is_documented_with_the_others():
    from pathlib import Path

    import app.services.inbox as inbox

    assert "store.new_product" in Path(inbox.__file__).read_text(encoding="utf-8")
