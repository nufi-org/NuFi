import type {
  StoredWeightHistoryGroup,
  VaultContextTag,
  VaultPayload,
} from "../types";
import { MAX_VAULT_ENTRIES_PER_BATCH } from "./constants";

export const countVaultPayloadEntries = (payload: VaultPayload): number =>
  (payload.meals?.length ?? 0) +
  (payload.waterIntakes?.length ?? 0) +
  (payload.foodLogHistory?.length ?? 0) +
  (payload.weightHistories?.reduce(
    (sum, group) => sum + group.entries.length,
    0,
  ) ?? 0) +
  (payload.favorites?.length ?? 0) +
  (payload.customRecipes?.length ?? 0);

const TAG_RULES: {
  tag: VaultContextTag;
  has: (payload: VaultPayload) => boolean;
}[] = [
  { tag: "meals", has: (payload) => Boolean(payload.meals?.length) },
  {
    tag: "waterIntakes",
    has: (payload) => Boolean(payload.waterIntakes?.length),
  },
  {
    tag: "foodLogHistory",
    has: (payload) => Boolean(payload.foodLogHistory?.length),
  },
  {
    tag: "weightHistories",
    has: (payload) =>
      Boolean(payload.weightHistories?.some((group) => group.entries.length > 0)),
  },
  { tag: "favorites", has: (payload) => Boolean(payload.favorites?.length) },
  {
    tag: "customRecipes",
    has: (payload) => Boolean(payload.customRecipes?.length),
  },
];

export const deriveVaultContextTags = (payload: VaultPayload): string[] =>
  TAG_RULES.filter((rule) => rule.has(payload)).map((rule) => rule.tag);

type CapArrayKey =
  | "meals"
  | "waterIntakes"
  | "foodLogHistory"
  | "favorites"
  | "customRecipes";

const CAP_ARRAY_KEYS: CapArrayKey[] = [
  "meals",
  "waterIntakes",
  "foodLogHistory",
  "favorites",
  "customRecipes",
];

const roundRobinKeys: (keyof VaultPayload)[] = [
  "meals",
  "waterIntakes",
  "foodLogHistory",
  "weightHistories",
  "favorites",
  "customRecipes",
];

interface CapState {
  next: VaultPayload;
  cursors: Map<string, number>;
  weightCursors: Map<number, number>;
  kept: number;
  maxEntries: number;
}

const initCapTargets = (payload: VaultPayload): VaultPayload => {
  const next: VaultPayload = {};
  const record = next as Record<string, unknown>;
  for (const key of CAP_ARRAY_KEYS) {
    if (payload[key]) record[key] = [];
  }
  if (payload.weightHistories) next.weightHistories = [];
  return next;
};

const appendCapArrayEntry = (
  state: CapState,
  key: CapArrayKey,
  entries: unknown[] | undefined,
): boolean => {
  if (!entries) return false;
  const cursor = state.cursors.get(key) ?? 0;
  if (cursor >= entries.length) return false;
  const target = (state.next as Record<string, unknown>)[key] as
    | unknown[]
    | undefined;
  if (!target) return false;
  target.push(entries[cursor]);
  state.cursors.set(key, cursor + 1);
  state.kept += 1;
  return true;
};

const appendCapWeightEntry = (
  state: CapState,
  groups: StoredWeightHistoryGroup[] | undefined,
): boolean => {
  if (!groups) return false;
  const targets = state.next.weightHistories!;
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index]!;
    const cursor = state.weightCursors.get(index) ?? 0;
    if (cursor >= group.entries.length) continue;
    let target = targets.find((candidate) => candidate.email === group.email);
    if (!target) {
      target = { email: group.email, entries: [] };
      targets.push(target);
    }
    target.entries.push(group.entries[cursor]!);
    state.weightCursors.set(index, cursor + 1);
    state.kept += 1;
    return true;
  }
  return false;
};

const advanceCapRound = (state: CapState, payload: VaultPayload): boolean => {
  let progressed = false;
  for (const key of roundRobinKeys) {
    if (state.kept >= state.maxEntries) break;
    const added =
      key === "weightHistories"
        ? appendCapWeightEntry(state, payload.weightHistories)
        : appendCapArrayEntry(
            state,
            key,
            payload[key as CapArrayKey] as unknown[] | undefined,
          );
    if (added) progressed = true;
  }
  return progressed;
};

export const capVaultPayload = (
  payload: VaultPayload,
  maxEntries: number = MAX_VAULT_ENTRIES_PER_BATCH,
): { payload: VaultPayload; kept: number; skipped: number } => {
  const total = countVaultPayloadEntries(payload);
  if (total <= maxEntries) {
    return { payload, kept: total, skipped: 0 };
  }
  const state: CapState = {
    next: initCapTargets(payload),
    cursors: new Map<string, number>(),
    weightCursors: new Map<number, number>(),
    kept: 0,
    maxEntries,
  };
  let progressed = true;
  while (state.kept < maxEntries && progressed) {
    progressed = advanceCapRound(state, payload);
  }
  return { payload: state.next, kept: state.kept, skipped: total - state.kept };
};
