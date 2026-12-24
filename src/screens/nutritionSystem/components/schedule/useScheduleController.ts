import { useCallback, useMemo, useState } from "react";
import { Keyboard } from "react-native";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";
import type {
  DailyStateTag,
  DayOfWeek,
  DayScheduleEntry,
} from "@/src/types/nutritionSystem";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import {
  normalizeDayEnergy,
  normalizeDayMacros,
  normalizeDayScheduleEntry,
  normalizePendingConflicts,
} from "../../shared/adapters";
import {
  buildBedtimeBadgeText,
  buildScheduleOptions,
  getPreviousDay,
  isTrainingTier,
  resolveCityDefaultBedtime,
  resolveDeviceTimezone,
  TRAINING_COPY_DAYS,
} from "./scheduleViewModel";

export function useScheduleController(params: {
  focusDay?: DayOfWeek;
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}) {
  const { focusDay, focusExpand, focusNonce } = params;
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
  const [lastFocusNonce, setLastFocusNonce] = useState<string | null>(null);

  if (focusNonce && lastFocusNonce !== focusNonce) {
    setLastFocusNonce(focusNonce);
    if (focusDay) setSelectedDay(focusDay);
    if (focusExpand === "workout_details") setShowWorkoutDetails(true);
    if (focusExpand === "state_tags") setShowStateTagsDrawer(true);
    if (focusExpand === "detailed_state") {
      setShowStateTagsDrawer(true);
      setShowDetailedNotes(true);
    }
  }

  const sex = useNutritionSystemStore((s) => s.state.profile.sex);
  const profileBedtime = useNutritionSystemStore(
    (s) => s.state.profile.usualBedtime,
  );
  const rawDayEntry = useNutritionSystemStore(
    (s) => s.state.weeklySchedule[selectedDay],
  );
  const rawDayEnergy = useNutritionSystemStore(
    (s) => s.plan.energy.days[selectedDay],
  );
  const rawDayMacros = useNutritionSystemStore(
    (s) => s.plan.macros.days[selectedDay],
  );
  const dayTiers = useNutritionSystemStore(
    useShallow((s) =>
      DAYS_OF_WEEK.map((d) => s.state.weeklySchedule[d]?.exertionTier ?? "rest"),
    ),
  );
  const scheduleBaselineMode = useNutritionSystemStore(
    (s) => s.state.scheduleBaselineMode ?? "isolated",
  );
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);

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

  const dayEntry = useMemo(
    () => normalizeDayScheduleEntry(rawDayEntry, selectedDay),
    [rawDayEntry, selectedDay],
  );
  const dayEnergy = useMemo(
    () => normalizeDayEnergy(rawDayEnergy),
    [rawDayEnergy],
  );
  const dayMacros = useMemo(
    () => normalizeDayMacros(rawDayMacros),
    [rawDayMacros],
  );
  const pendingConflicts = useMemo(
    () => normalizePendingConflicts(auditLog),
    [auditLog],
  );
  const options = useMemo(() => buildScheduleOptions(sex, t), [sex, t]);

  const deviceTimezone = useMemo(() => resolveDeviceTimezone(), []);
  const cityDefaultBedtime = useMemo(
    () => resolveCityDefaultBedtime(deviceTimezone),
    [deviceTimezone],
  );
  const fallbackBedtime = profileBedtime ?? cityDefaultBedtime;
  const bedtimeBadges = useMemo(
    () =>
      buildBedtimeBadgeText({
        customBedtime: dayEntry.executionLog.usualBedtime,
        profileBedtime,
        cityDefaultBedtime,
        t,
      }),
    [dayEntry.executionLog.usualBedtime, profileBedtime, cityDefaultBedtime, t],
  );

  const handleSelectDay = useCallback(
    (day: DayOfWeek) => {
      if (day === selectedDay) return;
      Keyboard.dismiss();
      setSelectedDay(day);
    },
    [selectedDay],
  );

  const handleUpdateSchedule = useCallback(
    (patch: Partial<DayScheduleEntry>) => {
      updateDaySchedule(selectedDay, patch);
    },
    [selectedDay, updateDaySchedule],
  );

  const handleUpdateExec = useCallback(
    (patch: Partial<DayScheduleEntry["executionLog"]>) => {
      updateDayExecutionLog(selectedDay, patch);
    },
    [selectedDay, updateDayExecutionLog],
  );

  const handleToggleTag = useCallback(
    (tag: string) => {
      toggleDayStateTag(selectedDay, tag as DailyStateTag);
    },
    [selectedDay, toggleDayStateTag],
  );

  const handleToggleBaselineMode = useCallback(() => {
    if (scheduleBaselineMode === "rebalanced") {
      setScheduleBaselineMode("isolated");
    } else {
      rebalanceWeekSchedule();
    }
  }, [scheduleBaselineMode, setScheduleBaselineMode, rebalanceWeekSchedule]);

  const handleCopyToTraining = useCallback(() => {
    Keyboard.dismiss();
    copyDaySchedule(selectedDay, TRAINING_COPY_DAYS);
  }, [copyDaySchedule, selectedDay]);

  const handleCopyToRest = useCallback(() => {
    Keyboard.dismiss();
    copyDaySchedule(selectedDay, ["friday"]);
  }, [copyDaySchedule, selectedDay]);

  const handleCopyFromPrev = useCallback(() => {
    Keyboard.dismiss();
    copyDaySchedule(getPreviousDay(selectedDay), [selectedDay]);
  }, [copyDaySchedule, selectedDay]);

  const toggleWorkoutDetails = useCallback(
    () => setShowWorkoutDetails((prev) => !prev),
    [],
  );
  const toggleStateTagsDrawer = useCallback(
    () => setShowStateTagsDrawer((prev) => !prev),
    [],
  );
  const toggleDetailedNotes = useCallback(
    () => setShowDetailedNotes((prev) => !prev),
    [],
  );

  return {
    sex,
    selectedDay,
    dayEntry,
    dayEnergy,
    dayMacros,
    dayTiers,
    scheduleBaselineMode,
    pendingConflicts,
    options,
    fallbackBedtime,
    bedtimeBadges,
    tierHasTraining: isTrainingTier(dayEntry.exertionTier),
    showWorkoutDetails,
    showStateTagsDrawer,
    showDetailedNotes,
    handleSelectDay,
    handleUpdateSchedule,
    handleUpdateExec,
    handleToggleTag,
    handleToggleBaselineMode,
    handleCopyToTraining,
    handleCopyToRest,
    handleCopyFromPrev,
    toggleWorkoutDetails,
    toggleStateTagsDrawer,
    toggleDetailedNotes,
  };
}
