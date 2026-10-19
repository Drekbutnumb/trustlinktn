import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import event, select, update

from app.api.v1.ticket_schemas import TicketIn
from app.demo import art
from app.models.community import Comment, Community, ContentReport, Post
from app.models.images import Notification
from app.models.messaging import Ticket, TicketMessage
from app.models.system import AuditLog
from app.services.community.moderation import ContentModerationService
from app.services.tickets.filing import TicketFiling
from app.services.tickets.staff import TicketStaff

_WHEN: ContextVar[datetime | None] = ContextVar("demo_ticket_audit_time", default=None)


@event.listens_for(AuditLog, "before_insert")
def _date_the_entry(mapper, connection, row: AuditLog) -> None:
    when = _WHEN.get()
    if when is not None and row.created_at is None:
        row.created_at = when


@contextmanager
def happening_at(when: datetime):
    token = _WHEN.set(when)
    try:
        yield
    finally:
        _WHEN.reset(token)


@dataclass
class DemoTicket:
    number: str
    author: str
    subject: str
    reason: str
    body: str
    days_ago: float
    answer: str
    target: tuple[str, str] | None = None
    proofs: list[str] = field(default_factory=list)
    answered_after_hours: float = 5
    handled: bool = False
    read: bool = False


DEMO_TICKETS = [
    DemoTicket(
        "T-2041",
        "buyer_amira",
        "post",
        "post_contact",
        "Sous la publication de Chic Store, un commentaire donne un numéro pour commander "
        "ailleurs.",
        days_ago=3,
        answer="Le commentaire a été retiré et son auteur prévenu. Merci de l'avoir signalé.",
        target=("comment", ""),
        handled=True,
        read=True,
    ),
    DemoTicket(
        "T-2038",
        "buyer_amira",
        "store",
        "store_pay_first",
        "Dans les messages de la commande, la boutique demande un acompte par D17 avant d'envoyer "
        "le colis.",
        days_ago=1,
        answer="Nous lisons les messages de cette commande. Vous aurez une réponse sous 48 heures.",
        target=("store", "mode"),
        proofs=["chat_screenshot"],
        answered_after_hours=3,
    ),
    DemoTicket(
        "T-1990",
        "buyer_amira",
        "account",
        "account_change_number",
        "J'ai perdu mon ancienne carte SIM.",
        days_ago=46,
        answer="Votre identité a été confirmée par e-mail. Le nouveau numéro est actif.",
        handled=True,
        read=True,
    ),
    DemoTicket(
        "T-2040",
        "chic_owner",
        "store",
        "store_copies",
        "Deux de nos photos de la robe lin beige sont sur la page de cette boutique, avec un "
        "autre prix.",
        days_ago=1,
        answer="Nos photos d'origine sont à votre nom dans le registre. Nous avons écrit à la "
        "boutique : réponse sous 48 heures.",
        target=("store", "mode"),
        proofs=["listing_screenshot", "listing_screenshot"],
        answered_after_hours=4,
    ),
    DemoTicket(
        "T-2011",
        "chic_owner",
        "buyer",
        "buyer_insults",
        "Sous notre publication, trois commentaires insultants du même compte. Captures jointes.",
        days_ago=6,
        answer="Les commentaires sont retirés. Le compte ne peut plus commenter pendant 30 jours.",
        target=("user", "buyer_mehdi"),
        proofs=["chat_screenshot"],
        handled=True,
        read=True,
    ),
    DemoTicket(
        "T-1975",
        "chic_owner",
        "account",
        "account_change_number",
        "Nous changeons de ligne pour le numéro professionnel.",
        days_ago=44,
        answer="Le nouveau numéro est confirmé par SMS et affiché sur votre page.",
        handled=True,
        read=True,
    ),
]


def pictures(number: str) -> list[bytes]:
    if number == "T-2038":
        return [
            art.chat_screenshot(
                "Mode Sfax",
                [
                    ("me", "Bonjour, où en est ma commande ?"),
                    ("them", "Bonjour ! Envoyez 20 DT d'acompte par D17 avant l'envoi du colis."),
                    ("me", "Je préfère payer à la livraison."),
                    ("them", "Alors le colis ne part pas."),
                ],
            )
        ]
    if number == "T-2040":
        return [
            art.copied(art.real_photo("robe")),
            art.profile_screenshot(
                "mode.sfax.demo", "Mode Sfax", "Robes et accessoires. Livraison partout en Tunisie."
            ),
        ]
    if number == "T-2011":
        return [
            art.chat_screenshot(
                "@mehdi",
                [
                    ("them", "Vos prix sont une honte."),
                    ("them", "Personne ne vous respecte, vous méritez de fermer."),
                    ("them", "Je vais le dire à tout le monde, bande d'incapables."),
                ],
                time="21:07",
            )
        ]
    return []


async def _post_to_comment_under(seeder, chic_profile) -> Post:
    s = seeder.s
    post = await s.scalar(
        select(Post).where(Post.store_profile_id == chic_profile.id).order_by(Post.created_at)
    )
    if post is not None:
        return post
    community = await s.scalar(select(Community).order_by(Community.created_at))
    if community is None:
        community = Community(slug="demo-boutiques", name="Boutiques")
        s.add(community)
        await s.flush()
    chic_owner = seeder.users["chic_owner"]
    post = Post(
        community_id=community.id,
        author_user_id=chic_owner.id,
        store_profile_id=chic_profile.id,
        kind="store_post",
        title="Nouvelle collection de sacs",
        body="Les sacs en cuir de la collection sont arrivés.",
    )
    s.add(post)
    await s.flush()
    return post


async def _comment_with_a_number(seeder, chic_profile) -> Comment:
    post = await _post_to_comment_under(seeder, chic_profile)
    comment = Comment(
        post_id=post.id,
        author_user_id=seeder.users["buyer_karim"].id,
        body="Pour commander moins cher, écrivez-moi sur WhatsApp : 20 000 000.",
    )
    seeder.s.add(comment)
    post.comment_count += 1
    await seeder.s.flush()
    return comment


async def _backdate(
    s, spec: DemoTicket, ticket: Ticket, sent: datetime, answered: datetime
) -> None:
    await s.execute(
        update(Ticket)
        .where(Ticket.id == ticket.id)
        .values(created_at=sent, handled_at=answered if spec.handled else None)
    )
    await s.execute(
        update(TicketMessage)
        .where(TicketMessage.ticket_id == ticket.id)
        .values(created_at=answered)
    )
    await s.execute(
        update(Notification)
        .where(Notification.payload["ticket_id"].as_string() == str(ticket.id))
        .values(created_at=answered, read_at=answered + timedelta(hours=2) if spec.read else None)
    )
    if ticket.content_report_id is not None:
        await s.execute(
            update(ContentReport)
            .where(ContentReport.id == ticket.content_report_id)
            .values(created_at=sent, decided_at=answered)
        )
    await s.flush()


async def build_tickets(seeder, stores: dict[str, str]) -> dict[str, uuid.UUID]:
    s = seeder.s
    chic = await seeder.profile(stores["chic"])
    mode = await seeder.profile(stores["mode"])
    moderator = seeder.users["moderator"]
    filing = TicketFiling(s, seeder.redis)
    staff = TicketStaff(s)
    comment = await _comment_with_a_number(seeder, chic)
    ids: dict[str, uuid.UUID] = {}
    for spec in DEMO_TICKETS:
        author = seeder.users[spec.author]
        target_type, target_id = None, None
        if spec.target is not None:
            target_type, key = spec.target
            if target_type == "store":
                target_id = mode.id
            elif target_type == "user":
                target_id = seeder.users[key].id
            else:
                target_id = comment.id
        proofs = [
            await seeder.evidence(author, kind, data)
            for kind, data in zip(spec.proofs, pictures(spec.number), strict=True)
        ]
        created = await filing.create(
            author,
            TicketIn(
                subject=spec.subject,
                reason=spec.reason,
                target_type=target_type,
                target_id=target_id,
                body=spec.body,
                evidence_ids=proofs,
            ),
        )
        ticket = await s.get(Ticket, created.id)
        ticket.number = spec.number
        await s.flush()
        sent = datetime.now(UTC) - timedelta(days=spec.days_ago)
        answered = sent + timedelta(hours=spec.answered_after_hours)
        with happening_at(answered):
            await staff.answer(moderator, ticket.id, spec.answer)
            if spec.number == "T-2041":
                await ContentModerationService(s).decide(
                    moderator,
                    "comment",
                    comment.id,
                    "remove",
                    "Numéro de téléphone dans un commentaire public.",
                    "personal_info",
                )
            if spec.handled:
                await staff.set_status(moderator, ticket.id, "handled", None)
        await _backdate(s, spec, ticket, sent, answered)
        ids[spec.number] = ticket.id
    open_ones = [t.number for t in DEMO_TICKETS if not t.handled]
    seeder.report.append(
        f"Tickets: {len(DEMO_TICKETS)} (buyer_amira, chic_owner), open: {', '.join(open_ones)}"
    )
    seeder.cheat += [
        (
            "Step 23: buyer_amira's tickets (T-2041 and T-1990 handled, T-2038 in progress, "
            "unread answer)",
            "GET /api/v1/me/tickets (as buyer_amira)",
        ),
        ("Step 23: T-2038 Mode Sfax asks to be paid first (as buyer_amira)", str(ids["T-2038"])),
        (
            "Step 23: chic_owner's tickets (T-2040 copied photos in progress, T-2011 and T-1975 "
            "handled)",
            "GET /api/v1/me/tickets (as chic_owner)",
        ),
        ("Step 23: T-2040 in full: proofs, the store (as moderator)", str(ids["T-2040"])),
        ("Step 23: the staff queue, open first (as moderator)", "GET /api/v1/admin/tickets"),
    ]
    return ids
