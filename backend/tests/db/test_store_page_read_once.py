"""What the store page and Réputation read only once (the query audit of 2026-10-07), and why the
answers stay the same: the store's keys are resolved once and handed to the facts record
(`store_keys`), the small lookup tables a card reads are kept per session (`lookup_rows`), the
cards of one answer are built once (`cards_built`: a post sharing a product of the Vitrine takes
its card) and the store's own line on its cards is the one the page already holds
(`KnownStore`). Each test holds the shortcut to the long way round."""

import uuid
from datetime import timedelta

import pytest
from sqlalchemy import event, update

from app.models.catalogue import PreparationDelay, ProductOptionValue
from app.models.identity import Profile
from app.models.system import Setting
from app.services.catalogue.cards import KnownStore, MarketCards, OptionVocabulary, cards_built
from app.services.catalogue.lookups import lookup_rows
from app.services.store_page.facts import facts, store_keys
from tests.db.catalogue_factory import make_product
from tests.db.market_world import relax_limits
from tests.db.store_page_world import (
    API,
    buyer,
    community,
    finished_order,
    make_post,
    open_store,
    rate,
)

pytestmark = pytest.mark.integration

PAGE = f"{API}/public/stores"
LINKS = object()  # the presigned-link client of a reader (no photo here: never called)


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


class Counting:
    """The SQL statements sent while the block runs."""

    def __init__(self, engine):
        self.engine = engine
        self.statements: list[str] = []

    def _before(self, conn, cursor, statement, parameters, context, executemany):
        self.statements.append(statement)

    def __enter__(self):
        event.listen(self.engine.sync_engine, "before_cursor_execute", self._before)
        return self

    def __exit__(self, *exc):
        event.remove(self.engine.sync_engine, "before_cursor_execute", self._before)

    def on(self, table: str) -> int:
        return sum(1 for s in self.statements if f"FROM {table}" in s)


# ---------- the store's keys, read once ----------


async def test_the_facts_with_the_keys_handed_in_are_the_facts_read_alone(session, signup, chic):
    _, buyer_id = await buyer(session, signup)
    robe = await make_product(session, chic.profile.id, chic.user_id)
    order = await finished_order(session, chic, buyer_id, robe, as_pictured=True, shown=True)
    await rate(session, chic, buyer_id, order=order)
    alone = await facts(session, chic.profile.id)
    keys = await store_keys(session, chic.profile)
    assert keys.profile_ids[0] == chic.profile.id
    assert chic.profile.identifier_id in keys.identifiers
    assert await facts(session, chic.profile.id, keys=keys) == alone
    assert alone.orders.finished_total == 1 and alone.ratings.count == 1
    # keys are one store's: handed to another, nothing is read over the wrong store
    with pytest.raises(ValueError):
        await facts(session, uuid.uuid4(), keys=keys)


async def test_the_store_page_reads_the_store_s_identity_graph_once(api, session, chic, engine):
    await make_product(session, chic.profile.id, chic.user_id)
    session.expunge_all()
    with Counting(engine) as c:
        r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 200, r.text
    # the store's cluster and identifiers: read once for the whole page
    assert c.on("identifier_links") == 1 and c.on("identifier_edges") == 1


# ---------- the lookup tables, kept per session ----------


async def test_the_lookup_rows_are_read_once_and_as_the_models_name_them(session, engine):
    with Counting(engine) as c:
        first = await lookup_rows(session, ProductOptionValue)
        again = await lookup_rows(session, ProductOptionValue)
    assert again is first and len(c.statements) == 1
    beige = next(v for v in first if (v.axis_code, v.code) == ("colour", "beige"))
    assert beige.hex and beige.name_fr and isinstance(beige.sort, int)
    vocab = await OptionVocabulary.load(session)
    assert vocab.kind("colour") == "colour" and vocab.values[("colour", "beige")].hex == beige.hex
    delays = {d.code: d for d in await lookup_rows(session, PreparationDelay)}
    assert "h24" in delays and delays["h24"].name_en
    with pytest.raises(ValueError):
        await lookup_rows(session, Setting)


async def test_a_new_or_changed_row_is_seen_at_once(session):
    session.add(
        ProductOptionValue(
            axis_code="colour",
            code="zz_test",
            sort=99,
            name_fr="Essai",
            name_ar="Essai",
            name_en="Essai",
            hex="#123456",
        )
    )
    # pending: read the long way (flushed first), never from what was kept
    assert ("colour", "zz_test") in {
        (v.axis_code, v.code) for v in await lookup_rows(session, ProductOptionValue)
    }
    vocab = await OptionVocabulary.load(session)
    assert vocab.values[("colour", "zz_test")].hex == "#123456"
    # a statement that writes the table: what was kept is dropped
    await session.execute(
        update(ProductOptionValue).where(ProductOptionValue.code == "zz_test").values(hex="#654321")
    )
    vocab = await OptionVocabulary.load(session)
    assert vocab.values[("colour", "zz_test")].hex == "#654321"
    # the end of the transaction drops it too (the row was never committed)
    await session.rollback()
    assert ("colour", "zz_test") not in {
        (v.axis_code, v.code) for v in await lookup_rows(session, ProductOptionValue)
    }


async def test_a_commit_or_a_fresh_identity_map_reads_the_tables_again(session, engine):
    await lookup_rows(session, PreparationDelay)
    await session.commit()
    with Counting(engine) as c:
        await lookup_rows(session, PreparationDelay)
    assert len(c.statements) == 1
    session.expunge_all()  # a session that forgot its objects starts afresh
    with Counting(engine) as c:
        await lookup_rows(session, PreparationDelay)
        await lookup_rows(session, PreparationDelay)
    assert len(c.statements) == 1


# ---------- the cards of one answer, built once ----------


async def test_a_card_already_built_is_taken_again_for_the_same_reader_only(session, chic, engine):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    sac = await make_product(
        session, chic.profile.id, chic.user_id, name="Sac cabas", axes=(), category="home"
    )
    creme = await make_product(
        session, chic.profile.id, chic.user_id, name="Crème", axes=(), category="beauty"
    )
    builder = MarketCards(session, None, s3_public=LINKS)
    built = await builder.cards([robe, sac])
    with cards_built(builder, built):
        with Counting(engine) as c:
            again = await MarketCards(session, None, s3_public=LINKS).cards([sac, robe])
        assert again[0] is built[1] and again[1] is built[0] and c.statements == []
        # a product it did not build is built, in the order asked
        mixed = await MarketCards(session, None, s3_public=LINKS).cards([creme, robe])
        assert mixed[1] is built[0] and mixed[0].name == "Crème"
        # another governorate (other totals) or other links: built again
        tunis = await MarketCards(session, None, s3_public=LINKS, governorate="tunis").cards([robe])
        assert tunis[0] is not built[0] and tunis[0].delivery is not None
        other = await MarketCards(session, None, s3_public=object()).cards([robe])
        assert other[0] is not built[0] and other[0] == built[0]
    # after the answer nothing is kept: a card is live
    after = await MarketCards(session, None, s3_public=LINKS).cards([robe])
    assert after[0] is not built[0] and after[0] == built[0]


async def test_the_store_s_line_the_page_holds_is_the_line_the_cards_read(session, chic, engine):
    robe = await make_product(session, chic.profile.id, chic.user_id)
    plain = await MarketCards(session, None, s3_public=LINKS).cards([robe])
    record = await facts(session, chic.profile.id)
    profile = await session.get_one(Profile, chic.profile.id)
    known = {chic.profile.id: KnownStore(profile, chic.details, record.evidence_state)}
    with Counting(engine) as c:
        seeded = await MarketCards(session, None, s3_public=LINKS, known_stores=known).cards([robe])
    assert seeded == plain
    assert not [s for s in c.statements if "identifier_links" in s or "FROM profiles" in s]


async def test_a_post_sharing_a_product_shows_the_card_the_vitrine_built(
    api, session, signup, chic, engine
):
    older = await make_product(
        session, chic.profile.id, chic.user_id, name="Sac cabas", axes=(), category="home"
    )
    newer = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    session.add(Setting(key="store_page_new_count", value=1))  # "new" holds the robe only
    await session.commit()
    comm = await community(session)
    shares = {}
    for product, ago in ((newer, timedelta(hours=1)), (older, timedelta(hours=2))):
        shares[product.id] = await make_post(
            session,
            chic.user_id,
            comm,
            shop=chic,
            kind="shared_product",
            title=f"À voir : {product.name}",
            shared_product_id=product.id,
            product_card="big",
            ago=ago,
        )
    headers, _ = await buyer(session, signup)
    for who in ({}, headers):
        session.expunge_all()
        with Counting(engine) as c:
            r = await api.get(f"{PAGE}/chic-store", headers=who)
        assert r.status_code == 200, r.text
        v = r.json()["showcase"]
        assert [p["id"] for p in v["new"]] == [str(newer.id)]
        cards = {p["shared_product"]["card"]["id"]: p["shared_product"] for p in v["latest_posts"]}
        assert cards[str(newer.id)]["card"] == v["new"][0]  # the Vitrine's card
        # one batch of cards for the whole page (the shared Sac joined it); comments read twice
        # per batch, never per card (the counts, and the first words of a buyer who received it)
        assert c.on("product_variants") == 1 and c.on("product_comments") == 2
        # the same cards the post page shows, built alone
        for product_id, post in shares.items():
            alone = await api.get(f"{API}/posts/{post.id}", headers=who)
            assert alone.status_code == 200, alone.text
            assert alone.json()["shared_product"] == cards[str(product_id)]
    # a governorate asked for that is not the reader's own: the posts keep her own totals
    r = await api.get(f"{PAGE}/chic-store", params={"governorate": "sfax"})
    v = r.json()["showcase"]
    assert v["new"][0]["delivery"]["governorate"] == "sfax"
    assert all(p["shared_product"]["card"]["delivery"] is None for p in v["latest_posts"])
