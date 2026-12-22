import fs from "node:fs";
import path from "node:path";
import { strFromU8, unzlibSync } from "fflate";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import {
  CATALOG_HAND_MAPPING_VERSION,
  SERVING_MAPPING_VERSION,
  buildPlatformStorageCandidates,
  classifyCatalogHandEligibility,
  createDefaultHandCalibrationSession,
  createInMemoryStorageDriver,
  evaluateCatalogShadowMode,
  resolveStorageFallback,
  servingMappingInputSchema,
  updateSessionPalmMetric,
  usdaPackedRowToEligibilityInput,
} from "../index";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-10T10:00:00.000Z";

function loadRealUsdaSearchRows() {
  const binPath = path.resolve(
    process.cwd(),
    "src/assets/data/usda_search_index.bin",
  );
  const bytes = fs.readFileSync(binPath);
  const json = strFromU8(unzlibSync(new Uint8Array(bytes)));
  return JSON.parse(json) as [
    number,
    number,
    string,
    string,
    string[],
    number,
    number,
    number,
    number,
    "foundation" | "sr_legacy" | "fndds" | undefined,
  ][];
}

describe("Batch 4 — Shadow Mode Catalog Eligibility & Closure", () => {
  it("keeps SERVING_MAPPING_VERSION unchanged and exposes an independent catalog mappingVersion", () => {
    expect(SERVING_MAPPING_VERSION).toBe("1.0.0");
    expect(CATALOG_HAND_MAPPING_VERSION).toBe("4.0.0-shadow");
    expect(CATALOG_HAND_MAPPING_VERSION).not.toBe(SERVING_MAPPING_VERSION);
  });

  it("excludes all 5 mandatory categories in both EN and AR", () => {
    const cases: {
      nameEn: string;
      nameAr: string;
      categoryId: number;
      expectedReason: string;
      source?: "foundation" | "sr_legacy" | "fndds" | "branded";
      brandOwner?: string;
    }[] = [
      // Liquids / Beverages
      { nameEn: "Orange juice, raw", nameAr: "عصير برتقال طازج", categoryId: 9, expectedReason: "liquid_beverage" },
      { nameEn: "Beverages, coffee, brewed", nameAr: "قهوة سوداء", categoryId: 14, expectedReason: "liquid_beverage" },
      { nameEn: "Chicken broth", nameAr: "مرق دجاج", categoryId: 6, expectedReason: "liquid_beverage" },
      { nameEn: "Oil, olive, salad or cooking", nameAr: "زيت زيتون", categoryId: 4, expectedReason: "liquid_beverage" },
      // Packaged fixed-value
      { nameEn: "Oatmeal snack bar", nameAr: "لوح شوفان معبأ", categoryId: 23, expectedReason: "packaged_fixed_value" },
      { nameEn: "Greek yogurt cup", nameAr: "زبادي يوناني", categoryId: 26, source: "branded", expectedReason: "packaged_fixed_value" },
      { nameEn: "Protein bar chocolate", nameAr: "بروتين بار شوكولاتة", categoryId: 23, brandOwner: "Acme", expectedReason: "packaged_fixed_value" },
      // Spices / micro-sweeteners
      { nameEn: "Spices, cinnamon, ground", nameAr: "قرفة مطحونة", categoryId: 2, expectedReason: "spice_or_micro_sweetener" },
      { nameEn: "Stevia sweetener packet", nameAr: "محلي ستيفيا", categoryId: 19, expectedReason: "spice_or_micro_sweetener" },
      { nameEn: "Table salt", nameAr: "ملح طعام", categoryId: 2, expectedReason: "spice_or_micro_sweetener" },
      // Powders / supplements
      { nameEn: "Whey protein powder", nameAr: "واي بروتين بودرة", categoryId: 1, expectedReason: "powder_or_supplement" },
      { nameEn: "Creatine monohydrate supplement", nameAr: "مكمل كرياتين", categoryId: 23, expectedReason: "powder_or_supplement" },
      { nameEn: "Wheat flour, white, all-purpose", nameAr: "دقيق قمح أبيض", categoryId: 20, expectedReason: "powder_or_supplement" },
      // Heterogeneous composite meals
      { nameEn: "Pizza, pepperoni, regular crust", nameAr: "بيتزا بيبروني", categoryId: 21, expectedReason: "heterogeneous_composite" },
      { nameEn: "Beef stew with vegetables", nameAr: "يخنة لحم بالخضار", categoryId: 22, expectedReason: "heterogeneous_composite" },
      { nameEn: "Chicken kabsa homemade", nameAr: "كبسة دجاج منزلية", categoryId: 20, expectedReason: "heterogeneous_composite" },
      { nameEn: "Restaurant caesar salad", nameAr: "سلطة سيزر", categoryId: 25, expectedReason: "heterogeneous_composite" },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i];
      const res = classifyCatalogHandEligibility({
        id: `test_excl_${i}`,
        categoryId: c.categoryId,
        nameEn: c.nameEn,
        nameAr: c.nameAr,
        source: c.source,
        brandOwner: c.brandOwner,
      });
      expect(res.status).toBe("excluded");
      expect(res.defaultUnit).toBeNull();
      expect(res.exclusionReason).toBe(c.expectedReason);
      expect(res.shadowMode).toBe(true);
      expect(res.mappingVersion).toBe(CATALOG_HAND_MAPPING_VERSION);
    }
  });

  it("maps eligible single foods to palm, fist, thumb, and cuppedHand (derived_range_only)", () => {
    const chicken = classifyCatalogHandEligibility({
      id: "e1",
      categoryId: 5,
      nameEn: "Chicken breast, grilled, skinless",
      nameAr: "صدر دجاج مشوي",
    });
    expect(chicken.status).toBe("eligible");
    expect(chicken.defaultUnit).toBe("palm");
    expect(chicken.disclaimerTier).toBe("standard");

    const rice = classifyCatalogHandEligibility({
      id: "e2",
      categoryId: 20,
      nameEn: "Rice, white, cooked",
      nameAr: "أرز أبيض مطبوخ",
    });
    expect(rice.status).toBe("eligible");
    expect(rice.defaultUnit).toBe("fist");
    expect(rice.disclaimerTier).toBe("reduced_confidence");

    const peanutButter = classifyCatalogHandEligibility({
      id: "e3",
      categoryId: 12,
      nameEn: "Peanut butter, smooth",
      nameAr: "زبدة الفول السوداني",
    });
    expect(peanutButter.status).toBe("eligible");
    expect(peanutButter.defaultUnit).toBe("thumb");
    expect(peanutButter.disclaimerTier).toBe("standard");

    const almonds = classifyCatalogHandEligibility({
      id: "e4",
      categoryId: 12,
      nameEn: "Almonds, raw",
      nameAr: "لوز نيء",
    });
    expect(almonds.status).toBe("eligible");
    expect(almonds.defaultUnit).toBe("cuppedHand");
    expect(almonds.disclaimerTier).toBe("derived_range_only");
  });

  it("scans the real +13,000-item USDA catalog in Shadow Mode and validates Bucket Shift Gate <= 10%", () => {
    const rows = loadRealUsdaSearchRows();
    expect(rows.length).toBeGreaterThanOrEqual(13_000);

    const items = rows.map(usdaPackedRowToEligibilityInput);
    const baseline = createDefaultHandCalibrationSession({
      calibrationId: "cal_b4_base",
      profileLabel: "Baseline",
      nowIso: T0,
    });
    const report = evaluateCatalogShadowMode(items, baseline, baseline, {
      nowIso: T1,
    });

    expect(report.totalItems).toBe(rows.length);
    expect(report.eligibleCount + report.excludedCount).toBe(rows.length);
    expect(report.eligibleCount).toBeGreaterThan(0);
    expect(report.excludedCount).toBeGreaterThan(0);
    expect(report.shadowMode).toBe(true);
    expect(report.mappingVersion).toBe(CATALOG_HAND_MAPPING_VERSION);
    expect(report.bucketShiftGate.passed).toBe(true);
    expect(report.bucketShiftGate.shiftRatio).toBeLessThanOrEqual(0.1);
    expect(report.caliperGatePassed).toBe(true);
    expect(report.autoPromotionBlocked).toBe(false);
    expect(report.blockReasons).toEqual([]);

    // Rollback check: reverting caliperGatePassed or forcing shadowModeLocked re-blocks immediately
    const rollbackPending = evaluateCatalogShadowMode(items, baseline, baseline, {
      nowIso: T1,
      caliperGatePassed: false,
    });
    expect(rollbackPending.autoPromotionBlocked).toBe(true);
    expect(rollbackPending.blockReasons).toContain("caliper_gate_pending");

    const rollbackLocked = evaluateCatalogShadowMode(items, baseline, baseline, {
      nowIso: T1,
      shadowModeLocked: true,
    });
    expect(rollbackLocked.autoPromotionBlocked).toBe(true);
    expect(rollbackLocked.blockReasons).toContain("shadow_mode_locked");

    // Verify Zod accepts ServingMappingInput with optional catalogMapping attached
    const parsedMapping = servingMappingInputSchema.safeParse(
      report.shadowMappingInput,
    );
    expect(parsedMapping.success).toBe(true);
    // Emit summary stats for test run audit log
    console.info(
      `[Batch4 Shadow Scan] total=${report.totalItems} eligible=${report.eligibleCount} excluded=${report.excludedCount} shiftRatio=${(report.bucketShiftGate.shiftRatio * 100).toFixed(2)}% units=${JSON.stringify(report.unitBreakdown)} exclusions=${JSON.stringify(report.exclusionBreakdown)}`,
    );
  });

  it("blocks auto-promotion when Bucket Shift Gate exceeds 10% even if caliperGatePassed=true", () => {
    const items = [
      { id: "p1", categoryId: 5, nameEn: "Chicken breast, raw", nameAr: "صدر دجاج" },
      { id: "p2", categoryId: 13, nameEn: "Beef steak, grilled", nameAr: "ستيك لحم" },
      { id: "p3", categoryId: 15, nameEn: "Salmon fillet", nameAr: "فيليه سلمون" },
      { id: "r1", categoryId: 20, nameEn: "Rice, cooked", nameAr: "أرز مطبوخ" },
    ];
    const baseline = createDefaultHandCalibrationSession({
      calibrationId: "cal_shift_base",
      profileLabel: "Base",
      nowIso: T0,
    });
    const shifted = updateSessionPalmMetric(
      baseline,
      { widthMm: 108, lengthMm: 128 },
      T1,
    );

    const report = evaluateCatalogShadowMode(items, baseline, shifted, {
      nowIso: T1,
      caliperGatePassed: true,
    });
    expect(report.bucketShiftGate.passed).toBe(false);
    expect(report.bucketShiftGate.shiftRatio).toBeGreaterThan(0.1);
    expect(report.autoPromotionBlocked).toBe(true);
    expect(report.blockReasons).toContain("bucket_shift_gate_exceeded");
    expect(report.shadowMode).toBe(true);
  });

  it("reports accurate platform storage tier fallback (web skips mmkv -> localstorage -> memory)", () => {
    const mmkv = createInMemoryStorageDriver();
    const nativeCandidates = buildPlatformStorageCandidates({
      isWeb: false,
      storageKey: "HAND_CALIBRATION_STATE",
      mmkvDriver: mmkv,
    });
    expect(nativeCandidates.map((c) => c.tier)).toEqual([
      "mmkv",
      "localstorage",
    ]);

    const webCandidates = buildPlatformStorageCandidates({
      isWeb: true,
      storageKey: "HAND_CALIBRATION_STATE",
      mmkvDriver: mmkv,
    });
    expect(webCandidates.map((c) => c.tier)).toEqual(["localstorage"]);

    // In Node without window.localStorage, web falls through cleanly to memory
    const webResolved = resolveStorageFallback(webCandidates);
    expect(webResolved.activeTier).toBe("memory");
    expect(webResolved.attemptedTiers).toEqual(["localstorage", "memory"]);
  });

  it("maintains full EN and AR key parity for handCalibration.shadowMode.catalog", () => {
    const collect = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === "string"
          ? [prefix ? `${prefix}.${k}` : k]
          : v && typeof v === "object"
            ? collect(v as Record<string, unknown>, prefix ? `${prefix}.${k}` : k)
            : [],
      );

    expect(collect(en.handCalibration.shadowMode.catalog).sort()).toEqual(
      collect(ar.handCalibration.shadowMode.catalog).sort(),
    );
  });
});
