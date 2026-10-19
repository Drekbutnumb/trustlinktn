from app.services.account_data.hidden_accounts import HiddenAccountsService


async def build_account_data(seeder) -> None:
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
