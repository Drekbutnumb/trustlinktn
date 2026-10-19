import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class NamesOut(BaseModel):
    """A lookup row's name in the three languages."""

    fr: str
    ar: str
    en: str


class TicketReasonRef(BaseModel):
    code: str
    name: NamesOut


class TicketSubjectRef(BaseModel):
    code: str
    name: NamesOut
    target_type: str | None
    proof_required: bool
    reasons: list[TicketReasonRef]


class TicketStatusRef(BaseModel):
    code: str
    name: NamesOut
    open: bool


class TicketReferenceOut(BaseModel):
    subjects: list[TicketSubjectRef]
    statuses: list[TicketStatusRef]


class TicketTargetOut(BaseModel):
    """Something the account met recently, offered as the thing a ticket is about."""

    type: Literal[
        "product",
        "store",
        "user",
        "post",
        "comment",
        "rating",
        "message",
        "delivery_company",
        "dispute",
    ]
    id: uuid.UUID
    name: str
    sub: str | None
    at: datetime
    via: str


class TicketTargetsOut(BaseModel):
    items: list[TicketTargetOut]


class TicketIn(BaseModel):
    subject: str = Field(max_length=32, description="a code of GET /reference/tickets (subjects)")
    reason: str = Field(max_length=32, description="a reason of that subject")
    target_type: str | None = Field(
        default=None,
        max_length=24,
        description="which kind of thing, when the subject can point at several (a post, a "
        "comment, a product's comment); the subject's own kind otherwise",
        examples=["comment"],
    )
    target_id: uuid.UUID | None = Field(default=None, description="one of GET .../targets")
    target_url: str | None = Field(
        default=None,
        max_length=1000,
        description="a pasted link, instead of `target_id`; a public dispute's page "
        "(`.../disputes/TL-2026-0143`) names that dispute",
    )
    body: str = Field(max_length=10_000, description="at least `ticket_body_min_chars` characters")
    evidence_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=50,
        description="proof files uploaded with POST /evidence/uploads (yours, attached nowhere)",
    )


class TicketCreatedOut(BaseModel):
    id: uuid.UUID
    number: str
    subject: str
    reason: str
    status: str
    target_label: str | None
    created_at: datetime


class TicketRowOut(BaseModel):
    id: uuid.UUID
    number: str
    subject: str
    reason: str
    subject_name: NamesOut
    reason_name: NamesOut
    status: str
    status_name: NamesOut
    target_label: str | None
    created_at: datetime
    last_answer_at: datetime | None
    unread_answer: bool


class TicketPage(BaseModel):
    items: list[TicketRowOut]
    next_cursor: str | None


class TicketProofOut(BaseModel):
    """A proof file, by name only (the file stays private to its author and staff)."""

    id: uuid.UUID
    kind: str
    name: str


class TicketMessageOut(BaseModel):
    id: uuid.UUID
    from_staff: bool
    body: str
    at: datetime


class TicketHistoryOut(BaseModel):
    status: str
    at: datetime


class TicketOut(TicketRowOut):
    body: str
    target_url: str | None
    can_write: bool
    proofs: list[TicketProofOut]
    messages: list[TicketMessageOut]
    history: list[TicketHistoryOut]


class TicketReplyIn(BaseModel):
    body: str = Field(max_length=10_000)


class StaffPersonOut(BaseModel):
    """An account as staff see it: nickname only, never a phone number."""

    user_id: uuid.UUID
    nickname: str
    status: str | None = None
    joined_at: datetime | None = None


class StaffTicketRowOut(BaseModel):
    id: uuid.UUID
    number: str
    subject: str
    subject_name: NamesOut
    reason: str
    reason_name: NamesOut
    status: str
    status_name: NamesOut
    target_label: str | None
    author: StaffPersonOut
    assigned_to: StaffPersonOut | None
    created_at: datetime
    due_at: datetime
    overdue: bool
    first_answer_at: datetime | None
    last_message_at: datetime | None
    messages_count: int
    proofs_count: int


class StaffTicketCounts(BaseModel):
    open: int
    received: int
    in_progress: int
    handled: int
    overdue: int


class StaffTicketPage(BaseModel):
    items: list[StaffTicketRowOut]
    next_cursor: str | None
    counts: StaffTicketCounts


class StaffTargetOut(BaseModel):
    type: str | None
    id: uuid.UUID | None
    label: str | None
    link: str | None
    exists: bool


class StaffProofOut(BaseModel):
    id: uuid.UUID
    kind: str
    name: str
    mime: str
    url: str | None
    expires_in: int


class StaffReportOut(BaseModel):
    """The community report filed with a ticket about a post or a comment."""

    id: uuid.UUID
    status: str
    reason_code: str
    target_type: str
    target_id: uuid.UUID


class StaffHistoryOut(BaseModel):
    status: str
    at: datetime
    by: StaffPersonOut | None = None
    note: str | None = Field(
        default=None,
        description="the moderator's internal note as written; for a note the platform wrote "
        "itself (`code` set), its English default",
    )
    code: str | None = Field(
        default=None,
        description="a note the platform wrote itself, to word on screen (first_answer: the "
        "first answer moved the ticket on); null for a moderator's own note",
    )
    params: dict[str, str] = Field(
        default_factory=dict, description="values the worded `code` uses (none yet)"
    )


class StaffPhotoOut(BaseModel):
    url: str | None
    thumb_url: str | None


class StaffConversationMessageOut(BaseModel):
    id: uuid.UUID
    side: Literal["buyer", "store"]
    body: str | None
    at: datetime
    masked: bool
    pay_first: bool
    removed: bool
    photo: StaffPhotoOut | None
    flagged: bool


class StaffConversationOut(BaseModel):
    """The conversation a message ticket is about: the only way staff reads one."""

    id: uuid.UUID
    kind: str
    order_reference: str | None
    product_name: str | None
    store_name: str
    buyer: StaffPersonOut
    flagged_message_id: uuid.UUID
    messages: list[StaffConversationMessageOut]


class StaffTicketOut(StaffTicketRowOut):
    body: str
    target_type: str | None
    target_url: str | None
    target: StaffTargetOut | None
    proofs: list[StaffProofOut]
    content_report: StaffReportOut | None
    conversation: StaffConversationOut | None
    messages: list[TicketMessageOut]
    history: list[StaffHistoryOut]
    handled_at: datetime | None


class StaffAnswerIn(BaseModel):
    body: str = Field(max_length=10_000)


class StaffStatusIn(BaseModel):
    status: str = Field(max_length=32, description="a code of GET /reference/tickets (statuses)")
    note: str | None = Field(
        default=None,
        max_length=2000,
        description="kept in the history staff see (the author reads only the messages)",
    )


class StaffStatusOut(BaseModel):
    id: uuid.UUID
    status: str
    status_name: NamesOut
    handled_at: datetime | None
    changed: bool


class StaffAssignIn(BaseModel):
    assignee_id: uuid.UUID | None = Field(
        default=None, description="a moderator or admin; omitted: you take the ticket"
    )
    release: bool = Field(default=False, description="true: nobody has the ticket any more")


class StaffAssignOut(BaseModel):
    id: uuid.UUID
    assigned_to: StaffPersonOut | None


class MessageRemoveIn(BaseModel):
    reason: str = Field(max_length=2000, description="a written reason (at least 3 characters)")


class MessageRemoveOut(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    removed_at: datetime
