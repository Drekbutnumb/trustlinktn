"""A store's inbox, the facade the routes use (section 9c part J): the list (J1), one thread (J2),
an answer (J3) and a proposed answer (J4). Every call is the verified store owner's (`404 no_store`,
`403 store_not_verified`): a store account that is not verified yet has a buyer's rights only."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_inbox_schemas import InboxDraftOut, InboxPageOut, InboxThreadOut
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.catalogue.comments import ProductCommentService
from app.services.community.present import Presenter as CommunityPresenter
from app.services.conversations.service import ConversationService
from app.services.my_store import require_my_verified_store
from app.services.ownership import OwnershipService
from app.services.settings import get_setting
from app.services.store_inbox import listing
from app.services.store_inbox.answer import Answerer
from app.services.store_inbox.draft import DraftService
from app.services.store_inbox.items import ItemBuilder
from app.services.store_inbox.thread import Loaded, ThreadLoader


class StoreInboxService:
    def __init__(
        self,
        session: AsyncSession,
        conversations: ConversationService,
        comments: ProductCommentService,
        community: CommunityPresenter | None = None,
        redis=None,
    ):
        self.s = session
        self.conversations = conversations
        self.comments = comments
        self.redis = redis
        self.loader = ThreadLoader(session, conversations.view, community)
        self.items = ItemBuilder(session, conversations.view)

    async def _owned(self, user: User) -> list[uuid.UUID]:
        """The stores the account owns now (their products and reviews are the inbox's)."""
        ref = await require_my_verified_store(self.s, user)
        ids = [v.profile.id for v in await OwnershipService(self.s, get_crypto()).my_stores(user)]
        return ids if ref.profile.id in ids else [ref.profile.id, *ids]

    # ---------- J1 ----------

    async def inbox(
        self,
        user: User,
        *,
        filter_name: str = "all",
        cursor: str | None = None,
        limit: int | None = None,
    ) -> InboxPageOut:
        """Waiting threads first, then the newest activity first; `counts` ignore the filter."""
        owned = await self._owned(user)
        size = int(await get_setting(self.s, "store_inbox_page_size"))
        most = int(await get_setting(self.s, "store_inbox_page_max"))
        rows = listing.union(user, owned)
        lister = listing.InboxListing(self.s)
        page, next_cursor = await lister.page(
            rows, filter_name=filter_name, cursor=cursor, limit=max(1, min(limit or size, most))
        )
        return InboxPageOut(
            counts=await lister.counts(rows),
            items=await self.items.items(page),
            next_cursor=next_cursor,
        )

    # ---------- J2 ----------

    async def _load(self, user: User, key: str) -> Loaded:
        return await self.loader.load(user, await self._owned(user), key)

    async def thread(self, user: User, key: str) -> InboxThreadOut:
        return (await self._load(user, key)).thread

    # ---------- J3 ----------

    async def answer(self, user: User, key: str, text: str) -> InboxThreadOut:
        """Answers through the thread's own service (the caller commits), then returns the thread
        as it stands."""
        owned = await self._owned(user)
        row = await self.loader.row_of(user, owned, key)
        await Answerer(self.s, self.conversations, self.comments).answer(user, row, text)
        await self.s.flush()
        return (await self.loader.load(user, owned, key)).thread

    # ---------- J4 ----------

    async def draft(self, user: User, key: str) -> InboxDraftOut:
        loaded = await self._load(user, key)
        ref = await require_my_verified_store(self.s, user)
        return await DraftService(self.s, self.redis).draft(user, loaded, ref.profile.id)
