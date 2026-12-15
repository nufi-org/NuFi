import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import StoreItemDetailsModal from "./index";

let mockDir: "rtl" | "ltr" = "rtl";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "size" in params
        ? `${key}:${String(params.size)}`
        : key,
    i18n: {
      dir: () => mockDir,
    },
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  const MockIonicons = (props: Record<string, unknown>) =>
    mockReact.createElement("Ionicons", props);
  MockIonicons.glyphMap = {
    "restaurant-outline": 1,
    "cube-outline": 1,
    close: 1,
  };
  return {
    Ionicons: MockIonicons,
  };
});

const renderModal = (element: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
};

describe("StoreItemDetailsModal", () => {
  it("renders full addon details in RTL and triggers onClose", () => {
    mockDir = "rtl";
    const onClose = jest.fn();
    const tree = renderModal(
      <StoreItemDetailsModal
        visible
        onClose={onClose}
        name="حزمة وجبات الكيتو"
        description="وصف الحزمة"
        imageUrl="https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/keto.png"
        fallbackIconName="restaurant-outline"
        accentColor="#34D399"
        categoryLabel="النصوص والبيانات"
        itemTypeLabel="نصوص وبيانات"
        sizeBytes={7018}
        requiresNetwork={false}
        networkAvailable
        version="1.0.0"
        installed={false}
      />,
    );

    const dialog = tree.root.findByProps({ testID: "store-details-modal" });
    expect(dialog.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: "rtl" })]),
    );
    expect(
      tree.root.findByProps({ testID: "store-details-modal-name" }).props
        .children,
    ).toBe("حزمة وجبات الكيتو");
    expect(
      tree.root.findByProps({ testID: "store-details-modal-description" }).props
        .children,
    ).toBe("وصف الحزمة");
    expect(
      tree.root.findByProps({ testID: "store-details-modal-image" }).props
        .source,
    ).toEqual({
      uri: "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/keto.png",
    });

    const scrollView = tree.root.findByProps({
      testID: "store-details-modal-scroll",
    });
    expect(scrollView.props.showsVerticalScrollIndicator).toBe(true);
    expect(scrollView.props.nestedScrollEnabled).toBe(true);

    act(() => {
      tree.root
        .findByProps({ testID: "store-details-modal-close" })
        .props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => {
      tree.root
        .findByProps({ testID: "store-details-modal-backdrop" })
        .props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
