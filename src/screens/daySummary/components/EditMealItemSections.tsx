import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { resolveMealSlotLabel } from "@/src/utils/nutritionSystem";
import type { EditMealItemDraftController } from "./useEditMealItemDraft";

export const EditMealModalHeader: React.FC<{
  draft: EditMealItemDraftController;
  isPending: boolean;
  onClose: () => void;
}> = ({ draft, isPending, onClose }) => {
  const { t, isRTL, isDark, language, orderedMainSlots, modeTokens } = draft;
  const formattedTime = draft.draftConsumedAt.toLocaleTimeString(
    language?.startsWith("ar") ? "ar" : "en-US",
    { hour: "2-digit", minute: "2-digit" },
  );

  return (
    <View
      className="flex-row items-center justify-between border-b border-gray-100 dark:border-gray-800"
      style={{
        gap: modeTokens.spacing.md,
        paddingHorizontal: modeTokens.spacing.lg,
        paddingVertical: modeTokens.spacing.md,
        direction: isRTL ? "rtl" : "ltr",
      }}
    >
      <View className="min-w-0 flex-1">
        <Text
          className="font-semibold text-emerald-700 dark:text-emerald-400"
          style={{ fontSize: Math.max(11, Math.round(12 * modeTokens.fontScale)) }}
        >
          {draft.mode === "replace"
            ? t("daySummary.replaceSearchTitle")
            : t("daySummary.modalTitle")}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            textAlign: isRTL ? "right" : "left",
            fontSize: Math.max(15, Math.round(16 * modeTokens.fontScale)),
            lineHeight: Math.round(Math.max(15, Math.round(16 * modeTokens.fontScale)) * modeTokens.lineHeightScale),
          }}
          className="font-bold text-gray-900 dark:text-white"
        >
          {draft.localizedItem.title}
        </Text>
        <View
          testID="edit-meal-decoupled-meta"
          className="mt-1 flex-row flex-wrap items-center gap-1.5"
        >
          <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
            <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
              {t("daySummary.metaSlotLabel", {
                slot: resolveMealSlotLabel({
                  mealTime: draft.draftMealTime,
                  orderedMainSlots,
                  t,
                  variant: "short",
                }),
              })}
            </Text>
          </View>
          <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
            <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
              {t("daySummary.metaTimeLabel", { time: formattedTime })}
            </Text>
          </View>
          <View className="rounded-md bg-sky-50 px-1.5 py-0.5 dark:bg-sky-950/60">
            <Text className="text-[10px] font-semibold text-sky-800 dark:text-sky-200">
              {t("daySummary.metaTagLabel", {
                tag: t(draft.semanticTagLabelKey),
              })}
            </Text>
          </View>
        </View>
      </View>
      <Pressable
        testID="edit-meal-modal-close"
        accessibilityRole="button"
        accessibilityLabel={t("General.CANCEL")}
        disabled={isPending}
        onPress={onClose}
        style={{
          width: draft.closeBtnSize,
          height: draft.closeBtnSize,
        }}
        className="shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
      >
        <Ionicons
          name="close"
          size={Math.round(draft.closeBtnSize * 0.5)}
          color={isDark ? "#E5E7EB" : "#374151"}
        />
      </Pressable>
    </View>
  );
};

export { EditMealEditorPanel } from "./editMeal/EditMealEditorPanel";
export { EditMealReplacePanel } from "./editMeal/EditMealReplacePanel";
