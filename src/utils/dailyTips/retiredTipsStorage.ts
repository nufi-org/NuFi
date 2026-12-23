import Storage from "@/src/storage";

type Listener = () => void;

const listeners = new Set<Listener>();

const emitChange = () => {
  for (const listener of listeners) {
    listener();
  }
};

export const readRetiredDailyTipIds = (): string[] => {
  try {
    const raw = Storage.getItem("DAILY_TIPS_RETIRED");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
};

export const retireDailyTipId = (tipId: string): string[] => {
  const existing = readRetiredDailyTipIds();
  if (existing.includes(tipId)) {
    return existing;
  }
  const next = [...existing, tipId];
  try {
    Storage.setItem("DAILY_TIPS_RETIRED", JSON.stringify(next));
  } catch {
    // Ignore storage write errors on restricted preview contexts
  }
  emitChange();
  return next;
};

export const clearRetiredDailyTipIds = (): void => {
  try {
    Storage.removeItem("DAILY_TIPS_RETIRED");
  } catch {
    // Ignore storage write errors on restricted preview contexts
  }
  emitChange();
};

export const subscribeRetiredDailyTips = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
