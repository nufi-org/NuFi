export type ActiveUnitSelector = "weight" | "height" | "age" | null;
export type UnitField = Exclude<ActiveUnitSelector, null>;
export type ActiveUnitValue = "kg" | "lb" | "st" | "cm" | "in" | "ft" | "yrs" | "birthYear" | "months";
