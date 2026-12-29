import { useState } from "react";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalIsoDate } from "@/src/utils/nutritionSystem";

export const useCalibrationCheckInForm = () => {
  const profileWeightKg = useNutritionSystemStore(
    (s) => s.state.profile.weightKg,
  );
  const weeklyAverageTargetKcal = useNutritionSystemStore(
    (s) => s.plan.macros.weeklyAverageTargetKcal,
  );
  const addCheckIn = useNutritionSystemStore((s) => s.addCheckIn);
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

  return {
    date,
    setDate,
    morningWeightKg,
    setMorningWeightKg,
    waistCm,
    setWaistCm,
    caloriesLogged,
    setCaloriesLogged,
    adherencePct,
    setAdherencePct,
    sleepHours,
    setSleepHours,
    fasted,
    setFasted,
    hydrationConsistent,
    setHydrationConsistent,
    hasSymptoms,
    setHasSymptoms,
    handleSaveCheckIn,
  };
};

export type CalibrationCheckInFormModel = ReturnType<
  typeof useCalibrationCheckInForm
>;
