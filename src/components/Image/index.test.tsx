import React from "react";
import { ActivityIndicator, View } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import Image from "./index";

let mockColorScheme: "light" | "dark" = "light";

jest.mock("expo-image", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  return {
    Image: (props: Record<string, unknown>) =>
      ReactActual.createElement("ExpoImageMock", props),
  };
});

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: mockColorScheme }),
}));

const findIndicator = (root: TestRenderer.ReactTestInstance) =>
  root.findAll(
    (node) => node.type === ActivityIndicator && node.props?.size === "small",
  );
const findExpoImage = (root: TestRenderer.ReactTestInstance) =>
  root.findAll((node) => String(node.type) === "ExpoImageMock");

const renderImage = (source: unknown, style?: Record<string, unknown>) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <Image
        source={source as never}
        style={style as never}
        contentFit="fill"
      />,
    );
  });
  return renderer;
};

const updateImage = (
  renderer: TestRenderer.ReactTestRenderer,
  source: unknown,
  style?: Record<string, unknown>,
) => {
  act(() => {
    renderer.update(
      <Image
        source={source as never}
        style={style as never}
        contentFit="fill"
      />,
    );
  });
};

describe("Image component", () => {
  beforeEach(() => {
    mockColorScheme = "light";
  });

  it("renders an empty view for missing or empty sources", () => {
    for (const source of [undefined, null, "", [], [""], { uri: "" }, { uri: 7 }]) {
      const renderer = renderImage(source, { width: 10 });
      const root = renderer.root;
      expect(findIndicator(root)).toHaveLength(0);
      expect(findExpoImage(root)).toHaveLength(0);
      expect(root.findAllByType(View)[0]!.props.style).toEqual({ width: 10 });
      act(() => renderer.unmount());
    }
  });

  it("derives a source key for string, number, array, and object sources", () => {
    const stringRenderer = renderImage("https://cdn.example/a.png");
    expect(findExpoImage(stringRenderer.root)).toHaveLength(1);
    expect(findIndicator(stringRenderer.root).length).toBeGreaterThan(0);
    act(() => stringRenderer.unmount());

    const numberRenderer = renderImage(42);
    expect(findExpoImage(numberRenderer.root)).toHaveLength(1);
    act(() => numberRenderer.unmount());

    for (const source of [
      [{ uri: "https://cdn.example/b.png" }],
      {},
      [null],
      [42],
      [{ uri: "" }],
    ]) {
      const renderer = renderImage(source);
      expect(findExpoImage(renderer.root)).toHaveLength(1);
      act(() => renderer.unmount());
    }
  });

  it("fades in after load, resets when the source changes, and follows dark mode", () => {
    mockColorScheme = "dark";
    const renderer = renderImage("one");
    try {
      const getImage = () => findExpoImage(renderer.root)[0]!;
      const getOpacity = () =>
        (getImage().props.style as Record<string, unknown>[]).at(-1)
          ?.opacity;
      expect(getOpacity()).toBe(0);
      expect(findIndicator(renderer.root)[0]!.props.color).toBe("white");

      act(() => {
        getImage().props.onLoad();
      });
      expect(getOpacity()).toBe(1);
      expect(findIndicator(renderer.root)).toHaveLength(0);

      act(() => {
        getImage().props.onLoadEnd();
      });
      expect(getOpacity()).toBe(1);

      updateImage(renderer, "two");
      expect(getOpacity()).toBe(0);
      expect(findIndicator(renderer.root).length).toBeGreaterThan(0);
      act(() => {
        getImage().props.onLoadEnd();
      });
      expect(getOpacity()).toBe(1);

      mockColorScheme = "light";
      updateImage(renderer, "three");
      expect(findIndicator(renderer.root)[0]!.props.color).toBe("black");
    } finally {
      act(() => renderer.unmount());
    }
  });
});
