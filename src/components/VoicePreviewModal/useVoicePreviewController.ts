import { useEffect, useState } from "react";
import {
  IdempotencyLedger,
  RequestLifecycleGuard,
} from "@/src/components/shared/asyncGuards";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import type { VoiceParsedItem, VoiceParseResult } from "@/src/utils/voiceMealParser";
import {
  bindVoicePreviewSession,
  buildVoiceSyncKey,
  resolveIsDirty,
} from "./voicePreviewControllerHelpers";
import {
  useVoiceDraftHistory,
  useVoicePreviewDerived,
  useVoicePreviewVisibility,
} from "./useVoicePreviewState";
import { useVoicePreviewActions } from "./useVoicePreviewActions";

export interface UseVoicePreviewControllerArgs {
  visible: boolean;
  spokenText: string;
  editingTranscript: boolean;
  isSaving: boolean;
  parseResult: VoiceParseResult | null;
  items: VoiceParsedItem[];
  onCancel: () => void;
  onReparseTranscript: (text: string) => void;
  onConfirmSave: () => void;
}

export function useVoicePreviewController({
  visible,
  spokenText,
  editingTranscript,
  isSaving,
  parseResult,
  items,
  onCancel,
  onReparseTranscript,
  onConfirmSave,
}: UseVoicePreviewControllerArgs) {
  const advancedEnabled = getFeatureFlag("voicePreviewAdvancedEnabled");
  const syncKey = buildVoiceSyncKey({ visible, spokenText, editingTranscript });
  const openEpoch = useVoicePreviewVisibility(visible);
  const draft = useVoiceDraftHistory({ syncKey, spokenText });
  const isDirty = resolveIsDirty({
    editingTranscript,
    draftTranscript: draft.draftTranscript,
    spokenText,
  });
  const [guard] = useState(() => new RequestLifecycleGuard("voice"));
  const [ledger] = useState(() => new IdempotencyLedger(1_500));
  const actions = useVoicePreviewActions({
    isSaving,
    advancedEnabled,
    isDirty,
    confirmDiscardOpen: draft.confirmDiscardOpen,
    setConfirmDiscardOpen: draft.setConfirmDiscardOpen,
    draftTranscript: draft.draftTranscript,
    setValidationError: draft.setValidationError,
    guard,
    ledger,
    spokenText,
    items,
    onCancel,
    onReparseTranscript,
    onConfirmSave,
  });

  useEffect(
    () => bindVoicePreviewSession({ visible, guard, ledger, handleCancelRequest: actions.handleCancelRequest }),
    [actions.handleCancelRequest, guard, ledger, visible],
  );

  const derived = useVoicePreviewDerived({ parseResult, items });

  return {
    advancedEnabled,
    openEpoch,
    draftTranscript: draft.draftTranscript,
    setDraftTranscript: draft.setDraftTranscript,
    canUndo: advancedEnabled && draft.pastLength > 0,
    canRedo: advancedEnabled && draft.futureLength > 0,
    undoDraft: draft.undoDraft,
    redoDraft: draft.redoDraft,
    validationError: draft.validationError,
    confirmDiscardOpen: draft.confirmDiscardOpen,
    dismissDiscardPrompt: actions.dismissDiscardPrompt,
    confirmDiscardAndClose: actions.confirmDiscardAndClose,
    handleCancelRequest: actions.handleCancelRequest,
    handleReparse: actions.handleReparse,
    handleConfirmSave: actions.handleConfirmSave,
    matchedCount: derived.matchedCount,
    totals: derived.totals,
    unmatchedSegments: derived.unmatchedSegments,
    allAlternatives: derived.allAlternatives,
  };
}
