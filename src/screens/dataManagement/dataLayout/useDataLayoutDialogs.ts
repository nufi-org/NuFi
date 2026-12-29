import { useCallback } from "react";
import type { DialogState } from "./helpers";

type SetDialog = (value: DialogState) => void;

export function useDataLayoutDialogs(setDialog: SetDialog) {
  const closeDialog = useCallback(() => setDialog(null), [setDialog]);
  const openScreenReset = useCallback(
    (option: { id: string; titleKey: string }) => {
      setDialog({
        kind: "screenLayout",
        screenId: option.id,
        titleKey: option.titleKey,
      });
    },
    [setDialog],
  );
  const openGlobalReset = useCallback(
    () => setDialog({ kind: "globalLayout" }),
    [setDialog],
  );
  const openPreferencesReset = useCallback(
    () => setDialog({ kind: "preferences" }),
    [setDialog],
  );
  const openFoodLog = useCallback(
    () => setDialog({ kind: "foodLog" }),
    [setDialog],
  );
  const openHistory = useCallback(
    () => setDialog({ kind: "history" }),
    [setDialog],
  );
  const openWeightLog = useCallback(
    () => setDialog({ kind: "weightLog" }),
    [setDialog],
  );
  const openLab = useCallback(() => setDialog({ kind: "lab" }), [setDialog]);
  const openVault = useCallback(() => setDialog({ kind: "vault" }), [setDialog]);
  const openPurgeVault = useCallback(
    () => setDialog({ kind: "purgeVault" }),
    [setDialog],
  );
  const openAllEntries = useCallback(
    () => setDialog({ kind: "allEntries" }),
    [setDialog],
  );
  const openFactoryReset = useCallback(
    () => setDialog({ kind: "factory" }),
    [setDialog],
  );
  return {
    closeDialog,
    openScreenReset,
    openGlobalReset,
    openPreferencesReset,
    openFoodLog,
    openHistory,
    openWeightLog,
    openLab,
    openVault,
    openPurgeVault,
    openAllEntries,
    openFactoryReset,
  };
}
