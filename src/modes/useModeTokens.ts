import { useContext, useMemo } from "react";
import { I18nManager } from "react-native";
import { ModesContext } from "./context";
import { createDefaultModesState } from "./presets";
import { resolveModeTokens } from "./resolveMode";
import type { ModeTokens, PersistedModesState } from "./types";

const FALLBACK_STATE = createDefaultModesState("1970-01-01T00:00:00.000Z");

export function useModesState(): PersistedModesState {
  const context = useContext(ModesContext);
  return context?.state ?? FALLBACK_STATE;
}

export function useModeTokens(): ModeTokens {
  const context = useContext(ModesContext);
  const isRTL = context?.isRTL ?? I18nManager.isRTL;
  const isDark = context?.tokens.isDark ?? false;
  return useMemo(
    () =>
      context?.tokens ?? resolveModeTokens(FALLBACK_STATE, { isRTL, isDark }),
    [context?.tokens, isRTL, isDark],
  );
}
