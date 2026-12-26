import { useEffect } from "react";
import { create } from "zustand";

export interface LeaveWarning {
  title: string;
  message: string;
  hint?: string;
  confirmLabel: string;
}

/** Something on screen that the navigation must not leave without asking. */
export const useLeaveWarningStore = create<{ warning: LeaveWarning | null }>(() => ({ warning: null }));

/** Registers `warning` while it is set. Pass a constant, so it is not registered anew on every render. */
export function useLeaveWarning(warning: LeaveWarning | null): void {
  useEffect(() => {
    if (!warning) return;
    useLeaveWarningStore.setState({ warning });
    return () => useLeaveWarningStore.setState({ warning: null });
  }, [warning]);
}
