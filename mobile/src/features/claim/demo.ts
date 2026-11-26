import demoClaim from "./demo-claim.json";

export interface DemoClaim {
  store: string;
  title: string;
  text: string;
  daysAgo: number;
  amount: string;
  type: string | null;
  consent: boolean;
}

export const DEMO_CLAIM: DemoClaim = demoClaim;

export function daysBefore(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - Math.max(0, Math.round(days)));
  return d.toISOString().slice(0, 10);
}
