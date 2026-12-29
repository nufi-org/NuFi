import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  LiveMealSnapshot,
  SlotBudgetSnapshot,
} from "@/src/utils/nutritionSystem";
import { RoutingModeSwitches } from "./RoutingModeSwitches";
import { RoutingReadOnlyStrip } from "./RoutingReadOnlyStrip";
import { RoutingResetActions } from "./RoutingResetActions";
import { RoutingSlotBudgetList } from "./RoutingSlotBudgetList";

export function RoutingBudgetsPanel({
  snapshot,
  isDark,
  isRTL,
  trendLabel,
  editingSlotId,
  draftTargetText,
  slotLabelResolver,
  onChangeDraftTarget,
  onApplyEdit,
  onAbsorbDelta,
  onBeginEdit,
  onToggleLockSlot,
  onToggleOffDay,
  onToggleStrictNoOverflow,
  onResetDistribution,
  onResetItemPreference,
  onResetAllPreferences,
  selectedItemKey,
  hasLearnedPrefForSelectedItem,
}: {
  snapshot: LiveMealSnapshot;
  isDark: boolean;
  isRTL: boolean;
  trendLabel: string;
  editingSlotId: string | null;
  draftTargetText: string;
  slotLabelResolver: (slotId: string) => string;
  onChangeDraftTarget: (value: string) => void;
  onApplyEdit: (slotId: string) => void;
  onAbsorbDelta: (slotId: string, deltaKcal: number) => void;
  onBeginEdit: (budget: SlotBudgetSnapshot) => void;
  onToggleLockSlot: (slotId: string) => void;
  onToggleOffDay: () => void;
  onToggleStrictNoOverflow: () => void;
  onResetDistribution: () => void;
  onResetItemPreference: (itemKey: string) => void;
  onResetAllPreferences: () => void;
  selectedItemKey: string | null;
  hasLearnedPrefForSelectedItem: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View
      testID="routing-budgets-panel"
      className="mt-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/90"
    >
      <RoutingModeSwitches
        offDayMode={snapshot.offDayMode}
        strictNoOverflow={snapshot.strictNoOverflow}
        flexibilityMarginKcal={snapshot.flexibilityMarginKcal}
        onToggleOffDay={onToggleOffDay}
        onToggleStrictNoOverflow={onToggleStrictNoOverflow}
      />
      <RoutingReadOnlyStrip snapshot={snapshot} trendLabel={trendLabel} />
      {snapshot.isOverDailyGoal ? (
        <Text className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
          {t("home.addMeal.routing.REAL_OVERAGE_LABEL", {
            kcal: snapshot.realOverageKcal,
          })}
        </Text>
      ) : null}
      {snapshot.hasLockedOverflow ? (
        <Text className="text-[11px] font-semibold text-red-700 dark:text-red-300">
          {t("home.addMeal.routing.LOCKED_OVERFLOW_LABEL", {
            kcal: snapshot.lockedOverflowKcal,
          })}
        </Text>
      ) : null}
      <RoutingSlotBudgetList
        snapshot={snapshot}
        isDark={isDark}
        isRTL={isRTL}
        editingSlotId={editingSlotId}
        draftTargetText={draftTargetText}
        slotLabelResolver={slotLabelResolver}
        onChangeDraftTarget={onChangeDraftTarget}
        onApplyEdit={onApplyEdit}
        onAbsorbDelta={onAbsorbDelta}
        onBeginEdit={onBeginEdit}
        onToggleLockSlot={onToggleLockSlot}
      />
      <RoutingResetActions
        selectedItemKey={selectedItemKey}
        hasLearnedPrefForSelectedItem={hasLearnedPrefForSelectedItem}
        onResetDistribution={onResetDistribution}
        onResetItemPreference={onResetItemPreference}
        onResetAllPreferences={onResetAllPreferences}
      />
    </View>
  );
}
