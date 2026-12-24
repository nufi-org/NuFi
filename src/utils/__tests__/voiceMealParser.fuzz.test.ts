import {
  computeVoiceItemMultiplier,
  parseVoiceMealTranscript,
} from "../voiceMealParser";
import { buildItemWithMeta } from "../voiceMealParser/stages/buildItem";
import { levenshteinDistance } from "../voiceMealParser/stages/matchAndScore";
import type { FoodItem } from "../voiceMatcher";

const FUZZ_CATALOG: FoodItem[] = [
  {
    id: "local-apple",
    name: "Apple",
    name_en: "Apple",
    name_ar: "تفاح",
    calories: 52,
    protein: 0.3,
    carbs: 13.8,
    fat: 0.2,
  },
  {
    id: "local-banana",
    name: "Banana",
    name_en: "Banana",
    name_ar: "موز",
    calories: 89,
    protein: 1.1,
    carbs: 22.8,
    fat: 0.3,
  },
  {
    id: "local-chicken",
    name: "Chicken breast, cooked",
    name_en: "Chicken breast, cooked",
    name_ar: "صدر دجاج مطبوخ",
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
  },
  {
    id: "local-brown-rice",
    name: "Brown rice, cooked",
    name_en: "Brown rice, cooked",
    name_ar: "أرز بني مطبوخ",
    calories: 123,
    protein: 2.7,
    carbs: 25.6,
    fat: 1,
  },
  {
    id: "usda-warak-enab",
    name: "Stuffed grape leaves",
    name_en: "Stuffed grape leaves",
    name_ar: "ورق عنب",
    calories: 140,
    protein: 3.1,
    carbs: 22,
    fat: 4.5,
  },
];

const createSeededRng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const FRAGMENTS = [
  "تفاح",
  "تفاحتين",
  "موز",
  "وموزة",
  "و٢٠٠جم",
  "صدور دجاج",
  "ورز بني",
  "ورق عنب",
  "2",
  "٣",
  "150g",
  "1.5kg",
  "ربع",
  "نص",
  "كوب",
  "طبق",
  "وسط",
  "كبير",
  "و",
  "مع",
  "لو سمحت",
  "يعني",
  "لا خليها",
  "قصدي",
  "أكلة_عشوائية",
  "x",
  "،",
];

describe("voiceMealParser fuzz, bounds, and internal metadata invariants", () => {
  it("never throws, hangs, or produces NaN across 150 randomized Arabic/English transcripts", () => {
    const rand = createSeededRng(20261224);

    for (let run = 0; run < 150; run++) {
      const length = 1 + Math.floor(rand() * 14);
      const tokens: string[] = [];
      for (let i = 0; i < length; i++) {
        tokens.push(FRAGMENTS[Math.floor(rand() * FRAGMENTS.length)]);
      }
      const transcript = tokens.join(" ");
      const result = parseVoiceMealTranscript(transcript, FUZZ_CATALOG);

      expect(["ready_for_review", "no_matches", "empty_transcript"]).toContain(
        result.status,
      );
      expect(result.preview_duration_ms).toBe(1000);

      for (const item of result.items) {
        expect(Number.isFinite(item.quantity)).toBe(true);
        expect(item.quantity).toBeGreaterThan(0);
        expect(Number.isFinite(item.confidence)).toBe(true);
        expect(item.confidence).toBeGreaterThanOrEqual(0.1);
        expect(item.confidence).toBeLessThanOrEqual(0.99);
        expect(item.quick_options.length).toBeGreaterThan(0);
        expect(item.quick_options.every((q) => Number.isFinite(q) && q > 0)).toBe(
          true,
        );
        const mult = computeVoiceItemMultiplier(item);
        expect(Number.isFinite(mult)).toBe(true);
        expect(mult).toBeGreaterThan(0);
        expect("reasons" in item).toBe(false);
        expect("matchedBy" in item).toBe(false);
      }
    }
  });

  it("bounds worst-case execution cleanly on huge/degenerate inputs and preserves debug metadata internally", () => {
    const longNoise = "ا".repeat(1500) + " و " + "banana ".repeat(80);
    const start = Date.now();
    const res = parseVoiceMealTranscript(longNoise, FUZZ_CATALOG);
    const elapsedMs = Date.now() - start;

    expect(elapsedMs).toBeLessThan(1500);
    expect(["ready_for_review", "no_matches"]).toContain(res.status);
    expect(levenshteinDistance("a".repeat(200), "b".repeat(200), 2)).toBeLessThanOrEqual(
      64,
    );

    const built = buildItemWithMeta("2 تفاح", FUZZ_CATALOG, {
      wasSelfCorrected: true,
    });
    expect(built).not.toBeNull();
    expect(built?.meta.matchedBy).toBe("catalog");
    expect(built?.meta.reasons).toContain("self_corrected");
    expect("reasons" in (built?.item ?? {})).toBe(false);
  });
});
