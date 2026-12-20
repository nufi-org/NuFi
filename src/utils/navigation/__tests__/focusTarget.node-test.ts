import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFocusNonce,
  isValidIsoDateParam,
  resolveMealHistoryFocusSection,
  resolveMicronutrientsFocusSection,
  resolveNutritionFocusDestination,
} from "../focusTarget";

test("buildFocusNonce produces unique tokens on consecutive calls", () => {
  const first = buildFocusNonce();
  const second = buildFocusNonce();
  assert.notEqual(first, second);
  assert.ok(first.length > 0);
  assert.ok(second.length > 0);
});

test("returns empty target when no focus params are supplied", () => {
  assert.deepEqual(resolveNutritionFocusDestination({}, "standard"), {
    nonce: null,
  });
  assert.deepEqual(
    resolveNutritionFocusDestination({ focusIntent: "unknown" }, "advanced"),
    {
      nonce: null,
    },
  );
});

test("resolves activity_details intent accurately per active tier", () => {
  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "activity_details", focusDay: "wednesday", focusTs: "t1" },
      "standard",
    ),
    {
      tab: undefined,
      section: "standard-activity",
      day: "wednesday",
      expand: undefined,
      nonce: "t1",
    },
  );

  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "activity_details", focusDay: "wednesday", focusTs: "t2" },
      "recommended",
    ),
    {
      tab: undefined,
      section: "recommended-activity",
      day: "wednesday",
      expand: undefined,
      nonce: "t2",
    },
  );

  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "activity_details", focusDay: "wednesday", focusTs: "t3" },
      "advanced",
    ),
    {
      tab: "schedule",
      section: "schedule-workout-details",
      day: "wednesday",
      expand: "workout_details",
      nonce: "t3",
    },
  );
});

test("resolves day_inputs intent to the exact day schedule in advanced tier", () => {
  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "day_inputs", focusDay: "tuesday", focusTs: "n1" },
      "advanced",
    ),
    {
      tab: "schedule",
      section: "schedule-day",
      day: "tuesday",
      expand: undefined,
      nonce: "n1",
    },
  );
});

test("resolves daily_targets intent across all three tiers", () => {
  assert.equal(
    resolveNutritionFocusDestination(
      { focusIntent: "daily_targets", focusTs: "1" },
      "standard",
    ).section,
    "standard-targets",
  );
  assert.equal(
    resolveNutritionFocusDestination(
      { focusIntent: "daily_targets", focusTs: "2" },
      "recommended",
    ).section,
    "recommended-outputs",
  );
  const adv = resolveNutritionFocusDestination(
    { focusIntent: "daily_targets", focusDay: "friday", focusTs: "3" },
    "advanced",
  );
  assert.equal(adv.tab, "schedule");
  assert.equal(adv.section, "schedule-day");
  assert.equal(adv.day, "friday");
});

test("resolves adherence_and_capabilities intent to capabilities or calibration weekly review", () => {
  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "adherence_and_capabilities", focusTs: "a1" },
      "standard",
    ),
    {
      tab: undefined,
      section: "capabilities",
      day: undefined,
      expand: undefined,
      nonce: "a1",
    },
  );

  assert.deepEqual(
    resolveNutritionFocusDestination(
      { focusIntent: "adherence_and_capabilities", focusTs: "a2" },
      "advanced",
    ),
    {
      tab: "calibration",
      section: "calibration-weekly-review",
      day: undefined,
      expand: undefined,
      nonce: "a2",
    },
  );
});

test("explicit params override intent defaults and ignore invalid values", () => {
  const result = resolveNutritionFocusDestination(
    {
      focusIntent: "daily_targets",
      focusTab: "macros",
      focusSection: "macros-carbs",
      focusDay: "invalid-day",
      focusTs: ["arr-1", "arr-2"],
    },
    "advanced",
  );
  assert.deepEqual(result, {
    tab: "macros",
    section: "macros-carbs",
    day: undefined,
    expand: undefined,
    nonce: "arr-1",
  });
});

test("resolveMicronutrientsFocusSection falls back safely when optional cards are hidden", () => {
  assert.equal(
    resolveMicronutrientsFocusSection("status_summary", { hasMicroData: true }),
    "status_summary",
  );
  assert.equal(
    resolveMicronutrientsFocusSection("status_summary", { hasMicroData: false }),
    "items",
  );
  assert.equal(
    resolveMicronutrientsFocusSection("interactions", { hasInteractions: false }),
    "items",
  );
  assert.equal(resolveMicronutrientsFocusSection("bad_id"), undefined);
});

test("resolveMealHistoryFocusSection and isValidIsoDateParam validate cleanly", () => {
  assert.equal(resolveMealHistoryFocusSection("edit_meals"), "edit_meals");
  assert.equal(resolveMealHistoryFocusSection("other"), undefined);
  assert.equal(isValidIsoDateParam("2026-12-19"), "2026-12-19");
  assert.equal(isValidIsoDateParam("2026-02-31"), undefined);
  assert.equal(isValidIsoDateParam("not-a-date"), undefined);
});
