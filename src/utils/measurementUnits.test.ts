import {
  ACTIVITY_LEVELS,
  calculateBMR,
  calculateTDEE,
  convertAgeToYears,
  convertCmToHeightUnit,
  convertFeetInchesToCm,
  convertHeightToCm,
  convertKgToWeightUnit,
  convertWeightToKg,
  convertYearsToAgeUnit,
  findClosestWheelOptionValue,
  formatTotalInchesAsFeetInches,
  getActivityLevelByKey,
  getAgeWheelOptions,
  getDefaultAgeForUnit,
  getDefaultHeightForUnit,
  getDefaultWeightForUnit,
  getHeightWheelOptions,
  getWeightWheelOptions,
} from "./measurementUnits";

describe("measurementUnits", () => {
  it("provides realistic average defaults for every unit", () => {
    expect(getDefaultWeightForUnit("kg")).toBe(70);
    expect(getDefaultWeightForUnit("lb")).toBe(154);
    expect(getDefaultWeightForUnit("st")).toBe(11);

    expect(getDefaultHeightForUnit("cm")).toBe(175);
    expect(getDefaultHeightForUnit("in")).toBe(69);
    expect(getDefaultHeightForUnit("ft")).toBe(69);

    expect(getDefaultAgeForUnit("yrs", 2026)).toBe(20);
    expect(getDefaultAgeForUnit("birthYear", 2026)).toBe(2006);
    expect(getDefaultAgeForUnit("months", 2026)).toBe(240);
  });

  it("converts weight units to canonical kilograms", () => {
    expect(convertWeightToKg(70, "kg")).toBe(70);
    expect(convertWeightToKg(154, "lb")).toBeCloseTo(69.9, 1);
    expect(convertWeightToKg(11, "st")).toBeCloseTo(69.9, 1);
  });

  it("converts canonical kilograms back to weight display units", () => {
    expect(convertKgToWeightUnit(70, "kg")).toBe(70);
    expect(convertKgToWeightUnit(70, "lb")).toBe(154);
    expect(convertKgToWeightUnit(70, "st")).toBe(11);
  });

  it("converts height units (cm, in, ft/in) to canonical centimeters", () => {
    expect(convertHeightToCm(175, "cm")).toBe(175);
    expect(convertHeightToCm(69, "in")).toBeCloseTo(175.3, 1);
    expect(convertHeightToCm(6, "ft")).toBeCloseTo(182.9, 1);
    expect(convertFeetInchesToCm(5, 9)).toBeCloseTo(175.3, 1);
    expect(convertCmToHeightUnit(175, "ft")).toBe(69);
    expect(formatTotalInchesAsFeetInches(69)).toBe(`5' 9"`);
  });

  it("converts age units (years, birth year, months) to canonical years", () => {
    expect(convertAgeToYears(20, "yrs", 2026)).toBe(20);
    expect(convertAgeToYears(2006, "birthYear", 2026)).toBe(20);
    expect(convertAgeToYears(240, "months", 2026)).toBe(20);
    expect(convertYearsToAgeUnit(20, "birthYear", 2026)).toBe(2006);
    expect(convertYearsToAgeUnit(20, "months", 2026)).toBe(240);
  });

  it("builds bounded wheel options and resolves closest option value", () => {
    const kgOptions = getWeightWheelOptions("kg");
    expect(kgOptions[0].value).toBe(20);
    expect(kgOptions[kgOptions.length - 1].value).toBe(500);

    const ftOptions = getHeightWheelOptions("ft");
    expect(ftOptions.find((opt) => opt.value === 69)?.label).toBe(`5' 9"`);

    const ageOptions = getAgeWheelOptions("birthYear", 2026);
    expect(ageOptions[0].value).toBe(1906);
    expect(ageOptions[ageOptions.length - 1].value).toBe(2025);

    expect(findClosestWheelOptionValue(kgOptions, 70.3)).toBe(70);
  });

  it("scales total daily calories realistically across activity levels", () => {
    const bmr = calculateBMR(70, 175, 20, "male");
    expect(bmr).toBeCloseTo(1698.75, 2);

    const sedentaryTdee = calculateTDEE(bmr, ACTIVITY_LEVELS[0].factor);
    const moderateTdee = calculateTDEE(bmr, getActivityLevelByKey("moderate").factor);
    const extraTdee = calculateTDEE(bmr, ACTIVITY_LEVELS[4].factor);

    expect(sedentaryTdee).toBe(2039);
    expect(moderateTdee).toBe(2633);
    expect(extraTdee).toBe(3228);
    expect(extraTdee).toBeGreaterThan(moderateTdee);
    expect(moderateTdee).toBeGreaterThan(sedentaryTdee);
  });
});
