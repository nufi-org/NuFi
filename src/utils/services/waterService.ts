import Storage from "@/src/storage";
import {
  normalizeConsumedAtPayload,
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import { dateKey, readWaterIntakes } from "./mealsService";

export type WaterIntake = {
  id?: string;
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
};

const MAX_SINGLE_WATER_ENTRY_ML = 5000;
const MAX_DAILY_WATER_SUM_ML = 12000;

export const fetchWater = async (date: string) => {
  const targetDay = dateKey(date);
  const seenKeys = new Set<string>();
  const dailyIntakes: WaterIntake[] = [];
  let dailyTotal = 0;

  for (const intake of readWaterIntakes()) {
    if (resolveRecordConsumedDay(intake) !== targetDay) continue;
    const ml =
      typeof intake.ml === "number" && Number.isFinite(intake.ml) ? intake.ml : 0;
    if (ml <= 0 || ml > MAX_SINGLE_WATER_ENTRY_ML) continue;

    const dedupeKey =
      typeof intake.id === "string" && intake.id.trim().length > 0
        ? `id:${intake.id.trim()}`
        : intake.consumedAt
          ? `ts:${targetDay}|${intake.consumedAt}|${ml}`
          : null;
    if (dedupeKey) {
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
    }
    dailyIntakes.push(intake);
    dailyTotal = Math.min(MAX_DAILY_WATER_SUM_ML, dailyTotal + ml);
  }

  return {
    date: targetDay,
    daily_intakes: dailyIntakes.map((intake) => {
      const effectiveIso =
        resolveRecordConsumedAtIso(intake) ?? intake.createdAt;
      return {
        id: intake.id,
        createdAt: new Date(intake.createdAt),
        consumedAt: effectiveIso,
        timezone: intake.timezone,
        utcOffsetMinutes: intake.utcOffsetMinutes,
        ml: intake.ml,
      };
    }),
    daily_total: dailyTotal,
  };
};

export const addWater = async ({
  amount,
  date,
  consumedAt,
  timezone,
  utcOffsetMinutes,
}: {
  amount: number;
  date?: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
}) => {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Water amount must be greater than zero.");
  }
  if (amount > MAX_SINGLE_WATER_ENTRY_ML) {
    throw new Error(
      `Single water entry exceeds safe limit (${MAX_SINGLE_WATER_ENTRY_ML} ml).`,
    );
  }
  const normalized = normalizeConsumedAtPayload(
    consumedAt ?? date ?? new Date(),
    { timezone, utcOffsetMinutes },
  );
  const intakes = readWaterIntakes();
  intakes.push({
    id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    consumedAt: normalized.consumedAt,
    timezone: normalized.timezone,
    utcOffsetMinutes: normalized.utcOffsetMinutes,
    day: normalized.day,
    ml: amount,
  });
  Storage.setItem("WATER_INTAKES", JSON.stringify(intakes));
  return fetchWater(normalized.day);
};
