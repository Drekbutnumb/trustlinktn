import type { SVGProps } from "react";

import { DrawIcon } from "@/components/motion/AnimatedIcon";

import { iconShape, type IconName } from "./icons";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height" | "name"> {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}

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
