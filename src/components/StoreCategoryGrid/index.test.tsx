import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import StoreCategoryGrid from "./index";

let mockDir: "rtl" | "ltr" = "rtl";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "title" in params
        ? `${String(params.title)}:${String(params.count)}`
        : key,
    i18n: {
      dir: () => mockDir,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      mockReact.createElement("Ionicons", props),
  };
});

const renderGrid = (element: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
};

describe("StoreCategoryGrid", () => {
  it("renders all four category tiles and supports toggle & reset", () => {
    mockDir = "rtl";
    const onSelectCategory = jest.fn();
    const tree = renderGrid(
      <StoreCategoryGrid
        selectedCategory="widgets"
        counts={{ widgets: 2, data_packs: 1, modes: 0, themes: 0 }}
        onSelectCategory={onSelectCategory}
      />,
    );

    expect(
      tree.root.findByProps({ testID: "store-category-tile-widgets" }).props
        .accessibilityState,
    ).toEqual({ selected: true, expanded: true });
    expect(
      tree.root.findByProps({ testID: "store-category-tile-data_packs" }).props
        .accessibilityState,
    ).toEqual({ selected: false, expanded: false });
    expect(
      tree.root.findByProps({ testID: "store-category-tile-modes" }),
    ).toBeDefined();
    expect(
      tree.root.findByProps({ testID: "store-category-tile-themes" }),
    ).toBeDefined();

    act(() => {
      tree.root
        .findByProps({ testID: "store-category-tile-widgets" })
        .props.onPress();
    });
    expect(onSelectCategory).toHaveBeenCalledWith(null);

    act(() => {
      tree.root
        .findByProps({ testID: "store-category-tile-themes" })
        .props.onPress();
    });
    expect(onSelectCategory).toHaveBeenCalledWith("themes");

    act(() => {
      tree.root.findByProps({ testID: "store-category-reset" }).props.onPress();
    });
    expect(onSelectCategory).toHaveBeenCalledWith(null);
  });

  it("supports LTR layout cleanly", () => {
    mockDir = "ltr";
    const tree = renderGrid(
      <StoreCategoryGrid
        selectedCategory={null}
        counts={{ widgets: 2, data_packs: 1, modes: 0, themes: 0 }}
        onSelectCategory={jest.fn()}
      />,
    );

    const grid = tree.root.findByProps({ testID: "store-category-grid" });
    expect(grid.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: "ltr" })]),
    );
  });
});
