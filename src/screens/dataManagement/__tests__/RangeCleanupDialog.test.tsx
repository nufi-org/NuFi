import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { RangeCleanupDialog } from "../dataLayout/RangeCleanupDialog";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { resolvedLanguage: "en", language: "en" },
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

jest.mock("@expo/vector-icons", () => {
  const ReactActual = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Ionicons: (props: Record<string, unknown>) =>
      ReactActual.createElement(RN.View, props),
  };
});

const findById = (
  root: TestRenderer.ReactTestInstance,
  testID: string,
): TestRenderer.ReactTestInstance => {
  const matches = root.findAll((node) => node.props?.testID === testID);
  if (!matches.length) throw new Error(`Missing node with testID ${testID}`);
  return matches[0]!;
};

const invoke = (
  root: TestRenderer.ReactTestInstance,
  testID: string,
  handler: "onPress" | "onChangeText",
  ...args: unknown[]
) => {
  const matches = root.findAll(
    (node) =>
      node.props?.testID === testID &&
      typeof node.props?.[handler] === "function",
  );
  if (!matches.length) {
    throw new Error(`Missing interactive node ${testID}.${handler}`);
  }
  act(() => matches[0]!.props[handler](...args));
};

const baseProps = () => ({
  testID: "cleanup-dialog",
  titleKey: "dataLayout.dialogs.food.title",
  bodyKey: "dataLayout.dialogs.food.body",
  actionKey: "dataLayout.dialogs.food.action",
  confirmTestID: "cleanup-confirm",
  previewTestID: "cleanup-preview",
  defaultMode: "day" as const,
  initialStartOffset: -6,
  testIDPrefix: "cleanup",
  preview: jest.fn((_selection: unknown) => ({
    entryCount: 3,
    days: ["2026-01-01", "2026-01-02"],
    failed: 0,
  })),
  busy: false,
  onCancel: jest.fn(),
  onConfirm: jest.fn(),
});

const renderDialog = (props = baseProps()) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(RangeCleanupDialog, props));
  });
  return {
    props,
    root: renderer.root,
    update(nextProps: typeof props) {
      act(() => {
        renderer.update(React.createElement(RangeCleanupDialog, nextProps));
      });
    },
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("RangeCleanupDialog", () => {
  it("confirms day selections and toggles vault retention", () => {
    const props = baseProps();
    const harness = renderDialog(props);
    try {
      const confirm = findById(harness.root, "cleanup-confirm");
      expect(confirm.props.disabled).toBe(false);
      invoke(harness.root, "cleanup-confirm", "onPress");
      expect(props.onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "day" }),
        false,
      );
      expect(props.preview).toHaveBeenCalled();

      invoke(harness.root, "cleanup-vault-toggle", "onPress");
      invoke(harness.root, "cleanup-confirm", "onPress");
      expect(props.onConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: "day" }),
        true,
      );
      invoke(harness.root, "cleanup-dialog-close", "onPress");
      expect(props.onCancel).toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("switches modes, edits custom range dates, and hides date fields for relative modes", () => {
    const props = baseProps();
    const harness = renderDialog(props);
    try {
      invoke(harness.root, "cleanup-mode-last7", "onPress");
      expect(harness.root.findAll((n) => n.props?.testID === "cleanup-day-input")).toHaveLength(0);

      invoke(harness.root, "cleanup-mode-custom", "onPress");
      invoke(harness.root, "cleanup-start-input", "onChangeText", "2026-02-01");
      invoke(harness.root, "cleanup-end-input", "onChangeText", "2026-02-05");
      invoke(harness.root, "cleanup-confirm", "onPress");
      expect(props.onConfirm).toHaveBeenLastCalledWith(
        { mode: "range", startDay: "2026-02-01", endDay: "2026-02-05" },
        false,
      );

      invoke(harness.root, "cleanup-mode-all", "onPress");
      invoke(harness.root, "cleanup-confirm", "onPress");
      expect(props.onConfirm).toHaveBeenLastCalledWith({ mode: "all" }, false);
    } finally {
      harness.unmount();
    }
  });

  it("disables confirmation for busy state, failed previews, and empty previews", () => {
    const busyProps = { ...baseProps(), busy: true };
    const busyHarness = renderDialog(busyProps);
    try {
      expect(findById(busyHarness.root, "cleanup-confirm").props.disabled).toBe(true);
      expect(findById(busyHarness.root, "cleanup-mode-day").props.disabled).toBe(true);
    } finally {
      busyHarness.unmount();
    }

    const failedProps = baseProps();
    failedProps.preview = jest.fn((_selection: unknown) => ({
      entryCount: 2,
      days: [] as string[],
      failed: 1,
    }));
    const failedHarness = renderDialog(failedProps);
    try {
      expect(findById(failedHarness.root, "cleanup-confirm").props.disabled).toBe(true);
    } finally {
      failedHarness.unmount();
    }

    const emptyProps = baseProps();
    emptyProps.preview = jest.fn((_selection: unknown) => ({
      entryCount: 0,
      days: [] as string[],
      failed: 0,
    }));
    const emptyHarness = renderDialog(emptyProps);
    try {
      expect(findById(emptyHarness.root, "cleanup-confirm").props.disabled).toBe(true);
    } finally {
      emptyHarness.unmount();
    }
  });
});
