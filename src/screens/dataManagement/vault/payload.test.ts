import type { VaultPayload } from "../types";
import {
  capVaultPayload,
  countVaultPayloadEntries,
  deriveVaultContextTags,
} from "./payload";

const meal = (id: string) => ({ id }) as never;
const water = (id: string) => ({ id, createdAt: "2026-01-01", ml: 250 }) as never;
const history = (id: string) =>
  ({ foodId: id, timestamp: "2026-01-01", mealOrder: 0 }) as never;
const weight = (id: string) => ({
  id,
  createdAt: "2026-01-01T00:00:00.000Z",
  oldWeight: 80,
  newWeight: 79.5,
});
const favorite = (id: string) => ({ id }) as never;
const recipe = (id: string) => ({ id }) as never;

describe("vault payload helpers", () => {
  it("counts entries across every payload collection", () => {
    const payload: VaultPayload = {
      meals: [meal("m1"), meal("m2")],
      waterIntakes: [water("w1")],
      foodLogHistory: [history("h1"), history("h2"), history("h3")],
      weightHistories: [
        { email: "a@example.com", entries: [weight("w1"), weight("w2")] },
        { email: "b@example.com", entries: [weight("w3")] },
      ],
      favorites: [favorite("f1")],
      customRecipes: [recipe("r1")],
    };
    expect(countVaultPayloadEntries(payload)).toBe(11);
    expect(countVaultPayloadEntries({})).toBe(0);
  });

  it("derives context tags only for non-empty collections", () => {
    const payload: VaultPayload = {
      meals: [meal("m1")],
      waterIntakes: [],
      foodLogHistory: [history("h1")],
      weightHistories: [
        { email: "a@example.com", entries: [] },
        { email: "b@example.com", entries: [weight("w1")] },
      ],
      favorites: [favorite("f1")],
      customRecipes: [],
    };
    expect(deriveVaultContextTags(payload)).toEqual([
      "meals",
      "foodLogHistory",
      "weightHistories",
      "favorites",
    ]);
    expect(deriveVaultContextTags({ weightHistories: [{ email: null, entries: [] }] })).toEqual([]);
  });

  it("returns the payload unchanged when within the entry budget", () => {
    const payload: VaultPayload = { meals: [meal("m1")] };
    expect(capVaultPayload(payload, 5)).toEqual({
      payload,
      kept: 1,
      skipped: 0,
    });
  });

  it("keeps entries round-robin across collections and reports skipped", () => {
    const payload: VaultPayload = {
      meals: [meal("m1"), meal("m2"), meal("m3")],
      waterIntakes: [water("w1"), water("w2")],
      weightHistories: [
        { email: "a@example.com", entries: [weight("wt1"), weight("wt2")] },
        { email: "b@example.com", entries: [weight("wt3")] },
      ],
      favorites: [favorite("f1")],
    };
    const result = capVaultPayload(payload, 5);

    expect(result.kept).toBe(5);
    expect(result.skipped).toBe(4);
    expect(result.payload.meals).toHaveLength(2);
    expect(result.payload.waterIntakes).toHaveLength(1);
    expect(result.payload.foodLogHistory).toBeUndefined();
    expect(result.payload.weightHistories).toEqual([
      { email: "a@example.com", entries: [weight("wt1")] },
    ]);
    expect(result.payload.favorites).toHaveLength(1);
  });

  it("supports a zero budget and preserves group shape for capped weights", () => {
    const payload: VaultPayload = {
      weightHistories: [
        { email: "a@example.com", entries: [weight("wt1"), weight("wt2")] },
      ],
    };
    const result = capVaultPayload(payload, 1);
    expect(result.kept).toBe(1);
    expect(result.payload.weightHistories).toEqual([
      { email: "a@example.com", entries: [weight("wt1")] },
    ]);
    expect(capVaultPayload(payload, 0)).toMatchObject({ kept: 0, skipped: 2 });
  });

  it("skips undefined collection arrays during capping", () => {
    const payload: VaultPayload = { meals: [meal("m1"), meal("m2")] };
    const result = capVaultPayload(payload, 1);
    expect(result.payload).toEqual({ meals: [meal("m1")] });
    expect(result.kept).toBe(1);
  });
});
