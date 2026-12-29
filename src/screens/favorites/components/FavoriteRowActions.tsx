import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export function FavoriteRowActions({
  recordKey,
  onEdit,
  onDuplicate,
}: {
  recordKey: string;
  onEdit?: () => void;
  onDuplicate?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap gap-2">
      {onEdit ? (
        <Pressable
          testID={`favorites-edit-${recordKey}`}
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.edit")}
          onPress={onEdit}
          className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
        >
          <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            {t("favorites.actions.edit")}
          </Text>
        </Pressable>
      ) : null}
      {onDuplicate ? (
        <Pressable
          testID={`favorites-duplicate-${recordKey}`}
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.duplicate")}
          onPress={onDuplicate}
          className="rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700"
        >
          <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            {t("favorites.actions.duplicate")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
