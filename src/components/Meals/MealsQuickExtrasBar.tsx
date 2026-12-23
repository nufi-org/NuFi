import { translateText } from "@/src/i18n";
import { toggleLockSlot } from "@/src/screens/addMeal/mealRoutingStore";
import { MealTime } from "@/src/screens/home/types";
import type { SlotBudgetSnapshot } from "@/src/utils/nutritionSystem";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { FocusHighlight } from "../FocusHighlight";
import type { QuickExtraConfig } from "./mealSlotUtils";

export type MealsQuickExtrasBarProps = {
  quickExtraConfigs: readonly QuickExtraConfig[];
  budgetBySlot: ReadonlyMap<string, SlotBudgetSnapshot>;
  isPastDay: boolean;
  isDark: boolean;
  onOpenQuickSlot: (mealTime: MealTime) => void;
};

// Full-width quick additions bar with concise LiveMealSnapshot details beside each slot
export const MealsQuickExtrasBar = ({
  quickExtraConfigs,
  budgetBySlot,
  isPastDay,
  isDark,
  onOpenQuickSlot,
}: MealsQuickExtrasBarProps) => {
  const { t } = useTranslation();

  return (
    <View
      testID="meals-quick-extras-bar"
      className="mt-2 flex-col gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-700/80"
    >
      {quickExtraConfigs.map((cfg) => {
        const slotBudget = budgetBySlot.get(cfg.slotId);
        const consumed = Math.round(slotBudget?.consumed ?? 0);
        const target = Math.round(slotBudget?.target ?? 0);
        const delta = Math.round(slotBudget?.delta ?? 0);
        const isLocked = Boolean(slotBudget?.isLocked);

        const progressLabel =
          target > 0
            ? t("Meals.SLOT_BUDGET_PROGRESS", { consumed, target })
            : t("Meals.EXTRA_LOGGED_CALORIES", { calories: consumed });
        const deltaLabel =
          delta > 0
            ? t("Meals.SLOT_DELTA_POS", { delta })
            : delta < 0
              ? t("Meals.SLOT_DELTA_NEG", { delta })
              : t("MealsLive.SLOT_DELTA_ZERO");

        const quickRow = (
          <View
            key={cfg.slotId}
            testID={`meal-quick-row-${cfg.slotId}`}
            style={{ width: "100%", minHeight: 46 }}
            className={`w-full flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2 ${cfg.containerClass}`}
          >
            <Pressable
              testID={`meal-quick-add-${cfg.slotId}`}
              accessibilityRole="button"
              accessibilityLabel={cfg.label}
              onPress={() => onOpenQuickSlot(cfg.slotId)}
              className="min-w-0 flex-1 flex-row items-center justify-between gap-2 active:opacity-80"
            >
              <View className="flex-row items-center gap-2">
                <Ionicons name={cfg.icon} size={17} color={cfg.iconColor} />
                <Text
                  numberOfLines={1}
                  className={`text-xs font-bold ${cfg.titleClass}`}
                >
                  {cfg.label}
                </Text>
              </View>

              <View
                testID={`meal-quick-meta-${cfg.slotId}`}
                className="flex-row flex-wrap items-center justify-end gap-1"
              >
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className={`text-[11px] font-semibold ${cfg.metaClass}`}
                >
                  {progressLabel}
                </Text>
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className={`text-[11px] font-bold ${
                    delta > 0
                      ? "text-amber-700 dark:text-amber-300"
                      : delta < 0
                        ? "text-emerald-700 dark:text-emerald-300"
                        : cfg.metaClass
                  }`}
                >
                  {translateText("· ")}
                  {deltaLabel}
                </Text>
                {isLocked ? (
                  <View
                    testID={`meal-quick-locked-${cfg.slotId}`}
                    className="rounded-md bg-white/80 px-1.5 py-0.5 dark:bg-black/30"
                  >
                    <Text className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                      {t("Meals.SLOT_LOCKED_SHORT")}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>

            {!isPastDay ? (
              <Pressable
                testID={`meal-quick-lock-${cfg.slotId}`}
                accessibilityRole="button"
                accessibilityLabel={
                  isLocked
                    ? t("MealsLive.UNLOCK_SLOT_A11Y", { slot: cfg.label })
                    : t("MealsLive.LOCK_SLOT_A11Y", { slot: cfg.label })
                }
                onPress={() => toggleLockSlot(cfg.slotId)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ minWidth: 36, minHeight: 36 }}
                className="items-center justify-center rounded-lg bg-white/70 px-1.5 active:opacity-75 dark:bg-black/25"
              >
                <Ionicons
                  name={isLocked ? "lock-closed" : "lock-open-outline"}
                  size={13}
                  color={
                    isLocked
                      ? isDark
                        ? "#6EE7B7"
                        : "#047857"
                      : cfg.iconColor
                  }
                />
              </Pressable>
            ) : null}
          </View>
        );

        if (cfg.slotId === "drink") {
          return (
            <FocusHighlight
              key={cfg.slotId}
              id="home-drink-shortcut"
              borderRadius={12}
            >
              {quickRow}
            </FocusHighlight>
          );
        }

        return quickRow;
      })}
    </View>
  );
};
