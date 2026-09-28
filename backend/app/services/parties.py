"""Who is a party to a claim.

- claimant: filed it
- respondent: owns the target. For now: the target is the user's own verified phone.
  Step 8b adds verified owners (active ownership period) of a reported store.
Only the exact target counts, never the whole cluster: a wrong graph link must not
give someone access to another person's claims.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim
from app.models.users import User


async def party_role(session: AsyncSession, user: User, claim: Claim) -> str | None:
    if claim.claimant_user_id == user.id:
        return "claimant"
    if claim.target_identifier_id == user.phone_identifier_id:
        return "respondent"
    return None
