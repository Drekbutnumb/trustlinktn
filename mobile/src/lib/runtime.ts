import { isRunningInExpoGo } from "expo";

export function inExpoGo(): boolean {
  return isRunningInExpoGo();
}
