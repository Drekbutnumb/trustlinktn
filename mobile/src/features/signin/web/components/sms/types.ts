export interface DemoTarget {
  phone: string | null;
  fillCode: ((code: string) => void) | null;
}

export type OnDemoTarget = (target: DemoTarget) => void;

export type CodeState = "idle" | "checking" | "wrong" | "locked" | "ok";
