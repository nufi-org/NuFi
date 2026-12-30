import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

export function RoutingReasonRow({
  reasonText,
  canUndoDraft,
  isDark,
  panelOpen,
  onUndoDraft,
  onTogglePanel,
}: {
  reasonText: string;
  canUndoDraft: boolean;
  isDark: boolean;
  panelOpen: boolean;
  onUndoDraft: () => void;
  onTogglePanel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="mt-1.5 flex-row flex-wrap items-center justify-between gap-1.5">
      <View className="min-w-0 shrink flex-row items-center gap-1.5">
        <View
          testID="routing-reason-chip"
          className="flex-row items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 dark:bg-zinc-800"
        >
          <Ionicons
            name="sparkles-outline"
            size={11}
            color={isDark ? "#94A3B8" : "#475569"}
          />
          <Text
            numberOfLines={1}
            className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
          >
            {reasonText}
          </Text>
        </View>
        {canUndoDraft ? (
          <Pressable
            testID="routing-undo-btn"
            accessibilityRole="button"
            accessibilityLabel={t("home.addMeal.routing.UNDO_DRAFT")}
            onPress={onUndoDraft}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
            style={{ minHeight: 36 }}
            className="flex-row items-center justify-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 dark:border-zinc-600 dark:bg-zinc-900"
          >
            <Ionicons
              name="arrow-undo-outline"
              size={11}
              color={isDark ? "#E2E8F0" : "#334155"}
            />
            <Text className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {t("home.addMeal.routing.UNDO_DRAFT")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable
        testID="routing-budgets-toggle-btn"
        accessibilityRole="button"
        accessibilityState={{ expanded: panelOpen }}
        onPress={onTogglePanel}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
        style={{ minHeight: 36 }}
        className="flex-row items-center justify-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Ionicons
          name="options-outline"
          size={12}
          color={isDark ? "#A7F3D0" : "#047857"}
        />
        <Text className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
          {t("home.addMeal.routing.BUDGETS_TOGGLE")}
        </Text>
      </Pressable>
    </View>
  );
}
