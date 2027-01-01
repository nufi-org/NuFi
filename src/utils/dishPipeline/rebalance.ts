/**
 * Deterministic share rebalancing for the flat editable dish component layer.
 * Respects ui_bounds, lock_by_default, and rebalance_policy from schema v2.2.
 */

export interface RebalanceBounds {
  min_share_pct: number;
  max_share_pct: number;
  step_grams: number;
}

export interface RebalancePolicy {
  rebalance_priority: number;
  allow_auto_unlock_fallback: boolean;
}

export interface RebalanceComponent {
  component_id: string;
  share_pct: number;
  role: "main" | "seasoning_or_fat";
  lock_by_default: boolean;
  ui_bounds: RebalanceBounds;
  rebalance_policy: RebalancePolicy;
}

export type RebalanceError =
  | "component_not_found"
  | "invalid_target"
  | "insufficient_capacity";

export interface RebalanceAdjustment {
  component_id: string;
  from_pct: number;
  to_pct: number;
}

export interface RebalanceResult {
  ok: boolean;
  components: RebalanceComponent[];
  adjusted: RebalanceAdjustment[];
  used_auto_unlock_fallback: boolean;
  error: RebalanceError | null;
  total_share_pct: number;
}

const TOTAL_CENTS = 10_000;
const toCents = (value: number) => Math.round(value * 100);
const fromCents = (cents: number) => cents / 100;

interface Slot {
  index: number;
  component: RebalanceComponent;
  cents: number;
  minCents: number;
  maxCents: number;
}

const cloneComponents = (components: RebalanceComponent[]): RebalanceComponent[] =>
  components.map((component) => ({
    ...component,
    ui_bounds: { ...component.ui_bounds },
    rebalance_policy: { ...component.rebalance_policy },
  }));

const fail = (
  components: RebalanceComponent[],
  error: RebalanceError,
  unfinished: number,
): RebalanceResult => ({
  ok: false,
  components: cloneComponents(components),
  adjusted: [],
  used_auto_unlock_fallback: false,
  error,
  total_share_pct: unfinished === 0 ? 100 : fromCents(unfinished),
});

function distributeGroup(slots: Slot[], deltaCents: number): number {
  const direction = deltaCents > 0 ? 1 : -1;
  const need = Math.abs(deltaCents);
  const capacities = slots.map((slot) =>
    direction > 0 ? slot.maxCents - slot.cents : slot.cents - slot.minCents,
  );
  const totalCapacity = capacities.reduce((sum, cap) => sum + cap, 0);
  if (totalCapacity <= 0) return 0;
  if (totalCapacity <= need) {
    slots.forEach((slot, index) => {
      slot.cents += direction * capacities[index];
    });
    return totalCapacity;
  }
  const raw = capacities.map((cap) => (need * cap) / totalCapacity);
  const floors = raw.map((value) => Math.floor(value));
  let assigned = floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, remainder: value - floors[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let cursor = 0; assigned < need; cursor += 1) {
    const target = order[cursor % order.length].index;
    if (floors[target] < capacities[target]) {
      floors[target] += 1;
      assigned += 1;
    }
  }
  slots.forEach((slot, index) => {
    slot.cents += direction * floors[index];
  });
  return need;
}

function slotsByPriority(slots: Slot[]): Slot[][] {
  const groups = new Map<number, Slot[]>();
  for (const slot of slots) {
    const priority = slot.component.rebalance_policy.rebalance_priority;
    const bucket = groups.get(priority) ?? [];
    bucket.push(slot);
    groups.set(priority, bucket);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, bucket]) =>
      bucket.sort(
        (a, b) =>
          b.cents - a.cents ||
          a.component.component_id.localeCompare(b.component.component_id),
      ),
    );
}

function applyDelta(slots: Slot[], deltaCents: number): number {
  let remaining = deltaCents;
  for (const group of slotsByPriority(slots)) {
    if (remaining === 0) break;
    const moved = distributeGroup(group, remaining);
    remaining -= remaining > 0 ? moved : -moved;
  }
  return remaining;
}

/**
 * Rebalance all components after editing one component's share_pct.
 * Unlocked components absorb first by priority, then optional auto-unlock fallbacks.
 * Returns the original values unchanged when the target is impossible.
 */
const buildSlots = (components: RebalanceComponent[]): Slot[] =>
  components.map((component, index) => ({
    index,
    component,
    cents: toCents(component.share_pct),
    minCents: Math.ceil(component.ui_bounds.min_share_pct * 100),
    maxCents: Math.floor(component.ui_bounds.max_share_pct * 100),
  }));

const canAutoUnlock = (slot: Slot): boolean =>
  slot.component.lock_by_default &&
  slot.component.rebalance_policy.allow_auto_unlock_fallback;

const applyAutoUnlockFallback = ({
  others,
  delta,
}: {
  others: Slot[];
  delta: number;
}): { delta: number; usedAutoUnlock: boolean } => {
  const fallback = others.filter(canAutoUnlock);
  if (fallback.length === 0) return { delta, usedAutoUnlock: false };
  const remaining = applyDelta(fallback, delta);
  return { delta: remaining, usedAutoUnlock: remaining !== delta };
};

const collectAdjustments = ({
  slots,
  result,
}: {
  slots: Slot[];
  result: RebalanceComponent[];
}): RebalanceAdjustment[] => {
  const adjusted: RebalanceAdjustment[] = [];
  for (const slot of slots) {
    const nextPct = fromCents(slot.cents);
    if (nextPct === slot.component.share_pct) continue;
    adjusted.push({
      component_id: slot.component.component_id,
      from_pct: slot.component.share_pct,
      to_pct: nextPct,
    });
    result[slot.index].share_pct = nextPct;
  }
  return adjusted;
};

/**
 * Rebalance all components after editing one component's share_pct.
 * Unlocked components absorb first by priority, then optional auto-unlock fallbacks.
 * Returns the original values unchanged when the target is impossible.
 */
export function rebalanceComponents(
  components: RebalanceComponent[],
  editedComponentId: string,
  nextSharePct: number,
): RebalanceResult {
  const editedIndex = components.findIndex(
    (component) => component.component_id === editedComponentId,
  );
  if (editedIndex === -1) return fail(components, "component_not_found", -1);
  if (!Number.isFinite(nextSharePct)) return fail(components, "invalid_target", -1);

  const slots = buildSlots(components);
  const edited = slots[editedIndex];
  const targetCents = Math.min(
    edited.maxCents,
    Math.max(edited.minCents, toCents(nextSharePct)),
  );
  edited.cents = targetCents;

  const others = slots.filter((slot) => slot.index !== editedIndex);
  const othersTotal = others.reduce((sum, slot) => sum + slot.cents, 0);
  const unlocked = others.filter((slot) => !slot.component.lock_by_default);
  const afterUnlocked = applyDelta(
    unlocked,
    TOTAL_CENTS - targetCents - othersTotal,
  );
  const { delta, usedAutoUnlock } = applyAutoUnlockFallback({
    others,
    delta: afterUnlocked,
  });
  if (delta !== 0) return fail(components, "insufficient_capacity", delta);

  const result = cloneComponents(components);
  const adjusted = collectAdjustments({ slots, result });
  return {
    ok: true,
    components: result,
    adjusted,
    used_auto_unlock_fallback: usedAutoUnlock,
    error: null,
    total_share_pct: fromCents(slots.reduce((sum, slot) => sum + slot.cents, 0)),
  };
}

/** Validate that shares sum to 100.0 and stay within ui_bounds. */
export function isShareLayoutValid(components: RebalanceComponent[]): boolean {
  let total = 0;
  for (const component of components) {
    if (!Number.isFinite(component.share_pct)) return false;
    if (component.share_pct < component.ui_bounds.min_share_pct) return false;
    if (component.share_pct > component.ui_bounds.max_share_pct) return false;
    total += component.share_pct;
  }
  return Math.abs(total - 100) < 0.005;
}
