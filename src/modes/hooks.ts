import { useMemo } from "react";
import { useModesStore } from "./store";

export { useModeTokens, useModesState } from "./useModeTokens";

export function useModeActions() {
  const switchMode = useModesStore((store) => store.switchMode);
  const setCustomBasePreset = useModesStore((store) => store.setCustomBasePreset);
  const setModeOverride = useModesStore((store) => store.setModeOverride);
  const setCustomProfile = useModesStore((store) => store.setCustomProfile);
  const resetActiveMode = useModesStore((store) => store.resetActiveMode);
  const resetAllOverrides = useModesStore((store) => store.resetAllOverrides);
  return useMemo(
    () => ({
      switchMode,
      setCustomBasePreset,
      setModeOverride,
      setCustomProfile,
      resetActiveMode,
      resetAllOverrides,
    }),
    [
      switchMode,
      setCustomBasePreset,
      setModeOverride,
      setCustomProfile,
      resetActiveMode,
      resetAllOverrides,
    ],
  );
}
