import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute
from fastapi.utils import generate_unique_id
from pydantic import BaseModel, ConfigDict, Field

from app.api import health
from app.api.v1 import (
    account,
    account_data,
    admin,
    admin_health,
    admin_lookups,
    admin_products,
    admin_staff,
    admin_staff_accounts,
    admin_tickets,
    ai,
    appeals,
    auth,
    auth_email,
    auth_staff,
    catalogue_reference,
    checks,
    claim_drafts,
    claims,
    client_errors,
    commerce,
    community,
    community_feed,
    community_moderation,
    community_posts,
    community_staff,
    conversations,
    dev,
    dispute_follows,
    evidence,
    home,
    images,
    impact,
    internal_identity,
    lookup,
    market,
    market_alerts,
    market_comments,
    market_moderation,
    market_orders,
    me,
    moderation_buyer_reports,
    moderation_claims,
    moderation_evidence,
    moderation_identity,
    moderation_scores,
    moderation_users,
    my_products,
    my_store,
    order_moves,
    outcomes,
    preferences,
    profiles,
    proofs,
    public,
    public_disputes,
    push_devices,
    reference,
    reviews,
    saved,
    saved_alerts,
    staff_access,
    store_analysis,
    store_board,
    store_details,
    store_faq,
    store_inbox,
    store_market,
    store_orders,
    store_page,
    store_settings,
    store_today,
    stores,
    tickets,
)
from app.core.config import Settings, get_settings
from app.core.errors import install_error_handlers
from app.core.observability import (
    REQUEST_ID_HEADER,
    RequestObservability,
    configure_request_log,
)
from app.core.response_cache import ResponseCache
from app.db import engine
from app.redis_client import create_redis
from app.storage import create_s3_client


class UnsafeProductionSettingsError(RuntimeError):
    pass


def refuse_unsafe_production(settings: Settings) -> None:
    problems = settings.production_problems()
    if problems:
        raise UnsafeProductionSettingsError("APP_ENV=prod refuses to start: " + "; ".join(problems))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    refuse_unsafe_production(get_settings())
    app.state.redis = create_redis()
    app.state.s3 = create_s3_client()
    app.state.s3_public = create_s3_client(public=True)
    yield
    await app.state.redis.aclose()
    await engine.dispose()


API_DESCRIPTION = """
Evidence-backed reporting for Tunisian online commerce. Buyers report sellers, sellers
report buyers; a claim is a controlled dispute thread with evidence, never an accusation.
Lookup only: no endpoint lists or browses reported people.

**Auth.** `POST /api/v1/auth/otp/request` then `/otp/verify` returns an access token:
send it as `Authorization: Bearer <token>`. Mobile keeps the refresh token from the
body; web clients send `X-Client-Type: web` and get it as an httpOnly cookie instead.
When the access token expires (401 `token_expired`), call `POST /api/v1/auth/refresh`.

**Errors.** Every error has the same body:
`{"error": {"code": "...", "message": "...", ...}}`. Apps translate the `code`; the
`message` is English help for developers. Codes shared by many routes:

- `422 invalid_input`: missing or invalid fields (`error.fields` lists `loc`, `msg`,
  `type`; the submitted values are never echoed back).
- `401 unauthorized` / `401 token_expired`: signed-in routes without a valid token.
- `403 account_inactive`: the account is suspended (only its profile, its claims, the
  right of reply and appeals stay open) or closed.
- `403 forbidden`: staff routes (moderator / admin) called by someone else.
- `404 not_found`: unknown id, or an object the caller may not see.
- `409 conflict`: a double submit raced another request; reload and retry.
- `429 rate_limited`: too many requests; `error.retry_after_seconds` and the `Retry-After`
  header say how long to wait (the end of the current window).
- `500 internal_error`: a bug, logged on the server.

Every response carries an `X-Request-ID` header and every error body its `request_id`: quote
it to trace one request in the server's log (one JSON line per request, no personal data).

Each route's description lists the other codes it can answer.

**Operation ids** are the endpoint's function name in camelCase (`fileClaim`,
`lookupStore`): they are the generated client's function names and stay stable.
"""

OPENAPI_TAGS = [
    {"name": "health", "description": "Readiness and liveness probes. No sign-in."},
    {
        "name": "auth",
        "description": "Phone OTP sign-in (the first verified sign-in creates the account), "
        "token refresh, sign-out.",
    },
    {"name": "me", "description": "The signed-in account: profile, language, menus to show."},
    {
        "name": "account",
        "description": "The account and its security (settings page): name, language, "
        "nickname (once every 30 days), e-mail and phone (changed only once the new one is "
        "proved), password, the devices signed in (list, sign one or all the others out) and "
        "the alert on a new sign-in. Private: her own full name, e-mail and phone appear here "
        "and nowhere else.",
    },
    {
        "name": "evidence",
        "description": "Evidence files: presigned upload (request, PUT the bytes, complete), "
        "short-lived view links.",
    },
    {
        "name": "claims",
        "description": "File a claim (title, text, evidence), read its thread, reply with "
        "evidence. Entries are immutable.",
    },
    {
        "name": "lookup",
        "description": "Check a store link, a phone number or a delivery company. Lookup "
        "only: you must know the link or number.",
    },
    {
        "name": "checks",
        "description": "Vérifier, the reader's side: my store checks (private, what changed "
        "since my last check) and the shared report of a store (a short code, the neutral "
        "public preview). Only stores: a phone number is never kept or shared.",
    },
    {
        "name": "outcomes",
        "description": "How a claim ended: settlements both parties accept, moderator "
        "outcomes with a written reason. Facts, never won/lost.",
    },
    {
        "name": "stores",
        "description": "Store owners verify they own a store page (code in the bio, "
        "automatic check or screenshot); staff review.",
    },
    {
        "name": "orders, ratings, trust cards",
        "description": "Store order book with WhatsApp confirmation, receipts, the buyer's "
        "orders, ratings with proof, shareable trust cards.",
    },
    {
        "name": "reviews",
        "description": "A review as drawn after a finished Marché order: stars, comme annoncé, a "
        "text of facts and photos (public once a moderator checked their masking); Utile votes "
        "that never touch a store's level, facts or ratings; the moderator's check of the photos.",
    },
    {
        "name": "public pages",
        "description": "Data for the public pages (/o/ order, /r/ receipt, /c/ trust card, "
        "a store's ratings). No sign-in unless stated.",
    },
    {
        "name": "public disputes",
        "description": "Disputes against stores and delivery companies as public, masked "
        "threads (feed, one thread, masked proofs, a store's or a company's disputes; the "
        "buyer is the anonymous Acheteur), and the author's preview of the public text. No "
        "sign-in unless stated. People, numbers and buyers are never here.",
    },
    {
        "name": "home",
        "description": "The home page's Litiges side: what the reader has to do (À vous) and "
        "what is due, the week on the platform (public counts), what changed at the stores "
        "they follow, the scan box's one-line answer for a store link. Codes and facts: the "
        "app writes the words. Only stores and companies are ever named.",
    },
    {
        "name": "store page",
        "description": "The public store page, by the store's short name, readable without an "
        "account: who it is and how it was verified (Vérifiée / Vérifiée sur TrustLinkTN), the "
        "facts record kept by TrustLinkTN (never editable by the store, never the trust "
        "score), the Vitrine, its products with search inside the store, reviews of verified "
        "purchases, its public disputes (masked). The owner pins products, orders the blocks and "
        "picks the look. A reader's own orders and disputes with the store are private.",
    },
    {
        "name": "images",
        "description": "Original photo registry (verified stores), notifications, image "
        "matching tools for moderators.",
    },
    {
        "name": "notification settings",
        "description": "What the account is told and where (the bell, WhatsApp, e-mail, the "
        "phone app's push), by group of events, and its quiet hours. A dispute is always shown "
        "in the app. The phones of the app register their Expo push token here.",
    },
    {
        "name": "proofs",
        "description": "The proof locker 'Mes preuves': the proofs of a purchase kept before any "
        "problem (order confirmation, payment receipt, store link and day, an unboxing video "
        "filmed in the app with the server's time and SHA-256), per purchase (a Marché order, an "
        "order-book order or a purchase outside), and a store's packing video kept with its "
        "order. Private to the account; attached to a claim in one tap; a video is never public.",
    },
    {
        "name": "saved",
        "description": "The saved page 'Enregistrés': everything a member kept (products, posts, "
        "public disputes, followed stores, searches) in one list with what changed since "
        "('Depuis votre dernière visite'), lists and private notes. Private to the member: "
        "nobody sees another's saves. Never a person; facts only.",
    },
    {
        "name": "saved alerts",
        "description": "The saved page's alerts and the store's extras: saved Marché searches "
        "(the words and filters, how many results now and how many are new, told once a day at "
        "most), 'Prix à suivre' (the products of other stores a verified store saved, with their "
        "price history and its own nearest product) and 'Chez vous' (how many times a store's "
        "own products were saved this week: a count, never who). Private to the member.",
    },
    {
        "name": "saved addresses",
        "description": "Up to five delivery addresses (encrypted, read in clear only by their "
        "owner), one default, a second number and a word for the delivery person.",
    },
    {"name": "appeals", "description": "Contest a moderator decision; another moderator decides."},
    {
        "name": "reference",
        "description": "Everything a form needs (claim types, evidence kinds, platforms, "
        "carriers, outcomes, payment methods, limits). Public.",
    },
    {
        "name": "conversations",
        "description": "Messages between a buyer and a store, only around a product (a question "
        "before ordering) or an order: my list with tabs and counts, one conversation with the "
        "order's own steps merged in, writing (label words refused, numbers masked, a store's "
        "'pay first' flagged, one photo), reading marks, a store's ready replies. Nobody else "
        "reads a conversation; a question is anonymous for the store.",
    },
    {
        "name": "profiles",
        "description": "The buyer profile: public by nickname (a line, a colour, confirmed facts, "
        "posts, reviews, communities; never orders, parcels or disputes; a store's nickname "
        "answers with its page), my profile and its two switches, my record (facts over my "
        "orders, private: a store reads it only inside an order confirmed with me, "
        "watermarked and logged) and who looked at it. People are never listed, searched or "
        "suggested.",
    },
    {
        "name": "tickets",
        "description": "Tickets to the moderators (for the platform and the communities; an "
        "order problem is a dispute): the lists the window is built from, 'which one' "
        "suggestions, sending a ticket with proof, my tickets and their thread. The reported "
        "side never learns who wrote a ticket; nothing lists the tickets about someone.",
    },
    {
        "name": "moderation: tickets",
        "description": "Staff: the tickets queue, one ticket in full, answers, status, "
        "assignment, and removing a message of an order conversation (only through a ticket "
        "about it).",
    },
    {"name": "moderation: claims", "description": "Staff: the claim review queue and case view."},
    {
        "name": "moderation: evidence",
        "description": "Staff: review evidence, blur boxes, publish the redacted copy.",
    },
    {
        "name": "moderation: users",
        "description": "Staff: a user's profile as reporter / reported party, sanctions.",
    },
    {
        "name": "moderation: identity",
        "description": "Staff: linked identities. Find a group of identifiers, read it (numbers "
        "in full, links live and removed, history), decide suggested links (shared photos, "
        "numbers and store links read in evidence), link or unlink, each with a written reason.",
    },
    {
        "name": "moderation: buyer reports",
        "description": "Staff: leaked buyer reports. Trace a report's watermark code, revoke "
        "or give back a store's buyer reports, the accounts whose checks far exceed their orders.",
    },
    {
        "name": "moderation: trust score",
        "description": "Staff: internal score breakdown and top-tier confirmation. The "
        "score itself is never returned by any public route.",
    },
    {
        "name": "admin",
        "description": "Admin only: dashboard, users and roles, settings, lookup tables, "
        "audit log, jobs, delivery companies. Every change is audited.",
    },
    {
        "name": "community",
        "description": "Communities (public talk, readable signed out): posts, comments "
        "and replies, reactions, photos, the feed (for you, hot, latest, top, most "
        "discussed, unanswered, following), suggestions, the opt-in directory of verified "
        "stores, store pages and follows, search.",
    },
    {
        "name": "community moderation",
        "description": "Content reports, live text checks (no phone numbers, facts not "
        "labels), posting limits, and the staff content queue and decisions.",
    },
    {
        "name": "ai",
        "description": "AI helpers (they suggest and explain, never decide): assistant, "
        "claim helper, translation, reply and caption drafts, claim briefs for staff, "
        "and the staff AI dashboard (internal models, predictions, glossary, watcher). "
        "External providers are optional (keys in .env); internal models and rules "
        "answer without them.",
    },
    {
        "name": "internal: identity",
        "description": "Internal/dev identity graph tools. Need the `X-Internal-Key` header; "
        "404 when INTERNAL_API_KEY is empty.",
    },
    {
        "name": "health panel",
        "description": "Staff: the live Santé panel (requests per minute, 5xx, p50 / p95 per "
        "route template, the worker's heartbeat, the outbox depth, the AI engine, client errors). "
        "Counts and timings only.",
    },
    {
        "name": "client errors",
        "description": "The website and the phone app report the errors they catch. No sign-in, "
        "rate-limited per IP, scrubbed of numbers, e-mails and query strings.",
    },
    {
        "name": "dev (demo tools)",
        "description": "Live demo helpers. Only with APP_ENV=dev and DEMO_TOOLS on "
        "(otherwise 404 and hidden from this document).",
    },
]

_operation_ids: dict[str, str] = {}


def _camel(text: str) -> str:
    words = [w for w in re.split(r"[^0-9a-zA-Z]+", text) if w]
    return words[0].lower() + "".join(w[:1].upper() + w[1:] for w in words[1:])


def operation_id(route: APIRoute) -> str:
    key = f"{','.join(sorted(route.methods))} {route.path_format}"
    candidates = [_camel(route.name)]
    if route.tags:
        candidates.append(_camel(f"{route.tags[0]} {route.name}"))
    for op in candidates:
        if _operation_ids.setdefault(op, key) == key:
            return op
    return generate_unique_id(route)


class ErrorField(BaseModel):
    loc: list[str] = Field(examples=[["body", "phone"]])
    msg: str
    type: str | None


class ErrorBody(BaseModel):
    model_config = ConfigDict(extra="allow")

    code: str = Field(description="stable, machine-readable", examples=["not_found"])
    message: str = Field(description="English help for developers, not for display")
    fields: list[ErrorField] | None = Field(default=None, description="422 invalid_input only")


class ErrorOut(BaseModel):
    error: ErrorBody


ERROR_RESPONSES: dict[int | str, dict] = {
    "4XX": {"model": ErrorOut, "description": "Error: see `error.code`"},
    "5XX": {"model": ErrorOut, "description": "internal_error"},
}

app = FastAPI(
    title="TrustLinkTN API",
    version="0.1.0",
    description=API_DESCRIPTION,
    openapi_tags=OPENAPI_TAGS,
    generate_unique_id_function=operation_id,
    responses=ERROR_RESPONSES,
    lifespan=lifespan,
)
install_error_handlers(app)
configure_request_log()
app.add_middleware(ResponseCache, seconds=get_settings().response_cache_seconds)
app.add_middleware(RequestObservability, log=get_settings().request_log)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[REQUEST_ID_HEADER],
)
app.include_router(health.router)
app.include_router(client_errors.router)
app.include_router(admin_health.router)
app.include_router(auth.router)
app.include_router(auth_email.router)
app.include_router(auth_staff.router)
app.include_router(me.router)
app.include_router(account.router)
app.include_router(account_data.router)
app.include_router(evidence.router)
app.include_router(claims.router)
app.include_router(claim_drafts.router)
app.include_router(lookup.router)
app.include_router(checks.router)
app.include_router(outcomes.router)
app.include_router(moderation_evidence.router)
app.include_router(stores.router)
app.include_router(my_store.router)
app.include_router(store_details.router)
app.include_router(my_products.router)
app.include_router(store_orders.router)
app.include_router(order_moves.router)
app.include_router(store_faq.router)
app.include_router(conversations.router)
app.include_router(catalogue_reference.router)
app.include_router(admin_products.router)
app.include_router(tickets.router)
app.include_router(admin_tickets.router)
app.include_router(admin_staff.router)
app.include_router(admin_staff_accounts.router)
app.include_router(staff_access.router)
app.include_router(market.router)
app.include_router(market_alerts.router)
app.include_router(market_comments.router)
app.include_router(market_moderation.router)
app.include_router(market_orders.router)
app.include_router(moderation_users.router)
app.include_router(moderation_identity.router)
app.include_router(moderation_buyer_reports.router)
app.include_router(moderation_claims.router)
app.include_router(admin.router)
app.include_router(admin_lookups.router)
app.include_router(appeals.router)
app.include_router(moderation_scores.router)
app.include_router(images.router)
app.include_router(commerce.router)
app.include_router(preferences.router)
app.include_router(push_devices.router)
app.include_router(profiles.router)
app.include_router(public.router)
app.include_router(impact.router)
app.include_router(store_page.router)
app.include_router(store_settings.router)
app.include_router(store_today.router)
app.include_router(store_board.router)
app.include_router(store_analysis.router)
app.include_router(store_market.router)
app.include_router(store_inbox.router)
app.include_router(public_disputes.router)
app.include_router(dispute_follows.router)
app.include_router(proofs.router)
app.include_router(saved.router)
app.include_router(saved_alerts.router)
app.include_router(home.router)
app.include_router(internal_identity.router)
app.include_router(reference.router)
app.include_router(reviews.router)
if get_settings().community_enabled:
    app.include_router(community.router)
    app.include_router(community_posts.router)
    app.include_router(community_staff.router)
    app.include_router(community_feed.router)
    app.include_router(community_moderation.router)
if get_settings().ai_enabled:
    app.include_router(ai.router)
app.include_router(dev.router, include_in_schema=get_settings().demo_tools_enabled)
