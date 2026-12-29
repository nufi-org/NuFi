import { View } from "react-native";
import type {
  LiveMealSnapshot,
  SlotBudgetSnapshot,
} from "@/src/utils/nutritionSystem";
import { RoutingBudgetRow } from "./RoutingBudgetRow";

export function RoutingSlotBudgetList({
  snapshot,
  isDark,
  isRTL,
  editingSlotId,
  draftTargetText,
  slotLabelResolver,
  onChangeDraftTarget,
  onApplyEdit,
  onAbsorbDelta,
  onBeginEdit,
  onToggleLockSlot,
}: {
  snapshot: LiveMealSnapshot;
  isDark: boolean;
  isRTL: boolean;
  editingSlotId: string | null;
  draftTargetText: string;
  slotLabelResolver: (slotId: string) => string;
  onChangeDraftTarget: (value: string) => void;
  onApplyEdit: (slotId: string) => void;
  onAbsorbDelta: (slotId: string, deltaKcal: number) => void;
  onBeginEdit: (budget: SlotBudgetSnapshot) => void;
  onToggleLockSlot: (slotId: string) => void;
}) {
  return (
    <View className="gap-1.5">
      {snapshot.slotBudgets.map((budget) => (
        <RoutingBudgetRow
          key={budget.slotId}
          budget={budget}
          snapshot={snapshot}
          isDark={isDark}
          isRTL={isRTL}
          slotLabel={slotLabelResolver(budget.slotId)}
          isEditing={editingSlotId === budget.slotId}
          draftTargetText={draftTargetText}
          onChangeDraftTarget={onChangeDraftTarget}
          onApplyEdit={onApplyEdit}
          onAbsorbDelta={onAbsorbDelta}
          onBeginEdit={onBeginEdit}
          onToggleLockSlot={onToggleLockSlot}
        />
      ))}
    </View>
  );
}
