import type { SVGProps } from "react";

const CRESCENT = "M168 60a92 92 0 1 0 0 180a74 74 0 1 1 0-180z";

export interface CrescentProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size: number;
  fill: string;
  ring?: string;
}

export function Crescent({ size, fill, ring, ...rest }: CrescentProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 300 300" {...rest}>
      {ring ? (
        <circle cx="150" cy="150" r="118" fill="none" stroke={ring} strokeWidth="1.2" />
      ) : null}
      <path d={CRESCENT} fill={fill} />
    </svg>
  );
}
