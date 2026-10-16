"""Demo accounts: ONE list used by the seed and by the dev account switcher.

Add a moderator / store / buyer here (one line), then re-run the seed. `role` is the
account role (user / moderator / admin); `kind` is what the account plays in the demo.
Numbers without an account (e.g. a delivery agent, a store's chat number) have kind
"number" and no login.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Persona:
    key: str
    phone: str
    role: str  # account role: user | moderator | admin | "" (no account)
    kind: str  # moderator | store | buyer | carrier_rep | number
    label: str


PERSONAS: list[Persona] = [
    Persona("moderator", "20 400 100", "moderator", "moderator", "Moderator 1"),
    Persona("moderator2", "20 400 200", "moderator", "moderator", "Moderator 2 (appeals)"),
    Persona("admin", "20 400 300", "admin", "moderator", "Admin (settings, roles, AI models)"),
    Persona("chic_owner", "98 100 200", "user", "store", "Chic store (honest, Instagram)"),
    Persona("mode_owner", "97 300 400", "user", "store", "Mode Sfax (Facebook)"),
    Persona("newshop_owner", "95 222 333", "user", "store", "New shop (waiting verification)"),
    Persona(
        "promo_owner", "94 800 900", "user", "store", "Promo Nabeul (verified, reposts a photo)"
    ),
    Persona("atelier_owner", "96 410 220", "user", "store", "Atelier Lin (code not placed yet)"),
    Persona("jasmin_owner", "93 520 330", "user", "store", "Jasmin Déco (verified, getting ready)"),
    Persona("darrayhana_owner", "99 610 110", "user", "store", "Dar Rayhana (cosmetics, Marché)"),
    Persona(
        "boissousse_owner", "92 620 120", "user", "store", "Atelier Bois Sousse (furniture, Marché)"
    ),
    Persona("techmonastir_owner", "55 630 130", "user", "store", "Tech Monastir (phones, Marché)"),
    # a store born on TrustLinkTN (no page elsewhere): "Vérifiée sur TrustLinkTN", the same tools
    Persona("safa_owner", "21 640 140", "user", "store", "Safa Créations (born on TrustLinkTN)"),
    Persona("buyer_amira", "22 510 101", "user", "buyer", "Amira (buyer)"),
    Persona("buyer_youssef", "23 510 102", "user", "buyer", "Youssef (buyer)"),
    Persona("buyer_salma", "24 510 103", "user", "buyer", "Salma (buyer)"),
    Persona("buyer_karim", "25 510 104", "user", "buyer", "Karim (buyer)"),
    Persona("buyer_ines", "26 510 105", "user", "buyer", "Ines (buyer)"),
    Persona("buyer_mehdi", "27 510 106", "user", "buyer", "Mehdi (buyer)"),
    Persona("buyer_problem", "29 510 107", "user", "buyer", "Buyer with 2 refused parcels"),
    Persona("colisexpress_rep", "20 700 900", "user", "carrier_rep", "ColisExpress representative"),
    Persona(
        "colisexpress_agent", "53 700 301", "", "number", "ColisExpress delivery agent (no account)"
    ),
    Persona("bestdeals_chat", "50 610 201", "", "number", "BestDeals chat number"),
    Persona("bestdeals_parcel", "52 610 202", "", "number", "BestDeals parcel-label number"),
    Persona(
        "chic_business",
        "98 100 300",
        "",
        "number",
        "Chic Store business number (SMS-confirmed; its page shows it on a click)",
    ),
]

PHONES: dict[str, str] = {p.key: p.phone for p in PERSONAS}

# Sign-up form fields of the demo accounts (fictional). Every demo account signs in with
# its phone or email and this password (dev demo only; real accounts pick their own).
DEMO_PASSWORD = "TrustDemo#2026"
DEMO_EMAIL_DOMAIN = "demo.trustlink.test"
# Nicknames must not start with a reserved word (setting nickname_reserved: "moderator"...).
NICKNAMES: dict[str, str] = {
    "moderator": "sana.team",
    "moderator2": "hedi.team",
    "admin": "nour.team",
    "newshop_owner": "new.shop",
    "buyer_problem": "rami.b",
    "colisexpress_rep": "colisexpress.rep",
}


def nickname(key: str) -> str:
    """Public name of a demo account: buyer_amira -> amira, chic_owner -> chic.shop."""
    if key in NICKNAMES:
        return NICKNAMES[key]
    return key.removeprefix("buyer_").replace("_owner", ".shop")
