import { _queryClient } from "@/src/query/QueryProvider";
import { cancelQueuedPersist } from "@/src/store/nutritionSystemStore/persistenceAndAudit";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem/liveMealSnapshot";

let activeOperation: string | null = null;

export const isDataOperationInFlight = (): boolean => activeOperation !== null;

export const tryBeginDataOperation = (operationId: string): boolean => {
  if (activeOperation !== null) return false;
  activeOperation = operationId;
  return true;
};

export const endDataOperation = (operationId: string): void => {
  if (activeOperation === operationId) {
    activeOperation = null;
  }
};

export const resetDataOperationLockForTests = (): void => {
  activeOperation = null;
};

export const prepareForDataMutation = (): void => {
  try {
    cancelQueuedPersist();
  } catch {
    // Persistence store may be unavailable in isolated environments.
  }
  clearLiveMealSnapshotCache();
};

const invalidateQuerySafely = async (
  queryKey: readonly string[],
): Promise<void> => {
  try {
    await _queryClient.invalidateQueries({ queryKey });
  } catch {
    // Query client may not be mounted in isolated tests.
  }
};

export const invalidateQueriesAfterMutation = (): void => {
  const queryKeys: readonly (readonly string[])[] = [
    ["meals"],
    ["summary"],
    ["water"],
    ["me"],
    ["food", "preSearch"],
    ["aiRecommendation"],
  ];
  for (const queryKey of queryKeys) {
    void invalidateQuerySafely(queryKey);
  }
};
