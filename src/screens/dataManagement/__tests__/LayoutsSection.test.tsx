import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import {
  getPersonalLayoutSnapshotInfo,
  hasUndoSnapshot,
} from "../layoutManager";
import type { getLayoutScreenOptions } from "../layoutManager";
import type { DataLayoutStatus } from "../status";
import { LayoutsSection } from "../dataLayout/LayoutsSection";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@expo/vector-icons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      ReactActual.createElement("IoniconsMock", props),
  };
});

jest.mock("../layoutManager", () => ({
  getPersonalLayoutSnapshotInfo: jest.fn(),
  hasUndoSnapshot: jest.fn(),
}));

type LayoutOption = ReturnType<typeof getLayoutScreenOptions>[number];

const options: LayoutOption[] = [
  {
    id: "home",
    titleKey: "home.HEADER_TITLE",
    overridden: true,
    hasPersonalSnapshot: true,
  },
  {
    id: "foods",
    titleKey: "foods.HEADER_TITLE",
    overridden: false,
    hasPersonalSnapshot: false,
  },
];

const status = {
  customLayoutScreens: 2,
  personalSnapshots: 1,
  preferenceOverrides: 2,
} as DataLayoutStatus;

const baseProps = () => ({
  status,
  layoutOptions: options,
  isRTL: true,
  language: "ar",
  busy: false,
  globalUndoAvailable: true,
  preferenceUndoAvailable: true,
  onClearDialog: jest.fn(),
  onResetScreen: jest.fn(),
  onSaveSnapshot: jest.fn(),
  onRestoreSnapshot: jest.fn(),
  onOpenGlobalReset: jest.fn(),
  onOpenPreferencesReset: jest.fn(),
  onUndo: jest.fn(),
});

const renderSection = (props = baseProps()) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(LayoutsSection, props));
  });
  return {
    props,
    root: renderer.root,
    update: (next: typeof props) =>
      act(() => {
        renderer.update(React.createElement(LayoutsSection, next));
      }),
    unmount: () => act(() => renderer.unmount()),
  };
};

const textValues = (root: TestRenderer.ReactTestInstance) =>
  Array.from(
    new Set(
      root
        .findAll((node) => typeof node.props?.children === "string")
        .map((node) => node.props.children as string),
    ),
  );

const press = (root: TestRenderer.ReactTestInstance, testID: string) => {
  const node = root.find(
    (candidate) =>
      candidate.props?.testID === testID &&
      typeof candidate.props?.onPress === "function",
  );
  act(() => node.props.onPress());
};

const findDisabledAction = (
  root: TestRenderer.ReactTestInstance,
  testID: string,
) =>
  root.find(
    (node) =>
      node.props?.testID === testID &&
      node.props?.disabled === true &&
      node.props?.onPress === undefined,
  );

describe("LayoutsSection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasUndoSnapshot).mockImplementation((screenId?: string) =>
      screenId === "home",
    );
    jest
      .mocked(getPersonalLayoutSnapshotInfo)
      .mockReturnValue({ savedAt: Date.UTC(2026, 0, 5, 12, 0) } as never);
  });

  it("starts collapsed, expands screens on toggle, and clears open dialogs", () => {
    const harness = renderSection();
    try {
      expect(textValues(harness.root)).toContain(
        'dataLayout.layouts.summary:{"screens":2,"snapshots":1}',
      );
      expect(
        harness.root.findAll((node) =>
          String(node.props?.testID ?? "").startsWith("data-layout-screen-row-"),
        ),
      ).toHaveLength(0);
      expect(textValues(harness.root)).toContain(
        "dataLayout.layouts.openScreens",
      );

      press(harness.root, "data-layout-toggle-screens");
      expect(harness.props.onClearDialog).toHaveBeenCalledTimes(1);
      expect(textValues(harness.root)).toContain(
        "dataLayout.layouts.hideScreens",
      );
      expect(
        harness.root.findByProps({ testID: "data-layout-screen-row-home" }),
      ).toBeTruthy();
      expect(
        harness.root.findByProps({ testID: "data-layout-screen-row-foods" }),
      ).toBeTruthy();

      const values = textValues(harness.root);
      expect(values).toContain("dataLayout.layouts.screenOverridden");
      expect(values).toContain("dataLayout.layouts.screenDefault");
      expect(values).toContain("dataLayout.layouts.undoAvailable");
      const snapshotLine = values.find((value) =>
        value.startsWith("dataLayout.layouts.screenSnapshot:"),
      );
      expect(snapshotLine).toContain("\u2066");

      press(harness.root, "data-layout-toggle-screens");
      expect(harness.props.onClearDialog).toHaveBeenCalledTimes(2);
      expect(
        harness.root.findAllByProps({ testID: "data-layout-screen-row-home" }),
      ).toHaveLength(0);
    } finally {
      harness.unmount();
    }
  });

  it("handles missing snapshot info safely and wires screen, reset, and undo actions", () => {
    jest.mocked(getPersonalLayoutSnapshotInfo).mockReturnValue(null);
    const harness = renderSection();
    try {
      press(harness.root, "data-layout-toggle-screens");

      press(harness.root, "data-layout-restore-screen-home");
      press(harness.root, "data-layout-save-snapshot-home");
      press(harness.root, "data-layout-restore-snapshot-home");
      expect(harness.props.onResetScreen).toHaveBeenCalledWith(options[0]);
      expect(harness.props.onSaveSnapshot).toHaveBeenCalledWith("home");
      expect(harness.props.onRestoreSnapshot).toHaveBeenCalledWith("home");

      const restoreFoods = harness.root.find(
        (node) =>
          node.props?.testID === "data-layout-restore-screen-foods" &&
          node.props?.disabled === true &&
          node.props?.onPress === undefined,
      );
      expect(restoreFoods.props.disabled).toBe(true);
      expect(
        harness.root.findAllByProps({
          testID: "data-layout-restore-snapshot-foods",
        }),
      ).toHaveLength(0);

      press(harness.root, "data-layout-undo-global-persistent");
      press(harness.root, "data-layout-reset-global");
      press(harness.root, "data-layout-reset-preferences");
      press(harness.root, "data-layout-undo-preferences-persistent");
      expect(harness.props.onUndo).toHaveBeenCalledWith({ kind: "global" });
      expect(harness.props.onOpenGlobalReset).toHaveBeenCalledTimes(1);
      expect(harness.props.onOpenPreferencesReset).toHaveBeenCalledTimes(1);
      expect(harness.props.onUndo).toHaveBeenCalledWith({
        kind: "preferences",
      });
    } finally {
      harness.unmount();
    }
  });

  it("hides persistent undo controls when unavailable", () => {
    const props = {
      ...baseProps(),
      globalUndoAvailable: false,
      preferenceUndoAvailable: false,
    };
    const harness = renderSection(props);
    try {
      expect(
        harness.root.findAllByProps({
          testID: "data-layout-undo-global-persistent",
        }),
      ).toHaveLength(0);
      expect(
        harness.root.findAllByProps({
          testID: "data-layout-undo-preferences-persistent",
        }),
      ).toHaveLength(0);
    } finally {
      harness.unmount();
    }
  });

  it("disables reset actions when busy", () => {
    const props = { ...baseProps(), busy: true };
    const harness = renderSection(props);
    try {
      const disabledReset = findDisabledAction(
        harness.root,
        "data-layout-reset-global",
      );
      expect(disabledReset.props.disabled).toBe(true);
      const disabledPreferences = findDisabledAction(
        harness.root,
        "data-layout-reset-preferences",
      );
      expect(disabledPreferences.props.disabled).toBe(true);
    } finally {
      harness.unmount();
    }
  });
});
