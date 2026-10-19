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
    if not (await rules_of(session, order.store_profile_id)).message_on_ship:
        return False
    number = (order.tracking_number or "").strip()
    texts = []
    if number and not mask_numbers(number)[1]:
        texts.append(f"{LEFT} {TRACKING.format(number=number)}")
    texts.append(LEFT)
    service = ConversationService(session)
    for text in texts:
        try:
            await service.open(user, order_id=order.id, body=text)
        except AppError:
            continue
        return True
    return False
