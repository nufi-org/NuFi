import React, { useMemo } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { ModesContext } from "@/src/modes/context";
import { createDefaultModesState } from "@/src/modes/presets";
import { resolveModeTokens } from "@/src/modes/resolveMode";
import { useModesStore } from "@/src/modes/store";
import { MODE_IDS } from "@/src/modes/types";
import ModeScreen from "../ModeScreen";

jest.mock("@expo/vector-icons/Ionicons", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const MockIonicons = (props: Record<string, unknown>) =>
    ReactRef.createElement("Ionicons", props);
  MockIonicons.displayName = "MockIonicons";
  return { __esModule: true, default: MockIonicons };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (!params) return key;
      return Object.entries(params).reduce(
        (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
        key,
      );
    },
  }),
}));

jest.mock("react-native-safe-area-context", () => {
  const ReactRef = jest.requireActual<typeof import("react")>("react");
  const MockSafeAreaView = ({ children }: { children?: unknown }) =>
    ReactRef.createElement(
      ReactRef.Fragment,
      null,
      children as React.ReactNode,
    );
  MockSafeAreaView.displayName = "MockSafeAreaView";
  return { __esModule: true, SafeAreaView: MockSafeAreaView };
});

function ModeHarness({ isRTL = false }: { isRTL?: boolean }) {
  const state = useModesStore((store) => store.state);
  const tokens = useMemo(
    () => resolveModeTokens(state, { isRTL, isDark: false }),
    [state, isRTL],
  );
  const value = useMemo(() => ({ state, tokens, isRTL }), [state, tokens, isRTL]);
  return (
    <ModesContext.Provider value={value}>
      <ModeScreen />
    </ModesContext.Provider>
  );
}

function renderScreen(isRTL = false) {
  if (activeRenderer) {
    act(() => {
      activeRenderer!.unmount();
    });
  }
  act(() => {
    activeRenderer = TestRenderer.create(<ModeHarness isRTL={isRTL} />);
  });
  return activeRenderer!.root;
}

let activeRenderer: TestRenderer.ReactTestRenderer | null = null;

function resetStore() {
  useModesStore.setState({
    state: createDefaultModesState("2026-01-01T00:00:00.000Z"),
    hydrated: true,
  });
}

function findInteractive(
  root: TestRenderer.ReactTestInstance,
  testID: string,
) {
  const matches = root.findAllByProps({ testID });
  const interactive = matches.find(
    (node) => typeof node.props.onPress === "function",
  );
  if (!interactive) {
    throw new Error(`No interactive node found for ${testID}`);
  }
  return interactive;
}

function pressInteractive(
  root: TestRenderer.ReactTestInstance,
  testID: string,
) {
  const node = findInteractive(root, testID);
  act(() => {
    node.props.onPress();
  });
}

describe("ModeScreen UI", () => {
  beforeEach(() => {
    resetStore();
  });

  afterEach(() => {
    if (activeRenderer) {
      act(() => {
        activeRenderer!.unmount();
      });
      activeRenderer = null;
    }
  });

  it("renders exactly five mode cards and switches mode with diff preview", () => {
    const root = renderScreen();
    for (const modeId of MODE_IDS) {
      expect(root.findByProps({ testID: `mode-card-${modeId}` })).toBeTruthy();
    }
    expect(root.findByProps({ testID: "mode-card-balanced-active" })).toBeTruthy();
    expect(
      root.findAllByProps({ testID: "modes-customized-badge" }),
    ).toHaveLength(0);

    pressInteractive(root, "mode-card-fast");
    expect(useModesStore.getState().state.modeId).toBe("fast");
    expect(root.findByProps({ testID: "mode-card-fast-active" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-diff-preview-item-mode" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-status" })).toBeTruthy();

    const updatedAt = useModesStore.getState().state.updatedAt;
    pressInteractive(root, "mode-card-fast");
    expect(useModesStore.getState().state.updatedAt).toBe(updatedAt);
  });

  it("applies visible overrides, shows customized badge, and resets active", () => {
    const root = renderScreen();
    pressInteractive(root, "mode-card-fast");
    expect(root.findAllByProps({ testID: "modes-customizer" })).toHaveLength(0);

    pressInteractive(root, "modes-customize-toggle");
    expect(root.findByProps({ testID: "modes-customizer" })).toBeTruthy();
    expect(
      root.findByProps({ testID: "modes-apply-button" }).props
        .accessibilityState.disabled,
    ).toBe(true);
    expect(root.findByProps({ testID: "modes-draft-diff-empty" })).toBeTruthy();

    pressInteractive(root, "mode-density-spacious");
    expect(
      root.findByProps({ testID: "modes-apply-button" }).props
        .accessibilityState.disabled,
    ).toBe(false);
    expect(
      root.findByProps({ testID: "modes-draft-diff-item-density" }),
    ).toBeTruthy();

    pressInteractive(root, "modes-apply-button");
    expect(useModesStore.getState().state.overrides.perMode.fast).toEqual({
      density: "spacious",
    });
    expect(root.findByProps({ testID: "modes-customized-badge" })).toBeTruthy();
    expect(root.findByProps({ testID: "mode-card-fast-customized" })).toBeTruthy();
    expect(
      root.findByProps({ testID: "modes-reset-active" }).props
        .accessibilityState.disabled,
    ).toBe(false);

    pressInteractive(root, "modes-reset-active");
    expect(useModesStore.getState().state.overrides.perMode.fast).toBeUndefined();
    expect(root.findAllByProps({ testID: "modes-customized-badge" })).toHaveLength(0);
  });

  it("locks medical floors, reduced motion, and shows non-diagnostic disclaimer", () => {
    const root = renderScreen();
    pressInteractive(root, "mode-card-medical");
    expect(root.findByProps({ testID: "modes-medical-disclaimer" })).toBeTruthy();

    pressInteractive(root, "modes-customize-toggle");
    expect(root.findByProps({ testID: "modes-locked-floor-hint" })).toBeTruthy();
    expect(
      findInteractive(root, "mode-reduced-motion-toggle").props
        .accessibilityState,
    ).toEqual({
      checked: true,
      disabled: true,
    });
    pressInteractive(root, "mode-reduced-motion-toggle");
    expect(
      findInteractive(root, "mode-reduced-motion-toggle").props
        .accessibilityState.checked,
    ).toBe(true);

    expect(root.findByProps({ testID: "mode-target-value" }).props.children).toBe(
      "modes.customizer.targetSizeValue",
    );
    pressInteractive(root, "mode-target-decrease");
    pressInteractive(root, "mode-target-decrease");
    expect(
      root.findByProps({ testID: "mode-target-decrease" }).props
        .accessibilityState.disabled,
    ).toBe(true);
    expect(root.findByProps({ testID: "mode-target-value" }).props.children).toBe(
      "modes.customizer.targetSizeValue",
    );

    pressInteractive(root, "mode-line-height-decrease");
    expect(
      root.findByProps({ testID: "mode-line-height-decrease" }).props
        .accessibilityState.disabled,
    ).toBe(true);
  });

  it("lets custom mode pick a base preset, apply profile, and reset all", () => {
    const root = renderScreen();
    pressInteractive(root, "mode-card-custom");
    expect(useModesStore.getState().state.modeId).toBe("custom");
    expect(root.findByProps({ testID: "modes-customized-badge" })).toBeTruthy();

    pressInteractive(root, "modes-customize-toggle");
    expect(root.findByProps({ testID: "mode-base-balanced" })).toBeTruthy();
    pressInteractive(root, "mode-base-precision");
    expect(useModesStore.getState().state.overrides.customBase).toBe("precision");
    expect(useModesStore.getState().state.basePreset).toBe("precision");

    pressInteractive(root, "mode-density-spacious");
    pressInteractive(root, "modes-apply-button");
    expect(
      useModesStore.getState().state.overrides.customProfile,
    ).toEqual({ density: "spacious" });
    expect(root.findByProps({ testID: "mode-card-custom-customized" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-reset-all" })).toBeTruthy();

    pressInteractive(root, "modes-reset-all");
    expect(
      useModesStore.getState().state.overrides.customProfile,
    ).toBeUndefined();
    expect(useModesStore.getState().state.overrides.customBase).toBe("balanced");
  });

  it("mirrors direction for AR/RTL while keeping logical layout and flips directional icons", () => {
    const ltr = renderScreen(false);
    expect(
      ltr.findByProps({ testID: "modes-screen-content" }).props.style.direction,
    ).toBe("ltr");
    expect(
      ltr.findAll((node) => node.props?.name === "chevron-forward").length,
    ).toBeGreaterThan(0);
    expect(
      ltr.findAll((node) => node.props?.name === "chevron-back"),
    ).toHaveLength(0);

    const rtl = renderScreen(true);
    expect(
      rtl.findByProps({ testID: "modes-screen-content" }).props.style.direction,
    ).toBe("rtl");
    expect(
      rtl.findAll((node) => node.props?.name === "chevron-back").length,
    ).toBeGreaterThan(0);
    expect(
      rtl.findAll((node) => node.props?.name === "chevron-forward"),
    ).toHaveLength(0);
    pressInteractive(rtl, "mode-card-precision");
    expect(useModesStore.getState().state.modeId).toBe("precision");
    expect(
      rtl.findByProps({ testID: "modes-screen-content" }).props.style.direction,
    ).toBe("rtl");
  });

  it("handles rapid repeated mode switches with the final state winning", () => {
    const root = renderScreen();
    for (let index = 0; index < 40; index += 1) {
      const modeId = MODE_IDS[index % MODE_IDS.length];
      const node = root.findByProps({ testID: `mode-card-${modeId}` });
      act(() => {
        node.props.onPress();
      });
    }
    expect(useModesStore.getState().state.modeId).toBe(
      MODE_IDS[39 % MODE_IDS.length],
    );
    expect(
      root.findByProps({
        testID: `mode-card-${MODE_IDS[39 % MODE_IDS.length]}-active`,
      }),
    ).toBeTruthy();
  });

  it("surfaces context ordering rationale and resets context-only overrides with feedback", () => {
    act(() => {
      useModesStore
        .getState()
        .setModeContextOverride("balanced", {
          sectionOrder: ["status", "calorie", "macros"],
          actionPriority: ["camera", "voice", "filter"],
        });
    });
    const root = renderScreen();
    expect(root.findByProps({ testID: "modes-context-rationale" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-context-order" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-context-rationale-text" })).toBeTruthy();
    expect(root.findByProps({ testID: "modes-customized-badge" })).toBeTruthy();
    expect(
      root.findByProps({ testID: "modes-reset-active" }).props
        .accessibilityState.disabled,
    ).toBe(false);

    pressInteractive(root, "modes-reset-active");
    expect(
      useModesStore.getState().state.overrides.context,
    ).toBeUndefined();
    expect(root.findByProps({ testID: "modes-status" }).props.children).toBe(
      "modes.actions.cleared",
    );
    expect(root.findAllByProps({ testID: "modes-customized-badge" })).toHaveLength(0);
  });
});
