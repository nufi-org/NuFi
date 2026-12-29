import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { createMMKV } from "react-native-mmkv";
import {
  VAULT_FIELDS,
  type AnalysisField,
  type AnalysisPayload,
  type LegacyVaultStorage,
  type VaultField,
  type VaultFields,
} from "./secureUserVault.types";

export { VAULT_FIELDS } from "./secureUserVault.types";
export type {
  AnalysisField,
  AnalysisPayload,
  LegacyVaultStorage,
  VaultField,
  VaultFields,
} from "./secureUserVault.types";

const KEY_ALIAS = "nufi.secure-user-vault.key.v1";
const VAULT_ID = "nufi.secure-user-vault.v1";
const INTEGRITY_KEY = "__nufi_vault_integrity_v1";
const INTEGRITY_VALUE = "nufi-secure-vault:aes-256:v1";
const KEY_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const cache: VaultFields = {};
let vault: ReturnType<typeof createMMKV> | undefined;
let initialization: Promise<void> | undefined;
let encryptionKeyPromise: Promise<string> | undefined;
let pendingWrites: Promise<void> = Promise.resolve();
let lastVaultError: "SECURE_VAULT_WRITE_FAILED" | undefined;

const assertVaultReady = () => {
  if (!vault) throw new Error("SECURE_VAULT_NOT_INITIALIZED");
  return vault;
};

const generateEncryptionKey = async () => {
  const randomBytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(randomBytes, (byte) => KEY_ALPHABET[byte & 63]).join("");
};

const loadEncryptionKey = (): Promise<string> => {
  if (encryptionKeyPromise) return encryptionKeyPromise;
  encryptionKeyPromise = (async () => {
    const storedKey = await SecureStore.getItemAsync(KEY_ALIAS);
    if (storedKey) return storedKey;

    const newKey = await generateEncryptionKey();
    await SecureStore.setItemAsync(KEY_ALIAS, newKey, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return newKey;
  })().catch((error: unknown) => {
    encryptionKeyPromise = undefined;
    throw error;
  });
  return encryptionKeyPromise;
};

type VaultInstance = NonNullable<typeof vault>;

const verifyVaultIntegrity = ({
  readyVault,
  existingKeys,
  storedIntegrity,
}: {
  readyVault: VaultInstance;
  existingKeys: string[];
  storedIntegrity: string | undefined;
}): void => {
  if (existingKeys.includes(INTEGRITY_KEY)) {
    if (storedIntegrity !== INTEGRITY_VALUE) {
      throw new Error("SECURE_VAULT_KEY_MISMATCH");
    }
  }
  if (storedIntegrity !== undefined) return;
  const hasExistingVaultFields = VAULT_FIELDS.some((field) =>
    existingKeys.includes(field),
  );
  if (!hasExistingVaultFields) return;
  const hasReadableVaultFields = VAULT_FIELDS.some(
    (field) => readyVault.getString(field) !== undefined,
  );
  if (!hasReadableVaultFields) {
    throw new Error("SECURE_VAULT_KEY_MISMATCH");
  }
};

const migrateLegacyVaultFields = ({
  readyVault,
  legacyStorage,
}: {
  readyVault: VaultInstance;
  legacyStorage?: LegacyVaultStorage;
}): void => {
  for (const field of VAULT_FIELDS) {
    const encryptedValue = readyVault.getString(field);
    if (encryptedValue !== undefined) cache[field] = encryptedValue;
    if (!legacyStorage) continue;
    migrateLegacyField({ readyVault, legacyStorage, field, encryptedValue });
  }
};

const migrateLegacyField = ({
  readyVault,
  legacyStorage,
  field,
  encryptedValue,
}: {
  readyVault: VaultInstance;
  legacyStorage: LegacyVaultStorage;
  field: VaultField;
  encryptedValue: string | undefined;
}): void => {
  const legacyValue = legacyStorage.getItem(field);
  if (legacyValue === undefined) return;
  if (encryptedValue === undefined) {
    readyVault.set(field, legacyValue);
    if (readyVault.getString(field) !== legacyValue) {
      throw new Error("SECURE_VAULT_MIGRATION_FAILED");
    }
    cache[field] = legacyValue;
  }
  legacyStorage.removeItem(field);
};

const queueVaultIntegrityFlush = (): Promise<void> => {
  pendingWrites = pendingWrites.then(async () => {
    const readyVault = assertVaultReady();
    for (const field of VAULT_FIELDS) {
      if (cache[field] !== undefined) readyVault.set(field, cache[field]!);
    }
    readyVault.set(INTEGRITY_KEY, INTEGRITY_VALUE);
    if (readyVault.getString(INTEGRITY_KEY) !== INTEGRITY_VALUE) {
      throw new Error("SECURE_VAULT_WRITE_FAILED");
    }
  });
  return pendingWrites;
};

const bootstrapVault = async (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  const encryptionKey = await loadEncryptionKey();
  vault = createMMKV({
    id: VAULT_ID,
    encryptionKey,
    encryptionType: "AES-256",
  });
  const existingKeys = vault.getAllKeys();
  const storedIntegrity = vault.getString(INTEGRITY_KEY);
  verifyVaultIntegrity({ readyVault: vault, existingKeys, storedIntegrity });
  migrateLegacyVaultFields({ readyVault: vault, legacyStorage });
  await queueVaultIntegrityFlush();
};

export const initializeSecureUserVault = (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  if (initialization) return initialization;
  initialization = bootstrapVault(legacyStorage).catch(() => {
    initialization = undefined;
    vault = undefined;
    throw new Error("SECURE_VAULT_INITIALIZATION_FAILED");
  });
  return initialization;
};

export const readVaultFields = async (
  fields: readonly VaultField[] = VAULT_FIELDS,
): Promise<VaultFields> => {
  const readyVault = assertVaultReady();
  const values: VaultFields = {};
  for (const field of fields) {
    const value = readyVault.getString(field);
    if (value !== undefined) {
      cache[field] = value;
      values[field] = value;
    }
  }
  return values;
};

export const writeVaultFields = async (fields: VaultFields): Promise<void> => {
  const readyVault = assertVaultReady();
  for (const [field, value] of Object.entries(fields) as [
    VaultField,
    string,
  ][]) {
    readyVault.set(field, value);
    if (readyVault.getString(field) !== value) {
      throw new Error("SECURE_VAULT_WRITE_FAILED");
    }
    cache[field] = value;
  }
  lastVaultError = undefined;
};

export const getCachedVaultField = (field: VaultField) => cache[field];

const queueVaultMutation = ({
  operation,
  logMessage,
}: {
  operation: () => void | Promise<void>;
  logMessage: string;
}) => {
  pendingWrites = pendingWrites
    .then(async () => {
      await operation();
    })
    .catch(() => {
      lastVaultError = "SECURE_VAULT_WRITE_FAILED";
      console.error(logMessage);
    });
};

export const setCachedVaultField = (field: VaultField, value: string) => {
  cache[field] = value;
  if (!vault) return;
  queueVaultMutation({
    operation: () => writeVaultFields({ [field]: value }),
    logMessage: "Secure user vault write failed.",
  });
};

export const removeVaultField = async (field: VaultField): Promise<void> => {
  const readyVault = assertVaultReady();
  readyVault.remove(field);
  delete cache[field];
  lastVaultError = undefined;
};

export const removeCachedVaultField = (field: VaultField) => {
  delete cache[field];
  if (!vault) return;
  queueVaultMutation({
    operation: () => {
      assertVaultReady().remove(field);
    },
    logMessage: "Secure user vault deletion failed.",
  });
};

export const clearVault = async (): Promise<void> => {
  await pendingWrites;
  if (!vault) {
    for (const field of VAULT_FIELDS) delete cache[field];
    return;
  }
  const readyVault = vault;
  for (const field of VAULT_FIELDS) {
    readyVault.remove(field);
    delete cache[field];
  }
  readyVault.remove(INTEGRITY_KEY);
  lastVaultError = undefined;
};

export const getSecureVaultError = () => lastVaultError;

type NumericAnalysisField = "USER_AGE" | "USER_HEIGHT" | "USER_WEIGHT";

const isNumericAnalysisField = (
  field: AnalysisField,
): field is NumericAnalysisField => {
  if (field === "USER_AGE") return true;
  if (field === "USER_HEIGHT") return true;
  return field === "USER_WEIGHT";
};

const parsePositiveAnalysisNumber = (value: string): number | null => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return null;
  if (numberValue <= 0) return null;
  return numberValue;
};

const applyNumericAnalysisField = ({
  payload,
  field,
  value,
}: {
  payload: AnalysisPayload;
  field: NumericAnalysisField;
  value: string;
}): void => {
  const numberValue = parsePositiveAnalysisNumber(value);
  if (numberValue === null) return;
  if (field === "USER_AGE") payload.age = numberValue;
  else if (field === "USER_HEIGHT") payload.heightCm = numberValue;
  else payload.weightKg = numberValue;
};

const applyAnalysisField = ({
  payload,
  field,
  value,
}: {
  payload: AnalysisPayload;
  field: AnalysisField;
  value: string;
}): void => {
  if (isNumericAnalysisField(field)) {
    applyNumericAnalysisField({ payload, field, value });
    return;
  }
  if (field === "USER_GENDER") payload.gender = value;
  if (field === "USER_TARGET_GOAL") payload.goal = value;
};

export const prepareAnalysisPayload = async (
  include: readonly AnalysisField[] = [
    "USER_AGE",
    "USER_GENDER",
    "USER_HEIGHT",
    "USER_WEIGHT",
  ],
): Promise<AnalysisPayload> => {
  const stored = await readVaultFields(include);
  const payload: AnalysisPayload = {};
  try {
    for (const field of include) {
      const value = stored[field];
      if (value === undefined) continue;
      applyAnalysisField({ payload, field, value });
    }
  } finally {
    for (const field of include) delete stored[field];
  }
  return payload;
};

const resolveAnalysisEndpoint = (endpoint: string): URL | null => {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
};

const clearPayloadFields = (payload: object): void => {
  for (const field of Object.keys(payload)) {
    Reflect.deleteProperty(payload, field);
  }
};

const isFinitePayloadNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  return Number.isFinite(value);
};

const buildSafeAnalysisPayload = (
  payload: AnalysisPayload,
): AnalysisPayload => {
  const safePayload: AnalysisPayload = {};
  if (isFinitePayloadNumber(payload.age)) safePayload.age = payload.age;
  if (typeof payload.gender === "string") safePayload.gender = payload.gender;
  if (isFinitePayloadNumber(payload.heightCm)) {
    safePayload.heightCm = payload.heightCm;
  }
  if (isFinitePayloadNumber(payload.weightKg)) {
    safePayload.weightKg = payload.weightKg;
  }
  if (typeof payload.goal === "string") safePayload.goal = payload.goal;
  return safePayload;
};

export const sendAnalysisPayload = async (
  endpoint: string,
  payload: AnalysisPayload,
): Promise<Response> => {
  const url = resolveAnalysisEndpoint(endpoint);
  if (!url) {
    clearPayloadFields(payload);
    throw new Error("ANALYSIS_ENDPOINT_MUST_USE_HTTPS");
  }
  const safePayload = buildSafeAnalysisPayload(payload);
  try {
    return await fetch(url.toString(), {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(safePayload),
    });
  } catch {
    throw new Error("ANALYSIS_REQUEST_FAILED");
  } finally {
    clearPayloadFields(safePayload);
    clearPayloadFields(payload);
  }
};
