import test from "node:test";
import assert from "node:assert/strict";
import {
  ONE_TIME_DAILY_TIP_IDS,
  isOneTimeDailyTip,
  resolveDailyTipActionSpec,
  resolveDailyTipNavigationTarget,
} from "../tipActions";
import { generatePersonalizedDailyTips } from "../dailyTipsEngine";
import { createDefaultNutritionSystemState } from "../../nutritionSystem";

test("setup_confirm tips map to confirm/review CTAs and never mark_done", () => {
  const setupIds = [
    "completeCoreTargetsSetup",
    "setPersonalBedtimeOverride",
    "confirmHealthSafetyProfile",
    "addWaistOrBodyFatEstimate",
    "chooseDietaryPatternPreferences",
    "fillTodayStateEnergyTags",
  ];

  for (const id of setupIds) {
    const spec = resolveDailyTipActionSpec(id, {
      effectiveDate: "2026-12-23",
      systemTier: "advanced",
      focusNonce: "n-1",
    });
    assert.equal(spec.mode, "setup_confirm");
    assert.equal(spec.primaryCta, "confirm_now");
    assert.ok(spec.target, `expected target for ${id}`);
    assert.equal(spec.target?.params.focusTs, "n-1");
    assert.equal(spec.locationCta, undefined);
  }

  const conflictSpec = resolveDailyTipActionSpec(
    "safety_conflict_needs_confirmation",
    {
      effectiveDate: "2026-12-23",
      systemTier: "recommended",
      focusNonce: "n-2",
    },
  );
  assert.equal(conflictSpec.mode, "setup_confirm");
  assert.equal(conflictSpec.primaryCta, "review_now");
  assert.equal(conflictSpec.oneTime, false);
  assert.equal(conflictSpec.target?.params.focusSection, "recommended-health");
});

test("oneTime classification retires single-shot setup and feature discovery tips only", () => {
  assert.equal(isOneTimeDailyTip("completeCoreTargetsSetup"), true);
  assert.equal(isOneTimeDailyTip("discoverDrinkShortcutHome"), true);
  assert.equal(isOneTimeDailyTip("fillTodayStateEnergyTags"), false);
  assert.equal(isOneTimeDailyTip("safety_conflict_needs_confirmation"), false);
  assert.equal(isOneTimeDailyTip("neglectedZeroWaterReminder"), false);
  assert.equal(isOneTimeDailyTip("iron_vitamin_c_tea_gap"), false);
  assert.equal(ONE_TIME_DAILY_TIP_IDS.size, 14);
});

test("location-linked tips expose a contextual primary CTA and a companion location CTA", () => {
  const discovery = resolveDailyTipActionSpec("discoverConsumedAtTimePicker", {
    effectiveDate: "2026-12-23",
    systemTier: "standard",
    focusNonce: "n-3",
  });
  assert.equal(discovery.mode, "habit_with_location");
  assert.equal(discovery.oneTime, true);
  assert.equal(discovery.primaryCta, "got_it");
  assert.equal(discovery.locationCta, "show_location");
  assert.equal(discovery.target?.pathname, "/(auth)/(tabs)/(home)/addMeal");
  assert.equal(discovery.target?.params.focusSection, "consumed_at");

  const hydration = resolveDailyTipActionSpec("neglectedZeroWaterReminder", {
    effectiveDate: "2026-12-23",
    systemTier: "standard",
    focusNonce: "n-4",
  });
  assert.equal(hydration.mode, "habit_with_location");
  assert.equal(hydration.oneTime, false);
  assert.equal(hydration.primaryCta, "hydrated_done");
  assert.equal(hydration.locationCta, "open_water");
  assert.equal(hydration.target?.pathname, "/(auth)/(tabs)/(home)/addWater");
  assert.equal(hydration.target?.params.focusSection, "water_intake");

  const coach = resolveDailyTipActionSpec("coachFocusWeakest", {
    effectiveDate: "2026-12-23",
    systemTier: "advanced",
    focusNonce: "n-5",
  });
  assert.equal(coach.mode, "habit_with_location");
  assert.equal(coach.oneTime, false);
  assert.equal(coach.primaryCta, "reviewed_done");
  assert.equal(coach.locationCta, "open_coach");
  assert.equal(coach.target?.params.focusSection, "score_breakdown");
});

test("nutritionSystem setup targets adapt to standard, recommended, and advanced tiers", () => {
  const stdBodyFat = resolveDailyTipNavigationTarget(
    "addWaistOrBodyFatEstimate",
    { effectiveDate: "2026-12-23", systemTier: "standard", focusNonce: "s1" },
  );
  assert.equal(stdBodyFat?.params.focusSection, "tier-switcher");

  const recBodyFat = resolveDailyTipNavigationTarget(
    "addWaistOrBodyFatEstimate",
    {
      effectiveDate: "2026-12-23",
      systemTier: "recommended",
      focusNonce: "r1",
    },
  );
  assert.equal(recBodyFat?.params.focusSection, "recommended-body-fat");

  const advBodyFat = resolveDailyTipNavigationTarget(
    "addWaistOrBodyFatEstimate",
    { effectiveDate: "2026-12-23", systemTier: "advanced", focusNonce: "a1" },
  );
  assert.equal(advBodyFat?.params.focusTab, "physiology");
  assert.equal(advBodyFat?.params.focusSection, "physiology-body-fat");
});

test("standard habit tips keep mark_done behavior with no navigation target", () => {
  const regular = resolveDailyTipActionSpec("iron_vitamin_c_tea_gap", {
    effectiveDate: "2026-12-23",
    systemTier: "recommended",
  });
  assert.deepEqual(regular, {
    mode: "standard_habit",
    oneTime: false,
    primaryCta: "mark_done",
  });
});

test("generatePersonalizedDailyTips permanently excludes retiredTipIds and backfills 5 tips", () => {
  const state = createDefaultNutritionSystemState();
  state.systemTier = "standard";
  state.profile.healthStatusConfirmed = false;
  state.profile.usualBedtime = null;

  const initial = generatePersonalizedDailyTips({
    date: "2026-12-23",
    now: new Date("2026-12-23T12:00:00"),
    nutritionState: state,
    meals: {},
    maxTips: 5,
  });
  assert.equal(initial.length, 5);

  const firstRetired = initial.slice(0, 2).map((t) => t.id);
  const afterRetire = generatePersonalizedDailyTips({
    date: "2026-12-23",
    now: new Date("2026-12-23T12:00:00"),
    nutritionState: state,
    meals: {},
    maxTips: 5,
    retiredTipIds: firstRetired,
  });
  assert.equal(afterRetire.length, 5);
  for (const id of firstRetired) {
    assert.equal(
      afterRetire.some((tip) => tip.id === id),
      false,
      `retired tip ${id} should not reappear`,
    );
  }
});
