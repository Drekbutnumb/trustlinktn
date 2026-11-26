import time

from panel import system

ROLE_NAMES = {
    "buyer": {"fr": "Acheteur", "en": "Buyer"},
    "store": {"fr": "Boutique", "en": "Store"},
    "moderator": {"fr": "Modérateur", "en": "Moderator"},
    "worker": {"fr": "Worker", "en": "Worker"},
    "system": {"fr": "Système", "en": "System"},
    "other": {"fr": "Autre compte", "en": "Other account"},
}

NOTIFY = {
    "claim.approved": ("litige approuvé et publié", "dispute approved and published"),
    "claim.evidence_requested": ("le modérateur demande plus de preuves", "the moderator asks for more evidence"),
    "claim.response": ("nouvelle réponse dans le litige", "new answer in the dispute"),
    "claim.outcome": ("issue du litige enregistrée", "dispute outcome recorded"),
    "claim.proposal": ("proposition de résolution reçue", "resolution proposal received"),
    "claim.turn_overdue": ("délai de réponse dépassé", "reply deadline passed"),
    "claim.deadline_soon": ("le délai de réponse arrive bientôt", "the reply deadline is close"),
    "claim.not_answered": ("litige marqué sans réponse", "dispute marked not answered"),
    "order.placed": ("nouvelle commande", "new order"),
    "order.confirmed": ("commande confirmée", "order confirmed"),
    "order.shipped": ("commande remise au livreur", "order handed to the courier"),
    "order.delivered": ("commande livrée", "order delivered"),
    "order.received": ("commande reçue", "order received"),
    "order.auto_received": ("commande marquée reçue (7 jours)", "order marked received (7 days)"),
    "order.cancelled": ("commande annulée", "order cancelled"),
    "order.declined": ("commande refusée par la boutique", "order declined by the store"),
    "order.returned": ("colis revenu à la boutique", "parcel back at the store"),
    "order.contested": ("commande contestée", "order contested"),
    "order.not_picked_up": ("colis non retiré", "parcel not picked up"),
    "order.another_day": ("livraison proposée un autre jour", "delivery proposed another day"),
    "order.expired": ("commande expirée", "order expired"),
    "order.outcome_shown": ("« comment ça s'est passé » visible", "'how it went' now shown"),
    "message.new": ("nouveau message", "new message"),
    "rating.new": ("nouvel avis", "new review"),
    "rating.replied": ("réponse à un avis", "reply to a review"),
    "ticket.answered": ("réponse à un ticket", "ticket answered"),
    "ticket.status": ("ticket mis à jour", "ticket updated"),
    "store.verified": ("boutique vérifiée", "store verified"),
    "sanction.imposed": ("restriction appliquée", "restriction applied"),
    "photo_used_elsewhere": ("photo vue ailleurs", "photo seen elsewhere"),
    "account.new_sign_in": ("nouvelle connexion", "new sign-in"),
}

AUDIT = {
    "claim.approve": ("litige approuvé", "dispute approved"),
    "claim.request_evidence": ("demande plus de preuves", "asks for more evidence"),
    "claim.outcome": ("issue enregistrée", "outcome recorded"),
    "claim.fast_track": ("IA : litige passé en revue finale", "AI: dispute moved to final review"),
    "claim.publish_unverified": ("litige publié (non vérifié)", "dispute published (not verified)"),
    "claim.ai_recheck": ("vérifications IA relancées", "AI checks run again"),
    "evidence.view_original": ("a ouvert une preuve originale", "opened an original evidence file"),
    "evidence.publish_redacted": ("copie masquée publiée", "masked copy published"),
    "redaction.decide": ("masquage décidé", "masking decided"),
    "redaction.add": ("zone masquée ajoutée", "masked area added"),
    "auth.staff_sign_in": ("connecté à la console", "signed in to the console"),
    "ticket.answered": ("ticket répondu", "ticket answered"),
    "score.confirm_tier": ("niveau confirmé", "tier confirmed"),
}

QUEUED = {
    "claim.submitted": ("nouveau litige déposé : vérifications des preuves en file", "new dispute filed: evidence checks queued"),
    "evidence.uploaded": ("preuve envoyée : traitement en file", "evidence uploaded: processing queued"),
    "claim.approved": ("avis aux parties en file", "notices to the parties queued"),
    "claim.entry_added": ("nouvelle entrée dans le litige", "new entry in the dispute"),
    "claim.closed": ("litige clos", "dispute closed"),
    "ownership.check": ("vérification de propriété en file", "ownership check queued"),
    "store.verified": ("boutique vérifiée", "store verified"),
}

SENT = {
    "claim.submitted": ("vérification des preuves lancée", "evidence checks started"),
    "evidence.uploaded": ("preuve en cours de traitement (date, texte, produit)", "evidence being processed (date, text, product)"),
    "claim.approved": ("avis envoyés aux parties", "notices sent to the parties"),
    "ownership.check": ("vérification de propriété lancée", "ownership check started"),
}


def query(since: float) -> str:
    s = f"to_timestamp({since:.3f})"
    return (
        "SELECT 'n', extract(epoch from created_at), user_id::text, kind FROM notifications WHERE created_at > " + s + " UNION ALL "
        "SELECT 'a', extract(epoch from created_at), coalesce(actor_id::text, ''), action FROM audit_log WHERE created_at > "
        + s
        + " UNION ALL "
        "SELECT 'q', extract(epoch from created_at), '', job_type FROM outbox WHERE created_at > " + s + " UNION ALL "
        "SELECT 's', extract(epoch from dispatched_at), '', job_type FROM outbox WHERE dispatched_at > " + s + " "
        "ORDER BY 2 LIMIT 300"
    )


def phrase(source: str, kind: str, role: str) -> dict | None:
    who = ROLE_NAMES.get(role, ROLE_NAMES["other"])
    if source == "n":
        fr, en = NOTIFY.get(kind, ("nouvelle notification", "new notification"))
        notified = {"store": "notifiée", "other": "notifié"}.get(role, "notifié")
        return {"fr": f"{who['fr']} {notified} : {fr}", "en": f"{who['en']} notified: {en}"}
    if source == "a":
        if kind not in AUDIT:
            return None
        fr, en = AUDIT[kind]
        return {"fr": f"{who['fr']} : {fr}", "en": f"{who['en']}: {en}"}
    if source == "q" and kind in QUEUED:
        fr, en = QUEUED[kind]
        return {"fr": f"Système : {fr}", "en": f"System: {en}"}
    if source == "s" and kind in SENT:
        fr, en = SENT[kind]
        return {"fr": f"Worker : {fr}", "en": f"Worker: {en}"}
    return None


def parse(rows: str, roles_by_user: dict[str, str], only_cast: bool = True) -> list[dict]:
    out = []
    for line in rows.splitlines():
        parts = line.split("|")
        if len(parts) != 4:
            continue
        source, at, user, kind = parts
        role = roles_by_user.get(user) if user else ("system" if source == "a" else "worker")
        if role is None:
            if only_cast:
                continue
            role = "other"
        text = phrase(source, kind, role)
        if text is None:
            continue
        try:
            when = float(at)
        except ValueError:
            continue
        target = role if source == "n" and role in ("buyer", "store", "moderator") else None
        out.append({"at": when, "role": role, "to": target, "text": text, "kind": kind, "source": source})
    return out


class Ribbon:
    def __init__(self):
        self.cache: tuple[float, float, list[dict]] = (0.0, 0.0, [])

    def events(self, since: float, roles_by_user: dict[str, str], only_cast: bool = True) -> list[dict]:
        now = time.time()
        if self.cache[0] == since and now - self.cache[1] < 1.5:
            return self.cache[2]
        r = system.psql(query(since), timeout=10)
        events = parse(r.out, roles_by_user, only_cast) if r.ok else []
        self.cache = (since, now, events)
        return events
