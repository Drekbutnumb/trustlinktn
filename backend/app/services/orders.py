"""Order book for verified stores.

- Recording an order runs the buyer check automatically (the store gets the buyer
  report for that number, logged and watermarked like any buyer check).
- The buyer gets a ready-to-send WhatsApp message (wa.me link, free) with a
  confirmation link; confirming requires signing in with that number, so a
  confirmed order is a mutual record.
- Status: pending_confirmation -> confirmed -> shipped -> delivered / refused / returned.
- A store born on TrustLinkTN has a few open orders at most until some are delivered
  (`409 new_store_order_limit`, services/native_store.py).
- A refused or returned parcel gives a pre-filled claim draft.
- The buyer (signed in with the order's number) sees their orders ("My orders") and
  answers "received" / "not received"; "not received" gives a pre-filled claim draft.
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation
from urllib.parse import quote

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.core.rate_limit import RateLimitedError
from app.models.claims import ClaimType
from app.models.commerce import Carrier, Order, OrderChannel, OrderEvent, PaymentMethod
from app.models.identity import Identifier, Profile
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.claims import ConflictError
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.inbox import notify_user
from app.services.lookup import LookupResult, LookupService
from app.services.native_store import check_order_limit
from app.services.order_flow import move
from app.services.ownership import OwnershipService
from app.services.settings import get_setting

# The buyer's answer is possible once the store confirmed the order.
RECEIVED_FROM = {"confirmed", "shipped", "delivered", "returned"}
NOT_RECEIVED_FROM = {"confirmed", "shipped", "delivered"}
# French wording for the WhatsApp message and the receipt. The list of methods itself
# is the payment_methods table; a method added later uses its table label.
PAYMENT_FR = {
    "cod": "paiement à la livraison",
    "d17": "D17",
    "flouci": "Flouci",
    "transfer": "virement",
    "mandat": "mandat",
    "other": "autre",
}
STATUS_FR = {
    "pending_confirmation": "en attente de confirmation",
    "confirmed": "confirmée",
    "shipped": "expédiée",
    "delivered": "livrée",
    "refused": "refusée",
    "returned": "retournée",
    "cancelled": "annulée",
}
_CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


async def payment_label(session: AsyncSession, code: str) -> str:
    if code in PAYMENT_FR:
        return PAYMENT_FR[code]
    method = await session.get(PaymentMethod, code)
    return method.label if method else code


def buyer_answer(order: Order) -> str | None:
    """The buyer's own answer: received (wins) / not_received / none yet."""
    if order.buyer_received_at:
        return "received"
    return "not_received" if order.buyer_not_received_at else None


def new_reference() -> str:
    return "ORD-" + "".join(secrets.choice(_CODE) for _ in range(6))


def money(value: Decimal) -> str:
    return f"{value:.3f} DT"


@dataclass
class CreatedOrder:
    order: Order
    buyer_check: LookupResult | None
    # Why there is no buyer check (the order is recorded anyway):
    # daily_check_limit | lookups_suspended
    buyer_check_unavailable: str | None = None


class OrderService:
    def __init__(self, session: AsyncSession, redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    # ---------- store side ----------

    async def _my_store(self, user: User, store_url: str | None) -> Profile:
        stores = await OwnershipService(self.s, self.crypto).my_stores(user)
        if not stores:
            raise ForbiddenError("verify your store first", code="store_required")
        if store_url is None:
            return stores[0].profile
        for v in stores:
            if v.profile.url == store_url:
                return v.profile
        raise ValidationFailedError("that store isn't one of yours", code="not_your_store")

    async def create(
        self,
        user: User,
        *,
        store_url: str | None,
        buyer_phone: str,
        items: list[dict],
        payment_method: str,
        delivery_company: str | None,
        tracking_number: str | None,
        city: str | None,
        note: str | None,
        ip: str | None,
        carrier_code: str | None = None,
        channel_code: str | None = None,
    ) -> CreatedOrder:
        store = await self._my_store(user, store_url)
        # A new store born here: a few open orders until some are delivered (STO-3).
        await check_order_limit(self.s, store.id)
        phone = normalize_phone(buyer_phone)
        clean_items, total = self._validate_items(items)
        method = await self.s.get(PaymentMethod, payment_method)
        if method is None or not method.active:
            raise ValidationFailedError("unknown payment method", code="invalid_payment_method")
        buyer, _ = await self.identity.add("phone", phone, source="order")
        if buyer.id == user.phone_identifier_id:
            raise ValidationFailedError("that's your own number", code="own_number")

        carrier = await self._carrier(carrier_code, delivery_company)
        channel = await self._channel(channel_code)
        order = Order(
            reference=new_reference(),
            carrier_code=carrier.code if carrier else None,
            channel_code=channel,
            store_profile_id=store.id,
            seller_user_id=user.id,
            buyer_identifier_id=buyer.id,
            items=clean_items,
            total=total,
            payment_method=payment_method,
            delivery_company=delivery_company or (carrier.name if carrier else None),
            tracking_number=tracking_number,
            city=city,
            note=note,
            confirm_token=secrets.token_urlsafe(16),
        )
        self.s.add(order)
        await self.s.flush()
        self.s.add(OrderEvent(order_id=order.id, status=order.status, actor_user_id=user.id))
        # The buyer check, automatically (only reviewed claims; watermarked; logged).
        # Without it (daily check limit, lookups sanction) the order is still recorded.
        check, unavailable = None, None
        try:
            check = await LookupService(self.s, self.redis, self.crypto).phone(
                phone, user=user, ip=ip
            )
        except RateLimitedError:
            unavailable = "daily_check_limit"
        except ForbiddenError:
            unavailable = "lookups_suspended"
        await self.s.flush()
        await self.s.refresh(order)
        return CreatedOrder(order, check, unavailable)

    async def _channel(self, code: str | None) -> str | None:
        """Where the order was taken (a code of `order_channels`); `422 unknown_channel`."""
        if not code or not code.strip():
            return None
        channel = await self.s.get(OrderChannel, code.strip().lower())
        if channel is None or not channel.active:
            raise ValidationFailedError("unknown channel", code="unknown_channel")
        return channel.code

    async def _carrier(self, code: str | None, name: str | None) -> Carrier | None:
        """Explicit code, or recognized from the free-text delivery company."""
        if code:
            carrier = await self.s.get(Carrier, code.strip().lower())
            if carrier is None or not carrier.active:
                raise ValidationFailedError("unknown delivery company", code="invalid_carrier")
            return carrier
        wanted = "".join(ch for ch in (name or "").lower() if ch.isalnum())
        if len(wanted) < 3:  # "-", "?", "a": not a company name
            return None
        for carrier in await self.s.scalars(select(Carrier).where(Carrier.active)):
            keys = {
                "".join(ch for ch in k.lower() if ch.isalnum())
                for k in (carrier.code, carrier.name)
            }
            # "Intigo Express" -> intigo; but a generic word ("delivery") matches nothing.
            if any(len(k) >= 3 and (k == wanted or k in wanted) for k in keys):
                return carrier
        return None

    @staticmethod
    def _validate_items(items: list[dict]) -> tuple[list[dict], Decimal]:
        if not items:
            raise ValidationFailedError("add at least one item", code="invalid_items")
        clean, total = [], Decimal(0)
        for item in items:
            try:
                qty = int(item.get("qty", 1))
                price = Decimal(str(item["unit_price"]))
            except (KeyError, ValueError, InvalidOperation) as exc:
                raise ValidationFailedError(
                    "each item needs a price", code="invalid_items"
                ) from exc
            name = str(item.get("name", "")).strip()
            if not name or qty < 1 or price < 0:
                raise ValidationFailedError("invalid item", code="invalid_items")
            clean.append(
                {
                    "name": name[:120],
                    "size": (str(item["size"])[:20] if item.get("size") else None),
                    "color": (str(item["color"])[:30] if item.get("color") else None),
                    "qty": qty,
                    "unit_price": f"{price:.3f}",
                }
            )
            total += price * qty
        return clean, total.quantize(Decimal("0.001"))

    async def get_for_store(self, user: User, order_id: uuid.UUID, lock: bool = False) -> Order:
        order = await self.s.get(Order, order_id, with_for_update=lock)
        if order is None or order.seller_user_id != user.id:
            raise NotFoundError("order not found")
        return order

    async def list_for_store(
        self, user: User, status: str | None, limit: int, before: datetime | None
    ) -> list[Order]:
        stmt = (
            select(Order)
            .where(Order.seller_user_id == user.id)
            .order_by(Order.created_at.desc())
            .limit(limit)
        )
        if status:
            stmt = stmt.where(Order.status == status)
        if before:
            stmt = stmt.where(Order.created_at < before)
        return list(await self.s.scalars(stmt))

    async def set_status(
        self,
        user: User,
        order_id: uuid.UUID,
        status: str,
        note: str | None,
        tracking_number: str | None,
    ) -> Order:
        order = await self.get_for_store(user, order_id, lock=True)
        if order.source != "book":
            # a Marché order moves through "Ma boutique, tab Commandes" (its checks and notices)
            raise AppError("a Marché order moves from Ma boutique", code="use_store_orders")
        await move(self.s, order, status, actor_user_id=user.id, note=note)  # invalid_transition
        if tracking_number:
            order.tracking_number = tracking_number
        await self.s.flush()
        return order

    async def history(self, order: Order) -> list[OrderEvent]:
        return list(
            await self.s.scalars(
                select(OrderEvent)
                .where(OrderEvent.order_id == order.id)
                .order_by(OrderEvent.created_at)
            )
        )

    async def buyer_phone(self, order: Order) -> str:
        ident = await self.s.get_one(Identifier, order.buyer_identifier_id)
        return self.identity.reveal(ident)

    # ---------- WhatsApp confirmation ----------

    async def whatsapp_message(self, order: Order) -> tuple[str, str]:
        """(message text, wa.me link opening WhatsApp with it ready to send)."""
        store = await self.s.get_one(Profile, order.store_profile_id)
        lines = [f"Bonjour 👋 Merci pour votre commande chez @{store.current_handle or store.url}"]
        lines.append(f"Réf : {order.reference}")
        for i in order.items:
            detail = " ".join(filter(None, [i.get("size"), i.get("color")]))
            lines.append(
                f"• {i['name']}{' (' + detail + ')' if detail else ''} x{i['qty']}"
                f" — {money(Decimal(i['unit_price']))}"
            )
        paid = await payment_label(self.s, order.payment_method)
        lines.append(f"Total : {money(order.total)} ({paid})")
        if order.delivery_company or order.city:
            lines.append(
                "Livraison : " + " → ".join(filter(None, [order.delivery_company, order.city]))
            )
        link = f"{get_settings().public_base_url}/o/{order.confirm_token}"
        lines.append(f"Merci de confirmer votre commande ici : {link}")
        text = "\n".join(lines)
        phone = (await self.buyer_phone(order)).lstrip("+")
        return text, f"https://wa.me/{phone}?text={quote(text)}"

    # ---------- buyer side ----------

    async def by_token(self, token: str, lock: bool = False) -> Order:
        stmt = select(Order).where(Order.confirm_token == token)
        order = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        if order is None:
            raise NotFoundError("order not found")
        return order

    @staticmethod
    def is_buyer(user: User, order: Order) -> bool:
        return order.buyer_user_id == user.id or (
            order.buyer_identifier_id == user.phone_identifier_id
        )

    async def buyer_order(
        self,
        user: User,
        *,
        token: str | None = None,
        order_id: uuid.UUID | None = None,
        lock: bool = True,
    ) -> Order:
        """An order of mine as the buyer: by the link's token or by id ("My orders")."""
        if token is not None:
            order = await self.by_token(token, lock=lock)
            if not self.is_buyer(user, order):
                raise ForbiddenError(
                    "sign in with the phone number this order was made for",
                    code="not_the_buyer",
                )
            return order
        order = await self.s.get(Order, order_id, with_for_update=lock)
        if order is None or not self.is_buyer(user, order):
            raise NotFoundError("order not found")
        return order

    async def list_for_buyer(self, user: User, limit: int, before: datetime | None) -> list[Order]:
        """My orders as a buyer: orders made for my number (confirmed or not)."""
        stmt = (
            select(Order)
            .where(
                or_(
                    Order.buyer_user_id == user.id,
                    Order.buyer_identifier_id == user.phone_identifier_id,
                )
            )
            .order_by(Order.created_at.desc())
            .limit(limit)
        )
        if before:
            stmt = stmt.where(Order.created_at < before)
        return list(await self.s.scalars(stmt))

    def _mark_confirmed(self, user: User, order: Order) -> None:
        if order.buyer_confirmed_at is None:
            order.buyer_user_id = user.id
            order.buyer_confirmed_at = datetime.now(UTC)

    async def confirm(
        self, user: User, token: str | None = None, *, order_id: uuid.UUID | None = None
    ) -> Order:
        order = await self.buyer_order(user, token=token, order_id=order_id)
        if order.status == "cancelled":
            raise AppError("this order was cancelled by the store", code="order_cancelled")
        if order.buyer_confirmed_at is None:
            self._mark_confirmed(user, order)
            if order.status == "pending_confirmation":
                await move(
                    self.s, order, "confirmed", actor_user_id=user.id, note="confirmed by the buyer"
                )
            else:
                self.s.add(
                    OrderEvent(
                        order_id=order.id,
                        status=order.status,
                        actor_user_id=user.id,
                        note="confirmed by the buyer",
                    )
                )
            await self.s.flush()
        return order

    async def mark_received(
        self, user: User, *, token: str | None = None, order_id: uuid.UUID | None = None
    ) -> Order:
        """The buyer says the parcel arrived: the order counts as delivered (the buyer's
        word, not only the store's) and the buyer can rate the store."""
        order = await self.buyer_order(user, token=token, order_id=order_id)
        if order.buyer_received_at is not None:
            return order
        if order.status not in RECEIVED_FROM:
            raise AppError(
                f"can't mark a {order.status} order as received", code="invalid_transition"
            )
        now = datetime.now(UTC)
        self._mark_confirmed(user, order)
        order.buyer_received_at = now
        note = "received, confirmed by the buyer"
        if order.status in ("confirmed", "shipped"):
            await move(self.s, order, "delivered", actor_user_id=user.id, note=note, now=now)
        else:
            self.s.add(
                OrderEvent(order_id=order.id, status=order.status, actor_user_id=user.id, note=note)
            )
        if order.source == "market" and order.access_until is None and order.delivered_at:
            # the store may still read the buyer's contact for this order, for a while (ORD-6)
            days = int(await get_setting(self.s, "order_contact_access_days"))
            order.access_until = order.delivered_at + timedelta(days=days)
        await notify_user(
            self.s, order.seller_user_id, "order.received", {"order_id": str(order.id)}
        )
        await self.s.flush()
        return order

    async def mark_not_received(
        self, user: User, *, token: str | None = None, order_id: uuid.UUID | None = None
    ) -> tuple[Order, dict]:
        """The buyer says nothing arrived: recorded on the order (the store sees it)
        and a pre-filled claim draft is returned (evidence still needed to file it)."""
        order = await self.buyer_order(user, token=token, order_id=order_id)
        if order.buyer_received_at is not None:
            raise ConflictError("you already said you received it", code="already_received")
        if order.status not in NOT_RECEIVED_FROM:
            raise AppError(
                f"can't mark a {order.status} order as not received", code="invalid_transition"
            )
        if order.buyer_not_received_at is None:
            self._mark_confirmed(user, order)
            order.buyer_not_received_at = datetime.now(UTC)
            self.s.add(
                OrderEvent(
                    order_id=order.id,
                    status=order.status,
                    actor_user_id=user.id,
                    note="not received, said the buyer",
                )
            )
            await notify_user(
                self.s, order.seller_user_id, "order.not_received", {"order_id": str(order.id)}
            )
            await self.s.flush()
        return order, await self.not_received_draft(order)

    async def not_received_draft(self, order: Order) -> dict:
        """Buyer -> store claim, pre-filled from the order (facts only)."""
        await self.s.refresh(order)
        store = await self.s.get_one(Profile, order.store_profile_id)
        prepaid = order.payment_method != "cod"
        type_code = "paid_not_received" if prepaid else None  # else: classified later
        ctype = await self.s.get(ClaimType, type_code) if type_code else None
        paid = await payment_label(self.s, order.payment_method)
        confirmed = (
            f"confirmée par moi sur TrustLinkTN le {order.buyer_confirmed_at:%d/%m/%Y}"
            if order.buyer_confirmed_at
            else "enregistrée par le magasin"
        )
        return {
            "title": f"Commande {order.reference} non reçue",
            "type": ctype.code if ctype else None,
            "direction": "buyer_to_seller",
            "target": {"type": "profile", "value": store.url},
            "target_display": f"@{store.current_handle}" if store.current_handle else store.url,
            "platform": store.platform_code,
            "incident_date": order.created_at.date().isoformat(),
            "amount": f"{order.total:.3f}",
            "order_id": str(order.id),  # links the claim to this order (proof of purchase)
            "order_reference": order.reference,
            "required_evidence": ctype.required_evidence if ctype else [],
            "text": (
                f"Commande {order.reference} ({money(order.total)}, {paid}) {confirmed}. "
                f"Statut indiqué par le magasin : {STATUS_FR.get(order.status, order.status)}. "
                f"Colis non reçu à ce jour. "
                f"Transporteur : {order.delivery_company or '-'}, "
                f"suivi : {order.tracking_number or '-'}."
            ),
        }

    # ---------- delivery report draft ----------

    async def delivery_report_draft(self, user: User, order_id: uuid.UUID) -> dict:
        """A problem with the delivery company on this order: pre-filled report."""
        order = await self.get_for_store(user, order_id)
        await self.s.refresh(order)
        if order.carrier_code is None:
            raise AppError("no delivery company on this order", code="no_carrier")
        suggestion = {
            "delivered": "cod_not_remitted",
            "refused": "return_lost",
            "returned": "return_lost",
            "shipped": "parcel_lost",
        }.get(order.status, "no_communication")
        ctype = await self.s.get(ClaimType, suggestion)
        carrier = await self.s.get_one(Carrier, order.carrier_code)
        incident = order.delivered_at or order.updated_at or datetime.now(UTC)
        return {
            "title": f"{carrier.name} : commande {order.reference}",
            "type": suggestion,
            "direction": "to_delivery",
            "as_store": True,
            "carrier_code": carrier.code,
            "target": {"type": "carrier", "value": carrier.code},
            "incident_date": incident.date().isoformat(),
            "amount": f"{order.total:.3f}",
            "order_id": str(order.id),
            "required_evidence": ctype.required_evidence if ctype else [],
            "text": (
                f"Commande {order.reference} confiée à {carrier.name} "
                f"(suivi : {order.tracking_number or '-'})."
            ),
        }

    # ---------- claim draft ----------

    async def claim_draft(self, user: User, order_id: uuid.UUID) -> dict:
        order = await self.get_for_store(user, order_id)
        await self.s.refresh(order)  # timestamps set by the database must be loaded
        type_code = {"refused": "refused_on_delivery", "returned": "return_manipulation"}.get(
            order.status
        )
        if type_code is None:
            raise AppError(
                "claims from orders are for refused or returned parcels", code="not_claimable"
            )
        ctype = await self.s.get(ClaimType, type_code)
        phone = await self.buyer_phone(order)
        what = "refusé" if order.status == "refused" else "retourné"
        incident = order.delivered_at or order.updated_at or datetime.now(UTC)
        confirmed = (
            f"confirmée par l'acheteur sur TrustLinkTN le {order.buyer_confirmed_at:%d/%m/%Y}"
            if order.buyer_confirmed_at
            else "enregistrée par le magasin (non confirmée par l'acheteur sur TrustLinkTN)"
        )
        return {
            "title": f"Commande {order.reference} : colis {what}",
            "type": type_code,
            "direction": "seller_to_buyer",
            "target": {"type": "phone", "value": phone},
            "target_display": mask_phone(phone),
            "incident_date": incident.date().isoformat(),
            "amount": f"{order.total:.3f}",
            "order_id": str(order.id),
            "buyer_confirmed": order.buyer_confirmed_at is not None,
            "required_evidence": ctype.required_evidence if ctype else [],
            "text": (
                f"Commande {order.reference} {confirmed}, puis colis {what}. "
                f"Transporteur : {order.delivery_company or '-'}, "
                f"suivi : {order.tracking_number or '-'}."
            ),
        }
