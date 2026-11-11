"use client";

import { useEffect } from "react";

import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

export function SignedInRedirect() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed_in") router.replace(ROUTES.home);
  }, [status, router]);

  return null;
}
