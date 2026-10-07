"""The rule `message_on_ship`: when the store marks an order shipped, a message from the store tells
the buyer in the order's conversation ("Votre colis est parti", with the tracking number when there
is one). The conversation is opened if none exists yet. It goes through the same guards as any
message (label words refused, numbers masked): a tracking number the guards would mask is left out
of the text, and a message that cannot be written never stops the shipping.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.commerce import Order
from app.models.users import User
from app.services.conversations.guards import mask_numbers
from app.services.conversations.service import ConversationService
from app.services.store_today.rules import rules_of

LEFT = "Votre colis est parti."
TRACKING = "Numéro de suivi : {number}."


async def tell_parcel_left(session: AsyncSession, user: User, order: Order) -> bool:
    """Writes the "parcel left" message as the store (the caller commits). True when it was
    written; False when the rule is off or the message could not be written (the order's buyer has
    no account, the conversation is closed...)."""
    if not (await rules_of(session, order.store_profile_id)).message_on_ship:
        return False
    number = (order.tracking_number or "").strip()
    texts = []
    if number and not mask_numbers(number)[1]:
        texts.append(f"{LEFT} {TRACKING.format(number=number)}")
    texts.append(LEFT)  # without the number: when it is masked, or the guards refuse the text
    service = ConversationService(session)  # no rate limit: it is the platform's own message
    for text in texts:
        try:
            await service.open(user, order_id=order.id, body=text)
        except AppError:
            continue
        return True
    return False
