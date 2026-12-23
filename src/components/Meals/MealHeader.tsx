import { translateText } from "@/src/i18n";
import type { TranslateFn } from "@/src/utils/nutritionSystem";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import IconButton from "../IconButton";
import type { MealsProps } from "./types";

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

const getDeltaToneClass = (roundedDelta: number): string => {
  if (roundedDelta > 0) {
    return "text-amber-700 dark:text-amber-300";
  }
  if (roundedDelta < 0) {
    return "text-emerald-700 dark:text-emerald-300";
  }
  return "text-slate-500 dark:text-slate-300";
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
  const { t } = useTranslation();
  const showEditControls = !isSupplementCategory && !isPastDay;

  return (
    <View className="flex-row items-center gap-1">
      {showEditControls && onToggleLock ? (
        <Pressable
          testID={`meal-lock-btn-${mealTime}`}
          accessibilityRole="button"
          accessibilityLabel={
            isLocked
              ? t("MealsLive.UNLOCK_SLOT_A11Y", { slot: title })
              : t("MealsLive.LOCK_SLOT_A11Y", { slot: title })
          }
          onPress={() => onToggleLock(mealTime)}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={{ minWidth: 38, minHeight: 38 }}
          className={`items-center justify-center rounded-lg px-2 ${
            isLocked
              ? "bg-emerald-100 dark:bg-emerald-950/70"
              : "bg-gray-200/70 dark:bg-gray-600/60"
          }`}
        >
          <Ionicons
            name={isLocked ? "lock-closed" : "lock-open-outline"}
            size={15}
            color={
              isLocked
                ? isDark
                  ? "#6EE7B7"
                  : "#047857"
                : isDark
                  ? "#D1D5DB"
                  : "#4B5563"
            }
          />
        </Pressable>
      ) : null}

      {showEditControls && onToggleEditor ? (
        <Pressable
          testID={`meal-rebalance-btn-${mealTime}`}
          accessibilityRole="button"
          accessibilityLabel={t("MealsLive.EDIT_TARGET_A11Y", {
            slot: title,
          })}
          onPress={() => onToggleEditor(mealTime)}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          style={{ minWidth: 38, minHeight: 38 }}
          className={`items-center justify-center rounded-lg px-2 ${
            isEditorOpen
              ? "bg-sky-100 dark:bg-sky-950/70"
              : "bg-gray-200/70 dark:bg-gray-600/60"
          }`}
        >
          <Ionicons
            name="options-outline"
            size={15}
            color={
              isEditorOpen
                ? isDark
                  ? "#7DD3FC"
                  : "#0369A1"
                : isDark
                  ? "#D1D5DB"
                  : "#4B5563"
            }
          />
        </Pressable>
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

  const roundedCalories = Math.round(Number(calories) || 0);
  const roundedTarget = Math.round(Number(targetCalories) || 0);
  const roundedDelta = Math.round(Number(deltaCalories) || 0);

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

  const deltaText = resolveHeaderDeltaText(
    t,
    isSupplementCategory,
    roundedDelta,
  );

  return (
    <View>
      <View
        testID={`meal-section-header-${mealTime}`}
        className="flex-row items-center justify-between gap-2 rounded-lg bg-gray-100 px-2 py-1.5 dark:bg-gray-700"
      >
        <View className="min-w-0 flex-1">
          <Text
            style={{ textAlign: isRTL ? "right" : "left" }}
            className="text-base font-semibold text-gray-900 dark:text-gray-100"
          >
            {title}
          </Text>
          <View className="mt-0.5 flex-row flex-wrap items-center gap-1.5">
            <Text
              testID={`meal-slot-progress-${mealTime}`}
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-xs font-medium text-gray-500 dark:text-gray-300"
            >
              {headerBadgeText}
            </Text>
            {deltaText ? (
              <Text
                testID={`meal-slot-delta-${mealTime}`}
                style={{ fontVariant: ["tabular-nums"] }}
                className={`text-[11px] font-bold ${getDeltaToneClass(roundedDelta)}`}
              >
                {translateText("· ")}
                {deltaText}
              </Text>
            ) : null}
            {isLocked ? (
              <View
                testID={`meal-slot-locked-${mealTime}`}
                className="rounded-md bg-emerald-100 px-1.5 py-0.5 dark:bg-emerald-950/70"
              >
                <Text className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                  {t("Meals.SLOT_LOCKED_SHORT")}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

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

      {isEditorOpen && !isSupplementCategory && !isPastDay ? (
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
