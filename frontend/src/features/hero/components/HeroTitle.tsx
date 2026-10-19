import { useTranslations } from "next-intl";
import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

import styles from "../hero.module.css";

export type HeroTitleProps = HTMLAttributes<HTMLHeadingElement>;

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
