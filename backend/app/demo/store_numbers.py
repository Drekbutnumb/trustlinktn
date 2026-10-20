from datetime import UTC, datetime, time, timedelta

from sqlalchemy import select, update

from app.core.tz import TUNIS, tunis_today
from app.demo import art
from app.models.commerce import Order, TrustCard
from app.models.identity import Identifier, Profile
from app.models.impact import LookalikeCheck, RefusalCount
from app.models.system import Lookup
from app.services.community.filters import ACCUSATION_BLOCKED, PHONE_BLOCKED
from app.services.lookalike.notices import run_lookalike_notices, week_before
from app.services.lookup import LookupService
from app.services.trust_cards import TrustCardService

LOOKALIKE = "https://www.instagram.com/chic.store.demo.tn/"
LOOKALIKE_TYPED = "instagram.com/chic_store_demo"
LOOKALIKE_LOOKUPS = 5
COPIED_PHOTO = 4
REFUSALS = {
    (ACCUSATION_BLOCKED, "texts"): (3, 2, 4, 1, 2, 3, 2),
    (PHONE_BLOCKED, "texts"): (2, 1, 3, 1, 2, 1, 1),
    (ACCUSATION_BLOCKED, "messages"): (1, 2, 1, 1, 2, 1, 0),
}
REFUSAL_DAYS = (1, 3, 6, 9, 13, 18, 24)
CHECKED_BEFORE_EVERY = 3
CHECKED_BEFORE_HOURS = 2


async def _lookalike_page(seeder) -> Profile:
    from app.demo.seed import chic_original

    page = await seeder.profile(LOOKALIKE)
    await seeder.snapshot(
        page,
        {"https://demo.trustlink.tn/chic-copy/0.jpg": art.copied(chic_original(COPIED_PHOTO))},
        profile_data={
            "internal_id": "7390777",
            "name": "Chic Store",
            "bio": "Nouvelle page, livraison partout",
            "avatar_url": None,
            "handle": "chic.store.demo.tn",
        },
    )
    return page


async def _lookalike_checks(seeder, chic: Profile) -> int:
    lookups = LookupService(seeder.s, seeder.redis, seeder.crypto)
    for _ in range(LOOKALIKE_LOOKUPS):
        await lookups.store(LOOKALIKE, user=None, ip=None)
    await lookups.store(LOOKALIKE_TYPED, user=None, ip=None)
    card = await seeder.s.scalar(select(TrustCard).where(TrustCard.profile_id == chic.id))
    if card is not None:
        await TrustCardService(seeder.s, seeder.redis, seeder.crypto).check(card.slug, LOOKALIKE)
    start, _ = week_before(datetime.now(TUNIS))
    when = datetime.combine(start.date() + timedelta(days=2), time(15), tzinfo=TUNIS)
    await seeder.s.execute(
        update(LookalikeCheck)
        .where(LookalikeCheck.verified_profile_id == chic.id)
        .values(created_at=when.astimezone(UTC))
    )
    await seeder.s.flush()
    return await run_lookalike_notices(seeder.s, force=True)


async def _refusals(seeder) -> None:
    today = tunis_today()
    for (code, place), counts in REFUSALS.items():
        for days_ago, n in zip(REFUSAL_DAYS, counts, strict=True):
            if n:
                seeder.s.add(
                    RefusalCount(
                        day=today - timedelta(days=days_ago), code=code, place=place, count=n
                    )
                )
    await seeder.s.flush()


async def _lookups_before_orders(seeder) -> int:
    orders = list(
        await seeder.s.scalars(
            select(Order).where(Order.buyer_user_id.is_not(None)).order_by(Order.created_at)
        )
    )
    added = 0
    for i, order in enumerate(orders):
        if i % CHECKED_BEFORE_EVERY == 0:
            continue
        store = await seeder.s.get_one(Profile, order.store_profile_id)
        ident = await seeder.s.get_one(Identifier, store.identifier_id)
        seeder.s.add(
            Lookup(
                user_id=order.buyer_user_id,
                query_type="store",
                query_hmac=ident.value_hmac,
                result_cluster_id=await seeder.identity.cluster_id_of(ident.id),
                purpose="seller_check",
                created_at=order.created_at - timedelta(hours=CHECKED_BEFORE_HOURS),
            )
        )
        added += 1
    await seeder.s.flush()
    return added


async def build_store_numbers(seeder) -> None:
    from app.demo.seed import CHIC

    chic = await seeder.profile(CHIC)
    page = await _lookalike_page(seeder)
    told = await _lookalike_checks(seeder, chic)
    await _refusals(seeder)
    checked = await _lookups_before_orders(seeder)
    seeder.cheat.append(
        (
            "Lookalike page (Vérifier: a band names Chic Store; Chic's card check says the same)",
            f"{LOOKALIKE} (profile {page.id})",
        )
    )
    seeder.report.append(
        f"store numbers: lookalike notice to {told} owner(s), "
        f"{checked} orders whose buyer checked the store first"
    )
