# Demo script (jury)

## Before the demo (5 min)
```bash
cd backend
uv run python -m app.demo.seed --yes-wipe --admin-phone "YOUR NUMBER"
uv run fastapi dev app/main.py        # terminal 1 (services start by themselves)
uv run arq app.workers.main.WorkerSettings   # terminal 2 (background jobs)
```
- Sign in as any account below: `POST /api/v1/auth/otp/request`, then the code shows in terminal 1 (`[DEV SMS]`).
- WhatsApp live (optional): put `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` in `.env` (regenerate the token that morning), register your phone as a test recipient.
- For the live WhatsApp moment, file a claim against **your own number** from a buyer account (step 5).

## Accounts (all demo numbers)
| Account | Number | Role |
|---|---|---|
| moderator / moderator2 | 20 400 100 / 20 400 200 | moderators |
| chic_owner | 98 100 200 | honest store `@chic.store.demo` (Instagram) |
| mode_owner | 97 300 400 | store `@mode.sfax.demo` (Facebook) |
| newshop_owner | 95 222 333 | store waiting for verification |
| buyer_amira … buyer_mehdi | 22/23/24/25/26/27 510 10x | buyers |
| buyer_problem | 29 510 107 | buyer who refused 2 parcels |

## Scenarios (each ~1-2 min)

1. **"Is this store safe to buy from?"** (no sign-in) → `POST /lookup/store` with `tiktok.com/@bestdeals.tn.demo`
   - tier **corroborated** (3 independent buyers, not answered), **4/4 photos also on other stores**.
   - Same result with the old handle `@bestdeals.demo`: renaming doesn't erase history.
   - Compare `instagram.com/chic.store.demo`: tier **resolved** (refunded), 6 originals registered, 4 confirmed orders, ratings.
2. **Identity graph**: signed in as a buyer, `POST /lookup/phone` with `52 610 202` (the number on the parcel label) → same corroborated history: the chat number, the parcel number and the TikTok store are one cluster.
3. **"Check it's really them"**: Chic's trust card (`/public/cards/<slug>`, printed by the seed) → check `50 610 201` (scammer's number) → **no match**; check `98 100 200` → **match**.
4. **Store checks a buyer before shipping**: as `chic_owner`, `POST /orders` for buyer `29 510 107` → the automatic buyer check shows **2 refused parcels from 2 different stores**; the WhatsApp link opens the order message.
5. **File a claim → moderation → WhatsApp**: as a buyer, upload evidence (`/evidence/uploads`), file a free-form claim (Derja is fine); as `moderator`, open the queue, approve → the reported number gets the WhatsApp message.
6. **Stolen photos**: as `moderator`, `GET /moderation/evidence/{id}/similar` on a listing screenshot from BestDeals' claim → matches Chic's registered original (AI similarity score); Chic's owner has a "photo used elsewhere" notification.
7. **Fairness**: Mode Sfax answered with a delivery slip → moderator outcome "answered with contradicting evidence" → tier **disputed**; the buyer's appeal is waiting for a *different* moderator (`/moderation/appeals` as moderator2).
8. **Order → receipt → rating**: as `chic_owner`, generate a receipt (PDF with QR) → `GET /public/receipts/{number}` shows it's authentic; a buyer rates the store with that proof.
9. **Admin** (your number): `/admin/stats` dashboard, `/admin/settings` (change a threshold live), `/admin/audit` (every moderator action logged).
10. **TikTok ownership, live** (if you have a TikTok account): `POST /stores/ownership` with your TikTok link, put the code in your bio, `POST .../check` → verified automatically by browser automation.

11. **Delivery problems** (the Tunisian pain point): `POST /lookup/carrier` `{"carrier": "intigo"}` → public reports (COD not paid back, one settled "cash paid back" by Intigo's representative) + stats from real orders (delivery rate, average days). Then, as `moderator`, open the "refused parcel" claim against `buyer_problem`: the **linked claim** shows the buyer reported the Intigo agent with call logs and a storyline. As a verified store, `POST /lookup/phone` with the agent `53 700 301` → private agent report; as a regular buyer → nothing (agents are never public).

## Talking points
- Facts, never labels: tiers describe the evidence, not the person; outcomes say what happened.
- One report changes nothing: independent reporters, moderator review, credibility, strikes for fake evidence.
- Privacy: numbers stored as HMAC + encryption, lookups never list people, evidence blurred before anyone else sees it.
