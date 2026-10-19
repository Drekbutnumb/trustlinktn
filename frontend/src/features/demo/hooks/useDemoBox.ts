"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { usePrefersReducedMotion } from "@/components/motion";

import { DEFAULT_CORNER, DRAG_THRESHOLD_PX, STORAGE_KEY, type DemoCorner } from "../data";
import { isDemoCorner, moveCorner, snapCorner } from "../logic";

interface Prefs {
  corner: DemoCorner;
  open: boolean;
}

const DEFAULT_PREFS: Prefs = { corner: DEFAULT_CORNER, open: false };

function defaultPrefs(): Prefs {
  return DEFAULT_PREFS;
}

function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPrefs();
    const value = JSON.parse(raw) as Partial<Prefs>;
    return {
      corner: isDemoCorner(value.corner) ? value.corner : DEFAULT_PREFS.corner,
      open: typeof value.open === "boolean" ? value.open : DEFAULT_PREFS.open,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

const isRtl = (element: Element) => getComputedStyle(element).direction === "rtl";

export interface DemoBoxState {
  corner: DemoCorner;
  open: boolean;
  toggleOpen: () => void;
  drag: { x: number; y: number } | null;
  boxRef: React.RefObject<HTMLElement | null>;
  onHandlePointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onHandleKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export function useDemoBox(wanted = false): DemoBoxState {
  const boxRef = useRef<HTMLElement | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(() =>
    typeof window === "undefined" ? DEFAULT_PREFS : readPrefs(),
  );
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const glideFrom = useRef<DOMRect | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((previous) => {
      const next = { ...previous, ...patch };
      writePrefs(next);
      return next;
    });
  }, []);

  const [foldedWhileWanted, setFoldedWhileWanted] = useState(false);
  const [wasWanted, setWasWanted] = useState(wanted);
  if (wasWanted !== wanted) {
    setWasWanted(wanted);
    if (!wanted) setFoldedWhileWanted(false);
  }
  const shownOpen = prefs.open || (wanted && !foldedWhileWanted);

  const toggleOpen = useCallback(() => {
    if (wanted && !prefs.open && !foldedWhileWanted) {
      setFoldedWhileWanted(true);
      return;
    }
    setFoldedWhileWanted(false);
    setPrefs((previous) => {
      const next = { ...previous, open: !previous.open };
      writePrefs(next);
      return next;
    });
  }, [wanted, prefs.open, foldedWhileWanted]);

  const moveTo = useCallback(
    (corner: DemoCorner) => {
      const box = boxRef.current;
      if (box) glideFrom.current = box.getBoundingClientRect();
      update({ corner });
    },
    [update],
  );

  const onHandlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const box = boxRef.current;
      if (!box || event.button !== 0) return;
      const rect = box.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;
      let moved = false;
      let lastX = startX;
      let lastY = startY;

      const onMove = (move: PointerEvent) => {
        lastX = move.clientX;
        lastY = move.clientY;
        if (!moved && Math.hypot(lastX - startX, lastY - startY) < DRAG_THRESHOLD_PX) return;
        moved = true;
        setDrag({
          x: clamp(lastX - offsetX, 0, window.innerWidth - rect.width),
          y: clamp(lastY - offsetY, 0, window.innerHeight - rect.height),
        });
      };
      function stop() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        stopDrag.current = null;
      }
      function onUp() {
        stop();
        if (!moved || !box) return;
        glideFrom.current = box.getBoundingClientRect();
        update({
          corner: snapCorner(lastX, lastY, window.innerWidth, window.innerHeight, isRtl(box)),
        });
        setDrag(null);
      }

      event.preventDefault();
      stopDrag.current?.();
      stopDrag.current = stop;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [update],
  );

  const onHandleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const box = boxRef.current;
      if (!box) return;
      const next = moveCorner(prefs.corner, event.key, isRtl(box));
      if (!next) return;
      event.preventDefault();
      if (next !== prefs.corner) moveTo(next);
    },
    [moveTo, prefs.corner],
  );

  useLayoutEffect(() => {
    const from = glideFrom.current;
    const box = boxRef.current;
    glideFrom.current = null;
    if (!from || !box || drag || reducedMotion) return;
    const to = box.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (dx === 0 && dy === 0) return;
    box.style.transition = "none";
    box.style.transform = `translate(${dx}px, ${dy}px)`;
    void box.getBoundingClientRect();
    box.style.transition = "transform var(--dur) var(--ease-out)";
    box.style.transform = "";
    const done = () => {
      box.style.transition = "";
    };
    box.addEventListener("transitionend", done, { once: true });
  }, [prefs.corner, drag, reducedMotion]);

  useEffect(() => () => stopDrag.current?.(), []);

  return {
    corner: prefs.corner,
    open: shownOpen,
    toggleOpen,
    drag,
    boxRef,
    onHandlePointerDown,
    onHandleKeyDown,
  };
}
