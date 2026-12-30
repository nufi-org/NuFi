import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { _queryClient } from "@/src/query/QueryProvider";
import { cancelQueuedPersist } from "@/src/store/nutritionSystemStore/persistenceAndAudit";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";
import { useDataLayoutDialogs } from "../dataLayout/useDataLayoutDialogs";
import {
  endDataOperation,
  invalidateQueriesAfterMutation,
  isDataOperationInFlight,
  prepareForDataMutation,
  resetDataOperationLockForTests,
  tryBeginDataOperation,
} from "../raceGuard";

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: { invalidateQueries: jest.fn(async () => undefined) },
}));

jest.mock("@/src/store/nutritionSystemStore/persistenceAndAudit", () => ({
  cancelQueuedPersist: jest.fn(),
}));

jest.mock("@/src/utils/nutritionSystem/liveMealSnapshot", () => ({
  clearLiveMealSnapshotCache: jest.fn(),
}));

const renderDialogs = () => {
  const setDialog = jest.fn();
  let latest!: ReturnType<typeof useDataLayoutDialogs>;
  const Harness = () => {
    latest = useDataLayoutDialogs(setDialog);
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    setDialog,
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("useDataLayoutDialogs", () => {
  it("opens each dialog state and closes back to null", () => {
    const harness = renderDialogs();
    try {
      const d = harness.current;
      d.openScreenReset({ id: "home", titleKey: "home.HEADER_TITLE" });
      d.openGlobalReset();
      d.openPreferencesReset();
      d.openFoodLog();
      d.openHistory();
      d.openWeightLog();
      d.openLab();
      d.openVault();
      d.openPurgeVault();
      d.openAllEntries();
      d.openFactoryReset();
      d.closeDialog();

      expect(harness.setDialog.mock.calls).toEqual([
        [{ kind: "screenLayout", screenId: "home", titleKey: "home.HEADER_TITLE" }],
        [{ kind: "globalLayout" }],
        [{ kind: "preferences" }],
        [{ kind: "foodLog" }],
        [{ kind: "history" }],
        [{ kind: "weightLog" }],
        [{ kind: "lab" }],
        [{ kind: "vault" }],
        [{ kind: "purgeVault" }],
        [{ kind: "allEntries" }],
        [{ kind: "factory" }],
        [null],
      ]);
    } finally {
      harness.unmount();
    }
  });
});

describe("data operation race guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetDataOperationLockForTests();
  });

  afterEach(() => {
    resetDataOperationLockForTests();
  });

  it("allows only one active operation and releases only by its owner", () => {
    expect(isDataOperationInFlight()).toBe(false);
    expect(tryBeginDataOperation("first")).toBe(true);
    expect(isDataOperationInFlight()).toBe(true);
    expect(tryBeginDataOperation("second")).toBe(false);

    endDataOperation("second");
    expect(isDataOperationInFlight()).toBe(true);
    endDataOperation("first");
    expect(isDataOperationInFlight()).toBe(false);
    endDataOperation("first");
    expect(isDataOperationInFlight()).toBe(false);
  });

  it("prepares mutations even when queued persistence cancellation fails", () => {
    jest.mocked(cancelQueuedPersist).mockImplementationOnce(() => {
      throw new Error("persistence unavailable");
    });
    expect(() => prepareForDataMutation()).not.toThrow();
    expect(clearLiveMealSnapshotCache).toHaveBeenCalledTimes(1);

    prepareForDataMutation();
    expect(cancelQueuedPersist).toHaveBeenCalledTimes(2);
    expect(clearLiveMealSnapshotCache).toHaveBeenCalledTimes(2);
  });

  it("invalidates all query domains and swallows query client failures", async () => {
    invalidateQueriesAfterMutation();
    await Promise.resolve();
    expect(_queryClient.invalidateQueries).toHaveBeenCalledTimes(6);
    expect(
      jest.mocked(_queryClient.invalidateQueries).mock.calls.map(
        ([arg]) => (arg as { queryKey: string[] }).queryKey,
      ),
    ).toEqual([
      ["meals"],
      ["summary"],
      ["water"],
      ["me"],
      ["food", "preSearch"],
      ["aiRecommendation"],
    ]);

    jest
      .mocked(_queryClient.invalidateQueries)
      .mockRejectedValue(new Error("query client unmounted"));
    expect(() => invalidateQueriesAfterMutation()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(_queryClient.invalidateQueries).toHaveBeenCalledTimes(12);
  });
});
