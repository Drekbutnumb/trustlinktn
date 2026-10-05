"""The demo store page (build map section 8a, SPG-1…6): Chic Store's page as the drawing shows it,
and a short name for every verified store.

Data first: `CHIC_PAGE` is a plain row, so a store with a richer page later is one more row. The
page itself is read by the real routes (`GET /public/stores/{slug}`); what this writes is only what
the store itself chooses: its description and its answers, its three pinned products, the order of
its Vitrine blocks, and one follower who asked to hear of new products. Everything else on the page
(the facts record, the reviews, the disputes, the products) comes from what the other scenes made.

Invented store and people only.
"""

from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.community import StoreFollow
from app.models.identity import Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.services.store_page.slugs import free_slug

CHIC_PAGE = {
    "description": (
        "Petite boutique de prêt-à-porter féminin ouverte à Tunis en 2023. Nous choisissons chaque "
        "pièce, nous la photographions nous-mêmes et nous l'expédions sous 48 heures."
    ),
    "layout_code": "vitrine",
    "faq": [
        {
            "question": "Livrez-vous en dehors de Tunis ?",
            "answer": "Oui, dans toute la Tunisie, en 2 à 3 jours. Le paiement se fait au livreur.",
        },
        {
            "question": "Puis-je échanger un article ?",
            "answer": "Oui, sous 7 jours si l'article n'a pas servi.",
        },
    ],
    # three pinned products, in order (their names are in app/demo/market.py)
    "pins": (
        "Sac cuir camel, anses réglables",
        "Robe lin beige, coupe droite",
        "Chemise en lin blanc",
    ),
    # a custom order of the Vitrine: the posts before the new products, the delivery and the
    # answers at the end (the shop block is left out: Chic has no shop)
    "blocks": ["pinned", "latest_posts", "new", "most_ordered", "delivery", "faq"],
    # who asked to hear of its new products ("me prévenir")
    "notify": ["amira"],
}


async def give_slugs(seeder) -> list[str]:
    """Every verified store has a short name (its page is /stores/<slug>): the ones set up before
    the page existed get one from their name. Returns the short names given."""
    s = seeder.s
    rows = await s.execute(
        select(StoreDetails, Profile.current_handle)
        .join(Profile, Profile.id == StoreDetails.profile_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == StoreDetails.profile_id)
        .where(OwnershipPeriod.ended_at.is_(None), StoreDetails.slug.is_(None))
    )
    given = []
    for details, handle in rows.all():
        details.slug = await free_slug(s, details.name or handle)
        await s.flush()
        given.append(details.slug)
    return given


async def build_store_page(seeder, stores: dict[str, str]) -> None:
    """Writes the demo store page (see the module docstring). Runs after the Marché and its orders
    (scene_market): it pins products the Marché made. `stores`: persona key -> page url."""
    s = seeder.s
    chic = await seeder.profile(stores["chic"])
    pins = []
    for name in CHIC_PAGE["pins"]:
        pins.append(
            await s.scalar(
                select(Product.id).where(Product.profile_id == chic.id, Product.name == name)
            )
        )
    await s.execute(
        update(StoreDetails)
        .where(StoreDetails.profile_id == chic.id)
        .values(
            description=CHIC_PAGE["description"],
            layout_code=CHIC_PAGE["layout_code"],
            faq=CHIC_PAGE["faq"],
            pinned_product_ids=pins,
            showcase_blocks=CHIC_PAGE["blocks"],
        )
    )
    for who in CHIC_PAGE["notify"]:
        user = seeder.who(who)
        followed = await s.execute(
            update(StoreFollow)
            .where(StoreFollow.user_id == user.id, StoreFollow.profile_id == chic.id)
            .values(notify_products=True)
        )
        if not followed.rowcount:  # not following yet: follows, with the wish
            s.add(StoreFollow(user_id=user.id, profile_id=chic.id, notify_products=True))
    await s.flush()
    given = await give_slugs(seeder)

    seeder.report.append(
        "Store page: Chic Store with 3 pinned products and its own block order, "
        f"{len(CHIC_PAGE['notify'])} follower who asked to hear of new products, "
        f"short names given: {', '.join(given) or 'none missing'}"
    )
    seeder.cheat += [
        (
            "Step 24: Chic Store's page (anyone; amira follows it; chic_owner is the owner)",
            "GET /api/v1/public/stores/chic-store",
        ),
        (
            "Step 24: inside the store (search, categories, timeline by month)",
            "GET /api/v1/public/stores/chic-store/products?q=lin&group=month&sort=most_ordered",
        ),
        (
            "Step 24: its reviews of verified purchases",
            "GET /api/v1/public/stores/chic-store/reviews",
        ),
        (
            "Step 24: a store's public disputes (masked)",
            "GET /api/v1/public/stores/mode-sfax/disputes",
        ),
        (
            "Step 24: the owner's tools (as chic_owner): pins, blocks, look; where it may post",
            "PATCH /api/v1/me/store/page ; GET /api/v1/me/store/post-targets",
        ),
        (
            "Step 24: the link from a profile id to its page",
            f"GET /api/v1/public/stores/by-profile/{chic.id}",
        ),
        (
            "Step 24: amira follows Chic and asked to hear of new products (publish one as "
            "chic_owner: she is told)",
            f"PUT /api/v1/stores/{chic.id}/follow {{notify_products: true}}",
        ),
    ]
