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
  /** Steps to draw, in order (default: `JOURNEY_STEPS`). */
  steps?: readonly JourneyStep[];
  /**
   * Rendered after the step cards, inside the section: the drawing puts the level
   * map (badge line + outlined box) in this same `#verif` section.
   */
  children?: ReactNode;
}

/**
 * "COMMENT ON VÉRIFIE — De la preuve au résultat public, en cinq étapes":
 * the title strip, the line with the travelling dot and one card per step.
 *
 * The section carries the drawing's page margins (64 px on desktop) and the
 * `#verif` anchor the header links to (`ANCHORS.verify` in `@/lib/routes`, the
 * id every link to this section reads); pass `className` / `id` to change
 * them. Everything on screen follows `steps`: adding an item to
 * `JOURNEY_STEPS` adds a card, a column, a stop for the dot and a reveal delay.
 *
 * On the desktop layout (xl and up) the cards sit in one row of `steps.length`
 * equal columns (drawing: `repeat(5, minmax(0, 1fr))` for its five steps), the
 * same count the travelling dot computes its stops from, so each stop stays
 * above the centre of its card whatever the number of steps. Below xl the
 * cards wrap (1, 2 or 3 per row) and the line is not drawn.
 *
 * A server component: only the moving pieces are client components (`StepCard`
 * for the reveal and the cursor light, `TravelLine`, the `Reveal` of the strip,
 * the rising pieces of the demos). Each mini demo is rendered here and handed to
 * its card as children, so a static demo never ships as client code and a
 * component never has to cross to the client as a prop.
 */
export function Journey({
  id = ANCHORS.verify,
  steps = JOURNEY_STEPS,
  className,
  children,
  ...props
}: JourneyProps) {
  const t = useTranslations("journey");
  const titleId = `${id}-title`;
  // Read by the xl grid below: one column per step, like the stops of the line above it.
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
