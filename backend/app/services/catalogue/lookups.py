from typing import Any

from sqlalchemy import TextClause, event, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models.catalogue import PreparationDelay, ProductOptionAxis, ProductOptionValue

KEPT: tuple[type, ...] = (ProductOptionAxis, ProductOptionValue, PreparationDelay)
_KEY = "catalogue_lookup_rows"


def _sync(session: AsyncSession | Session) -> Session:
    return session.sync_session if isinstance(session, AsyncSession) else session


def drop_lookup_cache(session: AsyncSession | Session) -> None:
    _sync(session).info.pop(_KEY, None)


def _kept_pending(session: Session) -> bool:
    return any(
        isinstance(obj, KEPT)
        for pending in (session.new, session.dirty, session.deleted)
        for obj in pending
    )


def _plain_read(state) -> bool:
    if state.is_select:
        return True
    statement = state.statement
    return isinstance(statement, TextClause) and statement.text.lstrip()[:6].lower() == "select"


@event.listens_for(Session, "after_flush")
def _flushed(session: Session, flush_context) -> None:
    if _kept_pending(session):
        drop_lookup_cache(session)


@event.listens_for(Session, "after_transaction_end")
def _ended(session: Session, transaction) -> None:
    drop_lookup_cache(session)


@event.listens_for(Session, "do_orm_execute")
def _statement(state) -> None:
    if not _plain_read(state):
        drop_lookup_cache(state.session)


def _columns(model: Any) -> list[Any]:
    return [getattr(model, c.key) for c in model.__mapper__.column_attrs]


async def lookup_rows(session: AsyncSession, model: Any) -> tuple[Any, ...]:
    if model not in KEPT:
        raise ValueError(f"{model.__name__} is not a kept lookup table")
    sync = _sync(session)
    if _kept_pending(sync):
        return tuple((await session.execute(select(*_columns(model)))).all())
    held = sync.info.get(_KEY)
    if held is None or held[0] is not sync.identity_map:
        held = sync.info[_KEY] = (sync.identity_map, {})
    rows = held[1].get(model)
    if rows is None:
        rows = tuple((await session.execute(select(*_columns(model)))).all())
        if sync.info.get(_KEY) is held:
            held[1][model] = rows
    return rows
