import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";
import type {
  AdherenceStatus,
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  EffortMethod,
  MenstrualCyclePhase,
  WakeFeeling,
  WalkingPace,
  WorkMovementLevel,
  WorkoutTiming,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import BedtimePickerField from "@/src/components/BedtimePickerField";
import { resolveCircadianSchedule } from "@/src/utils/aiRecommendations/circadianProfile";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import {
  MultiSelectChips,
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  TextField,
} from "./FormControls";

const STATE_TAG_KEYS: DailyStateTag[] = [
  "good_sleep",
  "poor_sleep",
  "high_energy",
  "low_energy",
  "headache_gi",
  "late_caffeine",
  "menstrual_shift",
  "high_stress",
];

const SCALE_1_TO_5 = ["1", "2", "3", "4", "5"].map((n) => ({
  value: n,
  label: n,
}));

const DaySelectorPill = memo(function DaySelectorPill({
  day,
  label,
  tier,
  active,
  onSelect,
}: {
  day: DayOfWeek;
  label: string;
  tier: DayExertionTier;
  active: boolean;
  onSelect: (day: DayOfWeek) => void;
}) {
    const isTraining = tier === "moderate" || tier === "high";
    return (
      <Pressable
        onPress={() => onSelect(day)}
        className={`min-w-[44px] flex-1 items-center rounded-xl border py-2 ${
          active
            ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
            : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-800"
        }`}
      >
        <Text
          className={`text-xs font-bold ${
            active
              ? "text-white dark:text-black"
              : "text-gray-800 dark:text-gray-200"
          }`}
        >
          {label}
        </Text>
        <View
          className={`mt-1 h-1.5 w-1.5 rounded-full ${
            isTraining
              ? active
                ? "bg-white dark:bg-black"
                : "bg-emerald-500"
              : tier === "light"
                ? "bg-sky-400"
                : "bg-gray-300 dark:bg-zinc-600"
          }`}
        />
      </Pressable>
    );
});

interface ScheduleSectionProps {
  focusDay?: DayOfWeek;
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const ScheduleSection = memo(function ScheduleSection({
  focusDay,
  focusExpand,
  focusNonce,
}: ScheduleSectionProps) {
  const { t } = useTranslation();
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(
    focusDay ?? "saturday",
  );
  const [showWorkoutDetails, setShowWorkoutDetails] = useState(
    focusExpand === "workout_details",
  );
  const [showStateTagsDrawer, setShowStateTagsDrawer] = useState(
    focusExpand === "state_tags" || focusExpand === "detailed_state",
  );
  const [showDetailedNotes, setShowDetailedNotes] = useState(
    focusExpand === "detailed_state",
  );
  const lastFocusNonceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!focusNonce || lastFocusNonceRef.current === focusNonce) return;
    lastFocusNonceRef.current = focusNonce;
    if (focusDay) {
      setSelectedDay(focusDay);
    }
    if (focusExpand === "workout_details") {
      setShowWorkoutDetails(true);
    }
    if (focusExpand === "state_tags") {
      setShowStateTagsDrawer(true);
    }
    if (focusExpand === "detailed_state") {
      setShowStateTagsDrawer(true);
      setShowDetailedNotes(true);
    }
  }, [focusDay, focusExpand, focusNonce]);

  const sex = useNutritionSystemStore((s) => s.state.profile.sex);
  const profileBedtime = useNutritionSystemStore(
    (s) => s.state.profile.usualBedtime,
  );
  const dayEntry = useNutritionSystemStore(
    (s) => s.state.weeklySchedule[selectedDay],
  );
  const dayEnergy = useNutritionSystemStore((s) => s.plan.energy.days[selectedDay]);
  const dayMacros = useNutritionSystemStore((s) => s.plan.macros.days[selectedDay]);
  const dayTiers = useNutritionSystemStore(
    useShallow((s) =>
      DAYS_OF_WEEK.map((d) => s.state.weeklySchedule[d].exertionTier),
    ),
  );

  const scheduleBaselineMode = useNutritionSystemStore(
    (s) => s.state.scheduleBaselineMode ?? "isolated",
  );
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const pendingConflicts = useMemo(
    () => (auditLog ?? []).filter((e) => e.status === "needs_confirmation"),
    [auditLog],
  );

  const updateDaySchedule = useNutritionSystemStore((s) => s.updateDaySchedule);
  const updateDayExecutionLog = useNutritionSystemStore(
    (s) => s.updateDayExecutionLog,
  );
  const toggleDayStateTag = useNutritionSystemStore((s) => s.toggleDayStateTag);
  const copyDaySchedule = useNutritionSystemStore((s) => s.copyDaySchedule);
  const rebalanceWeekSchedule = useNutritionSystemStore(
    (s) => s.rebalanceWeekSchedule,
  );
  const setScheduleBaselineMode = useNutritionSystemStore(
    (s) => s.setScheduleBaselineMode,
  );

  const exec = dayEntry.executionLog;
  const selectedIdx = DAYS_OF_WEEK.indexOf(selectedDay);
  const prevDay =
    DAYS_OF_WEEK[(selectedIdx - 1 + DAYS_OF_WEEK.length) % DAYS_OF_WEEK.length];

  const handleSelectDay = (day: DayOfWeek) => {
    if (day === selectedDay) return;
    Keyboard.dismiss();
    setSelectedDay(day);
  };

  const exertionOptions = useMemo<{ value: DayExertionTier; label: string }[]>(
    () => [
      { value: "rest", label: t("nutritionSystem.schedule.exertionTiers.rest") },
      {
        value: "light",
        label: t("nutritionSystem.schedule.exertionTiers.light"),
      },
      {
        value: "moderate",
        label: t("nutritionSystem.schedule.exertionTiers.moderate"),
      },
      { value: "high", label: t("nutritionSystem.schedule.exertionTiers.high") },
    ],
    [t],
  );

  const adherenceOptions = useMemo<{ value: AdherenceStatus; label: string }[]>(
    () => [
      {
        value: "as_planned",
        label: t("nutritionSystem.schedule.adherenceOptions.as_planned"),
      },
      {
        value: "adjusted",
        label: t("nutritionSystem.schedule.adherenceOptions.adjusted"),
      },
      {
        value: "missed",
        label: t("nutritionSystem.schedule.adherenceOptions.missed"),
      },
    ],
    [t],
  );

  const workOptions = useMemo<{ value: WorkMovementLevel; label: string }[]>(
    () => [
      {
        value: "sedentary",
        label: t("nutritionSystem.schedule.workLevels.sedentary"),
      },
      {
        value: "light_standing",
        label: t("nutritionSystem.schedule.workLevels.light_standing"),
      },
      {
        value: "moderate_active",
        label: t("nutritionSystem.schedule.workLevels.moderate_active"),
      },
      {
        value: "heavy_physical",
        label: t("nutritionSystem.schedule.workLevels.heavy_physical"),
      },
    ],
    [t],
  );

  const walkingOptions = useMemo<{ value: WalkingPace; label: string }[]>(
    () => [
      { value: "easy", label: t("nutritionSystem.schedule.paces.easy") },
      { value: "brisk", label: t("nutritionSystem.schedule.paces.brisk") },
      { value: "incline", label: t("nutritionSystem.schedule.paces.incline") },
    ],
    [t],
  );

  const effortOptions = useMemo<{ value: EffortMethod; label: string }[]>(
    () => [
      {
        value: "near_failure",
        label: t("nutritionSystem.schedule.efforts.near_failure"),
      },
      {
        value: "explosive",
        label: t("nutritionSystem.schedule.efforts.explosive"),
      },
      {
        value: "controlled_endurance",
        label: t("nutritionSystem.schedule.efforts.controlled_endurance"),
      },
    ],
    [t],
  );

  const timingOptions = useMemo<{ value: WorkoutTiming; label: string }[]>(
    () => [
      {
        value: "morning",
        label: t("nutritionSystem.schedule.timings.morning"),
      },
      { value: "midday", label: t("nutritionSystem.schedule.timings.midday") },
      {
        value: "afternoon",
        label: t("nutritionSystem.schedule.timings.afternoon"),
      },
      {
        value: "evening",
        label: t("nutritionSystem.schedule.timings.evening"),
      },
    ],
    [t],
  );

  const wakeOptions = useMemo<{ value: WakeFeeling; label: string }[]>(
    () => [
      {
        value: "refreshed",
        label: t("nutritionSystem.schedule.wakeOptions.refreshed"),
      },
      {
        value: "neutral",
        label: t("nutritionSystem.schedule.wakeOptions.neutral"),
      },
      {
        value: "fatigued",
        label: t("nutritionSystem.schedule.wakeOptions.fatigued"),
      },
    ],
    [t],
  );

  const phaseOptions = useMemo<
    { value: MenstrualCyclePhase; label: string }[]
  >(
    () => [
      {
        value: "not_applicable",
        label: t("nutritionSystem.schedule.phases.not_applicable"),
      },
      {
        value: "menstrual",
        label: t("nutritionSystem.schedule.phases.menstrual"),
      },
      {
        value: "follicular",
        label: t("nutritionSystem.schedule.phases.follicular"),
      },
      {
        value: "ovulatory",
        label: t("nutritionSystem.schedule.phases.ovulatory"),
      },
      { value: "luteal", label: t("nutritionSystem.schedule.phases.luteal") },
    ],
    [t],
  );

  const tagOptions = useMemo(
    () =>
      STATE_TAG_KEYS.filter(
        (tag) => tag !== "menstrual_shift" || sex === "female",
      ).map((tag) => ({
        value: tag,
        label: t(`nutritionSystem.schedule.tags.${tag}`),
      })),
    [sex, t],
  );

  const activeTags = exec.stateTags ?? [];
  const adherencePctDisplay = Math.round(dayEnergy.adherenceMultiplier * 100);
  const tierHasTraining =
    dayEntry.exertionTier === "moderate" || dayEntry.exertionTier === "high";

  const deviceTimezone = useMemo(() => {
    try {
      return typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || null
        : null;
    } catch {
      return null;
    }
  }, []);

  const cityDefaultBedtime = useMemo(
    () => resolveCircadianSchedule({ timezone: deviceTimezone }).bedLocalTime,
    [deviceTimezone],
  );
  const fallbackBedtime = profileBedtime ?? cityDefaultBedtime;

  return (
    <View className="gap-4">
      <FocusHighlight id="schedule-day">
        <SectionCard title={t("nutritionSystem.schedule.title")}>
        {/* 7-Day Selector (Sat -> Fri) */}
        <View className="flex-row flex-wrap gap-1.5">
          {DAYS_OF_WEEK.map((day, idx) => (
            <DaySelectorPill
              key={day}
              day={day}
              label={t(`nutritionSystem.schedule.days.${day}`)}
              tier={dayTiers[idx]}
              active={day === selectedDay}
              onSelect={handleSelectDay}
            />
          ))}
        </View>

        {/* Prioritized Exertion Weight & Plan Adherence */}
        <OptionChips<DayExertionTier>
          label={t("nutritionSystem.schedule.exertionTierTitle")}
          value={dayEntry.exertionTier}
          onChange={(exertionTier) =>
            updateDaySchedule(selectedDay, { exertionTier })
          }
          options={exertionOptions}
        />

        <OptionChips<AdherenceStatus>
          label={t("nutritionSystem.schedule.adherenceStatus")}
          value={exec.adherenceStatus}
          onChange={(adherenceStatus) =>
            updateDayExecutionLog(selectedDay, { adherenceStatus })
          }
          options={adherenceOptions}
        />

        <NoticeBanner
          tone="success"
          title={t(`nutritionSystem.schedule.fullDays.${selectedDay}`)}
          body={t("nutritionSystem.schedule.daySnapshot", {
            weight: dayEnergy.relativeWeight.toFixed(2),
            adh: adherencePctDisplay,
            tdee: dayEnergy.totalDayTdeeKcal,
            target: dayMacros.targetKcal,
            carbs: dayMacros.carbsGrams,
          })}
        />

        <View className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
              {scheduleBaselineMode === "rebalanced"
                ? t("nutritionSystem.schedule.baselineRebalancedLabel")
                : t("nutritionSystem.schedule.baselineIsolatedLabel")}
            </Text>
            <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.schedule.rebalanceHint")}
            </Text>
          </View>
          <Pressable
            onPress={() =>
              scheduleBaselineMode === "rebalanced"
                ? setScheduleBaselineMode("isolated")
                : rebalanceWeekSchedule()
            }
            className="rounded-lg border border-emerald-600 px-2.5 py-1.5 dark:border-lime-500"
          >
            <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
              {scheduleBaselineMode === "rebalanced"
                ? t("nutritionSystem.schedule.resetIsolatedBtn")
                : t("nutritionSystem.schedule.rebalanceWeekBtn")}
            </Text>
          </Pressable>
        </View>

        {pendingConflicts.length > 0 ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.conflicts.needsConfirmationTitle")}
            body={pendingConflicts
              .slice(-3)
              .map(
                (c) =>
                  `${t("nutritionSystem.conflicts.precedencePrefix", {
                    tier: c.precedence,
                  })} ${t(c.messageKey)}`,
              )
              .join("\n")}
          />
        ) : null}

        {/* Quick-copy controls */}
        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400">
            {t("nutritionSystem.schedule.quickCopyTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                copyDaySchedule(selectedDay, [
                  "saturday",
                  "sunday",
                  "monday",
                  "tuesday",
                  "wednesday",
                  "thursday",
                ]);
              }}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {t("nutritionSystem.schedule.copyToAllTraining")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                copyDaySchedule(selectedDay, ["friday"]);
              }}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {t("nutritionSystem.schedule.copyToRest")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                copyDaySchedule(prevDay, [selectedDay]);
              }}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                {t("nutritionSystem.schedule.copyFromPrev")}
              </Text>
            </Pressable>
          </View>
        </View>
        </SectionCard>
      </FocusHighlight>

      {/* Per-Day Usual Bedtime Control for Circadian Calibration */}
      <FocusHighlight id="schedule-bedtime">
        <BedtimePickerField
          testIDPrefix="schedule-bedtime"
          title={t("nutritionSystem.bedtime.title")}
          subtitle={t("nutritionSystem.bedtime.scheduleSubtitle", {
            day: t(`nutritionSystem.schedule.fullDays.${selectedDay}`),
          })}
          value={exec.usualBedtime ?? null}
          fallbackValue={fallbackBedtime}
          hasCustomValue={Boolean(exec.usualBedtime)}
          sourceBadgeText={
            exec.usualBedtime
              ? t("nutritionSystem.bedtime.customActive", {
                  time: exec.usualBedtime,
                })
              : profileBedtime
                ? t("nutritionSystem.bedtime.inheritedFromProfile", {
                    time: profileBedtime,
                  })
                : t("nutritionSystem.bedtime.inheritedFromCity", {
                    time: cityDefaultBedtime,
                  })
          }
          resetLabel={
            profileBedtime
              ? t("nutritionSystem.bedtime.resetToProfile", {
                  time: profileBedtime,
                })
              : t("nutritionSystem.bedtime.resetToCity", {
                  time: cityDefaultBedtime,
                })
          }
          onChangeBedtime={(next) =>
            updateDayExecutionLog(selectedDay, { usualBedtime: next })
          }
        />
      </FocusHighlight>

      {/* Collapsible Optional Workout & Movement Details */}
      <FocusHighlight id="schedule-workout-details">
        <SectionCard
          title={t("nutritionSystem.schedule.optionalDetailsToggle")}
          subtitle={t("nutritionSystem.schedule.optionalDetailsHint")}
        >
        <Pressable
          onPress={() => setShowWorkoutDetails((prev) => !prev)}
          className="flex-row items-center justify-between rounded-xl border border-gray-300 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
            {t("nutritionSystem.schedule.optionalDetailsToggle")}
          </Text>
          <Ionicons
            name={showWorkoutDetails ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6B7280"
          />
        </Pressable>

        {showWorkoutDetails ? (
          <View key={`workout-${selectedDay}`} className="gap-3 pt-1">
            <OptionChips<WorkMovementLevel>
              label={t("nutritionSystem.schedule.workMovement")}
              value={dayEntry.workMovement}
              onChange={(workMovement) =>
                updateDaySchedule(selectedDay, { workMovement })
              }
              options={workOptions}
            />

            <View className="flex-row gap-2.5">
              <View className="flex-1">
                <NumericField
                  label={t("nutritionSystem.schedule.nonExerciseSteps")}
                  value={dayEntry.nonExerciseSteps ?? null}
                  decimal={false}
                  min={0}
                  max={40000}
                  placeholder="6000"
                  onChangeNumber={(v) =>
                    updateDaySchedule(selectedDay, { nonExerciseSteps: v })
                  }
                />
              </View>
              <View className="flex-1">
                <NumericField
                  label={t("nutritionSystem.schedule.mandatoryWalkingMin")}
                  value={dayEntry.mandatoryWalkingMinutes ?? null}
                  decimal={false}
                  min={0}
                  max={300}
                  placeholder="30"
                  onChangeNumber={(v) =>
                    updateDaySchedule(selectedDay, {
                      mandatoryWalkingMinutes: v,
                    })
                  }
                />
              </View>
            </View>

            <OptionChips<WalkingPace>
              label={t("nutritionSystem.schedule.walkingPace")}
              value={dayEntry.walkingPace}
              onChange={(walkingPace) =>
                updateDaySchedule(selectedDay, { walkingPace })
              }
              options={walkingOptions}
            />

            {tierHasTraining ? (
              <View className="gap-3 border-t border-gray-200 pt-3 dark:border-zinc-800">
                <TextField
                  label={t("nutritionSystem.schedule.sportType")}
                  value={dayEntry.sportType ?? ""}
                  onChangeText={(sportType) =>
                    updateDaySchedule(selectedDay, { sportType })
                  }
                  placeholder={t("nutritionSystem.schedule.sportTypePlaceholder")}
                  commitOnBlurOrSubmit
                />
                <TextField
                  label={t("nutritionSystem.schedule.targetMuscles")}
                  value={dayEntry.targetMuscles ?? ""}
                  onChangeText={(targetMuscles) =>
                    updateDaySchedule(selectedDay, { targetMuscles })
                  }
                  placeholder={t(
                    "nutritionSystem.schedule.targetMusclesPlaceholder",
                  )}
                  commitOnBlurOrSubmit
                />

                <OptionChips<EffortMethod>
                  label={t("nutritionSystem.schedule.effortMethod")}
                  value={dayEntry.effortMethod}
                  onChange={(effortMethod) =>
                    updateDaySchedule(selectedDay, { effortMethod })
                  }
                  options={effortOptions}
                />

                <View className="flex-row gap-2.5">
                  <View className="flex-1">
                    <NumericField
                      label={t("nutritionSystem.schedule.setsCount")}
                      value={dayEntry.setsCount ?? null}
                      decimal={false}
                      min={0}
                      max={60}
                      placeholder="14"
                      onChangeNumber={(v) =>
                        updateDaySchedule(selectedDay, { setsCount: v })
                      }
                    />
                  </View>
                  <View className="flex-1">
                    <NumericField
                      label={t("nutritionSystem.schedule.trainingDurationMin")}
                      value={dayEntry.trainingDurationMinutes ?? null}
                      decimal={false}
                      min={0}
                      max={360}
                      placeholder="55"
                      onChangeNumber={(v) =>
                        updateDaySchedule(selectedDay, {
                          trainingDurationMinutes: v,
                        })
                      }
                    />
                  </View>
                </View>

                <OptionChips<WorkoutTiming>
                  label={t("nutritionSystem.schedule.workoutTiming")}
                  value={dayEntry.workoutTiming}
                  onChange={(workoutTiming) =>
                    updateDaySchedule(selectedDay, { workoutTiming })
                  }
                  options={timingOptions}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        </SectionCard>
      </FocusHighlight>

      {/* Optional On-Demand Daily State Tags & Notes */}
      <FocusHighlight id="schedule-state-tags">
        <SectionCard
          title={t("nutritionSystem.schedule.executionLogTitle")}
          subtitle={t("nutritionSystem.schedule.optionalStateHint")}
        >
        <Pressable
          onPress={() => setShowStateTagsDrawer((prev) => !prev)}
          className="flex-row items-center justify-between rounded-xl border border-gray-300 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">
            {t("nutritionSystem.schedule.optionalStateToggle", {
              count: activeTags.length,
            })}
          </Text>
          <Ionicons
            name={showStateTagsDrawer ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6B7280"
          />
        </Pressable>

        {showStateTagsDrawer ? (
          <View className="gap-3 pt-1">
            <MultiSelectChips
              label={t("nutritionSystem.schedule.quickTagsLabel")}
              selectedValues={activeTags}
              onToggle={(tag) =>
                toggleDayStateTag(selectedDay, tag as DailyStateTag)
              }
              options={tagOptions}
            />

            <Pressable
              onPress={() => setShowDetailedNotes((prev) => !prev)}
              className="items-center rounded-xl border border-dashed border-gray-300 py-2 dark:border-zinc-700"
            >
              <Text className="text-xs font-semibold text-emerald-700 dark:text-lime-400">
                {showDetailedNotes
                  ? t("nutritionSystem.schedule.hideDetailedStateBtn")
                  : t("nutritionSystem.schedule.showDetailedStateBtn")}
              </Text>
            </Pressable>

            {showDetailedNotes ? (
              <View
                key={`notes-${selectedDay}`}
                className="gap-3 border-t border-gray-200 pt-3 dark:border-zinc-800"
              >
                <TextField
                  label={t("nutritionSystem.schedule.adjustmentNotes")}
                  value={exec.adjustmentNotes ?? ""}
                  onChangeText={(adjustmentNotes) =>
                    updateDayExecutionLog(selectedDay, { adjustmentNotes })
                  }
                  commitOnBlurOrSubmit
                />

                <View className="flex-row gap-2.5">
                  <View className="flex-1">
                    <NumericField
                      label={t("nutritionSystem.schedule.sleepHours")}
                      value={exec.sleepHours ?? null}
                      decimal={true}
                      min={0}
                      max={16}
                      placeholder="7.5"
                      onChangeNumber={(v) =>
                        updateDayExecutionLog(selectedDay, { sleepHours: v })
                      }
                    />
                  </View>
                  <View className="flex-1">
                    <NumericField
                      label={t("nutritionSystem.schedule.mealsCompleted")}
                      value={exec.mealsCompleted ?? null}
                      decimal={false}
                      min={0}
                      max={10}
                      placeholder="4"
                      onChangeNumber={(v) =>
                        updateDayExecutionLog(selectedDay, {
                          mealsCompleted: v,
                        })
                      }
                    />
                  </View>
                </View>

                <OptionChips<string>
                  label={t("nutritionSystem.schedule.sleepQuality")}
                  value={exec.sleepQuality ? String(exec.sleepQuality) : ""}
                  onChange={(v) =>
                    updateDayExecutionLog(selectedDay, {
                      sleepQuality: Number(v) as 1 | 2 | 3 | 4 | 5,
                    })
                  }
                  options={SCALE_1_TO_5}
                />

                <OptionChips<WakeFeeling>
                  label={t("nutritionSystem.schedule.wakeFeeling")}
                  value={(exec.wakeFeeling ?? "neutral") as WakeFeeling}
                  onChange={(wakeFeeling) =>
                    updateDayExecutionLog(selectedDay, { wakeFeeling })
                  }
                  options={wakeOptions}
                />

                <OptionChips<string>
                  label={t("nutritionSystem.schedule.energyLevel")}
                  value={exec.energyLevel ? String(exec.energyLevel) : ""}
                  onChange={(v) =>
                    updateDayExecutionLog(selectedDay, {
                      energyLevel: Number(v) as 1 | 2 | 3 | 4 | 5,
                    })
                  }
                  options={SCALE_1_TO_5}
                />

                <OptionChips<string>
                  label={t("nutritionSystem.schedule.overallDayQuality")}
                  value={
                    exec.overallDayQuality ? String(exec.overallDayQuality) : ""
                  }
                  onChange={(v) =>
                    updateDayExecutionLog(selectedDay, {
                      overallDayQuality: Number(v) as 1 | 2 | 3 | 4 | 5,
                    })
                  }
                  options={SCALE_1_TO_5}
                />

                <TextField
                  label={t("nutritionSystem.schedule.headachesOrSymptoms")}
                  value={exec.headachesOrSymptoms ?? ""}
                  onChangeText={(headachesOrSymptoms) =>
                    updateDayExecutionLog(selectedDay, { headachesOrSymptoms })
                  }
                  commitOnBlurOrSubmit
                />
                <TextField
                  label={t("nutritionSystem.schedule.caffeineTiming")}
                  value={exec.caffeineTiming ?? ""}
                  onChangeText={(caffeineTiming) =>
                    updateDayExecutionLog(selectedDay, { caffeineTiming })
                  }
                  commitOnBlurOrSubmit
                />
                <TextField
                  label={t("nutritionSystem.schedule.mealTimingNotes")}
                  value={exec.mealTimingNotes ?? ""}
                  onChangeText={(mealTimingNotes) =>
                    updateDayExecutionLog(selectedDay, { mealTimingNotes })
                  }
                  commitOnBlurOrSubmit
                />

                {sex === "female" ? (
                  <OptionChips<MenstrualCyclePhase>
                    label={t("nutritionSystem.schedule.menstrualPhase")}
                    value={exec.menstrualCyclePhase ?? "not_applicable"}
                    onChange={(menstrualCyclePhase) =>
                      updateDayExecutionLog(selectedDay, {
                        menstrualCyclePhase,
                      })
                    }
                    options={phaseOptions}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
        </SectionCard>
      </FocusHighlight>
    </View>
  );
});

export default ScheduleSection;
