import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { LiveMealRoutingBar } from "../components/LiveMealRoutingBar";
import { buildLiveMealSnapshot } from "@/src/utils/nutritionSystem/liveMealSnapshot";

let mockDir: "ltr" | "rtl" = "ltr";

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light", setColorScheme: jest.fn() }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => mockDir, language: mockDir === "rtl" ? "ar" : "en" },
  }),
}));

const findByTestId = (root: TestRenderer.ReactTestInstance, testID: string) =>
  root.findAll((node) => node.props?.testID === testID)[0];

describe("LiveMealRoutingBar", () => {
  beforeEach(() => {
    mockDir = "ltr";
  });

  const buildSnapshot = (offDay = false) =>
    buildLiveMealSnapshot({
      date: "2026-12-20",
      todayDate: "2026-12-20",
      dailyGoalKcal: 2000,
      liveSlots: ["breakfast", "lunch", "snack", "drink"],
      preferences: offDay ? { offDayDates: ["2026-12-20"] } : {},
      routingPreview: {
        itemKey: "id:oj",
        destinationSlot: "drink",
        actualTime: "2026-12-20T10:00:00.000Z",
        semanticTag: "beverage",
        routingSource: "semantic_beverage",
        intent: "main_entry",
        servingBucket: "standard",
        confidence: 0.86,
        reasonCode: "semantic_beverage",
        isSoftSuggestion: false,
        fallbackUsed: false,
        overCapWarning: false,
        slotDeletedOrRenamedFallback: false,
        notices: [
          {
            id: "notice-test-1",
            kind: "follow_up_addon_hint",
            severity: "info",
            suggestedSlotId: "breakfast",
          },
        ],
      },
    });

  test("renders live slot chips, reason chip, notice dismiss, Undo, and panel toggles", () => {
    const onSelectSlot = jest.fn();
    const onUndoDraft = jest.fn();
    const onDismissNotice = jest.fn();
    const onToggleOffDay = jest.fn();
    const onToggleStrictNoOverflow = jest.fn();
    const onUpdateSlotTarget = jest.fn();
    const onToggleLockSlot = jest.fn();
    const onResetDistribution = jest.fn();
    const onResetItemPreference = jest.fn();
    const onResetAllPreferences = jest.fn();

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <LiveMealRoutingBar
          snapshot={buildSnapshot(false)}
          activeSlotId="drink"
          slotLabelResolver={(id) => id}
          routingDecision={buildSnapshot(false).routingPreview ?? null}
          canUndoDraft
          dismissedNoticeIds={[]}
          selectedItemKey="id:oj"
          hasLearnedPrefForSelectedItem
          onSelectSlot={onSelectSlot}
          onUndoDraft={onUndoDraft}
          onDismissNotice={onDismissNotice}
          onToggleOffDay={onToggleOffDay}
          onToggleStrictNoOverflow={onToggleStrictNoOverflow}
          onUpdateSlotTarget={onUpdateSlotTarget}
          onToggleLockSlot={onToggleLockSlot}
          onAbsorbDelta={jest.fn()}
          onResetDistribution={onResetDistribution}
          onResetItemPreference={onResetItemPreference}
          onResetAllPreferences={onResetAllPreferences}
        />,
      );
    });

    const root = tree.root;
    expect(findByTestId(root, "routing-reason-chip")).toBeTruthy();

    act(() => {
      findByTestId(root, "routing-slot-chip-lunch").props.onPress();
    });
    expect(onSelectSlot).toHaveBeenCalledWith("lunch");

    act(() => {
      findByTestId(root, "routing-undo-btn").props.onPress();
    });
    expect(onUndoDraft).toHaveBeenCalledTimes(1);

    act(() => {
      findByTestId(root, "routing-notice-dismiss-btn").props.onPress();
    });
    expect(onDismissNotice).toHaveBeenCalledWith("notice-test-1");

    // Expand budgets panel and verify granular resets & mode toggles
    expect(findByTestId(root, "routing-budgets-panel")).toBeUndefined();
    act(() => {
      findByTestId(root, "routing-budgets-toggle-btn").props.onPress();
    });
    expect(findByTestId(root, "routing-budgets-panel")).toBeTruthy();

    act(() => {
      findByTestId(root, "routing-off-day-toggle").props.onPress();
      findByTestId(root, "routing-strict-overflow-toggle").props.onPress();
      findByTestId(root, "routing-lock-target-breakfast").props.onPress();
    });
    expect(onToggleOffDay).toHaveBeenCalledTimes(1);
    expect(onToggleStrictNoOverflow).toHaveBeenCalledTimes(1);
    expect(onToggleLockSlot).toHaveBeenCalledWith("breakfast");

    act(() => {
      findByTestId(root, "routing-edit-target-breakfast").props.onPress();
    });
    act(() => {
      findByTestId(root, "routing-target-input-breakfast").props.onChangeText("650");
    });
    act(() => {
      findByTestId(root, "routing-target-apply-breakfast").props.onPress();
    });
    expect(onUpdateSlotTarget).toHaveBeenCalledWith("breakfast", 650);

    act(() => {
      findByTestId(root, "routing-reset-distribution-btn").props.onPress();
      findByTestId(root, "routing-reset-item-pref-btn").props.onPress();
      findByTestId(root, "routing-reset-all-prefs-btn").props.onPress();
    });
    expect(onResetDistribution).toHaveBeenCalledTimes(1);
    expect(onResetItemPreference).toHaveBeenCalledWith("id:oj");
    expect(onResetAllPreferences).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });

  test("hides dismissed notice while keeping slot controls intact and supports RTL", () => {
    mockDir = "rtl";
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <LiveMealRoutingBar
          snapshot={buildSnapshot(true)}
          activeSlotId="drink"
          slotLabelResolver={(id) => id}
          routingDecision={null}
          canUndoDraft={false}
          dismissedNoticeIds={["notice-test-1"]}
          selectedItemKey={null}
          hasLearnedPrefForSelectedItem={false}
          onSelectSlot={jest.fn()}
          onUndoDraft={jest.fn()}
          onDismissNotice={jest.fn()}
          onToggleOffDay={jest.fn()}
          onToggleStrictNoOverflow={jest.fn()}
          onUpdateSlotTarget={jest.fn()}
          onToggleLockSlot={jest.fn()}
          onAbsorbDelta={jest.fn()}
          onResetDistribution={jest.fn()}
          onResetItemPreference={jest.fn()}
          onResetAllPreferences={jest.fn()}
        />,
      );
    });

    const root = tree.root;
    const container = findByTestId(root, "live-meal-routing-bar");
    expect(container.props.style.direction).toBe("rtl");
    expect(findByTestId(root, "routing-slot-chip-breakfast")).toBeTruthy();
    expect(findByTestId(root, "routing-undo-btn")).toBeUndefined();
    expect(findByTestId(root, "routing-notice-banner")).toBeTruthy();

    act(() => {
      tree.unmount();
    });
  });
});
