import { MealTime, type Food } from "@/src/screens/home/types";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import {
  HYDRATION_OVERFLOW_ML_THRESHOLD,
  absorbDeltaAcrossUnlockedSlots,
  buildAdvisorContextFromSnapshot,
  buildLiveMealSnapshot,
  classifySemanticTag,
  clearLiveMealSnapshotCache,
  coalesceRoutingNotices,
  computeDeterministicHash,
  computeRealisticDefaultSlotTargets,
  computeSlotListVersion,
  computeWeeklySmoothingSummary,
  createDefaultAddMealRoutingPreferences,
  detectRapidFollowUpIntent,
  evaluateLearnedAffinity,
  inferServingBucket,
  inferSlotRole,
  isWeekendDate,
  normalizeItemKey,
  normalizeLiveSlots,
  rebalanceSlotTargets,
  resolveTargetSlot,
  shouldSuppressCapNudge,
  updateLearnedPreferenceRecord,
  type LearnedPreferenceEntry,
} from "../liveMealSnapshot";

const makeFood = (overrides: Record<string, unknown> = {}): Food =>
  ({
    id: "f1",
    name: "Grilled Chicken",
    energy: 320,
    protein: 32,
    carbohydrate: 4,
    total_fat: 12,
    multiplier: 1,
    ...overrides,
  }) as unknown as Food;

const makeDailyLog = (
  date: string,
  calories: number,
): DailyTrackedNutritionTotals => ({
  date,
  mealsCount: 3,
  calories,
  proteinGrams: 110,
  carbsGrams: 220,
  fatGrams: 70,
  waterMl: 2000,
  hasMicronutrientData: false,
  micronutrientTotals: {},
});

function buildPreferenceUpdateFixtures() {
  const baseTs = Date.UTC(2026, 11, 20, 9, 30, 0);
  const weekdayTs = Date.UTC(2026, 11, 21, 8, 30, 0);
  const key = "id:oats_1";
  let entry = updateLearnedPreferenceRecord({
    itemKey: key,
    targetSlotId: "breakfast",
    slotLabelSnapshot: "Breakfast",
    timestampMs: weekdayTs - 3 * 86400000,
    servingBucket: "standard",
  });
  entry = updateLearnedPreferenceRecord({
    existing: entry,
    itemKey: key,
    targetSlotId: "breakfast",
    timestampMs: weekdayTs - 86400000,
    servingBucket: "standard",
  });
  entry = updateLearnedPreferenceRecord({
    existing: entry,
    itemKey: key,
    targetSlotId: "breakfast",
    timestampMs: baseTs,
    servingBucket: "light",
  });
  const afterSingleEdit = updateLearnedPreferenceRecord({
    existing: entry,
    itemKey: key,
    targetSlotId: "dinner",
    timestampMs: baseTs + 1000,
    servingBucket: "standard",
    isPostSaveEdit: true,
  });
  const afterSecondEdit = updateLearnedPreferenceRecord({
    existing: afterSingleEdit,
    itemKey: key,
    targetSlotId: "dinner",
    timestampMs: baseTs + 2000,
    servingBucket: "standard",
    isPostSaveEdit: true,
  });
  const pinnedEntry: LearnedPreferenceEntry = { ...entry, pinned: true };
  const afterPinnedMove = updateLearnedPreferenceRecord({
    existing: pinnedEntry,
    itemKey: key,
    targetSlotId: "lunch",
    timestampMs: baseTs + 3000,
    servingBucket: "standard",
    isPostSaveEdit: true,
  });
  return { baseTs, entry, afterSingleEdit, afterSecondEdit, afterPinnedMove };
}

function buildAggregatePreferenceEntry(baseTs: number): LearnedPreferenceEntry {
  return {
    itemKey: "id:agg",
    slotId: "lunch",
    totalCount: 5,
    weekdayCount: 4,
    weekendCount: 1,
    lastTimestampMs: baseTs,
    typicalHour: 13,
    typicalWeekendHour: 14,
    servingBucketCounts: { standard: { lunch: 4, dinner: 3 } },
    slotCounts: { lunch: 4, dinner: 1 },
  };
}

function buildAntiThrashEntry(baseTs: number): LearnedPreferenceEntry {
  return {
    itemKey: "id:at",
    slotId: "breakfast",
    totalCount: 4,
    weekdayCount: 4,
    weekendCount: 0,
    lastTimestampMs: baseTs,
    typicalHour: 8,
    typicalWeekendHour: null,
    servingBucketCounts: { standard: { breakfast: 1, dinner: 3 } },
    slotCounts: { breakfast: 1, dinner: 3 },
    pendingSwitch: {
      candidateSlotId: "dinner",
      consecutiveCount: 1,
      lastAtMs: baseTs,
    },
  };
}

function buildPreferenceFixtures() {
  const updates = buildPreferenceUpdateFixtures();
  const aggregateOnly = buildAggregatePreferenceEntry(updates.baseTs);
  const liveSlots = normalizeLiveSlots(["breakfast", "lunch", "dinner"]);
  const switchCostEntry: LearnedPreferenceEntry = {
    ...aggregateOnly,
    slotId: "dinner",
  };
  const antiThrashEntry = buildAntiThrashEntry(updates.baseTs);
  return { ...updates, liveSlots, switchCostEntry, antiThrashEntry };
}

function buildWeeklySummaryFixtures() {
  return {
    weeklyInsufficient: computeWeeklySmoothingSummary({
      targetDate: "2026-12-20",
      dailyGoalKcal: 2000,
      dailyLogs: [],
    }),
    weeklyBalanced: computeWeeklySmoothingSummary({
      targetDate: "2026-12-20",
      dailyGoalKcal: 2000,
      todayConsumedKcal: 1950,
      dailyLogs: [
        makeDailyLog("2026-12-18", 1980),
        makeDailyLog("2026-12-19", 2000),
      ],
    }),
    weeklyMild: computeWeeklySmoothingSummary({
      targetDate: "2026-12-20",
      dailyGoalKcal: 2000,
      dailyLogs: [
        makeDailyLog("2026-12-18", 1900),
        makeDailyLog("2026-12-19", 2150),
      ],
    }),
    weeklyMulti: computeWeeklySmoothingSummary({
      targetDate: "2026-12-20",
      dailyGoalKcal: 2000,
      enabled: false,
      dailyLogs: [
        makeDailyLog("2026-12-17", 2300),
        makeDailyLog("2026-12-18", 2400),
        makeDailyLog("2026-12-19", 2250),
      ],
    }),
  };
}

function buildResolutionFixtures() {
  const now = new Date("2026-12-20T12:00:00.000Z");
  const baseTs = now.getTime();
  const slots = normalizeLiveSlots(["breakfast", "lunch", "snack", "drink"]);
  const fullDrinkSnap = buildLiveMealSnapshot({
    date: "2026-12-20",
    todayDate: "2026-12-20",
    dailyGoalKcal: 2000,
    liveSlots: slots,
    generatedAt: "2026-12-20T12:00:00.000Z",
    mealsBySlot: {
      drink: [
        makeFood({ id: "d1", name: "Smoothie", category_id: 14, energy: 350 }),
      ],
      snack: [
        makeFood({ id: "s1", name: "Almonds", category_id: 12, energy: 400 }),
      ],
    },
  });
  const allFullSnap = buildLiveMealSnapshot({
    date: "2026-12-20",
    todayDate: "2026-12-20",
    dailyGoalKcal: 2000,
    liveSlots: slots,
    generatedAt: "2026-12-20T12:00:00.000Z",
    mealsBySlot: {
      breakfast: [makeFood({ id: "b1", energy: 900 })],
      lunch: [makeFood({ id: "l1", energy: 900 })],
      snack: [makeFood({ id: "s1", energy: 400 })],
      drink: [makeFood({ id: "d1", energy: 300, category_id: 14 })],
    },
  });
  let learnedOats = updateLearnedPreferenceRecord({
    itemKey: "id:oats",
    targetSlotId: "drink",
    timestampMs: baseTs - 86400000,
    servingBucket: "standard",
  });
  learnedOats = updateLearnedPreferenceRecord({
    existing: learnedOats,
    itemKey: "id:oats",
    targetSlotId: "drink",
    timestampMs: baseTs - 3600000,
    servingBucket: "standard",
  });
  const drink = makeFood({ id: "oj", name: "Apple Juice", category_id: 14, energy: 140 });
  const apple = makeFood({ id: "ap", name: "Fresh Apple", category_id: 9, energy: 95 });
  const oats = makeFood({ id: "oats", name: "Oats", energy: 250 });
  const chicken = makeFood({ id: "chk", name: "Grilled Chicken", energy: 350 });
  return {
    now,
    baseTs,
    fullDrinkSnap,
    allFullSnap,
    learnedOats,
    drink,
    apple,
    oats,
    chicken,
  };
}

function buildOverrideResolutionCases(
  fixtures: ReturnType<typeof buildResolutionFixtures>,
) {
  const { now, baseTs, fullDrinkSnap, learnedOats, drink, oats, chicken } = fixtures;
  const liveSlots = fullDrinkSnap.orderedSlots;
  const slotBudgets = fullDrinkSnap.slotBudgets;
  return {
    manualOverCap: resolveTargetSlot({
      food: drink,
      liveSlots,
      slotBudgets,
      explicitOverrideSlotId: "drink",
      now,
    }),
    missingOverride: resolveTargetSlot({
      food: chicken,
      liveSlots,
      slotBudgets,
      explicitOverrideSlotId: "deleted_slot",
      now,
    }),
    offDayBeverage: resolveTargetSlot({
      food: drink,
      liveSlots,
      slotBudgets,
      lastMainMealSlotId: "lunch",
      lastMainMealTimestampMs: baseTs - 10 * 60000,
      offDayMode: true,
      now,
    }),
    learnedKeptOverCap: resolveTargetSlot({
      food: oats,
      liveSlots,
      slotBudgets,
      learnedPreferences: { "id:oats": learnedOats },
      strictNoOverflow: false,
      now,
    }),
    learnedStrictReroute: resolveTargetSlot({
      food: oats,
      liveSlots,
      slotBudgets,
      learnedPreferences: { "id:oats": learnedOats },
      strictNoOverflow: true,
      now,
    }),
  };
}

function buildLowConfidenceLearnedPref(baseTs: number) {
  return {
    itemKey: "id:oats",
    slotId: "breakfast",
    totalCount: 4,
    weekdayCount: 4,
    weekendCount: 0,
    lastTimestampMs: baseTs,
    typicalHour: 8,
    typicalWeekendHour: null,
    servingBucketCounts: { standard: { breakfast: 2, lunch: 2 } },
    slotCounts: { breakfast: 2, lunch: 2 },
  };
}

function buildSemanticResolutionCases(
  fixtures: ReturnType<typeof buildResolutionFixtures>,
) {
  const { now, baseTs, fullDrinkSnap, allFullSnap, drink, apple, oats, chicken } =
    fixtures;
  const liveSlots = fullDrinkSnap.orderedSlots;
  const slotBudgets = fullDrinkSnap.slotBudgets;
  return {
    semanticBevKept: resolveTargetSlot({
      food: drink,
      liveSlots,
      slotBudgets,
      strictNoOverflow: false,
      now,
    }),
    semanticBevReroute: resolveTargetSlot({
      food: drink,
      liveSlots,
      slotBudgets,
      strictNoOverflow: true,
      now,
    }),
    semanticSnackKept: resolveTargetSlot({
      food: apple,
      liveSlots,
      slotBudgets,
      strictNoOverflow: false,
      now,
    }),
    semanticSnackReroute: resolveTargetSlot({
      food: apple,
      liveSlots,
      slotBudgets,
      strictNoOverflow: true,
      now,
    }),
    lowConfidenceSuggestion: resolveTargetSlot({
      food: oats,
      liveSlots,
      slotBudgets,
      learnedPreferences: {
        "id:oats": buildLowConfidenceLearnedPref(baseTs),
      },
      now,
    }),
    sequentialScan: resolveTargetSlot({
      food: chicken,
      liveSlots,
      slotBudgets,
      now,
    }),
    allSlotsFullFallback: resolveTargetSlot({
      food: chicken,
      liveSlots: allFullSnap.orderedSlots,
      slotBudgets: allFullSnap.slotBudgets,
      now,
    }),
  };
}

function buildSnapshotBaseInput() {
  return {
    date: "2026-12-20",
    todayDate: "2026-12-20",
    dailyGoalKcal: 2000,
    liveSlots: ["breakfast", "lunch", "dinner", "drink"],
    generatedAt: "2026-12-20T12:00:00.000Z",
    waterMl: HYDRATION_OVERFLOW_ML_THRESHOLD + 100,
    waterTargetMl: 2200,
    mealsBySlot: {
      breakfast: [
        makeFood({ id: "b1", energy: 600, protein: undefined }),
        makeFood({ id: "bad", energy: -20 }),
        makeFood({ id: "badMult", energy: 100, multiplier: 0 }),
      ],
      drink: [
        makeFood({ id: "latte", name: "Latte", category_id: 14, energy: 250 }),
      ],
      lunch: [
        makeFood({ id: "l1", energy: 1400, fat: 40, total_fat: undefined }),
      ],
      supplements: [makeFood({ id: "vit", name: "Vitamin D", energy: 15 })],
    },
    preferences: {
      ...createDefaultAddMealRoutingPreferences(),
      lockedSlots: ["breakfast", "lunch"],
      slotTargetOverrides: { breakfast: 1200, lunch: 1100 },
    },
  };
}

function checkSnapshotCaching(baseInput: ReturnType<typeof buildSnapshotBaseInput>) {
  const snapA = buildLiveMealSnapshot(baseInput);
  const snapB = buildLiveMealSnapshot(baseInput);
  expect(snapA).toBe(snapB);
  clearLiveMealSnapshotCache();
  const snapAfterClear = buildLiveMealSnapshot(baseInput);
  expect(snapAfterClear).not.toBe(snapA);
  expect(snapAfterClear).toEqual(snapA);
  for (let i = 0; i < 26; i += 1) {
    buildLiveMealSnapshot({ ...baseInput, waterMl: i * 10 });
  }
  const evictedRebuild = buildLiveMealSnapshot(baseInput);
  expect(evictedRebuild).toEqual(snapA);
  return snapA;
}

function buildAdvisorAndNotices(
  snapA: ReturnType<typeof buildLiveMealSnapshot>,
) {
  const advisorCtx = buildAdvisorContextFromSnapshot(snapA, {
    now: new Date("2026-12-20T18:00:00.000Z"),
    wasOverridden: true,
    postSaveMovesCount: 2,
  });
  const notices = coalesceRoutingNotices([
    {
      id: "1",
      kind: "over_cap_learned_kept",
      severity: "warning",
      slotId: "drink",
    },
    {
      id: "2",
      kind: "over_cap_learned_kept",
      severity: "warning",
      slotId: "drink",
    },
    { id: "3", kind: "off_day_active", severity: "info" },
  ]);
  return { advisorCtx, notices };
}

describe("liveMealSnapshot characterization tests", () => {
  beforeEach(() => {
    clearLiveMealSnapshotCache();
  });

  describe("primitives, guards, and classification", () => {
    test("hash, slot list version, item key normalization, and weekend check", () => {
      const slots = normalizeLiveSlots(
        [
          "breakfast",
          " breakfast ",
          { id: "custom_pre", role: "custom", active: true },
          { id: "hidden", role: "custom", active: false },
          MealTime.Supplements,
          "drink",
        ],
        { breakfast: "Morning", custom_pre: "Pre-Meal" },
      );

      expect({
        hashEmpty: computeDeterministicHash(""),
        hashSample: computeDeterministicHash("nufi-live-snapshot"),
        slotListVersion: computeSlotListVersion(slots),
        normalizedSlots: slots,
        roles: [
          "breakfast",
          "lunch",
          "dinner",
          "meal_4",
          "meal_5",
          "meal_6",
          "snack",
          "morning_snack",
          "drink",
          "my_juice",
          "pre_workout",
          "post_workout",
          "quick_meal",
          "supplements",
          "other_slot",
        ].map((id) => ({ id, role: inferSlotRole(id) })),
        itemKeys: {
          nullItem: normalizeItemKey(null),
          stringKey: normalizeItemKey("  Grilled Chicken! (200g)  "),
          idKey: normalizeItemKey({ id: " Food 42 ", name: "Ignored" }),
          nameEnKey: normalizeItemKey({ name_en: "Apple Pie", name_ar: "فطيرة" }),
          nameArKey: normalizeItemKey({ name_ar: "تفاح طازج" }),
          emptyObj: normalizeItemKey({}),
        },
        weekendDays: {
          thu: isWeekendDate(new Date("2026-12-17T12:00:00Z")),
          fri: isWeekendDate(new Date("2026-12-18T12:00:00Z")),
          sat: isWeekendDate(new Date("2026-12-19T12:00:00Z")),
          sun: isWeekendDate(new Date("2026-12-20T12:00:00Z")),
          mon: isWeekendDate(new Date("2026-12-21T12:00:00Z")),
        },
      }).toMatchSnapshot();
    });

    test("semantic tags, serving buckets, and rapid follow-up intent", () => {
      const nowMs = Date.UTC(2026, 11, 20, 13, 15, 0);
      expect({
        semanticTags: {
          supplementSource: classifySemanticTag({ source: "supplement", name: "Zinc" }),
          supplementSlot: classifySemanticTag({ name: "Zinc" }, { slotId: MealTime.Supplements }),
          beverageCat14: classifySemanticTag({ name: "Orange Juice", category_id: 14, energy: 110 }),
          beverageName: classifySemanticTag({ name: "Black Coffee", energy: 5 }),
          compoundHeavy: classifySemanticTag({ name: "Chicken Burger Combo", energy: 620 }),
          compoundLight: classifySemanticTag({ name: "Small sandwich", energy: 150 }),
          fruitCat9: classifySemanticTag({ name: "Apple", category_id: 9, energy: 95 }),
          nutsCat12: classifySemanticTag({ name: "Almonds", category_id: 12, energy: 160 }),
          smallUnknown: classifySemanticTag({ name: "Plain item", energy: 120, multiplier: 1 }),
          mainMeal: classifySemanticTag({ name: "Grilled salmon fillet", energy: 450 }),
        },
        servingBuckets: {
          lightQty: inferServingBucket(0.5, 400),
          lightCal: inferServingBucket(1, 100),
          standard: inferServingBucket(1, 300),
          largeQty: inferServingBucket(2, 100),
          largeCal: inferServingBucket(1, 500),
          defaults: inferServingBucket(undefined, undefined),
        },
        intents: {
          beverageRapid: detectRapidFollowUpIntent({
            semanticTag: "beverage",
            nowMs,
            lastMainMealTimestampMs: nowMs - 10 * 60 * 1000,
          }),
          snackExactBoundary: detectRapidFollowUpIntent({
            semanticTag: "fruit_snack",
            nowMs,
            lastMainMealTimestampMs: nowMs - 25 * 60 * 1000,
          }),
          beverageTooLate: detectRapidFollowUpIntent({
            semanticTag: "beverage",
            nowMs,
            lastMainMealTimestampMs: nowMs - 26 * 60 * 1000,
          }),
          mainMealRapid: detectRapidFollowUpIntent({
            semanticTag: "main_meal",
            nowMs,
            lastMainMealTimestampMs: nowMs - 5 * 60 * 1000,
          }),
          missingTs: detectRapidFollowUpIntent({
            semanticTag: "beverage",
            nowMs,
            lastMainMealTimestampMs: null,
          }),
        },
      }).toMatchSnapshot();
    });
  });

  describe("slot targets and rebalancing", () => {
    const standardSlots = normalizeLiveSlots([
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
      MealTime.Snack,
      MealTime.Drink,
    ]);

    test("realistic defaults, rebalancing invariants, overrides, locked overflow, and delta absorption", () => {
      const defaults2000 = computeRealisticDefaultSlotTargets(2000, standardSlots);
      const defaults1999 = computeRealisticDefaultSlotTargets(1999, standardSlots);
      const defaultsSmallGoal = computeRealisticDefaultSlotTargets(100, standardSlots);
      const defaultsZero = computeRealisticDefaultSlotTargets(0, standardSlots);
      const defaultsEmpty = computeRealisticDefaultSlotTargets(2000, []);

      const lockedAndFlexible = rebalanceSlotTargets({
        dailyGoalKcal: 2000,
        slots: standardSlots,
        overrides: { [MealTime.Breakfast]: 700, [MealTime.Snack]: 250 },
        lockedSlotIds: [MealTime.Breakfast],
      });

      const scaledOverrides = rebalanceSlotTargets({
        dailyGoalKcal: 1500,
        slots: standardSlots,
        overrides: { [MealTime.Breakfast]: 900, [MealTime.Lunch]: 900 },
        lockedSlotIds: [],
      });

      const allLocked = rebalanceSlotTargets({
        dailyGoalKcal: 1500,
        slots: standardSlots.slice(0, 2),
        overrides: { [MealTime.Breakfast]: 700, [MealTime.Lunch]: 600 },
        lockedSlotIds: [MealTime.Breakfast, MealTime.Lunch],
      });

      const lockedOverflow = rebalanceSlotTargets({
        dailyGoalKcal: 1000,
        slots: standardSlots,
        overrides: { [MealTime.Breakfast]: 700, [MealTime.Lunch]: 600 },
        lockedSlotIds: [MealTime.Breakfast, MealTime.Lunch],
      });

      const allUnlockedOverrides = rebalanceSlotTargets({
        dailyGoalKcal: 2000,
        slots: standardSlots.slice(0, 2),
        overrides: { [MealTime.Breakfast]: 300, [MealTime.Lunch]: 100 },
      });

      const absorbedPlus = absorbDeltaAcrossUnlockedSlots({
        sourceSlotId: MealTime.Breakfast,
        deltaKcal: 180,
        dailyGoalKcal: 2000,
        slots: standardSlots,
        currentTargets: defaults2000,
        lockedSlotIds: [MealTime.Drink],
      });

      const absorbedMinus = absorbDeltaAcrossUnlockedSlots({
        sourceSlotId: MealTime.Lunch,
        deltaKcal: -200,
        dailyGoalKcal: 2000,
        slots: standardSlots,
        currentTargets: defaults2000,
      });

      expect({
        defaults2000,
        defaults1999,
        defaultsSmallGoal,
        defaultsZero,
        defaultsEmpty,
        lockedAndFlexible,
        scaledOverrides,
        allLocked,
        lockedOverflow,
        allUnlockedOverrides,
        absorbedPlus,
        absorbedMinus,
      }).toMatchSnapshot();
    });
  });

  describe("learned preferences and weekly smoothing", () => {
    test("preference updates, anti-thrash, pinning, decay affinity, switch cost, and weekly smoothing", () => {
      const fixtures = buildPreferenceFixtures();
      const weekly = buildWeeklySummaryFixtures();
      expect({
        afterSingleEdit: fixtures.afterSingleEdit,
        afterSecondEdit: fixtures.afterSecondEdit,
        afterPinnedMoveSlotId: fixtures.afterPinnedMove.slotId,
        emptyEval: evaluateLearnedAffinity({
          entry: null,
          liveSlots: fixtures.liveSlots,
          now: new Date(fixtures.baseTs),
          servingBucket: "standard",
        }),
        highEval: evaluateLearnedAffinity({
          entry: fixtures.entry,
          liveSlots: fixtures.liveSlots,
          now: new Date(fixtures.baseTs),
          servingBucket: "standard",
        }),
        switchCostEval: evaluateLearnedAffinity({
          entry: fixtures.switchCostEntry,
          liveSlots: fixtures.liveSlots,
          now: new Date(fixtures.baseTs),
          servingBucket: "standard",
          currentSlotId: "dinner",
        }),
        antiThrashEval: evaluateLearnedAffinity({
          entry: fixtures.antiThrashEntry,
          liveSlots: fixtures.liveSlots,
          now: new Date(fixtures.baseTs),
          servingBucket: "standard",
        }),
        missingSlotEval: evaluateLearnedAffinity({
          entry: fixtures.entry,
          liveSlots: normalizeLiveSlots(["lunch", "snack"]),
          now: new Date(fixtures.baseTs),
          servingBucket: "standard",
        }),
        ...weekly,
      }).toMatchSnapshot();
    });
  });

  describe("resolveTargetSlot priority chain", () => {
    test("covers manual override, missing override, off-day, learned, semantic, strict reroute, sequential, and all-full fallback", () => {
      const fixtures = buildResolutionFixtures();
      expect({
        ...buildOverrideResolutionCases(fixtures),
        ...buildSemanticResolutionCases(fixtures),
      }).toMatchSnapshot();
    });
  });

  describe("snapshot building, caching, advisor context, and nudge suppression", () => {
    test("builds snapshot with notices, degraded signals, historical immutability, advisor context, and cache semantics", () => {
      const baseInput = buildSnapshotBaseInput();
      const snapA = checkSnapshotCaching(baseInput);
      const { advisorCtx, notices } = buildAdvisorAndNotices(snapA);
      expect({
        snapshot: snapA,
        advisorCtx,
        notices,
        suppressOffDayCap: shouldSuppressCapNudge({
          snapshot: { ...snapA, offDayMode: true },
          nudgeKind: "cap",
        }),
        suppressOffDayGeneral: shouldSuppressCapNudge({
          snapshot: { ...snapA, offDayMode: true },
          nudgeKind: "general",
        }),
        suppressDuplicate: shouldSuppressCapNudge({
          snapshot: snapA,
          lastEmittedSnapshotVersion: snapA.snapshotVersion,
          nudgeKind: "general",
        }),
        suppressNone: shouldSuppressCapNudge({
          snapshot: snapA,
          lastEmittedSnapshotVersion: "other",
          nudgeKind: "cap",
        }),
      }).toMatchSnapshot();

      const originalWater = snapA.hydrationSummary.totalMl;
      const originalProtein = snapA.totalMacros.protein;
      const originalGapsLen = snapA.repeatedGapSlots.length;
      const originalAvg = snapA.weeklySmoothing.rollingAverageKcal;
      advisorCtx.hydrationSummary.totalMl = 999999;
      advisorCtx.totalMacros.protein = 999999;
      advisorCtx.repeatedGapSlots.push("mutated_slot");
      advisorCtx.weeklySmoothing.rollingAverageKcal = 999999;
      expect(snapA.hydrationSummary.totalMl).toBe(originalWater);
      expect(snapA.totalMacros.protein).toBe(originalProtein);
      expect(snapA.repeatedGapSlots).toHaveLength(originalGapsLen);
      expect(snapA.weeklySmoothing.rollingAverageKcal).toBe(originalAvg);
    });
  });
});
