import type { ReactNode } from "react";

/** The big two-line title of every scene ("Votre numéro,<br>chiffré."), rising in first. */
export function SceneTitle({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 tl-up font-display text-[26px] leading-[1.15] font-bold tracking-[-0.02em] rtl:tracking-normal">
      {children}
    </p>
  );
}

/** The `<br></br>` tag of the titles' messages. */
export const titleTags = { br: () => <br /> };
