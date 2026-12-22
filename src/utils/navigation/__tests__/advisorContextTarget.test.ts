import { resolveAdvisorContextNavigationTarget } from "../advisorContextTarget";
import {
  resolveAddWaterFocusSection,
  resolveMealHistoryFocusSection,
  resolveMicronutrientsFocusSection,
  resolveNutritionFocusDestination,
} from "../focusTarget";
import { parseIsoDateToDayOfWeek } from "@/src/utils/nutritionSystem";

describe("advisorContextTarget", () => {
  const effectiveDate = "2026-12-18"; // Friday
  const expectedDay = parseIsoDateToDayOfWeek(effectiveDate);

  it("routes circadian schedule and time-phase badges to bedtime controls with auto-scroll and focusTs", () => {
    for (const badgeId of [
      "ai-circadian-schedule-badge",
      "phase_morning",
      "phase_evening",
      "phase_night",
    ]) {
      const adv = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier: "advanced",
        focusNonce: "n-adv",
      });
      expect(adv.pathname).toBe("/(auth)/(tabs)/(profile)/nutritionSystem");
      expect(adv.params.focusTab).toBe("schedule");
      expect(adv.params.focusSection).toBe("schedule-bedtime");
      expect(adv.params.focusDay).toBe(expectedDay);
      expect(adv.params.focusExpand).toBe("sleep_bedtime");
      expect(adv.params.focusTs).toBe("n-adv");
      expect(adv.params.returnTo).toContain("aiRecommendation");

      const resolved = resolveNutritionFocusDestination(adv.params, "advanced");
      expect(resolved).toEqual({
        tab: "schedule",
        section: "schedule-bedtime",
        day: expectedDay,
        expand: "sleep_bedtime",
        nonce: "n-adv",
      });

      const rec = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier: "recommended",
        focusNonce: "n-rec",
      });
      expect(rec.pathname).toBe("/(auth)/(tabs)/(profile)/nutritionSystem");
      expect(resolveNutritionFocusDestination(rec.params, "recommended")).toEqual({
        tab: undefined,
        section: "recommended-bedtime",
        day: undefined,
        expand: "sleep_bedtime",
        nonce: "n-rec",
      });
      expect(resolveMicronutrientsFocusSection("bedtime")).toBeUndefined();
    }
  });

  it("routes poor_sleep to daily schedule state tags in advanced tier and nutritionSystem bedtime in standard/recommended", () => {
    const adv = resolveAdvisorContextNavigationTarget({
      badgeId: "poor_sleep",
      effectiveDate,
      systemTier: "advanced",
      focusNonce: "sleep-1",
    });
    expect(adv.pathname).toBe("/(auth)/(tabs)/(profile)/nutritionSystem");
    expect(resolveNutritionFocusDestination(adv.params, "advanced")).toEqual({
      tab: "schedule",
      section: "schedule-state-tags",
      day: expectedDay,
      expand: "detailed_state",
      nonce: "sleep-1",
    });

    const std = resolveAdvisorContextNavigationTarget({
      badgeId: "poor_sleep",
      effectiveDate,
      systemTier: "standard",
      focusNonce: "sleep-2",
    });
    expect(std.pathname).toBe("/(auth)/(tabs)/(profile)/nutritionSystem");
    expect(resolveNutritionFocusDestination(std.params, "standard")).toEqual({
      tab: undefined,
      section: "standard-bedtime",
      day: undefined,
      expand: "sleep_bedtime",
      nonce: "sleep-2",
    });
  });

  it("routes water and hydration pills to addWater with water_intake focus highlight", () => {
    for (const badgeId of [
      "water_only_day",
      "hydration_behind",
      "overhydration_alert",
    ]) {
      const target = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier: "recommended",
        focusNonce: "w-1",
      });
      expect(target.pathname).toBe("/(auth)/(tabs)/(home)/addWater");
      expect(target.params.date).toBe(effectiveDate);
      expect(resolveAddWaterFocusSection(target.params.focusSection)).toBe(
        "water_intake",
      );
    }
  });

  it("routes meal/food pills and ai-time-unverified-badge to mealHistory with edit_meals highlight", () => {
    for (const badgeId of [
      "ai-time-unverified-badge",
      "phase_unverified",
      "supplements_only_day",
      "late_heavy_meal",
      "ultra_processed_alert",
      "grapefruit_drug_alert",
      "clinical_celiac_alert",
    ]) {
      const target = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier: "standard",
        focusNonce: "m-1",
      });
      expect(target.pathname).toBe("/(auth)/(tabs)/(home)/mealHistory");
      expect(target.params.date).toBe(effectiveDate);
      expect(resolveMealHistoryFocusSection(target.params.focusSection)).toBe(
        "edit_meals",
      );
    }
  });

  it("routes caffeine_alert to mealHistory when caffeine logs exceed limit, and schedule state tags when logged via schedule", () => {
    const fromDrinkLogs = resolveAdvisorContextNavigationTarget({
      badgeId: "caffeine_alert",
      effectiveDate,
      systemTier: "advanced",
      caffeineMg: 520,
      caffeineLimitMg: 400,
      focusNonce: "caf-1",
    });
    expect(fromDrinkLogs.pathname).toBe("/(auth)/(tabs)/(home)/mealHistory");

    const fromScheduleTag = resolveAdvisorContextNavigationTarget({
      badgeId: "caffeine_alert",
      effectiveDate,
      systemTier: "advanced",
      caffeineMg: 120,
      caffeineLimitMg: 400,
      focusNonce: "caf-2",
    });
    expect(fromScheduleTag.pathname).toBe(
      "/(auth)/(tabs)/(profile)/nutritionSystem",
    );
    expect(fromScheduleTag.params.focusSection).toBe("schedule-state-tags");
    expect(fromScheduleTag.params.focusExpand).toBe("detailed_state");
  });

  it("routes sport, goal, plant-based, physiological/clinical, and diet-break scenarios cleanly across tiers", () => {
    const sportAdv = resolveAdvisorContextNavigationTarget({
      badgeId: "sport_endurance",
      effectiveDate,
      systemTier: "advanced",
      focusNonce: "sp-1",
    });
    expect(
      resolveNutritionFocusDestination(sportAdv.params, "advanced"),
    ).toEqual({
      tab: "schedule",
      section: "schedule-workout-details",
      day: expectedDay,
      expand: "workout_details",
      nonce: "sp-1",
    });

    const goalRec = resolveAdvisorContextNavigationTarget({
      badgeId: "goal_fat_loss",
      effectiveDate,
      systemTier: "recommended",
      focusNonce: "g-1",
    });
    expect(
      resolveNutritionFocusDestination(goalRec.params, "recommended").section,
    ).toBe("recommended-core");

    const plantAdv = resolveAdvisorContextNavigationTarget({
      badgeId: "plant_based_diet",
      effectiveDate,
      systemTier: "advanced",
      focusNonce: "pl-1",
    });
    expect(
      resolveNutritionFocusDestination(plantAdv.params, "advanced"),
    ).toEqual({
      tab: "physiology",
      section: "physiology-food-sources",
      day: undefined,
      expand: "food_sources",
      nonce: "pl-1",
    });

    const clinAdv = resolveAdvisorContextNavigationTarget({
      badgeId: "clinical_hypertension",
      effectiveDate,
      systemTier: "advanced",
      focusNonce: "cl-1",
    });
    expect(
      resolveNutritionFocusDestination(clinAdv.params, "advanced"),
    ).toEqual({
      tab: "physiology",
      section: "physiology-status",
      day: undefined,
      expand: "physiology_status",
      nonce: "cl-1",
    });

    const dbAdv = resolveAdvisorContextNavigationTarget({
      badgeId: "diet_break_recommended",
      effectiveDate,
      systemTier: "advanced",
      focusNonce: "db-1",
    });
    expect(
      resolveNutritionFocusDestination(dbAdv.params, "advanced").section,
    ).toBe("calibration-adjustment");
  });
});
