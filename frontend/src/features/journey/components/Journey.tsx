import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";
import { ANCHORS } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { JOURNEY_STEPS, type JourneyStep } from "../data";
import { StepCard } from "./StepCard";
import { TitleStrip } from "./TitleStrip";
import { TravelLine } from "./TravelLine";

export interface JourneyProps extends ComponentProps<"section"> {
  steps?: readonly JourneyStep[];
  children?: ReactNode;
}

export function Journey({
  id = ANCHORS.verify,
  steps = JOURNEY_STEPS,
  className,
  children,
  ...props
}: JourneyProps) {
  const t = useTranslations("journey");
  const titleId = `${id}-title`;
  const columns: CSSVarStyle = { "--journey-steps": steps.length };

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      data-slot="journey"
      className={cn(
        "mx-4 flex flex-col gap-2.5 border-t border-line2 pt-11 pb-12 md:mx-8 lg:mx-16",
        className,
      )}
      {...props}
    >
      <TitleStrip titleId={titleId} />
      <TravelLine count={steps.length} />
      <ol
        aria-label={t("stepsList")}
        data-slot="journey-steps"
        style={columns}
        className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[repeat(var(--journey-steps),minmax(0,1fr))]"
      >
        {steps.map((step, index) => (
          <StepCard key={step.id} id={step.id} accent={step.accent} index={index}>
            <step.Demo />
          </StepCard>
        ))}
      </ol>
      {children}
    </section>
  );
}
