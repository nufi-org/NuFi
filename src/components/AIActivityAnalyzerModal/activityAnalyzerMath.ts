export type AnalyzerGender = "male" | "female";
export type AnalyzerBodyType = "lean" | "muscular" | "average" | "high_fat";
export type AnalyzerGoal = "maintain" | "bulk" | "cut";

export interface ActivityAnalyzerInput {
  gender: AnalyzerGender;
  userDescription: string;
  bodyType: AnalyzerBodyType;
  waist: string;
  neck: string;
  hip: string;
  userWeight: number;
  userHeight: number;
  userAge: number;
}

const GYM_KEYWORDS = [
  "gym",
  "calisthenics",
  "weight",
  "تمرين",
  "حديد",
  "كالستنيكس",
  "جيم",
];

const WALKING_KEYWORDS = [
  "walk",
  "school",
  "work",
  "steps",
  "مشي",
  "مدرسة",
  "عمل",
];

const hasAnyKeyword = ({
  text,
  keywords,
}: {
  text: string;
  keywords: string[];
}): boolean => keywords.some((keyword) => text.includes(keyword));

const computeNavyBodyFatFromLogs = ({
  base,
  logFactor,
  logValue,
  heightFactor,
  userHeight,
}: {
  base: number;
  logFactor: number;
  logValue: number;
  heightFactor: number;
  userHeight: number;
}): number =>
  495 /
    (base -
      logFactor * Math.log10(logValue) +
      heightFactor * Math.log10(userHeight)) -
  450;

const parseBodyFatMeasurements = ({
  waist,
  neck,
  hip,
}: {
  waist: string;
  neck: string;
  hip: string;
}) => {
  if (!waist) return null;
  if (!neck) return null;
  const w = Number.parseFloat(waist);
  const n = Number.parseFloat(neck);
  const h = hip ? Number.parseFloat(hip) : w + 10;
  return { w, n, h };
};

const resolveRawBodyFat = ({
  gender,
  w,
  n,
  h,
  userHeight,
}: {
  gender: AnalyzerGender;
  w: number;
  n: number;
  h: number;
  userHeight: number;
}): number | null => {
  if (gender === "male") {
    if (w <= n) return null;
    return computeNavyBodyFatFromLogs({
      base: 1.0324,
      logFactor: 0.19077,
      logValue: w - n,
      heightFactor: 0.15456,
      userHeight,
    });
  }
  if (w + h <= n) return null;
  return computeNavyBodyFatFromLogs({
    base: 1.29579,
    logFactor: 0.35004,
    logValue: w + h - n,
    heightFactor: 0.221,
    userHeight,
  });
};

const computeNavyBodyFat = ({
  gender,
  waist,
  neck,
  hip,
  userHeight,
}: {
  gender: AnalyzerGender;
  waist: string;
  neck: string;
  hip: string;
  userHeight: number;
}): number | null => {
  const measurements = parseBodyFatMeasurements({ waist, neck, hip });
  if (!measurements) return null;
  const bodyFat = resolveRawBodyFat({
    gender,
    ...measurements,
    userHeight,
  });
  if (!bodyFat || Number.isNaN(bodyFat)) return null;
  return Math.max(3, Math.min(65, Math.round(bodyFat * 10) / 10));
};

const computeBmr = ({
  gender,
  userWeight,
  userHeight,
  userAge,
}: {
  gender: AnalyzerGender;
  userWeight: number;
  userHeight: number;
  userAge: number;
}): number => {
  const base = 10 * userWeight + 6.25 * userHeight - 5 * userAge;
  return gender === "male" ? base + 5 : base - 161;
};

const classifyRoutineActivity = ({ text }: { text: string }) => {
  const hasGymOrCalisthenics = hasAnyKeyword({
    text,
    keywords: GYM_KEYWORDS,
  });
  const hasWalkingOrCommute = hasAnyKeyword({
    text,
    keywords: WALKING_KEYWORDS,
  });
  if (hasGymOrCalisthenics && hasWalkingOrCommute) {
    return {
      multiplier: 1.55,
      activityLabel: "Active (Daily Commute + Regular Workouts)",
    };
  }
  if (hasGymOrCalisthenics) {
    return {
      multiplier: 1.375,
      activityLabel: "Lightly Active (Workouts 3-4x/week)",
    };
  }
  if (hasWalkingOrCommute) {
    return {
      multiplier: 1.25,
      activityLabel: "Light Movement (Daily Walking)",
    };
  }
  return {
    multiplier: 1.2,
    activityLabel: "Sedentary (Little or no exercise)",
  };
};

const applyBodyTypeOverride = ({
  multiplier,
  activityLabel,
  bodyType,
}: {
  multiplier: number;
  activityLabel: string;
  bodyType: AnalyzerBodyType;
}) => {
  if (bodyType === "muscular") {
    return {
      multiplier: multiplier + 0.05,
      activityLabel: `${activityLabel} [User Override: Muscular Physique]`,
    };
  }
  if (bodyType === "high_fat") {
    return { multiplier: multiplier - 0.05, activityLabel };
  }
  return { multiplier, activityLabel };
};

const buildAnalysisSummary = ({
  gender,
  bmr,
  calculatedTDEE,
  bodyFat,
  activityLabel,
}: {
  gender: AnalyzerGender;
  bmr: number;
  calculatedTDEE: number;
  bodyFat: number | null;
  activityLabel: string;
}): string =>
  `Gender: ${gender === "male" ? "Male" : "Female"} | BMR: ${Math.round(bmr)} kcal\n` +
  `TDEE: ${calculatedTDEE} kcal\n` +
  (bodyFat ? `Estimated Body Fat (Navy): ${bodyFat}%\n` : "") +
  `Activity: ${activityLabel}`;

export const calculateActivityAnalysis = ({
  gender,
  userDescription,
  bodyType,
  waist,
  neck,
  hip,
  userWeight,
  userHeight,
  userAge,
}: ActivityAnalyzerInput) => {
  const text = userDescription.toLowerCase();
  const bodyFat = computeNavyBodyFat({ gender, waist, neck, hip, userHeight });
  const bmr = computeBmr({ gender, userWeight, userHeight, userAge });
  const routine = classifyRoutineActivity({ text });
  const override = applyBodyTypeOverride({
    multiplier: routine.multiplier,
    activityLabel: routine.activityLabel,
    bodyType,
  });
  const calculatedTDEE = Math.round(bmr * override.multiplier);
  const analysisResult = buildAnalysisSummary({
    gender,
    bmr,
    calculatedTDEE,
    bodyFat,
    activityLabel: override.activityLabel,
  });
  return {
    bodyFat,
    bmr,
    multiplier: override.multiplier,
    calculatedTDEE,
    analysisResult,
  };
};
