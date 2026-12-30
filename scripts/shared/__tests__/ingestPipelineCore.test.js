import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import {
  IngestDataError,
  areDuplicatePortions,
  canonicalPortionDedupKey,
  collectRecordResults,
  compressJson,
  convertAmountToTargetUnit,
  createCatalogMetadata,
  createDiagnostic,
  hasText,
  isFiniteNumeric,
  loadNutrientRanks,
  normalizeCanonicalName,
  normalizePortionLabelForDedup,
  normalizeUnit,
  parseCsv,
  parseCsvFile,
  readCompressedJson,
  roundNum,
  singularize,
  writeQuarantineReport,
} from "../ingestPipelineCore.mjs";

const makeTempDir = () =>
  fs.mkdtempSync(path.join(os.tmpdir(), "ingest-core-test-"));

describe("ingestPipelineCore metadata and records", () => {
  it("validates primitives, diagnostics, catalog metadata, and compressed JSON", () => {
    expect(hasText(" value ")).toBe(true);
    expect(hasText("   ")).toBe(false);
    expect(hasText(undefined)).toBe(false);
    expect(isFiniteNumeric("42.5")).toBe(true);
    expect(isFiniteNumeric("NaN")).toBe(false);
    expect(createDiagnostic("CODE", 1, "bad", { line: 2 })).toEqual({
      code: "CODE",
      record: 1,
      line: 2,
      reason: "bad",
    });
    expect(createDiagnostic("CODE", 1, "reason")).toEqual({
      code: "CODE",
      record: 1,
      reason: "reason",
    });

    const error = new IngestDataError("failed", [{ code: "X" }]);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("IngestDataError");
    expect(error.message).toBe("failed");
    expect(error.diagnostics).toEqual([{ code: "X" }]);
    expect(new IngestDataError("empty").diagnostics).toEqual([]);

    const catalog = {
      nutrients: { "1003": { nameEn: "Protein" }, "1008": { nameEn: "Calories" } },
      categories: [{ id: 1 }],
    };
    const chunkRanges = [[1, 10]];
    expect(
      createCatalogMetadata({ version: "v1", totalFoods: 1, chunkRanges, catalog }),
    ).toEqual({
      version: "v1",
      totalFoods: 1,
      totalNutrientsCatalog: 2,
      chunkCount: 1,
      chunkRanges,
      nutrients: catalog.nutrients,
      categories: catalog.categories,
    });
    expect(
      createCatalogMetadata({
        version: "v2",
        totalFoods: 2,
        chunkRanges,
        catalog,
        extra: { note: "minimal" },
        includeCatalog: false,
      }),
    ).toEqual({
      version: "v2",
      totalFoods: 2,
      note: "minimal",
      totalNutrientsCatalog: 2,
      chunkCount: 1,
      chunkRanges,
    });

    const dir = makeTempDir();
    try {
      const file = path.join(dir, "data.json");
      fs.writeFileSync(file, compressJson({ ok: [1, 2] }));
      expect(readCompressedJson(file)).toEqual({ ok: [1, 2] });
      expect(JSON.parse(zlib.inflateSync(fs.readFileSync(file)).toString())).toEqual({
        ok: [1, 2],
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("collects record results with error and default diagnostic paths", () => {
    const result = collectRecordResults(
      [1, "bad", 3],
      (item) => {
        if (typeof item !== "number") throw "not a number";
        return item * 2;
      },
      {
        reasonCode: "TEST_INVALID",
        getDetails: (item) => ({ raw: item }),
      },
    );
    expect(result).toEqual({
      records: [2, 6],
      diagnostics: [
        {
          code: "TEST_INVALID",
          record: 1,
          raw: "bad",
          reason: "not a number",
        },
      ],
    });

    const fallback = collectRecordResults(
      ["x"],
      () => {
        throw new Error("boom");
      },
    );
    expect(fallback.diagnostics).toEqual([
      { code: "INGEST_RECORD_INVALID", record: 0, reason: "boom" },
    ]);
  });
});

describe("ingestPipelineCore CSV parsing", () => {
  it("handles BOM, CRLF, quotes, blank lines, and trailing records", () => {
    const parsed = parseCsv(
      '\uFEFFid,name,note\r\n1,"A, B","quote ""inside"""\r\n\r\n2,plain,"multi\r\nline"\r\n3,last,ok',
    );
    expect(parsed.rows).toEqual([
      { id: "1", name: "A, B", note: 'quote "inside"' },
      { id: "2", name: "plain", note: "multi\r\nline" },
      { id: "3", name: "last", note: "ok" },
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parseCsv("")).toEqual({ rows: [], errors: [] });
    expect(parseCsv("id\n1\r\n").rows).toEqual([{ id: "1" }]);
  });

  it("quarantines malformed quoted fields and header errors", () => {
    const malformed = parseCsv('id,name\n1,"unterminated');
    expect(malformed.rows).toEqual([]);
    expect(malformed.errors[0]).toMatchObject({
      code: "CSV_RECORD_MALFORMED",
      line: 2,
      reason: "Unterminated quoted field.",
    });

    const invalidHeader = parseCsv('id,"id",\n1,2\n');
    expect(invalidHeader.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "CSV_HEADER_INVALID" }),
        expect.objectContaining({ code: "CSV_COLUMN_COUNT_MISMATCH" }),
      ]),
    );

    const mixed = parseCsv('id,name\n1,ok\n2,"bad"x\n3,bad"quote\n4,"multi\nline"\n');
    expect(mixed.rows).toEqual([
      { id: "1", name: "ok" },
      { id: "4", name: "multi\nline" },
    ]);
    expect(mixed.errors.map((entry) => entry.reason)).toEqual(
      expect.arrayContaining([
        "Unexpected character after a closing quote.",
        "Quote found inside an unquoted field.",
      ]),
    );

    const repeatedError = parseCsv('id,name\n1,bad"x"y\n');
    expect(repeatedError.errors).toEqual([
      expect.objectContaining({
        code: "CSV_RECORD_MALFORMED",
        reason: "Quote found inside an unquoted field.",
      }),
    ]);

    const malformedHeader = parseCsv('id,"name\n1,2\n');
    expect(malformedHeader.errors.some((entry) => entry.code === "CSV_HEADER_INVALID")).toBe(
      true,
    );
  });

  it("prefixes file paths on parseCsvFile errors and reads CSV directories", () => {
    const dir = makeTempDir();
    try {
      const csvFile = path.join(dir, "input.csv");
      fs.writeFileSync(csvFile, "id,name\n1\n");
      const parsed = parseCsvFile(csvFile);
      expect(parsed.errors[0].file).toBe(csvFile);

      expect(loadNutrientRanks(dir)).toEqual(new Map());
      expect(loadNutrientRanks([{ id: "1003", rank: "10" }, { id: "x", rank: "2" }])).toEqual(
        new Map([[1003, 10]]),
      );

      const rankFile = path.join(dir, "nutrient_466ab9d0.csv");
      fs.writeFileSync(rankFile, "id,rank\n1008,100\n1003,bad\n");
      expect(loadNutrientRanks(dir)).toEqual(new Map([[1008, 100]]));

      fs.writeFileSync(rankFile, 'id,rank\n1008,"bad\n');
      expect(() => loadNutrientRanks(dir)).toThrow(IngestDataError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("ingestPipelineCore numeric and portion helpers", () => {
  it("rounds values and normalizes units and amounts", () => {
    expect(roundNum(12.3456)).toBe(12.35);
    expect(roundNum(0.000412)).toBe(0.00041);
    expect(roundNum(-1)).toBe(0);
    expect(roundNum("2")).toBe(0);
    expect(roundNum(Number.NaN)).toBe(0);
    expect(roundNum(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeUnit("mcg")).toBe("µg");
    expect(normalizeUnit("μg")).toBe("µg");
    expect(normalizeUnit("unknown")).toBe("unknown");
    expect(normalizeUnit(undefined)).toBe("");

    expect(convertAmountToTargetUnit(-2, "mg", "µg")).toBe(0);
    expect(convertAmountToTargetUnit(2, "mg", "")).toBe(2);
    expect(convertAmountToTargetUnit(2, "mg", "mg")).toBe(2);
    expect(convertAmountToTargetUnit(2, "mg", "µg")).toBe(2000);
    expect(convertAmountToTargetUnit(418.4, "kJ", "kcal")).toBeCloseTo(100);
    expect(convertAmountToTargetUnit(2, "mg", "kJ")).toBe(2);
  });

  it("singularizes and normalizes names and portion labels", () => {
    expect(singularize("berries")).toBe("berry");
    expect(singularize("potatoes")).toBe("potato");
    expect(singularize("boxes")).toBe("box");
    expect(singularize("apples")).toBe("apple");
    expect(singularize("glass")).toBe("glass");
    expect(singularize("ties")).toBe("tie");
    expect(normalizeCanonicalName("Roasted Potatoes, with Herbs!")).toBe(
      "roasted potato with herb",
    );
    expect(normalizeCanonicalName("")).toBe("");
    expect(normalizePortionLabelForDedup("1 cup, chopped (140 g)")).toBe(
      "1 cup chopped",
    );
    expect(canonicalPortionDedupKey("1 cup (140.5 g)")).toBe("1 cup");

    expect(areDuplicatePortions(["1", 1, "cup", "1 cup", "", 100], ["1", 1, "cup", "1 cup", "", 105])).toBe(true);
    expect(areDuplicatePortions(["1", 1, "cup", "1 cup", "", 100], ["1", 1, "cup", "1 slice", "", 105])).toBe(false);
    expect(areDuplicatePortions(["1", 1, "cup", "1 cup", "", 100], ["1", 1, "cup", "1 slice", "", 100.5])).toBe(true);
    expect(areDuplicatePortions(["1", 1, "cup", "", "", 100], ["1", 1, "cup", "", "", 105])).toBe(false);
    expect(areDuplicatePortions(undefined, undefined)).toBe(false);
  });

  it("writes quarantine reports only when diagnostics exist", () => {
    const dir = makeTempDir();
    try {
      const reportPath = path.join(dir, "nested", "quarantine.json");
      writeQuarantineReport(reportPath, []);
      expect(fs.existsSync(reportPath)).toBe(false);

      writeQuarantineReport(reportPath, [
        { code: "BAD", record: 2, reason: "broken", line: 2 },
        { line: 3 },
        {},
      ]);
      const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      expect(report.errors).toEqual([
        { code: "BAD", record: 2, line: 2, reason: "broken" },
        {
          code: "INGEST_VALIDATION_ERROR",
          record: 3,
          line: 3,
          reason: "Ingestion validation failed.",
        },
        {
          code: "INGEST_VALIDATION_ERROR",
          record: null,
          reason: "Ingestion validation failed.",
        },
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
