import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import type { TabKey } from "../favoritesHelpers";

export function FavoritesTabBar({
  tab,
  counts,
  onSelectTab,
}: {
  tab: TabKey;
  counts: { food: number; drink: number };
  onSelectTab: (key: TabKey) => void;
}) {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  return (
    <View className="flex-row gap-2">
      {(["food", "drink"] as const).map((key) => {
        const active = tab === key;
        return (
          <Pressable
            key={key}
            testID={`favorites-tab-${key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={t(`favorites.tabs.${key}`)}
            onPress={() => onSelectTab(key)}
            className={`flex-1 flex-row items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 ${
              active
                ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40"
                : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            }`}
          >
            <Ionicons
              name={key === "food" ? "restaurant-outline" : "cafe-outline"}
              size={responsiveSize(17)}
              color={active ? "#059669" : "#64748B"}
            />
            <Text
              className={`text-sm font-bold ${
                active
                  ? "text-emerald-800 dark:text-emerald-200"
                  : "text-zinc-700 dark:text-zinc-200"
              }`}
            >
              {t(`favorites.tabs.${key}`)}
            </Text>
            <Text
              testID={`favorites-count-${key}`}
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                active
                  ? "bg-emerald-600 text-white"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {counts[key]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
