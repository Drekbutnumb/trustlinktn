"""The demo's reviews as drawn (build map REV-1, section 9c, E6): stars, "comme annoncé", a text and
photos, on Chic Store's two finished Marché orders of the category bench (one answered "comme sur la
photo: oui", one "non").

- **The "oui" order**: five stars, "comme annoncé: oui", a text of facts and one photo a moderator
  already checked (it shows on the store page and in the dashboard's reviews).
- **The "non" order**: two stars, "pas comme annoncé", a text of facts, the store's single
  answer and one photo no moderator checked yet (only the buyer sees it: it waits in the
  moderators' queue, `GET /moderation/review-photos`).
- A few "utile" votes by other demo buyers (never the author, never the store).
- The older four-criteria ratings of Chic Store (step 8) stay: both shapes live together.

The reviews are rows written the way the app writes them (a finished order, the review published at
once, each photo waiting until a moderator checks it); the dates are real past dates, so the 30-day
window is not applied. Invented people and stores only.
"""

from datetime import timedelta

from sqlalchemy import select

from app.demo import art
from app.models.commerce import Order, StoreRating
from app.models.users import User
from app.services.community.media import MediaService
from app.services.ratings import RatingService
from app.services.reviews.useful import ReviewVotes

# (the order's answer to "comme sur la photo ?", stars, "comme annoncé", the text, the buyer's
# photo (her own shot of the item: Chic's real product photo framed and lit otherwise), whether a
# moderator already checked the photo, the store's answer, who found it useful)
REVIEWS = [
    (
        True,
        5,
        True,
        "La jupe est exactement comme sur les photos : le lin est souple et la taille est juste. "
        "Reçue en deux jours, emballée avec soin.",
        lambda: art.own_shot(art.real_photo("jupe") or b"", crop=0.1, turn=-3, warmth=8),
        True,
        None,
        ["buyer_amira", "buyer_youssef", "buyer_ines"],
    ),
    (
        False,
        2,
        False,
        "La couleur est plus claire que sur les photos. La coupe est correcte et le colis est "
        "arrivé à la date annoncée.",
        # lighter than the store's photo, as her text says
        lambda: art.own_shot(art.real_photo("chemise") or b"", crop=0.12, light=1.22),
        False,
        "Merci pour votre retour. La lumière de nos photos éclaircit un peu le blanc : nous "
        "l'écrivons maintenant sur la fiche du produit.",
        ["buyer_amira"],
    ),
]


async def build_reviews(seeder, stores: dict[str, str]) -> None:
    s = seeder.s
    chic = await seeder.profile(stores["chic"])
    owner = seeder.users["chic_owner"]
    media = MediaService(s, None, seeder.s3, seeder.s3_public, seeder.bucket)
    ratings = RatingService(s, seeder.crypto)
    votes = ReviewVotes(s, seeder.crypto)
    made = 0
    for answer, stars, described, text, photo, checked, reply, voters in REVIEWS:
        order = await s.scalar(
            select(Order)
            .where(
                Order.store_profile_id == chic.id,
                Order.source == "market",
                Order.confirm_token.like("demo-bench-%"),
                Order.as_pictured.is_(answer),
            )
            .order_by(Order.buyer_received_at)
            .limit(1)
        )
        if order is None or order.buyer_user_id is None:
            seeder.mismatches.append(f"reviews: no finished bench order of Chic answered {answer}")
            continue
        buyer = await s.get_one(User, order.buyer_user_id)
        picture = await seeder.community_photo(media, buyer, photo())
        review = StoreRating(
            profile_id=chic.id,
            rater_user_id=buyer.id,
            proof_type="order",
            order_id=order.id,
            stars=stars,
            as_described=described,
            photos=[{"media_id": str(picture), "checked": checked, "hidden": False}],
            comment=text,
            status="published",
            created_at=order.buyer_received_at + timedelta(days=1),
        )
        s.add(review)
        await s.flush()
        if reply:
            await ratings.reply(owner, review.id, reply)
        for key in voters:
            await votes.vote(seeder.users[key], review.id, True)
        made += 1
        what = (
            "five stars, comme annoncé, a checked photo, three useful"
            if checked
            else "two stars, pas comme annoncé, the store's answer, a photo waiting for a moderator"
        )
        seeder.cheat.append(
            (
                f"Step 37: a review as drawn on Chic Store ({what})",
                f"GET /api/v1/public/stores/chic-store/reviews (review {review.id})",
            )
        )
    await s.flush()
    seeder.report.append(
        f"Reviews as drawn: {made} on Chic Store (one with a checked photo, one 'pas comme "
        "annoncé' with a photo waiting in the moderators' queue), a few useful votes; the four "
        "older criteria ratings stay"
    )
    seeder.cheat.append(
        (
            "Step 37: the review photo waiting for a moderator (as a moderator)",
            "GET /api/v1/moderation/review-photos, then POST "
            "/api/v1/moderation/review-photos/{rating_id}/{media_id}",
        )
    )
