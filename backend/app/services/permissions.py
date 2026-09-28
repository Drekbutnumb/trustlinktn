"""Who may do what. One place, so step 8 (store verification) only changes this file."""

from app.models.users import User

STAFF_ROLES = {"moderator", "admin"}


def is_staff(user: User) -> bool:
    return user.role_code in STAFF_ROLES


def has_verified_store(user: User) -> bool:
    """Verified store with an active ownership period. Implemented in step 8."""
    return False


def can_report_buyers(user: User) -> bool:
    """Only stores (verified sellers) can file claims against buyers."""
    return has_verified_store(user) or is_staff(user)


def can_check_buyers(user: User) -> bool:
    """Verified sellers may check a buyer's full number: answer is reported / not found."""
    return has_verified_store(user)
