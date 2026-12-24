import Storage from "@/src/storage";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import {
  getOrCreateDayLog,
  normalizeOptionalSingle,
  normalizeSitePair,
  parseNum,
  readAppUsageSignalsFromStorage,
  readSeedFromAppStorage,
} from "../storageSignals";

describe("storageSignals characterization", () => {
  const storageMap = new Map<string, string>();
  let getItemSpy: jest.SpyInstance;

  beforeEach(() => {
    storageMap.clear();
    getItemSpy = jest
      .spyOn(Storage, "getItem")
      .mockImplementation((key: string) => storageMap.get(key));
  });

  afterEach(() => {
    getItemSpy.mockRestore();
  });

  it("normalizes numbers, site pairs, and optional single readings safely", () => {
    expect(parseNum(undefined)).toBeUndefined();
    expect(parseNum("")).toBeUndefined();
    expect(parseNum("0")).toBeUndefined();
    expect(parseNum("-5")).toBeUndefined();
    expect(parseNum("abc")).toBeUndefined();
    expect(parseNum("42.5")).toBe(42.5);

    expect(normalizeSitePair([10, 20, 30])).toEqual([20, null]);
    expect(normalizeSitePair([10, 0, 20, 30])).toEqual([20, null]);
    expect(normalizeSitePair([10, Number.NaN])).toEqual([10, null]);
    expect(normalizeSitePair(18.5)).toEqual([18.5, null]);
    expect(normalizeSitePair(-3)).toEqual([null, null]);
    expect(normalizeSitePair("invalid")).toEqual([null, null]);

    expect(normalizeOptionalSingle(15)).toBe(15);
    expect(normalizeOptionalSingle([10, 20])).toBe(15);
    expect(normalizeOptionalSingle(0)).toBeNull();
    expect(normalizeOptionalSingle(-2)).toBeNull();
    expect(normalizeOptionalSingle(null)).toBeNull();
  });

  it("creates and reuses day logs idempotently", () => {
    const map = new Map();
    const first = getOrCreateDayLog(map, "2026-12-24");
    first.calories = 500;
    const second = getOrCreateDayLog(map, "2026-12-24");
    expect(second).toBe(first);
    expect(second.calories).toBe(500);
    expect(second.date).toBe("2026-12-24");
  });

  it("handles malformed water/meals JSON, zero/negative nutrients, and caches identical reads", () => {
    storageMap.set("WATER_INTAKES", "{broken");
    storageMap.set("MEALS", JSON.stringify({ notAnArray: true }));

    const first = readAppUsageSignalsFromStorage();
    expect(first).toEqual({
      waterEntriesCount: 0,
      todayWaterMl: 0,
      loggedMealsCount: 0,
      dailyLogs: [],
    });
    expect(readAppUsageSignalsFromStorage()).toBe(first);

    const todayIso = formatLocalDateKey(new Date());
    storageMap.set(
      "WATER_INTAKES",
      JSON.stringify([
        { day: todayIso, ml: 250 },
        { day: todayIso, ml: -100 },
        { day: "2026-01-01", ml: 300 },
        { day: "bad-day", ml: 500 },
      ]),
    );
    storageMap.set(
      "MEALS",
      JSON.stringify([
        {
          day: todayIso,
          mealTime: "lunch",
          food: [
            {
              energy: 200,
              protein: 10,
              carbohydrate: 20,
              total_fat: 5,
              sodium: 0,
              potassium: -50,
              calcium: Number.NaN,
              multiplier: -2,
              additionalNutrients: [
                { id: 1093, amount: 0 },
                { id: 1092, value: -10 },
                { id: 1098, amount: 0.2 },
                { id: 1057, amount: 45 },
                { id: 1186, amount: 12 },
              ],
            },
          ],
        },
      ]),
    );

    const updated = readAppUsageSignalsFromStorage();
    expect(updated.waterEntriesCount).toBe(4);
    expect(updated.todayWaterMl).toBe(150);
    expect(updated.loggedMealsCount).toBe(1);
    const todayLog = updated.dailyLogs.find((d) => d.date === todayIso)!;
    expect(todayLog.waterMl).toBe(250);
    expect(todayLog.calories).toBe(200);
    expect(todayLog.caffeineMg).toBe(45);
    expect(todayLog.micronutrientTotals.sodium).toBeUndefined();
    expect(todayLog.micronutrientTotals.potassium).toBeUndefined();
    expect(todayLog.micronutrientTotals.copper).toBeCloseTo(200);
    expect(todayLog.addedOrSupplementTotals?.folate).toBe(12);
    expect(todayLog.hasRetinolAssayData).toBe(true);
    expect(todayLog.preformedRetinolMcg).toBe(0);
  });

  it("preserves vitamin A/retinol, vitamin D, folate priority, and pure supplement rules", () => {
    const day = "2026-12-20";
    storageMap.set("WATER_INTAKES", "[]");
    storageMap.set(
      "MEALS",
      JSON.stringify([
        {
          day,
          mealTime: "breakfast",
          food: [
            {
              energy: 100,
              retinol: 0,
              additionalNutrients: [
                { id: 1104, amount: 100 },
                { id: 1105, amount: 50 },
                { id: 1106, amount: 120 },
                { id: 1111, amount: 2 },
                { id: 1112, amount: 3 },
                { id: 1110, amount: 400 },
                { id: 1177, amount: 20 },
                { id: 1190, amount: 60 },
              ],
            },
            {
              energy: 50,
              additionalNutrients: [{ name_en: "Dietary Folate Eq", value: 15 }],
            },
            {
              energy: 0,
              additionalNutrients: [{ id: 1110, amount: 800 }],
            },
          ],
        },
        {
          day,
          mealTime: "supplements",
          source: "supplement",
          food: [
            {
              isSupplement: true,
              energy: 1,
              protein: 0.1,
              vitamin_a: 300,
              folate: 400,
              multiplier: 2,
              supplementMeta: {
                isPreformedRetinol: false,
                syntheticFolicAcidMcg: 100,
              },
            },
          ],
        },
      ]),
    );

    const log = readAppUsageSignalsFromStorage().dailyLogs[0];
    expect(log.foodMealsCount).toBe(1);
    expect(log.supplementEntriesCount).toBe(1);
    expect(log.calories).toBe(150);
    expect(log.micronutrientTotals.vitamin_a).toBe(720);
    expect(log.micronutrientTotals.vitamin_d).toBeCloseTo(25);
    expect(log.micronutrientTotals.folate).toBe(875);
    expect(log.foodMicronutrientTotals?.folate).toBe(75);
    expect(log.supplementMicronutrientTotals?.folate).toBe(800);
    expect(log.addedOrSupplementTotals?.folate).toBe(200);
    expect(log.preformedRetinolMcg).toBe(50);
    expect(log.supplementedNutrientIds).toEqual(
      expect.arrayContaining(["vitamin_a", "folate"]),
    );
  });

  it("reads seed profile with safe fallbacks for malformed user JSON and optional water signal", () => {
    storageMap.set("USER", "{invalid");
    storageMap.set("USER_GENDER", "female");
    storageMap.set("USER_TARGET_GOAL", "cut");
    storageMap.set("USER_AGE", "31");
    storageMap.set("USER_HEIGHT", "0");
    storageMap.set("USER_WEIGHT", "62");
    storageMap.set("USER_BODY_FAT", "21");
    storageMap.set("WATER_INTAKES", "[]");
    storageMap.set("MEALS", "[]");

    const seed = readSeedFromAppStorage();
    expect(seed).toMatchObject({
      sex: "female",
      goal: "cut",
      age: 31,
      heightCm: 175,
      weightKg: 62,
      directBodyFatPct: 21,
    });
    expect(seed.dailyWaterLoggedMl).toBeUndefined();

    const todayIso = formatLocalDateKey(new Date());
    storageMap.set("WATER_INTAKES", JSON.stringify([{ day: todayIso, ml: 750 }]));
    expect(readSeedFromAppStorage().dailyWaterLoggedMl).toBe(750);
  });
});
