import type { SVGProps } from "react";

import { DrawIcon } from "@/components/motion/AnimatedIcon";

import { iconShape, type IconName } from "./icons";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height" | "name"> {
  /** Which icon of the shared table (`ICONS` in `./icons.ts`). */
  name: IconName;
  /** Square size in px (drawing: 10 to 22). */
  size?: number;
  /** Drawing: 2 (fact tiles), 2.2 (header, tabs, role cards), up to 3 on the smallest ones. */
  strokeWidth?: number;
}

/**
 * One of the drawing's 24 x 24 stroke icons, in `currentColor`: the only way a screen draws
 * one (no inline `<svg>`, no copied path in a feature). The frame is `DrawIcon`
 * (`@/components/motion`), the same one the self-drawing icons use.
 *
 * Decorative: `aria-hidden`. The element around it carries the accessible name.
 */
export function Icon({ name, size = 15, strokeWidth = 2, ...rest }: IconProps) {
  const { d, circles, rects } = iconShape(name);
  return (
    <DrawIcon size={size} strokeWidth={strokeWidth} data-icon={name} {...rest}>
      {rects?.map((rect) => (
        <rect key={`${rect.x}-${rect.y}`} {...rect} />
      ))}
      {circles?.map((circle) => (
        <circle key={`${circle.cx}-${circle.cy}`} {...circle} />
      ))}
      {d ? <path d={d} /> : null}
    </DrawIcon>
  );
}
