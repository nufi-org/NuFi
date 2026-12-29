import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { FILTER_TAGS, type FilterKey } from "../favoritesHelpers";

export function FavoritesFilterBar({
  filter,
  onSetFilter,
}: {
  filter: FilterKey;
  onSetFilter: (tag: FilterKey) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
        {t("favorites.filters.label")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {FILTER_TAGS.map((tag) => {
          const selected = filter === tag;
          return (
            <Pressable
              key={tag}
              testID={`favorites-filter-${tag}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`favorites.filters.${tag}`)}
              onPress={() => onSetFilter(tag)}
              className={`rounded-full border px-3 py-1.5 ${
                selected
                  ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                  : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selected
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {t(`favorites.filters.${tag}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
