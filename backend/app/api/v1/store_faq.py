"""FAQ proposals (section 9c, D7): the questions buyers keep asking about a store's products,
offered to the store as lines for its FAQ. Logic: `app/services/faq_proposals.py`; the FAQ itself is
edited with `PATCH /me/store/details` (`faq`), accepting a proposal is the same write.

Errors every route can answer: `401`, `404 no_store`, `403 store_not_verified`.
"""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession
from app.api.v1.community_schemas import get_presenter
from app.api.v1.my_store_schemas import FaqItem
from app.services.community.present import Presenter
from app.services.faq_proposals import FaqProposals, Proposal
from app.services.store_details import StoreDetailsService

router = APIRouter(prefix="/api/v1/me/store/faq-proposals", tags=["my store"])

Pres = Annotated[Presenter, Depends(get_presenter)]
KEY = Path(min_length=4, max_length=64, description="a `key` of the proposals list")


class FaqProposalProductOut(BaseModel):
    id: uuid.UUID
    name: str


class FaqProposalOut(BaseModel):
    key: str = Field(description="names the proposal in accept / dismiss")
    question: str = Field(
        description="the most common wording of the question, masked (numbers, e-mails and "
        "addresses hidden)"
    )
    asks: int = Field(description="how many different people asked it (no one is named)")
    product: FaqProposalProductOut | None = Field(
        description="the product they asked about, when every ask is about the same one"
    )

    @classmethod
    def of(cls, p: Proposal) -> "FaqProposalOut":
        return cls(
            key=p.key,
            question=p.question,
            asks=p.asks,
            product=(
                FaqProposalProductOut(id=p.product_id, name=p.product_name or "")
                if p.product_id
                else None
            ),
        )


class FaqProposalAcceptIn(BaseModel):
    answer: str = Field(min_length=3, max_length=600, description="the store's answer")


class FaqProposalAcceptedOut(BaseModel):
    faq: list[FaqItem] = Field(description="the store's FAQ now, with the new line last")


class FaqProposalDismissedOut(BaseModel):
    key: str
    hidden_until: datetime = Field(description="the day the proposal may show again")


@router.get("", response_model=list[FaqProposalOut], summary="FAQ proposals")
async def list_faq_proposals(user: CurrentUser, session: DbSession) -> list[FaqProposalOut]:
    """The store's verified owner. Questions asked about the store's products by at least
    `faq_proposal_min_asks` different people in `faq_proposal_days` days (similar words count as
    the same question: the Marché search's normalizer), most asked first, as lines it may add to
    its FAQ. A question the FAQ already has, or the store dismissed lately, is not listed. Facts
    about questions only: no asker is named."""
    return [FaqProposalOut.of(p) for p in await FaqProposals(session).proposals(user)]


@router.post(
    "/{key}/accept",
    response_model=FaqProposalAcceptedOut,
    summary="Add a proposal to my FAQ",
)
async def accept_faq_proposal(
    body: FaqProposalAcceptIn,
    user: CurrentUser,
    session: DbSession,
    presenter: Pres,
    key: str = KEY,
) -> FaqProposalAcceptedOut:
    """The store's verified owner. Adds the question (as proposed) with the answer written here
    to the store's FAQ: the same write, checks and change log as `PATCH /me/store/details`.

    Errors: `404 proposal_not_found` (unknown, or the FAQ already has it), `422 too_many_faq`
    (the FAQ is full), `422 phone_number_not_allowed`, `422 accusation_not_allowed` (with
    `field` `faq` and the `index` of the line)."""
    faq = await FaqProposals(session).accept(
        user, key, body.answer, StoreDetailsService(session, presenter)
    )
    await session.commit()
    return FaqProposalAcceptedOut(faq=faq)


@router.post(
    "/{key}/dismiss",
    response_model=FaqProposalDismissedOut,
    summary="Hide a FAQ proposal",
)
async def dismiss_faq_proposal(
    user: CurrentUser, session: DbSession, key: str = KEY
) -> FaqProposalDismissedOut:
    """The store's verified owner. Hides the proposal for `faq_proposal_dismiss_days` days (a like
    question stays hidden too). Saying it twice changes nothing.

    Errors: `404 proposal_not_found`."""
    until = await FaqProposals(session).dismiss(user, key)
    await session.commit()
    return FaqProposalDismissedOut(key=key, hidden_until=until)
