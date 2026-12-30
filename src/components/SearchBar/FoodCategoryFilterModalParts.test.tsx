import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import {
  FoodCategoryFilterFooter,
  FoodCategoryFilterHeader,
  FoodCategoryFilterOptionRow,
} from "./FoodCategoryFilterModalParts";

let mockColorScheme: "light" | "dark" = "light";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: mockColorScheme }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@expo/vector-icons/Ionicons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  return (props: Record<string, unknown>) =>
    ReactActual.createElement("IoniconsMock", props);
});

const press = (root: TestRenderer.ReactTestInstance, testID: string) => {
  const node = root.find(
    (candidate) =>
      candidate.props?.testID === testID &&
      typeof candidate.props?.onPress === "function",
  );
  act(() => node.props.onPress());
};

const baseCategory = {
  id: 12,
  en: "Dairy",
  ar: "ألبان",
  icon: "cafe-outline",
  count: 9,
};

describe("FoodCategoryFilterModalParts", () => {
  beforeEach(() => {
    mockColorScheme = "light";
  });

  it("renders the header with selection counts and wires all header actions", () => {
    mockColorScheme = "dark";
    const onClose = jest.fn();
    const onSelectAll = jest.fn();
    const onClearAll = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <FoodCategoryFilterHeader
          selectedCount={3}
          totalCount={8}
          isRTL
          onClose={onClose}
          onSelectAll={onSelectAll}
          onClearAll={onClearAll}
        />,
      );
    });
    const root = renderer.root;
    try {
      const json = root.findAll((node) => typeof node.props?.children === "string")
        .map((node) => node.props.children);
      expect(json).toContain(
        'foods.search.activeCount:{"selected":3,"total":8}',
      );
      const close = root.find(
        (node) =>
          node.props?.testID === "foods-category-filter-close-btn" &&
          typeof node.props?.onPress === "function",
      );
      expect(close.props.accessibilityLabel).toBe("foods.search.done");
      press(root, "foods-category-filter-close-btn");
      press(root, "foods-category-select-all-btn");
      press(root, "foods-category-clear-all-btn");
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSelectAll).toHaveBeenCalledTimes(1);
      expect(onClearAll).toHaveBeenCalledTimes(1);
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders a checked Arabic option row and toggles by id", () => {
    const onToggle = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <FoodCategoryFilterOptionRow
          category={baseCategory}
          isChecked
          isRTL={false}
          isArabic
          isDark={false}
          iconBoxSize={36}
          checkBoxSize={24}
          onToggleCategory={onToggle}
        />,
      );
    });
    const root = renderer.root;
    try {
      const row = root.find(
        (node) =>
          node.props?.testID === "food-category-option-12" &&
          typeof node.props?.onPress === "function",
      );
      expect(row.props.accessibilityState).toEqual({ checked: true });
      expect(row.props.accessibilityLabel).toBe("ألبان");
      const labels = root
        .findAll((node) => typeof node.props?.children === "string")
        .map((node) => node.props.children);
      expect(labels).toContain("ألبان");
      expect(labels).toContain('foods.search.itemsCount:{"count":9}');
      const check = root.find(
        (node) => node.props?.testID === "food-category-check-12",
      );
      const checkIcon = check.find((node) => String(node.type) === "IoniconsMock");
      expect(checkIcon.props.name).toBe("checkmark");
      press(root, "food-category-option-12");
      expect(onToggle).toHaveBeenCalledWith(12);
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders an unchecked RTL option row with fallback icon", () => {
    const onToggle = jest.fn();
    mockColorScheme = "dark";
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <FoodCategoryFilterOptionRow
          category={{ ...baseCategory, id: 4, icon: "", count: 0 }}
          isChecked={false}
          isRTL
          isArabic={false}
          isDark={false}
          iconBoxSize={32}
          checkBoxSize={22}
          onToggleCategory={onToggle}
        />,
      );
    });
    try {
      const secondRoot = renderer.root;
      const row = secondRoot.find(
        (node) =>
          node.props?.testID === "food-category-option-4" &&
          typeof node.props?.onPress === "function",
      );
      expect(row.props.accessibilityState).toEqual({ checked: false });
      expect(row.props.accessibilityLabel).toBe("Dairy");
      const labels = secondRoot
        .findAll((node) => typeof node.props?.children === "string")
        .map((node) => node.props.children);
      expect(labels).not.toContain('foods.search.itemsCount:{"count":0}');
      const icon = secondRoot.find((node) => String(node.type) === "IoniconsMock");
      expect(icon.props.name).toBe("nutrition-outline");
      expect(icon.props.color).toBe("#9CA3AF");
      expect(
        secondRoot
          .find((node) => node.props?.testID === "food-category-check-4")
          .findAll((node) => String(node.type) === "IoniconsMock"),
      ).toHaveLength(0);
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders a provided category icon in dark mode", () => {
    mockColorScheme = "dark";
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <FoodCategoryFilterOptionRow
          category={{ ...baseCategory, id: 5, icon: "fast-food" }}
          isChecked={false}
          isRTL={false}
          isArabic={false}
          isDark
          iconBoxSize={36}
          checkBoxSize={24}
          onToggleCategory={jest.fn()}
        />,
      );
    });
    try {
      const icon = renderer.root.find((node) => String(node.type) === "IoniconsMock");
      expect(icon.props.name).toBe("fast-food");
      expect(icon.props.color).toBe("#6B7280");
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders the footer done action", () => {
    const onClose = jest.fn();
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <FoodCategoryFilterFooter onClose={onClose} />,
      );
    });
    try {
      press(renderer.root, "foods-category-filter-done-btn");
      expect(onClose).toHaveBeenCalledTimes(1);
      const label = renderer.root.find(
        (node) => typeof node.props?.children === "string",
      );
      expect(label.props.children).toBe("foods.search.done");
    } finally {
      act(() => renderer.unmount());
    }
  });
});
