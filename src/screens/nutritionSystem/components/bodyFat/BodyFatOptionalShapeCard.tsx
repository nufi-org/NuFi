import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { NumericField } from "../FormControls";

interface BodyFatOptionalShapeCardProps {
  sex: string;
  chest: number | null;
  thigh: number | null;
  shapeOpen: boolean;
  onToggleShape: () => void;
  onChestChange: (value: number | null) => void;
  onThighChange: (value: number | null) => void;
}

export function BodyFatOptionalShapeCard({
  sex,
  chest,
  thigh,
  shapeOpen,
  onToggleShape,
  onChestChange,
  onThighChange,
}: BodyFatOptionalShapeCardProps) {
  const { t } = useTranslation();
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <Pressable
        onPress={onToggleShape}
        className="flex-row items-center justify-between gap-2"
      >
        <Text className="flex-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
          {t("nutritionSystem.body.optionalShapeTitle")}
        </Text>
        <Ionicons
          name={shapeOpen ? "chevron-up" : "chevron-down"}
          size={16}
          color="#6B7280"
        />
      </Pressable>

      {shapeOpen ? (
        <View className="mt-2.5 gap-2.5">
          <Text className="text-[11px] text-gray-500 dark:text-gray-400">
            {t("nutritionSystem.body.optionalShapeHint")}
          </Text>
          <View className="flex-row gap-2.5">
            {sex === "male" ? (
              <View className="flex-1">
                <NumericField
                  label={t("nutritionSystem.body.sites.chest")}
                  value={chest}
                  decimal
                  placeholder={t("nutritionSystem.body.optionalPlaceholder")}
                  onChangeNumber={onChestChange}
                />
              </View>
            ) : null}
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.sites.thigh")}
                value={thigh}
                decimal
                placeholder={t("nutritionSystem.body.optionalPlaceholder")}
                onChangeNumber={onThighChange}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
