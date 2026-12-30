export type LayoutWriteReason =
  | "CUSTOMIZE_SAVE"
  | "CLEAR_LOGS"
  | "RESET_SCREEN"
  | "FACTORY_RESET";

let lockDepth = 0;
const activeReasons: LayoutWriteReason[] = [];

export const isLayoutPersistenceLocked = (): boolean => lockDepth > 0;

export const getActiveLayoutWriteReason = (): LayoutWriteReason | null =>
  activeReasons[activeReasons.length - 1] ?? null;

export const isLayoutStorageWriteAllowed = (): boolean =>
  !isLayoutPersistenceLocked() && getActiveLayoutWriteReason() !== null;

export const withLayoutWriteGate = <T>(
  reason: LayoutWriteReason,
  operation: () => T,
): T => {
  activeReasons.push(reason);
  try {
    return operation();
  } finally {
    activeReasons.pop();
  }
};

export const withLayoutPersistenceLock = <T>(operation: () => T): T => {
  lockDepth += 1;
  try {
    return operation();
  } finally {
    lockDepth = Math.max(0, lockDepth - 1);
  }
};
