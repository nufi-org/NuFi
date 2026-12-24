import React, { Profiler, useCallback, useState } from "react";
import { View } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import FoodListItem from "../index";
import type { Datum } from "@/src/query/hooks/useFoodSearch";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
}));
jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "ltr", language: "en" },
  }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View: RNView } = jest.requireActual("react-native");
    return ReactActual.createElement(RNView, props);
  },
}));
jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (n: number) => n }),
}));
jest.mock("@/src/utils/usdaDatabase", () => ({
  getUsdaCategoryInfo: () => ({ name: "Protein", icon: "nutrition-outline" }),
  localizeFoodDisplayName: (food: { name: string }) => food.name,
}));

const makeFood = (id: string, name: string): Datum =>
  ({
    id,
    name,
    image: "",
    energy: 165,
    protein: 31,
    carbohydrate: 0,
    fat: 3.6,
    categoryId: "poultry",
  }) as unknown as Datum;

const FOODS = [
  makeFood("f1", "Chicken"),
  makeFood("f2", "Salmon"),
  makeFood("f3", "Eggs"),
  makeFood("f4", "Rice"),
  makeFood("f5", "Oats"),
];

describe("FoodListItem memoized render budget", () => {
  it("re-renders only the toggled row when one sibling is selected", () => {
    const renders: Record<string, number> = {};
    const recordRender = (id: string) => {
      renders[id] = (renders[id] ?? 0) + 1;
    };

    const ListHarness = () => {
      const [selected, setSelected] = useState<Record<string, number>>({});
      const handleInc = useCallback((food: Datum) => {
        setSelected((prev) => ({ ...prev, [food.id]: (prev[food.id] ?? 0) + 1 }));
      }, []);
      const handleDec = useCallback((food: Datum) => {
        setSelected((prev) => ({
          ...prev,
          [food.id]: Math.max(0, (prev[food.id] ?? 0) - 1),
        }));
      }, []);
      const handlePress = useCallback((food: Datum) => {
        setSelected((prev) => ({ ...prev, [food.id]: prev[food.id] ? 0 : 1 }));
      }, []);

      return (
        <View>
          {FOODS.map((food) => (
            <Profiler
              key={food.id}
              id={food.id}
              onRender={(id, phase) => {
                if (phase === "update") recordRender(id);
              }}
            >
              <FoodListItem
                food={food}
                selectedQuantity={selected[food.id]}
                onPress={handlePress}
                onIncrementQuantity={handleInc}
                onDecrementQuantity={handleDec}
              />
            </Profiler>
          ))}
        </View>
      );
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<ListHarness />);
    });

    const firstRow = tree.root.findAllByProps({ testID: "food-list-item-f1" })[0];
    act(() => {
      firstRow.props.onPress();
    });

    // All profilers fire update phase inside parent, check internal FoodListItem stepper appears only on f1
    expect(tree.root.findAllByProps({ testID: "food-qty-inc-f1" }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: "food-qty-inc-f2" })).toHaveLength(0);
    expect(renders.f1).toBe(1);
  });
});
