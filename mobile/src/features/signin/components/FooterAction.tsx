/**
 * The sticky main action of the screen. On the website each step draws its own big red button
 * under its fields; on the phone that button sits in the screen's footer, right above the
 * keyboard, while the step keeps owning what it says and does: a step calls
 * `useFooterAction({...})`, the screen draws the latest one (`FooterButton`). Steps without a
 * button (the code boxes send by themselves) leave the footer empty.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { Button, type IconName } from "@/components/ui";

export interface FooterActionSpec {
  label: string;
  /** Everything filled in: the button is live (else drawn at half strength, like the website). */
  ready: boolean;
  busy?: boolean;
  icon?: IconName;
  iconEnd?: IconName;
  testID?: string;
  onPress: () => void;
}

export type FooterAction = Omit<FooterActionSpec, "onPress"> & { owner: object; press: () => void };
type Setter = (owner: object, action: FooterAction | null) => void;

/** Handed down by the screen; steps reach it through `useFooterAction`. */
export const FooterActionContext = createContext<Setter>(() => {});

/** The screen side: the action shown now, and the setter to hand down. */
export function useFooterState(): [FooterAction | null, Setter] {
  const [action, setAction] = useState<FooterAction | null>(null);
  const set = useCallback<Setter>((owner, next) => {
    setAction((previous) => {
      if (next) return next;
      return previous?.owner === owner ? null : previous;
    });
  }, []);
  return [action, set];
}

/** A step's side: what the footer button says and does while this step is shown. */
export function useFooterAction(spec: FooterActionSpec | null): void {
  const set = useContext(FooterActionContext);
  const [owner] = useState<object>(() => ({}));
  const press = useRef<(() => void) | null>(null);
  useEffect(() => {
    press.current = spec?.onPress ?? null;
  });
  const on = spec !== null;
  const label = spec?.label ?? "";
  const ready = spec?.ready ?? false;
  const busy = spec?.busy ?? false;
  const icon = spec?.icon;
  const iconEnd = spec?.iconEnd;
  const testID = spec?.testID;
  useEffect(() => {
    set(
      owner,
      on
        ? { owner, label, ready, busy, icon, iconEnd, testID, press: () => press.current?.() }
        : null,
    );
  }, [set, owner, on, label, ready, busy, icon, iconEnd, testID]);
  useEffect(() => () => set(owner, null), [set, owner]);
}

/** The footer's big red button (the website's 54px CTA). */
export function FooterButton({ action }: { action: FooterAction }) {
  return (
    <Button
      testID={action.testID}
      label={action.label}
      size="xl"
      block
      icon={action.icon}
      iconEnd={action.busy ? undefined : action.iconEnd}
      loading={action.busy}
      disabled={!action.ready}
      onPress={() => {
        if (action.ready) action.press();
      }}
    />
  );
}
