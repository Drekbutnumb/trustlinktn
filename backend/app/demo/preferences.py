"""The demo's notification choices and saved addresses (build map 8b, ACC-4 and ACC-5): what the
settings page's "Notifications" and "Livraison" sections show for Amira.

Amira keeps two delivery addresses (Maison in Sfax, her default, with a second number and a word
for the delivery person; Travail in Tunis) and a default word, the settings page's ready choice
"Appeler avant" (the page matches the sentence it writes, so the seed writes that sentence, in
French: the demo's language). Her notifications:
quiet hours from 22 h to 7 h (no WhatsApp, no e-mail at night; the bell keeps ringing) and the
group "Nouveautés des boutiques suivies" switched off on every channel (a store she follows puts
a product online: no bell row for her). Everything else follows the drawn defaults; a dispute is
always shown in the app, which she cannot change. The e-mail channel is not available for her yet
(the address waits for its confirmation: see app/demo/account.py).

Written through the real services (`AddressService`, `NotificationSettingsService`), so the rules
(governorates, the second number, the locked channel) are the app's own. Invented people only: the
second number is not any persona's. Data first: one more address is one more entry of `ADDRESSES`.
"""

from app.api.v1.preferences_schemas import (
    NotificationSettingsIn,
    QuietHoursIn,
    SavedAddressIn,
)
from app.services.addresses.service import AddressService
from app.services.preferences.service import NotificationSettingsService

# The first one becomes the default.
ADDRESSES = [
    SavedAddressIn(
        label="Maison",
        governorate_code="sfax",
        city="Sakiet Ezzit",
        address="route de Tunis, km 4, résidence Yasmine",  # the city is its own field
        recipient="Amira B.",
        phone2="50 555 010",
        note="Sonner deux fois, le portail est vert.",
    ),
    SavedAddressIn(
        label="Travail",
        governorate_code="tunis",
        city="Tunis",
        address="avenue Hédi Chaker, immeuble Ennour, 3e étage",
        recipient="Amira B.",
    ),
]
# The sentence of the ready choice "Appeler avant" (Paramètres > Livraison, French), as the page
# writes it: the chip shows as chosen only for that exact text.
DEFAULT_NOTE = "Appelez-moi avant de passer, s'il vous plaît."

# Her own choices on top of the drawn defaults (group: channel: on or off).
GROUPS = {"follow": {"app": False, "whatsapp": False, "email": False, "push": False}}
QUIET_HOURS = QuietHoursIn(start=22, end=7)


async def build_preferences(seeder) -> None:
    """Writes Amira's addresses, her default word and her notification choices."""
    amira = seeder.who("amira")
    addresses = AddressService(seeder.s, seeder.crypto)
    for body in ADDRESSES:
        await addresses.create(amira, body)
    await addresses.set_default_note(amira, DEFAULT_NOTE)
    await NotificationSettingsService(seeder.s).update(
        amira, NotificationSettingsIn(groups=GROUPS, quiet_hours=QUIET_HOURS)
    )
    await seeder.s.flush()

    seeder.report.append(
        "Settings: Amira keeps two delivery addresses (Sfax default, Tunis) and a default word "
        "'Appeler avant'; her quiet hours are 22 h to 7 h and the 'follow' notifications are off "
        "on every channel (a dispute stays always shown in the app)"
    )
    seeder.cheat += [
        (
            "Step 27: Amira's notification choices (quiet hours 22 h to 7 h, 'follow' all off, "
            "e-mail not available yet)",
            "GET /api/v1/me/notification-settings (as buyer_amira)",
        ),
        (
            "Step 27: Amira's two saved addresses (Sfax default, Tunis) and her default word",
            "GET /api/v1/me/addresses (as buyer_amira)",
        ),
        (
            "Step 27: a store's eight notification groups (as chic_owner)",
            "GET /api/v1/me/notification-settings (as chic_owner)",
        ),
        (
            "Step 27: change a choice live (a dispute's app channel is locked: 422 locked_channel)",
            'PUT /api/v1/me/notification-settings {"groups": {"orders": {"whatsapp": false}}}',
        ),
    ]
