import { useColorScheme } from "nativewind";
import React, { useEffect, useMemo, type ReactNode } from "react";
import { STORAGE_KEYS } from "@/src/storage";
import { useSelectedLanguage } from "@/src/i18n";
import { subscribeAppResume } from "@/src/utils/performance/resumeGuard";
import { ModesContext, type ModesContextValue } from "./context";
import { resolveModeTokens } from "./resolveMode";
import { useModesStore } from "./store";
import type { ModeTokens } from "./types";

const getWebWindow = (): Window | null => {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return null;
  }
  return window;
};

function useModesRuntimeSync() {
  useEffect(() => {
    useModesStore.getState().loadFromStorage();
    const cancelResume = subscribeAppResume(() => {
      useModesStore.getState().syncFromStorage();
    });
    const webWindow = getWebWindow();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.MODES_STATE) {
        useModesStore.getState().syncFromStorage(event.newValue);
      } else if (event.key === null) {
        useModesStore.getState().syncFromStorage();
      }
    };
    webWindow?.addEventListener("storage", handleStorage);
    return () => {
      cancelResume();
      webWindow?.removeEventListener("storage", handleStorage);
    };
  }, []);
}

function syncDocumentModeAttributes(tokens: ModeTokens) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.mode = tokens.modeId;
  root.dataset.modeDensity = tokens.density;
  root.dataset.focusRing = String(tokens.focusRing);
  root.dataset.nonDragAlternatives = String(tokens.nonDragAlternatives);
  root.style.setProperty("--nufi-target-size", `${tokens.targetSize}px`);
  if (tokens.focusRing) {
    root.style.setProperty(
      "--nufi-focus-ring",
      tokens.isDark ? "#34d399" : "#047857",
    );
  } else {
    root.style.removeProperty("--nufi-focus-ring");
  }
  root.style.setProperty(
    "--nufi-scroll-padding",
    `${tokens.surfaces.contentList.listPaddingBottom}px`,
  );
}

export function ModesProvider({ children }: { children: ReactNode }) {
  const language = useSelectedLanguage();
  const { colorScheme } = useColorScheme();
  const state = useModesStore((store) => store.state);
  const isRTL = language.toLowerCase().startsWith("ar");
  const isDark = colorScheme === "dark";
  const tokens = useMemo(
    () => resolveModeTokens(state, { isRTL, isDark }),
    [state, isRTL, isDark],
  );

  useModesRuntimeSync();
  useEffect(() => {
    syncDocumentModeAttributes(tokens);
  }, [tokens]);

  const value = useMemo<ModesContextValue>(
    () => ({ state, tokens, isRTL }),
    [state, tokens, isRTL],
  );

  return (
    <ModesContext.Provider value={value}>{children}</ModesContext.Provider>
  );
}
