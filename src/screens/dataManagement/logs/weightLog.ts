import { _queryClient } from "@/src/query/QueryProvider";
import type { User, WeightHistory } from "@/src/query/hooks/userStorage";
import { readLocalUserList, readUser } from "@/src/query/hooks/userStorage";
import Storage from "@/src/storage";
import { formatLocalDayKey, parseValidDate } from "@/src/utils/consumedAt";
import { prepareForDataMutation } from "../raceGuard";
import type {
  DataOperationOutcome,
  StoredWeightHistoryGroup,
  VaultReport,
} from "../types";
import { createOutcome } from "../types";
import { capVaultPayload, writeVaultBatch } from "../vault";
import {
  dayInBounds,
  errorText,
  isVaultWritten,
  normalizeEmail,
  resolveSelectionBounds,
  vaultWriteFailure,
  writeJson,
  type CleanupExecutionOptions,
  type LogSelection,
} from "./shared";

export type WeightLogSelection = LogSelection;

export const weightEntryDay = (entry: WeightHistory): string => {
  const parsed = parseValidDate(entry.createdAt);
  if (parsed) return formatLocalDayKey(parsed);
  return String(entry.createdAt ?? "").slice(0, 10);
};

const weightMatchesBounds = (
  entry: WeightHistory,
  startDay?: string,
  endDay?: string,
): boolean =>
  dayInBounds(weightEntryDay(entry), startDay, endDay);

const addWeightEntriesToGroup = (
  groups: Map<string, Map<string, WeightHistory>>,
  email: string | undefined,
  entries: WeightHistory[] | undefined,
): void => {
  if (!Array.isArray(entries)) return;
  const key = normalizeEmail(email);
  let map = groups.get(key);
  if (!map) {
    map = new Map<string, WeightHistory>();
    groups.set(key, map);
  }
  for (const entry of entries) {
    if (!entry) continue;
    if (typeof entry.id !== "string") continue;
    if (map.has(entry.id)) continue;
    map.set(entry.id, entry);
  }
};

export const collectWeightGroups = (
  user: User | undefined,
  localUsers: User[],
): Map<string, Map<string, WeightHistory>> => {
  const groups = new Map<string, Map<string, WeightHistory>>();
  addWeightEntriesToGroup(groups, user?.email, user?.weightHistory);
  for (const localUser of localUsers) {
    addWeightEntriesToGroup(groups, localUser?.email, localUser?.weightHistory);
  }
  return groups;
};

export interface WeightCleanupPreview {
  entryCount: number;
  dayCount: number;
  days: string[];
  failed: number;
}

export const previewWeightLogCleanup = (
  selection: WeightLogSelection,
): WeightCleanupPreview => {
  const bounds = resolveSelectionBounds(selection);
  if (!bounds.valid) {
    return { entryCount: 0, dayCount: 0, days: [], failed: 1 };
  }
  let user: User | undefined;
  let localUsers: User[] = [];
  let failed = 0;
  try {
    user = readUser();
    localUsers = readLocalUserList();
  } catch {
    failed += 1;
  }
  const entries = new Map<string, WeightHistory>();
  for (const group of collectWeightGroups(user, localUsers).values()) {
    for (const [id, entry] of group) {
      if (!entries.has(id) && weightMatchesBounds(
        entry,
        bounds.startDay,
        bounds.endDay,
      )) {
        entries.set(id, entry);
      }
    }
  }
  const days = Array.from(
    new Set(Array.from(entries.values()).map(weightEntryDay)),
  ).sort((a, b) => a.localeCompare(b));
  return {
    entryCount: entries.size,
    dayCount: days.length,
    days,
    failed,
  };
};

export const writeUpdatedUserStores = (
  nextUser: User | undefined,
  nextLocalUsers: User[] | undefined,
): { failed: number; errors: string[] } => {
  let failed = 0;
  const errors: string[] = [];
  if (nextUser) {
    try {
      Storage.setItem("USER", JSON.stringify(nextUser));
      try {
        _queryClient.setQueryData(["me"], nextUser);
      } catch {
        // Query cache may not be available in isolated unit tests.
      }
    } catch (error) {
      failed += 1;
      errors.push(errorText(error, "user_write_failed"));
    }
  }
  if (nextLocalUsers) {
    const write = writeJson("LOCAL_USERS", nextLocalUsers);
    if (write.failed > 0) {
      failed += write.failed;
      errors.push(write.error ?? "local_users_write_failed");
    }
  }
  return { failed, errors };
};

interface WeightStoreRead {
  user?: User;
  localUsers: User[];
  failed: number;
  errors: string[];
}

const readWeightStoresStrict = (): WeightStoreRead => {
  let user: User | undefined;
  let localUsers: User[] = [];
  let failed = 0;
  const errors: string[] = [];
  try {
    user = readUser();
  } catch (error) {
    failed += 1;
    errors.push(errorText(error, "user_read_failed"));
  }
  try {
    localUsers = readLocalUserList();
  } catch (error) {
    failed += 1;
    errors.push(errorText(error, "local_users_read_failed"));
  }
  return { user, localUsers, failed, errors };
};

const filterMatchingWeights = ({
  groups,
  bounds,
}: {
  groups: Map<string, Map<string, WeightHistory>>;
  bounds: { startDay?: string; endDay?: string };
}): { matchingByEmail: Map<string, Map<string, WeightHistory>>; total: number } => {
  const matchingByEmail = new Map<string, Map<string, WeightHistory>>();
  let total = 0;
  for (const [email, entries] of groups) {
    const matching = new Map<string, WeightHistory>();
    for (const [id, entry] of entries) {
      if (weightMatchesBounds(entry, bounds.startDay, bounds.endDay)) {
        matching.set(id, entry);
        total += 1;
      }
    }
    if (matching.size > 0) matchingByEmail.set(email, matching);
  }
  return { matchingByEmail, total };
};

const toPayloadGroups = (
  matchingByEmail: Map<string, Map<string, WeightHistory>>,
): StoredWeightHistoryGroup[] =>
  Array.from(matchingByEmail.entries()).map(([email, entries]) => ({
    email,
    entries: Array.from(entries.values()),
  }));

interface StagedWeightDeletion {
  ok: true;
  keptGroups: StoredWeightHistoryGroup[];
  skipped: number;
  vaultReport?: VaultReport;
}

type StagedWeightOrFailure =
  | StagedWeightDeletion
  | { ok: false; outcome: DataOperationOutcome };

const stageWeightDeletion = ({
  payloadGroups,
  bounds,
  now,
}: {
  payloadGroups: StoredWeightHistoryGroup[];
  bounds: { startDay?: string; endDay?: string };
  now: number;
}): StagedWeightOrFailure => {
  const capped = capVaultPayload({ weightHistories: payloadGroups });
  const vault = writeVaultBatch({
    scope: "weightLog",
    payload: capped.payload,
    metadata: {
      startDay: bounds.startDay,
      endDay: bounds.endDay,
      labelKey: "dataLayout.vaultScope.weightLog",
      contextTags: ["weightHistories"],
      itemTypes: ["weight"],
    },
    now,
  });
  if (!isVaultWritten(vault.report)) {
    return { ok: false, outcome: vaultWriteFailure(vault.report) };
  }
  return {
    ok: true,
    keptGroups: capped.payload.weightHistories ?? [],
    skipped: capped.skipped,
    vaultReport: vault.report,
  };
};

export const groupWeightIdsByEmail = (
  groups: StoredWeightHistoryGroup[],
): Map<string, Set<string>> => {
  const idsByEmail = new Map<string, Set<string>>();
  for (const group of groups) {
    const email = normalizeEmail(group.email ?? undefined);
    const ids = idsByEmail.get(email) ?? new Set<string>();
    for (const entry of group.entries) ids.add(entry.id);
    idsByEmail.set(email, ids);
  }
  return idsByEmail;
};

export const countGroupedWeightIds = (
  idsByEmail: Map<string, Set<string>>,
): number =>
  Array.from(idsByEmail.values()).reduce((sum, ids) => sum + ids.size, 0);

export const filterUserWeightIds = ({
  candidate,
  idsByEmail,
}: {
  candidate: User;
  idsByEmail: Map<string, Set<string>>;
}): { changed: boolean; next: User } => {
  const ids = idsByEmail.get(normalizeEmail(candidate.email));
  if (!ids || !Array.isArray(candidate.weightHistory)) {
    return { changed: false, next: candidate };
  }
  const remaining = candidate.weightHistory.filter((entry) => !ids.has(entry.id));
  if (remaining.length === candidate.weightHistory.length) {
    return { changed: false, next: candidate };
  }
  return { changed: true, next: { ...candidate, weightHistory: remaining } };
};

export const applyWeightIdRemovalToStores = ({
  user,
  localUsers,
  idsByEmail,
}: {
  user?: User;
  localUsers: User[];
  idsByEmail: Map<string, Set<string>>;
}): { nextUser?: User; localChanged: boolean; nextLocalUsers: User[] } => {
  let nextUser: User | undefined;
  if (user) {
    const filtered = filterUserWeightIds({ candidate: user, idsByEmail });
    if (filtered.changed) nextUser = filtered.next;
  }
  let localChanged = false;
  const nextLocalUsers = localUsers.map((localUser) => {
    const filtered = filterUserWeightIds({ candidate: localUser, idsByEmail });
    if (filtered.changed) localChanged = true;
    return filtered.next;
  });
  return { nextUser, localChanged, nextLocalUsers };
};

const resolveDeletedWeightCount = ({
  failed,
  wroteAny,
  vaultedTotal,
}: {
  failed: number;
  wroteAny: boolean;
  vaultedTotal: number;
}): number => {
  if (failed === 0) return vaultedTotal;
  if (wroteAny) return vaultedTotal;
  return 0;
};

const buildWeightDeleteOutcome = ({
  staged,
  idsByEmail,
  storeRead,
}: {
  staged: StagedWeightDeletion;
  idsByEmail: Map<string, Set<string>>;
  storeRead: WeightStoreRead;
}): DataOperationOutcome => {
  const vaultedTotal = countGroupedWeightIds(idsByEmail);
  const updates = applyWeightIdRemovalToStores({
    user: storeRead.user,
    localUsers: storeRead.localUsers,
    idsByEmail,
  });
  const writes = writeUpdatedUserStores(
    updates.nextUser,
    updates.localChanged ? updates.nextLocalUsers : undefined,
  );
  let wroteAny = false;
  if (updates.nextUser) wroteAny = true;
  if (updates.localChanged) wroteAny = true;
  const deleted = resolveDeletedWeightCount({
    failed: writes.failed,
    wroteAny,
    vaultedTotal,
  });
  return createOutcome({
    deleted,
    skipped: staged.skipped,
    failed: writes.failed,
    vault: staged.vaultReport,
    ...(writes.errors.length ? { errors: writes.errors } : undefined),
  });
};

export const deleteWeightLogSelection = (
  selection: WeightLogSelection,
  options: CleanupExecutionOptions = {},
): DataOperationOutcome => {
  prepareForDataMutation();
  const bounds = resolveSelectionBounds(selection);
  if (!bounds.valid) {
    return createOutcome({ failed: 1, errors: ["invalid_range"] });
  }
  const storeRead = readWeightStoresStrict();
  if (storeRead.failed > 0) {
    return createOutcome({
      failed: storeRead.failed,
      errors: storeRead.errors,
    });
  }
  const filtered = filterMatchingWeights({
    groups: collectWeightGroups(storeRead.user, storeRead.localUsers),
    bounds,
  });
  if (filtered.total === 0) return createOutcome();
  const payloadGroups = toPayloadGroups(filtered.matchingByEmail);
  const staged: StagedWeightOrFailure = options.permanent
    ? { ok: true, keptGroups: payloadGroups, skipped: 0 }
    : stageWeightDeletion({
        payloadGroups,
        bounds,
        now: options.now ?? Date.now(),
      });
  if (!staged.ok) return staged.outcome;
  return buildWeightDeleteOutcome({
    staged,
    idsByEmail: groupWeightIdsByEmail(staged.keptGroups),
    storeRead,
  });
};
