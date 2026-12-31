import { useMemo } from "react";
import { useModesStore } from "./store";

export { useModeTokens, useModesState } from "./useModeTokens";

export function useModeActions() {
  const switchMode = useModesStore((store) => store.switchMode);
  const setCustomBasePreset = useModesStore((store) => store.setCustomBasePreset);
  const setModeOverride = useModesStore((store) => store.setModeOverride);
  const setCustomProfile = useModesStore((store) => store.setCustomProfile);
  const setModeContextOverride = useModesStore(
    (store) => store.setModeContextOverride,
  );
  const resetActiveMode = useModesStore((store) => store.resetActiveMode);
  const resetAllOverrides = useModesStore((store) => store.resetAllOverrides);
  return useMemo(
    () => ({
      switchMode,
      setCustomBasePreset,
      setModeOverride,
      setCustomProfile,
      setModeContextOverride,
      resetActiveMode,
      resetAllOverrides,
    }),
    [
      switchMode,
      setCustomBasePreset,
      setModeOverride,
      setCustomProfile,
      setModeContextOverride,
      resetActiveMode,
      resetAllOverrides,
    ],
  );
}
