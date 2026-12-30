import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FilterKey, TabKey } from "../favoritesHelpers";

export function FavoritesEmptyState({
  tab,
  filter,
}: {
  tab: TabKey;
  filter: FilterKey;
}) {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  return (
    <View className="items-center gap-2 rounded-2xl border border-dashed border-zinc-300 p-6 dark:border-zinc-700">
      <Ionicons
        name="heart-outline"
        size={responsiveSize(30)}
        color="#94A3B8"
      />
      <Text className="text-center text-sm text-zinc-500 dark:text-zinc-400">
        {filter === "all"
          ? t(`favorites.empty.${tab}`)
          : t("favorites.empty.filtered")}
      </Text>
    </View>
  );
}
