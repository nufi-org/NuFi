import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  LiveMealSnapshot,
  SlotBudgetSnapshot,
} from "@/src/utils/nutritionSystem";
import { RoutingBudgetActions } from "./RoutingBudgetActions";
import { RoutingBudgetEditor } from "./RoutingBudgetEditor";

export function RoutingBudgetRow({
  budget,
  snapshot,
  isDark,
  isRTL,
  slotLabel,
  isEditing,
  draftTargetText,
  onChangeDraftTarget,
  onApplyEdit,
  onAbsorbDelta,
  onBeginEdit,
  onToggleLockSlot,
}: {
  budget: SlotBudgetSnapshot;
  snapshot: Pick<LiveMealSnapshot, "isPastDay">;
  isDark: boolean;
  isRTL: boolean;
  slotLabel: string;
  isEditing: boolean;
  draftTargetText: string;
  onChangeDraftTarget: (value: string) => void;
  onApplyEdit: (slotId: string) => void;
  onAbsorbDelta: (slotId: string, deltaKcal: number) => void;
  onBeginEdit: (budget: SlotBudgetSnapshot) => void;
  onToggleLockSlot: (slotId: string) => void;
}) {
  const { t } = useTranslation();
  const deltaText =
    budget.delta > 0
      ? t("home.addMeal.routing.SLOT_DELTA_POS", { delta: budget.delta })
      : t("home.addMeal.routing.SLOT_DELTA_NEG", { delta: budget.delta });
  return (
    <View
      testID={`routing-budget-row-${budget.slotId}`}
      className="flex-row items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
    >
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={1}
          className="text-xs font-bold text-slate-900 dark:text-slate-100"
          style={{ textAlign: isRTL ? "right" : "left" }}
        >
          {slotLabel}
        </Text>
        <Text
          className="text-[11px] text-slate-500 dark:text-slate-400"
          style={{
            textAlign: isRTL ? "right" : "left",
            fontVariant: ["tabular-nums"],
          }}
        >
          {[
            t("home.addMeal.routing.SLOT_TARGET_LABEL", {
              consumed: budget.consumed,
              target: budget.target,
            }),
            deltaText,
          ].join(" · ")}
        </Text>
      </View>
      {isEditing ? (
        <RoutingBudgetEditor
          slotId={budget.slotId}
          draftTargetText={draftTargetText}
          onChangeText={onChangeDraftTarget}
          onApply={onApplyEdit}
        />
      ) : (
        <RoutingBudgetActions
          snapshot={snapshot}
          budget={budget}
          isDark={isDark}
          onAbsorbDelta={onAbsorbDelta}
          onBeginEdit={onBeginEdit}
          onToggleLockSlot={onToggleLockSlot}
        />
      )}
    </View>
  );
}
