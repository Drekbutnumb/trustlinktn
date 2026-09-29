"""Order book for verified stores.

- Recording an order runs the buyer check automatically (the store gets the buyer
  report for that number, logged and watermarked like any buyer check).
- The buyer gets a ready-to-send WhatsApp message (wa.me link, free) with a
  confirmation link; confirming requires signing in with that number, so a
  confirmed order is a mutual record.
- Status: pending_confirmation -> confirmed -> shipped -> delivered / refused / returned.
- A refused or returned parcel gives a pre-filled claim draft.
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import quote

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import ClaimType
from app.models.commerce import Carrier, Order, OrderEvent
from app.models.identity import Identifier, Profile
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.lookup import LookupResult, LookupService
from app.services.ownership import OwnershipService

TRANSITIONS = {
    "pending_confirmation": {"confirmed", "cancelled"},
    "confirmed": {"shipped", "cancelled"},
    "shipped": {"delivered", "refused", "returned"},
    "delivered": {"returned"},
}
PAYMENT_LABELS = {
    "cod": "paiement à la livraison",
    "d17": "D17",
    "flouci": "Flouci",
    "transfer": "virement",
    "mandat": "mandat",
    "other": "autre",
}
_CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def new_reference() -> str:
    return "ORD-" + "".join(secrets.choice(_CODE) for _ in range(6))


def money(value: Decimal) -> str:
    return f"{value:.3f} DT"


@dataclass
class CreatedOrder:
    order: Order
    buyer_check: LookupResult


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
    ) -> CreatedOrder:
        store = await self._my_store(user, store_url)
        phone = normalize_phone(buyer_phone)
        clean_items, total = self._validate_items(items)
        buyer, _ = await self.identity.add("phone", phone, source="order")
        if buyer.id == user.phone_identifier_id:
            raise ValidationFailedError("that's your own number", code="own_number")

        carrier = await self._carrier(carrier_code, delivery_company)
        order = Order(
            reference=new_reference(),
            carrier_code=carrier.code if carrier else None,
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
        check = await LookupService(self.s, self.redis, self.crypto).phone(phone, user=user, ip=ip)
        await self.s.flush()
        await self.s.refresh(order)
        return CreatedOrder(order, check)

    async def _carrier(self, code: str | None, name: str | None) -> Carrier | None:
        """Explicit code, or recognized from the free-text delivery company."""
        if code:
            carrier = await self.s.get(Carrier, code)
            if carrier is None or not carrier.active:
                raise ValidationFailedError("unknown delivery company", code="invalid_carrier")
            return carrier
        if not name:
            return None
        wanted = "".join(ch for ch in name.lower() if ch.isalnum())
        for carrier in await self.s.scalars(select(Carrier).where(Carrier.active)):
            keys = {
                "".join(ch for ch in k.lower() if ch.isalnum())
                for k in (carrier.code, carrier.name)
            }
            if any(k and (k in wanted or wanted in k) for k in keys):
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
        if status not in TRANSITIONS.get(order.status, set()):
            raise AppError(f"can't go from {order.status} to {status}", code="invalid_transition")
        order.status = status
        if tracking_number:
            order.tracking_number = tracking_number
        if status == "delivered":
            order.delivered_at = datetime.now(UTC)
        self.s.add(OrderEvent(order_id=order.id, status=status, actor_user_id=user.id, note=note))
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
        lines.append(f"Total : {money(order.total)} ({PAYMENT_LABELS[order.payment_method]})")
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

    async def by_token(self, token: str) -> Order:
        order = await self.s.scalar(select(Order).where(Order.confirm_token == token))
        if order is None:
            raise NotFoundError("order not found")
        return order

    async def confirm(self, user: User, token: str) -> Order:
        order = await self.by_token(token)
        if order.buyer_identifier_id != user.phone_identifier_id:
            raise ForbiddenError(
                "sign in with the phone number this order was made for", code="not_the_buyer"
            )
        if order.buyer_confirmed_at is None:
            order.buyer_user_id = user.id
            order.buyer_confirmed_at = datetime.now(UTC)
            if order.status == "pending_confirmation":
                order.status = "confirmed"
            self.s.add(
                OrderEvent(
                    order_id=order.id,
                    status="confirmed",
                    actor_user_id=user.id,
                    note="confirmed by the buyer",
                )
            )
            await self.s.flush()
        return order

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
        return {
            "title": f"Commande {order.reference} : colis {what}",
            "type": type_code,
            "direction": "seller_to_buyer",
            "target": {"type": "phone", "value": phone},
            "target_display": mask_phone(phone),
            "incident_date": incident.date().isoformat(),
            "amount": f"{order.total:.3f}",
            "order_id": str(order.id),
            "required_evidence": ctype.required_evidence if ctype else [],
            "text": (
                f"Commande {order.reference} confirmée puis colis {what}. "
                f"Transporteur : {order.delivery_company or '-'}, "
                f"suivi : {order.tracking_number or '-'}."
            ),
        }
