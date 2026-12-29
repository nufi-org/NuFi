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

function useScheduleFocusState(params: {
  focusDay?: DayOfWeek;
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}) {
  const { focusDay, focusExpand, focusNonce } = params;
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(focusDay ?? "saturday");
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

  return {
    selectedDay,
    setSelectedDay,
    showWorkoutDetails,
    setShowWorkoutDetails,
    showStateTagsDrawer,
    setShowStateTagsDrawer,
    showDetailedNotes,
    setShowDetailedNotes,
  };
}

function useScheduleActionHandlers(params: {
  selectedDay: DayOfWeek;
  scheduleBaselineMode: "isolated" | "rebalanced";
  updateDaySchedule: ReturnType<typeof useNutritionSystemStore.getState>["updateDaySchedule"];
  updateDayExecutionLog: ReturnType<typeof useNutritionSystemStore.getState>["updateDayExecutionLog"];
  toggleDayStateTag: ReturnType<typeof useNutritionSystemStore.getState>["toggleDayStateTag"];
  copyDaySchedule: ReturnType<typeof useNutritionSystemStore.getState>["copyDaySchedule"];
  rebalanceWeekSchedule: ReturnType<typeof useNutritionSystemStore.getState>["rebalanceWeekSchedule"];
  setScheduleBaselineMode: ReturnType<typeof useNutritionSystemStore.getState>["setScheduleBaselineMode"];
  toggleWorkoutDetails: () => void;
  toggleStateTagsDrawer: () => void;
  toggleDetailedNotes: () => void;
}) {
  const {
    selectedDay, scheduleBaselineMode, updateDaySchedule, updateDayExecutionLog,
    toggleDayStateTag, copyDaySchedule, rebalanceWeekSchedule, setScheduleBaselineMode,
  } = params;
  const handleSelectDay = useCallback(
    (day: DayOfWeek, setSelectedDay: (next: DayOfWeek) => void) => {
      if (day === selectedDay) return;
      Keyboard.dismiss();
      setSelectedDay(day);
    },
    [selectedDay],
  );
  const handleUpdateSchedule = useCallback((patch: Partial<DayScheduleEntry>) => updateDaySchedule(selectedDay, patch), [updateDaySchedule, selectedDay]);
  const handleUpdateExec = useCallback((patch: Partial<DayScheduleEntry["executionLog"]>) => updateDayExecutionLog(selectedDay, patch), [updateDayExecutionLog, selectedDay]);
  const handleToggleTag = useCallback((tag: string) => toggleDayStateTag(selectedDay, tag as DailyStateTag), [toggleDayStateTag, selectedDay]);
  const handleToggleBaselineMode = useCallback(() => {
    if (scheduleBaselineMode === "rebalanced") {
      setScheduleBaselineMode("isolated");
      return;
    }
    rebalanceWeekSchedule();
  }, [scheduleBaselineMode, rebalanceWeekSchedule, setScheduleBaselineMode]);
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

  return {
    handleSelectDay,
    handleUpdateSchedule,
    handleUpdateExec,
    handleToggleTag,
    handleToggleBaselineMode,
    handleCopyToTraining,
    handleCopyToRest,
    handleCopyFromPrev,
    toggleWorkoutDetails: params.toggleWorkoutDetails,
    toggleStateTagsDrawer: params.toggleStateTagsDrawer,
    toggleDetailedNotes: params.toggleDetailedNotes,
  };
}

function useScheduleStoreBindings(selectedDay: DayOfWeek) {
  const sex = useNutritionSystemStore((s) => s.state.profile.sex);
  const profileBedtime = useNutritionSystemStore((s) => s.state.profile.usualBedtime);
  const rawDayEntry = useNutritionSystemStore((s) => s.state.weeklySchedule[selectedDay]);
  const rawDayEnergy = useNutritionSystemStore((s) => s.plan.energy.days[selectedDay]);
  const rawDayMacros = useNutritionSystemStore((s) => s.plan.macros.days[selectedDay]);
  const dayTiers = useNutritionSystemStore(
    useShallow((s) => DAYS_OF_WEEK.map((d) => s.state.weeklySchedule[d]?.exertionTier ?? "rest")),
  );
  const scheduleBaselineMode = useNutritionSystemStore(
    (s) => s.state.scheduleBaselineMode ?? "isolated",
  );
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const storeActions = useNutritionSystemStore(
    useShallow((s) => ({
      updateDaySchedule: s.updateDaySchedule,
      updateDayExecutionLog: s.updateDayExecutionLog,
      toggleDayStateTag: s.toggleDayStateTag,
      copyDaySchedule: s.copyDaySchedule,
      rebalanceWeekSchedule: s.rebalanceWeekSchedule,
      setScheduleBaselineMode: s.setScheduleBaselineMode,
    })),
  );
  return { sex, profileBedtime, rawDayEntry, rawDayEnergy, rawDayMacros, dayTiers, scheduleBaselineMode, auditLog, storeActions };
}

function useScheduleDerivedData(params: {
  selectedDay: DayOfWeek;
  sex: ReturnType<typeof useNutritionSystemStore.getState>["state"]["profile"]["sex"];
  profileBedtime: ReturnType<typeof useNutritionSystemStore.getState>["state"]["profile"]["usualBedtime"];
  t: ReturnType<typeof useTranslation>["t"];
  rawDayEntry: ReturnType<typeof useNutritionSystemStore.getState>["state"]["weeklySchedule"][DayOfWeek] | undefined;
  rawDayEnergy: ReturnType<typeof useNutritionSystemStore.getState>["plan"]["energy"]["days"][DayOfWeek] | undefined;
  rawDayMacros: ReturnType<typeof useNutritionSystemStore.getState>["plan"]["macros"]["days"][DayOfWeek] | undefined;
  auditLog: ReturnType<typeof useNutritionSystemStore.getState>["state"]["auditLog"];
}) {
  const {
    selectedDay,
    sex,
    profileBedtime,
    t,
    rawDayEntry,
    rawDayEnergy,
    rawDayMacros,
    auditLog,
  } = params;
  const dayEntry = useMemo(
    () => normalizeDayScheduleEntry(rawDayEntry, selectedDay),
    [rawDayEntry, selectedDay],
  );
  const dayEnergy = useMemo(() => normalizeDayEnergy(rawDayEnergy), [rawDayEnergy]);
  const dayMacros = useMemo(() => normalizeDayMacros(rawDayMacros), [rawDayMacros]);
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
  return {
    dayEntry,
    dayEnergy,
    dayMacros,
    pendingConflicts,
    options,
    fallbackBedtime: profileBedtime ?? cityDefaultBedtime,
    bedtimeBadges,
  };
}

export function useScheduleController(params: {
  focusDay?: DayOfWeek;
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}) {
  const focusState = useScheduleFocusState(params);
  const { selectedDay, setSelectedDay } = focusState;
  const { t } = useTranslation();

  const bindings = useScheduleStoreBindings(selectedDay);
  const {
    sex,
    profileBedtime,
    rawDayEntry,
    rawDayEnergy,
    rawDayMacros,
    dayTiers,
    scheduleBaselineMode,
    auditLog,
    storeActions,
  } = bindings;

  const derived = useScheduleDerivedData({
    selectedDay, sex, profileBedtime, t, rawDayEntry, rawDayEnergy, rawDayMacros, auditLog,
  });
  const { dayEntry, dayEnergy, dayMacros, pendingConflicts, options, fallbackBedtime, bedtimeBadges } = derived;
  const { setShowWorkoutDetails, setShowStateTagsDrawer, setShowDetailedNotes } = focusState;
  const toggleWorkoutDetails = useCallback(() => setShowWorkoutDetails((prev) => !prev), [setShowWorkoutDetails]);
  const toggleStateTagsDrawer = useCallback(() => setShowStateTagsDrawer((prev) => !prev), [setShowStateTagsDrawer]);
  const toggleDetailedNotes = useCallback(() => setShowDetailedNotes((prev) => !prev), [setShowDetailedNotes]);
  const handlers = useScheduleActionHandlers({
    selectedDay,
    scheduleBaselineMode,
    ...storeActions,
    toggleWorkoutDetails,
    toggleStateTagsDrawer,
    toggleDetailedNotes,
  });
  const { handleSelectDay: handleSelectDayAction } = handlers;
  const handleSelectDay = useCallback(
    (day: DayOfWeek) => handleSelectDayAction(day, setSelectedDay),
    [handleSelectDayAction, setSelectedDay],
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
    showWorkoutDetails: focusState.showWorkoutDetails,
    showStateTagsDrawer: focusState.showStateTagsDrawer,
    showDetailedNotes: focusState.showDetailedNotes,
    ...handlers,
    handleSelectDay,
  };
}
