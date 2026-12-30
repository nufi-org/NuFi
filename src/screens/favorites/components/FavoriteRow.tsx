import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FavoriteRecord, FavoriteTag } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import { FavoriteRowActions } from "./FavoriteRowActions";
import { FavoriteTagChips } from "./FavoriteTagChips";

export const FavoriteRow: React.FC<{
  record: FavoriteRecord;
  title: string;
  recipe?: CustomRecipe;
  isRTL: boolean;
  onRemove: () => void;
  onToggleTag: (tag: FavoriteTag) => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onOpen: () => void;
}> = ({
  record,
  title,
  recipe,
  isRTL,
  onRemove,
  onToggleTag,
  onEdit,
  onDuplicate,
  onOpen,
}) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const isCustom = Boolean(recipe || record.source === "custom");
  return (
    <View
      testID={`favorite-row-${record.key}`}
      className="gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
      style={{ direction: isRTL ? "rtl" : "ltr" }}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onPress={onOpen}
          className="min-w-0 flex-1"
        >
          <Text
            numberOfLines={2}
            className="text-sm font-bold text-zinc-900 dark:text-white"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {title}
          </Text>
          <Text
            className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400"
            style={{ textAlign: isRTL ? "right" : "left" }}
          >
            {record.source === "custom"
              ? t("favorites.row.macrosServing", {
                  energy: Math.round(record.energy),
                  protein: record.protein,
                  carbs: record.carbohydrate,
                  fat: record.fat,
                })
              : t("favorites.row.macrosPer100", {
                  energy: Math.round(record.energy),
                  protein: record.protein,
                  carbs: record.carbohydrate,
                  fat: record.fat,
                })}
          </Text>
        </Pressable>
        <Pressable
          testID={`favorites-remove-${record.key}`}
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.remove", { name: title })}
          hitSlop={8}
          onPress={onRemove}
          className="h-9 w-9 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-950/40"
        >
          <Ionicons
            name="heart-dislike-outline"
            size={responsiveSize(19)}
            color="#E11D48"
          />
        </Pressable>
      </View>
      <FavoriteTagChips
        recordKey={record.key}
        tags={record.tags}
        isCustom={isCustom}
        onToggleTag={onToggleTag}
      />
      {isCustom ? (
        <FavoriteRowActions
          recordKey={record.key}
          onEdit={onEdit}
          onDuplicate={onDuplicate}
        />
      ) : null}
    </View>
  );
};
