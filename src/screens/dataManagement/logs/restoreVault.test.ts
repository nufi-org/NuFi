import type { VaultPayload } from "../types";
import {
  applyVaultPayload,
  restoreAllVaultBatches,
  restoreVaultBatchById,
} from "./restoreVault";
import type { RestoreWriteState } from "./restoreState";

const mockPrepare = jest.fn();
const mockListBatches = jest.fn();
const mockReadPayload = jest.fn();
const mockRemoveBatch = jest.fn();
const mockRestorePayloadCollection = jest.fn();
const mockRestoreFavorites = jest.fn();
const mockRestoreCustomRecipes = jest.fn();
const mockRestoreWeights = jest.fn();

jest.mock("../raceGuard", () => ({
  prepareForDataMutation: () => mockPrepare(),
}));

jest.mock("../vault", () => ({
  listActiveVaultBatches: (...args: unknown[]) => mockListBatches(...args),
  readVaultBatchPayload: (...args: unknown[]) => mockReadPayload(...args),
  removeVaultBatch: (...args: unknown[]) => mockRemoveBatch(...args),
}));

jest.mock("./restoreCollections", () => ({
  restorePayloadCollection: (...args: unknown[]) =>
    mockRestorePayloadCollection(...args),
  restoreFavorites: (...args: unknown[]) => mockRestoreFavorites(...args),
  restoreCustomRecipes: (...args: unknown[]) => mockRestoreCustomRecipes(...args),
}));

jest.mock("./restoreWeights", () => ({
  restoreWeights: (...args: unknown[]) => mockRestoreWeights(...args),
}));

const mutateState = (
  state: RestoreWriteState,
  { restored = 0, skipped = 0, failed = 0, error }: {
    restored?: number;
    skipped?: number;
    failed?: number;
    error?: string;
  },
) => {
  state.restored += restored;
  state.skipped += skipped;
  state.failed += failed;
  if (error) state.errors.push(error);
};

describe("restoreVault", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("applies scope-specific collection restorers", () => {
    const payload: VaultPayload = {};

    expect(applyVaultPayload(payload, "foodLog")).toEqual({
      restored: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    });
    expect(mockRestorePayloadCollection.mock.calls.map((call) => call[2])).toEqual([
      "meals",
    ]);
    expect(mockRestoreWeights).not.toHaveBeenCalled();

    jest.clearAllMocks();
    applyVaultPayload(payload, "history");
    expect(mockRestorePayloadCollection.mock.calls.map((call) => call[2])).toEqual([
      "meals",
      "foodLogHistory",
    ]);
    expect(mockRestoreWeights).not.toHaveBeenCalled();

    jest.clearAllMocks();
    applyVaultPayload(payload, "weightLog");
    expect(mockRestorePayloadCollection).not.toHaveBeenCalled();
    expect(mockRestoreWeights).toHaveBeenCalledTimes(1);
    expect(mockRestoreFavorites).not.toHaveBeenCalled();

    jest.clearAllMocks();
    applyVaultPayload(payload, "allEntries");
    expect(mockRestorePayloadCollection.mock.calls.map((call) => call[2])).toEqual([
      "meals",
      "waterIntakes",
      "foodLogHistory",
    ]);
    expect(mockRestoreWeights).toHaveBeenCalledTimes(1);
    expect(mockRestoreFavorites).toHaveBeenCalledTimes(1);
    expect(mockRestoreCustomRecipes).toHaveBeenCalledTimes(1);
  });

  it("propagates restorer mutations into the returned state", () => {
    mockRestoreWeights.mockImplementationOnce((_payload, state) =>
      mutateState(state, { restored: 2, skipped: 1, failed: 1, error: "weight_fail" }),
    );
    expect(applyVaultPayload({}, "weightLog")).toEqual({
      restored: 2,
      skipped: 1,
      failed: 1,
      errors: ["weight_fail"],
    });
  });

  it("validates vault batch reads before restoring", () => {
    mockReadPayload.mockReturnValueOnce({ failed: 1, skipped: 0 });
    expect(
      restoreVaultBatchById("b1", 10),
    ).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["vault_payload_invalid"],
    });
    expect(mockPrepare).toHaveBeenCalledTimes(1);

    mockReadPayload.mockReturnValueOnce({ failed: 0, skipped: 1 });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      failed: 0,
      errors: ["vault_batch_not_found"],
    });

    mockReadPayload.mockReturnValueOnce({ failed: 0, skipped: 0 });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      failed: 0,
      errors: ["vault_batch_not_found"],
    });

    mockReadPayload.mockReturnValueOnce({
      failed: 0,
      skipped: 0,
      batch: { id: "b1", scope: "foodLog" },
    });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      failed: 0,
      errors: ["vault_batch_not_found"],
    });

    mockReadPayload.mockReturnValueOnce({
      failed: 0,
      skipped: 0,
      batch: { id: "b1", scope: "foodLog" },
      payload: {},
    });
    mockRemoveBatch.mockReturnValueOnce({ failed: 0 });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 0,
      restored: 0,
      failed: 0,
    });
  });

  it("returns restore failures without removing the batch", () => {
    mockReadPayload.mockReturnValueOnce({
      failed: 0,
      skipped: 0,
      batch: { id: "b1", scope: "allEntries" },
      payload: {},
    });
    mockRestorePayloadCollection.mockImplementationOnce((_payload, state) =>
      mutateState(state, { restored: 3, skipped: 2, failed: 1, error: "write_failed" }),
    );

    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 2,
      restored: 3,
      failed: 1,
      errors: ["write_failed"],
    });
    expect(mockRemoveBatch).not.toHaveBeenCalled();
  });

  it("removes batches after restore and reports removal failures", () => {
    mockReadPayload.mockReturnValue({
      failed: 0,
      skipped: 0,
      batch: { id: "b1", scope: "foodLog" },
      payload: {},
    });
    mockRestorePayloadCollection.mockImplementation((_payload, state) =>
      mutateState(state, { restored: 4, skipped: 1 }),
    );
    mockRemoveBatch.mockReturnValueOnce({ failed: 0 });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      restored: 4,
      failed: 0,
    });
    expect(mockRemoveBatch).toHaveBeenCalledWith("b1");

    mockRemoveBatch.mockReturnValueOnce({ failed: 1, error: "remove_failed" });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      restored: 4,
      failed: 1,
      errors: ["remove_failed"],
    });

    mockRemoveBatch.mockReturnValueOnce({ failed: 1 });
    expect(restoreVaultBatchById("b1", 10)).toEqual({
      deleted: 0,
      skipped: 1,
      restored: 4,
      failed: 1,
      errors: ["vault_batch_remove_failed"],
    });
  });

  it("restores all active batches and sums outcomes", () => {
    mockListBatches.mockReturnValueOnce({
      batches: [],
      failed: 2,
    });
    expect(restoreAllVaultBatches(50)).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 2,
    });

    mockListBatches.mockReturnValueOnce({
      batches: [{ id: "b1" }, { id: "b2" }],
      failed: 0,
    });
    mockReadPayload
      .mockReturnValueOnce({
        failed: 0,
        skipped: 0,
        batch: { id: "b1", scope: "foodLog" },
        payload: {},
      })
      .mockReturnValueOnce({
        failed: 0,
        skipped: 0,
        batch: { id: "b2", scope: "foodLog" },
        payload: {},
      });
    mockRestorePayloadCollection
      .mockImplementationOnce((_payload, state) =>
        mutateState(state, { restored: 2, skipped: 1 }),
      )
      .mockImplementationOnce((_payload, state) =>
        mutateState(state, { restored: 1, skipped: 2, failed: 1, error: "b2_failed" }),
      );
    mockRemoveBatch.mockReturnValue({ failed: 0 });

    expect(restoreAllVaultBatches(50)).toEqual({
      deleted: 0,
      skipped: 3,
      failed: 1,
      restored: 3,
      errors: ["b2_failed"],
    });
  });
});
