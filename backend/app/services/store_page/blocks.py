from dataclasses import dataclass


@dataclass(frozen=True)
class Block:
    code: str
    default: bool


BLOCKS: tuple[Block, ...] = (
    Block("pinned", True),
    Block("new", True),
    Block("most_ordered", True),
    Block("latest_posts", True),
    Block("shop", False),
    Block("delivery", False),
    Block("faq", False),
)

CODES: tuple[str, ...] = tuple(b.code for b in BLOCKS)
DEFAULT_ORDER: tuple[str, ...] = tuple(b.code for b in BLOCKS if b.default)


def effective(chosen: list[str] | None) -> list[str]:
    kept = [c for c in dict.fromkeys(chosen or []) if c in CODES]
    return kept or list(DEFAULT_ORDER)
