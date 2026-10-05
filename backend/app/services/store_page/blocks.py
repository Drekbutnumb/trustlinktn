"""The blocks of a store's Vitrine, as a data list: adding one is adding one item here (and the
block's data in `page.py`). A store orders them and may hide some (`store_details.showcase_blocks`:
the shown blocks in order; empty = the default blocks in the default order).

The facts record, the reviews and the disputes are not blocks: they are always shown.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Block:
    code: str
    default: bool  # shown in the default order (when the store never chose)


BLOCKS: tuple[Block, ...] = (
    Block("pinned", True),  # "À la une": the products the store pinned
    Block("new", True),  # its newest products
    Block("most_ordered", True),  # the products ordered most (a count of orders, nothing paid)
    Block("latest_posts", True),  # its latest posts
    Block("shop", False),  # the real shop: address, hours, map link
    Block("delivery", False),  # delivery by governorate
    Block("faq", False),  # its ready answers
)

CODES: tuple[str, ...] = tuple(b.code for b in BLOCKS)
DEFAULT_ORDER: tuple[str, ...] = tuple(b.code for b in BLOCKS if b.default)


def effective(chosen: list[str] | None) -> list[str]:
    """The blocks shown, in order: what the store chose (unknown codes dropped, so a block removed
    later never breaks a page), else the default order."""
    kept = [c for c in dict.fromkeys(chosen or []) if c in CODES]
    return kept or list(DEFAULT_ORDER)
