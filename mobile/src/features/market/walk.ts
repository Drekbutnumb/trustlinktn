let shown: readonly string[] = [];

export const WALK_PARAM = "from";
export const WALK_VALUE = "market";

export function setWalk(ids: readonly string[]): void {
  shown = [...ids];
}

export function walkList(): readonly string[] {
  return shown;
}
