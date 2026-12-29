import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { RoiPreset } from "./webCameraMedia";

export function CameraWebRoiPicker({
  roiPreset,
  onSelect,
}: {
  roiPreset: RoiPreset;
  onSelect: (preset: RoiPreset) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="w-full items-center gap-2">
      <Text className="max-w-full text-center text-xs text-lime-100">
        {t("nutritionLabelLab.framePrompt")}
      </Text>
      <View className="flex-row flex-wrap justify-center gap-2">
        {(["full", "label", "tight"] as const).map((preset) => {
          const optionLabel = t(`nutritionLabelLab.roi.${preset}`);
          const selected = roiPreset === preset;
          return (
            <Pressable
              key={preset}
              accessibilityRole="button"
              accessibilityLabel={`${t("nutritionLabelLab.roiPreset")}: ${optionLabel}`}
              onPress={() => onSelect(preset)}
              className={`rounded-full px-3 py-1.5 ${
                selected ? "bg-lime-400" : "bg-black/70"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selected ? "text-black" : "text-white"
                }`}
              >
                {optionLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
