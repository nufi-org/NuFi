import type { UnknownRecord } from "./types";

export const isRecord = (value: unknown): value is UnknownRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const toFiniteNonNegative = (value: unknown): number => {
  if (isRecord(value)) {
    return toFiniteNonNegative(
      value.amount ?? value.value ?? value.quantity ?? value.grams ?? value.unit,
    );
  }
  if (typeof value === "string") {
    const normalized = value.replace(",", ".");
    const match = normalized.match(/-?\d+(?:\.\d+)?/);
    if (!match) return 0;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

interface NumericValueParams {
  value: number;
}

export const roundValue = ({ value }: NumericValueParams): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 100) return Math.round(value * 10) / 10;
  if (value >= 1) return Math.round(value * 100) / 100;
  if (value >= 0.01) return Math.round(value * 1000) / 1000;
  return Number(value.toPrecision(3));
};

export const normalizeText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

export const pickString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    const text = normalizeText(value);
    if (text) return text;
  }
  return undefined;
};

export const splitAliases = (value: unknown): string[] => {
  if (typeof value === "string") {
    return value
      .split(/[,;،|]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.flatMap(splitAliases);
  }
  if (isRecord(value)) {
    return Object.values(value).flatMap(splitAliases);
  }
  return [];
};

interface HashStringParams {
  input: string;
}

export const hashString = ({ input }: HashStringParams): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

export const stableSyntheticId = ({ input }: HashStringParams): number =>
  500_000_000 + (hashString({ input }) % 400_000_000);

const UNIT_ALIASES = new Map<string, string>();

interface RegisterUnitAliasesParams {
  unit: string;
  aliases: readonly string[];
}

const registerUnitAliases = ({
  unit,
  aliases,
}: RegisterUnitAliasesParams) => {
  for (const alias of aliases) UNIT_ALIASES.set(alias, unit);
};

registerUnitAliases({
  unit: "mcg",
  aliases: ["mcg", "ug", "microgram", "micrograms", "مكغ", "مايكروغرام"],
});
registerUnitAliases({
  unit: "mg",
  aliases: ["mg", "milligram", "milligrams", "ملغ", "مغ"],
});
registerUnitAliases({
  unit: "g",
  aliases: ["g", "gram", "grams", "غرام", "جرام", "غ", "جم"],
});
registerUnitAliases({
  unit: "iu",
  aliases: ["iu", "international unit", "units"],
});
registerUnitAliases({
  unit: "kcal",
  aliases: ["kcal", "cal", "calorie", "calories", "كالوري", "سعرة"],
});
registerUnitAliases({
  unit: "kj",
  aliases: ["kj", "kilojoule", "kilojoules", "كيلوجول"],
});
registerUnitAliases({
  unit: "percent",
  aliases: ["%", "percent", "dv", "%dv"],
});

export const normalizeUnit = (raw: unknown): string => {
  if (typeof raw !== "string") return "";
  const unit = raw.trim().toLowerCase().replace(/[μµ]/g, "u");
  if (!unit) return "";
  return UNIT_ALIASES.get(unit) ?? unit;
};

const UNIT_KEY_RULES: readonly [RegExp, string][] = [
  [/(^|_)(mcg|ug)$/, "mcg"],
  [/(^|_)mg$/, "mg"],
  [/(^|_)(g|grams?)$/, "g"],
  [/(^|_)kj$/, "kj"],
  [/(^|_)(kcal|cal|calories?)$/, "kcal"],
  [/(^|_)iu$/, "iu"],
  [/(^|_)(dv|percent)$/, "percent"],
];

interface InferUnitFromKeyParams {
  key: string;
}

export const inferUnitFromKey = ({ key }: InferUnitFromKeyParams): string => {
  const snake = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  for (const [pattern, unit] of UNIT_KEY_RULES) {
    if (pattern.test(snake)) return unit;
  }
  return "";
};

interface ParseStringAmountParams {
  value: string;
  currentUnit: string;
}

const parseStringAmount = ({
  value,
  currentUnit,
}: ParseStringAmountParams): { amount: number; unit: string } => {
  const match = value
    .replace(",", ".")
    .match(/(-?\d+(?:\.\d+)?)\s*([a-zA-Zμµ%]+)?/);
  if (!match) return { amount: 0, unit: currentUnit };
  const parsed = Number(match[1]);
  const amount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  const unit =
    currentUnit || !match[2] ? currentUnit : normalizeUnit(match[2]);
  return { amount, unit };
};

interface ParseRecordAmountParams {
  value: UnknownRecord;
  currentUnit: string;
}

const parseRecordAmount = ({
  value,
  currentUnit,
}: ParseRecordAmountParams): { amount: number; unit: string } => ({
  amount: toFiniteNonNegative(
    value.amount ?? value.value ?? value.quantity ?? value.total,
  ),
  unit: normalizeUnit(value.unit ?? value.units ?? currentUnit),
});

interface ParseAmountAndUnitParams {
  value: unknown;
  explicitUnit?: unknown;
}

export const parseAmountAndUnit = ({
  value,
  explicitUnit,
}: ParseAmountAndUnitParams): { amount: number; unit: string } => {
  const unit = normalizeUnit(explicitUnit);
  if (isRecord(value)) return parseRecordAmount({ value, currentUnit: unit });
  if (typeof value === "string") {
    return parseStringAmount({ value, currentUnit: unit });
  }
  return { amount: toFiniteNonNegative(value), unit };
};

const CONVERSION_FACTORS: Record<string, number> = {
  g: 1,
  mg: 0.001,
  mcg: 0.000001,
};

interface UnitConversionParams {
  amount: number;
  fromUnit: string;
  toUnit: string;
}

interface IuConversionParams {
  amount: number;
  toUnit: string;
  nutrientId: number | undefined;
}

const convertMassUnit = ({
  amount,
  fromUnit,
  toUnit,
}: UnitConversionParams): number | null => {
  const from = CONVERSION_FACTORS[fromUnit];
  const to = CONVERSION_FACTORS[toUnit];
  if (!from || !to) return null;
  return (amount * from) / to;
};

const convertEnergyUnit = ({
  amount,
  fromUnit,
  toUnit,
}: UnitConversionParams): number | null => {
  if (fromUnit === "kj" && toUnit === "kcal") return amount / 4.184;
  if (fromUnit === "kcal" && toUnit === "kj") return amount * 4.184;
  return null;
};

interface IuFactorParams {
  amount: number;
  nutrientId: number | undefined;
}

const convertIuToMcg = ({
  amount,
  nutrientId,
}: IuFactorParams): number => {
  if (nutrientId === 1114) return amount / 40;
  if (nutrientId === 1106) return amount * 0.3;
  return amount;
};

const convertIuToMg = ({
  amount,
  nutrientId,
}: IuFactorParams): number => {
  if (nutrientId === 1109) return amount * 0.67;
  return amount;
};

const convertIuAmount = ({
  amount,
  toUnit,
  nutrientId,
}: IuConversionParams): number | null => {
  if (toUnit === "mcg") return convertIuToMcg({ amount, nutrientId });
  if (toUnit === "mg") return convertIuToMg({ amount, nutrientId });
  return null;
};

interface IdentityConversionParams {
  fromUnit: string;
  toUnit: string;
}

const isIdentityUnitConversion = ({
  fromUnit,
  toUnit,
}: IdentityConversionParams): boolean => {
  if (!fromUnit) return true;
  if (!toUnit) return true;
  return fromUnit === toUnit;
};

const convertMassOrEnergy = (params: UnitConversionParams): number | null => {
  const massConverted = convertMassUnit(params);
  if (massConverted !== null) return massConverted;
  return convertEnergyUnit(params);
};

interface ConvertUnitAmountParams extends UnitConversionParams {
  nutrientId?: number;
}

export const convertUnitAmount = ({
  amount,
  fromUnit,
  toUnit,
  nutrientId,
}: ConvertUnitAmountParams): number => {
  if (!(amount > 0)) return 0;
  if (isIdentityUnitConversion({ fromUnit, toUnit })) return amount;
  if (fromUnit === "percent") return 0;

  const converted = convertMassOrEnergy({ amount, fromUnit, toUnit });
  if (converted !== null) return converted;

  const iuConverted =
    fromUnit === "iu"
      ? convertIuAmount({ amount, toUnit, nutrientId })
      : null;
  return iuConverted ?? amount;
};
