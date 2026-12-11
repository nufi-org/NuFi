import {
  getGridSizeFactor,
  getProportionalScaleRatio,
  proportionalScale,
} from "./scaling";

describe("proportional scaling", () => {
  it("uses a fixed minimum-screen ratio", () => {
    expect(
      getProportionalScaleRatio(
        { width: 750, height: 812, scale: 1, fontScale: 1 },
        "min",
      ),
    ).toBe(1);
  });

  it("scales proportionally and applies optional bounds", () => {
    const dimensions = {
      width: 750,
      height: 1624,
      scale: 1,
      fontScale: 1,
    };

    expect(proportionalScale(60, { axis: "width", min: 52, max: 72 }, dimensions))
      .toBe(72);
    expect(proportionalScale(60, { axis: "width", min: 52, max: 72 }, {
      width: 320,
      height: 640,
      scale: 1,
      fontScale: 1,
    })).toBe(52);
  });

  it("keeps grid sizes compatible", () => {
    expect(getGridSizeFactor("compact")).toBe(0.75);
    expect(getGridSizeFactor("half")).toBe(0.875);
    expect(getGridSizeFactor("full")).toBe(1);
  });
});
