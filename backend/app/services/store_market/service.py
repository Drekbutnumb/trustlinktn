"""`GET /me/store/market`: the three parts of the Marché tab for the verified store (DSH-6)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import StoreMarketOut
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.store_market.demand import demand
from app.services.store_market.prices import prices
from app.services.store_market.tags import tags


class StoreMarketService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def market(self, user: User) -> StoreMarketOut:
        """Les prix, La demande, Hashtags of the account's verified store."""
        ref = await require_my_verified_store(self.s, user)
        return StoreMarketOut(
            prices=await prices(self.s, ref),
            demand=await demand(self.s, ref),
            tags=await tags(self.s, ref),
        )
