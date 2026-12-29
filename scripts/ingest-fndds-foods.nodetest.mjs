import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  convertAmountToTargetUnit,
  loadFnddsFiles,
  main,
  normalizeCanonicalName,
  normalizePortionLabelForDedup,
  normalizeUnit,
  parseFnddsFood,
  partitionNewChunks,
  resolveFnddsCategoryId,
  roundNum,
  singularize,
  translateFnddsPortion,
} from "./ingest-fndds-foods.mjs";
import { main as buildUsdaDatabase } from "./build-usda-database.mjs";
import {
  main as ingestFoundationFoods,
  parseFoundationFood,
} from "./ingest-foundation-foods.mjs";
import {
  collectRecordResults,
  IngestDataError,
  parseCsv,
} from "./shared/ingestPipelineCore.mjs";
import {
  PHRASE_MAP,
  WORD_MAP,
} from "./lexiconData/usdaLexiconData.mjs";
import {
  COLLOQUIAL_ALIAS_RULES,
  USDA_CATEGORIES,
  USDA_MEASURE_UNITS,
  USDA_NUTRIENTS,
  generateFoodAliases,
  resolvePortionIconType,
  translateFoodNameToArabic,
  translatePortionLabel,
} from "./usda-arabic-lexicon.mjs";
import * as lexiconApi from "./usda-arabic-lexicon.mjs";

const hashJson = (value) =>
  crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const hashFile = (filePath) =>
  crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");

const assertNumericIdLexicon = (table, fields) => {
  for (const [id, entry] of Object.entries(table)) {
    assert.match(id, /^\d+$/);
    for (const field of fields) assert.ok(entry[field]);
  }
};

const assertPhraseAliases = () => {
  for (const [phrase, arabic] of PHRASE_MAP) {
    assert.ok(phrase.trim());
    assert.ok(arabic.trim());
  }
};

const assertWordMap = () => {
  for (const [word, arabic] of Object.entries(WORD_MAP)) {
    assert.ok(word.trim());
    if (word === "s") assert.equal(arabic, "");
    else assert.ok(arabic.trim());
  }
};

const assertColloquialRules = () => {
  for (const rule of COLLOQUIAL_ALIAS_RULES) {
    assert.ok(rule.match instanceof RegExp);
    assert.ok(rule.aliases.length > 0);
    assert.ok(rule.aliases.every((alias) => alias.trim()));
  }
};

void describe("shared ingestion contracts & characterization baselines", () => {
  void it("collects valid records and explicit diagnostics without losing source indices", () => {
    const result = collectRecordResults(
      [{ fdcId: 10 }, { fdcId: "invalid" }, { fdcId: 12 }],
      (food) => {
        if (!Number.isFinite(food.fdcId)) throw new Error("fdcId must be numeric");
        return food.fdcId;
      },
      {
        reasonCode: "TEST_RECORD_INVALID",
        getDetails: (food) => ({ fdcId: food.fdcId }),
      },
    );

    assert.deepEqual(result.records, [10, 12]);
    assert.deepEqual(result.diagnostics, [{
      code: "TEST_RECORD_INVALID",
      record: 1,
      fdcId: "invalid",
      reason: "fdcId must be numeric",
    }]);
  });

  void it("keeps all exported lexicon tables structurally complete", () => {
    assertNumericIdLexicon(USDA_CATEGORIES, ["en", "ar", "icon"]);
    assertNumericIdLexicon(USDA_MEASURE_UNITS, ["en", "ar", "iconType"]);
    assertNumericIdLexicon(USDA_NUTRIENTS, ["en", "ar", "unitEn", "unitAr", "group"]);
    assertPhraseAliases();
    assertWordMap();
    assertColloquialRules();
  });

  void it("preserves CSV quoted-field parsing and quarantines malformed records", () => {
    const parsed = parseCsv(
      'id,name,note\r\n1,"A, B","quote ""inside"""\r\n2,plain,"multi\nline"\r\n3,broken,"unterminated',
    );
    assert.deepEqual(parsed.rows, [
      { id: "1", name: "A, B", note: 'quote "inside"' },
      { id: "2", name: "plain", note: "multi\nline" },
    ]);
    assert.equal(
      hashJson(parsed.rows),
      "0319c4ad786553f40a92e0fda024083696a50afa75ebc62494910361a7e4e9bc",
    );
    assert.equal(parsed.errors.length, 1);
    assert.equal(parsed.errors[0].line, 5);
    assert.equal(parsed.errors[0].reason, "Unterminated quoted field.");
    assert.equal(parseCsv("id,name\n1\n").errors[0].code, "CSV_COLUMN_COUNT_MISMATCH");
  });

  void it("writes a quarantine report and exits non-zero before corrupt USDA CSV output", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "usda-corrupt-csv-"));
    try {
      const csvDir = path.join(rootDir, "public", "assets", "aistudio");
      fs.mkdirSync(csvDir, { recursive: true });
      const filenames = [
        "food_de8b0390.csv",
        "sr_legacy_food_ff0fe85a.csv",
        "food_category_a8e05c18.csv",
        "measure_unit_c1396ffe.csv",
        "nutrient_466ab9d0.csv",
        "food_portion_6332e29d.csv",
        "food_nutrient_6d07e6fc.csv",
      ];
      for (const [index, filename] of filenames.entries()) {
        fs.writeFileSync(
          path.join(csvDir, filename),
          index === 0
            ? 'fdc_id,food_category_id,description\n1,1,"unfinished'
            : "id,name\n",
        );
      }
      const scriptDir = path.dirname(fileURLToPath(import.meta.url));
      const result = spawnSync(
        process.execPath,
        [path.join(scriptDir, "build-usda-database.mjs")],
        { cwd: rootDir, encoding: "utf8" },
      );
      const reportPath = path.join(
        rootDir,
        "scripts",
        "data",
        "usda-build-quarantine.json",
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /quarantined 1 malformed row/);
      assert.equal(fs.existsSync(reportPath), true);
      assert.equal(fs.existsSync(path.join(rootDir, "src/assets/data/usda_metadata.json")), false);
      assert.match(fs.readFileSync(reportPath, "utf8"), /Unterminated quoted field/);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  void it("reports invalid FNDDS JSON and exits non-zero without modifying assets", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-corrupt-cli-"));
    try {
      fs.mkdirSync(path.join(rootDir, "fnnds"), { recursive: true });
      fs.writeFileSync(path.join(rootDir, "fnnds", "1.json"), '{"SurveyFoods":[broken]}');
      const scriptDir = path.dirname(fileURLToPath(import.meta.url));
      const result = spawnSync(
        process.execPath,
        [path.join(scriptDir, "ingest-fndds-foods.mjs")],
        { cwd: rootDir, encoding: "utf8" },
      );
      const reportPath = path.join(
        rootDir,
        "scripts",
        "data",
        "fndds-ingest-quarantine.json",
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Unable to parse FNDDS input files/);
      assert.equal(fs.existsSync(reportPath), true);
      assert.equal(fs.existsSync(path.join(rootDir, "src/assets/data/usda_metadata.json")), false);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  void it("quarantines invalid Foundation food rows before changing generated assets", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "foundation-corrupt-cli-"));
    try {
      const outDir = path.join(rootDir, "src", "assets", "data");
      fs.mkdirSync(outDir, { recursive: true });
      const metadataPath = path.join(outDir, "usda_metadata.json");
      const searchPath = path.join(outDir, "usda_search_index.bin");
      fs.writeFileSync(
        metadataPath,
        JSON.stringify({
          version: "fixture",
          totalFoods: 1,
          chunkCount: 1,
          chunkRanges: [[100001, 100001]],
        }),
      );
      fs.writeFileSync(
        searchPath,
        zlib.deflateSync(
          JSON.stringify([
            [100001, 1, "Existing Milk", "حليب", ["milk"], 150, 8, 12, 8],
          ]),
        ),
      );
      fs.writeFileSync(
        path.join(outDir, "usda_chunk_0.bin"),
        zlib.deflateSync(
          JSON.stringify({
            "100001": ["12345", 1, "Existing Milk", "حليب", ["milk"], [], []],
          }),
        ),
      );
      fs.writeFileSync(
        path.join(rootDir, "Foundation_Foods.json"),
        JSON.stringify({ FoundationFoods: [{ fdcId: "invalid", description: "" }] }),
      );
      const beforeMetadata = hashFile(metadataPath);
      const beforeSearchIndex = hashFile(searchPath);
      const scriptDir = path.dirname(fileURLToPath(import.meta.url));
      const result = spawnSync(
        process.execPath,
        [path.join(scriptDir, "ingest-foundation-foods.mjs")],
        { cwd: rootDir, encoding: "utf8" },
      );
      const reportPath = path.join(
        rootDir,
        "scripts",
        "data",
        "foundation-ingest-quarantine.json",
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /quarantined 1 invalid food record/);
      assert.equal(fs.existsSync(reportPath), true);
      assert.equal(hashFile(metadataPath), beforeMetadata);
      assert.equal(hashFile(searchPath), beforeSearchIndex);
      assert.match(fs.readFileSync(reportPath, "utf8"), /FOUNDATION_FOOD_INVALID/);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  void it("keeps English/Arabic lexicon outputs and lookup data stable", () => {
    assert.deepEqual(Object.keys(lexiconApi).sort((left, right) => left.localeCompare(right)), [
      "COLLOQUIAL_ALIAS_RULES",
      "USDA_CATEGORIES",
      "USDA_MEASURE_UNITS",
      "USDA_NUTRIENTS",
      "generateFoodAliases",
      "resolvePortionIconType",
      "translateClauseToArabic",
      "translateFoodNameToArabic",
      "translatePortionLabel",
    ]);
    const foods = [
      "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
      "Apple, raw, with skin",
      "Rice, brown, long-grain, cooked",
      "Quorn, xyz brand, frozen",
    ];
    const translations = foods.map((name) => {
      const arabic = translateFoodNameToArabic(name);
      return [name, arabic, generateFoodAliases(name, arabic, 1)];
    });
    const iconModifiers = [
      "",
      "cup",
      "ounce",
      "slice",
      "bowl",
      "plate",
      "dozen",
      "gram",
      "piece",
      "banana",
    ];
    const icons = [];
    for (const id of Object.keys(USDA_MEASURE_UNITS).map(Number)) {
      for (const modifier of iconModifiers) {
        icons.push([
          id,
          modifier,
          resolvePortionIconType(id, modifier, ""),
        ]);
      }
    }
    assert.equal(Object.keys(USDA_CATEGORIES).length, 27);
    assert.equal(Object.keys(USDA_MEASURE_UNITS).length, 123);
    assert.equal(Object.keys(USDA_NUTRIENTS).length, 240);
    assert.equal(COLLOQUIAL_ALIAS_RULES.length, 114);
    assert.equal(
      hashJson(translations),
      "a795df9bce9ac64f491f2f8456c30016bfbb59e8d52fea07fa4419cfdfe8cd8a",
    );
    assert.equal(
      hashJson(icons),
      "5276ad64bb5b4dccd84d3098022c2c796fdaf6d3d50bb2233b4f46d2745f6e95",
    );
    const oldCall = translatePortionLabel(1, 1000, "1 cup", "", 240);
    const optionsCall = translatePortionLabel({
      amount: 1,
      measureUnitId: 1000,
      portionDescription: "1 cup",
      modifier: "",
      gramWeight: 240,
    });
    assert.deepEqual(optionsCall, oldCall);
  });

  void it("rejects malformed FNDDS files with explicit diagnostics", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-corrupt-"));
    try {
      fs.writeFileSync(path.join(dir, "1.json"), '{"SurveyFoods":[]}');
      fs.writeFileSync(path.join(dir, "2.json"), '{"SurveyFoods":[broken]}');
      assert.throws(
        () => loadFnddsFiles(dir),
        (error) =>
          error instanceof IngestDataError &&
          error.diagnostics.length >= 2 &&
          error.diagnostics.some((diagnostic) => diagnostic.file === "2.json"),
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  void it("normalizes a Foundation food while preserving its nutrient and portion contract", () => {
    const parsed = parseFoundationFood(
      {
        fdcId: 900001,
        ndbNumber: "12345",
        description: "Test Food",
        foodCategory: { description: "Dairy and Egg Products" },
        foodNutrients: [
          { nutrient: { id: 1008, unitName: "kJ" }, amount: 418.4 },
          { nutrient: { id: 1003, unitName: "g" }, amount: 3.2 },
        ],
        foodPortions: [
          {
            amount: 1,
            gramWeight: 240,
            sequenceNumber: 1,
            measureUnit: { id: 1000 },
            portionDescription: "1 cup",
          },
        ],
      },
      new Map([["dairy and egg products", 1]]),
      new Map(),
    );
    assert.equal(parsed.ffFdcId, 900001);
    assert.equal(roundNum(parsed.energyKcal, 1), 100);
    assert.equal(parsed.protein, 3.2);
    assert.equal(roundNum(parsed.canonicalMap.get(1008), 1), 100);
    assert.deepEqual(parsed.portions[0], [
      1,
      1000,
      "cup",
      "1 1 cup (240 g)",
      "1 1 كوب (240 غ)",
      240,
    ]);
  });
});

void describe("ingest-fndds-foods unit & normalization helpers", () => {
  void it("rounds numbers and small decimals cleanly", () => {
    const cases = [
      [12.3456, 2, 12.35],
      [0.000412, 2, 0.00041],
      [-5, 2, 0],
      [Number.NaN, 2, 0],
    ];
    for (const [value, decimals, expected] of cases) {
      assert.equal(roundNum(value, decimals), expected);
    }
  });

  void it("singularizes nouns and normalizes canonical food names", () => {
    const cases = [
      ["berries", "berry"],
      ["potatoes", "potato"],
      ["boxes", "box"],
      ["apples", "apple"],
      ["glass", "glass"],
    ];
    for (const [word, expected] of cases) {
      assert.equal(singularize(word), expected);
    }
    assert.equal(
      normalizeCanonicalName("Roasted Potatoes, with Herbs!"),
      "roasted potato with herb",
    );
  });

  void it("normalizes units and converts across g/mg/µg and kJ/kcal", () => {
    const unitAliases = [
      ["mcg", "µg"],
      ["μg", "µg"],
      ["kj", "kJ"],
    ];
    for (const [source, expected] of unitAliases) {
      assert.equal(normalizeUnit(source), expected);
    }
    const conversions = [
      [2, "mg", "µg", 2000],
      [500, "µg", "mg", 0.5],
      [1, "g", "mg", 1000],
      [418.4, "kJ", "kcal", 100, Math.round],
    ];
    for (const [amount, fromUnit, toUnit, expected, transform = (value) => value] of conversions) {
      assert.equal(transform(convertAmountToTargetUnit(amount, fromUnit, toUnit)), expected);
    }
  });

  void it("normalizes portion labels for deduplication", () => {
    assert.equal(
      normalizePortionLabelForDedup("1 cup, chopped (140 g)"),
      "1 cup chopped",
    );
  });
});

void describe("ingest-fndds-foods parsers & categories", () => {
  void it("partitions FNDDS payloads deterministically across balanced chunks", () => {
    const records = Array.from({ length: 2200 }, (_, index) => ({
      fdcId: 500000 + index,
      ndbNumber: "",
      categoryId: 22,
      nameEn: `food ${index}`,
      nameAr: `طعام ${index}`,
      aliases: [],
      nutrients: [],
      portions: [],
    }));
    const result = partitionNewChunks(records, 9);
    assert.equal(result.newChunkCount, 2);
    assert.deepEqual(result.newChunkRanges, [
      [500000, 501099],
      [501100, 502199],
    ]);
    assert.deepEqual(result.chunkPayloads.map((chunk) => chunk.count), [1100, 1100]);
    assert.deepEqual(result.chunkPayloads.map((chunk) => chunk.chunkIdx), [9, 10]);
  });

  void it("resolves FNDDS categories from descriptions and foodCode prefixes", () => {
    const cases = [
      [{ description: "Baby food cereal" }, 3],
      [{ description: "Soup, tomato" }, 6],
      [{ description: "Tomato soup", foodCode: "28100" }, 22],
      [{ description: "Oat cereal", foodCode: "54100" }, 8],
      [{ description: "Cracker", foodCode: "54200" }, 23],
      [{ description: "Milk", foodCode: "111" }, 1],
    ];
    for (const [food, expected] of cases) {
      assert.equal(resolveFnddsCategoryId(food), expected);
    }
  });

  void it("translates portions while preserving numeric amount & EN/AR labels", () => {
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

  void it("parses food nutrients, Atwater/macro energy fallback, and deduplicated portions", () => {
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
    assert.equal(
      hashJson(parsed),
      "659d57b4565599ac2b17e624bc4b96e7f80e6af1c85ab89aaf492d5abb265924",
    );
    // Fallback energy = 3.2*4 + 4.8*4 + 3.25*9 = 61.25 -> rounded 61.3
    assert.equal(parsed.energyKcal, 61.3);
    assert.equal(parsed.portions.length, 1);
    assert.equal(parsed.portions[0][5], 244);
  });
});

void describe("ingest-fndds-foods end-to-end fixture parity", () => {
  void it("blocks all asset writes when pre-write schema validation fails", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "fndds-invalid-output-"));
    try {
      const fnndsDir = path.join(rootDir, "fnnds");
      const csvDir = path.join(rootDir, "public", "assets", "aistudio");
      const outDir = path.join(rootDir, "src", "assets", "data");
      fs.mkdirSync(fnndsDir, { recursive: true });
      fs.mkdirSync(csvDir, { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(csvDir, "nutrient_466ab9d0.csv"),
        "id,name,unit_name,nutrient_nbr,rank\n1008,Energy,kcal,208,100\n",
      );
      fs.writeFileSync(
        path.join(fnndsDir, "1.json"),
        JSON.stringify({
          SurveyFoods: [
            {
              fdcId: 900001,
              foodCode: "21000",
              description: "New Validation Fixture Food",
              foodNutrients: [],
              foodPortions: [],
            },
          ],
        }),
      );
      const metadataPath = path.join(outDir, "usda_metadata.json");
      const searchPath = path.join(outDir, "usda_search_index.bin");
      fs.writeFileSync(
        metadataPath,
        JSON.stringify({
          version: "fixture",
          totalFoods: 1,
          chunkCount: 1,
          chunkRanges: [[100001, 100001]],
        }),
      );
      fs.writeFileSync(searchPath, zlib.deflateSync(JSON.stringify([["invalid"]])));
      fs.writeFileSync(
        path.join(outDir, "usda_chunk_0.bin"),
        zlib.deflateSync(JSON.stringify({})),
      );
      const beforeMetadata = hashFile(metadataPath);
      const beforeSearchIndex = hashFile(searchPath);

      assert.throws(
        () => main({ rootDir, silent: true }),
        /Validation failed: invalid search row 0/,
      );
      assert.equal(hashFile(metadataPath), beforeMetadata);
      assert.equal(hashFile(searchPath), beforeSearchIndex);
      assert.equal(fs.existsSync(path.join(outDir, "usda_chunk_1.bin")), false);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  void it("loads numbered FNDDS files and supports dry-run + schema-validated write mode", () => {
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
      assert.deepEqual(
        ["usda_metadata.json", "usda_search_index.bin", "usda_chunk_0.bin", "usda_chunk_1.bin"].map(
          (name) => hashFile(path.join(outDir, name)),
        ),
        [
          "dc965c5bf7cf3f5b766d47df0fb7a6c8eea39977173000da3e7710ce5cf21226",
          "33f2d1f7f6a53896f3a31e3c3ac7552af10d120b6a9e8856e94eaaa2f1450390",
          "bc848a2478cc3c0cfa14989c31c41f5ee323fb476ba7c32fbe9c6f3ce27e6e3a",
          "bd1197dc10ac4c534fc8171e6c686711b90cec54d92cd1cc2cb764af5be31001",
        ],
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  void it("builds a deterministic SR Legacy fixture through the staged CSV pipeline", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "usda-build-test-"));
    try {
      const csvDir = path.join(rootDir, "public", "assets", "aistudio");
      const outDir = path.join(rootDir, "src", "assets", "data");
      fs.mkdirSync(csvDir, { recursive: true });
      const csv = {
        "food_de8b0390.csv": "fdc_id,food_category_id,description\n100001,1,Milk\n",
        "sr_legacy_food_ff0fe85a.csv": "fdc_id,NDB_number\n100001,12345\n",
        "food_category_a8e05c18.csv": "id,description\n1,Dairy\n",
        "measure_unit_c1396ffe.csv": "id,name\n1000,cup\n",
        "nutrient_466ab9d0.csv":
          "id,name,unit_name,nutrient_nbr,rank\n1008,Energy,kcal,208,100\n1003,Protein,g,203,200\n",
        "food_portion_6332e29d.csv":
          "fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight\n",
        "food_nutrient_6d07e6fc.csv":
          "fdc_id,nutrient_id,amount\n100001,1008,150\n100001,1003,8\n",
      };
      for (const [fileName, contents] of Object.entries(csv)) {
        fs.writeFileSync(path.join(csvDir, fileName), contents);
      }

      const summary = buildUsdaDatabase({ rootDir, resume: false });
      const metadata = JSON.parse(
        fs.readFileSync(path.join(outDir, "usda_metadata.json"), "utf8"),
      );
      const rows = JSON.parse(
        zlib
          .inflateSync(fs.readFileSync(path.join(outDir, "usda_search_index.bin")))
          .toString("utf8"),
      );
      assert.deepEqual(summary, {
        foods: 1,
        chunks: 1,
        searchIndexBytes: zlib.deflateSync(JSON.stringify(rows), { level: 9 }).length,
      });
      assert.equal(metadata.totalFoods, 1);
      assert.equal(rows[0][0], 100001);
      assert.equal(rows[0][5], 150);
      assert.equal(fs.existsSync(path.join(outDir, "usda_chunk_0.bin")), true);
      assert.deepEqual(
        ["usda_metadata.json", "usda_search_index.bin", "usda_chunk_0.bin"].map(
          (name) => hashFile(path.join(outDir, name)),
        ),
        [
          "43e5929075d0ebbe4f4d325a3dd27a07b566e1c95dd496391e4afba3d981a6d3",
          "c28b326db26b5453b156d7c7427c168dacb08296d24a2e879efb9089a23e2d76",
          "e9a7007f7d4acec942b7ef72fdd9616ad77c1419d5077cd750289b8e49f453ed",
        ],
      );
      const checkpointPath = path.join(rootDir, "scripts", "data", "usda-batches-checkpoint.json");
      const checkpointHash = hashFile(checkpointPath);
      assert.deepEqual(buildUsdaDatabase({ rootDir, resume: true }), summary);
      assert.equal(hashFile(checkpointPath), checkpointHash);
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });

  void it("merges Foundation records and emits only validated fixture assets", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "foundation-ingest-test-"));
    try {
      const outDir = path.join(rootDir, "src", "assets", "data");
      const csvDir = path.join(rootDir, "public", "assets", "aistudio");
      fs.mkdirSync(outDir, { recursive: true });
      fs.mkdirSync(csvDir, { recursive: true });
      const oldPortion = [
        1,
        1000,
        "cup",
        "1 cup (240 g)",
        "1 كوب (240 غ)",
        240,
      ];
      const metadata = {
        version: "fixture",
        totalFoods: 1,
        chunkCount: 1,
        chunkRanges: [[100001, 100001]],
      };
      const searchRows = [
        [100001, 1, "Existing Milk", "حليب", ["milk"], 150, 8, 12, 8],
      ];
      const chunk = {
        "100001": [
          "12345",
          1,
          "Existing Milk",
          "حليب",
          ["milk"],
          [[1008, 150], [1003, 8]],
          [oldPortion],
        ],
      };
      fs.writeFileSync(path.join(outDir, "usda_metadata.json"), JSON.stringify(metadata));
      fs.writeFileSync(
        path.join(outDir, "usda_search_index.bin"),
        zlib.deflateSync(JSON.stringify(searchRows)),
      );
      fs.writeFileSync(
        path.join(outDir, "usda_chunk_0.bin"),
        zlib.deflateSync(JSON.stringify(chunk)),
      );
      fs.writeFileSync(
        path.join(csvDir, "nutrient_466ab9d0.csv"),
        "id,name,unit_name,nutrient_nbr,rank\n1008,Energy,kcal,208,100\n",
      );
      fs.writeFileSync(
        path.join(rootDir, "Foundation_Foods.json"),
        JSON.stringify({
          FoundationFoods: [
            {
              fdcId: 100001,
              description: "Existing Milk",
              foodCategory: { description: "Dairy and Egg Products" },
              foodNutrients: [
                { nutrient: { id: 1008, unitName: "kcal" }, amount: 155 },
              ],
              foodPortions: [
                {
                  gramWeight: 240,
                  sequenceNumber: 1,
                  amount: 1,
                  measureUnit: { id: 1000 },
                  portionDescription: "1 cup",
                },
              ],
            },
            {
              fdcId: 300001,
              description: "New Foundation Food",
              foodNutrients: [
                { nutrient: { id: 1003, unitName: "g" }, amount: 2 },
                { nutrient: { id: 1008, unitName: "kcal" }, amount: 50 },
              ],
            },
          ],
        }),
      );

      ingestFoundationFoods({ rootDir });
      const updatedMetadata = JSON.parse(
        fs.readFileSync(path.join(outDir, "usda_metadata.json"), "utf8"),
      );
      const updatedRows = JSON.parse(
        zlib
          .inflateSync(fs.readFileSync(path.join(outDir, "usda_search_index.bin")))
          .toString("utf8"),
      );
      assert.equal(updatedMetadata.totalFoods, 2);
      assert.equal(updatedMetadata.foundationFoodsCount, 2);
      assert.equal(updatedRows[0][5], 155);
      assert.equal(updatedRows[1][0], 300001);
      assert.equal(fs.existsSync(path.join(outDir, "usda_chunk_1.bin")), true);
      assert.deepEqual(
        ["usda_metadata.json", "usda_search_index.bin", "usda_chunk_0.bin", "usda_chunk_1.bin"].map(
          (name) => hashFile(path.join(outDir, name)),
        ),
        [
          "f4fb8fb982920324b970b137286874e275b212f71ccccd81b0495351aa2bfcf8",
          "0601cb4454451420821fd59fc90ffcf5eb44bc32bdf1791737447dfd60795f8e",
          "47591a5e2cb4aadee70dfdf06607f1d64dc0765418b5866bebfa2e626a767291",
          "3e4d2908e16e3a355fccb3a0ae593317a77f3c236510779cf35cd9e3e9b90c93",
        ],
      );
    } finally {
      fs.rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
