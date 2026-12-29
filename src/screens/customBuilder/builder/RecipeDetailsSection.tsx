import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";
import type { RecipeType } from "@/src/utils/customRecipes";

export function RecipeDetailsSection({
  recipeType,
  isRTL,
  name,
  onNameChange,
  servingsText,
  onServingsChange,
  volumeText,
  onVolumeChange,
}: {
  recipeType: RecipeType;
  isRTL: boolean;
  name: string;
  onNameChange: (value: string) => void;
  servingsText: string;
  onServingsChange: (value: string) => void;
  volumeText: string;
  onVolumeChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const textAlign = isRTL ? "right" : "left";
  return (
    <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
      <Text className="text-sm font-bold text-zinc-900 dark:text-white">
        {t("favorites.builder.fields.detailsTitle")}
      </Text>
      <View className="gap-1">
        <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          {t("favorites.builder.fields.name")}
        </Text>
        <TextInput
          testID="builder-name-input"
          value={name}
          onChangeText={onNameChange}
          placeholder={t("favorites.builder.fields.namePlaceholder")}
          placeholderTextColor="#94A3B8"
          className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          style={{ textAlign }}
        />
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1 gap-1">
          <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            {t("favorites.builder.fields.servings")}
          </Text>
          <TextInput
            testID="builder-servings-input"
            value={servingsText}
            onChangeText={onServingsChange}
            keyboardType="decimal-pad"
            className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            style={{ textAlign, writingDirection: "ltr" }}
          />
        </View>
        {recipeType === "drink" ? (
          <View className="flex-1 gap-1">
            <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {t("favorites.builder.fields.volumeMl")}
            </Text>
            <TextInput
              testID="builder-volume-input"
              value={volumeText}
              onChangeText={onVolumeChange}
              placeholder={t("favorites.builder.fields.volumePlaceholder")}
              placeholderTextColor="#94A3B8"
              keyboardType="decimal-pad"
              className="min-h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              style={{ textAlign, writingDirection: "ltr" }}
            />
          </View>
        ) : null}
      </View>
      <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
        {t("favorites.builder.fields.servingsHint")}
      </Text>
      {recipeType === "drink" ? (
        <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {t("favorites.builder.fields.volumeHint")}
        </Text>
      ) : null}
    </View>
  );
}
