import { MealTime, type Food } from "@/src/screens/home/types";
import {
  ADD_MEAL_ROUTING_SCHEMA_VERSION,
  HYDRATION_OVERFLOW_ML_THRESHOLD,
  LEARNED_HIGH_CONFIDENCE_THRESHOLD,
  absorbDeltaAcrossUnlockedSlots,
  buildAdvisorContextFromSnapshot,
  buildLiveMealSnapshot,
  classifySemanticTag,
  clearLiveMealSnapshotCache,
  coalesceRoutingNotices,
  computeRealisticDefaultSlotTargets,
  computeSlotListVersion,
  createDefaultAddMealRoutingPreferences,
  detectRapidFollowUpIntent,
  evaluateLearnedAffinity,
  inferServingBucket,
  normalizeItemKey,
  normalizeLiveSlots,
  rebalanceSlotTargets,
  resolveTargetSlot,
  shouldSuppressCapNudge,
  updateLearnedPreferenceRecord,
  computeWeeklySmoothingSummary,
} from "../liveMealSnapshot";
import {
  loadAddMealRoutingPreferences,
  recordCommittedMealRouting,
  resetAddMealRoutingStoreForTests,
  resetAllLearnedPreferences,
  resetCalorieDistribution,
  resetItemLearnedPreference,
  sanitizeAddMealRoutingPreferences,
  saveHistoricalTargetSnapshot,
  setSlotTargetOverride,
  toggleLockSlot,
  toggleOffDayMode,
} from "@/src/screens/addMeal/mealRoutingStore";

const makeFood = (overrides: Partial<Food> = {}): Food =>
  ({
    id: overrides.id ?? "f1",
    name: overrides.name ?? "Grilled Chicken",
    energy: overrides.energy ?? 320,
    protein: overrides.protein ?? 32,
    carbohydrate: overrides.carbohydrate ?? 4,
    total_fat: overrides.total_fat ?? 12,
    multiplier: overrides.multiplier ?? 1,
    ...overrides,
  }) as Food;

describe("LiveMealSnapshot pure engine", () => {
  beforeEach(() => {
    clearLiveMealSnapshotCache();
    resetAddMealRoutingStoreForTests();
  });

  test("handles dynamic live slot counts (<5, =5, >5, custom IDs, pre-breakfast ordering)", () => {
    const small = normalizeLiveSlots(["pre_breakfast", "breakfast", "snack"]);
    expect(small.map((s) => s.id)).toEqual(["pre_breakfast", "breakfast", "snack"]);

    const five = normalizeLiveSlots(["breakfast", "meal_4", "lunch", "dinner", "drink"]);
    expect(five).toHaveLength(5);

    const seven = normalizeLiveSlots([
      "suhoor",
      "breakfast",
      "meal_4",
      "lunch",
      "snack",
      "dinner",
      "drink",
    ]);
    expect(seven).toHaveLength(7);

    const vA = computeSlotListVersion(seven);
    const reordered = [...seven].reverse();
    const vB = computeSlotListVersion(reordered);
    expect(vA).not.toBe(vB);
  });

  test("decouples destinationSlot, actualTime, and semanticTag without rigid boxes", () => {
    const orangeJuice = makeFood({ id: "oj", name: "Orange Juice", category_id: 14, energy: 110 });
    const apple = makeFood({ id: "ap", name: "Fresh Apple", category_id: 9, energy: 95 });
    const burgerMeal = makeFood({ id: "bg", name: "Chicken Burger Combo", energy: 620 });

    expect(classifySemanticTag(orangeJuice)).toBe("beverage");
    expect(classifySemanticTag(apple)).toBe("fruit_snack");
    expect(classifySemanticTag(burgerMeal)).toBe("compound_item");

    const slots = normalizeLiveSlots(["breakfast", "lunch", "snack", "dinner", "drink"]);
    const snap = buildLiveMealSnapshot({
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: slots,
    });
    const actualIso = "2026-12-20T08:15:00.000Z";
    const decision = resolveTargetSlot({
      food: orangeJuice,
      liveSlots: snap.orderedSlots,
      slotBudgets: snap.slotBudgets,
      explicitOverrideSlotId: "lunch",
      actualTimeIso: actualIso,
      now: new Date(actualIso),
    });

    expect(decision.destinationSlot).toBe("lunch");
    expect(decision.actualTime).toBe(actualIso);
    expect(decision.semanticTag).toBe("beverage");
    expect(decision.routingSource).toBe("manual_override");
  });

  test("detects rapid follow-up add-on intent for drinks and fruit within 25 minutes", () => {
    const nowMs = Date.UTC(2026, 11, 20, 13, 15, 0);
    const mealMs = Date.UTC(2026, 11, 20, 13, 0, 0);
    expect(
      detectRapidFollowUpIntent({
        semanticTag: "beverage",
        nowMs,
        lastMainMealTimestampMs: mealMs,
      }),
    ).toBe("follow_up_addon");
    expect(
      detectRapidFollowUpIntent({
        semanticTag: "beverage",
        nowMs: nowMs + 60 * 60 * 1000,
        lastMainMealTimestampMs: mealMs,
      }),
    ).toBe("main_entry");
    expect(inferServingBucket(0.5, 100)).toBe("light");
    expect(inferServingBucket(2, 250)).toBe("large");
  });

  test("computes realistic non-zero budgets for Beverages and Snacks across any slot count", () => {
    const slots = normalizeLiveSlots([
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
      MealTime.Snack,
      MealTime.Drink,
    ]);
    const targets = computeRealisticDefaultSlotTargets(2000, slots);
    expect(targets[MealTime.Drink]).toBeGreaterThan(50);
    expect(targets[MealTime.Snack]).toBeGreaterThan(100);
    const sum = Object.values(targets).reduce((a, b) => a + b, 0);
    expect(sum).toBe(2000);
  });

  test("rebalances zero-sum keeping locked slots untouched and remainder on last unlocked slot", () => {
    const slots = normalizeLiveSlots([
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
      MealTime.Snack,
    ]);
    const result = rebalanceSlotTargets({
      dailyGoalKcal: 2000,
      slots,
      overrides: { [MealTime.Breakfast]: 700 },
      lockedSlotIds: [MealTime.Breakfast],
    });
    expect(result.targets[MealTime.Breakfast]).toBe(700);
    expect(result.sum).toBe(2000);
    expect(result.hasLockedOverflow).toBe(false);

    // Locked overflow surfaced explicitly without mutating locked targets
    const overflow = rebalanceSlotTargets({
      dailyGoalKcal: 1000,
      slots,
      overrides: { [MealTime.Breakfast]: 700, [MealTime.Lunch]: 600 },
      lockedSlotIds: [MealTime.Breakfast, MealTime.Lunch],
    });
    expect(overflow.hasLockedOverflow).toBe(true);
    expect(overflow.lockedOverflowKcal).toBe(300);
    expect(overflow.targets[MealTime.Breakfast]).toBe(700);
    expect(overflow.targets[MealTime.Lunch]).toBe(600);
  });

  test("absorbDeltaAcrossUnlockedSlots shifts surplus while keeping daily goal unchanged", () => {
    const slots = normalizeLiveSlots([
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
      MealTime.Snack,
    ]);
    const base = computeRealisticDefaultSlotTargets(2000, slots);
    const absorbed = absorbDeltaAcrossUnlockedSlots({
      sourceSlotId: MealTime.Breakfast,
      deltaKcal: 150,
      dailyGoalKcal: 2000,
      slots,
      currentTargets: base,
    });
    expect(absorbed.targets[MealTime.Breakfast]).toBe(base[MealTime.Breakfast] + 150);
    expect(absorbed.sum).toBe(2000);
  });

  test("confidence-gated learned affinity respects anti-thrashing, decay, and deleted-slot fallback", () => {
    const baseTs = Date.UTC(2026, 11, 20, 9, 0, 0);
    const key = normalizeItemKey({ id: "oats_1", name: "Oats" });
    let entry = updateLearnedPreferenceRecord({
      itemKey: key,
      targetSlotId: "breakfast",
      timestampMs: baseTs - 2 * 86400000,
      servingBucket: "standard",
    });
    entry = updateLearnedPreferenceRecord({
      existing: entry,
      itemKey: key,
      targetSlotId: "breakfast",
      timestampMs: baseTs - 86400000,
      servingBucket: "standard",
    });
    entry = updateLearnedPreferenceRecord({
      existing: entry,
      itemKey: key,
      targetSlotId: "breakfast",
      timestampMs: baseTs,
      servingBucket: "standard",
    });

    const liveSlots = normalizeLiveSlots(["breakfast", "lunch", "dinner"]);
    const high = evaluateLearnedAffinity({
      entry,
      liveSlots,
      now: new Date(baseTs),
      servingBucket: "standard",
    });
    expect(high.bestSlotId).toBe("breakfast");
    expect(high.confidence).toBeGreaterThanOrEqual(LEARNED_HIGH_CONFIDENCE_THRESHOLD);

    // Single contradictory post-save edit triggers anti-thrashing hold
    const afterOneMove = updateLearnedPreferenceRecord({
      existing: entry,
      itemKey: key,
      targetSlotId: "dinner",
      timestampMs: baseTs + 1000,
      servingBucket: "standard",
      isPostSaveEdit: true,
    });
    expect(afterOneMove.slotId).toBe("breakfast");
    expect(afterOneMove.pendingSwitch?.candidateSlotId).toBe("dinner");

    // Second consecutive move flips cleanly
    const afterTwoMoves = updateLearnedPreferenceRecord({
      existing: afterOneMove,
      itemKey: key,
      targetSlotId: "dinner",
      timestampMs: baseTs + 2000,
      servingBucket: "standard",
      isPostSaveEdit: true,
    });
    expect(afterTwoMoves.slotId).toBe("dinner");

    // Deleted slot triggers safe fallback flag
    const missingSlots = normalizeLiveSlots(["lunch", "snack"]);
    const fallback = evaluateLearnedAffinity({
      entry,
      liveSlots: missingSlots,
      now: new Date(baseTs),
      servingBucket: "standard",
    });
    expect(fallback.usedFallbackForMissingSlot).toBe(true);
  });

  test("conflict matrix: manual override > Off-Day pauses nudges > learned over-cap warning vs strictNoOverflow", () => {
    const slots = normalizeLiveSlots(["breakfast", "lunch", "snack", "drink"]);
    const prefs = createDefaultAddMealRoutingPreferences();
    const now = new Date("2026-12-20T12:00:00.000Z");
    const drink = makeFood({ id: "juice1", name: "Apple Juice", category_id: 14, energy: 140 });
    const fullDrinkSnap = buildLiveMealSnapshot({
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: slots,
      mealsBySlot: { drink: [makeFood({ id: "d1", name: "Smoothie", energy: 350, category_id: 14 })] },
      preferences: { ...prefs, strictNoOverflow: false },
    });

    // Normal mode keeps semantic drink slot with warning
    const kept = resolveTargetSlot({
      food: drink,
      liveSlots: fullDrinkSnap.orderedSlots,
      slotBudgets: fullDrinkSnap.slotBudgets,
      now,
      strictNoOverflow: false,
    });
    expect(kept.destinationSlot).toBe("drink");
    expect(kept.overCapWarning).toBe(true);

    // strictNoOverflow reroutes to next open slot
    const rerouted = resolveTargetSlot({
      food: drink,
      liveSlots: fullDrinkSnap.orderedSlots,
      slotBudgets: fullDrinkSnap.slotBudgets,
      now,
      strictNoOverflow: true,
    });
    expect(rerouted.destinationSlot).not.toBe("drink");
    expect(rerouted.reasonCode).toBe("strict_overflow_rerouted");

    // Off-Day suppresses cap nudges & auto-resumes on the next day
    const offSnap = buildLiveMealSnapshot({
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: slots,
      preferences: { ...prefs, offDayDates: ["2026-12-20"] },
    });
    expect(offSnap.offDayMode).toBe(true);
    expect(shouldSuppressCapNudge({ snapshot: offSnap, nudgeKind: "cap" }).suppressed).toBe(true);

    const nextDaySnap = buildLiveMealSnapshot({
      date: "2026-12-21",
      todayDate: "2026-12-21",
      dailyGoalKcal: 2000,
      liveSlots: slots,
      preferences: { ...prefs, offDayDates: ["2026-12-20"] },
    });
    expect(nextDaySnap.offDayMode).toBe(false);
    expect(shouldSuppressCapNudge({ snapshot: nextDaySnap, nudgeKind: "cap" }).suppressed).toBe(false);

    // Duplicate snapshot version deduplicates nudges
    expect(
      shouldSuppressCapNudge({
        snapshot: nextDaySnap,
        lastEmittedSnapshotVersion: nextDaySnap.snapshotVersion,
        nudgeKind: "general",
      }),
    ).toEqual({ suppressed: true, reason: "duplicate_snapshot" });
  });

  test("preserves historical target immutability, ignores invalid/NaN logs, and detects multi-day overage", () => {
    const slots = normalizeLiveSlots(["breakfast", "lunch", "dinner"]);
    const savedPast = {
      date: "2026-12-10",
      dailyGoalKcal: 1800,
      slotTargets: { breakfast: 500, lunch: 700, dinner: 600 },
      snapshotVersion: "oldv1",
      capturedAt: "2026-12-10T20:00:00.000Z",
      isLocked: true,
    };
    const snap = buildLiveMealSnapshot({
      date: "2026-12-10",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2600,
      liveSlots: slots,
      mealsBySlot: {
        breakfast: [
          makeFood({ id: "ok", energy: 400 }),
          makeFood({ id: "bad1", energy: NaN }),
          makeFood({ id: "bad2", energy: -50 }),
        ],
      },
      preferences: {
        targetSnapshotsByDate: { "2026-12-10": savedPast },
      },
    });
    expect(snap.historicalSnapshotUsed).toBe(true);
    expect(snap.referenceGoalKcal).toBe(1800);
    expect(snap.totalConsumedKcal).toBe(400);
    expect(snap.degradedSignals.invalidLogsIgnored).toBe(2);

    const ws = computeWeeklySmoothingSummary({
      targetDate: "2026-12-20",
      dailyGoalKcal: 2000,
      dailyLogs: [
        { date: "2026-12-17", mealsCount: 3, calories: 2300, proteinGrams: 100, carbsGrams: 250, fatGrams: 70, waterMl: 2000, hasMicronutrientData: false, micronutrientTotals: {} },
        { date: "2026-12-18", mealsCount: 3, calories: 2400, proteinGrams: 100, carbsGrams: 250, fatGrams: 70, waterMl: 2000, hasMicronutrientData: false, micronutrientTotals: {} },
        { date: "2026-12-19", mealsCount: 3, calories: 2250, proteinGrams: 100, carbsGrams: 250, fatGrams: 70, waterMl: 2000, hasMicronutrientData: false, micronutrientTotals: {} },
      ],
    });
    expect(ws.trendStatus).toBe("multi_day_overage");
    expect(ws.overageStreakDays).toBe(3);
  });

  test("coalesces duplicate notices and builds complete versioned AdvisorLiveMealContext", () => {
    const coalesced = coalesceRoutingNotices([
      { id: "1", kind: "over_cap_learned_kept", severity: "warning", slotId: "drink" },
      { id: "2", kind: "over_cap_learned_kept", severity: "warning", slotId: "drink" },
    ]);
    expect(coalesced).toHaveLength(1);
    expect(coalesced[0].count).toBe(2);

    const snap = buildLiveMealSnapshot({
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: ["breakfast", "lunch", "snack", "drink"],
      mealsBySlot: {
        drink: [makeFood({ id: "latte", name: "Latte", category_id: 14, energy: 250 })],
        breakfast: [makeFood({ id: "b1", name: "Eggs", energy: 1900 })],
      },
      waterMl: HYDRATION_OVERFLOW_ML_THRESHOLD + 200,
      waterTargetMl: 2200,
      isDraft: true,
    });
    const ctx = buildAdvisorContextFromSnapshot(snap, {
      now: new Date("2026-12-20T18:00:00.000Z"),
      wasOverridden: true,
      postSaveMovesCount: 2,
    });
    expect(ctx.isDraft).toBe(true);
    expect(ctx.hydrationSummary.isOverflow).toBe(true);
    expect(ctx.beverageCalories).toBe(250);
    expect(ctx.isOverDailyGoal).toBe(true);
    expect(ctx.realOverageKcal).toBe(150);
    expect(ctx.routingMeta.wasOverridden).toBe(true);
    expect(ctx.routingMeta.postSaveMovesCount).toBe(2);
    expect(ctx.nudgeSignature).toBeTruthy();
  });

  test("sanitizes corrupt/wrong-version storage and enforces granular isolated resets", () => {
    const recovered = sanitizeAddMealRoutingPreferences({ schemaVersion: 999, garbage: true });
    expect(recovered.recoveredFromCorrupt).toBe(true);
    expect(recovered.prefs.schemaVersion).toBe(ADD_MEAL_ROUTING_SCHEMA_VERSION);

    recordCommittedMealRouting({ itemKey: "id:item_a", slotId: "breakfast", timestampMs: 1700000000000 });
    recordCommittedMealRouting({ itemKey: "id:item_b", slotId: "dinner", timestampMs: 1700000000000 });
    setSlotTargetOverride("breakfast", 650);
    toggleLockSlot("breakfast");
    toggleOffDayMode("2026-12-20");

    // Past-day locked snapshot cannot be overwritten
    expect(
      saveHistoricalTargetSnapshot(
        {
          date: "2026-12-01",
          dailyGoalKcal: 1900,
          slotTargets: { breakfast: 600 },
          snapshotVersion: "v1",
          capturedAt: "2026-12-01T10:00:00.000Z",
          isLocked: true,
        },
        "2026-12-20",
      ),
    ).toBe(true);
    expect(
      saveHistoricalTargetSnapshot(
        {
          date: "2026-12-01",
          dailyGoalKcal: 2500,
          slotTargets: { breakfast: 900 },
          snapshotVersion: "v2",
          capturedAt: "2026-12-20T10:00:00.000Z",
          isLocked: true,
        },
        "2026-12-20",
      ),
    ).toBe(false);

    // Clearing 1 item leaves other item & overrides/locks intact
    resetItemLearnedPreference("id:item_a");
    let prefs = loadAddMealRoutingPreferences();
    expect(prefs.learnedPreferences["id:item_a"]).toBeUndefined();
    expect(prefs.learnedPreferences["id:item_b"]).toBeDefined();
    expect(prefs.slotTargetOverrides.breakfast).toBe(650);
    expect(prefs.lockedSlots).toContain("breakfast");

    // Resetting distribution clears overrides/locks only
    resetCalorieDistribution();
    prefs = loadAddMealRoutingPreferences();
    expect(prefs.slotTargetOverrides).toEqual({});
    expect(prefs.lockedSlots).toEqual([]);
    expect(prefs.learnedPreferences["id:item_b"]).toBeDefined();

    // Resetting all learned prefs clears remaining learned items
    resetAllLearnedPreferences();
    prefs = loadAddMealRoutingPreferences();
    expect(prefs.learnedPreferences).toEqual({});
    expect(prefs.targetSnapshotsByDate["2026-12-01"]?.dailyGoalKcal).toBe(1900);
  });

  test("memoization returns identical cached object for identical inputs", () => {
    const input = {
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: ["breakfast", "lunch", "dinner"],
      generatedAt: "2026-12-20T12:00:00.000Z",
    };
    const a = buildLiveMealSnapshot(input);
    const b = buildLiveMealSnapshot(input);
    expect(a).toBe(b);
  });
});
