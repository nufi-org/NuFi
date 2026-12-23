import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import {
  convertAmountToTargetUnit,
  loadFnddsFiles,
  main,
  normalizeCanonicalName,
  normalizePortionLabelForDedup,
  normalizeUnit,
  parseFnddsFood,
  resolveFnddsCategoryId,
  roundNum,
  singularize,
  translateFnddsPortion,
} from "./ingest-fndds-foods.mjs";

describe("ingest-fndds-foods unit & normalization helpers", () => {
  it("rounds numbers and small decimals cleanly", () => {
    assert.equal(roundNum(12.3456, 2), 12.35);
    assert.equal(roundNum(0.000412, 2), 0.00041);
    assert.equal(roundNum(-5, 2), 0);
    assert.equal(roundNum(NaN, 2), 0);
  });

  it("singularizes nouns and normalizes canonical food names", () => {
    assert.equal(singularize("berries"), "berry");
    assert.equal(singularize("potatoes"), "potato");
    assert.equal(singularize("boxes"), "box");
    assert.equal(singularize("apples"), "apple");
    assert.equal(singularize("glass"), "glass");
    assert.equal(
      normalizeCanonicalName("Roasted Potatoes, with Herbs!"),
      "roasted potato with herb",
    );
  });

  it("normalizes units and converts across g/mg/µg and kJ/kcal", () => {
    assert.equal(normalizeUnit("mcg"), "µg");
    assert.equal(normalizeUnit("μg"), "µg");
    assert.equal(normalizeUnit("kj"), "kJ");
    assert.equal(convertAmountToTargetUnit(2, "mg", "µg"), 2000);
    assert.equal(convertAmountToTargetUnit(500, "µg", "mg"), 0.5);
    assert.equal(convertAmountToTargetUnit(1, "g", "mg"), 1000);
    assert.equal(
      Math.round(convertAmountToTargetUnit(418.4, "kJ", "kcal")),
      100,
    );
  });

  it("normalizes portion labels for deduplication", () => {
    assert.equal(
      normalizePortionLabelForDedup("1 cup, chopped (140 g)"),
      "1 cup chopped",
    );
  });
});

describe("ingest-fndds-foods parsers & categories", () => {
  it("resolves FNDDS categories from descriptions and foodCode prefixes", () => {
    assert.equal(resolveFnddsCategoryId({ description: "Baby food cereal" }), 3);
    assert.equal(resolveFnddsCategoryId({ description: "Soup, tomato" }), 6);
    assert.equal(
      resolveFnddsCategoryId({ description: "Tomato soup", foodCode: "28100" }),
      22,
    );
    assert.equal(
      resolveFnddsCategoryId({ description: "Oat cereal", foodCode: "54100" }),
      8,
    );
    assert.equal(
      resolveFnddsCategoryId({ description: "Cracker", foodCode: "54200" }),
      23,
    );
    assert.equal(resolveFnddsCategoryId({ description: "Milk", foodCode: "111" }), 1);
  });

  it("translates portions while preserving numeric amount & EN/AR labels", () => {
    const p1 = translateFnddsPortion("1 cup", 240);
    assert.equal(p1.amount, 1);
    assert.equal(p1.enLabel, "1 cup (240 g)");
    assert.equal(p1.arLabel, "1 كوب (240 غ)");

    // Preserve exact evaluation precedence: ^(\d+) matches before startsWith("1/2")
    const pHalf = translateFnddsPortion("1/2 cup", 120);
    assert.equal(pHalf.amount, 1);
    assert.equal(pHalf.enLabel, "1/2 cup (120 g)");
    assert.equal(pHalf.arLabel, "1/2 كوب (120 غ)");
  });

  it("parses food nutrients, Atwater/macro energy fallback, and deduplicated portions", () => {
    const ranks = new Map([
      [1008, 100],
      [1003, 200],
    ]);
    const parsed = parseFnddsFood(
      {
        fdcId: 2705385,
        foodCode: "11111000",
        description: "Milk, whole",
        foodNutrients: [
          { nutrient: { id: 1003, unitName: "g", rank: 200 }, amount: 3.2 },
          { nutrient: { id: 1005, unitName: "g", rank: 300 }, amount: 4.8 },
          { nutrient: { id: 1004, unitName: "g", rank: 250 }, amount: 3.25 },
        ],
        foodPortions: [
          {
            gramWeight: 244,
            sequenceNumber: 1,
            portionDescription: "1 cup",
            measureUnit: { id: 1000 },
          },
          {
            gramWeight: 244.04,
            sequenceNumber: 2,
            portionDescription: "1 glass",
            measureUnit: { id: 1000 },
          },
        ],
      },
      ranks,
    );

    assert.equal(parsed.categoryId, 1);
    // Fallback energy = 3.2*4 + 4.8*4 + 3.25*9 = 61.25 -> rounded 61.3
    assert.equal(parsed.energyKcal, 61.3);
    assert.equal(parsed.portions.length, 1);
    assert.equal(parsed.portions[0][5], 244);
  });
});

describe("ingest-fndds-foods end-to-end fixture parity", () => {
  it("loads numbered FNDDS files and supports dry-run + schema-validated write mode", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-test-"));
    try {
      const fnndsDir = path.join(tmpRoot, "fnnds");
      const csvDir = path.join(tmpRoot, "public", "assets", "aistudio");
      const outDir = path.join(tmpRoot, "src", "assets", "data");
      fs.mkdirSync(fnndsDir, { recursive: true });
      fs.mkdirSync(csvDir, { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });

      fs.writeFileSync(
        path.join(csvDir, "nutrient_466ab9d0.csv"),
        "id,name,unit_name,nutrient_nbr,rank\n1008,Energy,kcal,208,100\n",
      );

      fs.writeFileSync(
        path.join(fnndsDir, "10.json"),
        JSON.stringify({
          SurveyFoods: [
            {
              fdcId: 900010,
              foodCode: "21000",
              description: "Unique Test Dish Ten",
              foodNutrients: [
                { nutrient: { id: 1008, unitName: "kcal" }, amount: 220 },
              ],
              foodPortions: [
                { gramWeight: 100, portionDescription: "1 serving", sequenceNumber: 1 },
              ],
            },
          ],
        }),
      );
      fs.writeFileSync(
        path.join(fnndsDir, "2.json"),
        JSON.stringify({
          SurveyFoods: [
            {
              fdcId: 100001,
              foodCode: "11000",
              description: "Existing Milk",
              foodNutrients: [
                { nutrient: { id: 1008, unitName: "kcal" }, amount: 150 },
              ],
              foodPortions: [
                { gramWeight: 300, portionDescription: "1 bottle", sequenceNumber: 1 },
              ],
            },
          ],
        }),
      );

      const loaded = loadFnddsFiles(fnndsDir);
      assert.equal(loaded.filesCount, 2);
      assert.equal(loaded.foods[0].fdcId, 100001);

      const existingMeta = {
        version: "test",
        totalFoods: 1,
        chunkCount: 1,
        chunkRanges: [[100000, 200000]],
      };
      const existingSearch = [
        [100001, 1, "Existing Milk", "حليب", ["milk"], 150, 8, 12, 8, "sr_legacy"],
      ];
      const existingChunk0 = {
        "100001": ["", 1, "Existing Milk", "حليب", ["milk"], [[1008, 150]], [], "sr_legacy"],
      };

      fs.writeFileSync(path.join(outDir, "usda_metadata.json"), JSON.stringify(existingMeta));
      fs.writeFileSync(
        path.join(outDir, "usda_search_index.bin"),
        zlib.deflateSync(JSON.stringify(existingSearch)),
      );
      fs.writeFileSync(
        path.join(outDir, "usda_chunk_0.bin"),
        zlib.deflateSync(JSON.stringify(existingChunk0)),
      );

      const drySummary = main({ rootDir: tmpRoot, dryRun: true, silent: true });
      assert.equal(drySummary.dryRun, true);
      assert.equal(drySummary.skippedDuplicates, 1);
      assert.equal(drySummary.portionsEnriched, 1);
      assert.equal(drySummary.newFnddsItemsAdded, 1);
      assert.equal(fs.existsSync(path.join(outDir, "usda_chunk_1.bin")), false);

      const writeSummary = main({ rootDir: tmpRoot, dryRun: false, silent: true });
      assert.equal(writeSummary.totalFoods, 2);
      assert.equal(writeSummary.totalChunks, 2);
      assert.equal(fs.existsSync(path.join(outDir, "usda_chunk_1.bin")), true);

      const savedMeta = JSON.parse(
        fs.readFileSync(path.join(outDir, "usda_metadata.json"), "utf8"),
      );
      assert.equal(savedMeta.totalFoods, 2);
      assert.equal(savedMeta.chunkCount, 2);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
