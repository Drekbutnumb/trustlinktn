import logging
import uuid
from datetime import UTC, datetime, timedelta

from redis.asyncio import Redis
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.core.rate_limit import hit
from app.models.catalogue import ProductAlert, ProductComment
from app.models.claims import ClaimDraft, DisputeFollow
from app.models.commerce import BasketLine, Order, OrderStatus
from app.models.community import (
    Comment,
    Community,
    CommunityAnimateur,
    CommunityFollow,
    Post,
    PostFollow,
    Reaction,
    StoreFollow,
)
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.proofs import ProofPurchase
from app.models.saved import SavedDetail, SavedList, SavedSearch
from app.models.stores import StoreDetails
from app.models.users import Device, PushDevice, Session, User, UserAddress, UserHide
from app.services.account.password import WrongPasswordError
from app.services.account.sessions import SessionService
from app.services.account_data.export import ExportService
from app.services.account_data.hidden_accounts import clean_nickname
from app.services.audit import audit
from app.services.catalogue.comments import set_comment_status
from app.services.claims import ConflictError
from app.services.community.comments import apply_comment_status
from app.services.community.posts import apply_post_status
from app.services.community.ranking import load_weights
from app.services.community.reactions import recount
from app.services.email import EmailSender, decrypt_email
from app.services.passwords import verify_password_async
from app.services.push.devices import revoke_push_devices
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

REVOKED_BY_DELETION = "account_deletion"
REMOVED_REASON = "account_deleted"

NOTICE: dict[str, tuple[str, str]] = {
    "fr": (
        "TrustLinkTN : suppression de votre compte demandée",
        "Vous avez demandé la suppression de votre compte TrustLinkTN. Il sera supprimé le "
        "{date}. Si vous changez d'avis, il suffit de vous reconnecter avant cette date : la "
        "suppression sera annulée.\n\nSi ce n'est pas vous, reconnectez-vous maintenant pour "
        "l'annuler, puis changez votre mot de passe.",
    ),
    "en": (
        "TrustLinkTN: your account deletion was requested",
        "You asked to delete your TrustLinkTN account. It will be deleted on {date}. If you "
        "change your mind, sign in again before that date: the deletion is cancelled.\n\nIf it "
        "was not you, sign in now to cancel it, then change your password.",
    ),
    "ar": (
        "TrustLinkTN: تم طلب حذف حسابك",
        "لقد طلبت حذف حسابك في TrustLinkTN. سيُحذف في {date}. إن غيّرت رأيك فسجّل الدخول من "
        "جديد قبل هذا التاريخ: يُلغى الحذف.\n\nإن لم تكن أنت، سجّل الدخول الآن لإلغائه ثم غيّر "
        "كلمة المرور.",
    ),
}


class NicknameMismatchError(ValidationFailedError):
    code = "nickname_mismatch"


class StoreMustCloseFirstError(ConflictError):
    code = "store_must_close_first"


class OrdersInProgressError(ConflictError):
    code = "orders_in_progress"


class DeletionService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis | None,
        crypto: IdentifierCrypto,
        settings: Settings,
    ):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.settings = settings

    async def request(
        self,
        user: User,
        nickname: str,
        password: str | None,
        sender: EmailSender | None = None,
    ) -> datetime:
        if self.redis is not None:
            tries = int(await get_setting(self.s, "password_change_tries_per_hour"))
            await hit(self.redis, f"account_deletion:user:{user.id}", tries, 3600)
        if not user.nickname or clean_nickname(nickname) != user.nickname:
            raise NicknameMismatchError("type your own nickname to confirm")
        if user.password_hash is not None and not (
            password and await verify_password_async(user.password_hash, password)
        ):
            raise WrongPasswordError("the password is not right")
        if await self.open_stores(user):
            raise StoreMustCloseFirstError("close your store first: it keeps its record")
        if await self.orders_in_progress(user):
            raise OrdersInProgressError("an order of yours is still on its way")

        now = datetime.now(UTC)
        days = int(await get_setting(self.s, "account_deletion_days"))
        user.deletion_requested_at = now
        user.deletion_due_at = now + timedelta(days=days)
        audit(
            self.s,
            user.id,
            "account.deletion_requested",
            "user",
            user.id,
            {"due_at": user.deletion_due_at.isoformat()},
        )
        if self.redis is not None:
            await SessionService(self.s, self.redis, self.settings).revoke_all(
                user, REVOKED_BY_DELETION
            )
        await revoke_push_devices(self.s, user.id, REVOKED_BY_DELETION)
        await self.s.flush()
        if sender is not None:
            await self._notice(user, sender)
        return user.deletion_due_at

    async def open_stores(self, user: User) -> list[uuid.UUID]:
        live = set(
            await self.s.scalars(
                select(OwnershipPeriod.profile_id).where(
                    OwnershipPeriod.user_id == user.id,
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > func.now(),
                )
            )
        )
        if not live:
            return []
        closed = set(
            await self.s.scalars(
                select(StoreDetails.profile_id).where(
                    StoreDetails.profile_id.in_(live), StoreDetails.status == "closed"
                )
            )
        )
        return sorted(live - closed, key=str)

    async def orders_in_progress(self, user: User) -> int:
        open_codes = list(
            await self.s.scalars(select(OrderStatus.code).where(OrderStatus.open.is_(True)))
        )
        count = await self.s.scalar(
            select(func.count())
            .select_from(Order)
            .where(
                or_(
                    Order.buyer_user_id == user.id,
                    Order.buyer_identifier_id == user.phone_identifier_id,
                ),
                Order.source == "market",
                Order.status.in_(open_codes),
                Order.buyer_received_at.is_(None),
                Order.buyer_not_received_at.is_(None),
            )
        )
        return count or 0

    async def _notice(self, user: User, sender: EmailSender) -> None:
        if user.email_encrypted is None or user.email_verified_at is None:
            return
        subject, body = NOTICE.get(user.language, NOTICE["fr"])
        assert user.deletion_due_at is not None
        when = user.deletion_due_at.strftime("%d/%m/%Y")
        try:
            await sender.send(
                decrypt_email(self.crypto, user.email_encrypted), subject, body.format(date=when)
            )
        except Exception:
            logger.exception("deletion notice not sent to account %s", user.id)

    async def finish_due(self, s3, bucket: str, now: datetime | None = None) -> int:
        now = now or datetime.now(UTC)
        due = list(
            await self.s.scalars(
                select(User)
                .where(
                    User.deletion_due_at <= now,
                    User.deleted_at.is_(None),
                    User.status != "deleted",
                )
                .order_by(User.deletion_due_at)
                .with_for_update(skip_locked=True)
            )
        )
        for user in due:
            await self.finish(user, s3, bucket, now)
        return len(due)

    async def finish(self, user: User, s3, bucket: str, now: datetime | None = None) -> None:
        now = now or datetime.now(UTC)
        uid = user.id
        await self._remove_words(user, now)
        await self._remove_saved(uid, now)
        await self._remove_sign_ins(uid)
        await self.s.execute(
            update(Order)
            .where(Order.buyer_user_id == uid)
            .values(delivery_encrypted=None, delivery_note=None)
        )
        await ExportService(self.s, self.crypto).drop_files_of(uid, s3, bucket)
        user.status = "deleted"
        user.deleted_at = now
        user.full_name_encrypted = None
        user.email_hmac = user.email_encrypted = user.email_verified_at = None
        user.nickname = user.display_name = None
        user.bio = user.profile_tint_code = None
        user.password_hash = user.password_changed_at = None
        user.preferences = {}
        audit(
            self.s,
            None,
            "account.deleted",
            "user",
            uid,
            {
                "asked_at": user.deletion_requested_at.isoformat()
                if user.deletion_requested_at
                else None
            },
        )
        await self.s.flush()

    async def _remove_words(self, user: User, now: datetime) -> None:
        uid = user.id
        weights = await load_weights(self.s)
        for post in list(
            await self.s.scalars(
                select(Post).where(Post.author_user_id == uid, Post.status != "removed")
            )
        ):
            await apply_post_status(self.s, post, "removed", actor_id=uid, reason=REMOVED_REASON)
        for comment in list(
            await self.s.scalars(
                select(Comment)
                .where(Comment.author_user_id == uid, Comment.status != "removed")
                .order_by(Comment.depth.desc())
            )
        ):
            await apply_comment_status(
                self.s, comment, "removed", actor_id=uid, reason=REMOVED_REASON, weights=weights
            )
        for pcomment in list(
            await self.s.scalars(
                select(ProductComment).where(
                    ProductComment.author_user_id == uid, ProductComment.status != "removed"
                )
            )
        ):
            await set_comment_status(self.s, pcomment, "removed", by="author")

    async def _remove_saved(self, uid: uuid.UUID, now: datetime) -> None:
        s = self.s
        await s.execute(delete(UserAddress).where(UserAddress.user_id == uid))
        saves = (
            await s.execute(
                delete(Reaction)
                .where(Reaction.user_id == uid, Reaction.kind == "save")
                .returning(Reaction.target_type, Reaction.target_id)
            )
        ).all()
        for target_type in ("post", "comment"):
            ids = [tid for kind, tid in saves if kind == target_type]
            if ids:
                await recount(s, target_type, ids)  # type: ignore[arg-type]
        await s.execute(delete(SavedDetail).where(SavedDetail.user_id == uid))
        await s.execute(delete(SavedSearch).where(SavedSearch.user_id == uid))
        await s.execute(delete(SavedList).where(SavedList.user_id == uid))
        await s.execute(
            update(Community)
            .where(
                Community.id.in_(
                    select(CommunityFollow.community_id).where(CommunityFollow.user_id == uid)
                )
            )
            .values(member_count=func.greatest(Community.member_count - 1, 0))
            .execution_options(synchronize_session=False)
        )
        await s.execute(delete(CommunityFollow).where(CommunityFollow.user_id == uid))
        await s.execute(delete(StoreFollow).where(StoreFollow.user_id == uid))
        for model in (PostFollow, DisputeFollow, ProductAlert, BasketLine, ClaimDraft):
            await s.execute(
                update(model)
                .where(model.user_id == uid, model.removed_at.is_(None))
                .values(removed_at=now)
            )
        await s.execute(
            update(CommunityAnimateur)
            .where(CommunityAnimateur.user_id == uid, CommunityAnimateur.removed_at.is_(None))
            .values(removed_at=now)
        )
        await s.execute(
            update(ProofPurchase)
            .where(ProofPurchase.user_id == uid, ProofPurchase.removed_at.is_(None))
            .values(removed_at=now, label=None, note=None)
        )
        await s.execute(delete(Notification).where(Notification.user_id == uid))
        await s.execute(
            update(UserHide)
            .where(
                or_(UserHide.user_id == uid, UserHide.hidden_user_id == uid),
                UserHide.removed_at.is_(None),
            )
            .values(removed_at=now)
        )

    async def _remove_sign_ins(self, uid: uuid.UUID) -> None:
        await self.s.execute(delete(PushDevice).where(PushDevice.user_id == uid))
        await self.s.execute(delete(Session).where(Session.user_id == uid))
        await self.s.execute(delete(Device).where(Device.user_id == uid))
