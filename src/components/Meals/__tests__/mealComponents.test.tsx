import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { MealTime, type Food } from "@/src/screens/home/types";
import { MealItem } from "../MealItem";
import { MoreRecords, NoRecords } from "../MealStates";
import {
  buildDaySummaryHref,
  computeSlotLoggedCalories,
  resolveDisplaySlotTitle,
  resolveEffectiveDateKey,
  sortMealItemsForSection,
} from "../mealSlotUtils";

let mockDir: "ltr" | "rtl" = "ltr";
let mockColorScheme: "light" | "dark" = "light";

const mockIonicons = jest.fn((_props: { name: string }) => null);
const mockImage = jest.fn((_props: { source: { uri: string } }) => null);
const mockAnimatedView = jest.fn(
  ({ children }: { children?: unknown; entering?: unknown }) => children,
);

jest.mock("nativewind", () => ({
  useColorScheme: () => ({
    colorScheme: mockColorScheme,
    setColorScheme: jest.fn(),
  }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      dir: () => mockDir,
      language: mockDir === "rtl" ? "ar" : "en",
    },
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: { name: string }) => mockIonicons(props),
}));

jest.mock("expo-image", () => ({
  Image: (props: { source: { uri: string } }) => mockImage(props),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (base: number) => base,
  }),
}));

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {
    View: (props: { children?: unknown; entering?: unknown }) =>
      mockAnimatedView(props),
  },
  LightSpeedInLeft: { direction: "left" },
  LightSpeedInRight: { direction: "right" },
}));

const makeFoodItem = (overrides: Partial<Food>): Food => ({
  id: "food-1",
  foodName: "Food",
  energy: 100,
  multiplier: 1,
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate: 10,
  category_id: 1,
  category_description: "",
  cholesterol: 0,
  fatty_acids: 0,
  fiber_total: 0,
  food_code: 1,
  highResImage: "",
  imageName: "",
  iron: 0,
  lowResImage: "",
  magnesium: 0,
  main_food_description: "",
  phosphorus: 0,
  potassium: 0,
  protein: 5,
  selenium: 0,
  sodium: 0,
  sugars_total: 0,
  total_fat: 2,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  wweia_category_number: 1,
  zinc: 0,
  ...overrides,
});

const collectText = (node: TestRenderer.ReactTestInstance | undefined): string => {
  if (!node) return "";
  return node.children
    .map((child) => (typeof child === "string" ? child : collectText(child)))
    .join(" ");
};

describe("Meals extracted utilities and components", () => {
  let mountedTrees: TestRenderer.ReactTestRenderer[] = [];

  const renderElement = (element: React.ReactElement) => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(element);
    });
    mountedTrees.push(tree);
    return tree;
  };

  beforeEach(() => {
    mockDir = "ltr";
    mockColorScheme = "light";
    mockIonicons.mockClear();
    mockImage.mockClear();
    mockAnimatedView.mockClear();
  });

  afterEach(() => {
    mountedTrees.forEach((tree) => {
      act(() => {
        tree.unmount();
      });
    });
    mountedTrees = [];
  });

  describe("resolveDisplaySlotTitle and mealSlotUtils", () => {
    const tMock = (key: string) => key;

    test("returns trimmed override when provided and resolves fallback slot title otherwise", () => {
      expect(
        resolveDisplaySlotTitle(
          MealTime.Breakfast,
          "  Early Fuel  ",
          [MealTime.Breakfast, MealTime.Lunch],
          tMock,
        ),
      ).toBe("Early Fuel");

      const withoutOverride = resolveDisplaySlotTitle(
        MealTime.Breakfast,
        "   ",
        [MealTime.Breakfast, MealTime.Lunch],
        tMock,
      );
      expect(withoutOverride).toBeTruthy();
      expect(withoutOverride).not.toBe("   ");
    });

    test("falls back to raw mealType when resolveMealSlotLabel returns empty string", () => {
      const emptyT = () => "";
      expect(
        resolveDisplaySlotTitle(
          "custom_evening" as MealTime,
          undefined,
          [MealTime.Breakfast],
          emptyT,
        ),
      ).toBe("custom_evening");
    });

    test("computes slot calories safely and sorts non-supplement items by energy desc", () => {
      const items = [
        makeFoodItem({ id: "low", energy: 120, multiplier: 1 }),
        makeFoodItem({ id: "high", energy: 450, multiplier: 2 }),
        makeFoodItem({ id: "invalid", energy: Number.NaN, multiplier: 3 }),
      ];
      expect(computeSlotLoggedCalories(items, undefined, false)).toBe(1020);
      expect(computeSlotLoggedCalories(items, 777, false)).toBe(777);
      expect(computeSlotLoggedCalories(items, 777, true)).toBe(1020);

      expect(
        sortMealItemsForSection(items, false).map((i) => i.id),
      ).toEqual(["high", "low", "invalid"]);
      expect(
        sortMealItemsForSection(items, true).map((i) => i.id),
      ).toEqual(["low", "high", "invalid"]);
    });

    test("builds safe daySummary links and effective date keys", () => {
      expect(buildDaySummaryHref("2026-12-20", "2026-12-20")).toBe(
        "/daySummary?startDate=2026-12-20&endDate=2026-12-20",
      );
      expect(buildDaySummaryHref(undefined, undefined)).toBe("/daySummary");
      expect(
        resolveEffectiveDateKey("2026-12-20T10:00:00.000Z"),
      ).toBe("2026-12-20");
      expect(
        resolveEffectiveDateKey("", new Date("2026-12-21T08:00:00.000Z")),
      ).toBe("2026-12-21");
    });
  });

  describe("NoRecords and MoreRecords", () => {
    test("NoRecords renders translated empty state and aligns RTL/LTR", () => {
      mockDir = "ltr";
      const ltrTree = renderElement(<NoRecords />);
      expect(collectText(ltrTree.root)).toContain("Meals.NO_RECORDS");
      expect(ltrTree.root.findByType("Text" as never).props.style.textAlign).toBe(
        "left",
      );

      mockDir = "rtl";
      const rtlTree = renderElement(<NoRecords />);
      expect(rtlTree.root.findByType("Text" as never).props.style.textAlign).toBe(
        "right",
      );
    });

    test("MoreRecords renders count, triggers onPress, and hides non-positive counts", () => {
      const onPress = jest.fn();
      const tree = renderElement(<MoreRecords count={4} onPress={onPress} />);
      expect(collectText(tree.root)).toContain('Meals.MORE_RECORDS:{"count":4}');

      act(() => {
        tree.root.findByProps({ accessibilityRole: "button" }).props.onPress();
      });
      expect(onPress).toHaveBeenCalledTimes(1);

      const zeroTree = renderElement(<MoreRecords count={0} onPress={onPress} />);
      expect(zeroTree.toJSON()).toBeNull();
    });
  });

  describe("MealItem", () => {
    test("renders food item with image, calories, description, testID, and invokes onPress", () => {
      const onPress = jest.fn();
      const tree = renderElement(
        <MealItem
          itemId="oats-1"
          title="Oatmeal"
          calories={320}
          image="https://example.com/oats.jpg"
          description="1 bowl"
          onPress={onPress}
        />,
      );

      const button = tree.root.findByProps({ testID: "meal-item-oats-1" });
      expect(collectText(tree.root)).toContain("Oatmeal");
      expect(collectText(tree.root)).toContain("1 bowl");
      expect(collectText(tree.root)).toContain("320 General.CAL");
      expect(mockImage).toHaveBeenCalledWith(
        expect.objectContaining({
          source: { uri: "https://example.com/oats.jpg" },
        }),
      );
      expect(mockIonicons).not.toHaveBeenCalled();

      act(() => {
        button.props.onPress();
      });
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    test("renders supplement icon, custom rightBadgeText, and RTL layout/entering", () => {
      mockDir = "rtl";
      const onPress = jest.fn();
      const tree = renderElement(
        <MealItem
          itemId="vit-d"
          title="فيتامين د"
          calories={0}
          image="https://example.com/ignored.jpg"
          description="1000 IU"
          rightBadgeText="1 capsule"
          isSupplementItem
          onPress={onPress}
        />,
      );

      expect(mockImage).not.toHaveBeenCalled();
      expect(mockIonicons).toHaveBeenCalledWith(
        expect.objectContaining({ name: "medkit-outline" }),
      );
      expect(collectText(tree.root)).toContain("1 capsule");
      expect(mockAnimatedView).toHaveBeenCalledWith(
        expect.objectContaining({
          entering: { direction: "right" },
        }),
      );

      const titleNode = tree.root.findByProps({ children: "فيتامين د" });
      expect(titleNode.props.style.textAlign).toBe("right");
    });
  });
});
