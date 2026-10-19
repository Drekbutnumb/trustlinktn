"use client";

import type { Variants } from "motion/react";
import { useTranslations } from "next-intl";

import {
  MOTION_TAGS,
  REVEAL_DURATION,
  REVEAL_EASE,
  REVEAL_STEP,
  REVEAL_Y,
  Spotlight,
  usePrefersReducedMotion,
} from "@/components/motion";
import { Card, CardDescription } from "@/components/ui";
import { useThresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

import type { JourneyStep } from "../data";

export interface StepCardProps extends Pick<JourneyStep, "id" | "accent"> {
  index: number;
  children: React.ReactNode;
}

const strong = (chunks: React.ReactNode) => <b className="font-bold text-text">{chunks}</b>;

export function StepCard({ id, accent, index, children }: StepCardProps) {
  const t = useTranslations("journey.steps");
  const thresholds = useThresholds();
  const reduced = usePrefersReducedMotion();
  const headingId = `journey-step-${id}`;

  const card = (
    <Card
      asChild
      padding="sm"
      hover
      gradientBorder={accent}
      className={cn("flex w-full flex-col gap-2.5", accent && "border-red-line")}
    >
      <Spotlight as="article" aria-labelledby={headingId}>
        {children}
        <h3 id={headingId} className="m-0 text-[16px] leading-[1.3] font-bold text-text">
          {t(`${id}.title`)}
        </h3>
        <CardDescription>{t.rich(`${id}.text`, { b: strong, ...thresholds })}</CardDescription>
      </Spotlight>
    </Card>
  );

  const itemClassName = "flex min-w-0";

  if (reduced) {
    return (
      <li data-step={id} className={itemClassName}>
        {card}
      </li>
    );
  }

  const delay = REVEAL_STEP * index;
  const variants: Variants = {
    hidden: { opacity: 0, y: REVEAL_Y },
    show: {
      opacity: 1,
      y: 0,
      transition: { duration: REVEAL_DURATION, delay, ease: REVEAL_EASE, delayChildren: delay },
    },
  };
  const Li = MOTION_TAGS.li;

  return (
    <Li
      data-step={id}
      className={itemClassName}
      variants={variants}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.2 }}
    >
      {card}
    </Li>
  );
}
