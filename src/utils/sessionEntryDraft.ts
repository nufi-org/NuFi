const sessionDrafts = new Map<string, string>();

export const getSessionDraft = (key: string): string =>
  sessionDrafts.get(key) ?? "";

export const setSessionDraft = (key: string, value: string): void => {
  if (value.length === 0) {
    sessionDrafts.delete(key);
    return;
  }
  sessionDrafts.set(key, value);
};

export const clearSessionDrafts = (): void => {
  sessionDrafts.clear();
};
