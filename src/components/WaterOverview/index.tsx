import useAddWater from "@/src/query/hooks/useAddWater";
import useWater from "@/src/query/hooks/useWater";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { resolveFocusRingStyle } from "@/src/modes/safety";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { useProportionalScale } from "@/src/utils/scaling";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  formatLocalDateKey,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";

const WaterGlass = ({ filled }: { filled: boolean }) => {
  const { responsiveSize } = useProportionalScale();
  const glassHeight = responsiveSize(56, { min: 48, max: 64 });
  return (
    <View className="flex-1 items-center justify-center">
      {filled ? (
        <Animated.Image
          entering={FadeIn}
          source={require("../../assets/images/water-filled.png")}
          resizeMode="contain"
          style={{ height: glassHeight, width: "100%", maxWidth: 44 }}
        />
      ) : (
        <Animated.Image
          exiting={FadeOut}
          source={require("../../assets/images/water-empty.png")}
          resizeMode="contain"
          style={{ height: glassHeight, width: "100%", maxWidth: 44 }}
        />
      )}
    </View>
  );
};

type WaterOverviewProps = {
  date?: string;
  targetMl?: number;
};

const TOTAL_GLASSES = 8;
const QUICK_ADD_ML = 250;

const parseLocalDateFromKey = (dateKey: string): Date => {
  if (/^\d{4}-\d{2}-\d{2}/.test(dateKey)) {
    const [y, m, d] = dateKey.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date();
};

const isValidTargetMl = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

const resolveHydrationTargetMl = (
  targetMl: number | undefined,
  fallbackTargetMl: number,
): number => (isValidTargetMl(targetMl) ? targetMl : fallbackTargetMl);

const resolveConsumptionRatio = (
  consumedMl: number,
  targetMl: number,
): number => {
  if (targetMl <= 0) return 0;
  return consumedMl / targetMl;
};

const resolveFilledGlasses = (
  consumedMl: number,
  ratio: number,
): number => {
  if (consumedMl <= 0) return 0;
  return Math.min(TOTAL_GLASSES, Math.max(1, Math.round(ratio * TOTAL_GLASSES)));
};

const WaterCupsRow = ({
  filledGlasses,
  resolvedDate,
  accessibilityLabel,
}: {
  filledGlasses: number;
  resolvedDate: string;
  accessibilityLabel: string;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    onPress={() => {
      router.push({
        pathname: "/(auth)/(tabs)/(home)/addWater",
        params: { date: resolvedDate },
      });
    }}
    className="flex-row justify-between"
  >
    {Array.from({ length: TOTAL_GLASSES }, (_, index) => (
      <WaterGlass key={index} filled={index < filledGlasses} />
    ))}
  </Pressable>
);

const WaterOverview = ({ date, targetMl }: WaterOverviewProps) => {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const resolvedDate = date ?? formatLocalDateKey(new Date());
  const { water, isLoading } = useWater({
    date: resolvedDate,
  });
  const { mutate: addWaterMutate, isPending: isAddingWater } = useAddWater();

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const fallbackTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    resolvedDate,
  );

  const resolvedTargetMl = resolveHydrationTargetMl(
    targetMl,
    fallbackTargets.hydrationTargetMl,
  );

  const consumedMl = Math.round(water?.daily_total ?? 0);
  const ratio = resolveConsumptionRatio(consumedMl, resolvedTargetMl);
  const filledGlasses = resolveFilledGlasses(consumedMl, ratio);
  const pct = Math.min(100, Math.round(ratio * 100));
  const pctLabel = `${pct}%`;

  return (
    <View
      testID="water-overview-card"
      style={{
        direction: tokens.direction,
        gap: tokens.spacing.sm,
        padding: tokens.spacing.md,
      }}
      className="gap-2 overflow-hidden rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.dashboard.waterOpenA11y")}
          onPress={() => {
            router.push({
              pathname: "/(auth)/(tabs)/(home)/addWater",
              params: { date: resolvedDate },
            });
          }}
          style={{ minHeight: Math.max(24, tokens.targetSize) }}
          className="flex-1 flex-row items-center justify-between gap-2"
        >
          <Text
            numberOfLines={1}
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-bold text-sky-700 dark:text-sky-300"
          >
            {isLoading
              ? t("foods.loading")
              : t("nutritionSystem.dashboard.waterProgress", {
                  consumed: consumedMl,
                  target: resolvedTargetMl,
                })}
          </Text>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-semibold text-gray-500 dark:text-gray-400"
          >
            {pctLabel}
          </Text>
        </Pressable>
        <Pressable
          testID="water-overview-quick-add"
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.dashboard.waterQuickAddA11y", {
            amount: QUICK_ADD_ML,
          })}
          disabled={isAddingWater || isLoading}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          onPress={() => {
            addWaterMutate({
              amount: QUICK_ADD_ML,
              date: parseLocalDateFromKey(resolvedDate),
            });
          }}
          style={{
            minHeight: Math.max(44, tokens.targetSize),
            paddingHorizontal: tokens.spacing.sm,
            ...resolveFocusRingStyle(tokens),
          }}
          className="flex-row items-center gap-0.5 rounded-lg bg-sky-100 px-2 py-1 active:opacity-75 disabled:opacity-50 dark:bg-sky-900/50"
        >
          <Ionicons name="add" size={13} color="#0284C7" />
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-[11px] font-bold text-sky-800 dark:text-sky-200"
          >
            {t("nutritionSystem.dashboard.waterQuickAddLabel", {
              amount: QUICK_ADD_ML,
            })}
          </Text>
        </Pressable>
      </View>

      <WaterCupsRow
        filledGlasses={filledGlasses}
        resolvedDate={resolvedDate}
        accessibilityLabel={t("nutritionSystem.dashboard.waterOpenA11y")}
      />
    </View>
  );
};

export default WaterOverview;
