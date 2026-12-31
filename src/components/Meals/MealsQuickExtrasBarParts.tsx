import { translateText } from "@/src/i18n";
import { toggleLockSlot } from "@/src/screens/addMeal/mealRoutingStore";
import type { MealTime } from "@/src/screens/home/types";
import type { SlotBudgetSnapshot } from "@/src/utils/nutritionSystem";
import { useModeTokens } from "@/src/modes/useModeTokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { QuickExtraConfig } from "./mealSlotUtils";

interface QuickExtraRowProps {
  cfg: QuickExtraConfig;
  slotBudget: SlotBudgetSnapshot | undefined;
  isPastDay: boolean;
  isDark: boolean;
  onOpenQuickSlot: (mealTime: MealTime) => void;
}

const resolveProgressLabel = (
  t: ReturnType<typeof useTranslation>["t"],
  consumed: number,
  target: number,
): string =>
  target > 0
    ? t("Meals.SLOT_BUDGET_PROGRESS", { consumed, target })
    : t("Meals.EXTRA_LOGGED_CALORIES", { calories: consumed });

const resolveDeltaLabel = (
  t: ReturnType<typeof useTranslation>["t"],
  delta: number,
): string => {
  if (delta > 0) return t("Meals.SLOT_DELTA_POS", { delta });
  if (delta < 0) return t("Meals.SLOT_DELTA_NEG", { delta });
  return t("MealsLive.SLOT_DELTA_ZERO");
};

const resolveDeltaToneClass = (delta: number, metaClass: string): string => {
  if (delta > 0) return "text-amber-700 dark:text-amber-300";
  if (delta < 0) return "text-emerald-700 dark:text-emerald-300";
  return metaClass;
};

const resolveLockIconColor = (
  isLocked: boolean,
  isDark: boolean,
  fallback: string,
): string => {
  if (!isLocked) return fallback;
  return isDark ? "#6EE7B7" : "#047857";
};

function QuickExtraLockButton(props: {
  cfg: QuickExtraConfig;
  isDark: boolean;
  isLocked: boolean;
}) {
  const { t } = useTranslation();
  const { cfg, isDark, isLocked } = props;
  return (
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
        color={resolveLockIconColor(isLocked, isDark, cfg.iconColor)}
      />
    </Pressable>
  );
}

function QuickExtraMeta(props: {
  cfg: QuickExtraConfig;
  progressLabel: string;
  delta: number;
  deltaLabel: string;
  isLocked: boolean;
}) {
  const { t } = useTranslation();
  const { cfg, progressLabel, delta, deltaLabel, isLocked } = props;
  return (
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
        className={`text-[11px] font-bold ${resolveDeltaToneClass(delta, cfg.metaClass)}`}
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
  );
}

export function QuickExtraRow({
  cfg,
  slotBudget,
  isPastDay,
  isDark,
  onOpenQuickSlot,
}: QuickExtraRowProps) {
  const { t } = useTranslation();
  const consumed = Math.round(slotBudget?.consumed ?? 0);
  const target = Math.round(slotBudget?.target ?? 0);
  const delta = Math.round(slotBudget?.delta ?? 0);
  const isLocked = Boolean(slotBudget?.isLocked);
  const progressLabel = resolveProgressLabel(t, consumed, target);
  const deltaLabel = resolveDeltaLabel(t, delta);
  const tokens = useModeTokens();
  return (
    <View
      testID={`meal-quick-row-${cfg.slotId}`}
      style={{ width: "100%", minHeight: 46 }}
      className={`w-full flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2 ${cfg.containerClass}`}
    >
      <Pressable
        testID={`meal-quick-add-${cfg.slotId}`}
        accessibilityRole="button"
        accessibilityLabel={cfg.label}
        onPress={() => onOpenQuickSlot(cfg.slotId)}
        style={{ minHeight: Math.max(24, tokens.targetSize) }}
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
        <QuickExtraMeta
          cfg={cfg}
          progressLabel={progressLabel}
          delta={delta}
          deltaLabel={deltaLabel}
          isLocked={isLocked}
        />
      </Pressable>
      {!isPastDay ? (
        <QuickExtraLockButton cfg={cfg} isDark={isDark} isLocked={isLocked} />
      ) : null}
    </View>
  );
}
