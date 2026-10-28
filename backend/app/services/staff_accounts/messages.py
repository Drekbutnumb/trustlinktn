MESSAGES: dict[str, tuple[str, str]] = {
    "fr": (
        "Votre code de la console - TrustLinkTN",
        "Bonjour,\n\nVotre code de la console du personnel TrustLinkTN : {code}\n\n"
        "Il est valable {minutes} min. Si vous ne l'avez pas demandé, ignorez ce message "
        "et prévenez un administrateur.",
    ),
    "en": (
        "Your console code - TrustLinkTN",
        "Hello,\n\nYour TrustLinkTN staff console code: {code}\n\n"
        "It works for {minutes} min. If you did not ask for it, ignore this message "
        "and tell an administrator.",
    ),
    "ar": (
        "رمز لوحة التحكم - TrustLinkTN",
        "مرحبا،\n\nرمز لوحة تحكم فريق TrustLinkTN: {code}\n\n"
        "صالح لمدة {minutes} دقيقة. إذا لم تطلبه، تجاهل هذه الرسالة وأبلغ أحد المسؤولين.",
    ),
}


def code_message(language: str, code: str, minutes: int) -> tuple[str, str]:
    subject, body = MESSAGES.get(language) or MESSAGES["fr"]
    return subject, body.format(code=code, minutes=max(minutes, 1))
