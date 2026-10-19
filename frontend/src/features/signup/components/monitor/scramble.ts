export const SCRAMBLE_PLACEHOLDER = "···· ···· ···· ···· ···· ····";

const GROUPS = 6;
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

export function scramble(digits: string): string {
  if (!digits) return SCRAMBLE_PLACEHOLDER;
  const groups: string[] = [];
  for (let k = 0; k < GROUPS; k += 1) {
    let h = FNV_OFFSET ^ (k * FNV_PRIME);
    const source = `tl:${k}:${digits}`;
    for (let i = 0; i < source.length; i += 1) {
      h ^= source.charCodeAt(i);
      h = Math.imul(h, FNV_PRIME) >>> 0;
    }
    groups.push((h >>> 16).toString(16).padStart(4, "0"));
  }
  return groups.join(" ");
}
