import {
  isShareLayoutValid,
  rebalanceComponents,
  type RebalanceComponent,
  type RebalanceResult,
} from "../rebalance";

const expectValidResult = (result: RebalanceResult) => {
  expect(result.ok).toBe(true);
  expect(result.total_share_pct).toBe(100);
  expect(isShareLayoutValid(result.components)).toBe(true);
};

const makeComponent = (
  component_id: string,
  share_pct: number,
  overrides: Partial<RebalanceComponent> = {},
): RebalanceComponent => ({
  ...overrides,
  component_id,
  share_pct,
  role: overrides.role ?? "main",
  lock_by_default: overrides.lock_by_default ?? false,
  ui_bounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 10, ...overrides.ui_bounds },
  rebalance_policy: {
    rebalance_priority: 2,
    allow_auto_unlock_fallback: false,
    ...overrides.rebalance_policy,
  },
});

describe("rebalanceComponents", () => {
  it("absorbs an edit in higher-priority unlocked components first", () => {
    const components = [
      makeComponent("rice", 60, { rebalance_policy: { rebalance_priority: 1, allow_auto_unlock_fallback: false } }),
      makeComponent("lentils", 30, { rebalance_policy: { rebalance_priority: 2, allow_auto_unlock_fallback: false } }),
      makeComponent("sauce", 10, { rebalance_policy: { rebalance_priority: 3, allow_auto_unlock_fallback: false } }),
    ];
    const result = rebalanceComponents(components, "rice", 70);
    expect(result.components.map((c) => c.share_pct)).toEqual([70, 20, 10]);
    expect(result.adjusted).toEqual([{ component_id: "rice", from_pct: 60, to_pct: 70 }, { component_id: "lentils", from_pct: 30, to_pct: 20 }]);
    expectValidResult(result);
  });

  it("respects ui_bounds and spills to the next priority", () => {
    const components = [
      makeComponent("rice", 50, { rebalance_policy: { rebalance_priority: 1, allow_auto_unlock_fallback: false } }),
      makeComponent("lentils", 30, { ui_bounds: { min_share_pct: 25, max_share_pct: 40, step_grams: 10 }, rebalance_policy: { rebalance_priority: 2, allow_auto_unlock_fallback: false } }),
      makeComponent("sauce", 20, { rebalance_policy: { rebalance_priority: 3, allow_auto_unlock_fallback: false } }),
    ];
    const result = rebalanceComponents(components, "rice", 35);
    expect(result.ok).toBe(true);
    expect(result.components.map((c) => c.share_pct)).toEqual([35, 40, 25]);
    expect(result.total_share_pct).toBe(100);
  });

  it("clamps the edited share to its ui_bounds", () => {
    const components = [
      makeComponent("rice", 50, { ui_bounds: { min_share_pct: 40, max_share_pct: 60, step_grams: 10 } }),
      makeComponent("sauce", 50),
    ];
    const result = rebalanceComponents(components, "rice", 90);
    expect(result.ok).toBe(true);
    expect(result.components[0].share_pct).toBe(60);
    expect(result.components[1].share_pct).toBe(40);
  });

  it("unlocks locked components only when allow_auto_unlock_fallback is true", () => {
    const lockedNoFallback = [
      makeComponent("rice", 50),
      makeComponent("lentils", 50, { lock_by_default: true }),
    ];
    const blocked = rebalanceComponents(lockedNoFallback, "rice", 60);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toBe("insufficient_capacity");
    expect(blocked.components.map((c) => c.share_pct)).toEqual([50, 50]);

    const lockedWithFallback = [
      makeComponent("rice", 50),
      makeComponent("lentils", 50, {
        lock_by_default: true,
        rebalance_policy: { rebalance_priority: 1, allow_auto_unlock_fallback: true },
      }),
    ];
    const unlocked = rebalanceComponents(lockedWithFallback, "rice", 60);
    expect(unlocked.ok).toBe(true);
    expect(unlocked.used_auto_unlock_fallback).toBe(true);
    expect(unlocked.components.map((c) => c.share_pct)).toEqual([60, 40]);
  });

  it("returns clear errors for unknown components and invalid targets", () => {
    const components = [makeComponent("rice", 100)];
    expect(rebalanceComponents(components, "missing", 50).error).toBe("component_not_found");
    expect(rebalanceComponents(components, "rice", Number.NaN).error).toBe("invalid_target");
  });

  it("distributes proportionally within the same priority without rounding drift", () => {
    const components = [
      makeComponent("rice", 34, { rebalance_policy: { rebalance_priority: 1, allow_auto_unlock_fallback: false } }),
      makeComponent("pasta", 33, { rebalance_policy: { rebalance_priority: 2, allow_auto_unlock_fallback: false } }),
      makeComponent("lentils", 33, { rebalance_policy: { rebalance_priority: 2, allow_auto_unlock_fallback: false } }),
    ];
    const result = rebalanceComponents(components, "rice", 40);
    expect(result.ok).toBe(true);
    expect(result.components[1].share_pct + result.components[2].share_pct).toBe(60);
    expectValidResult(result);
  });
});
