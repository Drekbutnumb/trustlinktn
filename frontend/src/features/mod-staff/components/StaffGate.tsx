"use client";

import { NoAccess } from "@/features/staff-console";
import { useMe } from "@/lib/api";

import { StaffAccountsContainer } from "./StaffAccountsContainer";

export function StaffGate() {
  const { me } = useMe();
  if (!me) return null;
  if (me.role !== "admin") return <NoAccess />;
  return <StaffAccountsContainer />;
}
