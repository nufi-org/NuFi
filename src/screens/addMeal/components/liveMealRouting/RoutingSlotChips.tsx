import { Pressable, ScrollView, Text } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { SlotBudgetSnapshot } from "@/src/utils/nutritionSystem";
import { resolveSlotChipClass, resolveSlotChipTextClass } from "./helpers";

export function RoutingSlotChips({
  slotBudgets,
  activeSlotId,
  offDayMode,
  isDark,
  slotLabelResolver,
  onSelectSlot,
}: {
  slotBudgets: SlotBudgetSnapshot[];
  activeSlotId: string;
  offDayMode: boolean;
  isDark: boolean;
  slotLabelResolver: (slotId: string) => string;
  onSelectSlot: (slotId: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        gap: 6,
        paddingVertical: 2,
        alignItems: "center",
      }}
    >
      {slotBudgets.map((budget) => {
        const isActive = budget.slotId === activeSlotId;
        const label = slotLabelResolver(budget.slotId);
        return (
          <Pressable
            key={budget.slotId}
            testID={`routing-slot-chip-${budget.slotId}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={label}
            onPress={() => onSelectSlot(budget.slotId)}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            style={{ minHeight: 36 }}
            className={`flex-row items-center justify-center gap-1 rounded-full border px-3 py-1.5 ${resolveSlotChipClass({ isActive, isOverCap: budget.isOverCap, offDayMode })}`}
          >
            {budget.isLocked ? (
              <Ionicons
                name="lock-closed"
                size={11}
                color={isActive ? "#FFFFFF" : isDark ? "#CBD5E1" : "#475569"}
              />
            ) : null}
            <Text
              numberOfLines={1}
              className={`text-[11px] font-semibold ${resolveSlotChipTextClass({ isActive, isOverCap: budget.isOverCap, offDayMode })}`}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
