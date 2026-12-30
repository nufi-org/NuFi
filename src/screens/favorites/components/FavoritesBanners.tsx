import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useProportionalScale } from "@/src/utils/scaling";
import type { FavoriteRecord } from "@/src/utils/favorites";
import { resolveDisplayName } from "../favoritesHelpers";

export function FavoritesBanners({
  notice,
  errorMessage,
  undoRecord,
  isAr,
  onUndo,
}: {
  notice: string | null;
  errorMessage: string | null;
  undoRecord: FavoriteRecord | null;
  isAr: boolean;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  return (
    <>
      {notice ? (
        <View
          testID="favorites-notice"
          accessibilityRole="alert"
          className="flex-row items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40"
        >
          <Ionicons
            name="checkmark-circle"
            size={responsiveSize(18)}
            color="#059669"
          />
          <Text className="flex-1 text-sm text-emerald-900 dark:text-emerald-100">
            {notice}
          </Text>
        </View>
      ) : null}
      {errorMessage ? (
        <View
          testID="favorites-error"
          accessibilityRole="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40"
        >
          <Text className="text-sm font-semibold text-red-800 dark:text-red-200">
            {t("favorites.errors.operationFailed")}
          </Text>
          <Text className="mt-0.5 text-xs text-red-700 dark:text-red-300">
            {errorMessage}
          </Text>
        </View>
      ) : null}
      {undoRecord ? (
        <View
          testID="favorites-undo-banner"
          className="flex-row items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
        >
          <Text className="flex-1 text-sm text-amber-900 dark:text-amber-100">
            {t("favorites.messages.removed", {
              name: resolveDisplayName(undoRecord, isAr),
            })}
          </Text>
          <Pressable
            testID="favorites-undo"
            accessibilityRole="button"
            accessibilityLabel={t("favorites.actions.undo")}
            onPress={onUndo}
            className="rounded-lg bg-amber-600 px-3 py-2"
          >
            <Text className="text-xs font-bold text-white">
              {t("favorites.actions.undo")}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}
