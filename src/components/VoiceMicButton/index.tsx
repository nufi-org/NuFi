import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";

import Storage from "@/src/storage";
import {
  getInstalledAddons,
  getInstalledEmbeddedData,
} from "@/src/utils/addonManager";
import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { findFoodFromVoiceText, FoodItem } from "@/src/utils/voiceMatcher";
import { insertMeal } from "@/src/utils/services";
import { _queryClient } from "@/src/query/QueryProvider";
import { MealTime } from "@/src/screens/home/types";
import { VoicePreviewModal } from "@/src/components/VoicePreviewModal";
import { useProportionalScale } from "@/src/utils/scaling";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getFiniteNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const VoiceMicButton = () => {
  const { t, i18n } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const micSize = responsiveSize(65, { min: 56, max: 78 });
  const offset = responsiveSize(20, { min: 16, max: 28 });
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(false);
  const [spokenText, setSpokenText] = useState("");
  const [matchedFood, setMatchedFood] = useState<FoodItem | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [searchMode, setSearchMode] = useState<"local" | "ai">(
    Storage.getItem("VOICE_SEARCH_MODE") === "ai" ? "ai" : "local",
  );
  const spokenTextRef = useRef("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const webRecognitionRef = useRef<any>(null);

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results[0]?.transcript;
    if (transcript) {
      spokenTextRef.current = transcript;
      setSpokenText(transcript);
    }
  });

  const setMode = (mode: "local" | "ai") => {
    setSearchMode(mode);
    Storage.setItem("VOICE_SEARCH_MODE", mode);
  };

  const getWebAudioStream = async (): Promise<MediaStream> => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      throw new Error("WINDOW_UNAVAILABLE");
    }

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function") {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    const legacyGetUserMedia =
      (navigator as any).getUserMedia ||
      (navigator as any).webkitGetUserMedia ||
      (navigator as any).mozGetUserMedia ||
      (navigator as any).msGetUserMedia;

    if (typeof legacyGetUserMedia === "function") {
      return new Promise<MediaStream>((resolve, reject) => {
        legacyGetUserMedia.call(navigator, { audio: true }, resolve, reject);
      });
    }

    throw new Error("MEDIA_DEVICES_NOT_SUPPORTED");
  };

  const handleStartListeningWeb = async () => {
    spokenTextRef.current = "";
    setSpokenText("");

    if (typeof window === "undefined") {
      Alert.alert(t("voice.errorTitle"), t("voice.recordingError"));
      return;
    }

    // Check secure context for browsers that enforce it for getUserMedia
    if (
      window.isSecureContext === false &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      Alert.alert(
        t("voice.permissionTitle"),
        i18n.language === "ar"
          ? "يتطلب المتصفح اتصالاً آمناً (HTTPS) لعرض طلب إذن الميكروفون. يرجى فتح الرابط عبر HTTPS أو السماح بالإذن في إعدادات الموقع."
          : "The browser requires HTTPS to request microphone access. Please open via HTTPS or grant permission in browser settings."
      );
      return;
    }

    let stream: MediaStream | null = null;
    try {
      // Directly request microphone from browser to trigger the permission prompt modal
      stream = await getWebAudioStream();
      mediaStreamRef.current = stream;
    } catch (mediaErr: any) {
      console.warn("Web getUserMedia error:", mediaErr);
      const errName = mediaErr?.name || "";
      if (
        errName === "NotAllowedError" ||
        errName === "PermissionDeniedError" ||
        errName === "SecurityError"
      ) {
        Alert.alert(
          t("voice.permissionTitle"),
          i18n.language === "ar"
            ? "يرجى السماح بالوصول إلى الميكروفون من نافذة المتصفح أو إعدادات الموقع لاستخدام التسجيل الصوتي."
            : t("voice.permissionMessage")
        );
        return;
      }
      if (
        errName === "NotFoundError" ||
        errName === "DevicesNotFoundError"
      ) {
        Alert.alert(
          t("voice.errorTitle"),
          i18n.language === "ar"
            ? "لم يتم العثور على ميكروفون متصل بجهازك. يرجى توصيل ميكروفون والمحاولة ثانية."
            : "No microphone device was found on your device."
        );
        return;
      }

      if (mediaErr?.message === "MEDIA_DEVICES_NOT_SUPPORTED") {
        console.warn("Media devices not directly supported, checking Speech Recognition.");
      } else {
        Alert.alert(
          t("voice.permissionTitle"),
          t("voice.permissionMessage")
        );
        return;
      }
    }

    // Initialize MediaRecorder on the active stream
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
      } catch (recorderErr) {
        console.warn("MediaRecorder start notice:", recorderErr);
      }
    }

    // Start Web Speech Recognition for live text capture in Arabic
    const SpeechRecognition =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition ||
          (window as any).webkitSpeechRecognition
        : null;

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        webRecognitionRef.current = recognition;
        recognition.lang = i18n.language === "ar" ? "ar-SA" : i18n.language;
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event: any) => {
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
          }
        };

        recognition.onerror = (event: any) => {
          console.warn("SpeechRecognition notice:", event?.error);
          if (event?.error === "not-allowed") {
            Alert.alert(
              t("voice.permissionTitle"),
              i18n.language === "ar"
                ? "يرجى السماح بالوصول إلى الميكروفون من نافذة المتصفح لاستخدام التسجيل الصوتي."
                : t("voice.permissionMessage"),
            );
            handleStopListeningWeb();
          }
        };

        recognition.onend = () => {
          // Keep listening until user explicitly stops or stream stops
        };

        recognition.start();
      } catch (recognitionErr) {
        console.warn("Could not start Web Speech Recognition:", recognitionErr);
      }
    }

    if (stream || webRecognitionRef.current) {
      setIsListening(true);
      return;
    }

    Alert.alert(t("voice.permissionTitle"), t("voice.permissionMessage"));
  };

  const handleStopListeningWeb = () => {
    setIsListening(false);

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

    const recognized = spokenTextRef.current.trim();
    if (recognized) {
      void handleProcessInput(recognized);
    } else {
      Alert.alert(
        t("voice.analysisTitle"),
        i18n.language === "ar"
          ? "لم يتم التقاط صوت واضح. يمكنك المحاولة مرة أخرى والتحدث بوضوح بالقرب من الميكروفون."
          : "No speech was detected. Please try again and speak clearly into your microphone."
      );
    }
  };

  const handleStartListeningNative = async () => {
    try {
      const result =
        await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!result.granted) {
        Alert.alert(t("voice.permissionTitle"), t("voice.permissionMessage"));
        return;
      }

      spokenTextRef.current = "";
      setSpokenText("");
      setIsListening(true);
      ExpoSpeechRecognitionModule.start({
        lang: i18n.language === "ar" ? "ar-SA" : i18n.language,
        interimResults: true,
        maxAlternatives: 1,
      });
    } catch {
      setIsListening(false);
      Alert.alert(t("voice.errorTitle"), t("voice.recordingError"));
    }
  };

  const handleStopListeningNative = () => {
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {}
    setIsListening(false);
  };

  const onMicPress = () => {
    if (Platform.OS === "web") {
      if (isListening) {
        handleStopListeningWeb();
      } else {
        void handleStartListeningWeb();
      }
    } else {
      if (isListening) {
        handleStopListeningNative();
      } else {
        void handleStartListeningNative();
      }
    }
  };

  useEffect(() => {
    return () => {
      if (Platform.OS === "web") {
        if (webRecognitionRef.current) {
          try {
            webRecognitionRef.current.stop();
          } catch {}
        }
        if (mediaRecorderRef.current) {
          try {
            if (mediaRecorderRef.current.state !== "inactive") {
              mediaRecorderRef.current.stop();
            }
          } catch {}
        }
        if (mediaStreamRef.current) {
          try {
            mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          } catch {}
        }
      }
    };
  }, []);

  const getBaseFoods = (): FoodItem[] =>
    FOOD_CATALOG.map((food) => ({
      id: food.id,
      name: food.name,
      calories: food.energy,
      protein: food.protein,
      carbs: food.carbohydrate,
      fat: food.fat,
    }));

  const getAddonFoods = async (): Promise<FoodItem[]> => {
    const addons = await getInstalledEmbeddedData("nutrition");
    const foods: FoodItem[] = [];

    Object.entries(addons).forEach(([id, addon]) => {
      try {
        const items = addon.config.foods;
        if (!Array.isArray(items)) return;

        items.forEach((value: unknown, index: number) => {
          if (!isRecord(value)) return;
          const name = [value.name, value.foodName, value.title].find(
            (candidate): candidate is string =>
              typeof candidate === "string" && candidate.trim().length > 0,
          );
          if (!name) return;
          foods.push({
            id: String(value.id ?? `${id}_${index}`),
            name,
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
  };

  const getFoodsIncludingAddons = async (): Promise<FoodItem[]> => [
    ...getBaseFoods(),
    ...(await getAddonFoods()),
  ];

  const isCloudAddonActive = async () => {
    const addons = await getInstalledAddons();
    return Object.entries(addons).some(
      ([id, addon]) =>
        addon.installed &&
        /(?:cloud|ai)/i.test(`${id} ${addon.addon?.type ?? ""}`),
    );
  };

  const handleProcessInput = async (text: string) => {
    if (searchMode === "local") {
      const result = findFoodFromVoiceText(
        text,
        await getFoodsIncludingAddons(),
      );
      setMatchedFood(result);
      setModalVisible(true);
      return;
    }

    if (!(await isCloudAddonActive())) {
      Alert.alert(t("voice.upgradeTitle"), t("voice.upgradeMessage"));
      return;
    }

    const result = findFoodFromVoiceText(text, await getFoodsIncludingAddons());
    setMatchedFood(result);
    setModalVisible(true);
  };

  useSpeechRecognitionEvent("end", () => {
    setIsListening(false);
    if (spokenTextRef.current) {
      void handleProcessInput(spokenTextRef.current);
    }
  });

  const inferMealTime = () => {
    const hour = new Date().getHours();
    if (hour < 11) return MealTime.Breakfast;
    if (hour < 16) return MealTime.Lunch;
    return MealTime.Dinner;
  };

  const handleConfirmAdd = async (food: FoodItem) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await insertMeal({
        foods: [
          {
            id: food.id,
            multiplier: 1,
            name: food.name,
            protein: food.protein,
            carbohydrate: food.carbs,
            fat: food.fat,
            energy: food.calories,
          },
        ],
        mealTime: inferMealTime(),
        date: new Date(),
      });
      await Promise.all([
        _queryClient.invalidateQueries({ queryKey: ["meals"] }),
        _queryClient.invalidateQueries({ queryKey: ["summary"] }),
        _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] }),
      ]);
      setModalVisible(false);
      setMatchedFood(null);
      Alert.alert(
        t("voice.successTitle"),
        t("voice.addSuccess", { name: food.name }),
      );
    } catch (error) {
      Alert.alert(
        t("voice.errorTitle"),
        error instanceof Error ? error.message : t("voice.saveError"),
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          bottom: offset + insets.bottom,
          right: offset + insets.right,
          pointerEvents: "box-none",
        },
      ]}
    >
      <View
        style={[
          styles.modeSwitcher,
          isDark && { backgroundColor: "#18181b", borderColor: "#27272a", borderWidth: 1 },
        ]}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("voice.localMode")}
          style={[
            styles.modeBtn,
            {
              paddingVertical: responsiveSize(6, { min: 5, max: 8 }),
              paddingHorizontal: responsiveSize(12, { min: 10, max: 16 }),
            },
            searchMode === "local" && styles.activeMode,
          ]}
          onPress={() => setMode("local")}
        >
          <Text
            style={[
              styles.modeText,
              { fontSize: responsiveSize(12, { min: 11, max: 14 }) },
              isDark && { color: "#d4d4d8" },
              searchMode === "local" && styles.activeText,
            ]}
          >
            {t("voice.localMode")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("voice.aiMode")}
          style={[
            styles.modeBtn,
            {
              paddingVertical: responsiveSize(6, { min: 5, max: 8 }),
              paddingHorizontal: responsiveSize(12, { min: 10, max: 16 }),
            },
            searchMode === "ai" && styles.activeMode,
          ]}
          onPress={() => setMode("ai")}
        >
          <Text
            style={[
              styles.modeText,
              { fontSize: responsiveSize(12, { min: 11, max: 14 }) },
              isDark && { color: "#d4d4d8" },
              searchMode === "ai" && styles.activeText,
            ]}
          >
            {t("voice.aiMode")}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          isListening ? t("voice.listening") : t("voice.microphone")
        }
        style={[
          styles.fabMicButton,
          {
            width: micSize,
            height: micSize,
            borderRadius: micSize / 2,
          },
          isListening && styles.listeningButton,
        ]}
        onPress={onMicPress}
        activeOpacity={0.8}
      >
        <Ionicons
          name={isListening ? "mic" : "mic-outline"}
          size={responsiveSize(28, { min: 24, max: 34 })}
          color="#FFFFFF"
        />
      </TouchableOpacity>

      <VoicePreviewModal
        visible={modalVisible}
        spokenText={spokenText}
        matchedFood={matchedFood}
        isSaving={isSaving}
        onConfirm={handleConfirmAdd}
        onCancel={() => setModalVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    alignItems: "flex-end",
    zIndex: 999,
  },
  modeSwitcher: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 20,
    marginBottom: 8,
    padding: 3,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 6px rgba(0, 0, 0, 0.16)",
      },
      default: {
        elevation: 4,
        shadowColor: "#000",
        shadowOpacity: 0.2,
        shadowRadius: 3,
      },
    }),
  },
  modeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 15,
  },
  activeMode: { backgroundColor: "#2563eb" },
  modeText: { fontSize: 12, fontWeight: "bold", color: "#666" },
  activeText: { color: "#fff" },
  fabMicButton: {
    width: 65,
    height: 65,
    borderRadius: 32.5,
    backgroundColor: "#2563eb",
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({
      web: {
        boxShadow: "0 4px 10px rgba(0, 0, 0, 0.28)",
      },
      default: {
        elevation: 8,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 4.65,
      },
    }),
  },
  listeningButton: { backgroundColor: "#dc2626" },
});
