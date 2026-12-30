import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { OutcomeBanner, UndoBanner } from "../dataLayout/Banners";
import type { DataOperationOutcome } from "../types";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (value: number) => value }),
}));

const render = (element: React.ReactElement) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer;
};

const textValues = (root: TestRenderer.ReactTestInstance) =>
  Array.from(
    new Set(
      root
        .findAll((node) => typeof node.props?.children === "string")
        .map((node) => node.props.children as string),
    ),
  );

const pressByTestID = (root: TestRenderer.ReactTestInstance, testID: string) => {
  const node = root.find(
    (candidate) =>
      candidate.props?.testID === testID &&
      typeof candidate.props?.onPress === "function",
  );
  act(() => node.props.onPress());
};

describe("data layout banners", () => {
  it("renders nothing when there is no outcome", () => {
    const renderer = render(<OutcomeBanner outcome={null} language="en" />);
    try {
      expect(renderer.toJSON()).toBeNull();
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders partial failure summaries with vault errors and joined errors", () => {
    const outcome: DataOperationOutcome = {
      deleted: 2,
      skipped: 1,
      failed: 3,
      errors: ["first", "second"],
      vault: { status: "failed", error: "disk full" },
    };
    const renderer = render(
      <OutcomeBanner outcome={outcome} language="ar" />,
    );
    try {
      const banner = renderer.root.find(
        (node) => node.props?.testID === "data-layout-outcome-banner",
      );
      expect(banner.props.accessibilityRole).toBe("alert");
      expect(String(banner.props.className)).toContain("border-red-300");
      const values = textValues(renderer.root);
      expect(values).toContain(
        'dataLayout.outcome.partialFailure:{"deleted":2,"skipped":1,"failed":3}',
      );
      expect(values).toContain("dataLayout.outcome.vaultFailed");
      expect(values).not.toContain(
        'dataLayout.outcome.errorsLabel:{"errors":"first · second"}',
      );
      pressByTestID(renderer.root, "data-layout-outcome-details-toggle");
      expect(textValues(renderer.root)).toContain(
        'dataLayout.outcome.errorsLabel:{"errors":"first · second"}',
      );
    } finally {
      act(() => renderer.unmount());
    }
  });

  it("renders restored summaries and vault write details with and without expiry", () => {
    const restored = render(
      <OutcomeBanner
        outcome={{
          deleted: 0,
          skipped: 2,
          failed: 0,
          restored: 4,
          vault: {
            status: "written",
            writtenEntries: 4,
            expiresAt: Date.UTC(2026, 0, 2, 10, 30),
          },
        }}
        language="en"
      />,
    );
    try {
      expect(String(restored.root.findByProps({ testID: "data-layout-outcome-banner" }).props.className)).toContain(
        "border-emerald-200",
      );
      const values = textValues(restored.root);
      expect(values).toContain(
        'dataLayout.outcome.restored:{"restored":4,"skipped":2,"failed":0}',
      );
      const written = values.find((value) =>
        value.startsWith("dataLayout.outcome.vaultWritten:"),
      );
      expect(written).toContain('"entries":4');
      expect(written).toContain("\u2066");
      expect(written).not.toContain('"date":""');
    } finally {
      act(() => restored.unmount());
    }

    const withoutExpiry = render(
      <OutcomeBanner
        outcome={{
          deleted: 1,
          skipped: 0,
          failed: 0,
          vault: { status: "written", writtenEntries: 1 },
        }}
        language="en"
      />,
    );
    try {
      const values = textValues(withoutExpiry.root);
      expect(values).toContain(
        'dataLayout.outcome.completed:{"deleted":1,"skipped":0,"failed":0}',
      );
      expect(values).toContain(
        'dataLayout.outcome.vaultWritten:{"entries":1,"date":""}',
      );
    } finally {
      act(() => withoutExpiry.unmount());
    }
  });

  it("omits vault details for non-written statuses and empty write counts", () => {
    for (const vault of [
      { status: "not_requested" as const },
      { status: "written" as const, writtenEntries: 0 },
    ]) {
      const renderer = render(
        <OutcomeBanner
          outcome={{ deleted: 0, skipped: 0, failed: 0, vault }}
          language="en"
        />,
      );
      try {
        const values = textValues(renderer.root);
        expect(values).toHaveLength(1);
        expect(values[0]).toContain("dataLayout.outcome.completed:");
      } finally {
        act(() => renderer.unmount());
      }
    }
  });

  it("renders undo banners for each notice kind and disables the button when busy", () => {
    const empty = render(
      <UndoBanner undoNotice={null} onUndo={jest.fn()} busy={false} />,
    );
    expect(empty.toJSON()).toBeNull();
    act(() => empty.unmount());

    for (const [notice, key] of [
      [{ kind: "screen", screenId: "home" } as const, "dataLayout.layouts.screenResetDone"],
      [{ kind: "global" } as const, "dataLayout.layouts.globalResetDone"],
      [{ kind: "preferences" } as const, "dataLayout.layouts.preferencesResetDone"],
    ] as const) {
      const onUndo = jest.fn();
      const renderer = render(
        <UndoBanner undoNotice={notice} onUndo={onUndo} busy={false} />,
      );
      try {
        expect(textValues(renderer.root)).toContain(key);
        pressByTestID(renderer.root, "data-layout-undo-button");
        expect(onUndo).toHaveBeenCalledTimes(1);
      } finally {
        act(() => renderer.unmount());
      }
    }

    const busy = render(
      <UndoBanner
        undoNotice={{ kind: "global" }}
        onUndo={jest.fn()}
        busy
      />,
    );
    try {
      const disabledButton = busy.root.findAll(
        (node) =>
          node.props?.testID === "data-layout-undo-button" &&
          node.props?.disabled === true &&
          node.props?.onPress === undefined,
      );
      expect(disabledButton).toHaveLength(1);
    } finally {
      act(() => busy.unmount());
    }
  });
});
