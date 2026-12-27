import Button from "@/src/components/Button";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";

export default function CameraWeb() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const nutritionLabelMode = getFeatureFlag("nutritionLabelLabEnabled");
  const [photo, setPhoto] = useState<string>();
  const [roiPreset, setRoiPreset] = useState<"full" | "label" | "tight">("label");
  const normalizedRoi = getNormalizedRoi(roiPreset);

  const choosePhoto = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.capture = "environment";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        if (photo) {
          URL.revokeObjectURL(photo);
        }
        setPhoto(URL.createObjectURL(file));
      }
    };
    input.click();
  };

  return (
    <View className="flex-1 items-center justify-between gap-5 bg-gray-900 p-6">
      <View
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="w-full flex-row items-center justify-start"
      >
        <Pressable
          testID="camera-back-button"
          accessibilityRole="button"
          accessibilityLabel={t("General.BACK")}
          onPress={() => {
            if (typeof router.canGoBack === "function" ? router.canGoBack() : true) {
              router.back();
            } else {
              router.replace("/(auth)/(tabs)/(foods)");
            }
          }}
          className="flex-row items-center gap-1 rounded-xl bg-gray-800/90 px-3 py-2"
        >
          <Ionicons
            name={isRTL ? "arrow-forward" : "arrow-back"}
            size={20}
            color="#ffffff"
          />
          <Text className="text-sm font-semibold text-white">
            {t("General.BACK")}
          </Text>
        </Pressable>
      </View>
      <Text className="text-center text-xl font-bold text-white">
        {t("nutritionLabelLab.webPreviewTitle")}
      </Text>
      <Text className="text-center text-base text-gray-200">
        {t("nutritionLabelLab.webPreviewDescription")}
      </Text>
      {photo ? (
        <View className="relative h-64 w-64">
          <Image
            source={{ uri: photo }}
            style={{ resizeMode: "cover" }}
            className="h-64 w-64 rounded-2xl"
          />
          {nutritionLabelMode ? (
            <View
              pointerEvents="none"
              className="absolute inset-[12%] rounded-lg border-2 border-dashed border-lime-400"
            />
          ) : null}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={choosePhoto}
          className="rounded-xl border border-gray-500 px-5 py-4"
        >
          <Text className="text-white">{t("nutritionLabelLab.chooseImage")}</Text>
        </Pressable>
      )}
      {nutritionLabelMode ? (
        <View className="items-center gap-2">
          <Text className="text-center text-sm text-lime-200">
            {t("nutritionLabelLab.framePrompt")}
          </Text>
          <View className="flex-row gap-2">
            {(["full", "label", "tight"] as const).map((preset) => (
              <Pressable
                key={preset}
                accessibilityRole="button"
                onPress={() => setRoiPreset(preset)}
                className={`rounded-full px-3 py-2 ${roiPreset === preset ? "bg-lime-400" : "bg-gray-800"}`}
              >
                <Text className={roiPreset === preset ? "text-black" : "text-white"}>
                  {t(`nutritionLabelLab.roi.${preset}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {photo && (
        <View className="w-full gap-3">
          <Button
            label={t("nutritionLabelLab.continuePreview")}
            onPress={() =>
              router.push({
                pathname: "/photoUpload",
                params: {
                  photo,
                  ...(sessionId ? { sessionId } : {}),
                  normalizedRoi: JSON.stringify(normalizedRoi),
                },
              })
            }
          />
          <Button
            label={t("nutritionLabelLab.chooseAnotherImage")}
            onPress={choosePhoto}
          />
        </View>
      )}
      <Text className="text-center text-xs text-gray-400">
        {t("nutritionLabelLab.webPreviewNotice")}
      </Text>
    </View>
  );
}

const getNormalizedRoi = (
  preset: "full" | "label" | "tight",
): { x: number; y: number; width: number; height: number } => {
  if (preset === "full") return { x: 0, y: 0, width: 1, height: 1 };
  if (preset === "tight") return { x: 0.2, y: 0.18, width: 0.6, height: 0.64 };
  return { x: 0.14, y: 0.12, width: 0.72, height: 0.76 };
};
