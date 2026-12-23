import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useTranslation } from "react-i18next";

import { getInstalledEmbeddedData } from "@/src/utils/addonManager";
import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { FoodItem } from "@/src/utils/voiceMatcher";
import {
  VOICE_PREVIEW_DURATION_MS,
  VoiceParsedAlternative,
  VoiceParsedItem,
  VoiceParseResult,
  computeVoiceItemMultiplier,
  parseVoiceMealTranscript,
} from "@/src/utils/voiceMealParser";
import { deleteMealById, insertMeal } from "@/src/utils/services";
import { _queryClient } from "@/src/query/QueryProvider";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { MealTime } from "@/src/screens/home/types";
import { resolveVoiceMealTime } from "@/src/screens/addMeal/selectionUtils";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";

export type VoiceFlowState =
  | "idle"
  | "listening"
  | "transcript_preview"
  | "review_cards"
  | "error_fallback";

export type VoiceErrorKind =
  | "permission_denied"
  | "https_required"
  | "no_mic_found"
  | "network"
  | "no_speech"
  | "recording_error"
  | "no_matches"
  | "save_error";

export interface VoiceUndoState {
  mealId: string;
  itemCount: number;
  status: "saved" | "undone";
}

type WebSpeechRecognitionResultEvent = {
  results: ArrayLike<
    ArrayLike<{ transcript?: string } | undefined> | undefined
  >;
};

type WebSpeechRecognitionErrorEvent = {
  error?: string;
};

type WebSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: WebSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: WebSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type WebSpeechRecognitionCtor = new () => WebSpeechRecognition;

type LegacyNavigator = Navigator & {
  getUserMedia?: (
    constraints: MediaStreamConstraints,
    successCallback: (stream: MediaStream) => void,
    errorCallback: (error: unknown) => void,
  ) => void;
  webkitGetUserMedia?: LegacyNavigator["getUserMedia"];
  mozGetUserMedia?: LegacyNavigator["getUserMedia"];
  msGetUserMedia?: LegacyNavigator["getUserMedia"];
};

type SpeechWindow = Window & {
  SpeechRecognition?: WebSpeechRecognitionCtor;
  webkitSpeechRecognition?: WebSpeechRecognitionCtor;
};

const WEB_SILENCE_MS = 2500;
const UNDO_TOAST_MS = 6000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getFiniteNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export interface UseVoiceFoodInputOptions {
  enabled?: boolean;
  /** Optional explicit meal slot (e.g. lunch, dinner, snack) when used on a meal-specific screen */
  targetMealTime?: MealTime;
  /** Keep the screen's active EntryTimestampContext day/time intact after voice cancel/save */
  preserveTimestampOnExit?: boolean;
  /** Optional callback fired after a voice meal entry is saved successfully */
  onSaved?: () => void;
  /** Optional custom handler for "Search / Manual select" fallback */
  onManualSearch?: () => void;
}

export const useVoiceFoodInput = ({
  enabled = true,
  targetMealTime,
  preserveTimestampOnExit = false,
  onSaved,
  onManualSearch,
}: UseVoiceFoodInputOptions = {}) => {
  const { t, i18n } = useTranslation();
  const { getSubmitPayload, resetToNow } = useEntryTimestamp();

  const [flowState, setFlowState] = useState<VoiceFlowState>("idle");
  const [spokenText, setSpokenText] = useState("");
  const [parseResult, setParseResult] = useState<VoiceParseResult | null>(null);
  const [items, setItems] = useState<VoiceParsedItem[]>([]);
  const [errorKind, setErrorKind] = useState<VoiceErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [undoState, setUndoState] = useState<VoiceUndoState | null>(null);

  const isListeningRef = useRef(false);
  const spokenTextRef = useRef("");
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const parseRequestIdRef = useRef(0);
  const pendingParsedRef = useRef<VoiceParseResult | null>(null);
  const isMountedRef = useRef(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const webRecognitionRef = useRef<WebSpeechRecognition | null>(null);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const cleanupWebCapture = useCallback(() => {
    clearSilenceTimer();
    if (webRecognitionRef.current) {
      try {
        webRecognitionRef.current.stop();
      } catch {}
      webRecognitionRef.current = null;
    }

    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      mediaRecorderRef.current = null;
    }

    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {}
      mediaStreamRef.current = null;
    }
  }, [clearSilenceTimer]);

  const getBaseFoods = useCallback(
    (): FoodItem[] =>
      FOOD_CATALOG.map((food) => ({
        id: food.id,
        name: localizeFoodDisplayName(food, i18n.language),
        name_en: food.name_en ?? food.name,
        name_ar: food.name_ar ?? food.name,
        calories: food.energy,
        protein: food.protein,
        carbs: food.carbohydrate,
        fat: food.fat,
      })),
    [i18n.language],
  );

  const getAddonFoods = useCallback(async (): Promise<FoodItem[]> => {
    const addons = await getInstalledEmbeddedData("nutrition");
    const foods: FoodItem[] = [];

    Object.entries(addons).forEach(([id, addon]) => {
      try {
        const addonItems = addon.config.foods;
        if (!Array.isArray(addonItems)) return;

        addonItems.forEach((value: unknown, index: number) => {
          if (!isRecord(value)) return;
          const nameEn = [
            value.name_en,
            value.name,
            value.foodName,
            value.title,
          ].find(
            (candidate): candidate is string =>
              typeof candidate === "string" && candidate.trim().length > 0,
          );
          const nameAr = [
            value.name_ar,
            value.name,
            value.foodName,
            value.title,
          ].find(
            (candidate): candidate is string =>
              typeof candidate === "string" && candidate.trim().length > 0,
          );
          const fallbackName = nameEn ?? nameAr;
          if (!fallbackName) return;
          foods.push({
            id: String(value.id ?? `${id}_${index}`),
            name: localizeFoodDisplayName(
              { name: fallbackName, name_en: nameEn, name_ar: nameAr },
              i18n.language,
            ),
            name_en: nameEn ?? fallbackName,
            name_ar: nameAr ?? fallbackName,
            calories: getFiniteNumber(value.calories ?? value.energy),
            protein: getFiniteNumber(value.protein),
            carbs: getFiniteNumber(value.carbs ?? value.carbohydrate),
            fat: getFiniteNumber(value.fat),
          });
        });
      } catch (error) {
        console.warn(`Could not read nutrition data from addon ${id}:`, error);
      }
    });
    return foods;
  }, [i18n.language]);

  const enrichCatalogWithUsda = useCallback(
    async (baseCatalog: FoodItem[], initialResult: VoiceParseResult): Promise<FoodItem[]> => {
      if (initialResult.unmatched_segments.length === 0) {
        return baseCatalog;
      }
      if (typeof searchAllFoods !== "function") {
        return baseCatalog;
      }

      const existingIds = new Set(baseCatalog.map((food) => food.id));
      const extras: FoodItem[] = [];

      await Promise.all(
        initialResult.unmatched_segments.slice(0, 4).map(async (segment) => {
          try {
            const response = await searchAllFoods({
              searchTerm: segment,
              pageSize: 3,
              language: i18n.language,
            });
            for (const entry of response.data ?? []) {
              if (existingIds.has(entry.id)) continue;
              existingIds.add(entry.id);
              extras.push({
                id: entry.id,
                name: localizeFoodDisplayName(entry, i18n.language),
                name_en: entry.name_en,
                name_ar: entry.name_ar,
                calories: getFiniteNumber(entry.energy),
                protein: getFiniteNumber(entry.protein),
                carbs: getFiniteNumber(entry.carbohydrate),
                fat: getFiniteNumber(entry.fat),
              });
            }
          } catch {
            // Optional enrichment — never fail parsing if USDA index isn't ready
          }
        }),
      );

      return extras.length > 0 ? [...baseCatalog, ...extras] : baseCatalog;
    },
    [i18n.language],
  );

  const runParse = useCallback(
    async (rawText: string): Promise<VoiceParseResult> => {
      const localCatalog = [...getBaseFoods(), ...(await getAddonFoods())];
      const initial = parseVoiceMealTranscript(rawText, localCatalog);
      const enrichedCatalog = await enrichCatalogWithUsda(localCatalog, initial);
      if (enrichedCatalog.length > localCatalog.length) {
        return parseVoiceMealTranscript(rawText, enrichedCatalog);
      }
      return initial;
    },
    [enrichCatalogWithUsda, getAddonFoods, getBaseFoods],
  );

  const enterErrorFallback = useCallback(
    (kind: VoiceErrorKind, customMessage?: string) => {
      clearPreviewTimer();
      clearSilenceTimer();
      isListeningRef.current = false;
      setErrorKind(kind);
      setErrorMessage(customMessage ?? null);
      setFlowState("error_fallback");
    },
    [clearPreviewTimer, clearSilenceTimer],
  );

  const settleIntoReview = useCallback(
    (result: VoiceParseResult, openEditor = false) => {
      setParseResult(result);
      setItems(result.items);
      setEditingTranscript(openEditor);

      if (result.status === "ready_for_review") {
        setErrorKind(null);
        setErrorMessage(null);
        setFlowState("review_cards");
      } else if (openEditor) {
        // Allow user to edit transcript even if no matches yet
        setErrorKind(null);
        setErrorMessage(null);
        setFlowState("review_cards");
      } else {
        setErrorKind(
          result.status === "empty_transcript" ? "no_speech" : "no_matches",
        );
        setErrorMessage(null);
        setFlowState("error_fallback");
      }
    },
    [],
  );

  const beginTranscriptPreview = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      clearPreviewTimer();
      clearSilenceTimer();
      isListeningRef.current = false;

      if (!trimmed) {
        setSpokenText("");
        spokenTextRef.current = "";
        enterErrorFallback("no_speech");
        return;
      }

      spokenTextRef.current = trimmed;
      setSpokenText(trimmed);
      setErrorKind(null);
      setErrorMessage(null);
      setEditingTranscript(false);
      pendingParsedRef.current = null;
      setFlowState("transcript_preview");

      const reqId = ++parseRequestIdRef.current;
      const parsePromise = runParse(trimmed)
        .then((result) => {
          if (!isMountedRef.current || parseRequestIdRef.current !== reqId) {
            return result;
          }
          pendingParsedRef.current = result;
          return result;
        })
        .catch(() => null);

      previewTimerRef.current = setTimeout(() => {
        previewTimerRef.current = null;
        void parsePromise.then((result) => {
          if (!isMountedRef.current || parseRequestIdRef.current !== reqId) {
            return;
          }
          if (!result) {
            enterErrorFallback("recording_error");
            return;
          }
          settleIntoReview(result, false);
        });
      }, VOICE_PREVIEW_DURATION_MS);
    },
    [clearPreviewTimer, clearSilenceTimer, enterErrorFallback, runParse, settleIntoReview],
  );

  const skipPreview = useCallback(
    (openEditor = false) => {
      if (flowState !== "transcript_preview") return;
      clearPreviewTimer();
      const cached = pendingParsedRef.current;
      if (cached) {
        settleIntoReview(cached, openEditor);
        return;
      }

      const currentText = spokenTextRef.current.trim();
      const reqId = ++parseRequestIdRef.current;
      void runParse(currentText)
        .then((result) => {
          if (!isMountedRef.current || parseRequestIdRef.current !== reqId) return;
          settleIntoReview(result, openEditor);
        })
        .catch(() => {
          if (!isMountedRef.current || parseRequestIdRef.current !== reqId) return;
          enterErrorFallback("recording_error");
        });
    },
    [clearPreviewTimer, enterErrorFallback, flowState, runParse, settleIntoReview],
  );

  const reparseTranscript = useCallback(
    async (nextTranscript: string) => {
      const trimmed = nextTranscript.trim();
      setSpokenText(trimmed);
      spokenTextRef.current = trimmed;
      if (!trimmed) {
        enterErrorFallback("no_speech");
        return;
      }
      const reqId = ++parseRequestIdRef.current;
      try {
        const result = await runParse(trimmed);
        if (!isMountedRef.current || parseRequestIdRef.current !== reqId) return;
        settleIntoReview(result, false);
      } catch {
        if (!isMountedRef.current || parseRequestIdRef.current !== reqId) return;
        enterErrorFallback("recording_error");
      }
    },
    [enterErrorFallback, runParse, settleIntoReview],
  );

  useSpeechRecognitionEvent("result", (event) => {
    if (!enabled || !isListeningRef.current) return;
    const transcript = event.results[0]?.transcript;
    if (transcript) {
      spokenTextRef.current = transcript;
      setSpokenText(transcript);
    }
  });

  useSpeechRecognitionEvent("end", () => {
    if (!enabled || !isListeningRef.current) return;
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (!enabled || !isListeningRef.current) return;
    const code = event?.error;
    if (code === "aborted") {
      isListeningRef.current = false;
      return;
    }
    if (code === "not-allowed" || code === "service-not-allowed") {
      enterErrorFallback("permission_denied");
    } else if (code === "audio-capture") {
      enterErrorFallback("no_mic_found");
    } else if (code === "network") {
      enterErrorFallback("network");
    } else if (code === "no-speech") {
      enterErrorFallback("no_speech");
    } else {
      enterErrorFallback("recording_error");
    }
  });

  const getWebAudioStream = async (): Promise<MediaStream> => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      throw new Error("WINDOW_UNAVAILABLE");
    }

    if (
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
    ) {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    const legacyNav = navigator as LegacyNavigator;
    const legacyGetUserMedia =
      legacyNav.getUserMedia ||
      legacyNav.webkitGetUserMedia ||
      legacyNav.mozGetUserMedia ||
      legacyNav.msGetUserMedia;

    if (typeof legacyGetUserMedia === "function") {
      return new Promise<MediaStream>((resolve, reject) => {
        legacyGetUserMedia.call(navigator, { audio: true }, resolve, reject);
      });
    }

    throw new Error("MEDIA_DEVICES_NOT_SUPPORTED");
  };

  const handleStopListeningWeb = useCallback(() => {
    isListeningRef.current = false;
    cleanupWebCapture();
    beginTranscriptPreview(spokenTextRef.current);
  }, [beginTranscriptPreview, cleanupWebCapture]);

  const scheduleWebSilenceStop = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      if (isListeningRef.current && spokenTextRef.current.trim().length > 0) {
        handleStopListeningWeb();
      }
    }, WEB_SILENCE_MS);
  }, [clearSilenceTimer, handleStopListeningWeb]);

  const handleStartListeningWeb = async () => {
    clearPreviewTimer();
    clearSilenceTimer();
    spokenTextRef.current = "";
    setSpokenText("");
    setErrorKind(null);
    setErrorMessage(null);

    if (typeof window === "undefined") {
      enterErrorFallback("recording_error");
      return;
    }

    if (
      window.isSecureContext === false &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      enterErrorFallback("https_required");
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await getWebAudioStream();
      mediaStreamRef.current = stream;
    } catch (mediaErr: unknown) {
      const errName =
        mediaErr && typeof mediaErr === "object" && "name" in mediaErr
          ? String((mediaErr as { name?: unknown }).name ?? "")
          : "";
      const errMessage =
        mediaErr && typeof mediaErr === "object" && "message" in mediaErr
          ? String((mediaErr as { message?: unknown }).message ?? "")
          : "";

      if (
        errName === "NotAllowedError" ||
        errName === "PermissionDeniedError" ||
        errName === "SecurityError"
      ) {
        enterErrorFallback("permission_denied");
        return;
      }
      if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        enterErrorFallback("no_mic_found");
        return;
      }
      if (errMessage !== "MEDIA_DEVICES_NOT_SUPPORTED") {
        enterErrorFallback("permission_denied");
        return;
      }
    }

    if (stream && typeof MediaRecorder !== "undefined") {
      try {
        const audioChunks: Blob[] = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            audioChunks.push(event.data);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start(250);
      } catch {
        // MediaRecorder is optional when Web Speech Recognition works
      }
    }

    const speechWindow = window as SpeechWindow;
    const SpeechRecognition =
      typeof window !== "undefined"
        ? speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
        : undefined;

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        webRecognitionRef.current = recognition;
        recognition.lang = i18n.language === "ar" ? "ar-SA" : i18n.language;
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event) => {
          let fullTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            const item = event.results[i];
            if (item?.[0]?.transcript) {
              fullTranscript += item[0].transcript + " ";
            }
          }
          const text = fullTranscript.trim();
          if (text) {
            spokenTextRef.current = text;
            setSpokenText(text);
            scheduleWebSilenceStop();
          }
        };

        recognition.onerror = (event) => {
          if (!isMountedRef.current || !isListeningRef.current) return;
          const code = event?.error;
          if (code === "aborted") {
            cleanupWebCapture();
            isListeningRef.current = false;
            return;
          }
          cleanupWebCapture();
          if (code === "not-allowed" || code === "service-not-allowed") {
            enterErrorFallback("permission_denied");
          } else if (code === "audio-capture") {
            enterErrorFallback("no_mic_found");
          } else if (code === "network") {
            enterErrorFallback("network");
          } else if (code === "no-speech") {
            enterErrorFallback("no_speech");
          } else {
            enterErrorFallback("recording_error");
          }
        };

        recognition.onend = () => {
          // Handled via user stop or silence timer while active
        };

        recognition.start();
      } catch {
        // Keep stream fallback active if speech recognition fails to start
      }
    }

    if (stream || webRecognitionRef.current) {
      isListeningRef.current = true;
      setFlowState("listening");
      return;
    }

    enterErrorFallback("permission_denied");
  };

  const handleStartListeningNative = async () => {
    clearPreviewTimer();
    clearSilenceTimer();
    setErrorKind(null);
    setErrorMessage(null);

    try {
      const result =
        await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!result.granted) {
        enterErrorFallback("permission_denied");
        return;
      }

      spokenTextRef.current = "";
      setSpokenText("");
      isListeningRef.current = true;
      setFlowState("listening");
      ExpoSpeechRecognitionModule.start({
        lang: i18n.language === "ar" ? "ar-SA" : i18n.language,
        interimResults: true,
        maxAlternatives: 1,
      });
    } catch {
      enterErrorFallback("recording_error");
    }
  };

  const handleStopListeningNative = () => {
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {}
    isListeningRef.current = false;
    beginTranscriptPreview(spokenTextRef.current);
  };

  const startListening = () => {
    if (!enabled) return;
    if (Platform.OS === "web") {
      void handleStartListeningWeb();
    } else {
      void handleStartListeningNative();
    }
  };

  const stopListening = () => {
    if (Platform.OS === "web") {
      handleStopListeningWeb();
    } else {
      handleStopListeningNative();
    }
  };

  const onMicPress = () => {
    if (!enabled) return;
    if (flowState === "listening") {
      stopListening();
    } else {
      startListening();
    }
  };

  const cancelFlow = useCallback(() => {
    clearPreviewTimer();
    clearSilenceTimer();
    parseRequestIdRef.current += 1;
    pendingParsedRef.current = null;
    if (isListeningRef.current) {
      isListeningRef.current = false;
      if (Platform.OS === "web") {
        cleanupWebCapture();
      } else {
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch {}
      }
    }
    setEditingTranscript(false);
    setErrorKind(null);
    setErrorMessage(null);
    setFlowState("idle");
  }, [cleanupWebCapture, clearPreviewTimer, clearSilenceTimer]);

  const openManualSearch = useCallback(() => {
    cancelFlow();
    if (onManualSearch) {
      onManualSearch();
    } else {
      router.push("/(auth)/(tabs)/(foods)");
    }
  }, [cancelFlow, onManualSearch]);

  const updateItemQuantity = useCallback((index: number, quantity: number) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return {
          ...item,
          quantity,
          is_default_quantity: false,
          needs_verification: false,
        };
      }),
    );
  }, []);

  const selectAlternative = useCallback(
    (index: number, alternative: VoiceParsedAlternative) => {
      const resolvedFood: FoodItem = {
        id: alternative.id,
        name: localizeFoodDisplayName(alternative, i18n.language),
        name_en: alternative.name_en ?? alternative.name,
        name_ar: alternative.name_ar ?? alternative.name,
        calories: alternative.calories,
        protein: alternative.protein,
        carbs: alternative.carbs,
        fat: alternative.fat,
      };
      setItems((prev) =>
        prev.map((item, idx) => {
          if (idx !== index) return item;
          return {
            ...item,
            matched_meal_id: resolvedFood.id,
            matched_food: resolvedFood,
            confidence: Math.max(item.confidence, 0.85),
            needs_verification: item.is_default_quantity,
          };
        }),
      );
      setErrorKind(null);
      setErrorMessage(null);
      setFlowState("review_cards");
    },
    [i18n.language],
  );

  const removeItem = useCallback((index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const invalidateNutritionQueries = async () => {
    await Promise.all([
      _queryClient.invalidateQueries({ queryKey: ["meals"] }),
      _queryClient.invalidateQueries({ queryKey: ["summary"] }),
      _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] }),
      _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] }),
      _queryClient.invalidateQueries({ queryKey: ["food", "search"] }),
    ]);
    useNutritionSystemStore.getState().syncUsageSignals();
  };

  const handleConfirmSave = async () => {
    if (isSaving) return;
    const matchedItems = items.filter(
      (item): item is VoiceParsedItem & { matched_food: FoodItem } =>
        Boolean(item.matched_meal_id && item.matched_food),
    );
    if (matchedItems.length === 0) {
      enterErrorFallback("no_matches");
      return;
    }

    setIsSaving(true);
    try {
      const payload = getSubmitPayload();
      const resolvedMealTime = resolveVoiceMealTime(
        targetMealTime,
        payload.date,
      ) as MealTime;
      const response = await insertMeal({
        foods: matchedItems.map((item) => {
          const food = item.matched_food;
          return {
            id: food.id,
            multiplier: computeVoiceItemMultiplier(item),
            name: food.name_en ?? food.name,
            name_en: food.name_en ?? food.name,
            name_ar: food.name_ar ?? food.name,
            protein: food.protein,
            carbohydrate: food.carbs,
            fat: food.fat,
            energy: food.calories,
          };
        }),
        mealTime: resolvedMealTime,
        date: payload.date,
        consumedAt: payload.consumedAt,
        timezone: payload.timezone,
        utcOffsetMinutes: payload.utcOffsetMinutes,
      });

      await invalidateNutritionQueries();
      if (!preserveTimestampOnExit) {
        resetToNow();
      }
      onSaved?.();

      if (!isMountedRef.current) return;

      const insertedId = response?.payload?.id ?? "";
      clearUndoTimer();
      if (insertedId) {
        setUndoState({
          mealId: insertedId,
          itemCount: matchedItems.length,
          status: "saved",
        });
        undoTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setUndoState(null);
          }
        }, UNDO_TOAST_MS);
      }

      setFlowState("idle");
      setParseResult(null);
      setItems([]);
      setEditingTranscript(false);
    } catch (error) {
      if (!isMountedRef.current) return;
      enterErrorFallback(
        "save_error",
        error instanceof Error ? error.message : t("voice.saveError"),
      );
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const handleUndoSave = useCallback(async () => {
    if (!undoState || undoState.status !== "saved") return;
    clearUndoTimer();
    const targetId = undoState.mealId;
    try {
      await deleteMealById(targetId);
      await invalidateNutritionQueries();
      if (!isMountedRef.current) return;
      setUndoState({
        mealId: targetId,
        itemCount: undoState.itemCount,
        status: "undone",
      });
      undoTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setUndoState(null);
        }
      }, 2500);
    } catch {
      if (isMountedRef.current) {
        setUndoState(null);
      }
    }
  }, [clearUndoTimer, undoState]);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setUndoState(null);
  }, [clearUndoTimer]);

  const resolvedErrorMessage = useMemo(() => {
    if (errorMessage) return errorMessage;
    switch (errorKind) {
      case "permission_denied":
        return t("voice.permissionMessage");
      case "https_required":
        return t("voice.httpsRequiredMessage");
      case "no_mic_found":
        return t("voice.noMicFoundMessage");
      case "network":
        return t("voice.networkErrorMessage");
      case "no_speech":
        return t("voice.noSpeechMessage");
      case "no_matches":
        return t("voice.noMatchesMessage");
      case "save_error":
        return t("voice.saveError");
      case "recording_error":
      default:
        return t("voice.recordingError");
    }
  }, [errorKind, errorMessage, t]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isListeningRef.current = false;
      clearPreviewTimer();
      clearSilenceTimer();
      clearUndoTimer();
      if (Platform.OS === "web") {
        cleanupWebCapture();
      }
    };
  }, [cleanupWebCapture, clearPreviewTimer, clearSilenceTimer, clearUndoTimer]);

  return {
    flowState,
    modalVisible: flowState !== "idle",
    isListening: flowState === "listening",
    spokenText,
    parseResult,
    items,
    errorKind,
    errorMessage: resolvedErrorMessage,
    isSaving,
    editingTranscript,
    setEditingTranscript,
    undoState,
    onMicPress,
    startListening,
    stopListening,
    skipPreview,
    cancelFlow,
    reparseTranscript,
    updateItemQuantity,
    selectAlternative,
    removeItem,
    handleConfirmSave,
    handleUndoSave,
    dismissUndo,
    openManualSearch,
  };
};
