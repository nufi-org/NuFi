import type {
  DayOfWeek,
  NutritionSystemMode,
} from "@/src/types/nutritionSystem";

export type NutritionSystemTab =
  | "physiology"
  | "schedule"
  | "macros"
  | "calibration";

export type NutritionFocusIntent =
  | "daily_targets"
  | "day_schedule"
  | "day_inputs"
  | "activity_details"
  | "adherence_and_capabilities"
  | "meal_preferences"
  | "hydration";

export type NutritionFocusSectionId =
  | "standard-core"
  | "standard-activity"
  | "standard-health"
  | "standard-bedtime"
  | "standard-targets"
  | "recommended-core"
  | "recommended-health"
  | "recommended-bedtime"
  | "recommended-activity"
  | "recommended-body-fat"
  | "recommended-diet"
  | "recommended-outputs"
  | "recommended-insights"
  | "recommended-micros"
  | "physiology-core"
  | "physiology-status"
  | "physiology-body-fat"
  | "physiology-food-sources"
  | "meal-preferences"
  | "schedule-day"
  | "schedule-bedtime"
  | "schedule-workout-details"
  | "schedule-state-tags"
  | "macros-bmr"
  | "macros-protein"
  | "macros-fat"
  | "macros-carbs"
  | "macros-fiber"
  | "calibration-stability"
  | "calibration-weekly-review"
  | "calibration-true-tdee"
  | "calibration-adjustment"
  | "calibration-checkin"
  | "capabilities"
  | "tier-switcher";

export type NutritionExpandKey =
  | "workout_details"
  | "state_tags"
  | "detailed_state"
  | "sleep_bedtime"
  | "food_sources"
  | "physiology_status"
  | "meal_prefs";

export type MicronutrientsFocusSectionId =
  | "drivers"
  | "completeness"
  | "status_summary"
  | "interactions"
  | "items";

export type MealHistoryFocusSectionId = "edit_meals";

export type AddWaterFocusSectionId = "water_intake";

export type HomeFocusSectionId =
  | "home-drink-shortcut"
  | "home-meals"
  | "home-voice-input"
  | "home-water"
  | "home-weight"
  | "home-ai-recommendation";

export type AddMealFocusSectionId = "consumed_at" | "voice_camera";

export type AiRecommendationFocusSectionId =
  | "context_badges"
  | "score_breakdown";

export type CustomizationFocusSectionId = "customize-home";

export type HandCalibrationFocusSectionId = "hand-portion-stage";

export interface NutritionFocusRouteParams {
  focusIntent?: string | string[];
  focusTab?: string | string[];
  focusSection?: string | string[];
  focusDay?: string | string[];
  focusExpand?: string | string[];
  focusTs?: string | string[];
}

export interface ResolvedNutritionFocus {
  tab?: NutritionSystemTab;
  section?: NutritionFocusSectionId;
  day?: DayOfWeek;
  expand?: NutritionExpandKey;
  nonce: string | null;
}

const VALID_DAYS: ReadonlySet<string> = new Set<DayOfWeek>([
  "saturday",
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
]);

const VALID_TABS: ReadonlySet<string> = new Set<NutritionSystemTab>([
  "physiology",
  "schedule",
  "macros",
  "calibration",
]);

const VALID_INTENTS: ReadonlySet<string> = new Set<NutritionFocusIntent>([
  "daily_targets",
  "day_schedule",
  "day_inputs",
  "activity_details",
  "adherence_and_capabilities",
  "meal_preferences",
  "hydration",
]);

const VALID_NUTRITION_SECTIONS: ReadonlySet<string> =
  new Set<NutritionFocusSectionId>([
    "standard-core",
    "standard-activity",
    "standard-health",
    "standard-bedtime",
    "standard-targets",
    "recommended-core",
    "recommended-health",
    "recommended-bedtime",
    "recommended-activity",
    "recommended-body-fat",
    "recommended-diet",
    "recommended-outputs",
    "recommended-insights",
    "recommended-micros",
    "physiology-core",
    "physiology-status",
    "physiology-body-fat",
    "physiology-food-sources",
    "meal-preferences",
    "schedule-day",
    "schedule-bedtime",
    "schedule-workout-details",
    "schedule-state-tags",
    "macros-bmr",
    "macros-protein",
    "macros-fat",
    "macros-carbs",
    "macros-fiber",
    "calibration-stability",
    "calibration-weekly-review",
    "calibration-true-tdee",
    "calibration-adjustment",
    "calibration-checkin",
    "capabilities",
    "tier-switcher",
  ]);

const VALID_EXPANDS: ReadonlySet<string> = new Set<NutritionExpandKey>([
  "workout_details",
  "state_tags",
  "detailed_state",
  "sleep_bedtime",
  "food_sources",
  "physiology_status",
  "meal_prefs",
]);

const VALID_MICRO_SECTIONS: ReadonlySet<string> =
  new Set<MicronutrientsFocusSectionId>([
    "drivers",
    "completeness",
    "status_summary",
    "interactions",
    "items",
  ]);

const VALID_MEAL_HISTORY_SECTIONS: ReadonlySet<string> =
  new Set<MealHistoryFocusSectionId>(["edit_meals"]);

const VALID_ADD_WATER_SECTIONS: ReadonlySet<string> =
  new Set<AddWaterFocusSectionId>(["water_intake"]);

const VALID_HOME_SECTIONS: ReadonlySet<string> =
  new Set<HomeFocusSectionId>([
    "home-drink-shortcut",
    "home-meals",
    "home-voice-input",
    "home-water",
    "home-weight",
    "home-ai-recommendation",
  ]);

const VALID_ADD_MEAL_SECTIONS: ReadonlySet<string> =
  new Set<AddMealFocusSectionId>(["consumed_at", "voice_camera"]);

const VALID_AI_RECOMMENDATION_SECTIONS: ReadonlySet<string> =
  new Set<AiRecommendationFocusSectionId>([
    "context_badges",
    "score_breakdown",
  ]);

const VALID_CUSTOMIZATION_SECTIONS: ReadonlySet<string> =
  new Set<CustomizationFocusSectionId>(["customize-home"]);

const VALID_HAND_CALIBRATION_SECTIONS: ReadonlySet<string> =
  new Set<HandCalibrationFocusSectionId>(["hand-portion-stage"]);

let nonceCounter = 0;

export const getFirstParam = (
  value: string | string[] | undefined,
): string | undefined => {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "string") return undefined;
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const buildFocusNonce = (): string => {
  nonceCounter += 1;
  return `${Date.now()}-${nonceCounter}`;
};

export const normalizeDayOfWeek = (
  raw: string | string[] | undefined,
): DayOfWeek | undefined => {
  const candidate = getFirstParam(raw)?.toLowerCase();
  return candidate && VALID_DAYS.has(candidate)
    ? (candidate as DayOfWeek)
    : undefined;
};

export const normalizeNutritionTab = (
  raw: string | string[] | undefined,
): NutritionSystemTab | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_TABS.has(candidate)
    ? (candidate as NutritionSystemTab)
    : undefined;
};

export const normalizeNutritionSection = (
  raw: string | string[] | undefined,
): NutritionFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_NUTRITION_SECTIONS.has(candidate)
    ? (candidate as NutritionFocusSectionId)
    : undefined;
};

export const normalizeNutritionExpand = (
  raw: string | string[] | undefined,
): NutritionExpandKey | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_EXPANDS.has(candidate)
    ? (candidate as NutritionExpandKey)
    : undefined;
};

export const normalizeNutritionIntent = (
  raw: string | string[] | undefined,
): NutritionFocusIntent | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_INTENTS.has(candidate)
    ? (candidate as NutritionFocusIntent)
    : undefined;
};

interface IntentDestination {
  tab?: NutritionSystemTab;
  section?: NutritionFocusSectionId;
  expand?: NutritionExpandKey;
}

interface TierDestinationRule {
  standard: IntentDestination;
  recommended: IntentDestination;
  advanced: IntentDestination;
}

const INTENT_DESTINATION_RULES: Record<NutritionFocusIntent, TierDestinationRule> = {
  daily_targets: {
    standard: { section: "standard-targets" },
    recommended: { section: "recommended-outputs" },
    advanced: { tab: "schedule", section: "schedule-day" },
  },
  day_schedule: {
    standard: { section: "standard-targets" },
    recommended: { section: "recommended-outputs" },
    advanced: { tab: "schedule", section: "schedule-day" },
  },
  day_inputs: {
    standard: { section: "standard-activity" },
    recommended: { section: "recommended-activity" },
    advanced: { tab: "schedule", section: "schedule-day" },
  },
  activity_details: {
    standard: { section: "standard-activity" },
    recommended: { section: "recommended-activity" },
    advanced: {
      tab: "schedule",
      section: "schedule-workout-details",
      expand: "workout_details",
    },
  },
  adherence_and_capabilities: {
    standard: { section: "capabilities" },
    recommended: { section: "capabilities" },
    advanced: { tab: "calibration", section: "calibration-weekly-review" },
  },
  meal_preferences: {
    standard: { section: "meal-preferences" },
    recommended: { section: "meal-preferences" },
    advanced: { tab: "physiology", section: "meal-preferences" },
  },
  hydration: {
    standard: { section: "standard-targets" },
    recommended: { section: "recommended-outputs" },
    advanced: {
      tab: "physiology",
      section: "physiology-food-sources",
      expand: "food_sources",
    },
  },
};

const resolveTierDestination = ({
  tier,
  rule,
}: {
  tier: NutritionSystemMode;
  rule: TierDestinationRule;
}): IntentDestination => {
  if (tier === "standard") return rule.standard;
  if (tier === "recommended") return rule.recommended;
  return rule.advanced;
};

const resolveIntentDestination = ({
  intent,
  tier,
}: {
  intent: NutritionFocusIntent | undefined;
  tier: NutritionSystemMode;
}): IntentDestination => {
  if (!intent) return {};
  return resolveTierDestination({ tier, rule: INTENT_DESTINATION_RULES[intent] });
};
const hasExplicitFocusParams = ({
  intent,
  explicitTab,
  explicitSection,
  explicitDay,
  explicitExpand,
}: {
  intent: NutritionFocusIntent | undefined;
  explicitTab: NutritionSystemTab | undefined;
  explicitSection: NutritionFocusSectionId | undefined;
  explicitDay: DayOfWeek | undefined;
  explicitExpand: NutritionExpandKey | undefined;
}): boolean => {
  if (intent) return true;
  if (explicitTab) return true;
  if (explicitSection) return true;
  if (explicitDay) return true;
  return Boolean(explicitExpand);
};

export const resolveNutritionFocusDestination = (
  params: NutritionFocusRouteParams,
  tier: NutritionSystemMode,
): ResolvedNutritionFocus => {
  const explicitTab = normalizeNutritionTab(params.focusTab);
  const explicitSection = normalizeNutritionSection(params.focusSection);
  const explicitDay = normalizeDayOfWeek(params.focusDay);
  const explicitExpand = normalizeNutritionExpand(params.focusExpand);
  const intent = normalizeNutritionIntent(params.focusIntent);
  const nonce = getFirstParam(params.focusTs) ?? null;

  const hasFocusExplicit = hasExplicitFocusParams({
    intent,
    explicitTab,
    explicitSection,
    explicitDay,
    explicitExpand,
  });
  if (!hasFocusExplicit) return { nonce: null };

  const destination = resolveIntentDestination({ intent, tier });
  return {
    tab: explicitTab ?? destination.tab,
    section: explicitSection ?? destination.section,
    day: explicitDay,
    expand: explicitExpand ?? destination.expand,
    nonce,
  };
};
const resolveMicronutrientsSectionFallback = ({
  section,
  options,
}: {
  section: MicronutrientsFocusSectionId;
  options?: { hasMicroData?: boolean; hasInteractions?: boolean };
}): MicronutrientsFocusSectionId => {
  const lacksMicroData =
    section === "status_summary" && options?.hasMicroData === false;
  const lacksInteractions =
    section === "interactions" && options?.hasInteractions === false;
  if (lacksMicroData || lacksInteractions) return "items";
  return section;
};

export const resolveMicronutrientsFocusSection = (
  raw: string | string[] | undefined,
  options?: { hasMicroData?: boolean; hasInteractions?: boolean },
): MicronutrientsFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  if (!candidate) return undefined;
  if (!VALID_MICRO_SECTIONS.has(candidate)) return undefined;
  return resolveMicronutrientsSectionFallback({
    section: candidate as MicronutrientsFocusSectionId,
    options,
  });
};

export const resolveMealHistoryFocusSection = (
  raw: string | string[] | undefined,
): MealHistoryFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_MEAL_HISTORY_SECTIONS.has(candidate)
    ? (candidate as MealHistoryFocusSectionId)
    : undefined;
};

export const resolveAddWaterFocusSection = (
  raw: string | string[] | undefined,
): AddWaterFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_ADD_WATER_SECTIONS.has(candidate)
    ? (candidate as AddWaterFocusSectionId)
    : undefined;
};

export const resolveHomeFocusSection = (
  raw: string | string[] | undefined,
): HomeFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_HOME_SECTIONS.has(candidate)
    ? (candidate as HomeFocusSectionId)
    : undefined;
};

export const resolveAddMealFocusSection = (
  raw: string | string[] | undefined,
): AddMealFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_ADD_MEAL_SECTIONS.has(candidate)
    ? (candidate as AddMealFocusSectionId)
    : undefined;
};

export const resolveAiRecommendationFocusSection = (
  raw: string | string[] | undefined,
): AiRecommendationFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_AI_RECOMMENDATION_SECTIONS.has(candidate)
    ? (candidate as AiRecommendationFocusSectionId)
    : undefined;
};

export const resolveCustomizationFocusSection = (
  raw: string | string[] | undefined,
): CustomizationFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_CUSTOMIZATION_SECTIONS.has(candidate)
    ? (candidate as CustomizationFocusSectionId)
    : undefined;
};

export const resolveHandCalibrationFocusSection = (
  raw: string | string[] | undefined,
): HandCalibrationFocusSectionId | undefined => {
  const candidate = getFirstParam(raw);
  return candidate && VALID_HAND_CALIBRATION_SECTIONS.has(candidate)
    ? (candidate as HandCalibrationFocusSectionId)
    : undefined;
};

const ISO_DATE_PARAM_RE = /^\d{4}-\d{2}-\d{2}$/;

const areFiniteNumberParts = (parts: number[]): boolean =>
  parts.every((part) => Number.isFinite(part));

const areValidMonthDayDigits = ({
  m,
  d,
}: {
  m: number;
  d: number;
}): boolean => {
  if (m < 1) return false;
  if (m > 12) return false;
  if (d < 1) return false;
  return d <= 31;
};

const matchesIsoDate = ({
  parsed,
  y,
  m,
  d,
}: {
  parsed: Date;
  y: number;
  m: number;
  d: number;
}): boolean => {
  if (parsed.getFullYear() !== y) return false;
  if (parsed.getMonth() !== m - 1) return false;
  return parsed.getDate() === d;
};

export const isValidIsoDateParam = (
  raw: string | string[] | undefined,
): string | undefined => {
  const candidate = getFirstParam(raw);
  if (!candidate) return undefined;
  if (!ISO_DATE_PARAM_RE.test(candidate)) return undefined;
  const [y, m, d] = candidate.split("-").map(Number);
  if (!areFiniteNumberParts([y, m, d])) return undefined;
  if (!areValidMonthDayDigits({ m, d })) return undefined;
  const parsed = new Date(y, m - 1, d);
  if (!matchesIsoDate({ parsed, y, m, d })) return undefined;
  return candidate;
};
