import { create } from "zustand";
import Storage from "@/src/storage";
import { resolveRecordConsumedDay } from "@/src/utils/consumedAt";
import { _queryClient } from "@/src/query/QueryProvider";
import type { User } from "@/src/query/hooks/useMe";
import type {
  CalibrationCheckIn,
  CalibrationSettings,
  CircumferenceSiteReadings,
  CorePhysiologyProfile,
  DailyStateTag,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  NutritionGoal,
  NutritionAuditReason,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import {
  applyEventDrivenProfileSync,
  averageSiteReadings,
  clampMealsPerDay,
  computeBodyComposition,
  computeCalibration,
  computeEnergyExpenditure,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeMicronutrients,
  computeRecommendedTierSummary,
  computeStandardTierSummary,
  createDefaultNutritionSystemState,
  type DailyTrackedNutritionTotals,
  DAYS_OF_WEEK,
  deriveProfileActivityFromSchedule,
  deriveTier2FromStandardActivity,
  DRIS_VERSION,
  evaluateNutritionCapabilities,
  filterChangedCalibrationPatch,
  filterChangedExecutionLogPatch,
  filterChangedProfilePatch,
  filterChangedSchedulePatch,
  formatLocalDateKey,
  normalizePhysiologicalStatusForSex,
  NUTRITION_RULES_VERSION,
  parseNutritionText,
  SEMANTIC_PARSER_VERSION,
} from "@/src/utils/nutritionSystem";

const MAX_AUDIT_LOG_ENTRIES = 30;

const appendAuditEntries = (
  existing: NutritionAuditReason[] | undefined,
  incoming: NutritionAuditReason[],
): NutritionAuditReason[] => {
  if (incoming.length === 0) return existing ?? [];
  const merged = [...(existing ?? [])];
  const seen = new Set(merged.map((e) => `${e.code}::${e.rawText ?? ""}`));
  for (const item of incoming) {
    const key = `${item.code}::${item.rawText ?? ""}`;
    if (!seen.has(key)) {
      merged.push(item);
      seen.add(key);
    }
  }
  return merged.slice(-MAX_AUDIT_LOG_ENTRIES);
};
import {
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
} from "@/src/utils/nutritionSystem/supplementUtils";
import type { SupplementEntryMeta } from "@/src/screens/home/types";

const PERSIST_DEBOUNCE_MS = 350;

const parseNum = (raw: string | undefined): number | undefined => {
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const normalizeSitePair = (raw: unknown): CircumferenceSiteReadings => {
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
    );
    if (raw.length > 2 && valid.length >= 3) {
      return [averageSiteReadings(valid), null];
    }
    return [
      typeof raw[0] === "number" && Number.isFinite(raw[0]) ? raw[0] : null,
      typeof raw[1] === "number" && Number.isFinite(raw[1]) ? raw[1] : null,
    ];
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return [raw, null];
  }
  return [null, null];
};

const normalizeOptionalSingle = (raw: unknown): number | null => {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (Array.isArray(raw)) return averageSiteReadings(raw);
  return null;
};

const readSeedFromAppStorage = (): Partial<CorePhysiologyProfile> => {
  const rawUser = Storage.getItem("USER");
  let user: Partial<User> | undefined;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as Partial<User>;
    } catch {
      user = undefined;
    }
  }

  const gender = Storage.getItem("USER_GENDER") ?? user?.gender;
  const sex = gender === "female" ? "female" : "male";
  const rawGoal = Storage.getItem("USER_TARGET_GOAL");
  const goal: NutritionGoal =
    rawGoal === "cut" || rawGoal === "bulk" || rawGoal === "maintain"
      ? rawGoal
      : "maintain";

  const fixedActivity = Storage.getItem("USER_FIXED_ACTIVITY");
  const standardActivityLevel = getActivityLevelByKey(fixedActivity).key;
  const appSignals = readAppUsageSignalsFromStorage();

  return {
    sex,
    age: parseNum(Storage.getItem("USER_AGE")) ?? user?.age ?? 28,
    heightCm: parseNum(Storage.getItem("USER_HEIGHT")) ?? user?.height ?? 175,
    weightKg: parseNum(Storage.getItem("USER_WEIGHT")) ?? user?.weight ?? 75,
    goal,
    directBodyFatPct: parseNum(Storage.getItem("USER_BODY_FAT")) ?? null,
    standardActivityLevel,
    ...(appSignals.todayWaterMl > 0
      ? { dailyWaterLoggedMl: appSignals.todayWaterMl }
      : {}),
  };
};

const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TIER_RANK: Record<NutritionSystemMode, number> = {
  standard: 1,
  recommended: 2,
  advanced: 3,
};

const SCALAR_FOOD_MICRO_FIELDS: { targetId: string; field: string }[] = [
  { targetId: "sodium", field: "sodium" },
  { targetId: "potassium", field: "potassium" },
  { targetId: "magnesium", field: "magnesium" },
  { targetId: "iron", field: "iron" },
  { targetId: "zinc", field: "zinc" },
  { targetId: "vitamin_b1", field: "vitamin_b_1" },
  { targetId: "vitamin_b2", field: "vitamin_b_2" },
  { targetId: "vitamin_b3", field: "vitamin_b_3" },
  { targetId: "vitamin_b5", field: "vitamin_b_5" },
  { targetId: "vitamin_b6", field: "vitamin_b_6" },
  { targetId: "vitamin_b12", field: "vitamin_b_12" },
  { targetId: "folate", field: "folate" },
  { targetId: "vitamin_a", field: "vitamin_a" },
  { targetId: "vitamin_d", field: "vitamin_d" },
  { targetId: "vitamin_e", field: "vitamin_e" },
  { targetId: "vitamin_k", field: "vitamin_k" },
  { targetId: "vitamin_c", field: "vitamin_c" },
  { targetId: "calcium", field: "calcium" },
  { targetId: "phosphorus", field: "phosphorus" },
  { targetId: "iodine", field: "iodine" },
  { targetId: "selenium", field: "selenium" },
  { targetId: "copper", field: "copper" },
];

// USDA FoodData Central nutrient ID mapping (avoiding double counting across alternate IDs)
const USDA_ADDITIONAL_NUTRIENT_SPECS: Record<
  number,
  { targetId: string; factor?: number }
> = {
  1093: { targetId: "sodium" },
  1092: { targetId: "potassium" },
  1090: { targetId: "magnesium" },
  1089: { targetId: "iron" },
  1095: { targetId: "zinc" },
  1165: { targetId: "vitamin_b1" },
  1166: { targetId: "vitamin_b2" },
  1167: { targetId: "vitamin_b3" },
  1170: { targetId: "vitamin_b5" },
  1175: { targetId: "vitamin_b6" },
  1178: { targetId: "vitamin_b12" },
  1106: { targetId: "vitamin_a" }, // Vitamin A, RAE (mcg)
  1105: { targetId: "vitamin_a" }, // Retinol (mcg, fallback when 1106 absent)
  1104: { targetId: "vitamin_a", factor: 0.3 }, // Vitamin A (IU -> mcg RAE conservative fallback)
  1114: { targetId: "vitamin_d" }, // Vitamin D (D2 + D3, mcg)
  1111: { targetId: "vitamin_d" }, // Vitamin D2 (ergocalciferol, mcg)
  1112: { targetId: "vitamin_d" }, // Vitamin D3 (cholecalciferol, mcg)
  1110: { targetId: "vitamin_d", factor: 1 / 40 }, // Vitamin D (IU -> mcg: 40 IU = 1 mcg)
  1109: { targetId: "vitamin_e" }, // Vitamin E (alpha-tocopherol, mg)
  2068: { targetId: "vitamin_e" },
  1185: { targetId: "vitamin_k" }, // Vitamin K (phylloquinone, mcg)
  1162: { targetId: "vitamin_c" },
  1190: { targetId: "folate" }, // Folate, DFE (mcg)
  1177: { targetId: "folate" }, // Folate, total (mcg)
  1087: { targetId: "calcium" },
  1091: { targetId: "phosphorus" },
  1100: { targetId: "iodine" },
  1103: { targetId: "selenium" },
  // USDA 1098 (Copper, Cu) is stored in mg; target & DRI are in mcg (1 mg = 1000 mcg)
  1098: { targetId: "copper", factor: 1000 },
};

const ADDED_FORTIFIED_USDA_IDS: Record<number, string> = {
  1186: "folate", // Folic acid (synthetic fortified/supplement)
  1242: "vitamin_e", // Vitamin E, added (alpha-tocopherol)
  1246: "vitamin_b12", // Vitamin B-12, added
};

const getOrCreateDayLog = (
  map: Map<string, DailyTrackedNutritionTotals>,
  date: string,
): DailyTrackedNutritionTotals => {
  const existing = map.get(date);
  if (existing) return existing;
  const fresh: DailyTrackedNutritionTotals = {
    date,
    mealsCount: 0,
    foodMealsCount: 0,
    supplementEntriesCount: 0,
    hasSupplementData: false,
    hasFoodMicronutrientData: false,
    foodMicronutrientTotals: {},
    supplementMicronutrientTotals: {},
    supplementedNutrientIds: [],
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 0,
    hasMicronutrientData: false,
    micronutrientTotals: {},
    addedOrSupplementTotals: {},
    totalFoodsCount: 0,
    foodsWithMicroDataCount: 0,
    caffeineMg: 0,
  };
  map.set(date, fresh);
  return fresh;
};

interface AppUsageSignalsSnapshot {
  waterEntriesCount: number;
  todayWaterMl: number;
  loggedMealsCount: number;
  dailyLogs: DailyTrackedNutritionTotals[];
}

let cachedSignalsKey: string | null = null;
let cachedSignalsSnapshot: AppUsageSignalsSnapshot | null = null;

export const readAppUsageSignalsFromStorage = (): AppUsageSignalsSnapshot => {
  const todayIso = formatLocalDateKey(new Date());
  const rawWater = Storage.getItem("WATER_INTAKES");
  const rawMeals = Storage.getItem("MEALS");
  const cacheKey = `${todayIso}\u0000${rawWater === undefined ? "__U__" : rawWater}\u0000${rawMeals === undefined ? "__U__" : rawMeals}`;

  if (cachedSignalsKey === cacheKey && cachedSignalsSnapshot !== null) {
    return cachedSignalsSnapshot;
  }

  let waterEntriesCount = 0;
  let todayWaterMl = 0;
  let loggedMealsCount = 0;
  const dailyMap = new Map<string, DailyTrackedNutritionTotals>();

  try {
    if (rawWater) {
      const parsed = JSON.parse(rawWater) as {
        createdAt?: string;
        consumedAt?: string;
        timezone?: string;
        utcOffsetMinutes?: number;
        day?: string;
        ml?: number;
      }[];
      if (Array.isArray(parsed)) {
        waterEntriesCount = parsed.length;
        for (const item of parsed) {
          const itemDay = resolveRecordConsumedDay(item).slice(0, 10);
          const ml =
            typeof item.ml === "number" && Number.isFinite(item.ml) ? item.ml : 0;
          if (itemDay === todayIso) {
            todayWaterMl += ml;
          }
          if (ISO_DAY_REGEX.test(itemDay) && ml > 0) {
            const dayLog = getOrCreateDayLog(dailyMap, itemDay);
            dayLog.waterMl += ml;
          }
        }
      }
    }
  } catch {
    // ignore malformed water data
  }

  try {
    if (rawMeals) {
      const parsed = JSON.parse(rawMeals) as {
        createdAt?: string;
        loggedAt?: string;
        consumedAt?: string;
        timezone?: string;
        utcOffsetMinutes?: number;
        day?: string;
        mealTime?: string;
        source?: string;
        food?: Record<string, unknown>[];
      }[];
      if (Array.isArray(parsed)) {
        for (const meal of parsed) {
          const mealDay = resolveRecordConsumedDay(meal).slice(0, 10);
          if (!ISO_DAY_REGEX.test(mealDay)) continue;
          const dayLog = getOrCreateDayLog(dailyMap, mealDay);
          const foods = Array.isArray(meal.food) ? meal.food : [];
          const isSupplementMeal =
            meal.mealTime === "supplements" || meal.source === "supplement";
          const mealHasNonSupplementFood =
            !isSupplementMeal &&
            (foods.length === 0 ||
              foods.some(
                (f) =>
                  f &&
                  typeof f === "object" &&
                  !isSupplementFoodEntry(f, meal),
              ));

          if (mealHasNonSupplementFood) {
            loggedMealsCount += 1;
            dayLog.mealsCount += 1;
            dayLog.foodMealsCount = (dayLog.foodMealsCount ?? 0) + 1;
          }

          for (const food of foods) {
            if (!food || typeof food !== "object") continue;

            const isExplicitSupplement = isSupplementFoodEntry(food, meal);
            const isPureSupplement = isPureMicronutrientSupplement(food, meal);

            if (isExplicitSupplement) {
              dayLog.supplementEntriesCount =
                (dayLog.supplementEntriesCount ?? 0) + 1;
            } else {
              dayLog.totalFoodsCount = (dayLog.totalFoodsCount ?? 0) + 1;
            }

            const rawMult = Number(food.multiplier);
            const mult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1;

            if (!isPureSupplement) {
              dayLog.calories += (Number(food.energy) || 0) * mult;
              dayLog.proteinGrams += (Number(food.protein) || 0) * mult;
              dayLog.carbsGrams += (Number(food.carbohydrate) || 0) * mult;
              dayLog.fatGrams += (Number(food.total_fat ?? food.fat) || 0) * mult;
            }

            const perFoodMicros: Record<string, number> = {};
            const supplementMeta =
              food.supplementMeta && typeof food.supplementMeta === "object"
                ? (food.supplementMeta as SupplementEntryMeta)
                : undefined;

            for (const { targetId, field } of SCALAR_FOOD_MICRO_FIELDS) {
              const rawVal = Number(food[field]);
              if (Number.isFinite(rawVal) && rawVal > 0) {
                perFoodMicros[targetId] = rawVal * mult;
              }
            }

            let foodCaffeine = (Number(food.caffeine) || 0) * mult;
            let foodRetinolMcg =
              isExplicitSupplement &&
              typeof supplementMeta?.preformedRetinolMcg === "number"
                ? supplementMeta.preformedRetinolMcg * mult
                : Number.isFinite(Number(food.retinol)) && Number(food.retinol) > 0
                  ? Number(food.retinol) * mult
                  : isExplicitSupplement && perFoodMicros.vitamin_a !== undefined
                    ? supplementMeta?.isPreformedRetinol === false
                      ? 0
                      : perFoodMicros.vitamin_a
                    : 0;
            let hasExplicitRetinolSource = isExplicitSupplement
              ? perFoodMicros.vitamin_a !== undefined ||
                typeof supplementMeta?.preformedRetinolMcg === "number"
              : Number.isFinite(Number(food.retinol)) && Number(food.retinol) >= 0;
            let hasAdditionalList = false;

            if (Array.isArray(food.additionalNutrients)) {
              hasAdditionalList = food.additionalNutrients.length > 0;
              if (hasAdditionalList && !isExplicitSupplement) {
                hasExplicitRetinolSource = true;
              }
              // Track best alternate priority (e.g., Folate DFE 1190 > 1177, Vit A RAE 1106 > 1105/1104, Vit D 1114 > 1111+1112 > 1110 IU)
              let folateDfeFound = false;
              let copperMcgFound = false;
              const scalarVitA = perFoodMicros.vitamin_a !== undefined;
              const scalarVitD = perFoodMicros.vitamin_d !== undefined;
              let vitARaeFound = scalarVitA;
              let vitAAltPriority = 0; // 1 = 1104 IU, 2 = 1105 retinol
              let vitDCombinedFound = scalarVitD;
              let vitDComponentsSum = 0;
              let hasVitDComponent = false;
              let vitDIuMcg = 0;
              let retinolFromUsda1105 = 0;

              for (const extra of food.additionalNutrients as {
                id?: number;
                name_en?: string;
                value?: number;
                amount?: number;
              }[]) {
                if (!extra) continue;
                const rawAmount = Number(extra.amount ?? extra.value) || 0;
                if (rawAmount <= 0) continue;

                const nid = extra.id;
                if (nid === 1057 && foodCaffeine === 0) {
                  foodCaffeine = rawAmount * mult;
                }

                // Always accumulate USDA 1105 (preformed retinol) even when scalar vitamin_a is present
                if (nid === 1105) {
                  retinolFromUsda1105 += rawAmount * mult;
                }

                if (
                  !isExplicitSupplement &&
                  nid !== undefined &&
                  ADDED_FORTIFIED_USDA_IDS[nid]
                ) {
                  const supTargetId = ADDED_FORTIFIED_USDA_IDS[nid];
                  if (!dayLog.addedOrSupplementTotals) {
                    dayLog.addedOrSupplementTotals = {};
                  }
                  dayLog.addedOrSupplementTotals[supTargetId] =
                    (dayLog.addedOrSupplementTotals[supTargetId] ?? 0) +
                    rawAmount * mult;
                }

                if (nid !== undefined && USDA_ADDITIONAL_NUTRIENT_SPECS[nid]) {
                  const spec = USDA_ADDITIONAL_NUTRIENT_SPECS[nid];
                  if (spec.targetId === "vitamin_a") {
                    if (!vitARaeFound) {
                      if (nid === 1106) {
                        perFoodMicros.vitamin_a = rawAmount * mult;
                        vitARaeFound = true;
                      } else if (nid === 1105) {
                        perFoodMicros.vitamin_a = rawAmount * mult;
                        vitAAltPriority = 2;
                      } else if (nid === 1104 && vitAAltPriority < 1) {
                        perFoodMicros.vitamin_a =
                          rawAmount * (spec.factor ?? 0.3) * mult;
                        vitAAltPriority = 1;
                      }
                    }
                    continue;
                  }
                  if (spec.targetId === "vitamin_d") {
                    if (!vitDCombinedFound) {
                      if (nid === 1114) {
                        perFoodMicros.vitamin_d = rawAmount * mult;
                        vitDCombinedFound = true;
                      } else if (nid === 1111 || nid === 1112) {
                        vitDComponentsSum += rawAmount * mult;
                        hasVitDComponent = true;
                      } else if (nid === 1110) {
                        vitDIuMcg = rawAmount * (spec.factor ?? 1 / 40) * mult;
                      }
                    }
                    continue;
                  }
                  // Only fill from additionalNutrients when scalar didn't already populate this nutrient
                  if (spec.targetId === "folate") {
                    if (
                      perFoodMicros.folate === undefined ||
                      (nid === 1190 && !folateDfeFound)
                    ) {
                      perFoodMicros.folate = rawAmount * mult;
                      if (nid === 1190) folateDfeFound = true;
                    }
                    continue;
                  }
                  if (spec.targetId === "copper" && !copperMcgFound) {
                    if (perFoodMicros.copper === undefined) {
                      perFoodMicros.copper =
                        rawAmount * (spec.factor ?? 1) * mult;
                      copperMcgFound = true;
                    }
                    continue;
                  }
                  if (perFoodMicros[spec.targetId] === undefined) {
                    perFoodMicros[spec.targetId] =
                      rawAmount * (spec.factor ?? 1) * mult;
                  }
                } else if (
                  perFoodMicros.folate === undefined &&
                  extra.name_en?.toLowerCase().includes("folate")
                ) {
                  perFoodMicros.folate = rawAmount * mult;
                }
              }

              if (!vitDCombinedFound) {
                if (hasVitDComponent && vitDComponentsSum > 0) {
                  perFoodMicros.vitamin_d = vitDComponentsSum;
                } else if (vitDIuMcg > 0) {
                  perFoodMicros.vitamin_d = vitDIuMcg;
                }
              }

              if (!isExplicitSupplement && retinolFromUsda1105 > 0) {
                foodRetinolMcg = retinolFromUsda1105;
              }
            }

            if (foodCaffeine > 0) {
              dayLog.caffeineMg = (dayLog.caffeineMg ?? 0) + foodCaffeine;
            }

            const extractedEntries = Object.entries(perFoodMicros);
            if (extractedEntries.length > 0 || hasAdditionalList) {
              dayLog.hasMicronutrientData = true;
              if (isExplicitSupplement) {
                dayLog.hasSupplementData = true;
              } else {
                dayLog.hasFoodMicronutrientData = true;
                dayLog.foodsWithMicroDataCount =
                  (dayLog.foodsWithMicroDataCount ?? 0) + 1;
              }
              if (hasExplicitRetinolSource) {
                dayLog.hasRetinolAssayData = true;
                dayLog.preformedRetinolMcg =
                  (dayLog.preformedRetinolMcg ?? 0) + foodRetinolMcg;
              }
              for (const [targetId, val] of extractedEntries) {
                dayLog.micronutrientTotals[targetId] =
                  (dayLog.micronutrientTotals[targetId] ?? 0) + val;
                if (isExplicitSupplement) {
                  if (!dayLog.supplementMicronutrientTotals) {
                    dayLog.supplementMicronutrientTotals = {};
                  }
                  dayLog.supplementMicronutrientTotals[targetId] =
                    (dayLog.supplementMicronutrientTotals[targetId] ?? 0) + val;
                  if (!dayLog.supplementedNutrientIds) {
                    dayLog.supplementedNutrientIds = [];
                  }
                  if (!dayLog.supplementedNutrientIds.includes(targetId)) {
                    dayLog.supplementedNutrientIds.push(targetId);
                  }
                  if (!dayLog.addedOrSupplementTotals) {
                    dayLog.addedOrSupplementTotals = {};
                  }
                  const ulPortion =
                    targetId === "folate" &&
                    typeof supplementMeta?.syntheticFolicAcidMcg === "number"
                      ? supplementMeta.syntheticFolicAcidMcg * mult
                      : val;
                  dayLog.addedOrSupplementTotals[targetId] =
                    (dayLog.addedOrSupplementTotals[targetId] ?? 0) + ulPortion;
                } else {
                  if (!dayLog.foodMicronutrientTotals) {
                    dayLog.foodMicronutrientTotals = {};
                  }
                  dayLog.foodMicronutrientTotals[targetId] =
                    (dayLog.foodMicronutrientTotals[targetId] ?? 0) + val;
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // ignore malformed meals data
  }

  const dailyLogs = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const result = {
    waterEntriesCount,
    todayWaterMl,
    loggedMealsCount,
    dailyLogs,
  };
  cachedSignalsKey = cacheKey;
  cachedSignalsSnapshot = result;
  return result;
};

const loadInitialState = (): NutritionSystemState => {
  const raw = Storage.getItem("NUTRITION_SYSTEM_STATE");
  const fallback = createDefaultNutritionSystemState(readSeedFromAppStorage());
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<NutritionSystemState>;
    if (!parsed || typeof parsed !== "object" || !parsed.profile) {
      return fallback;
    }

    const rawCirc = (parsed.profile.circumferences ?? {}) as Partial<
      Record<"neck" | "waist" | "hip" | "chest" | "thigh", unknown>
    >;

    const normalizedSex = parsed.profile.sex ?? fallback.profile.sex;
    const rawStatus =
      parsed.profile.physiologicalStatus ?? fallback.profile.physiologicalStatus;
    const normalizedStatus = normalizePhysiologicalStatusForSex(
      normalizedSex,
      rawStatus,
    );
    const resolvedStandardActivity = getActivityLevelByKey(
      parsed.profile.standardActivityLevel ??
        fallback.profile.standardActivityLevel,
    ).key;
    const prefilledTier2 = deriveTier2FromStandardActivity(
      resolvedStandardActivity,
    );

    const mergedProfile: CorePhysiologyProfile = {
      ...fallback.profile,
      ...parsed.profile,
      sex: normalizedSex,
      physiologicalStatus: normalizedStatus,
      standardActivityLevel: resolvedStandardActivity,
      mealsPerDay: clampMealsPerDay(
        parsed.profile.mealsPerDay,
        fallback.profile.mealsPerDay,
      ),
      mainMealOrder: Array.isArray(parsed.profile.mainMealOrder)
        ? parsed.profile.mainMealOrder.filter(
            (v): v is string => typeof v === "string",
          )
        : undefined,
      takesSupplements: Boolean(parsed.profile.takesSupplements),
      showWorkoutMeals: Boolean(parsed.profile.showWorkoutMeals),
      // Deprecated toggle: drink shortcut is always enabled regardless of legacy stored value
      showDrinkShortcut: true,
      allergies: Array.isArray(parsed.profile.allergies)
        ? parsed.profile.allergies.filter((v): v is string => typeof v === "string")
        : [],
      religiousDietaryRules: Array.isArray(parsed.profile.religiousDietaryRules)
        ? parsed.profile.religiousDietaryRules.filter(
            (v): v is string => typeof v === "string",
          )
        : [],
      ingredientBans: Array.isArray(parsed.profile.ingredientBans)
        ? parsed.profile.ingredientBans.filter((v): v is string => typeof v === "string")
        : [],
      practicalConstraints: Array.isArray(parsed.profile.practicalConstraints)
        ? parsed.profile.practicalConstraints.filter(
            (v): v is string => typeof v === "string",
          )
        : [],
      healthStatusConfirmed: Boolean(parsed.profile.healthStatusConfirmed),
      doesExercise:
        typeof parsed.profile.doesExercise === "boolean"
          ? parsed.profile.doesExercise
          : prefilledTier2.doesExercise,
      exerciseType:
        parsed.profile.exerciseType ?? fallback.profile.exerciseType,
      exerciseIntensity:
        parsed.profile.exerciseIntensity ?? prefilledTier2.exerciseIntensity,
      dailyWorkLevel:
        parsed.profile.dailyWorkLevel ?? prefilledTier2.dailyWorkLevel,
      currentEatingHabit:
        parsed.profile.currentEatingHabit ?? fallback.profile.currentEatingHabit,
      circumferences: {
        neck:
          rawCirc.neck !== undefined
            ? normalizeSitePair(rawCirc.neck)
            : fallback.profile.circumferences.neck,
        waist:
          rawCirc.waist !== undefined
            ? normalizeSitePair(rawCirc.waist)
            : fallback.profile.circumferences.waist,
        hip:
          rawCirc.hip !== undefined
            ? normalizeSitePair(rawCirc.hip)
            : fallback.profile.circumferences.hip,
        chest:
          rawCirc.chest !== undefined
            ? normalizeOptionalSingle(rawCirc.chest)
            : fallback.profile.circumferences.chest,
        thigh:
          rawCirc.thigh !== undefined
            ? normalizeOptionalSingle(rawCirc.thigh)
            : fallback.profile.circumferences.thigh,
      },
      foodSources: {
        ...fallback.profile.foodSources,
        ...(parsed.profile.foodSources ?? {}),
      },
    };

    const mergedSchedule = { ...fallback.weeklySchedule };
    for (const day of DAYS_OF_WEEK) {
      const persistedDay = parsed.weeklySchedule?.[day];
      if (persistedDay) {
        const inferredTier: DayExertionTier =
          persistedDay.exertionTier ??
          (persistedDay.hasTraining ? "moderate" : "rest");
        mergedSchedule[day] = {
          ...fallback.weeklySchedule[day],
          ...persistedDay,
          exertionTier: inferredTier,
          hasTraining: inferredTier === "moderate" || inferredTier === "high",
          executionLog: {
            ...fallback.weeklySchedule[day].executionLog,
            ...(persistedDay.executionLog ?? {}),
            stateTags: Array.isArray(persistedDay.executionLog?.stateTags)
              ? persistedDay.executionLog.stateTags
              : [],
          },
        };
      }
    }

    const resolvedTier: NutritionSystemMode =
      parsed.systemTier === "standard" ||
      parsed.systemTier === "recommended" ||
      parsed.systemTier === "advanced"
        ? parsed.systemTier
        : "standard";

    const resolvedInitialTier: NutritionSystemMode =
      parsed.progressionMeta?.initialTier === "standard" ||
      parsed.progressionMeta?.initialTier === "recommended" ||
      parsed.progressionMeta?.initialTier === "advanced"
        ? parsed.progressionMeta.initialTier
        : resolvedTier;

    const resolvedEarlySwitchTier: NutritionSystemMode | null =
      parsed.progressionMeta?.earlySwitchTier === "standard" ||
      parsed.progressionMeta?.earlySwitchTier === "recommended" ||
      parsed.progressionMeta?.earlySwitchTier === "advanced"
        ? parsed.progressionMeta.earlySwitchTier
        : null;

    const isLegacySnapshot =
      !parsed.schemaVersion || !parsed.parserVersion || !parsed.rulesVersion;

    return {
      systemTier: resolvedTier,
      profile: mergedProfile,
      weeklySchedule: mergedSchedule,
      checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns : [],
      calibration: {
        ...fallback.calibration,
        ...(parsed.calibration ?? {}),
      },
      progressionMeta: {
        initialTier: resolvedInitialTier,
        earlySwitchTier: resolvedEarlySwitchTier,
        dismissedNudges: {
          recommended: Boolean(
            parsed.progressionMeta?.dismissedNudges?.recommended,
          ),
          advanced: Boolean(parsed.progressionMeta?.dismissedNudges?.advanced),
        },
      },
      schemaVersion: NUTRITION_RULES_VERSION,
      parserVersion: SEMANTIC_PARSER_VERSION,
      rulesVersion: NUTRITION_RULES_VERSION,
      drisVersion: DRIS_VERSION,
      semanticParsingEnabled:
        typeof parsed.semanticParsingEnabled === "boolean"
          ? parsed.semanticParsingEnabled
          : true,
      migratedFromLegacy: Boolean(parsed.migratedFromLegacy || isLegacySnapshot),
      scheduleBaselineMode:
        parsed.scheduleBaselineMode === "rebalanced" ? "rebalanced" : "isolated",
      auditLog: Array.isArray(parsed.auditLog)
        ? parsed.auditLog.slice(-MAX_AUDIT_LOG_ENTRIES)
        : [],
      updatedAt: parsed.updatedAt ?? fallback.updatedAt,
    };
  } catch {
    return fallback;
  }
};

/* ---------- Diff-Checked & Debounced Vault Persistence ---------- */

const lastWrittenVaultValues: Record<string, string> = {};
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let queuedPersistPayload: {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
} | null = null;

const writeIfChanged = (
  key: Parameters<typeof Storage.setItem>[0],
  value: string,
) => {
  if (lastWrittenVaultValues[key] === value) return;
  lastWrittenVaultValues[key] = value;
  Storage.setItem(key, value);
};

const persistAndSyncSystemNow = (
  nextState: NutritionSystemState,
  plan: IntegratedNutritionPlan,
) => {
  const isStandard = nextState.systemTier === "standard";
  const isRecommended = nextState.systemTier === "recommended";
  const syncedBmr = isStandard
    ? plan.standard.bmrKcal
    : isRecommended
      ? plan.recommended.combinedBmrKcal
      : plan.energy.combinedBmrKcal;
  const syncedTdee = isStandard
    ? plan.standard.tdeeKcal
    : isRecommended
      ? plan.recommended.tdeeKcal
      : plan.energy.weeklyAverageTdeeKcal;
  const syncedNeed = isStandard
    ? {
        calories: plan.standard.targetCalories,
        protein: plan.standard.proteinGrams,
        fat: plan.standard.fatGrams,
        carbs: plan.standard.carbsGrams,
      }
    : isRecommended
      ? {
          calories: plan.recommended.targetCalories,
          protein: plan.recommended.proteinGrams,
          fat: plan.recommended.fatGrams,
          carbs: plan.recommended.carbsGrams,
        }
      : {
          calories: plan.macros.weeklyAverageTargetKcal,
          protein: plan.macros.proteinGramsPerDay,
          fat: plan.macros.fatBreakdown.totalGrams,
          carbs: plan.macros.weeklyAverageCarbsGrams,
        };

  writeIfChanged("NUTRITION_SYSTEM_STATE", JSON.stringify(nextState));
  writeIfChanged("USER_WEIGHT", String(nextState.profile.weightKg));
  writeIfChanged("USER_HEIGHT", String(nextState.profile.heightCm));
  writeIfChanged("USER_AGE", String(nextState.profile.age));
  writeIfChanged("USER_GENDER", nextState.profile.sex);
  writeIfChanged("USER_TARGET_GOAL", nextState.profile.goal);
  writeIfChanged(
    "USER_FIXED_ACTIVITY",
    nextState.profile.standardActivityLevel,
  );
  if (!isStandard && plan.bodyComposition.effectiveBodyFatPct !== null) {
    writeIfChanged(
      "USER_BODY_FAT",
      String(plan.bodyComposition.effectiveBodyFatPct),
    );
  }
  writeIfChanged("LOCAL_BMR", String(syncedBmr));
  writeIfChanged("LOCAL_TDEE", String(syncedTdee));

  const rawUser = Storage.getItem("USER");
  if (rawUser) {
    try {
      const user = JSON.parse(rawUser) as User;
      const userChanged =
        user.weight !== nextState.profile.weightKg ||
        user.height !== nextState.profile.heightCm ||
        user.age !== nextState.profile.age ||
        user.gender !== nextState.profile.sex ||
        user.nutritionalNeed?.calories !== syncedNeed.calories ||
        user.nutritionalNeed?.protein !== syncedNeed.protein ||
        user.nutritionalNeed?.fat !== syncedNeed.fat ||
        user.nutritionalNeed?.carbs !== syncedNeed.carbs;

      if (userChanged) {
        const updatedUser: User = {
          ...user,
          weight: nextState.profile.weightKg,
          height: nextState.profile.heightCm,
          age: nextState.profile.age,
          gender: nextState.profile.sex,
          nutritionalNeed: syncedNeed,
        };
        const serializedUser = JSON.stringify(updatedUser);
        lastWrittenVaultValues.USER = serializedUser;
        Storage.setItem("USER", serializedUser);
        _queryClient.setQueryData(["me"], updatedUser);
      }
    } catch {
      // ignore malformed cached user
    }
  }
};

const flushQueuedPersist = () => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!queuedPersistPayload) return;
  const { state, plan } = queuedPersistPayload;
  queuedPersistPayload = null;
  persistAndSyncSystemNow(state, plan);
};

const schedulePersistAndSync = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  immediate = false,
) => {
  if (immediate) {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    queuedPersistPayload = null;
    persistAndSyncSystemNow(state, plan);
    return;
  }

  queuedPersistPayload = { state, plan };
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    flushQueuedPersist();
  }, PERSIST_DEBOUNCE_MS);
};

/* ---------- Incremental Plan Recomputation ---------- */

const NON_CALC_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "visualAssessmentNotes",
  "performanceNotes",
  "dailyWaterTargetMl",
  "dailyWaterLoggedMl",
  "waterConsistencyDays",
  "healthStatusConfirmed",
  "takesSupplements",
  "mainMealOrder",
  "showWorkoutMeals",
  "usualWakeTime",
  "usualBedtime",
]);

const MEDICAL_ONLY_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "healthConditions",
  "medications",
  "labResults",
]);

const RECOMMENDED_DIET_ONLY_KEYS = new Set<keyof CorePhysiologyProfile>([
  "currentEatingHabit",
]);

const ACTIVITY_SYNC_PROFILE_KEYS = new Set<keyof CorePhysiologyProfile>([
  "standardActivityLevel",
  "doesExercise",
  "exerciseType",
  "exerciseIntensity",
  "dailyWorkLevel",
]);

const profileIsActivitySyncOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) =>
        ACTIVITY_SYNC_PROFILE_KEYS.has(k) ||
        RECOMMENDED_DIET_ONLY_KEYS.has(k) ||
        NON_CALC_PROFILE_KEYS.has(k),
    )
  );
};

const profileNeedsMicrosOnly = (patch: Partial<CorePhysiologyProfile>): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  if (keys.length === 0) return false;
  return keys.every(
    (k) =>
      k === "sunExposure" ||
      k === "foodSources" ||
      RECOMMENDED_DIET_ONLY_KEYS.has(k) ||
      NON_CALC_PROFILE_KEYS.has(k),
  );
};

const profileIsPureMetadataPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return keys.length > 0 && keys.every((k) => NON_CALC_PROFILE_KEYS.has(k));
};

const profileIsBodyCompOnlyPatch = (
  patch: Partial<CorePhysiologyProfile>,
): boolean => {
  const keys = Object.keys(patch) as (keyof CorePhysiologyProfile)[];
  return (
    keys.length > 0 &&
    keys.every(
      (k) => MEDICAL_ONLY_PROFILE_KEYS.has(k) || NON_CALC_PROFILE_KEYS.has(k),
    )
  );
};

const schedulePatchAffectsEnergy = (patch: Partial<DayScheduleEntry>): boolean =>
  patch.exertionTier !== undefined ||
  patch.workMovement !== undefined ||
  patch.nonExerciseSteps !== undefined ||
  patch.mandatoryWalkingMinutes !== undefined ||
  patch.walkingPace !== undefined ||
  patch.hasTraining !== undefined ||
  patch.effortMethod !== undefined ||
  patch.setsCount !== undefined ||
  patch.trainingDurationMinutes !== undefined ||
  patch.workoutTiming !== undefined ||
  patch.dayContextFlags !== undefined;

interface NutritionSystemStore {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  hydrated: boolean;
  usageSignalsRevision: number;
  hydrate: () => void;
  syncUsageSignals: () => void;
  flushPersistence: () => void;
  setSystemTier: (tier: NutritionSystemMode) => void;
  dismissProgressionNudge: (targetTier: "recommended" | "advanced") => void;
  updateProfile: (patch: Partial<CorePhysiologyProfile>) => void;
  updateDaySchedule: (
    day: DayOfWeek,
    patch: Partial<DayScheduleEntry>,
  ) => void;
  updateDayExecutionLog: (
    day: DayOfWeek,
    patch: Partial<DayScheduleEntry["executionLog"]>,
  ) => void;
  toggleDayStateTag: (day: DayOfWeek, tag: DailyStateTag) => void;
  copyDaySchedule: (sourceDay: DayOfWeek, targetDays: DayOfWeek[]) => void;
  rebalanceWeekSchedule: () => void;
  setScheduleBaselineMode: (mode: "isolated" | "rebalanced") => void;
  setSemanticParsingEnabled: (enabled: boolean) => void;
  addCheckIn: (entry: Omit<CalibrationCheckIn, "id">) => void;
  removeCheckIn: (id: string) => void;
  updateCalibration: (patch: Partial<CalibrationSettings>) => void;
  applyRecommendedAdjustment: () => void;
  markComprehensiveReviewDone: () => void;
  resetAll: () => void;
}

const initialState = loadInitialState();
const initialPlan = computeIntegratedNutritionPlan(initialState);

export const useNutritionSystemStore = create<NutritionSystemStore>(
  (set, get) => ({
    state: initialState,
    plan: initialPlan,
    hydrated: false,
    usageSignalsRevision: 0,

    hydrate: () => {
      if (get().hydrated) return;
      const loaded = loadInitialState();
      const plan = computeIntegratedNutritionPlan(loaded);
      set((prev) => ({
        state: loaded,
        plan,
        hydrated: true,
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
    },

    syncUsageSignals: () => {
      const signals = readAppUsageSignalsFromStorage();
      const current = get().state;
      const prevPlan = get().plan;
      const nextWater =
        signals.todayWaterMl > 0
          ? signals.todayWaterMl
          : current.profile.dailyWaterLoggedMl;
      const waterChanged = nextWater !== current.profile.dailyWaterLoggedMl;

      if (waterChanged) {
        const nextState: NutritionSystemState = {
          ...current,
          profile: {
            ...current.profile,
            dailyWaterLoggedMl: nextWater,
          },
          updatedAt: new Date().toISOString(),
        };
        schedulePersistAndSync(nextState, prevPlan);
        set((prev) => ({
          state: nextState,
          usageSignalsRevision: prev.usageSignalsRevision + 1,
        }));
        return;
      }

      set((prev) => ({
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
    },

    flushPersistence: () => {
      flushQueuedPersist();
    },

    setSystemTier: (tier) => {
      const current = get().state;
      if (current.systemTier === tier) return;
      const prevPlan = get().plan;
      const existingMeta = current.progressionMeta ?? {
        initialTier: current.systemTier,
        earlySwitchTier: null,
        dismissedNudges: {},
      };

      let nextEarlySwitchTier = existingMeta.earlySwitchTier;
      if (TIER_RANK[tier] > TIER_RANK[current.systemTier]) {
        const evaluation = evaluateNutritionCapabilities(
          current,
          prevPlan,
          undefined,
          readAppUsageSignalsFromStorage(),
        );
        if (evaluation.progressionNudge?.targetTier !== tier) {
          nextEarlySwitchTier = tier;
        }
      }

      const nextState: NutritionSystemState = {
        ...current,
        systemTier: tier,
        progressionMeta: {
          ...existingMeta,
          earlySwitchTier: nextEarlySwitchTier,
        },
        updatedAt: new Date().toISOString(),
      };
      schedulePersistAndSync(nextState, prevPlan, true);
      set({ state: nextState });
    },

    dismissProgressionNudge: (targetTier) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingMeta = current.progressionMeta ?? {
        initialTier: current.systemTier,
        earlySwitchTier: null,
        dismissedNudges: {},
      };
      if (existingMeta.dismissedNudges[targetTier]) return;

      const nextState: NutritionSystemState = {
        ...current,
        progressionMeta: {
          ...existingMeta,
          dismissedNudges: {
            ...existingMeta.dismissedNudges,
            [targetTier]: true,
          },
        },
        updatedAt: new Date().toISOString(),
      };
      schedulePersistAndSync(nextState, prevPlan, true);
      set({ state: nextState });
    },

    updateProfile: (patch) => {
      const current = get().state;
      const changedPatch = filterChangedProfilePatch(current.profile, patch);
      if (!changedPatch) return;

      const prevPlan = get().plan;
      const syncResult = applyEventDrivenProfileSync(
        current.profile,
        current.weeklySchedule,
        changedPatch,
      );

      const nextState: NutritionSystemState = {
        ...current,
        profile: syncResult.nextProfile,
        weeklySchedule: syncResult.nextSchedule,
        updatedAt: new Date().toISOString(),
      };

      const nextAuditConflicts: NutritionAuditReason[] = [];
      if (
        changedPatch.foodSources !== undefined ||
        changedPatch.healthConditions !== undefined ||
        changedPatch.medications !== undefined ||
        changedPatch.labResults !== undefined
      ) {
        const semanticEnabled = nextState.semanticParsingEnabled !== false;
        const guardCtx = {
          enabled: semanticEnabled,
          activeAllergies: nextState.profile.allergies,
          activeReligiousRules: nextState.profile.religiousDietaryRules,
          dietaryPattern: nextState.profile.foodSources.dietaryPattern,
        };
        if (changedPatch.foodSources?.notes) {
          const parsedNotes = parseNutritionText(changedPatch.foodSources.notes, {
            ...guardCtx,
            field: "foodSourcesNotes",
          });
          nextAuditConflicts.push(...parsedNotes.conflicts);
        }
        if (changedPatch.healthConditions) {
          const parsedCond = parseNutritionText(changedPatch.healthConditions, {
            ...guardCtx,
            field: "healthConditions",
          });
          nextAuditConflicts.push(...parsedCond.conflicts);
        }
        if (changedPatch.medications) {
          const parsedMeds = parseNutritionText(changedPatch.medications, {
            ...guardCtx,
            field: "medications",
          });
          nextAuditConflicts.push(...parsedMeds.conflicts);
        }
        if (changedPatch.labResults) {
          const parsedLabs = parseNutritionText(changedPatch.labResults, {
            ...guardCtx,
            field: "labResults",
          });
          nextAuditConflicts.push(...parsedLabs.conflicts);
        }
      }
      const nextStateWithAudit: NutritionSystemState =
        nextAuditConflicts.length > 0
          ? {
              ...nextState,
              auditLog: appendAuditEntries(
                nextState.auditLog,
                nextAuditConflicts,
              ),
            }
          : nextState;

      const manualAdj =
        nextStateWithAudit.calibration.manualCalorieAdjustmentKcal ?? 0;
      const macroOpts = {
        rebalanceWeek: nextStateWithAudit.scheduleBaselineMode === "rebalanced",
      };

      let nextPlan: IntegratedNutritionPlan;
      if (
        profileIsPureMetadataPatch(changedPatch) &&
        !syncResult.scheduleChanged &&
        !syncResult.dietPatternChanged
      ) {
        nextPlan = prevPlan;
      } else if (profileIsBodyCompOnlyPatch(changedPatch)) {
        const bodyComposition = computeBodyComposition(
          nextStateWithAudit.profile,
        );
        nextPlan = {
          ...prevPlan,
          standard: computeStandardTierSummary(
            nextStateWithAudit.profile,
            manualAdj,
          ),
          recommended: computeRecommendedTierSummary(
            nextStateWithAudit.profile,
            bodyComposition,
            manualAdj,
          ),
          bodyComposition,
        };
      } else if (
        profileNeedsMicrosOnly(changedPatch) &&
        !syncResult.tier1OrTier2OrScheduleActivityChanged
      ) {
        const micronutrients = computeMicronutrients(
          nextStateWithAudit.profile,
          nextStateWithAudit.weeklySchedule,
        );
        nextPlan = {
          ...prevPlan,
          recommended: computeRecommendedTierSummary(
            nextStateWithAudit.profile,
            prevPlan.bodyComposition,
            manualAdj,
          ),
          micronutrients,
        };
      } else if (profileIsActivitySyncOnlyPatch(changedPatch)) {
        const standard = computeStandardTierSummary(
          nextStateWithAudit.profile,
          manualAdj,
        );
        const recommended = computeRecommendedTierSummary(
          nextStateWithAudit.profile,
          prevPlan.bodyComposition,
          manualAdj,
        );
        const energy = computeEnergyExpenditure(
          nextStateWithAudit.profile,
          prevPlan.bodyComposition,
          nextStateWithAudit.weeklySchedule,
        );
        const macros = computeMacrosAndFiber(
          nextStateWithAudit.profile,
          prevPlan.bodyComposition,
          energy,
          nextStateWithAudit.weeklySchedule,
          nextStateWithAudit.calibration,
          macroOpts,
        );
        const micronutrients = computeMicronutrients(
          nextStateWithAudit.profile,
          nextStateWithAudit.weeklySchedule,
        );
        const calibration = computeCalibration(
          nextStateWithAudit.profile,
          energy,
          macros,
          nextStateWithAudit.checkIns,
          nextStateWithAudit.calibration,
        );
        nextPlan = {
          standard,
          recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
        };
      } else {
        nextPlan = computeIntegratedNutritionPlan(nextStateWithAudit);
      }

      const shouldBumpUsageSignals =
        nextAuditConflicts.length > 0 ||
        changedPatch.healthConditions !== undefined ||
        changedPatch.medications !== undefined ||
        changedPatch.labResults !== undefined ||
        changedPatch.allergies !== undefined ||
        changedPatch.religiousDietaryRules !== undefined ||
        changedPatch.foodSources !== undefined ||
        changedPatch.physiologicalStatus !== undefined ||
        changedPatch.usualWakeTime !== undefined ||
        changedPatch.usualBedtime !== undefined;

      schedulePersistAndSync(nextStateWithAudit, nextPlan);
      set((prev) => ({
        state: nextStateWithAudit,
        plan: nextPlan,
        usageSignalsRevision: shouldBumpUsageSignals
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
    },

    updateDaySchedule: (day, patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const prevDay = current.weeklySchedule[day];
      const changedPatch = filterChangedSchedulePatch(prevDay, patch);
      if (!changedPatch) return;

      const nextTier = changedPatch.exertionTier ?? prevDay.exertionTier;
      const tierHasTraining = nextTier === "moderate" || nextTier === "high";
      const nextWorkoutTiming =
        changedPatch.workoutTiming ??
        (changedPatch.exertionTier
          ? tierHasTraining
            ? prevDay.workoutTiming === "none"
              ? "afternoon"
              : prevDay.workoutTiming
            : "none"
          : prevDay.workoutTiming);

      const nextSchedule = {
        ...current.weeklySchedule,
        [day]: {
          ...prevDay,
          ...changedPatch,
          exertionTier: nextTier,
          hasTraining:
            changedPatch.hasTraining !== undefined
              ? changedPatch.hasTraining
              : tierHasTraining,
          workoutTiming: nextWorkoutTiming,
          day,
        },
      };

      const affectsEnergy = schedulePatchAffectsEnergy(changedPatch);
      const activitySyncPatch = affectsEnergy
        ? deriveProfileActivityFromSchedule(current.profile, nextSchedule)
        : null;

      const nextState: NutritionSystemState = {
        ...current,
        profile: activitySyncPatch
          ? { ...current.profile, ...activitySyncPatch }
          : current.profile,
        weeklySchedule: nextSchedule,
        updatedAt: new Date().toISOString(),
      };

      let nextPlan: IntegratedNutritionPlan = prevPlan;
      if (affectsEnergy) {
        const standard = activitySyncPatch
          ? computeStandardTierSummary(
              nextState.profile,
              nextState.calibration.manualCalorieAdjustmentKcal,
            )
          : prevPlan.standard;
        const recommended = activitySyncPatch
          ? computeRecommendedTierSummary(
              nextState.profile,
              prevPlan.bodyComposition,
              nextState.calibration.manualCalorieAdjustmentKcal,
            )
          : prevPlan.recommended;
        const energy = computeEnergyExpenditure(
          nextState.profile,
          prevPlan.bodyComposition,
          nextState.weeklySchedule,
        );
        const macros = computeMacrosAndFiber(
          nextState.profile,
          prevPlan.bodyComposition,
          energy,
          nextState.weeklySchedule,
          nextState.calibration,
          { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
        );
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        const calibration = computeCalibration(
          nextState.profile,
          energy,
          macros,
          nextState.checkIns,
          nextState.calibration,
        );
        nextPlan = {
          standard,
          recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
        };
      }

      const scheduleSignalsChanged =
        affectsEnergy || changedPatch.sportType !== undefined;
      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: scheduleSignalsChanged
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
    },

    updateDayExecutionLog: (day, patch) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingDay = current.weeklySchedule[day];
      const changedLog = filterChangedExecutionLogPatch(
        existingDay.executionLog,
        patch,
      );
      if (!changedLog) return;

      const semanticEnabled = current.semanticParsingEnabled !== false;
      const incomingConflicts: NutritionAuditReason[] = [];
      const guardCtx = {
        enabled: semanticEnabled,
        activeAllergies: current.profile.allergies,
        activeReligiousRules: current.profile.religiousDietaryRules,
        dietaryPattern: current.profile.foodSources.dietaryPattern,
      };
      if (changedLog.adjustmentNotes) {
        incomingConflicts.push(
          ...parseNutritionText(changedLog.adjustmentNotes, {
            ...guardCtx,
            field: "adjustmentNotes",
          }).conflicts,
        );
      }
      if (changedLog.mealTimingNotes) {
        incomingConflicts.push(
          ...parseNutritionText(changedLog.mealTimingNotes, {
            ...guardCtx,
            field: "mealTimingNotes",
          }).conflicts,
        );
      }
      if (changedLog.headachesOrSymptoms) {
        incomingConflicts.push(
          ...parseNutritionText(changedLog.headachesOrSymptoms, {
            ...guardCtx,
            field: "headachesOrSymptoms",
          }).conflicts,
        );
      }
      if (changedLog.caffeineTiming) {
        incomingConflicts.push(
          ...parseNutritionText(changedLog.caffeineTiming, {
            ...guardCtx,
            field: "caffeineTiming",
          }).conflicts,
        );
      }

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: {
              ...existingDay.executionLog,
              ...changedLog,
            },
          },
        },
        auditLog:
          incomingConflicts.length > 0
            ? appendAuditEntries(current.auditLog, incomingConflicts)
            : current.auditLog,
        updatedAt: new Date().toISOString(),
      };

      let nextPlan = prevPlan;
      const affectsAdherence = changedLog.adherenceStatus !== undefined;
      const affectsMicrosOnly =
        !affectsAdherence &&
        (changedLog.menstrualCyclePhase !== undefined ||
          changedLog.stateTags !== undefined);

      if (affectsAdherence) {
        const energy = computeEnergyExpenditure(
          nextState.profile,
          prevPlan.bodyComposition,
          nextState.weeklySchedule,
        );
        const macros = computeMacrosAndFiber(
          nextState.profile,
          prevPlan.bodyComposition,
          energy,
          nextState.weeklySchedule,
          nextState.calibration,
          { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
        );
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        const calibration = computeCalibration(
          nextState.profile,
          energy,
          macros,
          nextState.checkIns,
          nextState.calibration,
        );
        nextPlan = {
          standard: prevPlan.standard,
          recommended: prevPlan.recommended,
          bodyComposition: prevPlan.bodyComposition,
          energy,
          macros,
          micronutrients,
          calibration,
        };
      } else if (affectsMicrosOnly) {
        const micronutrients = computeMicronutrients(
          nextState.profile,
          nextState.weeklySchedule,
        );
        nextPlan = {
          ...prevPlan,
          micronutrients,
        };
      }

      const shouldBumpExecutionSignals =
        affectsAdherence ||
        affectsMicrosOnly ||
        incomingConflicts.length > 0 ||
        changedLog.adjustmentNotes !== undefined ||
        changedLog.mealTimingNotes !== undefined ||
        changedLog.headachesOrSymptoms !== undefined ||
        changedLog.caffeineTiming !== undefined ||
        changedLog.sleepHours !== undefined ||
        changedLog.sleepQuality !== undefined ||
        changedLog.wakeFeeling !== undefined ||
        changedLog.energyLevel !== undefined;

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: shouldBumpExecutionSignals
          ? prev.usageSignalsRevision + 1
          : prev.usageSignalsRevision,
      }));
    },

    toggleDayStateTag: (day, tag) => {
      const current = get().state;
      const prevPlan = get().plan;
      const existingDay = current.weeklySchedule[day];
      const existingTags = existingDay.executionLog.stateTags ?? [];
      const nextTags = existingTags.includes(tag)
        ? existingTags.filter((item) => item !== tag)
        : [...existingTags, tag];

      const nextState: NutritionSystemState = {
        ...current,
        weeklySchedule: {
          ...current.weeklySchedule,
          [day]: {
            ...existingDay,
            executionLog: {
              ...existingDay.executionLog,
              stateTags: nextTags,
            },
          },
        },
        updatedAt: new Date().toISOString(),
      };

      const nextPlan: IntegratedNutritionPlan =
        tag === "menstrual_shift"
          ? {
              ...prevPlan,
              micronutrients: computeMicronutrients(
                nextState.profile,
                nextState.weeklySchedule,
              ),
            }
          : prevPlan;

      schedulePersistAndSync(nextState, nextPlan);
      set((prev) => ({
        state: nextState,
        plan: nextPlan,
        usageSignalsRevision: prev.usageSignalsRevision + 1,
      }));
    },

    copyDaySchedule: (sourceDay, targetDays) => {
      const current = get().state;
      const prevPlan = get().plan;
      const source = current.weeklySchedule[sourceDay];
      const updatedSchedule = { ...current.weeklySchedule };
      let anyTarget = false;
      for (const target of targetDays) {
        if (target === sourceDay) continue;
        anyTarget = true;
        updatedSchedule[target] = {
          ...source,
          day: target,
          executionLog: {
            ...updatedSchedule[target].executionLog,
            stateTags: [
              ...(updatedSchedule[target].executionLog.stateTags ?? []),
            ],
          },
        };
      }
      if (!anyTarget) return;

      const activitySyncPatch = deriveProfileActivityFromSchedule(
        current.profile,
        updatedSchedule,
      );

      const nextState: NutritionSystemState = {
        ...current,
        profile: activitySyncPatch
          ? { ...current.profile, ...activitySyncPatch }
          : current.profile,
        weeklySchedule: updatedSchedule,
        updatedAt: new Date().toISOString(),
      };

      const standard = activitySyncPatch
        ? computeStandardTierSummary(
            nextState.profile,
            nextState.calibration.manualCalorieAdjustmentKcal,
          )
        : prevPlan.standard;
      const recommended = activitySyncPatch
        ? computeRecommendedTierSummary(
            nextState.profile,
            prevPlan.bodyComposition,
            nextState.calibration.manualCalorieAdjustmentKcal,
          )
        : prevPlan.recommended;
      const energy = computeEnergyExpenditure(
        nextState.profile,
        prevPlan.bodyComposition,
        nextState.weeklySchedule,
      );
      const macros = computeMacrosAndFiber(
        nextState.profile,
        prevPlan.bodyComposition,
        energy,
        nextState.weeklySchedule,
        nextState.calibration,
        { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
      );
      const micronutrients = computeMicronutrients(
        nextState.profile,
        nextState.weeklySchedule,
      );
      const calibration = computeCalibration(
        nextState.profile,
        energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        standard,
        recommended,
        bodyComposition: prevPlan.bodyComposition,
        energy,
        macros,
        micronutrients,
        calibration,
      };

      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    addCheckIn: (entry) => {
      const current = get().state;
      const prevPlan = get().plan;
      const newEntry: CalibrationCheckIn = {
        ...entry,
        id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const nextCheckIns = [
        ...current.checkIns.filter((item) => item.date !== entry.date),
        newEntry,
      ].sort((a, b) => a.date.localeCompare(b.date));

      const nextState: NutritionSystemState = {
        ...current,
        checkIns: nextCheckIns,
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    removeCheckIn: (id) => {
      const current = get().state;
      const prevPlan = get().plan;
      const nextCheckIns = current.checkIns.filter((item) => item.id !== id);
      if (nextCheckIns.length === current.checkIns.length) return;
      const nextState: NutritionSystemState = {
        ...current,
        checkIns: nextCheckIns,
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    updateCalibration: (patch) => {
      const current = get().state;
      const changedPatch = filterChangedCalibrationPatch(
        current.calibration,
        patch,
      );
      if (!changedPatch) return;

      const prevPlan = get().plan;
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          ...changedPatch,
        },
        updatedAt: new Date().toISOString(),
      };
      const calChanged = changedPatch.manualCalorieAdjustmentKcal !== undefined;
      const standard = calChanged
        ? computeStandardTierSummary(
            nextState.profile,
            nextState.calibration.manualCalorieAdjustmentKcal,
          )
        : prevPlan.standard;
      const recommended = calChanged
        ? computeRecommendedTierSummary(
            nextState.profile,
            prevPlan.bodyComposition,
            nextState.calibration.manualCalorieAdjustmentKcal,
          )
        : prevPlan.recommended;
      const macros = calChanged
        ? computeMacrosAndFiber(
            nextState.profile,
            prevPlan.bodyComposition,
            prevPlan.energy,
            nextState.weeklySchedule,
            nextState.calibration,
            { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
          )
        : prevPlan.macros;
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        standard,
        recommended,
        macros,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan);
      set({ state: nextState, plan: nextPlan });
    },

    applyRecommendedAdjustment: () => {
      const current = get().state;
      const prevPlan = get().plan;
      const delta = prevPlan.calibration.recommendedAdjustmentKcal;
      if (delta === 0) return;
      const nextAdj = Math.max(
        -300,
        Math.min(300, current.calibration.manualCalorieAdjustmentKcal + delta),
      );
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          manualCalorieAdjustmentKcal: nextAdj,
        },
        updatedAt: new Date().toISOString(),
      };
      const standard = computeStandardTierSummary(nextState.profile, nextAdj);
      const recommended = computeRecommendedTierSummary(
        nextState.profile,
        prevPlan.bodyComposition,
        nextAdj,
      );
      const macros = computeMacrosAndFiber(
        nextState.profile,
        prevPlan.bodyComposition,
        prevPlan.energy,
        nextState.weeklySchedule,
        nextState.calibration,
        { rebalanceWeek: nextState.scheduleBaselineMode === "rebalanced" },
      );
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        standard,
        recommended,
        macros,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    markComprehensiveReviewDone: () => {
      const current = get().state;
      const prevPlan = get().plan;
      const todayIso = formatLocalDateKey(new Date());
      const nextState: NutritionSystemState = {
        ...current,
        calibration: {
          ...current.calibration,
          lastComprehensiveReviewDate: todayIso,
        },
        updatedAt: new Date().toISOString(),
      };
      const calibration = computeCalibration(
        nextState.profile,
        prevPlan.energy,
        prevPlan.macros,
        nextState.checkIns,
        nextState.calibration,
      );
      const nextPlan: IntegratedNutritionPlan = {
        ...prevPlan,
        calibration,
      };
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    rebalanceWeekSchedule: () => {
      const current = get().state;
      const nextState: NutritionSystemState = {
        ...current,
        scheduleBaselineMode: "rebalanced",
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    setScheduleBaselineMode: (mode) => {
      const current = get().state;
      if ((current.scheduleBaselineMode ?? "isolated") === mode) return;
      const nextState: NutritionSystemState = {
        ...current,
        scheduleBaselineMode: mode,
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    setSemanticParsingEnabled: (enabled) => {
      const current = get().state;
      if ((current.semanticParsingEnabled !== false) === enabled) return;
      const nextState: NutritionSystemState = {
        ...current,
        semanticParsingEnabled: enabled,
        updatedAt: new Date().toISOString(),
      };
      const nextPlan = computeIntegratedNutritionPlan(nextState);
      schedulePersistAndSync(nextState, nextPlan, true);
      set({ state: nextState, plan: nextPlan });
    },

    resetAll: () => {
      const fresh = createDefaultNutritionSystemState(readSeedFromAppStorage());
      const plan = computeIntegratedNutritionPlan(fresh);
      schedulePersistAndSync(fresh, plan, true);
      set({ state: fresh, plan });
    },
  }),
);
