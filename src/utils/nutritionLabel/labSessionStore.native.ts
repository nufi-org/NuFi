import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";
import type { NutritionLabSessionRecord } from "./labSessions";
import { getFeatureFlag } from "../../components/shared/featureFlags";

const RECORDS_KEY = "@nufi/nutrition-label-lab/v1";
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 50;

export const saveNutritionLabRecord = async (
  record: NutritionLabSessionRecord,
  _cropBlob?: Blob,
  _candidateBlobs: Record<string, Blob> = {},
): Promise<NutritionLabSessionRecord> => {
  assertLabEnabled();
  const records = await readRecords();
  const next = [
    record,
    ...records.filter(({ frameId }) => frameId !== record.frameId),
  ];
  await writeRecords(next);
  return record;
};

export const listNutritionLabRecords = async (
  sessionId: string,
): Promise<NutritionLabSessionRecord[]> => {
  assertLabEnabled();
  return (await readRecords())
    .filter((record) => record.sessionId === sessionId)
    .sort((left, right) => left.createdAt - right.createdAt);
};

export const updateNutritionLabRecord = async (
  sessionId: string,
  frameId: string,
  update: (record: NutritionLabSessionRecord) => NutritionLabSessionRecord,
): Promise<void> => {
  assertLabEnabled();
  const records = await readRecords();
  const index = records.findIndex(
    (record) =>
      record.sessionId === sessionId && record.frameId === frameId,
  );
  if (index < 0) throw new Error("The local nutrition scan record was not found.");
  records[index] = update(records[index]!);
  await writeRecords(records);
};

export const getNutritionLabCrop = async (
  record: NutritionLabSessionRecord,
): Promise<Uint8Array | null> => {
  assertLabEnabled();
  if (!record.cropRef) return null;
  const file = new File(record.cropRef);
  if (!file.exists) return null;
  return new Uint8Array(await file.arrayBuffer());
};

export const getNutritionLabArtifact = async (
  uri: string,
): Promise<Uint8Array | null> => {
  assertLabEnabled();
  const file = new File(uri);
  if (!file.exists) return null;
  return new Uint8Array(await file.arrayBuffer());
};

export const cleanupNutritionLabRecords = async (): Promise<void> => {
  await readRecords();
};

const collectSessionArtifactUris = (
  records: NutritionLabSessionRecord[],
): Set<string> =>
  new Set(
    records.flatMap((record) => [
      ...(record.cropRef ? [record.cropRef] : []),
      ...record.result.diagnostics.candidateUris.map(({ uri }) => uri),
    ]),
  );

const deleteSessionArtifactUri = ({ uri }: { uri: string }): boolean => {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
    return true;
  } catch (error) {
    console.warn("Unable to remove a nutrition-label artifact.", error);
    return false;
  }
};

const errorMessageOr = (
  error: unknown,
  { fallback }: { fallback: string },
): string => (error instanceof Error ? error.message : fallback);

export const clearAllNutritionLabRecords = async (): Promise<{
  deleted: number;
  failed: number;
  error?: string;
}> => {
  let records: NutritionLabSessionRecord[] = [];
  try {
    records = await readRecords();
  } catch (error) {
    return { deleted: 0, failed: 1, error: errorMessageOr(error, { fallback: "lab_records_read_failed" }) };
  }
  let failed = 0;
  for (const uri of collectSessionArtifactUris(records)) {
    if (!deleteSessionArtifactUri({ uri })) failed += 1;
  }
  try {
    await AsyncStorage.removeItem(RECORDS_KEY);
  } catch (error) {
    return {
      deleted: records.length,
      failed: failed + 1,
      error: errorMessageOr(error, { fallback: "lab_records_clear_failed" }),
    };
  }
  return { deleted: records.length, failed };
};

const readRecords = async (): Promise<NutritionLabSessionRecord[]> => {
  const raw = await AsyncStorage.getItem(RECORDS_KEY);
  let records: NutritionLabSessionRecord[] = [];
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (Array.isArray(value)) {
        records = value.filter(isRecord);
      }
    } catch {
      await AsyncStorage.removeItem(RECORDS_KEY);
    }
  }
  const kept = records
    .filter((record) => Date.now() - record.createdAt <= RETENTION_MS)
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, MAX_RECORDS);
  const removed = records.filter(
    (record) => !kept.some(({ frameId }) => frameId === record.frameId),
  );
  const expiredUris = new Set(
    removed.flatMap((record) => [
      ...(record.cropRef ? [record.cropRef] : []),
      ...record.result.diagnostics.candidateUris.map(({ uri }) => uri),
    ]),
  );
  for (const uri of expiredUris) {
    try {
      new File(uri).delete();
    } catch (error) {
      console.warn("Unable to remove an expired nutrition-label artifact.", error);
    }
  }
  if (kept.length !== records.length) await writeRecords(kept);
  return kept;
};

const writeRecords = async (
  records: NutritionLabSessionRecord[],
): Promise<void> => {
  await AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(records));
};

const isRecord = (value: unknown): value is NutritionLabSessionRecord =>
  Boolean(value) &&
  typeof value === "object" &&
  typeof (value as NutritionLabSessionRecord).sessionId === "string" &&
  typeof (value as NutritionLabSessionRecord).frameId === "string" &&
  typeof (value as NutritionLabSessionRecord).createdAt === "number";

const assertLabEnabled = (): void => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new Error("Nutrition-label lab mode is disabled.");
  }
};
