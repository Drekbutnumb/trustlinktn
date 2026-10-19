import type { ReactNode } from "react";

export function SceneTitle({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 tl-up font-display text-[26px] leading-[1.15] font-bold tracking-[-0.02em] rtl:tracking-normal">
      {children}
    </p>
  );
}

export const titleTags = { br: () => <br /> };
