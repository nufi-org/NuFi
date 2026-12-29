import { computeMicronutrientsForLoad } from "../micronutrientsModel/loadScaling";
import { resolveLoadContext } from "../micronutrientsModel/loadScaling/context/resolveLoadContext";
import {
  validateAgeBandBoundaries,
  validateAgeBandTuple,
  validateDemographicValues,
  validateSpecRegistry,
  validateSportTable,
} from "../micronutrientsModel/loadScaling/guards/validateTables";
import { createDefaultNutritionSystemState } from "../index";
import type {
  CorePhysiologyProfile,
  MicronutrientTarget,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";

const makeProfile = (
  patch: Partial<CorePhysiologyProfile> = {},
): CorePhysiologyProfile => ({
  ...createDefaultNutritionSystemState().profile,
  ...patch,
});

const getTarget = (
  targets: readonly MicronutrientTarget[],
  id: string,
): MicronutrientTarget => {
  const found = targets.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Missing target ${id}`);
  }
  return found;
};

const ACTIVE_UL_SCOPES = new Set(["total", "cdrr"]);

const hasActiveUl = (target: MicronutrientTarget): boolean => {
  if (target.ul === null) return false;
  return ACTIVE_UL_SCOPES.has(target.ulScope ?? "");
};

const expectWithinActiveUl = (target: MicronutrientTarget) => {
  if (hasActiveUl(target)) {
    expect(target.adjustedTarget).toBeLessThanOrEqual(target.ul!);
  }
};

const expectTargetsValid = (targets: readonly MicronutrientTarget[]) => {
  for (const target of targets) {
    expect(Number.isFinite(target.baseDri)).toBe(true);
    expect(Number.isFinite(target.adjustedTarget)).toBe(true);
    expect(target.baseDri).toBeGreaterThan(0);
    expect(target.adjustedTarget).toBeGreaterThanOrEqual(target.baseDri);
    expectWithinActiveUl(target);
  }
};

describe("loadScaling invariants, monotonicity, and table guards", () => {
  it("enforces monotonic or non-decreasing targets across rising workout intensities and exertion minutes", () => {
    const profile = makeProfile({ sex: "male", age: 27, weightKg: 75 });
    const intensities: readonly Tier2ExerciseIntensity[] = [
      "light",
      "moderate",
      "heavy",
      "very_heavy",
    ];
    const exertionLadder = [0, 30, 50, 80] as const;

    const results = intensities.map((workoutIntensity, idx) =>
      computeMicronutrientsForLoad(profile, exertionLadder[idx], {
        sportProfile: "endurance",
        workoutIntensity,
        hasTrainingDay: true,
        dailySweatMinutes: exertionLadder[idx],
      }),
    );

    const trackedPrimaryIds = [
      "sodium",
      "potassium",
      "magnesium",
      "iron",
      "vitamin_b1",
      "vitamin_b2",
      "vitamin_b3",
      "vitamin_b6",
    ] as const;

    for (let i = 1; i < results.length; i++) {
      expect(results[i].recommendedHydrationMl).toBeGreaterThanOrEqual(
        results[i - 1].recommendedHydrationMl,
      );
      for (const id of trackedPrimaryIds) {
        const curr = getTarget(results[i].primaryExertion, id);
        const prev = getTarget(results[i - 1].primaryExertion, id);
        expect(curr.adjustedTarget).toBeGreaterThanOrEqual(prev.adjustedTarget);
        expectWithinActiveUl(curr);
      }
    }
  });

  it("maintains finite bounds, non-negative targets, and age-band invariants from teen (14) to older adult (85)", () => {
    const ages = [14, 18, 19, 30, 31, 50, 51, 70, 71, 85];

    for (const age of ages) {
      for (const sex of ["male", "female"] as const) {
        const res = computeMicronutrientsForLoad(
          makeProfile({ sex, age, weightKg: 66 }),
          40,
          {
            sportProfile: "mixed",
            workoutIntensity: "moderate",
            hasTrainingDay: true,
          },
        );
        expect(Number.isFinite(res.recommendedHydrationMl)).toBe(true);
        expect(res.recommendedHydrationMl).toBeGreaterThan(0);

        expectTargetsValid([...res.primaryExertion, ...res.secondaryReference]);
      }
    }

    const female50 = computeMicronutrientsForLoad(
      makeProfile({ sex: "female", age: 50 }),
      0,
      false,
    );
    const female51 = computeMicronutrientsForLoad(
      makeProfile({ sex: "female", age: 51 }),
      0,
      false,
    );
    expect(getTarget(female50.primaryExertion, "iron").baseDri).toBe(18);
    expect(getTarget(female51.primaryExertion, "iron").baseDri).toBe(8);
  });

  it("tracks internal load provenance cleanly and rejects malformed static tables", () => {
    const ctx = resolveLoadContext(
      makeProfile({ sex: "female", age: 26, physiologicalStatus: "pregnant" }),
      55,
      {
        sportProfile: "endurance",
        workoutIntensity: "heavy",
        hasTrainingDay: true,
        veganOverride: true,
      },
    );
    expect(ctx.provenance.map((p) => p.rule)).toEqual([
      "age_band",
      "life_stage",
      "bioavailability",
      "sport_load",
    ]);

    expect(() =>
      validateSportTable("bad_sodium", {
        endurance: { light: -5, moderate: 100, heavy: 200, very_heavy: 300 },
      }),
    ).toThrow();

    expect(() =>
      validateSportTable(
        "bad_multiplier",
        {
          endurance: { light: 0.9, moderate: 1.0, heavy: 1.1, very_heavy: 1.2 },
        },
        1,
      ),
    ).toThrow();

    expect(() =>
      validateAgeBandBoundaries([
        { id: "teen", minAge: 14, maxAge: 20 },
        { id: "young_adult", minAge: 19, maxAge: 30 },
      ]),
    ).toThrow();

    expect(() =>
      validateSpecRegistry({
        sodium: {
          id: "wrong_id",
          ulScope: "cdrr",
          cadence: "daily",
          foodSourcesKey: "k",
        },
      }),
    ).toThrow();

    expect(() =>
      validateDemographicValues("bad_demo", {
        pregTeen: Number.NaN,
        pregAdult: 1,
        lactTeen: 1,
        lactAdult: 1,
        femaleTeen: 1,
        femaleAdult: 1,
        maleTeen: 1,
        maleAdult: 1,
      }),
    ).toThrow();

    expect(() =>
      validateAgeBandTuple("bad_tuple", {
        preg: [1, -2, 3],
        lact: [1, 2, 3],
        female: [1, 2, 3],
        male: [1, 2, 3],
      }),
    ).toThrow();
  });
});
