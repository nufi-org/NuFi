import { calculateBMI, getBmiCategory } from "./bmi";
import type { User } from "@/src/query/hooks/useMe";

const createUser = (weight: number, height: number): User => ({
  email: "",
  firstName: "Test",
  lastName: "User",
  age: 30,
  gender: "other",
  weight,
  height,
  nutritionalNeed: { calories: 0, carbs: 0, protein: 0, fat: 0 },
  weightHistory: [],
});

describe("BMI utilities", () => {
  it("calculates BMI from weight and height", () => {
    expect(calculateBMI(createUser(70, 175))).toBe("22.86");
  });

  it("returns a safe category for invalid measurements", () => {
    expect(calculateBMI(createUser(0, 175))).toBe("N/A");
    expect(getBmiCategory(0)).toBe("Invalid BMI");
  });

  it("classifies standard BMI categories", () => {
    expect(getBmiCategory(18)).toBe("Underweight");
    expect(getBmiCategory(22)).toBe("Normal");
    expect(getBmiCategory(27)).toBe("Overweight");
  });
});
