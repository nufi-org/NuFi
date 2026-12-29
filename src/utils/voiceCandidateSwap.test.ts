import type { VoiceParsedItem } from "./voiceMealParser";
import type { FoodItem } from "./voiceMatcher";
import { swapVoiceItemCandidate } from "./voiceCandidateSwap";

const food = (overrides: Partial<FoodItem> = {}): FoodItem => ({
  id: "food-1",
  name: "Test Food",
  calories: 100,
  protein: 5,
  carbs: 10,
  fat: 2,
  ...overrides,
});

const item = (overrides: Partial<VoiceParsedItem> = {}): VoiceParsedItem => ({
  raw_name: "test",
  matched_meal_id: "old",
  quantity: 2,
  unit: "piece",
  is_default_quantity: false,
  confidence: 0.4,
  quick_options: [1, 2],
  alternatives: [],
  matched_food: { id: "old", name: "Old", calories: 100, protein: 1, carbs: 1, fat: 1 },
  ...overrides,
});

describe("swapVoiceItemCandidate", () => {
  it("keeps valid quantity and unit when the new food has no measurements", () => {
    const result = swapVoiceItemCandidate(item({ meal_slot: "lunch" }), food());

    expect(result.matched_meal_id).toBe("food-1");
    expect(result.matched_food?.id).toBe("food-1");
    expect(result.quantity).toBe(2);
    expect(result.unit).toBe("piece");
    expect(result.matched_portion).toBeUndefined();
    expect(result.confidence).toBe(0.85);
    expect(result.needs_verification).toBe(false);
    expect(result.meal_slot).toBe("lunch");
  });

  it("resets gram quantities to 100 when switching away from grams without measurements", () => {
    const result = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 250, is_default_quantity: true }),
      food(),
    );
    expect(result.unit).toBe("gram");
    expect(result.quantity).toBe(250);
    expect(result.needs_verification).toBe(true);

    const fromPiece = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 0, is_meal_slot_manual: true }),
      food(),
    );
    expect(fromPiece.quantity).toBe(100);
    expect(fromPiece.is_meal_slot_manual).toBe(true);
  });

  it("maps gram unit to default 100 and invalid quantity safely", () => {
    const result = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: Number.NaN }),
      food(),
    );
    expect(result.quantity).toBe(100);
    expect(result.needs_verification).toBe(false);
  });

  it("matches a measurement portion and preserves the resolved unit", () => {
    const newFood = food({
      measurements: [
        { type: "cup", unit: 240, description: "1 cup" },
        { type: "piece", unit: 60, description: "1 piece" },
      ],
    });
    const result = swapVoiceItemCandidate(item({ unit: "cup", quantity: 1 }), newFood);

    expect(result.matched_portion).toBeDefined();
    expect(result.unit).toBe("cup");
    expect(result.quantity).toBe(1);
  });

  it("falls back to a piece measurement, then first measurement, with unit conversion", () => {
    const pieceFood = food({
      measurements: [
        { type: "slice", unit: 30, description: "1 slice" },
        { type: "piece", unit: 55, description: "1 piece" },
      ],
    });
    const pieceResult = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 20 }),
      pieceFood,
    );
    expect(pieceResult.matched_portion).toMatchObject({ type: "piece" });
    expect(pieceResult.unit).toBe("piece");
    expect(pieceResult.quantity).toBe(1);

    const sliceFood = food({
      measurements: [{ type: "slice", unit: 30, description: "1 slice" }],
    });
    const gramSwitch = swapVoiceItemCandidate(
      item({ unit: "piece", quantity: 3 }),
      sliceFood,
    );
    expect(gramSwitch.unit).toBe("slice");
    expect(gramSwitch.quantity).toBe(3);

    const toGram = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 3 }),
      sliceFood,
    );
    expect(toGram.unit).toBe("slice");
    expect(toGram.quantity).toBe(1);
  });

  it("maps measurement types and unknown types to serving", () => {
    const unknownFood = food({
      measurements: [{ type: "weird", unit: 45, description: "1 weird" }],
    });
    const result = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 30 }),
      unknownFood,
    );
    expect(result.unit).toBe("serving");
    expect(result.quantity).toBe(1);

    const pieceFood = food({
      measurements: [{ type: "piece", unit: 45, description: "1 piece" }],
    });
    const gramResult = swapVoiceItemCandidate(
      item({ unit: "gram", quantity: 30 }),
      pieceFood,
    );
    expect(gramResult.unit).toBe("piece");
    expect(gramResult.quantity).toBe(1);
  });

  it("marks verification required when nutrition is invalid", () => {
    const invalid = food({ calories: -1 });
    const result = swapVoiceItemCandidate(item(), invalid);
    expect(result.needs_verification).toBe(true);
    expect(result.confidence).toBe(0.85);
  });

  it("normalizes high confidence values and keeps the larger of both", () => {
    expect(swapVoiceItemCandidate(item({ confidence: 50 }), food()).confidence).toBe(0.85);
    expect(swapVoiceItemCandidate(item({ confidence: 99 }), food()).confidence).toBe(0.99);
    expect(swapVoiceItemCandidate(item({ confidence: Number.NaN }), food()).confidence).toBe(1);
  });
});
