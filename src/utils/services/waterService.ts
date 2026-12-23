import Storage from "@/src/storage";
import {
  normalizeConsumedAtPayload,
  resolveRecordConsumedAtIso,
  resolveRecordConsumedDay,
} from "@/src/utils/consumedAt";
import { dateKey, readWaterIntakes } from "./mealsService";

export type WaterIntake = {
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
};

export const fetchWater = async (date: string) => {
  const targetDay = dateKey(date);
  const dailyIntakes = readWaterIntakes().filter(
    (intake) => resolveRecordConsumedDay(intake) === targetDay,
  );
  return {
    date: targetDay,
    daily_intakes: dailyIntakes.map((intake) => {
      const effectiveIso =
        resolveRecordConsumedAtIso(intake) ?? intake.createdAt;
      return {
        createdAt: new Date(intake.createdAt),
        consumedAt: effectiveIso,
        timezone: intake.timezone,
        utcOffsetMinutes: intake.utcOffsetMinutes,
        ml: intake.ml,
      };
    }),
    daily_total: dailyIntakes.reduce((total, intake) => total + intake.ml, 0),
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
  const normalized = normalizeConsumedAtPayload(
    consumedAt ?? date ?? new Date(),
    { timezone, utcOffsetMinutes },
  );
  const intakes = readWaterIntakes();
  intakes.push({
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
