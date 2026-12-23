import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import { router } from "expo-router";
import {
  applyMeasurementAmountChange,
  buildMeasurementList,
  calculateMeasurementTotals,
  getParam,
  resolveCategoryIconName,
} from "./constants";
import {
  buildInsertMealVariables,
  useMeasurementScreen,
} from "./useMeasurementScreen";

const mockInitializeForDay = jest.fn();
const mockResetToNow = jest.fn();
const mockInsertMeal = jest.fn();
const mockGetSubmitPayload = jest.fn();

let mockRouteParams: Record<string, string | string[] | undefined> = {};
let mockInsertMealState = {
  isPending: false,
  isSuccess: false,
  isError: false,
};
let mockFoodDetails: {
  name_en?: string;
  name_ar?: string;
  energy?: number;
  category_id?: number;
  measurements?: {
    id?: string;
    type: string;
    unit: number;
    description: string;
    description_en?: string;
    description_ar?: string;
  }[];
} | undefined;

jest.mock("@/src/assets/icons", () => ({
  BowlIcon: "BowlIcon",
  CupIcon: "CupIcon",
  DozenIcon: "DozenIcon",
  GramIcon: "GramIcon",
  OunceIcon: "OunceIcon",
  PieceIcon: "PieceIcon",
  PlateIcon: "PlateIcon",
  PortionIcon: "PortionIcon",
  ServingIcon: "ServingIcon",
  SliceIcon: "SliceIcon",
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: {
    glyphMap: {
      nutrition: 1,
      restaurant: 2,
    },
  },
}));

jest.mock("expo-router", () => ({
  router: {
    replace: jest.fn(),
  },
  useLocalSearchParams: () => mockRouteParams,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("@/src/query/hooks/useFoodDetails", () => ({
  __esModule: true,
  default: () => ({ foodDetails: mockFoodDetails }),
}));

jest.mock("@/src/query/hooks/useInsertMeal", () => ({
  __esModule: true,
  default: () => ({
    insertMeal: mockInsertMeal,
    ...mockInsertMealState,
  }),
}));

jest.mock("@/src/context/EntryTimestampContext", () => ({
  useEntryTimestamp: () => ({
    initializeForDay: mockInitializeForDay,
    getSubmitPayload: mockGetSubmitPayload,
    resetToNow: mockResetToNow,
  }),
}));

jest.mock("@/src/store/customizationStore", () => ({
  useCustomizationStore: (
    selector: (state: {
      layouts: {
        measurement: {
          widgetId: string;
          visible: boolean;
          size: "compact" | "half" | "full";
        }[];
      };
    }) => unknown,
  ) =>
    selector({
      layouts: {
        measurement: [
          {
            widgetId: "nutrition.hand_portion_widget",
            visible: true,
            size: "full",
          },
        ],
      },
    }),
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  getUsdaCategoryInfo: () => ({
    name: "Proteins",
    icon: "restaurant",
    name_en: "Proteins",
    name_ar: "بروتين",
  }),
}));

type HookResult = ReturnType<typeof useMeasurementScreen>;

const renderHookHarness = () => {
  let latest!: HookResult;
  const Harness = () => {
    latest = useMeasurementScreen();
    return null;
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    rerender: () => {
      act(() => {
        renderer.update(React.createElement(Harness));
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("measurement constants helpers", () => {
  it("extracts scalar route params and resolves category icon safely", () => {
    expect(getParam(["food-1", "food-2"])).toBe("food-1");
    expect(getParam("food-3")).toBe("food-3");
    expect(getParam(undefined)).toBeUndefined();
    expect(resolveCategoryIconName("restaurant")).toBe("restaurant");
    expect(resolveCategoryIconName("nonexistent-icon")).toBe("nutrition");
    expect(resolveCategoryIconName(undefined)).toBe("nutrition");
  });

  it("calculates totalWeight and totalCalories with standard amounts and hand override", () => {
    const measurements = buildMeasurementList(
      [
        { id: "m-cup", type: "cup", unit: 150, description: "1 cup" },
        { id: "m-gram", type: "gram", unit: 1, description: "1 g" },
      ],
      { "m-cup": 1, "m-gram": 25 },
    );

    expect(calculateMeasurementTotals(measurements, null, 200)).toEqual({
      rawWeight: 175,
      totalWeight: 175,
      totalCalories: 350,
      multiplier: 1.75,
    });

    expect(calculateMeasurementTotals(measurements, 80, 200)).toEqual({
      rawWeight: 80,
      totalWeight: 80,
      totalCalories: 160,
      multiplier: 0.8,
    });
  });

  it("isolates amount updates per food key and floors counts at zero", () => {
    const step1 = applyMeasurementAmountChange({}, "food-a", "m-1", 2);
    const step2 = applyMeasurementAmountChange(step1, "food-b", "m-1", 1);
    const step3 = applyMeasurementAmountChange(step2, "food-a", "m-1", -5);

    expect(step3["food-a"]["m-1"]).toBe(0);
    expect(step3["food-b"]["m-1"]).toBe(1);
  });
});

describe("useMeasurementScreen", () => {
  const submitTimestamp = {
    day: "2026-12-23",
    date: new Date("2026-12-23T12:00:00.000Z"),
    consumedAt: "2026-12-23T12:00:00.000Z",
    timezone: "UTC",
    utcOffsetMinutes: 0,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockRouteParams = {
      food: "food-123",
      mealTime: "lunch",
      startDate: "2026-12-23",
    };
    mockInsertMealState = {
      isPending: false,
      isSuccess: false,
      isError: false,
    };
    mockFoodDetails = {
      name_en: "Chicken Breast",
      name_ar: "صدر دجاج",
      energy: 165,
      category_id: 500,
      measurements: [
        {
          id: "serving-1",
          type: "serving",
          unit: 100,
          description: "1 serving",
          description_en: "1 serving",
          description_ar: "حصة واحدة",
        },
      ],
    };
    mockGetSubmitPayload.mockReturnValue(submitTimestamp);
  });

  it("clears hand override when handleAmountChange runs and updates totals", () => {
    const harness = renderHookHarness();

    act(() => {
      harness.current.handleApplyHandEstimate(250);
    });
    expect(harness.current.activeHandOverrideGrams).toBe(250);
    expect(harness.current.totalWeight).toBe(250);
    expect(harness.current.totalCalories).toBe(412.5);

    act(() => {
      harness.current.handleAmountChange("serving-1", 2);
    });
    expect(harness.current.activeHandOverrideGrams).toBeNull();
    expect(harness.current.totalWeight).toBe(200);
    expect(harness.current.totalCalories).toBe(330);

    harness.unmount();
  });

  it("rejects submission with Alert when weight is zero", () => {
    const harness = renderHookHarness();

    let accepted = true;
    act(() => {
      accepted = harness.current.handleSubmitMeal();
    });

    expect(accepted).toBe(false);
    expect(Alert.alert).toHaveBeenCalledWith(
      "home.addMeal.MEASUREMENTS.NO_MEASUREMENT",
    );
    expect(mockInsertMeal).not.toHaveBeenCalled();
    expect(mockResetToNow).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();

    harness.unmount();
  });

  it("submits normalized timestamp payload and only resets/navigates after isSuccess", () => {
    const harness = renderHookHarness();

    act(() => {
      harness.current.handleAmountChange("serving-1", 1);
    });

    let accepted = false;
    act(() => {
      accepted = harness.current.handleSubmitMeal();
    });

    expect(accepted).toBe(true);
    expect(mockInsertMeal).toHaveBeenCalledWith(
      buildInsertMealVariables("food-123", "lunch", 1, submitTimestamp),
    );
    expect(mockResetToNow).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();

    mockInsertMealState = { isPending: false, isSuccess: true, isError: false };
    harness.rerender();

    expect(mockResetToNow).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");

    harness.unmount();
  });

  it("does not reset timestamp or navigate when submission fails and honors preserveTimestamp", () => {
    mockRouteParams = {
      ...mockRouteParams,
      preserveTimestamp: "1",
    };
    const harness = renderHookHarness();

    expect(mockInitializeForDay).not.toHaveBeenCalled();

    act(() => {
      harness.current.handleAmountChange("serving-1", 1);
    });
    act(() => {
      harness.current.handleSubmitMeal();
    });

    mockInsertMealState = { isPending: false, isSuccess: false, isError: true };
    harness.rerender();

    expect(mockResetToNow).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();

    harness.unmount();
  });
});
