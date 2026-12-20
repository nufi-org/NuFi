import {
  VOICE_PREVIEW_DURATION_MS,
  computeVoiceItemMultiplier,
  getQuickOptionsForUnit,
  parseVoiceMealTranscript,
} from "../voiceMealParser";
import type { FoodItem } from "../voiceMatcher";

const SAMPLE_CATALOG: FoodItem[] = [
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
    id: "local-egg",
    name: "Egg, boiled",
    name_en: "Egg, boiled",
    name_ar: "بيض مسلوق",
    calories: 155,
    protein: 12.6,
    carbs: 1.1,
    fat: 10.6,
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
    id: "local-oats",
    name: "Oats, cooked",
    name_en: "Oats, cooked",
    name_ar: "شوفان مطبوخ",
    calories: 71,
    protein: 2.5,
    carbs: 12,
    fat: 1.5,
  },
  {
    id: "usda-koshari",
    name: "Koshari",
    name_en: "Koshari",
    name_ar: "كشري",
    calories: 180,
    protein: 6,
    carbs: 34,
    fat: 2.5,
  },
  {
    id: "usda-shawarma",
    name: "Chicken Shawarma",
    name_en: "Chicken Shawarma",
    name_ar: "شاورما دجاج",
    calories: 240,
    protein: 18,
    carbs: 20,
    fat: 9,
  },
  {
    id: "usda-fries",
    name: "French fries",
    name_en: "French fries",
    name_ar: "بطاطس مقلية",
    calories: 312,
    protein: 3.4,
    carbs: 41,
    fat: 15,
  },
];

describe("parseVoiceMealTranscript", () => {
  it("conforms to output contract with 1000ms preview duration and preserves raw transcript", () => {
    const raw = "لو سمحت يعني اكلت 2 تفاح وموزة تقريبا";
    const result = parseVoiceMealTranscript(raw, SAMPLE_CATALOG);

    expect(result.transcript).toBe(raw);
    expect(result.preview_duration_ms).toBe(VOICE_PREVIEW_DURATION_MS);
    expect(result.preview_duration_ms).toBe(1000);
    expect(result.status).toBe("ready_for_review");
    expect(result.unmatched_segments).toEqual([]);
    expect(result.items).toHaveLength(2);

    expect(result.items[0]).toMatchObject({
      matched_meal_id: "local-apple",
      quantity: 2,
      unit: "piece",
      is_default_quantity: false,
      quick_options: [0.5, 1, 2, 3],
    });
    expect(result.items[1]).toMatchObject({
      matched_meal_id: "local-banana",
      quantity: 1,
      unit: "piece",
      is_default_quantity: true,
    });
    expect(result.items[1].needs_verification).toBe(true);
  });

  it("handles Arabic dual forms, Eastern digits, and filler words", () => {
    const raw = "اممم عايز اسجل بيضتين و ٢٠٠ جرام رز بني";
    const result = parseVoiceMealTranscript(raw, SAMPLE_CATALOG);

    expect(result.status).toBe("ready_for_review");
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      matched_meal_id: "local-egg",
      quantity: 2,
      unit: "piece",
      is_default_quantity: false,
    });
    expect(result.items[1]).toMatchObject({
      matched_meal_id: "local-brown-rice",
      quantity: 200,
      unit: "gram",
      is_default_quantity: false,
      quick_options: [100, 200, 300],
    });
  });

  it("supports order-invariant quantities (after meal name) and size modifiers", () => {
    const result = parseVoiceMealTranscript(
      "بطاطس وسط مع 3 شاورما",
      SAMPLE_CATALOG,
    );

    expect(result.status).toBe("ready_for_review");
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      matched_meal_id: "usda-fries",
      quantity: 1,
      unit: "serving",
    });
    expect(result.items[1]).toMatchObject({
      matched_meal_id: "usda-shawarma",
      quantity: 3,
      unit: "piece",
      is_default_quantity: false,
    });
  });

  it("splits ambiguous unseparated sequences like 'بطاطس وسط 3 شاورما' and lowers confidence", () => {
    const result = parseVoiceMealTranscript(
      "بطاطس وسط 3 شاورما",
      SAMPLE_CATALOG,
    );

    expect(result.status).toBe("ready_for_review");
    expect(result.items).toHaveLength(2);
    expect(result.items[0].matched_meal_id).toBe("usda-fries");
    expect(result.items[1].matched_meal_id).toBe("usda-shawarma");
    expect(result.items[1].quantity).toBe(3);
    expect(result.items[1].confidence).toBeLessThan(0.8);
    expect(result.items[1].needs_verification).toBe(true);
  });

  it("handles self-corrections and flags the corrected item for review", () => {
    const result = parseVoiceMealTranscript(
      "لا خليها 2 كشري قصدي 1 كشري",
      SAMPLE_CATALOG,
    );

    expect(result.status).toBe("ready_for_review");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      matched_meal_id: "usda-koshari",
      quantity: 1,
      is_default_quantity: false,
      was_self_corrected: true,
      needs_verification: true,
    });
    expect(result.items[0].confidence).toBeLessThanOrEqual(0.7);
  });

  it("handles quantity-only self-correction referencing the previous item", () => {
    const result = parseVoiceMealTranscript(
      "2 تفاح لا خليها 3",
      SAMPLE_CATALOG,
    );

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      matched_meal_id: "local-apple",
      quantity: 3,
      was_self_corrected: true,
      needs_verification: true,
    });
  });

  it("never hallucinates foods outside the catalog and places unknown items in unmatched_segments", () => {
    const result = parseVoiceMealTranscript(
      "أكلت طبق زلابيا غريبة",
      SAMPLE_CATALOG,
    );

    expect(result.status).toBe("no_matches");
    expect(result.items.every((i) => i.matched_meal_id === null)).toBe(true);
    expect(result.unmatched_segments.length).toBeGreaterThan(0);
  });

  it("returns empty_transcript for blank or filler-only input", () => {
    const result = parseVoiceMealTranscript("اممم لو سمحت يعني", SAMPLE_CATALOG);
    expect(result.status).toBe("empty_transcript");
    expect(result.items).toEqual([]);
  });

  it("computes quick options and multipliers accurately", () => {
    expect(getQuickOptionsForUnit("piece")).toEqual([0.5, 1, 2, 3]);
    expect(getQuickOptionsForUnit("gram")).toEqual([100, 200, 300]);
    expect(computeVoiceItemMultiplier({ quantity: 200, unit: "gram" })).toBe(2);
    expect(computeVoiceItemMultiplier({ quantity: 2, unit: "piece" })).toBe(2);
    expect(computeVoiceItemMultiplier({ quantity: 0.5, unit: "piece" })).toBe(0.5);
  });
});
