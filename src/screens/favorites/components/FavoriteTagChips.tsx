import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { FavoriteTag } from "@/src/utils/favorites";

export function FavoriteTagChips({
  recordKey,
  tags,
  isCustom,
  onToggleTag,
}: {
  recordKey: string;
  tags: FavoriteTag[];
  isCustom: boolean;
  onToggleTag: (tag: FavoriteTag) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      {(["quick", "staple"] as const).map((tag) => {
        const selected = tags.includes(tag);
        return (
          <Pressable
            key={tag}
            testID={`favorites-tag-${recordKey}-${tag}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t(
              selected
                ? "favorites.actions.removeTag"
                : "favorites.actions.addTag",
              { tag: t(`favorites.filters.${tag}`) },
            )}
            onPress={() => onToggleTag(tag)}
            className={`rounded-full border px-2.5 py-1 ${
              selected
                ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                : "border-zinc-200 dark:border-zinc-700"
            }`}
          >
            <Text
              className={`text-[11px] font-semibold ${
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
      {isCustom ? (
        <Text className="rounded-full bg-sky-100 px-2 py-1 text-[11px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
          {t("favorites.badges.custom")}
        </Text>
      ) : null}
    </View>
  );
}
