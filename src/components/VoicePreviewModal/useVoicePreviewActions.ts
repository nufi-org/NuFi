import { useCallback } from "react";
import type {
  IdempotencyLedger,
  RequestLifecycleGuard,
} from "@/src/components/shared/asyncGuards";
import type { VoiceParsedItem } from "@/src/utils/voiceMealParser";
import { validateVoiceTranscript } from "./voicePreviewModel";
import {
  buildVoiceSaveIdempotencyKey,
  resolveCancelPlan,
} from "./voicePreviewControllerHelpers";

export const useVoicePreviewActions = ({
  isSaving, advancedEnabled, isDirty, confirmDiscardOpen,
  setConfirmDiscardOpen, draftTranscript, setValidationError,
  guard, ledger, spokenText, items, onCancel, onReparseTranscript, onConfirmSave,
}: {
  isSaving: boolean;
  advancedEnabled: boolean;
  isDirty: boolean;
  confirmDiscardOpen: boolean;
  setConfirmDiscardOpen: (open: boolean) => void;
  draftTranscript: string;
  setValidationError: (error: "empty" | "too_long" | null) => void;
  guard: RequestLifecycleGuard;
  ledger: IdempotencyLedger;
  spokenText: string;
  items: VoiceParsedItem[];
  onCancel: () => void;
  onReparseTranscript: (text: string) => void;
  onConfirmSave: () => void;
}) => {
  const handleCancelRequest = useCallback(() => {
    const plan = resolveCancelPlan({ isSaving, advancedEnabled, isDirty, confirmDiscardOpen });
    if (plan === "ignore") return;
    if (plan === "prompt") { setConfirmDiscardOpen(true); return; }
    setConfirmDiscardOpen(false);
    guard.abortActive();
    onCancel();
  }, [advancedEnabled, confirmDiscardOpen, guard, isDirty, isSaving, onCancel, setConfirmDiscardOpen]);

  const handleReparse = useCallback(() => {
    const check = validateVoiceTranscript(draftTranscript);
    if (!check.ok) { setValidationError(check.reason ?? "empty"); return; }
    const token = guard.begin();
    setValidationError(null);
    setConfirmDiscardOpen(false);
    onReparseTranscript(check.trimmed);
    void token;
  }, [draftTranscript, guard, onReparseTranscript, setConfirmDiscardOpen, setValidationError]);

  const handleConfirmSave = useCallback(() => {
    if (isSaving) return;
    const key = buildVoiceSaveIdempotencyKey(spokenText, items);
    if (!ledger.claim(key)) return;
    try { onConfirmSave(); } finally { ledger.complete(key); }
  }, [isSaving, items, ledger, onConfirmSave, spokenText]);

  const dismissDiscardPrompt = useCallback(() => setConfirmDiscardOpen(false), [setConfirmDiscardOpen]);
  const confirmDiscardAndClose = useCallback(() => {
    setConfirmDiscardOpen(false);
    guard.abortActive();
    onCancel();
  }, [guard, onCancel, setConfirmDiscardOpen]);

  return {
    handleCancelRequest, handleReparse, handleConfirmSave,
    dismissDiscardPrompt, confirmDiscardAndClose,
  };
};
