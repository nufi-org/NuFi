import type { TranslateFn } from "@/src/utils/nutritionSystem";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import IconButton from "../IconButton";
import type { MealsProps } from "./types";
import {
  LockSlotButton,
  MealHeaderTitleBlock,
  RebalanceSlotButton,
  roundHeaderNumber,
} from "./MealHeaderParts";

const MAX_SLOT_TARGET_KCAL = 20000;

const resolveHeaderBadgeText = ({
  t,
  isSupplementCategory,
  isFlexibleExtra,
  itemCount,
  roundedCalories,
  roundedTarget,
}: {
  t: TranslateFn;
  isSupplementCategory?: boolean;
  isFlexibleExtra: boolean;
  itemCount: number;
  roundedCalories: number;
  roundedTarget: number;
}): string => {
  if (isSupplementCategory) {
    return t("Meals.SUPPLEMENTS_COUNT", { count: itemCount });
  }
  if (roundedTarget > 0) {
    return t("Meals.SLOT_BUDGET_PROGRESS", {
      consumed: roundedCalories,
      target: roundedTarget,
    });
  }
  if (isFlexibleExtra) {
    return t("Meals.EXTRA_LOGGED_CALORIES", { calories: roundedCalories });
  }
  return `${roundedCalories} ${t("General.CAL")}`;
};

const resolveHeaderDeltaText = (
  t: TranslateFn,
  isSupplementCategory: boolean | undefined,
  roundedDelta: number,
): string | null => {
  if (isSupplementCategory) {
    return null;
  }
  if (roundedDelta > 0) {
    return t("Meals.SLOT_DELTA_POS", { delta: roundedDelta });
  }
  if (roundedDelta < 0) {
    return t("Meals.SLOT_DELTA_NEG", { delta: roundedDelta });
  }
  return t("MealsLive.SLOT_DELTA_ZERO");
};

type MealHeaderActionsProps = {
  title: string;
  mealTime: string;
  isDark: boolean;
  isLocked: boolean;
  isPastDay: boolean;
  isSupplementCategory?: boolean;
  isEditorOpen: boolean;
  onToggleLock?: (slotId: string) => void;
  onToggleEditor?: (slotId: string) => void;
  onAddMeal: () => void;
};

const MealHeaderActions = ({
  title,
  mealTime,
  isDark,
  isLocked,
  isPastDay,
  isSupplementCategory,
  isEditorOpen,
  onToggleLock,
  onToggleEditor,
  onAddMeal,
}: MealHeaderActionsProps) => {
  const showEditControls = !isSupplementCategory && !isPastDay;
  const showLock = showEditControls && Boolean(onToggleLock);
  const showEditor = showEditControls && Boolean(onToggleEditor);
  return (
    <View className="flex-row items-center gap-1">
      {showLock && onToggleLock ? (
        <LockSlotButton
          title={title}
          mealTime={mealTime}
          isDark={isDark}
          isLocked={isLocked}
          onToggleLock={onToggleLock}
        />
      ) : null}
      {showEditor && onToggleEditor ? (
        <RebalanceSlotButton
          title={title}
          mealTime={mealTime}
          isDark={isDark}
          isEditorOpen={isEditorOpen}
          onToggleEditor={onToggleEditor}
        />
      ) : null}
      <IconButton
        testID={`meal-add-btn-${mealTime}`}
        icon={
          <Ionicons name="add" size={18} color={isDark ? "white" : "black"} />
        }
        onPress={onAddMeal}
      />
    </View>
  );
};

type MealHeaderTargetEditorProps = {
  mealTime: string;
  roundedTarget: number;
  roundedDelta: number;
  onApplyTarget?: (slotId: string, nextTarget: number) => void;
  onAbsorbDelta?: (slotId: string, deltaKcal: number) => void;
};

const MealHeaderTargetEditor = ({
  mealTime,
  roundedTarget,
  roundedDelta,
  onApplyTarget,
  onAbsorbDelta,
}: MealHeaderTargetEditorProps) => {
  const { t } = useTranslation();
  const [targetDraft, setTargetDraft] = useState<string | null>(null);
  const targetInput = targetDraft ?? String(Math.max(0, roundedTarget));
  const parsedTarget = Number(targetInput.replace(/[^\d.]/g, ""));
  const canApplyTarget =
    Number.isFinite(parsedTarget) &&
    parsedTarget >= 0 &&
    parsedTarget <= MAX_SLOT_TARGET_KCAL;

  return (
    <View
      testID={`meal-slot-editor-${mealTime}`}
      className="mt-1 flex-row flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2 dark:border-sky-800/60 dark:bg-sky-950/30"
    >
      <Text className="text-[11px] font-semibold text-sky-900 dark:text-sky-200">
        {t("MealsLive.TARGET_INPUT_LABEL")}
      </Text>
      <TextInput
        testID={`meal-target-input-${mealTime}`}
        value={targetInput}
        onChangeText={setTargetDraft}
        keyboardType="numeric"
        accessibilityLabel={t("MealsLive.TARGET_INPUT_LABEL")}
        style={{ fontVariant: ["tabular-nums"], minWidth: 72 }}
        className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-center text-xs font-bold text-gray-900 dark:border-sky-700 dark:bg-gray-900 dark:text-white"
      />
      <Pressable
        testID={`meal-target-apply-${mealTime}`}
        accessibilityRole="button"
        disabled={!canApplyTarget}
        onPress={() => {
          if (canApplyTarget && onApplyTarget) {
            setTargetDraft(null);
            onApplyTarget(mealTime, Math.round(parsedTarget));
          }
        }}
        className={`rounded-lg px-2.5 py-1.5 ${
          canApplyTarget ? "bg-sky-600 active:opacity-85" : "bg-sky-600/40"
        }`}
      >
        <Text className="text-[11px] font-bold text-white">
          {t("MealsLive.APPLY_TARGET")}
        </Text>
      </Pressable>

      {roundedDelta !== 0 && onAbsorbDelta ? (
        <Pressable
          testID={`meal-absorb-btn-${mealTime}`}
          accessibilityRole="button"
          onPress={() => onAbsorbDelta(mealTime, roundedDelta)}
          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 active:opacity-85 dark:border-amber-700/70 dark:bg-amber-950/40"
        >
          <Text className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
            {t("MealsLive.ABSORB_DELTA", {
              delta: roundedDelta > 0 ? `+${roundedDelta}` : roundedDelta,
            })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

// Header component for each meal section showing title, live target/consumed/delta, lock, inline rebalance, and add button
export const MealHeader = ({
  title,
  calories,
  targetCalories = 0,
  deltaCalories = 0,
  isLocked = false,
  isPastDay = false,
  mealTime,
  startDate,
  endDate,
  isSupplementCategory,
  isFlexibleExtra = false,
  itemCount = 0,
  isEditorOpen = false,
  onToggleLock,
  onToggleEditor,
  onApplyTarget,
  onAbsorbDelta,
}: MealsProps) => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const roundedCalories = roundHeaderNumber(calories);
  const roundedTarget = roundHeaderNumber(targetCalories);
  const roundedDelta = roundHeaderNumber(deltaCalories);
  const handleAddMeal = () => {
    router.push({
      pathname: `/addMeal`,
      params: { mealTime, startDate, endDate },
    });
  };
  const headerBadgeText = resolveHeaderBadgeText({
    t,
    isSupplementCategory,
    isFlexibleExtra,
    itemCount,
    roundedCalories,
    roundedTarget,
  });
  const deltaText = resolveHeaderDeltaText(t, isSupplementCategory, roundedDelta);
  const showEditor = isEditorOpen && !isSupplementCategory && !isPastDay;
  return (
    <View>
      <View
        testID={`meal-section-header-${mealTime}`}
        className="flex-row items-center justify-between gap-2 rounded-lg bg-gray-100 px-2 py-1.5 dark:bg-gray-700"
      >
        <MealHeaderTitleBlock
          title={title}
          mealTime={mealTime}
          isRTL={isRTL}
          headerBadgeText={headerBadgeText}
          deltaText={deltaText}
          roundedDelta={roundedDelta}
          isLocked={isLocked}
        />
        <MealHeaderActions
          title={title}
          mealTime={mealTime}
          isDark={isDark}
          isLocked={isLocked}
          isPastDay={isPastDay}
          isSupplementCategory={isSupplementCategory}
          isEditorOpen={isEditorOpen}
          onToggleLock={onToggleLock}
          onToggleEditor={onToggleEditor}
          onAddMeal={handleAddMeal}
        />
      </View>
      {showEditor ? (
        <MealHeaderTargetEditor
          key={mealTime}
          mealTime={mealTime}
          roundedTarget={roundedTarget}
          roundedDelta={roundedDelta}
          onApplyTarget={onApplyTarget}
          onAbsorbDelta={onAbsorbDelta}
        />
      ) : null}
    </View>
  );
};
