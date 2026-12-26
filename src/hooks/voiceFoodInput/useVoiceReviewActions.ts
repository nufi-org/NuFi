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
  type VoiceHiddenCalorieSuggestion,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
  type VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import type {
  VoiceErrorKind,
  VoiceFlowState,
  VoiceUndoState,
} from "../useVoiceFoodInput";
import type { MealTime } from "@/src/screens/home/types";
import {
  inferMealTimeFromDate,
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

const useVoiceItemActions = ({
  items,
  setItems,
  parseResult,
  spokenText,
  language,
  isMounted,
  setFlowState,
  setErrorKind,
  setErrorMessage,
  setParseResult,
}: VoiceItemActionOptions) => {
  const updateItemQuantity = useCallback(
    (index: number, quantity: number) => {
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                quantity,
                is_default_quantity: false,
                needs_verification: false,
              }
            : item,
        ),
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

  const selectAlternative = useCallback(
    (index: number, alternative: VoiceParsedAlternative) => {
      const resolvedFood = resolveAlternativeFoodItem(alternative, language);
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === index
            ? {
                ...item,
                matched_meal_id: resolvedFood.id,
                matched_food: resolvedFood,
                confidence: Math.max(item.confidence, 0.85),
                needs_verification: item.is_default_quantity,
              }
            : item,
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

  const removeItem = useCallback(
    (index: number) => {
      setItems((prev) => prev.filter((_, idx) => idx !== index));
    },
    [setItems],
  );

  return {
    updateItemQuantity,
    switchItemPortion,
    selectAlternative,
    addCompanionSuggestion,
    removeItem,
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

const useVoiceSaveActions = ({
  items,
  setItems,
  parseResult,
  spokenText,
  flowState,
  targetMealTime,
  preserveTimestampOnExit,
  onSaved,
  isMounted,
  getSubmitPayload,
  resetToNow,
  t,
  setFlowState,
  setParseResult,
  setEditingTranscript,
  enterErrorFallback,
}: VoiceSaveActionOptions) => {
  const [isSaving, setIsSaving] = useState(false);
  const [undoState, setUndoState] = useState<VoiceUndoState | null>(null);
  const [overrideMealTime, setOverrideMealTime] = useState<
    FoodMealTime | undefined
  >(undefined);
  const saveLockRef = useRef(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveOverrideMealTime =
    flowState === "idle" ? undefined : overrideMealTime;

  const detectedMealTime = parseResult?.detected_meal_time;
  const selectedMealTime = useMemo<FoodMealTime>(() => {
    if (effectiveOverrideMealTime) return effectiveOverrideMealTime;
    if (targetMealTime && targetMealTime !== "supplements") {
      return normalizeFoodMealTime(targetMealTime);
    }
    if (detectedMealTime) {
      return normalizeFoodMealTime(detectedMealTime);
    }
    return inferMealTimeFromDate(getSubmitPayload().date);
  }, [detectedMealTime, effectiveOverrideMealTime, getSubmitPayload, targetMealTime]);

  const explicitSelectedMealTime = useMemo<FoodMealTime | undefined>(() => {
    if (effectiveOverrideMealTime) return effectiveOverrideMealTime;
    if (!targetMealTime && detectedMealTime) {
      return normalizeFoodMealTime(detectedMealTime);
    }
    return undefined;
  }, [detectedMealTime, effectiveOverrideMealTime, targetMealTime]);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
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

  const handleConfirmSave = useCallback(async () => {
    if (saveLockRef.current) return;
    const hasMatches = items.some(
      (item) => Boolean(item.matched_meal_id && item.matched_food),
    );
    if (!hasMatches) {
      enterErrorFallback("no_matches");
      return;
    }

    saveLockRef.current = true;
    setIsSaving(true);
    let result: Awaited<ReturnType<typeof confirmAndSaveVoiceMeal>>;
    try {
      result = await confirmAndSaveVoiceMeal({
        items,
        targetMealTime,
        selectedMealTime: explicitSelectedMealTime,
        payload: getSubmitPayload(),
        fallbackErrorMessage: t("voice.saveError"),
      });
    } finally {
      saveLockRef.current = false;
      if (isMounted()) setIsSaving(false);
    }
    if (!isMounted()) return;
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
    setOverrideMealTime(undefined);
    setFlowState("idle");
    setParseResult(null);
    setItems([]);
    setEditingTranscript(false);
  }, [
    enterErrorFallback,
    explicitSelectedMealTime,
    getSubmitPayload,
    isMounted,
    items,
    onSaved,
    preserveTimestampOnExit,
    resetToNow,
    scheduleUndoDismiss,
    setEditingTranscript,
    setFlowState,
    setItems,
    setParseResult,
    t,
    targetMealTime,
  ]);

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
  }, [clearUndoTimer, isMounted, scheduleUndoDismiss, undoState]);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setUndoState(null);
  }, [clearUndoTimer]);

  useEffect(
    () => () => {
      saveLockRef.current = false;
      clearUndoTimer();
    },
    [clearUndoTimer],
  );

  return {
    isSaving,
    undoState,
    selectedMealTime,
    setSelectedMealTime: setOverrideMealTime,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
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
        saveActions.setSelectedMealTime(
          normalizeFoodMealTime(result.detectedMealTime),
        );
      }
      if (result.action === "none") return false;
      options.setItems(result.items);
      options.setParseResult((prev) => {
        const base: VoiceParseResult = prev ?? {
          transcript: options.spokenText || trimmed,
          preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
          items: result.items,
          unmatched_segments: [],
          status: "ready_for_review",
        };
        return {
          ...base,
          items: result.items,
          unmatched_segments: result.items
            .filter((it) => it.matched_meal_id === null)
            .map((it) => it.raw_name),
          hidden_suggestions: result.hiddenSuggestions,
        };
      });
      return true;
    },
    [options, saveActions],
  );

  return {
    updateItemQuantity: itemActions.updateItemQuantity,
    switchItemPortion: itemActions.switchItemPortion,
    selectAlternative: itemActions.selectAlternative,
    addCompanionSuggestion: itemActions.addCompanionSuggestion,
    removeItem: itemActions.removeItem,
    applyFollowUpCommand,
    isSaving: saveActions.isSaving,
    undoState: saveActions.undoState,
    selectedMealTime: saveActions.selectedMealTime,
    setSelectedMealTime: saveActions.setSelectedMealTime,
    handleConfirmSave: saveActions.handleConfirmSave,
    handleUndoSave: saveActions.handleUndoSave,
    dismissUndo: saveActions.dismissUndo,
  };
};
