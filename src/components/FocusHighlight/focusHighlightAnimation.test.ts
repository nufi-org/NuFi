import { Animated, Platform } from "react-native";
import {
  buildFocusOverlayStyle,
  createFocusPulseSequence,
} from "./focusHighlightAnimation";

const setPlatform = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", {
    value: os,
    configurable: true,
  });
};

describe("focusHighlightAnimation", () => {
  afterEach(() => {
    setPlatform("ios");
  });

  it("creates a pulse sequence for the animated value", () => {
    const pulseOpacity = new Animated.Value(0);
    const sequence = createFocusPulseSequence(pulseOpacity);
    expect(sequence).toBeDefined();
    expect(typeof sequence.start).toBe("function");
    expect(typeof sequence.stop).toBe("function");
  });

  it("builds overlay styles for dark and light themes on native", () => {
    setPlatform("ios");
    const pulseOpacity = new Animated.Value(0.5);
    const dark = buildFocusOverlayStyle({
      borderRadius: 12,
      isDark: true,
      pulseOpacity,
    });
    const light = buildFocusOverlayStyle({
      borderRadius: 16,
      isDark: false,
      pulseOpacity,
    });
    expect(dark[1]).toMatchObject({
      borderRadius: 12,
      borderWidth: 2.5,
      borderColor: "#A3E635",
      backgroundColor: "rgba(163, 230, 53, 0.16)",
      opacity: pulseOpacity,
      zIndex: 20,
    });
    expect(light[1]).toMatchObject({
      borderRadius: 16,
      borderColor: "#10B981",
      backgroundColor: "rgba(16, 185, 129, 0.14)",
    });
    expect("boxShadow" in (dark[1] as object)).toBe(false);
  });

  it("adds web shadows for dark and light themes", () => {
    setPlatform("web");
    const pulseOpacity = new Animated.Value(0);
    const dark = buildFocusOverlayStyle({
      borderRadius: 8,
      isDark: true,
      pulseOpacity,
    });
    const light = buildFocusOverlayStyle({
      borderRadius: 8,
      isDark: false,
      pulseOpacity,
    });
    expect((dark[1] as { boxShadow?: string }).boxShadow).toContain(
      "rgba(163, 230, 53",
    );
    expect((light[1] as { boxShadow?: string }).boxShadow).toContain(
      "rgba(16, 185, 129",
    );
  });
});
