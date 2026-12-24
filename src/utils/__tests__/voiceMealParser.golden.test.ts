import {
  VOICE_PREVIEW_DURATION_MS,
  computeVoiceItemMultiplier,
  getQuickOptionsForUnit,
  parseVoiceMealTranscript,
} from "../voiceMealParser";
import type { FoodItem } from "../voiceMatcher";

const GOLDEN_CATALOG: FoodItem[] = [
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

describe("voiceMealParser golden characterization", () => {
  it("matches golden outputs across Arabic conjunctions, attached waw, digits, compact units, fillers, and self-corrections", () => {
    const transcripts = [
      "",
      "   ",
      "لو سمحت يعني اممم خلاص بس",
      "اكلت 2 تفاح وموزة وتفاحة",
      "عايز اسجل ٢٠٠جم صدور دجاج وكوبين شوفان",
      "بيضتين و 1.5kg رز بني",
      "بطاطس وسط 3 شاورما",
      "ورق عنب وبيض مسلوق",
      "2 تفاح لا خليها 3",
      "لا خليها 2 كشري قصدي 1 كشري",
      "I ate 150g chicken breast and half cup oats plus two bananas",
      "اكلت طبق زلابيا بالسكر",
    ];

    const outputs = transcripts.map((transcript) => ({
      transcript,
      result: parseVoiceMealTranscript(transcript, GOLDEN_CATALOG),
    }));

    expect(outputs).toMatchSnapshot();
    expect(VOICE_PREVIEW_DURATION_MS).toBe(1000);
    expect(getQuickOptionsForUnit("tablespoon")).toEqual([1, 2, 3, 4]);
    expect(computeVoiceItemMultiplier({ quantity: 0, unit: "gram" })).toBe(0.01);
  });
});
