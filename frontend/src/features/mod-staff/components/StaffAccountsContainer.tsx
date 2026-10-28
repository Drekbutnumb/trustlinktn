"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createStaffAccount,
  listStaffAccounts,
  patchStaffAccount,
  setStaffAccountPassword,
  toApiError,
  useMe,
  type StaffAccountInfo,
} from "@/lib/api";

import type { StaffCreateForm, StaffRole, StaffStatus } from "../data";
import type { CreateState } from "./CreateForm";
import { StaffAccountsScreen } from "./StaffAccountsScreen";

interface RowsState {
  busyId: string | null;
  error: { id: string; code: string } | null;
}

export function StaffAccountsContainer() {
  const { me } = useMe();
  const [accounts, setAccounts] = useState<StaffAccountInfo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [create, setCreate] = useState<CreateState>({ busy: false, error: null, created: null });
  const [rows, setRows] = useState<RowsState>({ busyId: null, error: null });

  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    listStaffAccounts().then(
      (list) => {
        if (!alive) return;
        setAccounts(list);
        setLoadError(null);
      },
      (failure) => {
        if (alive) setLoadError(toApiError(failure).code);
      },
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const onCreate = useCallback(async (form: StaffCreateForm) => {
    setCreate({ busy: true, error: null, created: null });
    try {
      const account = await createStaffAccount({
        email: form.email.trim(),
        nickname: form.nickname.trim(),
        display_name: form.display_name.trim(),
        role: form.role,
        password: form.password,
      });
      setAccounts((list) => [account, ...(list ?? [])]);
      setCreate({ busy: false, error: null, created: { account, password: form.password } });
    } catch (failure) {
      setCreate({ busy: false, error: toApiError(failure).code, created: null });
    }
  }, []);

  const act = useCallback(async (id: string, run: () => Promise<StaffAccountInfo | null>) => {
    setRows({ busyId: id, error: null });
    try {
      const updated = await run();
      if (updated) setAccounts((list) => (list ?? []).map((a) => (a.id === id ? updated : a)));
      setRows({ busyId: null, error: null });
    } catch (failure) {
      setRows({ busyId: null, error: { id, code: toApiError(failure).code } });
    }
  }, []);

  return (
    <StaffAccountsScreen
      meId={me?.id ?? null}
      accounts={accounts}
      loadError={loadError}
      onRetry={() => setTick((n) => n + 1)}
      create={{ ...create, open }}
      onOpenCreate={() => {
        setCreate({ busy: false, error: null, created: null });
        setOpen(true);
      }}
      onCloseCreate={() => setOpen(false)}
      onCreate={(form) => void onCreate(form)}
      rows={rows}
      onSetRole={(id, role: StaffRole) => void act(id, () => patchStaffAccount(id, { role }))}
      onSetStatus={(id, status: StaffStatus) =>
        void act(id, () => patchStaffAccount(id, { status }))
      }
      onCodeOff={(id) => void act(id, () => patchStaffAccount(id, { email_code_on: false }))}
      onSetPassword={(id, password) =>
        void act(id, async () => {
          await setStaffAccountPassword(id, password);
          return null;
        })
      }
    />
  );
}
