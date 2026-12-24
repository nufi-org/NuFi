import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { TFunction } from "i18next";
import {
  confirmAndSaveVoiceMeal,
  resolveAlternativeFoodItem,
  undoSavedVoiceMeal,
} from "./voiceSavePipeline";
import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
} from "@/src/utils/voiceMealParser";
import type {
  VoiceErrorKind,
  VoiceFlowState,
  VoiceUndoState,
} from "../useVoiceFoodInput";
import type { MealTime } from "@/src/screens/home/types";

const UNDO_TOAST_MS = 6000;
const UNDONE_TOAST_MS = 2500;

interface UseVoiceReviewActionsOptions {
  items: VoiceParsedItem[];
  setItems: Dispatch<SetStateAction<VoiceParsedItem[]>>;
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
  | "setItems"
  | "language"
  | "setFlowState"
  | "setErrorKind"
  | "setErrorMessage"
>;

const useVoiceItemActions = ({
  setItems,
  language,
  setFlowState,
  setErrorKind,
  setErrorMessage,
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

  const removeItem = useCallback(
    (index: number) => {
      setItems((prev) => prev.filter((_, idx) => idx !== index));
    },
    [setItems],
  );

  return { updateItemQuantity, selectAlternative, removeItem };
};

type VoiceSaveActionOptions = Omit<
  UseVoiceReviewActionsOptions,
  "language" | "setErrorKind" | "setErrorMessage"
>;

const useVoiceSaveActions = ({
  items,
  setItems,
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
  const saveLockRef = useRef(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    setFlowState("idle");
    setParseResult(null);
    setItems([]);
    setEditingTranscript(false);
  }, [
    enterErrorFallback,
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
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
  };
};

export const useVoiceReviewActions = (options: UseVoiceReviewActionsOptions) => {
  const itemActions = useVoiceItemActions(options);
  const saveActions = useVoiceSaveActions(options);
  return { ...itemActions, ...saveActions };
};
