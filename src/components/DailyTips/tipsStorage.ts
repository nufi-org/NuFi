import {
  resolveTipIndexOnAppEntry,
  type DailyTipRotationState,
} from "@/src/utils/dailyTips";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import {
  createVersionedStorageAdapter,
  type StorageWriteResult,
  type VersionedEnvelope,
} from "@/src/components/shared/versionedStorage";
import { IdempotencyLedger } from "@/src/components/shared/asyncGuards";

type DoneMap = Record<string, string[]>;
type RotationMap = Record<string, DailyTipRotationState>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isDoneMap = (value: unknown): value is DoneMap => {
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    (entry) =>
      Array.isArray(entry) && entry.every((item) => typeof item === "string"),
  );
};

const migrateLegacyDoneMap = (raw: unknown): DoneMap | null => {
  if (!isRecord(raw)) return null;
  const migrated: DoneMap = {};
  Object.entries(raw).forEach(([date, value]) => {
    if (Array.isArray(value)) {
      migrated[date] = value.filter((item): item is string => typeof item === "string");
    }
  });
  return migrated;
};

const isRotationEntry = (value: unknown): value is DailyTipRotationState =>
  isRecord(value) &&
  typeof value.index === "number" &&
  Number.isFinite(value.index);

const isRotationMap = (value: unknown): value is RotationMap => {
  if (!isRecord(value)) return false;
  return Object.values(value).every(isRotationEntry);
};

const migrateLegacyRotationMap = (raw: unknown): RotationMap | null => {
  if (!isRecord(raw)) return null;
  const migrated: RotationMap = {};
  Object.entries(raw).forEach(([date, entry]) => {
    if (isRotationEntry(entry)) {
      migrated[date] = { index: entry.index, userMoved: Boolean(entry.userMoved) };
    }
  });
  return migrated;
};

export const doneStorage = createVersionedStorageAdapter<DoneMap>({
  key: "DAILY_TIPS_DONE",
  quarantineKey: "DAILY_TIPS_DONE_QUARANTINE",
  schemaVersion: 1,
  migrationsEnabled: () => getFeatureFlag("dailyTipsMigrationsEnabled"),
  validate: isDoneMap,
  migrateLegacy: migrateLegacyDoneMap,
  empty: () => ({}),
});

export const rotationStorage = createVersionedStorageAdapter<RotationMap>({
  key: "DAILY_TIPS_ROTATION",
  quarantineKey: "DAILY_TIPS_ROTATION_QUARANTINE",
  schemaVersion: 1,
  migrationsEnabled: () => getFeatureFlag("dailyTipsMigrationsEnabled"),
  validate: isRotationMap,
  migrateLegacy: migrateLegacyRotationMap,
  empty: () => ({}),
});

export const readDoneIds = ({ date }: { date: string }): string[] => {
  const list = doneStorage.read().data[date];
  return Array.isArray(list) ? list : [];
};

export const writeDoneIds = ({
  date,
  ids,
}: {
  date: string;
  ids: string[];
}): StorageWriteResult<DoneMap> =>
  doneStorage.update((current) => ({ ...current, [date]: ids }));

export const readRotationState = ({
  date,
}: {
  date: string;
}): DailyTipRotationState | null => {
  const entry = rotationStorage.read().data[date];
  if (!entry) return null;
  return { index: entry.index, userMoved: Boolean(entry.userMoved) };
};

export const writeRotationState = ({
  date,
  state,
}: {
  date: string;
  state: DailyTipRotationState;
}): StorageWriteResult<RotationMap> =>
  rotationStorage.update((current) => ({ ...current, [date]: state }));

export const subscribeTipsSync = ({
  date,
  callbacks,
}: {
  date: string;
  callbacks: {
    onDoneSync: (ids: string[], version: number) => void;
    onRotationSync: (state: DailyTipRotationState, version: number) => void;
  };
}): (() => void) => {
  const unsubDone = doneStorage.subscribeStorageEvents(
    (env: VersionedEnvelope<DoneMap>) => {
      const ids = env.data[date];
      if (Array.isArray(ids)) callbacks.onDoneSync(ids, env.version);
    },
  );
  const unsubRot = rotationStorage.subscribeStorageEvents(
    (env: VersionedEnvelope<RotationMap>) => {
      const state = env.data[date];
      if (state) {
        callbacks.onRotationSync(
          { index: state.index, userMoved: Boolean(state.userMoved) },
          env.version,
        );
      }
    },
  );
  return () => {
    unsubDone();
    unsubRot();
  };
};

// Module-level cache prevents React Strict Mode double-mounting from advancing
// twice in the same app session, while resetting on app restart or reload.
const resolvedColdEntryByDate = new Map<string, DailyTipRotationState>();

export const getColdEntryForDate = ({
  date,
}: {
  date: string;
}): DailyTipRotationState | undefined => resolvedColdEntryByDate.get(date);

export const setColdEntryForDate = ({
  date,
  state,
}: {
  date: string;
  state: DailyTipRotationState;
}): void => {
  resolvedColdEntryByDate.set(date, state);
};

export const resolveColdEntryForSession = ({
  date,
  totalTips,
}: {
  date: string;
  totalTips: number;
}): DailyTipRotationState => {
  const cached = resolvedColdEntryByDate.get(date);
  if (cached) return cached;
  const stored = readRotationState({ date });
  const { nextState } = resolveTipIndexOnAppEntry(stored, totalTips);
  resolvedColdEntryByDate.set(date, nextState);
  return nextState;
};

export const resetColdEntryCacheForTests = (): void => {
  resolvedColdEntryByDate.clear();
};

export const tipActionLedger = new IdempotencyLedger(1_500);
