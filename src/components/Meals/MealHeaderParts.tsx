import { translateText } from "@/src/i18n";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export const roundHeaderNumber = (value: unknown): number =>
  Math.round(Number(value) || 0);

const resolveLockIconColor = (isLocked: boolean, isDark: boolean): string => {
  if (isLocked) return isDark ? "#6EE7B7" : "#047857";
  return isDark ? "#D1D5DB" : "#4B5563";
};

const resolveEditorIconColor = (isEditorOpen: boolean, isDark: boolean): string => {
  if (isEditorOpen) return isDark ? "#7DD3FC" : "#0369A1";
  return isDark ? "#D1D5DB" : "#4B5563";
};

const getDeltaToneClass = (roundedDelta: number): string => {
  if (roundedDelta > 0) return "text-amber-700 dark:text-amber-300";
  if (roundedDelta < 0) return "text-emerald-700 dark:text-emerald-300";
  return "text-slate-500 dark:text-slate-300";
};

function renderHeaderIconButton(params: {
  testID: string;
  label: string;
  onPress: () => void;
  active: boolean;
  activeClass: string;
  iconName: React.ComponentProps<typeof Ionicons>["name"];
  iconColor: string;
}) {
  return (
    <Pressable
      testID={params.testID}
      accessibilityRole="button"
      accessibilityLabel={params.label}
      onPress={params.onPress}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={{ minWidth: 38, minHeight: 38 }}
      className={`items-center justify-center rounded-lg px-2 ${
        params.active
          ? params.activeClass
          : "bg-gray-200/70 dark:bg-gray-600/60"
      }`}
    >
      <Ionicons name={params.iconName} size={15} color={params.iconColor} />
    </Pressable>
  );
}

export function LockSlotButton(props: {
  title: string;
  mealTime: string;
  isDark: boolean;
  isLocked: boolean;
  onToggleLock: (slotId: string) => void;
}) {
  const { t } = useTranslation();
  const { title, mealTime, isDark, isLocked } = props;
  const label = isLocked
    ? t("MealsLive.UNLOCK_SLOT_A11Y", { slot: title })
    : t("MealsLive.LOCK_SLOT_A11Y", { slot: title });
  return renderHeaderIconButton({
    testID: `meal-lock-btn-${mealTime}`,
    label,
    onPress: () => props.onToggleLock(mealTime),
    active: isLocked,
    activeClass: "bg-emerald-100 dark:bg-emerald-950/70",
    iconName: isLocked ? "lock-closed" : "lock-open-outline",
    iconColor: resolveLockIconColor(isLocked, isDark),
  });
}

export function RebalanceSlotButton(props: {
  title: string;
  mealTime: string;
  isDark: boolean;
  isEditorOpen: boolean;
  onToggleEditor: (slotId: string) => void;
}) {
  const { t } = useTranslation();
  const { title, mealTime, isDark, isEditorOpen } = props;
  return renderHeaderIconButton({
    testID: `meal-rebalance-btn-${mealTime}`,
    label: t("MealsLive.EDIT_TARGET_A11Y", { slot: title }),
    onPress: () => props.onToggleEditor(mealTime),
    active: isEditorOpen,
    activeClass: "bg-sky-100 dark:bg-sky-950/70",
    iconName: "options-outline",
    iconColor: resolveEditorIconColor(isEditorOpen, isDark),
  });
}

export function MealHeaderTitleBlock(props: {
  title: string;
  mealTime: string;
  isRTL: boolean;
  headerBadgeText: string;
  deltaText: string | null;
  roundedDelta: number;
  isLocked: boolean;
}) {
  const { t } = useTranslation();
  const {
    title,
    mealTime,
    isRTL,
    headerBadgeText,
    deltaText,
    roundedDelta,
    isLocked,
  } = props;
  const textAlign = isRTL ? "right" : "left";
  return (
    <View className="min-w-0 flex-1">
      <Text
        style={{ textAlign }}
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
  );
}
