import type {
  CorePhysiologyProfile,
  DayScheduleEntry,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import { classifySportType } from "@/src/utils/nutritionSystem/micronutrientAnalysis";
import {
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "@/src/utils/nutritionSystem/energyExpenditure";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem/activeTargets";
import type {
  ClinicalConditionFlags,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "./types";

export const resolveTimeOfDayPhase = (
  targetDateIso: string,
  now: Date = new Date(),
): TimeOfDayPhase => {
  const todayIso = formatLocalDateKey(now);
  const cleanDate = targetDateIso.slice(0, 10);
  if (cleanDate !== todayIso) {
    return "past_day";
  }
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "midday";
  if (hour >= 16 && hour < 19) return "afternoon";
  if (hour >= 19 && hour < 22) return "evening";
  return "night";
};

/**
 * Extracts clinical and lab context from user's healthConditions, medications, and labResults
 * (supports both English and Arabic free-text terms).
 */
export const extractClinicalFlags = (
  profile: Pick<
    CorePhysiologyProfile,
    "healthConditions" | "medications" | "labResults" | "physiologicalStatus"
  >,
): ClinicalConditionFlags => {
  const combined = [
    profile.healthConditions ?? "",
    profile.medications ?? "",
    profile.labResults ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const diabetesOrInsulinResistance =
    /(diabet|prediabet|insulin resistance|hba1c|a1c|glucose|metformin|glucophage|insulin|سكري|السكري|مقاومة.?انسولين|مقاومة.?الأنسولين|تراكمي|جلوكوز|ميتفورمين|جلوكوفاج|أنسولين|انسولين)/.test(
      combined,
    );

  const hypertension =
    /(hypertens|high blood pressure|blood pressure|\bbp\b|amlodipine|lisinopril|losartan|valsartan|bisoprolol|concor|ضغط|ارتفاع.?الضغط|الضغط.?المرتفع|كونكور)/.test(
      combined,
    );

  const dyslipidemia =
    /(cholesterol|\bldl\b|triglycerid|hyperlipid|dyslipid|statin|atorvastatin|rosuvastatin|lipitor|crestor|كوليسترول|كولسترول|دهون.?ثلاثية|الدهون.?الثلاثية|ستاتين)/.test(
      combined,
    );

  const anemiaOrLowIron =
    /(anemia|anaemia|iron defic|low iron|ferritin|hemoglobin|\bhb\b|ferrous|أنيميا|انيميا|فقر.?دم|فقر.?الدم|نقص.?حديد|نقص.?الحديد|فيريتين|هيموجلوبين)/.test(
      combined,
    );

  const kidneyCaution =
    /(kidney disease|renal|\bckd\b|creatinine|egfr|nephro|فشل.?كلوي|مرض.?الكلى|قصور.?كلوي|كلوي|كرياتينين)/.test(
      combined,
    ) ||
    (/(kidney|كلى|الكلى)/.test(combined) &&
      !/(kidney stone|stones|nephrolith|حصو|حصى)/.test(combined));

  const kidneyStones =
    /(kidney stone|renal stone|nephrolith|oxalate|حصوة|حصوات|حصى.?الكلى|أوكسالات|اوكسالات)/.test(
      combined,
    );

  const gout =
    /(gout|uric acid|hyperuric|نقرس|النقرس|حمض.?اليوريك|أملاح.?النقرس)/.test(
      combined,
    );

  const thyroid =
    /(thyroid|hypothyroid|hyperthyroid|hashimoto|\btsh\b|levothyroxine|euthyrox|synthroid|غدة.?درقية|الغدة.?الدرقية|خمول.?الغدة|ثايروكسين|يوثيروكس)/.test(
      combined,
    );

  const celiac =
    /(celiac|coeliac|gluten intolerance|gluten allergy|gluten-?free|سيلياك|السيلياك|حساسية.?الجلوتين|حساسية.?القمح|جلوتين|خالي.?من.?الجلوتين)/.test(
      combined,
    );

  const lactoseIntolerance =
    /(lactose|milk intolerance|dairy intolerance|لاكتوز|حساسية.?اللاكتوز|حساسية.?الحليب|عدم.?تحمل.?الحليب)/.test(
      combined,
    );

  const giRefluxOrIbs =
    /(gerd|reflux|acid reflux|gastritis|ulcer|\bibs\b|bloating|constipation|diarrhea|ارتجاع|معدة|حموضة|قولون|انتفاخ|إمساك|امساك|إسهال|اسهال|غثيان)/.test(
      combined,
    );

  const fattyLiver =
    /(fatty liver|nafld|masld|nash|steatosis|elevated alt|elevated ast|دهون.?الكبد|كبد.?دهني|الكبد.?الدهني|تشحم.?الكبد)/.test(
      combined,
    );

  const osteoporosis =
    /(osteoporos|osteopen|low bone density|bone loss|هشاشة.?العظام|هشاشه|نقص.?كثافة.?العظام)/.test(
      combined,
    );

  const migraine =
    /(migraine|chronic headache|cluster headache|شقيقة|الشقيقة|صداع.?نصفي|الصداع.?النصفي)/.test(
      combined,
    );

  const heartFailure =
    /(heart failure|\bchf\b|edema|oedema|fluid retention|water retention|قصور.?القلب|فشل.?القلب|احتباس.?السوائل|تورم|وذمة)/.test(
      combined,
    );

  const gallbladderCare =
    /(gallstone|gallbladder|cholecyst|biliary|مرارة|المرارة|حصوات.?المرارة|استئصال.?المرارة)/.test(
      combined,
    );

  const pcos =
    /(pcos|polycystic|تكيس.?المبايض|تكيسات)/.test(combined);

  const vitaminDLow =
    /(vitamin d|vit d|25-oh|25 oh|فيتامين.?د)/.test(combined);

  const glp1Medication =
    /(ozempic|wegovy|mounjaro|zepbound|saxenda|rybelsus|semaglutide|tirzepatide|liraglutide|glp-?1|أوزمبيك|اوزمبيك|ويغوفي|مونجارو|ساكسيندا|سيماجلوتايد|تيرزيباتايد)/.test(
      combined,
    );

  const warfarinOrAnticoagulant =
    /(warfarin|coumadin|marevan|وارفارين|كومادين|ماريفان)/.test(combined);

  const corticosteroids =
    /(prednisone|prednisolone|cortisone|dexamethasone|hydrocortisone|steroid|كورتيزون|بريدنيزون|بريدنيزولون|ديكساميثازون|ستيرويد)/.test(
      combined,
    );

  const ppiOrMetforminB12 =
    /(omeprazole|pantoprazole|esomeprazole|lansoprazole|nexium|losec|controloc|\bppi\b|metformin|glucophage|أوميبرازول|اوميبرازول|بانتوبرازول|إيزوميبرازول|نكسيوم|كونترولوك|ميتفورمين|جلوكوفاج)/.test(
      combined,
    );

  const grapefruitSensitiveMed =
    /(atorvastatin|simvastatin|lovastatin|lipitor|zocor|nifedipine|felodipine|amlodipine|cyclosporine|tacrolimus|أتورفاستاتين|سيمفاستاتين|ليبيتور|نيفيديبين|أملوديبين|املوديبين)/.test(
      combined,
    );

  const antibiotics =
    /(antibiotic|amoxicillin|azithromycin|ciprofloxacin|levofloxacin|doxycycline|tetracycline|augmentin|clarithromycin|مضاد.?حيوي|مضادات.?حيوية|أوغمنتين|اوغمنتين|أموكسيسيلين|سيبروفلوكساسين|دوكسيسيكلين|أزيثروميسين)/.test(
      combined,
    );

  const hasAnyClinicalNote =
    profile.physiologicalStatus === "medical_condition" ||
    combined.trim().length > 0;

  return {
    diabetesOrInsulinResistance,
    hypertension,
    dyslipidemia,
    anemiaOrLowIron,
    kidneyCaution,
    kidneyStones,
    gout,
    thyroid,
    giRefluxOrIbs,
    celiac,
    lactoseIntolerance,
    fattyLiver,
    osteoporosis,
    migraine,
    heartFailure,
    gallbladderCare,
    pcos,
    vitaminDLow,
    glp1Medication,
    warfarinOrAnticoagulant,
    corticosteroids,
    ppiOrMetforminB12,
    grapefruitSensitiveMed,
    antibiotics,
    hasAnyClinicalNote,
  };
};

export const resolveSportContext = (
  state: NutritionSystemState,
  dayEntry: DayScheduleEntry | undefined,
  dailySweatMinutes: number,
): ResolvedSportContext => {
  const { profile, systemTier } = state;

  if (systemTier === "standard") {
    const active =
      profile.standardActivityLevel === "moderate" ||
      profile.standardActivityLevel === "very" ||
      profile.standardActivityLevel === "extra";
    const exertionTier =
      profile.standardActivityLevel === "extra"
        ? "high"
        : profile.standardActivityLevel === "very" ||
            profile.standardActivityLevel === "moderate"
          ? "moderate"
          : profile.standardActivityLevel === "light"
            ? "light"
            : "rest";
    return {
      hasTrainingToday: active,
      discipline: active ? "mixed" : "none",
      sportLabel: null,
      targetMuscles: null,
      exertionTier,
      workoutTiming: active ? "afternoon" : "none",
      durationMinutes: active ? 45 : 0,
      setsCount: 0,
      steps: profile.standardActivityLevel === "sedentary" ? 3500 : 7500,
      walkingMinutes: 20,
      adherenceStatus: "as_planned",
      dailySweatMinutes,
    };
  }

  if (systemTier === "recommended" || !dayEntry) {
    const active = Boolean(profile.doesExercise);
    const discipline = active ? (profile.exerciseType ?? "mixed") : "none";
    const exertionTier = !active
      ? "rest"
      : profile.exerciseIntensity === "heavy" ||
          profile.exerciseIntensity === "very_heavy"
        ? "high"
        : "moderate";
    return {
      hasTrainingToday: active,
      discipline,
      sportLabel: active ? profile.exerciseType : null,
      targetMuscles: null,
      exertionTier,
      workoutTiming: active ? "afternoon" : "none",
      durationMinutes: active
        ? profile.exerciseIntensity === "very_heavy"
          ? 75
          : profile.exerciseIntensity === "heavy"
            ? 60
            : profile.exerciseIntensity === "moderate"
              ? 45
              : 25
        : 0,
      setsCount: 0,
      steps: profile.dailyWorkLevel === "heavy_physical" ? 11000 : 6500,
      walkingMinutes: 25,
      adherenceStatus: "as_planned",
      dailySweatMinutes,
    };
  }

  const plannedTier = resolveEffectiveExertionTier(dayEntry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const adherenceStatus = dayEntry.executionLog?.adherenceStatus ?? "as_planned";
  const tierHasTraining =
    Boolean(dayEntry.hasTraining) ||
    plannedTier === "moderate" ||
    plannedTier === "high";
  const hasTrainingToday = tierHasTraining && adherenceStatus !== "missed";

  const classified = classifySportType(dayEntry.sportType);
  const discipline = !hasTrainingToday
    ? "none"
    : classified ?? (profile.doesExercise ? profile.exerciseType : "mixed");

  const durationMinutes = hasTrainingToday
    ? typeof dayEntry.trainingDurationMinutes === "number" &&
      dayEntry.trainingDurationMinutes > 0
      ? dayEntry.trainingDurationMinutes
      : tierDefaults.defaultTrainMin
    : 0;

  const setsCount = hasTrainingToday
    ? typeof dayEntry.setsCount === "number" && dayEntry.setsCount > 0
      ? dayEntry.setsCount
      : tierDefaults.defaultSets
    : 0;

  const steps =
    typeof dayEntry.nonExerciseSteps === "number" &&
    dayEntry.nonExerciseSteps >= 0
      ? dayEntry.nonExerciseSteps
      : tierDefaults.defaultSteps;

  const walkingMinutes =
    typeof dayEntry.mandatoryWalkingMinutes === "number" &&
    dayEntry.mandatoryWalkingMinutes >= 0
      ? dayEntry.mandatoryWalkingMinutes
      : tierDefaults.defaultWalkMin;

  return {
    hasTrainingToday,
    discipline,
    sportLabel: dayEntry.sportType?.trim() || null,
    targetMuscles: dayEntry.targetMuscles?.trim() || null,
    exertionTier:
      adherenceStatus === "missed" && tierHasTraining ? "rest" : plannedTier,
    workoutTiming: dayEntry.workoutTiming ?? "none",
    durationMinutes,
    setsCount,
    steps,
    walkingMinutes,
    adherenceStatus,
    dailySweatMinutes,
  };
};

export const detectLateCaffeineFromInputs = (
  dayEntry: DayScheduleEntry | undefined,
  meals: Record<MealTime, Food[]>,
  now: Date,
  targetDateIso: string,
): boolean => {
  const tags = dayEntry?.executionLog?.stateTags ?? [];
  if (tags.includes("late_caffeine")) return true;

  const rawTiming = (dayEntry?.executionLog?.caffeineTiming ?? "")
    .trim()
    .toLowerCase();
  if (rawTiming) {
    if (
      /(evening|night|late|after 3|after 4|after 5|after 6|(?:[3-9]|1[0-1])\s*(?::\d{2})?\s*pm\b|مساء|ليل|متأخر|متاخر|العصر|المغرب|العشاء)/.test(
        rawTiming,
      )
    ) {
      return true;
    }
    const hourMatch = rawTiming.match(/\b(\d{1,2})(?::\d{2})?\b/);
    if (hourMatch && !/\bam\b/i.test(rawTiming) && !/\b(?:12|1|2)\s*(?::\d{2})?\s*pm\b/i.test(rawTiming)) {
      const hr = Number(hourMatch[1]);
      if (Number.isFinite(hr) && hr >= 15 && hr <= 23) return true;
    }
  }

  // Also check if a caffeinated item was logged in dinner or after 15:00
  const dinnerCaffeinated = (meals.dinner ?? []).some(
    (item) => (Number(item.caffeine) || 0) * (item.multiplier || 1) >= 25,
  );
  if (dinnerCaffeinated) return true;

  const isToday = targetDateIso.slice(0, 10) === formatLocalDateKey(now);
  if (isToday && now.getHours() >= 16) {
    const anyRecentCaffeine = Object.values(meals)
      .flat()
      .some((item) => (Number(item.caffeine) || 0) * (item.multiplier || 1) >= 40);
    if (anyRecentCaffeine && tags.includes("poor_sleep")) return true;
  }

  return false;
};
