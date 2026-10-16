import type { ComponentProps } from "react";

export type LtrProps = ComponentProps<"bdi">;

/**
 * Ltr — a left-to-right piece inside any text (a phone number, `@nickname`, `#hashtag`, a price,
 * a reference, a date like `16/10`, a product name in Latin letters) that keeps its own order in
 * a right-to-left page. `<bdi dir="ltr">` isolates the run: without it the bidi algorithm draws
 * `+216 22 123 456` as `456 123 22 +216`, `@amira` as `amira@`, `#robes` as `robes#`. Unlike
 * `Mono` it keeps the surrounding font and stays a plain inline piece.
 */
export function Ltr(props: LtrProps) {
  return <bdi dir="ltr" data-slot="ltr" {...props} />;
}
