import { MealTime } from "@/src/screens/home/types";
import { isFoodAllowedForDrinkSearch } from "../drinkFoodFilter";
import { isPureMicronutrientSupplement } from "../supplementUtils";
import {
  RAPID_FOLLOWUP_WINDOW_MINUTES,
  finiteNonNegative,
  isValidPositiveTimestamp,
  type LiveFoodCandidate,
  type LiveMealSnapshot,
  type LiveSlotDescriptor,
  type RoutingIntent,
  type SemanticMealTag,
  type ServingBucket,
} from "./primitivesAndGuards";

const BEVERAGE_NAME_RE =
  /\b(juice|coffee|tea|latte|espresso|milk|shake|smoothie|soda|cola|drink|beverage|cocoa|matcha|lemonade|kefir|water|infusion|cappuccino|americano)\b|عصير|قهوة|شاي|لاتيه|إسبريسو|حليب|لبن|سموذي|مشروب|كاكاو|ليموناضة|كابتشينو/i;

const FRUIT_OR_SNACK_RE =
  /\b(banana|apple|orange|berry|berries|strawberry|blueberry|grape|pear|peach|plum|mango|kiwi|date|dates|fig|almond|almonds|walnut|cashew|pistachio|peanut|nut|nuts|seed|seeds|snack|bar|cracker|popcorn|yogurt|dark chocolate|cookie|biscuit|chips|raisin|raisins|granola bar|protein bar)\b|موز|تفاح|برتقال|توت|فراولة|عنب|كمثرى|خوخ|مانجو|كيوي|تمر|تين|لوز|جوز|كاجو|فستق|فول سوداني|مكسرات|بذور|سناك|وجبة خفيفة|زبادي|بسكويت|شيبس|زبيب|شوكولاتة داكنة/i;

const COMPOUND_ITEM_RE =
  /\b(combo|bowl|platter|plate|sandwich|wrap|burger|pizza|smoothie bowl|meal prep|with |and )\b|وجبة|طبق|ساندويتش|شطيرة|برجر|بيتزا|لفافة|مع /i;

const BEVERAGE_SLOT_RE = /drink|beverage|juice/i;
const SNACK_SLOT_RE = /snack/i;

const EXACT_SLOT_ROLE_MAP: Readonly<Record<string, LiveSlotDescriptor["role"]>> = {
  [MealTime.Drink]: "beverage",
  [MealTime.Snack]: "snack",
  [MealTime.PreWorkout]: "workout",
  [MealTime.PostWorkout]: "workout",
  [MealTime.QuickMeal]: "quick",
  [MealTime.Supplements]: "supplement",
  [MealTime.Breakfast]: "main",
  [MealTime.Lunch]: "main",
  [MealTime.Dinner]: "main",
  [MealTime.Meal4]: "main",
  [MealTime.Meal5]: "main",
  [MealTime.Meal6]: "main",
};

const PATTERN_SLOT_ROLE_RULES: readonly {
  pattern: RegExp;
  role: LiveSlotDescriptor["role"];
}[] = [
  { pattern: BEVERAGE_SLOT_RE, role: "beverage" },
  { pattern: SNACK_SLOT_RE, role: "snack" },
];

const FOLLOWUP_ELIGIBLE_TAGS: ReadonlySet<SemanticMealTag> = new Set([
  "beverage",
  "fruit_snack",
]);

const OFF_DAY_SUPPRESSED_NUDGES: ReadonlySet<string> = new Set([
  "cap",
  "spillover",
  "overage",
]);

const SNACK_CATEGORY_IDS: ReadonlySet<number> = new Set([9, 12]);

function toPositiveNumberOrDefault(value: number | null | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

interface ServingMetrics {
  qty: number;
  totalCal: number;
}

const isLightServing = ({ qty, totalCal }: ServingMetrics): boolean => {
  if (qty <= 0.75) return true;
  if (totalCal <= 0) return false;
  return totalCal <= 120;
};

const isLargeServing = ({ qty, totalCal }: ServingMetrics): boolean => {
  if (qty >= 1.75) return true;
  return totalCal >= 450;
};

export const inferServingBucket = (
  quantity?: number | null,
  caloriesPerServing?: number | null,
): ServingBucket => {
  const qty = toPositiveNumberOrDefault(quantity, 1);
  const perServing = toPositiveNumberOrDefault(caloriesPerServing, 0);
  const totalCal = perServing * qty;
  if (isLightServing({ qty, totalCal })) return "light";
  if (isLargeServing({ qty, totalCal })) return "large";
  return "standard";
};

function isSupplementCandidate(params: {
  food: LiveFoodCandidate;
  slotId?: string;
}): boolean {
  const { food, slotId } = params;
  if (food.source === "supplement") return true;
  if (slotId === MealTime.Supplements) return true;
  return isPureMicronutrientSupplement(food as Record<string, unknown>, {
    mealTime: slotId,
  });
}

function isBeverageCandidate(params: {
  food: LiveFoodCandidate;
  text: string;
  catId: number;
}): boolean {
  const { food, text, catId } = params;
  if (catId === 14) return true;
  return isFoodAllowedForDrinkSearch(food) && BEVERAGE_NAME_RE.test(text);
}

const resolveCandidateText = (food: LiveFoodCandidate): string =>
  `${food.name_en ?? ""} ${food.name ?? ""} ${food.foodName ?? ""} ${food.name_ar ?? ""}`.trim();

const resolveCandidateCategoryId = (food: LiveFoodCandidate): number =>
  food.categoryId ?? food.category_id ?? 0;

const resolveEffectiveKcal = (food: LiveFoodCandidate): number => {
  const energy = finiteNonNegative(food.energy, 0);
  const rawQty = finiteNonNegative(food.multiplier ?? food.quantity, 1);
  const qty = rawQty || 1;
  return energy * qty;
};

const resolveCandidateQty = (food: LiveFoodCandidate): number => {
  const rawQty = finiteNonNegative(food.multiplier ?? food.quantity, 1);
  return rawQty || 1;
};

const isCompoundCandidate = (params: {
  text: string;
  effectiveKcal: number;
}): boolean => {
  const { text, effectiveKcal } = params;
  if (effectiveKcal < 260) return false;
  return COMPOUND_ITEM_RE.test(text);
};

const isSnackCandidate = (params: {
  text: string;
  catId: number;
  qty: number;
  effectiveKcal: number;
}): boolean => {
  const { text, catId, qty, effectiveKcal } = params;
  if (SNACK_CATEGORY_IDS.has(catId)) return true;
  const isSnackByName =
    FRUIT_OR_SNACK_RE.test(text) && effectiveKcal <= 260;
  if (isSnackByName) return true;
  if (effectiveKcal <= 0) return false;
  if (effectiveKcal > 180) return false;
  if (qty > 1.25) return false;
  return catId !== 14;
};

export const classifySemanticTag = (
  food: LiveFoodCandidate,
  context?: { slotId?: string },
): SemanticMealTag => {
  if (isSupplementCandidate({ food, slotId: context?.slotId })) return "supplement";
  const text = resolveCandidateText(food);
  const catId = resolveCandidateCategoryId(food);
  if (isBeverageCandidate({ food, text, catId })) return "beverage";
  const effectiveKcal = resolveEffectiveKcal(food);
  if (isCompoundCandidate({ text, effectiveKcal })) return "compound_item";
  const qty = resolveCandidateQty(food);
  if (isSnackCandidate({ text, catId, qty, effectiveKcal })) return "fruit_snack";
  return "main_meal";
};

export const inferSlotRole = (slotId: string): LiveSlotDescriptor["role"] => {
  const exact = EXACT_SLOT_ROLE_MAP[slotId];
  if (exact) return exact;
  for (const rule of PATTERN_SLOT_ROLE_RULES) {
    if (rule.pattern.test(slotId)) return rule.role;
  }
  return "custom";
};

function toLiveSlotDescriptor(
  entry: string | LiveSlotDescriptor,
  id: string,
  labelOverrides?: Readonly<Record<string, string>>,
): LiveSlotDescriptor {
  const labelOverride = labelOverrides?.[id];
  const base: LiveSlotDescriptor =
    typeof entry === "string"
      ? { id, role: inferSlotRole(id), active: true }
      : {
          ...entry,
          id,
          role: entry.role ?? inferSlotRole(id),
          active: entry.active !== false,
        };
  return labelOverride ? { ...base, label: labelOverride } : base;
}

export const normalizeLiveSlots = (
  rawSlots: readonly (string | LiveSlotDescriptor)[],
  labelOverrides?: Readonly<Record<string, string>>,
): LiveSlotDescriptor[] => {
  const seen = new Set<string>();
  const out: LiveSlotDescriptor[] = [];

  for (const entry of rawSlots) {
    const id = (typeof entry === "string" ? entry : entry.id).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const descriptor = toLiveSlotDescriptor(entry, id, labelOverrides);
    if (descriptor.active === false || descriptor.role === "supplement") continue;
    out.push(descriptor);
  }

  return out;
};

export const detectRapidFollowUpIntent = (params: {
  semanticTag: SemanticMealTag;
  nowMs: number;
  lastMainMealTimestampMs?: number | null;
}): RoutingIntent => {
  if (!FOLLOWUP_ELIGIBLE_TAGS.has(params.semanticTag)) return "main_entry";
  if (!isValidPositiveTimestamp(params.lastMainMealTimestampMs)) {
    return "main_entry";
  }
  const diffMinutes = (params.nowMs - params.lastMainMealTimestampMs) / (1000 * 60);
  if (diffMinutes >= 0 && diffMinutes <= RAPID_FOLLOWUP_WINDOW_MINUTES) {
    return "follow_up_addon";
  }
  return "main_entry";
};

export const shouldSuppressCapNudge = (params: {
  snapshot: LiveMealSnapshot;
  lastEmittedSnapshotVersion?: string | null;
  nudgeKind: "cap" | "spillover" | "overage" | "general";
}): { suppressed: boolean; reason: "off_day_mode" | "duplicate_snapshot" | null } => {
  const { snapshot, lastEmittedSnapshotVersion, nudgeKind } = params;
  if (snapshot.offDayMode && OFF_DAY_SUPPRESSED_NUDGES.has(nudgeKind)) {
    return { suppressed: true, reason: "off_day_mode" };
  }
  if (
    lastEmittedSnapshotVersion &&
    lastEmittedSnapshotVersion === snapshot.snapshotVersion
  ) {
    return { suppressed: true, reason: "duplicate_snapshot" };
  }
  return { suppressed: false, reason: null };
};
