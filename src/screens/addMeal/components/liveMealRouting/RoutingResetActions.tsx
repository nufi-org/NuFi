import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

export function RoutingResetActions({
  selectedItemKey,
  hasLearnedPrefForSelectedItem,
  onResetDistribution,
  onResetItemPreference,
  onResetAllPreferences,
}: {
  selectedItemKey: string | null;
  hasLearnedPrefForSelectedItem: boolean;
  onResetDistribution: () => void;
  onResetItemPreference: (itemKey: string) => void;
  onResetAllPreferences: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap items-center gap-1.5 pt-1">
      <Pressable
        testID="routing-reset-distribution-btn"
        accessibilityRole="button"
        onPress={onResetDistribution}
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-800"
      >
        <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          {t("home.addMeal.routing.RESET_DISTRIBUTION")}
        </Text>
      </Pressable>
      {selectedItemKey && hasLearnedPrefForSelectedItem ? (
        <Pressable
          testID="routing-reset-item-pref-btn"
          accessibilityRole="button"
          onPress={() => onResetItemPreference(selectedItemKey)}
          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 dark:border-amber-700 dark:bg-amber-950/40"
        >
          <Text className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
            {t("home.addMeal.routing.RESET_ITEM_PREF")}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        testID="routing-reset-all-prefs-btn"
        accessibilityRole="button"
        onPress={onResetAllPreferences}
        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 dark:border-red-900 dark:bg-red-950/40"
      >
        <Text className="text-[11px] font-semibold text-red-700 dark:text-red-300">
          {t("home.addMeal.routing.RESET_ALL_PREFS")}
        </Text>
      </Pressable>
    </View>
  );
}
