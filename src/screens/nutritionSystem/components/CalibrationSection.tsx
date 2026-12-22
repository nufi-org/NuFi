import { memo, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  formatLocalIsoDate,
  summarizeWeeklyScheduleState,
} from "@/src/utils/nutritionSystem";
import type {
  CalibrationCheckIn,
  DailyStateTag,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import Button from "@/src/components/Button";
import {
  MetricRow,
  NoticeBanner,
  NumericField,
  SectionCard,
  SwitchRow,
  TextField,
} from "./FormControls";

const DEFAULT_VISIBLE_CHECKINS = 5;

const formatSigned = (val: number) => (val > 0 ? `+${val}` : `${val}`);
const formatBullet = (text: string) => `• ${text}`;

const CheckInRow = memo(function CheckInRow({
  item,
  kgUnit,
  kcalUnit,
  deleteLabel,
  onRemove,
}: {
  item: CalibrationCheckIn;
  kgUnit: string;
  kcalUnit: string;
  deleteLabel: string;
  onRemove: (id: string) => void;
}) {
    const summaryText = `${item.date} · ${item.morningWeightKg} ${kgUnit} · ${item.caloriesLogged} ${kcalUnit} (${item.adherencePct}%)`;
    return (
      <View className="flex-row items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
        <Text className="flex-1 text-xs text-gray-800 dark:text-gray-200">
          {summaryText}
        </Text>
        <Pressable onPress={() => onRemove(item.id)}>
          <Text className="text-xs font-semibold text-rose-600 dark:text-rose-400">
            {deleteLabel}
          </Text>
        </Pressable>
      </View>
    );
});

const CalibrationSection = memo(function CalibrationSection() {
  const { t } = useTranslation();
  const sex = useNutritionSystemStore((s) => s.state.profile.sex);
  const profileWeightKg = useNutritionSystemStore(
    (s) => s.state.profile.weightKg,
  );
  const weeklySchedule = useNutritionSystemStore((s) => s.state.weeklySchedule);
  const checkIns = useNutritionSystemStore((s) => s.state.checkIns);
  const calSettings = useNutritionSystemStore((s) => s.state.calibration);
  const cal = useNutritionSystemStore((s) => s.plan.calibration);
  const weeklyAverageTargetKcal = useNutritionSystemStore(
    (s) => s.plan.macros.weeklyAverageTargetKcal,
  );

  const addCheckIn = useNutritionSystemStore((s) => s.addCheckIn);
  const removeCheckIn = useNutritionSystemStore((s) => s.removeCheckIn);
  const updateCalibration = useNutritionSystemStore((s) => s.updateCalibration);
  const applyRecommendedAdjustment = useNutritionSystemStore(
    (s) => s.applyRecommendedAdjustment,
  );
  const markComprehensiveReviewDone = useNutritionSystemStore(
    (s) => s.markComprehensiveReviewDone,
  );

  const [date, setDate] = useState(() => formatLocalIsoDate());
  const [morningWeightKg, setMorningWeightKg] = useState<number | null>(
    profileWeightKg,
  );
  const [waistCm, setWaistCm] = useState<number | null>(null);
  const [caloriesLogged, setCaloriesLogged] = useState<number | null>(
    weeklyAverageTargetKcal,
  );
  const [adherencePct, setAdherencePct] = useState<number | null>(90);
  const [sleepHours, setSleepHours] = useState<number | null>(null);
  const [fasted, setFasted] = useState(true);
  const [hydrationConsistent, setHydrationConsistent] = useState(true);
  const [hasSymptoms, setHasSymptoms] = useState(false);
  const [showAllCheckIns, setShowAllCheckIns] = useState(false);

  const weeklySummary = useMemo(
    () => summarizeWeeklyScheduleState(weeklySchedule),
    [weeklySchedule],
  );
  const activeSummaryTags = useMemo(
    () =>
      (
        Object.entries(weeklySummary.tagCounts) as [DailyStateTag, number][]
      ).filter(([tag]) => tag !== "menstrual_shift" || sex === "female"),
    [sex, weeklySummary.tagCounts],
  );

  const visibleCheckIns = useMemo(() => {
    const reversed = [...checkIns].reverse();
    return showAllCheckIns
      ? reversed
      : reversed.slice(0, DEFAULT_VISIBLE_CHECKINS);
  }, [checkIns, showAllCheckIns]);

  const handleSaveCheckIn = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) return;
    if (!morningWeightKg || morningWeightKg <= 20) return;
    addCheckIn({
      date: date.trim(),
      morningWeightKg,
      waistCm: waistCm && waistCm > 0 ? waistCm : null,
      caloriesLogged: caloriesLogged ?? weeklyAverageTargetKcal,
      adherencePct: Math.min(100, Math.max(0, adherencePct ?? 90)),
      fastedMorningWeighIn: fasted,
      hydrationConsistent,
      sleepHours: sleepHours && sleepHours > 0 ? sleepHours : null,
      hasSymptomsOrDisruption: hasSymptoms,
    });
  };

  const formatWeeklyTagBadge = (tag: DailyStateTag, count: number) =>
    `${t(`nutritionSystem.schedule.tags.${tag}`)} (${count})`;

  const kgUnit = t("General.KG");
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const deleteLabel = t("nutritionSystem.calibration.deleteCheckIn");

  const hasDelta = cal.estimatedVsTrueDeltaKcal !== null;
  const hasTrend = cal.weightTrendKgPerWeek !== null;
  const hasAvgIntake = cal.avgIntakeInWindowKcal !== null;

  return (
    <View className="gap-4">
      <FocusHighlight id="calibration-stability">
        <SectionCard
          title={t("nutritionSystem.calibration.stabilityTitle")}
          subtitle={t("nutritionSystem.calibration.stabilityScore", {
            score: cal.stability.score,
          })}
        >
          <NoticeBanner
            tone={cal.stability.isStable ? "success" : "warning"}
            body={
              cal.stability.isStable
                ? t("nutritionSystem.calibration.stableBadge")
                : t("nutritionSystem.calibration.unstableBadge")
            }
          />

          <View className="gap-1.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            {(
              Object.entries(cal.stability.checks) as [
                keyof typeof cal.stability.checks,
                boolean,
              ][]
            ).map(([key, passed]) => (
              <View key={key} className="flex-row items-center gap-2 py-0.5">
                <Ionicons
                  name={passed ? "checkmark-circle" : "ellipse-outline"}
                  size={16}
                  color={passed ? "#10B981" : "#9CA3AF"}
                />
                <Text className="flex-1 text-xs text-gray-800 dark:text-gray-200">
                  {t(`nutritionSystem.calibration.checks.${key}`)}
                </Text>
              </View>
            ))}
          </View>

          {cal.stability.blockerKeys.length > 0 ? (
            <View className="gap-1">
              {cal.stability.blockerKeys.map((blockerKey) => (
                <Text
                  key={blockerKey}
                  className="text-xs leading-4 text-amber-700 dark:text-amber-300"
                >
                  {formatBullet(t(blockerKey))}
                </Text>
              ))}
            </View>
          ) : null}
        </SectionCard>
      </FocusHighlight>

      {/* Weekly Adherence & Optional State Tag Summary */}
      <FocusHighlight id="calibration-weekly-review">
        <SectionCard
          title={t("nutritionSystem.calibration.weeklyReviewStateTitle")}
          subtitle={t("nutritionSystem.calibration.weeklyAdherenceRow", {
            planned: weeklySummary.adherenceCounts.as_planned,
            adjusted: weeklySummary.adherenceCounts.adjusted,
            missed: weeklySummary.adherenceCounts.missed,
            notes: weeklySummary.notesDaysCount,
          })}
        >
          {activeSummaryTags.length > 0 ? (
            <View className="flex-row flex-wrap gap-1.5">
              {activeSummaryTags.map(([tag, count]) => (
                <View
                  key={tag}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 dark:border-emerald-800 dark:bg-emerald-950/40"
                >
                  <Text className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                    {formatWeeklyTagBadge(tag, count)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text className="text-xs text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.calibration.weeklyNoTagsNotice")}
            </Text>
          )}
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="calibration-true-tdee">
        <SectionCard
          title={t("nutritionSystem.calibration.trueTdeeTitle")}
          subtitle={t("nutritionSystem.calibration.shiftExclusionNote", {
            excluded: cal.excludedShiftDays,
            analyzable: cal.analyzableDays,
          })}
        >
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.calibration.trueTdeeTitle")}
              value={
                cal.trueTdeeReady && cal.trueTdeeKcal !== null
                  ? `${cal.trueTdeeKcal} ${kcalUnit}`
                  : t("nutritionSystem.calibration.trueTdeePending")
              }
              highlight={cal.trueTdeeReady}
              isLast={!hasDelta && !hasTrend && !hasAvgIntake}
            />
            {hasDelta && cal.estimatedVsTrueDeltaKcal !== null ? (
              <MetricRow
                label={t("nutritionSystem.calibration.estimatedDelta", {
                  delta: formatSigned(cal.estimatedVsTrueDeltaKcal),
                })}
                value=""
                isLast={!hasTrend && !hasAvgIntake}
              />
            ) : null}
            {hasTrend && cal.weightTrendKgPerWeek !== null ? (
              <MetricRow
                label={t("nutritionSystem.calibration.weightTrend", {
                  trend: formatSigned(cal.weightTrendKgPerWeek),
                })}
                value=""
                isLast={!hasAvgIntake}
              />
            ) : null}
            {hasAvgIntake && cal.avgIntakeInWindowKcal !== null ? (
              <MetricRow
                label={t("nutritionSystem.calibration.avgIntake", {
                  kcal: cal.avgIntakeInWindowKcal,
                })}
                value=""
                isLast
              />
            ) : null}
          </View>
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="calibration-adjustment">
        <SectionCard title={t("nutritionSystem.calibration.adjustmentTitle")}>
          <NoticeBanner tone="info" body={t(cal.adjustmentReasonKey)} />

          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.calibration.recommendedDelta", {
                delta: formatSigned(cal.recommendedAdjustmentKcal),
              })}
              value=""
              highlight={cal.recommendedAdjustmentKcal !== 0}
            />
            <MetricRow
              label={t("nutritionSystem.calibration.currentManualAdj", {
                delta: formatSigned(calSettings.manualCalorieAdjustmentKcal),
              })}
              value=""
              isLast
            />
          </View>

          {cal.recommendedAdjustmentKcal !== 0 ? (
            <Button
              label={t("nutritionSystem.calibration.applyAdjustment", {
                delta: formatSigned(cal.recommendedAdjustmentKcal),
              })}
              onPress={applyRecommendedAdjustment}
            />
          ) : null}

          <NumericField
            label={t("nutritionSystem.calibration.weeksInDeficit")}
            value={calSettings.weeksInDeficit}
            decimal={false}
            min={0}
            max={52}
            onChangeNumber={(v) =>
              updateCalibration({ weeksInDeficit: v ?? 0 })
            }
          />

          {cal.comprehensiveReviewDue ? (
            <NoticeBanner
              tone="warning"
              body={t("nutritionSystem.calibration.reviewDueNotice")}
            />
          ) : null}

          {cal.dietBreakRecommended ? (
            <NoticeBanner
              tone="warning"
              body={t("nutritionSystem.calibration.dietBreakNotice")}
            />
          ) : null}

          <Pressable
            onPress={markComprehensiveReviewDone}
            className="items-center rounded-xl border border-emerald-600 py-2.5 dark:border-lime-500"
          >
            <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
              {t("nutritionSystem.calibration.markReviewDone")}
            </Text>
          </Pressable>
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="calibration-checkin">
        <SectionCard title={t("nutritionSystem.calibration.logCheckInTitle")}>
          <TextField
            label={t("nutritionSystem.calibration.dateLabel")}
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            debounceMs={0}
          />

          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.calibration.morningWeightLabel")}
                value={morningWeightKg}
                decimal
                min={25}
                max={350}
                debounceMs={0}
                onChangeNumber={setMorningWeightKg}
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.calibration.waistLabel")}
                value={waistCm}
                decimal
                min={40}
                max={200}
                debounceMs={0}
                onChangeNumber={setWaistCm}
              />
            </View>
          </View>

          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.calibration.caloriesLabel")}
                value={caloriesLogged}
                decimal={false}
                min={500}
                max={8000}
                debounceMs={0}
                onChangeNumber={setCaloriesLogged}
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.calibration.adherenceLabel")}
                value={adherencePct}
                decimal={false}
                min={0}
                max={100}
                debounceMs={0}
                onChangeNumber={setAdherencePct}
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.calibration.sleepLabel")}
                value={sleepHours}
                decimal
                min={0}
                max={16}
                placeholder="7.5"
                debounceMs={0}
                onChangeNumber={setSleepHours}
              />
            </View>
          </View>

          <SwitchRow
            label={t("nutritionSystem.calibration.fastedToggle")}
            value={fasted}
            onValueChange={setFasted}
          />
          <SwitchRow
            label={t("nutritionSystem.calibration.hydrationToggle")}
            value={hydrationConsistent}
            onValueChange={setHydrationConsistent}
          />
          <SwitchRow
            label={t("nutritionSystem.calibration.symptomsToggle")}
            value={hasSymptoms}
            onValueChange={setHasSymptoms}
          />

          <Button
            label={t("nutritionSystem.calibration.addCheckInBtn")}
            onPress={handleSaveCheckIn}
          />

          {checkIns.length > 0 ? (
            <View className="gap-1.5 pt-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
                  {t("nutritionSystem.calibration.recentCheckIns", {
                    count: checkIns.length,
                  })}
                </Text>
                {checkIns.length > DEFAULT_VISIBLE_CHECKINS ? (
                  <Pressable
                    onPress={() => setShowAllCheckIns((prev) => !prev)}
                    className="px-1 py-0.5"
                  >
                    <Text className="text-xs font-semibold text-emerald-700 dark:text-lime-400">
                      {showAllCheckIns
                        ? t("nutritionSystem.calibration.showFewerCheckIns")
                        : t("nutritionSystem.calibration.showAllCheckIns", {
                            count: checkIns.length,
                          })}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {visibleCheckIns.map((item) => (
                <CheckInRow
                  key={item.id}
                  item={item}
                  kgUnit={kgUnit}
                  kcalUnit={kcalUnit}
                  deleteLabel={deleteLabel}
                  onRemove={removeCheckIn}
                />
              ))}
            </View>
          ) : null}
        </SectionCard>
      </FocusHighlight>
    </View>
  );
});

export default CalibrationSection;
