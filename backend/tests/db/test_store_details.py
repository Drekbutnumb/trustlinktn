"""A store owner's details (STO-5) and the store lists: the rules of every field, the change log,
who may write, the reference endpoint (signed out)."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select, update

from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.stores import Governorate, StoreDetailChange, StoreDetails, StoreType
from app.models.system import Setting
from app.models.users import User
from app.services.my_store import resolve_my_store
from app.services.ownership import new_code
from tests.db.test_native_store import born_here, verified_native
from tests.images import make_image
from tests.signup_flow import bearer

API = "/api/v1"
DETAILS = f"{API}/me/store/details"
PHONES = iter(f"2{n:07d}" for n in range(4300000, 4400000))
STORE_URL = "https://www.instagram.com/atelier_demo_tn/"
AR_2024 = "٢٠٢٤"  # 2024 in Arabic-Indic digits

EMPTY = {
    "name": None,
    "tagline": None,
    "description": None,
    "store_type": None,
    "categories": [],
    "hashtags": [],
    "has_shop": None,
    "shop_address": None,
    "shop_governorate": None,
    "shop_hours": None,
    "maps_url": None,
    "logo": None,
    "cover": None,
    "tint": None,
    "layout": None,
    "faq": [],
    "return_policy": None,
    "return_policy_text": None,
    "updated_at": None,
}


@pytest.fixture(autouse=True)
async def keep_lookups(session):
    """Tests switch lookup rows off or move them (the lookup tables are not truncated between
    tests): the next test finds them as the migration made them."""
    models = (Governorate, StoreType)
    before = [
        (model, code, sort, active)
        for model in models
        for code, sort, active in await session.execute(
            select(model.code, model.sort, model.active)
        )
    ]
    yield
    await session.rollback()
    for model, code, sort, active in before:
        await session.execute(
            update(model).where(model.code == code).values(sort=sort, active=active)
        )
    await session.commit()


def err(r) -> dict:
    return r.json()["error"]


@pytest.fixture
def store(signup, verified_stores):
    """A verified store account: (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


async def upload_picture(api, headers, seed: int = 1, complete: bool = True):
    """A picture upload as the community does it: presigned PUT, then complete."""
    data = make_image(seed=seed)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    ticket = r.json()
    if not complete:
        return ticket["media"]["id"]
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    r = await api.post(f"{API}/media/{ticket['media']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["id"]


async def changes(session, profile_id) -> list[StoreDetailChange]:
    rows = await session.scalars(
        select(StoreDetailChange)
        .where(StoreDetailChange.profile_id == profile_id)
        .order_by(StoreDetailChange.created_at, StoreDetailChange.field)
    )
    return list(rows)


# ---------- who ----------


async def test_a_buyer_has_no_store(api, signup):
    headers, _ = await signup(next(PHONES))
    for r in (
        await api.get(DETAILS, headers=headers),
        await api.patch(DETAILS, json={"name": "Atelier"}, headers=headers),
    ):
        assert r.status_code == 404 and err(r)["code"] == "no_store"
    assert (await api.get(DETAILS)).status_code == 401


async def test_details_start_empty(api, store):
    headers, _, profile = await store()
    r = await api.get(DETAILS, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {"profile_id": str(profile.id), **EMPTY}


async def test_a_page_store_writes_only_once_verified(api, signup, session):
    """An attempt on a page (pending, rejected or expired) proves nothing: it must never let an
    account rewrite that store's page or delivery. Reading stays open."""
    headers, user_id = await signup(
        next(PHONES), account_type="store", store_url=STORE_URL, full_name="Atelier Demo"
    )
    ref = await resolve_my_store(session, await session.get(User, uuid.UUID(user_id)))
    assert ref is not None and not ref.verified
    assert (await api.get(DETAILS, headers=headers)).json()["name"] is None
    r = await api.patch(DETAILS, json={"tagline": "Des sacs en cuir faits main."}, headers=headers)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"
    r = await api.put(
        "/api/v1/me/store/delivery",
        json={"modes": ["own"], "zones": [], "fee_plan": "flat", "flat_fee": 7},
        headers=headers,
    )
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"
    # a rejected attempt is no better
    await session.execute(
        update(OwnershipChallenge)
        .where(OwnershipChallenge.user_id == uuid.UUID(user_id))
        .values(status="rejected")
    )
    await session.commit()
    r = await api.patch(DETAILS, json={"faq": []}, headers=headers)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"
    assert await session.get(StoreDetails, ref.profile.id) is None


async def test_a_store_born_here_prepares_before_its_email_is_confirmed(api, sms, session):
    """A store born here is its account's from birth: its set-up may start at once."""
    body = await born_here(api, sms, next(PHONES), "Maison Kenza")
    headers = bearer(body)
    r = await api.patch(DETAILS, json={"tagline": "Des bougies coulées à Nabeul."}, headers=headers)
    assert r.status_code == 200 and r.json()["tagline"] == "Des bougies coulées à Nabeul."


async def test_a_page_store_name_is_its_pages(api, store):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"name": "Atelier Demo"}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "name_locked" and err(r)["field"] == "name"


async def test_a_pending_claimant_cannot_edit_a_store_verified_by_someone_else(
    api, signup, session
):
    # B starts the check on a page; A is verified on the same page afterwards.
    b_headers, b_id = await signup(next(PHONES), account_type="store", store_url=STORE_URL)
    profile = (await resolve_my_store(session, await session.get(User, uuid.UUID(b_id)))).profile
    _, a_id = await signup(next(PHONES))
    now = datetime.now(UTC)
    challenge = OwnershipChallenge(
        user_id=uuid.UUID(a_id),
        profile_id=profile.id,
        code=new_code(),
        status="verified",
        method="screenshot",
        expires_at=now,
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=profile.id,
            user_id=uuid.UUID(a_id),
            challenge_id=challenge.id,
            started_at=now,
            valid_until=now + timedelta(days=60),
        )
    )
    await session.commit()
    r = await api.patch(DETAILS, json={"name": "Not mine"}, headers=b_headers)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"
    assert await session.get(StoreDetails, profile.id) is None


# ---------- a full save ----------


async def test_save_everything_and_read_it_back(api, store, session):
    headers, user_id, profile = await store()
    logo = await upload_picture(api, headers, seed=1)
    cover = await upload_picture(api, headers, seed=2)
    hours = {
        "days": {
            "mon": [["09:00", "13:00"], ["14:30", "19:00"]],
            "tue": [["09:00", "19:00"]],
            "sun": [],
        },
        "appointment": False,
    }
    faq = [
        {"question": "Livrez-vous à Sfax ?", "answer": "Oui, en 48 heures."},
        {"question": "Puis-je échanger ?", "answer": "Sous 7 jours si l'article n'a pas servi."},
    ]
    body = {
        "tagline": "Des sacs en cuir faits main à Tunis.",
        "description": "Un petit atelier de maroquinerie.\nChaque pièce est cousue à la main.",
        "store_type": "make",
        "categories": ["fashion", "home", "fashion"],
        "hashtags": ["#Cuir", "fait_main", "CUIR"],
        "has_shop": True,
        "shop_address": "12 rue de Marseille, Tunis",
        "shop_governorate": "tunis",
        "shop_hours": hours,
        "maps_url": "https://maps.app.goo.gl/AbCdEf123",
        "logo_media_id": logo,
        "cover_media_id": cover,
        "tint": "olive",
        "layout": "journal",
        "faq": faq,
        "return_policy": "exchange_7d",
    }
    r = await api.patch(DETAILS, json=body, headers=headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["profile_id"] == str(profile.id)
    assert out["name"] is None  # a page store's name is its page's
    assert out["categories"] == ["fashion", "home"]
    assert out["hashtags"] == ["cuir", "fait_main"]
    assert out["shop_hours"] == hours
    assert out["faq"] == faq
    assert out["return_policy"] == "exchange_7d" and out["return_policy_text"] is None
    assert out["logo"]["id"] == logo and out["logo"]["url"].startswith("http")
    assert out["cover"]["id"] == cover and out["cover"]["url"].startswith("http")
    assert out["updated_at"] is not None

    got = (await api.get(DETAILS, headers=headers)).json()
    assert {k: v for k, v in got.items() if k not in ("logo", "cover")} == {
        k: v for k, v in out.items() if k not in ("logo", "cover")
    }
    assert got["logo"]["id"] == logo and got["cover"]["id"] == cover
    # The picture URL is the short-lived link of the community presenter: it serves the file.
    async with httpx.AsyncClient() as raw:
        assert (await raw.get(got["logo"]["url"])).status_code == 200
    row = await session.get(StoreDetails, profile.id)
    assert row.owner_user_id == uuid.UUID(user_id)
    assert row.status == "in_preparation"  # saving details does not open the store


async def test_only_the_fields_sent_change_and_null_clears(api, store):
    headers, _, _ = await store()
    await api.patch(
        DETAILS,
        json={
            "tagline": "Une phrase assez longue.",
            "categories": ["beauty"],
            "hashtags": ["soin"],
            "faq": [{"question": "Une question ?", "answer": "Une réponse."}],
            "has_shop": True,
            "tint": "sable",
        },
        headers=headers,
    )
    r = await api.patch(DETAILS, json={"description": "Notre histoire."}, headers=headers)
    out = r.json()
    assert out["tagline"] == "Une phrase assez longue." and out["description"] == "Notre histoire."
    assert (
        out["categories"] == ["beauty"] and out["hashtags"] == ["soin"] and out["tint"] == "sable"
    )

    r = await api.patch(
        DETAILS,
        json={
            "categories": None,
            "hashtags": None,
            "faq": None,
            "has_shop": None,
            "tint": None,
        },
        headers=headers,
    )
    out = r.json()
    assert out["categories"] == [] and out["hashtags"] == []
    assert out["faq"] == [] and out["has_shop"] is None and out["tint"] is None
    assert out["tagline"] == "Une phrase assez longue." and out["description"] == "Notre histoire."
    # Spaces only means nothing.
    out = (await api.patch(DETAILS, json={"tagline": "   "}, headers=headers)).json()
    assert out["tagline"] is None


# ---------- codes from the lists ----------


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("store_type", "wizard"),
        ("categories", ["fashion", "nope"]),
        ("shop_governorate", "atlantis"),
        ("tint", "neon"),
        ("layout", "mosaic"),
        ("return_policy", "whatever"),
    ],
)
async def test_unknown_codes_are_refused_with_the_field(api, store, field, value):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={field: value}, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "unknown_code" and err(r)["field"] == field
    assert (await api.get(DETAILS, headers=headers)).json()["updated_at"] is None  # nothing saved


async def test_an_inactive_code_is_unknown(api, store, session):
    headers, _, _ = await store()
    assert (
        await api.patch(DETAILS, json={"store_type": "make"}, headers=headers)
    ).status_code == 200
    await session.execute(update(StoreType).where(StoreType.code == "resell").values(active=False))
    await session.commit()
    r = await api.patch(DETAILS, json={"store_type": "resell"}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "unknown_code"
    # The code the store already has stays valid when the form is sent again.
    await session.execute(update(StoreType).where(StoreType.code == "make").values(active=False))
    await session.commit()
    r = await api.patch(DETAILS, json={"store_type": "make", "tint": "sable"}, headers=headers)
    assert r.status_code == 200 and r.json()["store_type"] == "make"


# ---------- texts follow the community rules ----------


@pytest.mark.parametrize(
    ("body", "code", "field", "index"),
    [
        ({"tagline": "Appelez-nous au 22 123 456"}, "phone_number_not_allowed", "tagline", None),
        ({"description": "Notre arnaque préférée"}, "accusation_not_allowed", "description", None),
        ({"name": "Atelier 22123456"}, "phone_number_not_allowed", "name", None),
        (
            {"shop_address": "Rue X, appelez 98 765 432"},
            "phone_number_not_allowed",
            "shop_address",
            None,
        ),
        (
            {"return_policy_text": "Un voleur ne sera jamais remboursé chez nous."},
            "accusation_not_allowed",
            "return_policy_text",
            None,
        ),
        (
            {
                "faq": [
                    {"question": "Une question ?", "answer": "Oui."},
                    {"question": "Comment payer ?", "answer": "Écrivez au 22 123 456 svp"},
                ]
            },
            "phone_number_not_allowed",
            "faq",
            1,
        ),
        ({"hashtags": ["cuir", "#arnaque"]}, "accusation_not_allowed", "hashtags", 1),
        ({"hashtags": ["tel22123456"]}, "phone_number_not_allowed", "hashtags", 0),
        ({"hashtags": ["نصاب"]}, "accusation_not_allowed", "hashtags", 0),
    ],
)
async def test_texts_follow_the_community_filters(api, store, body, code, field, index):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json=body, headers=headers)
    assert r.status_code == 422, r.text
    error = err(r)
    assert error["code"] == code and error["field"] == field
    assert error.get("index") == index
    assert (await api.get(DETAILS, headers=headers)).json()["updated_at"] is None


async def test_an_old_text_does_not_block_a_change_elsewhere(api, store, session):
    """Only the fields sent are checked: a word added to the list later blocks new writes of
    that text, not the store's other changes."""
    headers, _, _ = await store()
    await api.patch(
        DETAILS,
        json={"description": "Des bijoux en argent.", "hashtags": ["argent"]},
        headers=headers,
    )
    session.add(Setting(key="label_words", value=["scam", "argent"]))
    await session.commit()
    assert (await api.patch(DETAILS, json={"tint": "ocean"}, headers=headers)).status_code == 200
    # A form sent whole carries the old texts again: unchanged, so not checked again.
    same = {"description": "Des bijoux en argent.", "hashtags": ["argent"], "tint": "olive"}
    assert (await api.patch(DETAILS, json=same, headers=headers)).status_code == 200
    r = await api.patch(DETAILS, json={"description": "Plus de bijoux en argent."}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "accusation_not_allowed"
    r = await api.patch(DETAILS, json={"hashtags": ["argent", "argent2"]}, headers=headers)
    assert r.status_code == 422 and err(r)["field"] == "hashtags" and err(r)["index"] == 1


# ---------- hashtags ----------


async def test_hashtags_are_normalised(api, store):
    headers, _, _ = await store()
    r = await api.patch(
        DETAILS,
        json={"hashtags": ["#Lin", "LIN", "#تقليدي", " Fait_Main ", "ÉTÉ", "été"]},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    # "#" and case dropped, duplicates merged (also the accent typed apart), Arabic kept.
    assert r.json()["hashtags"] == ["lin", "تقليدي", "fait_main", "été"]
    r = await api.patch(DETAILS, json={"hashtags": ["a-b c!d", "tag" + AR_2024]}, headers=headers)
    assert r.json()["hashtags"] == ["abcd", "tag" + AR_2024]  # other signs dropped, digits kept
    assert (await api.patch(DETAILS, json={"hashtags": []}, headers=headers)).json()[
        "hashtags"
    ] == []


@pytest.mark.parametrize("tag", ["#", "a", "#a", "x" * 41, "12345", "#" + AR_2024, "__", "!!!", ""])
async def test_a_bad_hashtag_is_refused(api, store, tag):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"hashtags": ["cuir", tag]}, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "hashtag_invalid" and err(r)["field"] == "hashtags"


async def test_hashtags_have_a_maximum_from_the_settings(api, store, session):
    headers, _, _ = await store()
    five = ["un", "deux", "trois", "quatre", "cinq"]
    # Duplicates merge before the count: six written, five distinct is fine.
    r = await api.patch(DETAILS, json={"hashtags": [*five, "#UN"]}, headers=headers)
    assert r.status_code == 200 and len(r.json()["hashtags"]) == 5
    r = await api.patch(DETAILS, json={"hashtags": [*five, "six"]}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "too_many_hashtags"
    session.add(Setting(key="store_hashtags_max", value=2))
    await session.commit()
    r = await api.patch(DETAILS, json={"hashtags": ["un", "deux", "trois"]}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "too_many_hashtags"
    assert (
        await api.patch(DETAILS, json={"hashtags": ["un", "deux"]}, headers=headers)
    ).status_code == 200


# ---------- the real shop ----------


@pytest.mark.parametrize(
    "url",
    [
        "https://maps.app.goo.gl/AbCdEf123",
        "https://goo.gl/maps/AbCdEf123",
        "https://www.google.com/maps/place/Tunis/@36.8,10.18,12z",
        "https://google.tn/maps?q=36.8,10.18",
        "https://www.google.com.tn/maps/search/atelier",
        "https://maps.google.com/maps?q=36.8,10.18",
    ],
)
async def test_google_maps_links_are_accepted(api, store, url):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"maps_url": url}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["maps_url"] == url


@pytest.mark.parametrize(
    "url",
    [
        "http://maps.app.goo.gl/AbCdEf123",
        "https://maps.app.goo.gl/",
        "https://example.com/maps/place/Tunis",
        "https://www.google.com/search?q=maps",
        "https://goo.gl/abc",
        "https://google.com.evil.com/maps/place/x",
        "https://evil.com/?u=https://maps.app.goo.gl/abc",
        "https://www.google.com@evil.com/maps",
        "https://maps.app.goo.gl/abc def",
        "maps.app.goo.gl/abc",
        "javascript:alert(1)",
        "not a link",
    ],
)
async def test_other_links_are_refused(api, store, url):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"maps_url": url}, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "maps_link_invalid" and err(r)["field"] == "maps_url"


async def test_the_maps_link_can_be_cleared(api, store):
    headers, _, _ = await store()
    url = "https://maps.app.goo.gl/AbCdEf123"
    await api.patch(DETAILS, json={"maps_url": url}, headers=headers)
    assert (await api.patch(DETAILS, json={"maps_url": None}, headers=headers)).json()[
        "maps_url"
    ] is None


async def test_shop_hours(api, store):
    headers, _, _ = await store()
    ok = {"days": {"fri": [["08:00", "12:00"]], "sat": [["00:00", "23:59"]]}, "appointment": True}
    r = await api.patch(DETAILS, json={"shop_hours": ok}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["shop_hours"] == ok
    assert (await api.get(DETAILS, headers=headers)).json()["shop_hours"] == ok
    only_appointment = {"days": {}, "appointment": True}
    r = await api.patch(DETAILS, json={"shop_hours": only_appointment}, headers=headers)
    assert r.json()["shop_hours"] == only_appointment
    # Slots given out of order come back in order.
    out_of_order = {"days": {"mon": [["14:00", "18:00"], ["09:00", "12:00"]]}, "appointment": False}
    r = await api.patch(DETAILS, json={"shop_hours": out_of_order}, headers=headers)
    assert r.json()["shop_hours"]["days"]["mon"] == [["09:00", "12:00"], ["14:00", "18:00"]]
    assert (await api.patch(DETAILS, json={"shop_hours": None}, headers=headers)).json()[
        "shop_hours"
    ] is None


@pytest.mark.parametrize(
    "slots",
    [
        [["19:00", "09:00"]],  # closes before it opens
        [["09:00", "09:00"]],  # empty slot
        [["9:00", "18:00"]],  # not HH:MM
        [["09:00", "24:00"]],  # 24:00 is not a time
        [["09:00", "18:60"]],
        [["09:00", "12:00"], ["11:00", "15:00"]],  # overlap
        [["09:00"]],  # one time only
        [["09:00", "10:00", "11:00"]],
        [["a", "b"]],
        [
            ["01:00", "02:00"],
            ["03:00", "04:00"],
            ["05:00", "06:00"],
            ["07:00", "08:00"],
            ["09:00", "10:00"],
        ],
    ],
)
async def test_bad_shop_hours_are_refused(api, store, slots):
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"shop_hours": {"days": {"mon": slots}}}, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "shop_hours_invalid" and err(r)["field"] == "shop_hours"


async def test_a_day_that_does_not_exist_is_refused(api, store):
    headers, _, _ = await store()
    r = await api.patch(
        DETAILS, json={"shop_hours": {"days": {"monday": [["09:00", "18:00"]]}}}, headers=headers
    )
    assert r.status_code == 422 and err(r)["code"] == "invalid_input"


# ---------- pictures ----------


async def test_pictures_must_be_my_finished_uploads(api, store, signup):
    headers, _, _ = await store()
    other, _ = await signup(next(PHONES))
    theirs = await upload_picture(api, other, seed=5)
    unfinished = await upload_picture(api, headers, seed=6, complete=False)
    for field, media_id in (
        ("logo_media_id", theirs),  # someone else's picture
        ("cover_media_id", unfinished),  # not completed yet
        ("logo_media_id", str(uuid.uuid4())),  # no such picture
    ):
        r = await api.patch(DETAILS, json={field: media_id}, headers=headers)
        assert r.status_code == 422, r.text
        assert err(r)["code"] == "media_not_found" and err(r)["field"] == field

    mine = await upload_picture(api, headers, seed=7)
    out = (await api.patch(DETAILS, json={"logo_media_id": mine}, headers=headers)).json()
    assert out["logo"]["id"] == mine and out["cover"] is None
    out = (await api.patch(DETAILS, json={"logo_media_id": None}, headers=headers)).json()
    assert out["logo"] is None


async def test_the_nightly_cleanup_keeps_a_logo_and_a_cover(api, store, session, test_bucket):
    """A logo or cover is a ready picture never attached to a post: the community cleanup
    must not take it for an orphan (it would delete the file, then fail on the row)."""
    from app.models.community import Media
    from app.services.community.media import cleanup_orphans
    from app.storage import create_s3_client

    headers, _, _ = await store()
    logo = await upload_picture(api, headers, seed=11)
    cover = await upload_picture(api, headers, seed=12)
    unused = await upload_picture(api, headers, seed=13)
    r = await api.patch(
        DETAILS, json={"logo_media_id": logo, "cover_media_id": cover}, headers=headers
    )
    assert r.status_code == 200, r.text
    ids = [uuid.UUID(x) for x in (logo, cover, unused)]
    old = datetime.now(UTC) - timedelta(days=30)
    await session.execute(update(Media).where(Media.id.in_(ids)).values(created_at=old))
    await session.commit()

    assert await cleanup_orphans(session, create_s3_client(), test_bucket) == 1
    await session.commit()
    left = set(await session.scalars(select(Media.id).where(Media.id.in_(ids))))
    assert left == {uuid.UUID(logo), uuid.UUID(cover)}
    out = (await api.get(DETAILS, headers=headers)).json()
    assert out["logo"]["id"] == logo and out["cover"]["id"] == cover


# ---------- FAQ, name, return rule ----------


async def test_faq_has_a_maximum_from_the_settings(api, store, session):
    headers, _, _ = await store()
    session.add(Setting(key="store_faq_max", value=2))
    await session.commit()
    item = {"question": "Une question ?", "answer": "Une réponse."}
    assert (
        await api.patch(DETAILS, json={"faq": [item, item]}, headers=headers)
    ).status_code == 200
    r = await api.patch(DETAILS, json={"faq": [item, item, item]}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "too_many_faq" and err(r)["field"] == "faq"
    r = await api.patch(
        DETAILS, json={"faq": [{"question": "ab", "answer": "Une réponse."}]}, headers=headers
    )
    assert r.status_code == 422 and err(r)["code"] == "invalid_input"


async def native_store(api, sms, session, mail, name: str) -> dict[str, str]:
    """A verified store born here (its e-mail confirmed): the owner's headers."""
    body = await verified_native(api, sms, session, mail, next(PHONES), name)
    return bearer(body)


async def test_the_name_has_a_maximum_from_the_settings(api, sms, session, mail):
    headers = await native_store(api, sms, session, mail, "Maison Yasmine")
    r = await api.patch(DETAILS, json={"name": "x" * 61}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "name_too_long" and err(r)["field"] == "name"
    assert (await api.patch(DETAILS, json={"name": "x" * 60}, headers=headers)).status_code == 200
    r = await api.patch(DETAILS, json={"name": " a "}, headers=headers)
    assert r.status_code == 422 and err(r)["field"] == "name"
    session.add(Setting(key="store_name_max_length", value=10))
    await session.commit()
    r = await api.patch(DETAILS, json={"name": "Atelier Demo"}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "name_too_long"


async def test_a_store_born_here_renames_under_the_sign_up_rule(api, sms, session, mail):
    """A rename can't get close to another verified store (the sign-up's rule), but a store
    may come back to a name close to its own."""
    await native_store(api, sms, session, mail, "Dar Lemma")
    headers = await native_store(api, sms, session, mail, "Maison Yasmine")
    r = await api.patch(DETAILS, json={"name": "Dar Lema"}, headers=headers)
    assert r.status_code == 409 and err(r)["code"] == "store_name_taken"
    assert err(r)["field"] == "name"
    r = await api.patch(DETAILS, json={"name": "Maison  Yasmine Tunis"}, headers=headers)
    assert r.status_code == 200 and r.json()["name"] == "Maison Yasmine Tunis"
    r = await api.patch(DETAILS, json={"name": "Maison Yasmine"}, headers=headers)
    assert r.status_code == 200, r.text
    r = await api.patch(DETAILS, json={"name": None}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "store_name_required"


async def test_a_ready_return_rule_and_own_words_exclude_each_other(api, store, session):
    headers, _, profile = await store()
    words = "Retour sous dix jours, frais à notre charge."
    out = (await api.patch(DETAILS, json={"return_policy": "refund_7d"}, headers=headers)).json()
    assert (out["return_policy"], out["return_policy_text"]) == ("refund_7d", None)
    out = (await api.patch(DETAILS, json={"return_policy_text": words}, headers=headers)).json()
    assert (out["return_policy"], out["return_policy_text"]) == (None, words)  # the code is cleared
    out = (await api.patch(DETAILS, json={"return_policy": "final_sale"}, headers=headers)).json()
    assert (out["return_policy"], out["return_policy_text"]) == (
        "final_sale",
        None,
    )  # the words too
    r = await api.patch(
        DETAILS, json={"return_policy": "refund_7d", "return_policy_text": words}, headers=headers
    )
    assert r.status_code == 422 and err(r)["code"] == "return_policy_conflict"
    # Both null clears both; the cleared one is in the change log.
    out = (
        await api.patch(
            DETAILS, json={"return_policy": None, "return_policy_text": None}, headers=headers
        )
    ).json()
    assert (out["return_policy"], out["return_policy_text"]) == (None, None)
    log = [(c.field, c.old_value, c.new_value) for c in await changes(session, profile.id)]
    assert ("return_policy", "refund_7d", None) in log
    assert ("return_policy_text", None, words) in log
    assert ("return_policy_text", words, None) in log


# ---------- history ----------


async def test_every_changed_field_writes_a_change_row(api, store, session):
    headers, user_id, profile = await store()
    await api.patch(
        DETAILS, json={"description": "Atelier", "hashtags": ["#Cuir", "bois"]}, headers=headers
    )
    log = {c.field: c for c in await changes(session, profile.id)}
    assert set(log) == {"description", "hashtags"}
    assert log["description"].old_value is None and log["description"].new_value == "Atelier"
    assert log["hashtags"].old_value == [] and log["hashtags"].new_value == ["cuir", "bois"]
    assert all(c.changed_by == uuid.UUID(user_id) for c in log.values())

    # The same values again, and a field set to what it already is: nothing is written.
    await api.patch(
        DETAILS, json={"description": "Atelier", "hashtags": ["cuir", "bois"]}, headers=headers
    )
    assert len(await changes(session, profile.id)) == 2

    logo = await upload_picture(api, headers, seed=8)
    body = {"description": "Atelier Cuir", "logo_media_id": logo, "tint": "prune"}
    await api.patch(DETAILS, json=body, headers=headers)
    rows = await changes(session, profile.id)
    assert len(rows) == 5  # the history is kept: the first two rows are still there
    names = [(c.old_value, c.new_value) for c in rows if c.field == "description"]
    assert names == [(None, "Atelier"), ("Atelier", "Atelier Cuir")]
    media_row = next(c for c in rows if c.field == "logo_media_id")
    assert media_row.old_value is None and media_row.new_value == logo  # UUID kept as text
    assert next(c for c in rows if c.field == "tint").new_value == "prune"


async def test_nothing_changed_creates_nothing(api, store, session):
    headers, _, profile = await store()
    r = await api.patch(DETAILS, json={}, headers=headers)
    assert r.status_code == 200 and r.json()["updated_at"] is None
    r = await api.patch(
        DETAILS, json={"categories": None, "hashtags": [], "name": None}, headers=headers
    )
    assert r.status_code == 200 and r.json()["updated_at"] is None
    assert await session.get(StoreDetails, profile.id) is None
    assert await changes(session, profile.id) == []


async def test_the_new_owner_takes_the_row_over(api, store, signup, session):
    headers, _, profile = await store()
    await api.patch(DETAILS, json={"description": "Atelier"}, headers=headers)
    # The store changes hands: the old period ends, a new owner is verified on the page.
    new_headers, new_id = await signup(next(PHONES))
    now = datetime.now(UTC)
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == profile.id)
        .values(ended_at=now, ended_reason="sold")
    )
    challenge = OwnershipChallenge(
        user_id=uuid.UUID(new_id),
        profile_id=profile.id,
        code=new_code(),
        status="verified",
        method="screenshot",
        expires_at=now,
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=profile.id,
            user_id=uuid.UUID(new_id),
            challenge_id=challenge.id,
            started_at=now,
            valid_until=now + timedelta(days=60),
        )
    )
    await session.commit()
    r = await api.patch(DETAILS, json={"tagline": "Une phrase assez longue."}, headers=new_headers)
    assert r.status_code == 200 and r.json()["description"] == "Atelier"  # the page keeps it
    assert (await session.get(StoreDetails, profile.id)).owner_user_id == uuid.UUID(new_id)
    assert [c.changed_by for c in await changes(session, profile.id)][-1] == uuid.UUID(new_id)
    # The old owner no longer owns it: reading is fine, writing is not.
    r = await api.patch(DETAILS, json={"description": "Still mine"}, headers=headers)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"


# ---------- the store lists ----------


async def test_reference_lists_signed_out(api):
    r = await api.get(f"{API}/reference/stores")  # no token
    assert r.status_code == 200, r.text
    ref = r.json()
    assert [t["code"] for t in ref["store_types"]] == ["make", "resell", "brand", "second"]
    make = ref["store_types"][0]
    assert make["name"] == {"fr": "Je fabrique", "ar": "أصنع بنفسي", "en": "I make"}
    assert set(make["hint"]) == {"fr", "ar", "en"}
    assert len(ref["governorates"]) == 24
    tunis = next(g for g in ref["governorates"] if g["code"] == "tunis")
    assert tunis["region"] == "north" and set(tunis["name"]) == {"fr", "ar", "en"}
    assert isinstance(tunis["lat"], float) and isinstance(tunis["lng"], float)
    assert {g["region"] for g in ref["governorates"]} == {"north", "centre", "south"}
    assert [c["code"] for c in ref["categories"]][:2] == ["fashion", "beauty"]
    assert all(c["parent"] is None for c in ref["categories"])
    assert [p["code"] for p in ref["return_policies"]] == ["exchange_7d", "refund_7d", "final_sale"]
    assert set(ref["return_policies"][0]["title"]) == {"fr", "ar", "en"}
    assert set(ref["return_policies"][0]["text"]) == {"fr", "ar", "en"}
    assert [m["code"] for m in ref["delivery_modes"]] == ["carrier", "own", "pickup"]
    assert [p["code"] for p in ref["fee_plans"]] == ["flat", "flat_south", "per_governorate"]
    assert ref["tints"] == ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"]
    assert ref["layouts"] == ["vitrine", "journal", "catalogue"]
    assert ref["limits"] == {
        "hashtags_max": 5,
        "tagline_min_length": 10,
        "returns_text_min_length": 20,
        "name_max_length": 60,
        "faq_max": 10,
        "name_min_length": 3,
        "default_flat_fee": 7,
        "default_south_fee": 9,
        "native_open_orders_max": 5,
        "native_finished_orders_to_unlock": 3,
    }


async def test_reference_shows_active_rows_and_the_current_limits(api, session):
    await session.execute(
        update(Governorate).where(Governorate.code == "kebili").values(active=False)
    )
    await session.execute(update(StoreType).where(StoreType.code == "make").values(sort=500))
    for key, value in {
        "store_hashtags_max": 3,
        "store_faq_max": 4,
        "store_name_max_length": 40,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()
    ref = (await api.get(f"{API}/reference/stores")).json()
    assert len(ref["governorates"]) == 23 and "kebili" not in {
        g["code"] for g in ref["governorates"]
    }
    assert [t["code"] for t in ref["store_types"]] == [
        "resell",
        "brand",
        "second",
        "make",
    ]  # by sort
    assert ref["limits"]["hashtags_max"] == 3 and ref["limits"]["faq_max"] == 4
    assert ref["limits"]["name_max_length"] == 40


@pytest.mark.parametrize(
    ("tag", "code"),
    [
        ("boutique22123456", "phone_number_not_allowed"),
        ("tel_22123456", "phone_number_not_allowed"),
        ("arnaqueurtunisie", "accusation_not_allowed"),
        ("nassabtunis", "accusation_not_allowed"),
    ],
)
async def test_a_hashtag_hides_nothing_in_one_glued_word(api, store, tag, code):
    """A hashtag is one glued word: a phone number or a label word inside it is still one."""
    headers, _, _ = await store()
    r = await api.patch(DETAILS, json={"hashtags": ["lin", tag]}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == code, r.text
    assert err(r)["field"] == "hashtags" and err(r)["index"] == 1
    r = await api.patch(DETAILS, json={"hashtags": ["lin", "robes2024"]}, headers=headers)
    assert r.status_code == 200, r.text  # a year is not a phone number


async def test_an_emptied_maps_link_clears_it(api, store):
    headers, _, _ = await store()
    link = "https://maps.app.goo.gl/AbCdEf123"
    assert (await api.patch(DETAILS, json={"maps_url": link}, headers=headers)).status_code == 200
    r = await api.patch(DETAILS, json={"maps_url": "  "}, headers=headers)
    assert r.status_code == 200 and r.json()["maps_url"] is None


async def test_a_nul_character_is_dropped_not_a_crash(api, store):
    headers, _, _ = await store()
    r = await api.patch(
        DETAILS,
        json={
            "tagline": "Des sacs\u0000 en cuir faits main.",
            "faq": [{"question": "Livrez-vous ?\u0000", "answer": "Oui, partout."}],
        },
        headers=headers,
    )
    assert r.status_code == 200, r.text
    assert r.json()["tagline"] == "Des sacs en cuir faits main."
    assert r.json()["faq"][0]["question"] == "Livrez-vous ?"
