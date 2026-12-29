import type { User, WeightHistory } from "@/src/query/hooks/userStorage";
import { readLocalUserList, readUser } from "@/src/query/hooks/userStorage";
import type { StoredWeightHistoryGroup, VaultPayload } from "../types";
import { errorText, normalizeEmail } from "./shared";
import {
  recordRestoreFailure,
  type RestoreWriteState,
} from "./restoreState";
import { writeUpdatedUserStores } from "./weightLog";

interface RestoreWeightsContext {
  state: RestoreWriteState;
  user?: User;
  nextUser?: User;
  localUsers: User[];
  nextLocalUsers: User[];
  localChanged: boolean;
  localIndexes: Map<string, number>;
  userEmail: string;
}

const readUserSafely = (state: RestoreWriteState): User | undefined => {
  try {
    return readUser();
  } catch (error) {
    recordRestoreFailure(state, 1, errorText(error, "user_read_failed"));
    return undefined;
  }
};

const readLocalUsersSafely = (state: RestoreWriteState): User[] => {
  try {
    return readLocalUserList();
  } catch (error) {
    recordRestoreFailure(
      state,
      1,
      errorText(error, "local_users_read_failed"),
    );
    return [];
  }
};

const readRestoreWeightSources = (
  state: RestoreWriteState,
): { user?: User; localUsers: User[] } => ({
  user: readUserSafely(state),
  localUsers: readLocalUsersSafely(state),
});

const buildLocalEmailIndexes = (
  localUsers: User[],
): Map<string, number> => {
  const indexes = new Map<string, number>();
  localUsers.forEach((localUser, index) => {
    const email = normalizeEmail(localUser.email);
    if (!indexes.has(email)) indexes.set(email, index);
  });
  return indexes;
};

const collectRestoreExistingIds = (
  targetUser: User | undefined,
  targetLocal: User | undefined,
): Set<string> => {
  const entries = [
    ...(targetUser?.weightHistory ?? []),
    ...(targetLocal?.weightHistory ?? []),
  ];
  return new Set(entries.map((entry) => entry.id));
};

const collectWeightAdditions = ({
  entries,
  existingIds,
  state,
}: {
  entries: WeightHistory[];
  existingIds: Set<string>;
  state: RestoreWriteState;
}): WeightHistory[] => {
  const additions: WeightHistory[] = [];
  for (const entry of entries) {
    if (!entry) continue;
    if (typeof entry.id !== "string") continue;
    if (existingIds.has(entry.id)) {
      state.skipped += 1;
      continue;
    }
    existingIds.add(entry.id);
    additions.push(entry);
  }
  return additions;
};

const appendWeights = (user: User, additions: WeightHistory[]): User => ({
  ...user,
  weightHistory: [...(user.weightHistory ?? []), ...additions],
});

const applyWeightAdditionsToTargets = ({
  ctx,
  targetUser,
  targetLocal,
  localIndex,
  additions,
}: {
  ctx: RestoreWeightsContext;
  targetUser?: User;
  targetLocal?: User;
  localIndex?: number;
  additions: WeightHistory[];
}): boolean => {
  let applied = false;
  if (targetUser) {
    const updated = appendWeights(targetUser, additions);
    ctx.nextUser = updated;
    if (ctx.user) ctx.user = updated;
    applied = true;
  }
  if (targetLocal && localIndex !== undefined) {
    ctx.nextLocalUsers[localIndex] = appendWeights(targetLocal, additions);
    ctx.localChanged = true;
    applied = true;
  }
  return applied;
};

const applyRestoreWeightGroup = (
  ctx: RestoreWeightsContext,
  group: StoredWeightHistoryGroup,
): void => {
  const email = normalizeEmail(group.email ?? undefined);
  const targetUser = ctx.user && ctx.userEmail === email ? ctx.user : undefined;
  const localIndex = ctx.localIndexes.get(email);
  const targetLocal =
    localIndex !== undefined ? ctx.localUsers[localIndex] : undefined;
  const existingIds = collectRestoreExistingIds(targetUser, targetLocal);
  const additions = collectWeightAdditions({
    entries: group.entries,
    existingIds,
    state: ctx.state,
  });
  if (additions.length === 0) return;
  const applied = applyWeightAdditionsToTargets({
    ctx,
    targetUser,
    targetLocal,
    localIndex,
    additions,
  });
  if (applied) {
    ctx.state.restored += additions.length;
  } else {
    ctx.state.skipped += additions.length;
  }
};

const commitRestoredWeights = (ctx: RestoreWeightsContext): void => {
  const localUsers = ctx.localChanged ? ctx.nextLocalUsers : undefined;
  const writes = writeUpdatedUserStores(ctx.nextUser, localUsers);
  recordWeightWriteFailure(ctx.state, writes);
};

const recordWeightWriteFailure = (
  state: RestoreWriteState,
  writes: { failed: number; errors: string[] },
): void => {
  if (writes.failed <= 0) return;
  state.failed += writes.failed;
  state.errors.push(...writes.errors);
};

export const restoreWeights = (
  payload: VaultPayload,
  state: RestoreWriteState,
): void => {
  if (!payload.weightHistories?.length) return;
  const { user, localUsers } = readRestoreWeightSources(state);
  const ctx: RestoreWeightsContext = {
    state,
    user,
    localUsers,
    nextLocalUsers: [...localUsers],
    localChanged: false,
    localIndexes: buildLocalEmailIndexes(localUsers),
    userEmail: normalizeEmail(user?.email),
  };
  for (const group of payload.weightHistories) {
    applyRestoreWeightGroup(ctx, group);
  }
  commitRestoredWeights(ctx);
};
