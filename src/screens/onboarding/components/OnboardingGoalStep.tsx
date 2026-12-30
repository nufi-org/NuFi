import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { I18nManager, Pressable, Text, View } from "react-native";

export type OnboardingGoalStepProps = {
  goal: NutritionGoal;
  goalPace: GoalPace;
  onSelectGoal: (nextGoal: NutritionGoal) => void;
  onSelectGoalPace: (nextPace: GoalPace) => void;
};

type GoalOptionConfig = {
  value: NutritionGoal;
  labelKey: string;
  icon: "remove-circle-outline" | "trending-up-outline" | "trending-down-outline";
};

const GOAL_OPTIONS: readonly GoalOptionConfig[] = [
  {
    value: "maintain",
    labelKey: "nutritionSystem.body.goals.maintain",
    icon: "remove-circle-outline",
  },
  {
    value: "bulk",
    labelKey: "nutritionSystem.body.goals.bulk",
    icon: "trending-up-outline",
  },
  {
    value: "cut",
    labelKey: "nutritionSystem.body.goals.cut",
    icon: "trending-down-outline",
  },
];

const PACE_OPTIONS: readonly { value: GoalPace; labelKey: string }[] = [
  {
    value: "conservative",
    labelKey: "nutritionSystem.body.paces.conservative",
  },
  {
    value: "moderate",
    labelKey: "nutritionSystem.body.paces.moderate",
  },
  {
    value: "aggressive",
    labelKey: "nutritionSystem.body.paces.aggressive",
  },
];

function GoalOptionButton(props: {
  option: GoalOptionConfig;
  isSelected: boolean;
  isDark: boolean;
  label: string;
  onSelect: (value: NutritionGoal) => void;
}) {
  const { option, isSelected, isDark, label, onSelect } = props;
  const containerClass = isSelected
    ? "border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
    : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800";
  const textClass = isSelected
    ? "text-emerald-700 dark:text-emerald-300"
    : "text-gray-600 dark:text-gray-300";
  const iconColor = isSelected ? "#10B981" : isDark ? "#9CA3AF" : "#6B7280";
  return (
    <Pressable
      testID={`onboarding-goal-${option.value}`}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={() => onSelect(option.value)}
      className={`min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-2 active:opacity-80 ${containerClass}`}
    >
      <Ionicons name={option.icon} size={17} color={iconColor} />
      <Text numberOfLines={1} className={`text-xs font-semibold ${textClass}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function PaceOptionButton(props: {
  option: { value: GoalPace; labelKey: string };
  isSelected: boolean;
  label: string;
  onSelect: (value: GoalPace) => void;
}) {
  const { option, isSelected, label, onSelect } = props;
  const containerClass = isSelected
    ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
    : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800";
  const textClass = isSelected ? "text-white dark:text-black" : "text-gray-700 dark:text-gray-300";
  return (
    <Pressable
      testID={`onboarding-pace-${option.value}`}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={() => onSelect(option.value)}
      className={`flex-1 items-center justify-center rounded-xl border px-2.5 py-2 active:opacity-80 ${containerClass}`}
    >
      <Text numberOfLines={1} className={`text-xs font-semibold ${textClass}`}>
        {label}
      </Text>
    </Pressable>
  );
}

export const OnboardingGoalStep = ({
  goal,
  goalPace,
  onSelectGoal,
  onSelectGoalPace,
}: OnboardingGoalStepProps) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const currentLanguage = i18n.resolvedLanguage ?? i18n.language;
  const isRTL = i18n.dir(currentLanguage) === "rtl" || I18nManager.isRTL;

  return (
    <View
      testID="onboarding-goal-section"
      className="gap-2.5 rounded-2xl border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-900/60"
    >
      <View className="flex-row items-center gap-1.5">
        <Ionicons name="flag-outline" size={16} color="#10B981" />
        <Text
          style={{ textAlign: isRTL ? "right" : "left" }}
          className="text-sm font-semibold text-gray-800 dark:text-gray-200"
        >
          {t("nutritionSystem.body.goal")}
        </Text>
      </View>

      <View className="flex-row gap-2">
        {GOAL_OPTIONS.map((option) => (
          <GoalOptionButton
            key={option.value}
            option={option}
            isSelected={goal === option.value}
            isDark={isDark}
            label={t(option.labelKey)}
            onSelect={onSelectGoal}
          />
        ))}
      </View>

      {goal !== "maintain" ? (
        <View testID="onboarding-pace-section" className="gap-1.5 pt-1">
          <Text
            style={{ textAlign: isRTL ? "right" : "left" }}
            className="text-xs font-semibold text-gray-700 dark:text-gray-300"
          >
            {t("nutritionSystem.body.goalPace")}
          </Text>
          <View className="flex-row gap-2">
            {PACE_OPTIONS.map((option) => (
              <PaceOptionButton
                key={option.value}
                option={option}
                isSelected={goalPace === option.value}
                label={t(option.labelKey)}
                onSelect={onSelectGoalPace}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
};
