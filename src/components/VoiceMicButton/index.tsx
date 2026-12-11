import React, { useRef, useState } from "react";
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getFiniteNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const VoiceMicButton = () => {
  const { t, i18n } = useTranslation();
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

  const handleStartListening = async () => {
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
          bottom: 84 + insets.bottom,
          right: 20 + insets.right,
          pointerEvents: "box-none",
        },
      ]}
    >
      <View style={styles.modeSwitcher}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("voice.localMode")}
          style={[styles.modeBtn, searchMode === "local" && styles.activeMode]}
          onPress={() => setMode("local")}
        >
          <Text
            style={[
              styles.modeText,
              searchMode === "local" && styles.activeText,
            ]}
          >
            {t("voice.localMode")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("voice.aiMode")}
          style={[styles.modeBtn, searchMode === "ai" && styles.activeMode]}
          onPress={() => setMode("ai")}
        >
          <Text
            style={[styles.modeText, searchMode === "ai" && styles.activeText]}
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
        style={[styles.fabMicButton, isListening && styles.listeningButton]}
        onPress={handleStartListening}
        activeOpacity={0.8}
        disabled={isListening}
      >
        <Ionicons
          name={isListening ? "mic" : "mic-outline"}
          size={28}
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
