import type { CSSProperties } from "react";

/**
 * A React `style` object that may also carry CSS custom properties
 * (`--tl-…`, `--mx`, `--my`, `--tier-color`). React forwards `--` keys to
 * `style.setProperty`; its `CSSProperties` type just does not declare them.
 *
 * Single source shared by `@/components/brand`, `@/components/motion` and the
 * features (both barrels re-export it).
 */
export type CSSVarStyle = CSSProperties & Record<`--${string}`, string | number | undefined>;
