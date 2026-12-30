import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import type { RecipeUnit } from "@/src/utils/customRecipes";
import { ComponentBadges } from "./ComponentBadges";
import { ComponentUnitToggle } from "./ComponentUnitToggle";
import type { BuilderComponent } from "./types";

export function BuilderComponentCard({
  component,
  index,
  displayName,
  isMissing,
  isChanged,
  isRTL,
  glyphSize,
  onSwap,
  onRemove,
  onQuantityChange,
  onUnitChange,
}: {
  component: BuilderComponent;
  index: number;
  displayName: string;
  isMissing: boolean;
  isChanged: boolean;
  isRTL: boolean;
  glyphSize: number;
  onSwap: () => void;
  onRemove: () => void;
  onQuantityChange: (value: string) => void;
  onUnitChange: (unit: RecipeUnit) => void;
}) {
  const { t } = useTranslation();
  let cardTone = "border-zinc-200 dark:border-zinc-700";
  if (isMissing) {
    cardTone = "border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30";
  }
  if (isChanged) {
    cardTone = "border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30";
  }
  const textAlign = isRTL ? "right" : "left";
  return (
    <View
      testID={`builder-component-${index}`}
      className={`gap-2 rounded-xl border p-3 ${cardTone}`}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Text
          className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-white"
          style={{ textAlign }}
        >
          {displayName}
        </Text>
        <View className="flex-row items-center gap-1">
          <Pressable
            testID={`builder-component-swap-${index}`}
            accessibilityRole="button"
            accessibilityLabel={t("favorites.builder.components.swap")}
            hitSlop={6}
            onPress={onSwap}
            className="rounded-lg border border-zinc-200 px-2 py-1.5 dark:border-zinc-700"
          >
            <Text className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
              {t("favorites.builder.components.swap")}
            </Text>
          </Pressable>
          <Pressable
            testID={`builder-component-remove-${index}`}
            accessibilityRole="button"
            accessibilityLabel={t("favorites.builder.components.remove")}
            hitSlop={6}
            onPress={onRemove}
            className="rounded-lg border border-rose-200 px-2 py-1.5 dark:border-rose-900"
          >
            <Ionicons name="trash-outline" size={glyphSize} color="#E11D48" />
          </Pressable>
        </View>
      </View>
      <ComponentBadges index={index} isMissing={isMissing} isChanged={isChanged} />
      <View className="flex-row items-center gap-2">
        <TextInput
          testID={`builder-component-quantity-${index}`}
          value={component.quantity}
          onChangeText={onQuantityChange}
          keyboardType="decimal-pad"
          className="min-h-10 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          style={{ textAlign, writingDirection: "ltr" }}
        />
        <ComponentUnitToggle
          index={index}
          unit={component.unit}
          onChange={onUnitChange}
        />
      </View>
    </View>
  );
}
