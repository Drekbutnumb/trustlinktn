import { useTranslations } from "next-intl";
import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

import styles from "../hero.module.css";

export type HeroTitleProps = HTMLAttributes<HTMLHeadingElement>;

/**
 * "Vérifiez avant de payer. / Vérifiez avant d'expédier." Each line is its own
 * message (`hero.title.line1` / `line2`). Tags a language can use inside a line:
 * - `<u>` marks the word that carries the self-drawing red underline, so every
 *   language chooses its own word; the second one draws itself half a second
 *   after the first (drawing). The phone drawing has a plain title, so the
 *   underline is hidden below `md`.
 * - `<nb>` keeps a group on one line. Every language wraps the underlined word
 *   with its full stop in it (`<nb><u>payer</u>.</nb>`): the word is an
 *   inline-block, so without the group the "." can drop alone onto the next line
 *   (seen at 412 px). French also puts the elision inside
 *   (`<nb>d'<u>expédier</u>.</nb>`) so `d'` never ends a line.
 *
 * Size: 62 px in the drawing, whose title box is 720 px wide (1440 px page), and
 * always two lines. From `md` the size therefore follows the width of the hero
 * column (`<Hero>` is the size container) at the drawing's own ratio,
 * 62 px / 720 px = 8.62 cqw, capped at 62 px: 57 px at 1366 px and 49.7 px at
 * 1280 px, where the 520 px console leaves 662 px / 576 px to the column. Below
 * `md` it is the phone drawing's 36 px.
 */
export function HeroTitle({ className, ...rest }: HeroTitleProps) {
  const t = useTranslations("hero");
  const tags = (second: boolean) => ({
    u: (chunks: ReactNode) => (
      <span
        data-slot="underline"
        className={cn(styles.word, second && styles.wordB, "max-md:after:hidden")}
      >
        {chunks}
      </span>
    ),
    nb: (chunks: ReactNode) => (
      <span data-slot="nobreak" className="whitespace-nowrap">
        {chunks}
      </span>
    ),
  });
  return (
    <h1
      className={cn(
        "m-0 max-w-[720px] tl-up2 font-display text-[36px] leading-[1.06] font-bold tracking-[-0.03em]",
        "md:text-[clamp(46px,8.62cqw,62px)] md:tracking-[-0.035em]",
        className,
      )}
      {...rest}
    >
      {t.rich("title.line1", tags(false))}
      <br />
      {t.rich("title.line2", tags(true))}
    </h1>
  );
}
