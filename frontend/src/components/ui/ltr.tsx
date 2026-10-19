import type { ComponentProps } from "react";

export type LtrProps = ComponentProps<"bdi">;

export function Ltr(props: LtrProps) {
  return <bdi dir="ltr" data-slot="ltr" {...props} />;
}
