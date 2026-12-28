let lockDepth = 0;

export const isLayoutPersistenceLocked = (): boolean => lockDepth > 0;

export const withLayoutPersistenceLock = <T>(operation: () => T): T => {
  lockDepth += 1;
  try {
    return operation();
  } finally {
    lockDepth = Math.max(0, lockDepth - 1);
  }
};
