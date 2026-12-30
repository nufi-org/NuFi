import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { DualRulersOverlay } from "../DualRulersOverlay";

let mockColorScheme: "light" | "dark" = "light";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: mockColorScheme }),
}));

jest.mock("react-native-svg", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const make = (name: string) => (props: Record<string, unknown>) =>
    ReactActual.createElement(name, props, props.children as React.ReactNode);
  return {
    __esModule: true,
    default: make("SvgMock"),
    Line: make("LineMock"),
    Text: make("SvgTextMock"),
  };
});

const insets = { top: 20, bottom: 0, left: 4, right: 10 };

const renderOverlay = (
  overrides: Partial<React.ComponentProps<typeof DualRulersOverlay>> = {},
) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <DualRulersOverlay
        widthPx={240}
        heightPx={1000}
        pxPerMmX={2}
        pxPerMmY={4}
        safeAreaInsets={insets}
        isRtl={false}
        {...overrides}
      />,
    );
  });
  return renderer;
};

const nodesOfType = (
  renderer: TestRenderer.ReactTestRenderer,
  type: string,
) => renderer.root.findAll((node) => node.type === type);

describe("DualRulersOverlay", () => {
  beforeEach(() => {
    mockColorScheme = "light";
  });

  it("renders LTR ruler ticks, cm labels, and safe-area padding", () => {
    const renderer = renderOverlay({ pxPerMmX: 4 });
    try {
      const rootView = renderer.root.findAll(
        (node) => node.props?.pointerEvents === "none",
      )[0]!;
      expect(rootView.props.style).toMatchObject({
        paddingTop: 8,
        paddingStart: 4,
      });
      const svgs = nodesOfType(renderer, "SvgMock");
      expect(svgs.map((node) => [node.props.width, node.props.height])).toEqual([
        [240, 22],
        [22, 1000],
      ]);
      expect(svgs[1]!.props.style).toMatchObject({ left: 0 });

      const xLines = svgs[0]!.findAll((node) => String(node.type) === "LineMock");
      const yLines = svgs[1]!.findAll((node) => String(node.type) === "LineMock");
      expect(xLines).toHaveLength(61);
      expect(yLines).toHaveLength(201);

      const x0 = xLines.find((node) => node.props.x1 === 0)!;
      expect(x0.props).toMatchObject({
        y1: 0,
        x2: 0,
        y2: 11,
        stroke: "#737373",
        strokeWidth: 1.2,
      });
      expect(
        xLines.find((node) => node.props.x1 === 20)!.props,
      ).toMatchObject({ y2: 7, strokeWidth: 0.7 });
      expect(
        xLines.find((node) => node.props.x1 === 4)!.props,
      ).toMatchObject({ y2: 4, strokeWidth: 0.7 });

      const y0 = yLines.find((node) => node.props.y1 === 0)!;
      expect(y0.props).toMatchObject({
        x1: 0,
        x2: 11,
        y2: 0,
        strokeWidth: 1.2,
      });
      expect(
        yLines.find((node) => node.props.y1 === 20)!.props,
      ).toMatchObject({ x2: 7, strokeWidth: 0.7 });
      expect(
        yLines.find((node) => node.props.y1 === 4)!.props,
      ).toMatchObject({ x2: 4, strokeWidth: 0.7 });

      const xLabels = svgs[0]!.findAll(
        (node) => String(node.type) === "SvgTextMock",
      );
      const yLabels = svgs[1]!.findAll(
        (node) => String(node.type) === "SvgTextMock",
      );
      expect(xLabels).toHaveLength(5);
      expect(xLabels[0]!.props).toMatchObject({
        x: 40,
        y: 20,
        fill: "#404040",
        fontSize: 8.5,
        textAnchor: "middle",
      });
      expect(xLabels[0]!.props.children).toBe(1);
      expect(xLabels.at(-1)!.props.children).toBe(5);
      expect(yLabels).toHaveLength(20);
      expect(yLabels[0]!.props).toMatchObject({
        x: 16,
        y: 43,
        fill: "#404040",
        fontSize: 8,
      });
      expect(yLabels[0]!.props.children).toBe(1);
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("mirrors x ticks in RTL, uses right safe area, and applies dark label color", () => {
    mockColorScheme = "dark";
    const renderer = renderOverlay({ isRtl: true, widthPx: 120.9 });
    try {
      const rootView = renderer.root.findAll(
        (node) => node.props?.pointerEvents === "none",
      )[0]!;
      expect(rootView.props.style).toMatchObject({
        paddingTop: 8,
        paddingStart: 6,
      });
      const svgs = nodesOfType(renderer, "SvgMock");
      expect(svgs[0]!.props.width).toBe(120);
      expect(svgs[1]!.props.style).toMatchObject({ right: 0 });

      const xLines = svgs[0]!.findAll((node) => String(node.type) === "LineMock");
      expect(xLines.map((node) => node.props.x1)).toEqual([
        120, 110, 100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0,
      ]);
      const yLines = svgs[1]!.findAll((node) => String(node.type) === "LineMock");
      const y0 = yLines.find((node) => node.props.y1 === 0)!;
      expect(y0.props).toMatchObject({ x1: 11, x2: 22 });
      const xLabels = svgs[0]!.findAll((node) => String(node.type) === "SvgTextMock");
      const yLabels = svgs[1]!.findAll((node) => String(node.type) === "SvgTextMock");
      expect(xLabels[0]!.props.fill).toBe("#d4d4d4");
      expect(xLabels[0]!.props.x).toBe(100);
      expect(yLabels[0]!.props.fill).toBe("#d4d4d4");
      expect(yLabels[0]!.props.x).toBe(6);
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("clamps tiny dimensions and sub-pixel density while skipping dense minor ticks", () => {
    const renderer = renderOverlay({
      widthPx: 80,
      heightPx: 50,
      pxPerMmX: 0,
      pxPerMmY: 1,
      safeAreaInsets: { top: 2, bottom: 0, left: 20, right: 0 },
    });
    try {
      const rootView = renderer.root.findAll(
        (node) => node.props?.pointerEvents === "none",
      )[0]!;
      expect(rootView.props.style).toMatchObject({
        paddingTop: 2,
        paddingStart: 6,
      });
      const svgs = nodesOfType(renderer, "SvgMock");
      expect(svgs.map((node) => [node.props.width, node.props.height])).toEqual([
        [120, 22],
        [22, 120],
      ]);
      const xLines = svgs[0]!.findAll((node) => String(node.type) === "LineMock");
      expect(xLines).toHaveLength(25);
      const x110 = xLines.find((node) => node.props.x1 === 110)!;
      expect(x110.props.strokeWidth).toBe(1.2);
      const xLabels = svgs[0]!.findAll((node) => String(node.type) === "SvgTextMock");
      expect(xLabels.map((node) => node.props.children)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      expect(
        xLabels.some(
          (node) => node.props.children === 11 && node.props.x === 110,
        ),
      ).toBe(false);
    } finally {
      act(() => renderer.unmount());
    }
  });
});
