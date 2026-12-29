import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { TFunction } from "i18next";
import {
  applyFollowUpWithCatalog,
  buildPortionSwitchedItem,
  buildSuggestionParsedItem,
  confirmAndSaveVoiceMeal,
  resolveAlternativeFoodItem,
  undoSavedVoiceMeal,
} from "./voiceSavePipeline";
import type { FoodMeasurement } from "@/src/utils/voiceMatcher";
import {
  VOICE_PREVIEW_DURATION_MS,
  resolveMealSlotOverrideUpdate,
  type VoiceHiddenCalorieSuggestion,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
  type VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import {
  buildFollowUpParseResult,
  hasMatchedVoiceItems,
  resolveExplicitSelectedMealTime,
  resolveSelectedMealSlotState,
  resolveTimeOverrideState,
} from "./voiceReviewModel";
import { swapVoiceItemCandidate } from "@/src/utils/voiceCandidateSwap";
import type {
  VoiceErrorKind,
  VoiceFlowState,
  VoiceUndoState,
} from "./types";
import type { MealTime } from "@/src/screens/home/types";
import {
  normalizeFoodMealTime,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";

const UNDO_TOAST_MS = 6000;
const UNDONE_TOAST_MS = 2500;

interface UseVoiceReviewActionsOptions {
  items: VoiceParsedItem[];
  setItems: Dispatch<SetStateAction<VoiceParsedItem[]>>;
  parseResult: VoiceParseResult | null;
  spokenText: string;
  flowState: VoiceFlowState;
  language: string;
  targetMealTime?: MealTime;
  preserveTimestampOnExit: boolean;
  onSaved?: () => void;
  isMounted: () => boolean;
  getSubmitPayload: () => {
    date: Date;
    consumedAt: string;
    timezone?: string;
    utcOffsetMinutes?: number;
  };
  resetToNow: () => void;
  t: TFunction;
  setFlowState: Dispatch<SetStateAction<VoiceFlowState>>;
  setErrorKind: Dispatch<SetStateAction<VoiceErrorKind | null>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
  setParseResult: Dispatch<SetStateAction<VoiceParseResult | null>>;
  setEditingTranscript: Dispatch<SetStateAction<boolean>>;
  enterErrorFallback: (kind: VoiceErrorKind, message?: string) => void;
}

type VoiceItemActionOptions = Pick<
  UseVoiceReviewActionsOptions,
  | "items"
  | "setItems"
  | "parseResult"
  | "spokenText"
  | "language"
  | "isMounted"
  | "setFlowState"
  | "setErrorKind"
  | "setErrorMessage"
  | "setParseResult"
>;

const patchVoiceItem = (
  items: VoiceParsedItem[],
  index: number,
  patch: Partial<VoiceParsedItem>,
): VoiceParsedItem[] =>
  items.map((item, idx) => (idx === index ? { ...item, ...patch } : item));

const useVoiceItemPatchActions = ({
  setItems,
}: Pick<VoiceItemActionOptions, "setItems">) => {
  const updateItemQuantity = useCallback(
    (index: number, quantity: number) => {
      setItems((prev) =>
        patchVoiceItem(prev, index, {
          quantity,
          is_default_quantity: false,
          needs_verification: false,
        }),
      );
    },
    [setItems],
  );

  const switchItemPortion = useCallback(
    (index: number, measurement: FoodMeasurement) => {
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === index ? buildPortionSwitchedItem(item, measurement) : item,
        ),
      );
    },
    [setItems],
  );

  const updateItemMealSlot = useCallback(
    (index: number, mealSlot: FoodMealTime) => {
      const normalized = normalizeFoodMealTime(mealSlot);
      setItems((prev) =>
        patchVoiceItem(prev, index, {
          meal_slot: normalized,
          is_meal_slot_manual: true,
        }),
      );
    },
    [setItems],
  );

  const removeItem = useCallback(
    (index: number) => {
      setItems((prev) => prev.filter((_, idx) => idx !== index));
    },
    [setItems],
  );

  return { updateItemQuantity, switchItemPortion, updateItemMealSlot, removeItem };
};

const useVoiceItemSelectionActions = ({
  language,
  setItems,
  setParseResult,
  setFlowState,
  setErrorKind,
  setErrorMessage,
}: Pick<
  VoiceItemActionOptions,
  "language" | "setItems" | "setParseResult" | "setFlowState" | "setErrorKind" | "setErrorMessage"
>) => {
  const selectAlternative = useCallback(
    (index: number, alternative: VoiceParsedAlternative) => {
      const resolvedFood = resolveAlternativeFoodItem(alternative, language);
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === index ? swapVoiceItemCandidate(item, resolvedFood) : item,
        ),
      );
      setErrorKind(null);
      setErrorMessage(null);
      setFlowState("review_cards");
    },
    [language, setErrorKind, setErrorMessage, setFlowState, setItems],
  );

  const addCompanionSuggestion = useCallback(
    (suggestion: VoiceHiddenCalorieSuggestion) => {
      const nextItem = buildSuggestionParsedItem(suggestion);
      setItems((prev) => [...prev, nextItem]);
      setParseResult((prev) => {
        if (!prev?.hidden_suggestions) return prev;
        return {
          ...prev,
          hidden_suggestions: prev.hidden_suggestions.filter(
            (s) => s.id !== suggestion.id,
          ),
        };
      });
    },
    [setItems, setParseResult],
  );

  return { selectAlternative, addCompanionSuggestion };
};

const useVoiceItemActions = ({
  items,
  parseResult,
  spokenText,
  language,
  isMounted,
  ...setters
}: VoiceItemActionOptions) => {
  const patchActions = useVoiceItemPatchActions(setters);
  const selectionActions = useVoiceItemSelectionActions({ language, ...setters });
  return {
    ...patchActions,
    ...selectionActions,
    items,
    parseResult,
    spokenText,
    language,
    isMounted,
  };
};
type VoiceSaveActionOptions = Omit<
  UseVoiceReviewActionsOptions,
  "language" | "setErrorKind" | "setErrorMessage"
>;

const useVoiceMealSlotOverride = ({
  flowState,
  targetMealTime,
  detectedMealTime,
  getSubmitPayload,
}: {
  flowState: VoiceFlowState;
  targetMealTime?: MealTime;
  detectedMealTime?: string;
  getSubmitPayload: UseVoiceReviewActionsOptions["getSubmitPayload"];
}) => {
  const [overrideMealState, setOverrideMealState] = useState<{
    slot: FoodMealTime;
    sourceDetected?: string;
  } | null>(null);
  const effectiveOverrideMeal = flowState === "idle" ? null : overrideMealState;
  const resolvedMealSlotState = useMemo(
    () =>
      resolveSelectedMealSlotState({
        effectiveOverrideMeal,
        targetMealTime,
        detectedMealTime,
        submitDate: getSubmitPayload().date,
      }),
    [detectedMealTime, effectiveOverrideMeal, getSubmitPayload, targetMealTime],
  );
  const selectedMealTime = normalizeFoodMealTime(
    resolvedMealSlotState.slotId,
  ) as FoodMealTime;
  const setSelectedMealTime = useCallback(
    (mealTime: FoodMealTime) => {
      setOverrideMealState({
        slot: normalizeFoodMealTime(mealTime),
        sourceDetected: detectedMealTime,
      });
    },
    [detectedMealTime],
  );
  const explicitSelectedMealTime = useMemo<FoodMealTime | undefined>(
    () =>
      resolveExplicitSelectedMealTime({
        effectiveOverrideMeal,
        selectedMealTime,
        targetMealTime,
        detectedMealTime,
      }),
    [detectedMealTime, effectiveOverrideMeal, selectedMealTime, targetMealTime],
  );
  return {
    selectedMealTime,
    explicitSelectedMealTime,
    setSelectedMealTime,
    setOverrideMealState,
  };
};

const useVoiceTimeOverride = ({
  flowState,
  detectedTimeLabel,
}: {
  flowState: VoiceFlowState;
  detectedTimeLabel?: string;
}) => {
  const [overrideTimeState, setOverrideTimeState] = useState<{
    time: string;
    sourceDetected?: string;
  } | null>(null);
  const effectiveOverrideTime = flowState === "idle" ? null : overrideTimeState;
  const resolvedTimeState = useMemo(
    () => resolveTimeOverrideState({ effectiveOverrideTime, detectedTimeLabel }),
    [detectedTimeLabel, effectiveOverrideTime],
  );
  const setManualTimeOverride = useCallback(
    (timeLabel: string | undefined) => {
      setOverrideTimeState(
        timeLabel ? { time: timeLabel, sourceDetected: detectedTimeLabel } : null,
      );
    },
    [detectedTimeLabel],
  );
  return { resolvedTimeState, setOverrideTimeState, setManualTimeOverride };
};

const useVoiceUndoNotification = ({
  isMounted,
}: Pick<UseVoiceReviewActionsOptions, "isMounted">) => {
  const [undoState, setUndoState] = useState<VoiceUndoState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearUndoTimer = useCallback(() => {
    if (!undoTimerRef.current) return;
    clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;
  }, []);
  const scheduleUndoDismiss = useCallback(
    (delayMs: number) => {
      clearUndoTimer();
      undoTimerRef.current = setTimeout(() => {
        if (isMounted()) setUndoState(null);
      }, delayMs);
    },
    [clearUndoTimer, isMounted],
  );
  useEffect(() => () => clearUndoTimer(), [clearUndoTimer]);
  return { undoState, setUndoState, clearUndoTimer, scheduleUndoDismiss };
};

type ConfirmSaveOutcome =
  | { status: "busy" }
  | { status: "no_matches" }
  | {
      status: "done";
      result: Awaited<ReturnType<typeof confirmAndSaveVoiceMeal>>;
    };

const executeVoiceMealSave = async ({
  saveLockRef,
  items,
  targetMealTime,
  selectedMealTime,
  getSubmitPayload,
  setIsSaving,
  isMounted,
  t,
}: {
  saveLockRef: React.MutableRefObject<boolean>;
  items: VoiceParsedItem[];
  targetMealTime?: MealTime;
  selectedMealTime?: FoodMealTime;
  getSubmitPayload: UseVoiceReviewActionsOptions["getSubmitPayload"];
  setIsSaving: (saving: boolean) => void;
  isMounted: () => boolean;
  t: TFunction;
}): Promise<ConfirmSaveOutcome> => {
  if (saveLockRef.current) return { status: "busy" };
  if (!hasMatchedVoiceItems(items)) return { status: "no_matches" };
  saveLockRef.current = true;
  setIsSaving(true);
  try {
    const result = await confirmAndSaveVoiceMeal({
      items,
      targetMealTime,
      selectedMealTime,
      payload: getSubmitPayload(),
      fallbackErrorMessage: t("voice.saveError"),
    });
    return { status: "done", result };
  } finally {
    saveLockRef.current = false;
    if (isMounted()) setIsSaving(false);
  }
};

interface VoiceConfirmSaveOptions {
  items: VoiceParsedItem[];
  targetMealTime?: MealTime;
  selectedMealTime?: FoodMealTime;
  getSubmitPayload: UseVoiceReviewActionsOptions["getSubmitPayload"];
  t: TFunction;
  isMounted: () => boolean;
  enterErrorFallback: UseVoiceReviewActionsOptions["enterErrorFallback"];
  preserveTimestampOnExit: boolean;
  resetToNow: () => void;
  onSaved?: () => void;
  setUndoState: Dispatch<SetStateAction<VoiceUndoState | null>>;
  scheduleUndoDismiss: (delayMs: number) => void;
  setOverrideMealState: Dispatch<
    SetStateAction<{ slot: FoodMealTime; sourceDetected?: string } | null>
  >;
  setOverrideTimeState: Dispatch<
    SetStateAction<{ time: string; sourceDetected?: string } | null>
  >;
  setFlowState: Dispatch<SetStateAction<VoiceFlowState>>;
  setParseResult: Dispatch<SetStateAction<VoiceParseResult | null>>;
  setItems: Dispatch<SetStateAction<VoiceParsedItem[]>>;
  setEditingTranscript: Dispatch<SetStateAction<boolean>>;
}

const useVoiceConfirmSave = (options: VoiceConfirmSaveOptions) => {
  const {
    items, targetMealTime, selectedMealTime, getSubmitPayload, t, isMounted,
    enterErrorFallback, preserveTimestampOnExit, resetToNow, onSaved,
    setUndoState, scheduleUndoDismiss, setOverrideMealState,
    setOverrideTimeState, setFlowState, setParseResult, setItems,
    setEditingTranscript,
  } = options;
  const [isSaving, setIsSaving] = useState(false);
  const saveLockRef = useRef(false);

  useEffect(
    () => () => {
      saveLockRef.current = false;
    },
    [],
  );

  const handleConfirmSave = useCallback(async () => {
    const outcome = await executeVoiceMealSave({
      saveLockRef, items, targetMealTime, selectedMealTime, getSubmitPayload,
      setIsSaving, isMounted, t,
    });
    if (outcome.status === "busy") return;
    if (outcome.status === "no_matches") {
      enterErrorFallback("no_matches");
      return;
    }
    if (!isMounted()) return;
    const { result } = outcome;
    if (!result.ok) {
      enterErrorFallback(result.kind, result.message);
      return;
    }
    if (!preserveTimestampOnExit) resetToNow();
    onSaved?.();
    if (result.insertedId) {
      setUndoState({
        mealId: result.insertedId,
        itemCount: result.itemCount,
        status: "saved",
      });
      scheduleUndoDismiss(UNDO_TOAST_MS);
    }
    setOverrideMealState(null);
    setOverrideTimeState(null);
    setFlowState("idle");
    setParseResult(null);
    setItems([]);
    setEditingTranscript(false);
  }, [
    enterErrorFallback, getSubmitPayload, isMounted, items, onSaved,
    preserveTimestampOnExit, resetToNow, scheduleUndoDismiss,
    selectedMealTime, setEditingTranscript, setFlowState, setItems,
    setOverrideMealState, setOverrideTimeState, setParseResult, setUndoState,
    t, targetMealTime,
  ]);
  return { isSaving, handleConfirmSave };
};

const useVoiceUndoActions = ({
  undoState,
  setUndoState,
  clearUndoTimer,
  scheduleUndoDismiss,
  isMounted,
}: {
  undoState: VoiceUndoState | null;
  setUndoState: Dispatch<SetStateAction<VoiceUndoState | null>>;
  clearUndoTimer: () => void;
  scheduleUndoDismiss: (delayMs: number) => void;
  isMounted: () => boolean;
}) => {
  const handleUndoSave = useCallback(async () => {
    if (!undoState || undoState.status !== "saved") return;
    clearUndoTimer();
    const ok = await undoSavedVoiceMeal(undoState.mealId);
    if (!isMounted()) return;
    if (!ok) {
      setUndoState(null);
      return;
    }
    setUndoState({
      mealId: undoState.mealId,
      itemCount: undoState.itemCount,
      status: "undone",
    });
    scheduleUndoDismiss(UNDONE_TOAST_MS);
  }, [clearUndoTimer, isMounted, scheduleUndoDismiss, undoState, setUndoState]);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setUndoState(null);
  }, [clearUndoTimer, setUndoState]);

  return { handleUndoSave, dismissUndo };
};

const useVoiceSaveActions = (options: VoiceSaveActionOptions) => {
  const {
    items, setItems, parseResult, spokenText, flowState, targetMealTime,
    preserveTimestampOnExit, onSaved, isMounted, getSubmitPayload, resetToNow,
    t, setFlowState, setParseResult, setEditingTranscript, enterErrorFallback,
  } = options;
  const detectedMealTime = parseResult?.detected_meal_time;
  const detectedTimeLabel =
    parseResult?.detected_time_label ?? parseResult?.detected_time_of_day;
  const mealSlot = useVoiceMealSlotOverride({
    flowState, targetMealTime, detectedMealTime, getSubmitPayload,
  });
  const timeOverride = useVoiceTimeOverride({ flowState, detectedTimeLabel });
  const undo = useVoiceUndoNotification({ isMounted });
  const save = useVoiceConfirmSave({
    items, targetMealTime, selectedMealTime: mealSlot.explicitSelectedMealTime,
    getSubmitPayload, t, isMounted, enterErrorFallback,
    preserveTimestampOnExit, resetToNow, onSaved,
    setUndoState: undo.setUndoState,
    scheduleUndoDismiss: undo.scheduleUndoDismiss,
    setOverrideMealState: mealSlot.setOverrideMealState,
    setOverrideTimeState: timeOverride.setOverrideTimeState,
    setFlowState, setParseResult, setItems, setEditingTranscript,
  });
  const undoActions = useVoiceUndoActions({
    undoState: undo.undoState,
    setUndoState: undo.setUndoState,
    clearUndoTimer: undo.clearUndoTimer,
    scheduleUndoDismiss: undo.scheduleUndoDismiss,
    isMounted,
  });
  return {
    isSaving: save.isSaving,
    undoState: undo.undoState,
    selectedMealTime: mealSlot.selectedMealTime,
    setSelectedMealTime: mealSlot.setSelectedMealTime,
    detectedTimeLabel: timeOverride.resolvedTimeState.time,
    setManualTimeOverride: timeOverride.setManualTimeOverride,
    handleConfirmSave: save.handleConfirmSave,
    handleUndoSave: undoActions.handleUndoSave,
    dismissUndo: undoActions.dismissUndo,
    spokenText,
  };
};
export const useVoiceReviewActions = (options: UseVoiceReviewActionsOptions) => {
  const itemActions = useVoiceItemActions(options);
  const saveActions = useVoiceSaveActions(options);

  const applyFollowUpCommand = useCallback(
    async (commandText: string): Promise<boolean> => {
      const trimmed = commandText.trim();
      if (!trimmed) return false;
      const result = await applyFollowUpWithCatalog(
        trimmed,
        options.items,
        options.language,
      );
      if (!options.isMounted()) return false;
      if (result.detectedMealTime && !options.targetMealTime) {
        const updatedSlot = resolveMealSlotOverrideUpdate({
          currentSlotId: saveActions.selectedMealTime,
          isManuallyOverridden: false,
          nextDetectedSlotId: result.detectedMealTime,
        });
        saveActions.setSelectedMealTime(
          normalizeFoodMealTime(updatedSlot.slotId),
        );
      }
      if (result.action === "none") return false;
      options.setItems(result.items);
      options.setParseResult((prev) =>
        buildFollowUpParseResult({
          previous: prev,
          fallbackTranscript: options.spokenText || trimmed,
          items: result.items,
          hiddenSuggestions: result.hiddenSuggestions,
          previewDurationMs: VOICE_PREVIEW_DURATION_MS,
        }),
      );
      return true;
    },
    [options, saveActions],
  );

  return {
    updateItemQuantity: itemActions.updateItemQuantity,
    switchItemPortion: itemActions.switchItemPortion,
    selectAlternative: itemActions.selectAlternative,
    updateItemMealSlot: itemActions.updateItemMealSlot,
    addCompanionSuggestion: itemActions.addCompanionSuggestion,
    removeItem: itemActions.removeItem,
    applyFollowUpCommand,
    isSaving: saveActions.isSaving,
    undoState: saveActions.undoState,
    selectedMealTime: saveActions.selectedMealTime,
    setSelectedMealTime: saveActions.setSelectedMealTime,
    detectedTimeLabel: saveActions.detectedTimeLabel,
    setManualTimeOverride: saveActions.setManualTimeOverride,
    handleConfirmSave: saveActions.handleConfirmSave,
    handleUndoSave: saveActions.handleUndoSave,
    dismissUndo: saveActions.dismissUndo,
  };
};
