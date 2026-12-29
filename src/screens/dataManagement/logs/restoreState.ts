export interface RestoreWriteState {
  restored: number;
  skipped: number;
  failed: number;
  errors: string[];
}

export const createRestoreState = (): RestoreWriteState => ({
  restored: 0,
  skipped: 0,
  failed: 0,
  errors: [],
});

export const recordRestoreFailure = (
  state: RestoreWriteState,
  failed: number,
  error: string,
): void => {
  state.failed += failed;
  state.errors.push(error);
};
