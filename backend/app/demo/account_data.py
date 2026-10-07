"""The demo's account data (build map ACC-7, section 8b-2): an account Amira no longer wants to see,
and the cheat lines of "Mes données" and "Supprimer mon compte".

Amira hides the owner of the "promo -60 %" store (its posts and comments no longer show to her; the
drawing's own example). Nothing else changes for anyone: no report, no fact, no dispute. No copy of
her data is built in advance (the worker builds it live in the demo) and no account is being deleted
(the presenter shows the sensitive zone, never runs it on a demo persona).
"""

from app.services.account_data.hidden_accounts import HiddenAccountsService


async def build_account_data(seeder) -> None:
    """Amira hides one account; writes the cheat lines of the account data."""
    amira = seeder.users["buyer_amira"]
    promo = seeder.users["promo_owner"]
    hidden = await HiddenAccountsService(seeder.s).hide(amira, promo.nickname)
    await seeder.s.flush()
    seeder.report.append(f"Account data: Amira hides @{hidden.nickname} (its posts leave her feed)")
    seeder.cheat += [
        (
            "Step 30: the accounts Amira no longer wants to see (their posts leave her feed)",
            "GET /api/v1/me/hidden-accounts (as buyer_amira); POST {nickname} / "
            "DELETE /api/v1/me/hidden-accounts/{nickname}",
        ),
        (
            "Step 30: 'Mes données': ask for a copy, the worker builds one zip, a link for 72 h",
            "POST /api/v1/me/data-export, then GET /api/v1/me/data-export (needs the worker)",
        ),
        (
            "Step 30: 'Supprimer mon compte': 14 days, signing in again cancels it",
            "POST /api/v1/me/deletion {nickname, password} — show it on a fresh account, never "
            "on a demo persona; the sign-in answer then says deletion_cancelled: true",
        ),
    ]
