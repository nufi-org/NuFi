import type { SupplementEntryViewState } from "./SupplementEntrySection";

export interface SupplementSectionProps {
  state: SupplementEntryViewState;
  isDark: boolean;
  compactMinH?: number;
  isSaving?: boolean;
  saveErrorMessage?: string | null;
}
