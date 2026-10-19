from app.api.v1.preferences_schemas import (
    NotificationSettingsIn,
    QuietHoursIn,
    SavedAddressIn,
)
from app.services.addresses.service import AddressService
from app.services.preferences.service import NotificationSettingsService

ADDRESSES = [
    SavedAddressIn(
        label="Maison",
        governorate_code="sfax",
        city="Sakiet Ezzit",
        address="route de Tunis, km 4, résidence Yasmine",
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
DEFAULT_NOTE = "Appelez-moi avant de passer, s'il vous plaît."

GROUPS = {"follow": {"app": False, "whatsapp": False, "email": False, "push": False}}
QUIET_HOURS = QuietHoursIn(start=22, end=7)


async def build_preferences(seeder) -> None:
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
