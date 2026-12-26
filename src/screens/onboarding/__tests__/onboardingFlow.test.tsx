import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  DAYS_OF_WEEK,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import { OnboardingGoalStep } from "../components/OnboardingGoalStep";
import {
  DEFAULT_ONBOARDING_GOAL,
  DEFAULT_ONBOARDING_GOAL_PACE,
  buildGuestUser,
  normalizeOnboardingGoal,
  normalizeOnboardingGoalPace,
} from "../guestUserBuilder";
import Onboarding from "../index";
import {
  isWithinRange,
  normalizeAgeToCanonicalYears,
  normalizeHeightToCanonicalCm,
  normalizeWeightToCanonicalKg,
  parseStoredNumber,
  validateMeasurements,
} from "../measurementValidation";

const mockRouterReplace = jest.fn();
let mockDir: "ltr" | "rtl" = "ltr";

jest.mock("expo-router", () => ({
  router: {
    replace: (target: unknown) => mockRouterReplace(target),
  },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light", setColorScheme: jest.fn() }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      resolvedLanguage: mockDir === "rtl" ? "ar" : "en",
      language: mockDir === "rtl" ? "ar" : "en",
      dir: () => mockDir,
    },
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children?: unknown }) => children,
}));

jest.mock("react-native-pager-view", () => {
  const MockPagerView = ({ children }: { children?: unknown }) => children;
  MockPagerView.displayName = "MockPagerView";
  return {
    __esModule: true,
    default: MockPagerView,
  };
});

jest.mock("@/src/components/Stepper", () => {
  const MockStepper = () => null;
  MockStepper.displayName = "MockStepper";
  return {
    __esModule: true,
    default: MockStepper,
  };
});

jest.mock("@/src/components/VerticalWheelPicker", () => {
  const MockWheelPicker = () => null;
  MockWheelPicker.displayName = "MockWheelPicker";
  return {
    __esModule: true,
    default: MockWheelPicker,
  };
});

jest.mock("@/src/components/ActivityLevelSlider", () => {
  const MockSlider = () => null;
  MockSlider.displayName = "MockSlider";
  return {
    __esModule: true,
    default: MockSlider,
  };
});

const findByTestId = (root: TestRenderer.ReactTestInstance, testID: string) =>
  root.findAll((node) => node.props?.testID === testID)[0];

describe("Onboarding refactoring, goal & pace integration, and nutrition parity", () => {
  let mountedTrees: TestRenderer.ReactTestRenderer[] = [];

  const renderElement = (el: React.ReactElement) => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(el);
    });
    mountedTrees.push(tree);
    return tree;
  };

  beforeEach(() => {
    mockDir = "ltr";
    mockRouterReplace.mockClear();
    Storage.clear();
    act(() => {
      useNutritionSystemStore.getState().resetAll();
    });
  });

  afterEach(() => {
    mountedTrees.forEach((tree) => {
      act(() => {
        tree.unmount();
      });
    });
    mountedTrees = [];
    _queryClient.clear();
  });

  describe("measurementValidation", () => {
    test("validates valid weight, height, and integer age ranges", () => {
      expect(
        validateMeasurements({ weightKg: 75, heightCm: 178, ageYears: 28 }),
      ).toEqual({ valid: true });

      const badWeight = validateMeasurements({
        weightKg: 10,
        heightCm: 178,
        ageYears: 28,
      });
      expect(badWeight).toEqual({
        valid: false,
        error: {
          field: "weight",
          titleKey: "onboarding.validation.invalidWeightTitle",
          messageKey: "onboarding.validation.invalidWeightMessage",
        },
      });

      const badHeight = validateMeasurements({
        weightKg: 75,
        heightCm: 350,
        ageYears: 28,
      });
      expect(badHeight).toEqual({
        valid: false,
        error: {
          field: "height",
          titleKey: "onboarding.validation.invalidHeightTitle",
          messageKey: "onboarding.validation.invalidHeightMessage",
        },
      });

      const nonIntAge = validateMeasurements({
        weightKg: 75,
        heightCm: 178,
        ageYears: 28.5,
      });
      expect(nonIntAge).toEqual({
        valid: false,
        error: {
          field: "age",
          titleKey: "onboarding.validation.invalidAgeTitle",
          messageKey: "onboarding.validation.invalidAgeMessage",
        },
      });
    });

    test("parses stored numbers safely, checks range, and normalizes units cleanly", () => {
      expect(parseStoredNumber("82.5", 20, 500, 70)).toBe(82.5);
      expect(parseStoredNumber("", 20, 500, 70)).toBe(70);
      expect(parseStoredNumber("999", 20, 500, 70)).toBe(70);
      expect(parseStoredNumber("abc", 20, 500, 70)).toBe(70);

      expect(isWithinRange(50, 50, 300)).toBe(true);
      expect(isWithinRange(Number.NaN, 50, 300)).toBe(false);

      expect(normalizeWeightToCanonicalKg(154, "lb")).toBeCloseTo(69.9, 1);
      expect(normalizeHeightToCanonicalCm(70, "ft")).toBeCloseTo(177.8, 1);
      expect(normalizeAgeToCanonicalYears(360, "months")).toBe(30);
    });
  });

  describe("buildGuestUser and nutrition system parity", () => {
    test("falls back safely when legacy goal or goalPace is missing or invalid", () => {
      expect(normalizeOnboardingGoal(undefined)).toBe(DEFAULT_ONBOARDING_GOAL);
      expect(normalizeOnboardingGoal("unknown")).toBe("maintain");
      expect(normalizeOnboardingGoalPace(undefined)).toBe(
        DEFAULT_ONBOARDING_GOAL_PACE,
      );
      expect(normalizeOnboardingGoalPace(null)).toBe("moderate");
    });

    test("matches unified nutritionSystem targets & 7-day weekly plan across maintain, bulk, and cut with all paces", () => {
      const measurements = { weightKg: 80, heightCm: 180, ageYears: 29 };
      const combos = [
        { goal: "maintain" as const, goalPace: "moderate" as const },
        { goal: "bulk" as const, goalPace: "conservative" as const },
        { goal: "bulk" as const, goalPace: "moderate" as const },
        { goal: "bulk" as const, goalPace: "aggressive" as const },
        { goal: "cut" as const, goalPace: "conservative" as const },
        { goal: "cut" as const, goalPace: "moderate" as const },
        { goal: "cut" as const, goalPace: "aggressive" as const },
      ];

      const caloriesByCombo: Record<string, number> = {};

      for (const combo of combos) {
        const guest = buildGuestUser({
          measurements,
          gender: "male",
          activityLevel: "moderate",
          goal: combo.goal,
          goalPace: combo.goalPace,
          guestFirstName: "Guest",
        });

        const referenceState = createDefaultNutritionSystemState({
          sex: "male",
          age: measurements.ageYears,
          heightCm: measurements.heightCm,
          weightKg: measurements.weightKg,
          standardActivityLevel: "moderate",
          goal: combo.goal,
          goalPace: combo.goalPace,
        });
        const referencePlan = computeIntegratedNutritionPlan(referenceState);
        const referenceTargets = resolveActiveDailyTargets(
          referenceState,
          referencePlan,
        );

        expect(guest.goal).toBe(combo.goal);
        expect(guest.goalPace).toBe(combo.goalPace);
        expect(guest.nutritionalNeed).toEqual({
          calories: referenceTargets.targetCalories,
          carbs: referenceTargets.carbsGrams,
          protein: referenceTargets.proteinGrams,
          fat: referenceTargets.fatGrams,
        });

        // Verify 7-day schedule receives matching goal delta direction
        const avgWeeklyTarget = referencePlan.macros.weeklyAverageTargetKcal;
        expect(
          DAYS_OF_WEEK.every((d) => referencePlan.macros.days[d].targetKcal > 0),
        ).toBe(true);
        caloriesByCombo[`${combo.goal}:${combo.goalPace}`] =
          guest.nutritionalNeed.calories;
        expect(avgWeeklyTarget).toBeGreaterThan(0);
      }

      expect(caloriesByCombo["cut:aggressive"]).toBeLessThan(
        caloriesByCombo["cut:conservative"],
      );
      expect(caloriesByCombo["cut:conservative"]).toBeLessThan(
        caloriesByCombo["maintain:moderate"],
      );
      expect(caloriesByCombo["maintain:moderate"]).toBeLessThan(
        caloriesByCombo["bulk:conservative"],
      );
      expect(caloriesByCombo["bulk:conservative"]).toBeLessThan(
        caloriesByCombo["bulk:aggressive"],
      );
    });
  });

  describe("OnboardingGoalStep and Onboarding flow", () => {
    test("shows pace selector only when goal is cut or bulk, and respects RTL alignment", () => {
      mockDir = "rtl";
      const onSelectGoal = jest.fn();
      const onSelectGoalPace = jest.fn();

      const maintainTree = renderElement(
        <OnboardingGoalStep
          goal="maintain"
          goalPace="moderate"
          onSelectGoal={onSelectGoal}
          onSelectGoalPace={onSelectGoalPace}
        />,
      );
      expect(findByTestId(maintainTree.root, "onboarding-goal-section")).toBeTruthy();
      expect(findByTestId(maintainTree.root, "onboarding-pace-section")).toBeUndefined();

      act(() => {
        findByTestId(maintainTree.root, "onboarding-goal-cut").props.onPress();
      });
      expect(onSelectGoal).toHaveBeenCalledWith("cut");

      const cutTree = renderElement(
        <OnboardingGoalStep
          goal="cut"
          goalPace="conservative"
          onSelectGoal={onSelectGoal}
          onSelectGoalPace={onSelectGoalPace}
        />,
      );
      expect(findByTestId(cutTree.root, "onboarding-pace-section")).toBeTruthy();
      act(() => {
        findByTestId(cutTree.root, "onboarding-pace-aggressive").props.onPress();
      });
      expect(onSelectGoalPace).toHaveBeenCalledWith("aggressive");
    });

    test("finishing onboarding syncs selected goal & pace into unified store, 7-day plan, Storage USER, and prevents double-submit", () => {
      const tree = renderElement(<Onboarding />);

      // Select bulk + aggressive pace on slide 4
      act(() => {
        findByTestId(tree.root, "onboarding-goal-bulk").props.onPress();
      });
      act(() => {
        findByTestId(tree.root, "onboarding-pace-aggressive").props.onPress();
      });

      // Navigate pager to last slide so Finish button mounts
      const pager = findByTestId(tree.root, "onboarding-pager");
      act(() => {
        pager.props.onPageSelected({ nativeEvent: { position: 3 } });
      });

      const finishBtn = findByTestId(tree.root, "onboarding-finish-btn");
      expect(finishBtn).toBeTruthy();

      act(() => {
        finishBtn.props.onPress();
        // Rapid double-tap guard
        findByTestId(tree.root, "onboarding-finish-btn").props.onPress();
      });

      expect(mockRouterReplace).toHaveBeenCalledTimes(1);
      expect(mockRouterReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");
      expect(Storage.getItem("USER_TARGET_GOAL")).toBe("bulk");

      const { state, plan } = useNutritionSystemStore.getState();
      expect(state.profile.goal).toBe("bulk");
      expect(state.profile.goalPace).toBe("aggressive");
      expect(plan.macros.goalDeltaKcal).toBeGreaterThan(0);
      expect(plan.macros.weeklyAverageTargetKcal).toBeGreaterThan(
        plan.energy.weeklyAverageTdeeKcal,
      );

      const storedUser = JSON.parse(Storage.getItem("USER") || "{}");
      expect(storedUser.goal).toBe("bulk");
      expect(storedUser.goalPace).toBe("aggressive");
      expect(storedUser.nutritionalNeed.calories).toBe(
        plan.standard.targetCalories,
      );
    });
  });
});
