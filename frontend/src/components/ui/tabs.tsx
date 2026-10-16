"use client";

import * as React from "react";

import { TabInk } from "@/components/motion/TabInk";
import { cn, focusRing } from "@/lib/utils";

/**
 * Tabs — underline style of the console (`Faits / Réponses / Historique`):
 * list with a 1px line2 bottom border, 34px tabs, 13px bold, active = text colour and the
 * 2px red underline, one bar that glides from tab to tab (`TabInk`), inactive muted. WAI-ARIA tabs with roving
 * tabindex; arrows (RTL-aware), Home and End move focus and activate.
 *
 * Panels carry `tabIndex={0}` on purpose: none of the console panels starts with
 * a focusable element, and in that case the APG puts the panel itself in the page
 * tab sequence so keyboard and screen-reader users reach the report content right
 * after the tab. Being a focus stop, it shows the shared red `focusRing` (never
 * `outline-none`, which would hide the base `[tabindex]:focus-visible` ring).
 *
 * <Tabs defaultValue="facts">
 *   <TabList aria-label="Rapport"><Tab value="facts">Faits</Tab>…</TabList>
 *   <TabPanel value="facts">…</TabPanel>
 * </Tabs>
 */
interface TabsContextValue {
  value: string | undefined;
  setValue: (value: string) => void;
  baseId: string;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext(component: string): TabsContextValue {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error(`<${component}> must be used inside <Tabs>.`);
  return ctx;
}

const tabId = (baseId: string, value: string) => `${baseId}-tab-${value}`;
const panelId = (baseId: string, value: string) => `${baseId}-panel-${value}`;

export interface TabsProps extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

export function Tabs({
  value: valueProp,
  defaultValue,
  onValueChange,
  className,
  ...props
}: TabsProps) {
  const baseId = React.useId();
  const [internal, setInternal] = React.useState(defaultValue);
  const value = valueProp ?? internal;
  const setValue = React.useCallback(
    (next: string) => {
      if (valueProp === undefined) setInternal(next);
      onValueChange?.(next);
    },
    [valueProp, onValueChange],
  );
  const ctx = React.useMemo(() => ({ value, setValue, baseId }), [value, setValue, baseId]);
  return (
    <TabsContext.Provider value={ctx}>
      <div data-slot="tabs" className={cn("flex flex-col gap-3", className)} {...props} />
    </TabsContext.Provider>
  );
}

export function TabList({ className, onKeyDown, children, ...props }: React.ComponentProps<"div">) {
  const { setValue } = useTabsContext("TabList");
  const listRef = React.useRef<HTMLDivElement>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !listRef.current) return;
    const tabs = Array.from(
      listRef.current.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'),
    );
    if (tabs.length === 0) return;
    const rtl = getComputedStyle(listRef.current).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    const current = Math.max(0, tabs.indexOf(document.activeElement as HTMLButtonElement));
    let nextIndex: number | null = null;
    if (event.key === forward) nextIndex = (current + 1) % tabs.length;
    else if (event.key === backward) nextIndex = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = tabs[nextIndex];
    next.focus();
    const value = next.dataset.value;
    if (value !== undefined) setValue(value);
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      data-slot="tab-list"
      className={cn("relative flex gap-1 border-b border-line2 text-[13px] font-bold", className)}
      onKeyDown={handleKeyDown}
      {...props}
    >
      {children}
      <TabInk className="h-0.5 bg-red" />
    </div>
  );
}

export interface TabProps extends Omit<React.ComponentProps<"button">, "value"> {
  value: string;
}

export function Tab({ value, className, onClick, disabled, ...props }: TabProps) {
  const { value: selectedValue, setValue, baseId } = useTabsContext("Tab");
  const selected = selectedValue === value;
  return (
    <button
      type="button"
      role="tab"
      id={tabId(baseId, value)}
      aria-selected={selected}
      aria-controls={panelId(baseId, value)}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      data-slot="tab"
      data-value={value}
      data-state={selected ? "active" : "inactive"}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setValue(value);
      }}
      className={cn(
        "inline-flex h-[34px] cursor-pointer items-center gap-2 border-b-2 border-transparent px-3 font-sans text-[13px] font-bold text-muted",
        // 34px as drawn on desktop; 44px touch targets on phones (< md).
        "max-md:min-h-11",
        "transition-colors duration-200 hover:text-text motion-reduce:transition-none",
        "data-[state=active]:text-text",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red",
        className,
      )}
      {...props}
    />
  );
}

export interface TabPanelProps extends React.ComponentProps<"div"> {
  value: string;
  /** Keep the panel in the DOM (hidden) when inactive. */
  keepMounted?: boolean;
}

export function TabPanel({ value, keepMounted = false, className, ...props }: TabPanelProps) {
  const { value: selectedValue, baseId } = useTabsContext("TabPanel");
  const selected = selectedValue === value;
  if (!selected && !keepMounted) return null;
  return (
    <div
      role="tabpanel"
      id={panelId(baseId, value)}
      aria-labelledby={tabId(baseId, value)}
      hidden={!selected}
      tabIndex={0}
      data-slot="tab-panel"
      data-state={selected ? "active" : "inactive"}
      className={cn(focusRing, className)}
      {...props}
    />
  );
}
