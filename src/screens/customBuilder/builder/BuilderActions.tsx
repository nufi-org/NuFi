import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

const isActionBlocked = (
  busyAny: boolean,
  validationErrorKey: string | null,
): boolean => {
  if (busyAny) return true;
  return validationErrorKey !== null;
};

export function BuilderActions({
  busyAny,
  isPending,
  hasDrift,
  hasSavedRecipe,
  validationErrorKey,
  onSave,
  onLogNow,
  onSync,
  onDelete,
}: {
  busyAny: boolean;
  isPending: boolean;
  hasDrift: boolean;
  hasSavedRecipe: boolean;
  validationErrorKey: string | null;
  onSave: () => void;
  onLogNow: () => void;
  onSync: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const blocked = isActionBlocked(busyAny, validationErrorKey);
  const primaryTone = blocked ? "bg-zinc-300 dark:bg-zinc-800" : "bg-emerald-600";
  const logTone = blocked ? "bg-zinc-300 dark:bg-zinc-800" : "bg-sky-600";
  return (
    <>
      <View className="flex-row flex-wrap gap-2">
        <Pressable
          testID="builder-save"
          accessibilityRole="button"
          accessibilityLabel={t(
            hasSavedRecipe
              ? "favorites.builder.actions.update"
              : "favorites.builder.actions.save",
          )}
          accessibilityState={{ disabled: blocked }}
          disabled={blocked}
          onPress={onSave}
          className={`flex-1 items-center justify-center rounded-xl px-3 py-3 ${primaryTone}`}
        >
          <Text className="text-sm font-bold text-white">
            {t(
              hasSavedRecipe
                ? "favorites.builder.actions.update"
                : "favorites.builder.actions.save",
            )}
          </Text>
        </Pressable>
        <Pressable
          testID="builder-log-now"
          accessibilityRole="button"
          accessibilityLabel={t("favorites.builder.actions.logNow")}
          accessibilityState={{ disabled: blocked }}
          disabled={blocked}
          onPress={onLogNow}
          className={`flex-1 items-center justify-center rounded-xl px-3 py-3 ${logTone}`}
        >
          <Text className="text-sm font-bold text-white">
            {isPending
              ? t("favorites.builder.actions.logging")
              : t("favorites.builder.actions.logNow")}
          </Text>
        </Pressable>
      </View>
      {hasDrift ? (
        <Pressable
          testID="builder-sync"
          accessibilityRole="button"
          accessibilityLabel={t("favorites.builder.actions.sync")}
          disabled={busyAny}
          onPress={onSync}
          className="items-center justify-center rounded-xl border border-amber-400 bg-amber-50 px-3 py-3 dark:border-amber-700 dark:bg-amber-950/40"
        >
          <Text className="text-sm font-bold text-amber-900 dark:text-amber-100">
            {t("favorites.builder.actions.sync")}
          </Text>
        </Pressable>
      ) : null}
      {hasSavedRecipe ? (
        <Pressable
          testID="builder-delete"
          accessibilityRole="button"
          accessibilityLabel={t("favorites.builder.actions.delete")}
          disabled={busyAny}
          onPress={onDelete}
          className="items-center justify-center rounded-xl border border-red-300 px-3 py-3 dark:border-red-900"
        >
          <Text className="text-sm font-bold text-red-700 dark:text-red-300">
            {t("favorites.builder.actions.delete")}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}
