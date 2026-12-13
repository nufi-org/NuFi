import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import StoreItemInfoBar from "./index";

let mockDir: "rtl" | "ltr" = "rtl";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "size" in params
        ? `${key}:${String(params.size)}`
        : params && "name" in params
          ? `${key}:${String(params.name)}`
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
  };
  return {
    Ionicons: MockIonicons,
  };
});

const renderBar = (element: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(element);
  });
  return tree;
};

describe("StoreItemInfoBar", () => {
  it("renders live store image, name, type, KB/MB size, and connection requirement in RTL order", () => {
    mockDir = "rtl";
    const tree = renderBar(
      <StoreItemInfoBar
        name="حزمة وجبات الكيتو"
        imageUrl="https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/keto.png"
        fallbackIconName="restaurant-outline"
        accentColor="#34D399"
        itemTypeLabel="نصوص وبيانات"
        sizeBytes={7018}
        requiresNetwork={false}
      />,
    );

    const bar = tree.root.findByProps({ testID: "store-item-info-bar" });
    expect(bar.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ flexDirection: "row", direction: "rtl" }),
      ]),
    );

    const image = tree.root.findByProps({ testID: "store-item-image" });
    expect(image.props.source).toEqual({
      uri: "https://omarpatef2001-pixel.github.io/nufi-addons-store/addons/images/keto.png",
    });

    expect(
      tree.root.findByProps({ testID: "store-item-name" }).props.children,
    ).toBe("حزمة وجبات الكيتو");
    expect(
      tree.root.findByProps({ testID: "store-item-type" }).findByType(
        "Text" as never,
      ).props.children,
    ).toBe("نصوص وبيانات");
    expect(
      tree.root.findByProps({ testID: "store-item-size" }).findByType(
        "Text" as never,
      ).props.children,
    ).toBe("addonsStore.size_kb_value:7");
    expect(
      tree.root.findByProps({ testID: "store-item-connection" }).findByType(
        "Text" as never,
      ).props.children,
    ).toBe("addonsStore.connection_offline_compact");
  });

  it("switches to MB when over 1000 KB and falls back when live image fails", () => {
    mockDir = "ltr";
    const tree = renderBar(
      <StoreItemInfoBar
        name="Weather Widget"
        imageUrl="https://example.com/broken.png"
        fallbackIconName="restaurant-outline"
        accentColor="#38BDF8"
        itemTypeLabel="Widget"
        sizeBytes={1_450_000}
        requiresNetwork
      />,
    );

    const bar = tree.root.findByProps({ testID: "store-item-info-bar" });
    expect(bar.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ direction: "ltr" })]),
    );

    expect(
      tree.root.findByProps({ testID: "store-item-size" }).findByType(
        "Text" as never,
      ).props.children,
    ).toBe("addonsStore.size_mb_value:1.45");
    expect(
      tree.root.findByProps({ testID: "store-item-connection" }).findByType(
        "Text" as never,
      ).props.children,
    ).toBe("addonsStore.connection_online_compact");

    const image = tree.root.findByProps({ testID: "store-item-image" });
    act(() => {
      image.props.onError();
    });

    expect(
      tree.root.findByProps({ testID: "store-item-image-fallback" }),
    ).toBeDefined();
  });
});
