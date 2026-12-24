import { memo } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { useTranslation } from "react-i18next";
import {
  NUTRITION_SYSTEM_TABS,
  type SystemTab,
} from "../../shared/useNutritionSystemController";

interface TierTabsBarProps {
  activeTab: SystemTab;
  onSelectTab: (tab: SystemTab) => void;
}

export const TierTabsBar = memo(function TierTabsBar({
  activeTab,
  onSelectTab,
}: TierTabsBarProps) {
  const { t } = useTranslation();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="gap-2 py-0.5"
    >
      {NUTRITION_SYSTEM_TABS.map((tab) => {
        const selected = tab === activeTab;
        const label = t(`nutritionSystem.tabs.${tab}`);
        return (
          <Pressable
            key={tab}
            testID={`nutrition-tab-${tab}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onSelectTab(tab)}
            className={`rounded-xl border px-3.5 py-2 ${
              selected
                ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                : "border-gray-300 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900"
            }`}
          >
            <Text
              className={`text-xs font-bold ${
                selected
                  ? "text-white dark:text-black"
                  : "text-gray-700 dark:text-gray-300"
              }`}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});
