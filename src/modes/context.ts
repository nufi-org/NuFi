import { createContext } from "react";
import type { ModeTokens, PersistedModesState } from "./types";

export interface ModesContextValue {
  state: PersistedModesState;
  tokens: ModeTokens;
  isRTL: boolean;
}

export const ModesContext = createContext<ModesContextValue | null>(null);
