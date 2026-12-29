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

const cache: VaultFields = {};
const DB_NAME = "nufi-secure-vault";
const KEY_STORE = "keys";
const KEY_ID = "vault-key-v1";
const ENCRYPTED_FIELD_PREFIX = "@nufi-secure-vault:v1:";
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();
let databasePromise: Promise<IDBDatabase> | undefined;
let cryptoKeyPromise: Promise<CryptoKey> | undefined;
let initialization: Promise<void> | undefined;
let pendingWrites: Promise<void> = Promise.resolve();
let initialized = false;
let lastVaultError: "SECURE_VAULT_WRITE_FAILED" | undefined;

const openDatabase = (): Promise<IDBDatabase> => {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.reject(new Error("SECURE_VAULT_UNAVAILABLE"));
  }
  if (databasePromise) return databasePromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(KEY_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("SECURE_VAULT_UNAVAILABLE"));
  });
  const database = opening.catch((error: unknown) => {
    databasePromise = undefined;
    throw error;
  });
  databasePromise = database;
  return database;
};

const assertWebCryptoAvailable = (): void => {
  if (typeof window === "undefined") {
    throw new Error("SECURE_VAULT_UNAVAILABLE");
  }
  if (!window.crypto?.subtle) {
    throw new Error("SECURE_VAULT_UNAVAILABLE");
  }
  if (!window.crypto.getRandomValues) {
    throw new Error("SECURE_VAULT_UNAVAILABLE");
  }
};

const readExistingCryptoKey = (
  database: IDBDatabase,
): Promise<CryptoKey | undefined> =>
  new Promise<CryptoKey | undefined>((resolve, reject) => {
    const request = database
      .transaction(KEY_STORE, "readonly")
      .objectStore(KEY_STORE)
      .get(KEY_ID);
    request.onsuccess = () => resolve(request.result as CryptoKey | undefined);
    request.onerror = () => reject(new Error("SECURE_VAULT_UNAVAILABLE"));
  });

const generateAndStoreCryptoKey = async (
  database: IDBDatabase,
): Promise<CryptoKey> => {
  const key = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(KEY_STORE, "readwrite");
    transaction.objectStore(KEY_STORE).put(key, KEY_ID);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new Error("SECURE_VAULT_UNAVAILABLE"));
  });
  return key;
};

const loadOrCreateCryptoKey = async (): Promise<CryptoKey> => {
  assertWebCryptoAvailable();
  const database = await openDatabase();
  const existingKey = await readExistingCryptoKey(database);
  if (existingKey) return existingKey;
  return generateAndStoreCryptoKey(database);
};

const getCryptoKey = (): Promise<CryptoKey> => {
  if (cryptoKeyPromise) return cryptoKeyPromise;
  cryptoKeyPromise = loadOrCreateCryptoKey().catch((error: unknown) => {
    cryptoKeyPromise = undefined;
    throw error;
  });
  return cryptoKeyPromise;
};

const encodeBase64 = (bytes: Uint8Array) => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
};

const encryptField = async (value: string) => {
  const key = await getCryptoKey();
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    utf8Encoder.encode(value),
  );
  const ciphertext = new Uint8Array(encrypted);
  const combined = new Uint8Array(iv.length + ciphertext.length);
  combined.set(iv);
  combined.set(ciphertext, iv.length);
  return encodeBase64(combined);
};

const decryptField = async (value: string) => {
  const key = await getCryptoKey();
  const decoded = atob(value);
  const combined = Uint8Array.from(decoded, (character) =>
    character.charCodeAt(0),
  );
  if (combined.length <= 12) throw new Error("SECURE_VAULT_READ_FAILED");
  const plaintext = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: combined.subarray(0, 12) },
    key,
    combined.subarray(12),
  );
  return utf8Decoder.decode(plaintext);
};

const getEncryptedStorageKey = (field: VaultField) =>
  `${ENCRYPTED_FIELD_PREFIX}${field}`;

const persistEncryptedField = async (field: VaultField, value: string) => {
  const encrypted = await encryptField(value);
  window.localStorage.setItem(getEncryptedStorageKey(field), encrypted);
  if ((await decryptField(encrypted)) !== value) {
    throw new Error("SECURE_VAULT_WRITE_FAILED");
  }
};

const hydrateVaultField = async ({
  field,
  legacyStorage,
}: {
  field: VaultField;
  legacyStorage?: LegacyVaultStorage;
}): Promise<void> => {
  const encrypted = window.localStorage.getItem(getEncryptedStorageKey(field));
  if (encrypted !== null) cache[field] = await decryptField(encrypted);
  if (!legacyStorage) return;
  const legacyValue = legacyStorage.getItem(field);
  if (legacyValue === undefined) return;
  if (encrypted === null) {
    await persistEncryptedField(field, legacyValue);
    cache[field] = legacyValue;
  }
  legacyStorage.removeItem(field);
};

const hydrateVaultFields = async (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  for (const field of VAULT_FIELDS) {
    await hydrateVaultField({ field, legacyStorage });
  }
};

const queueWebVaultFlush = (): Promise<void> => {
  pendingWrites = pendingWrites.then(async () => {
    for (const field of VAULT_FIELDS) {
      const value = cache[field];
      if (value !== undefined) await persistEncryptedField(field, value);
    }
  });
  return pendingWrites;
};

const readLocalStorageRawValue = (
  field: VaultField,
): string | null | undefined => {
  if (typeof window === "undefined") return undefined;
  if (!window.localStorage) return undefined;
  return window.localStorage.getItem(field);
};

const readFallbackRawValue = ({
  field,
  legacyStorage,
}: {
  field: VaultField;
  legacyStorage?: LegacyVaultStorage;
}): string | null | undefined => {
  const localRaw = readLocalStorageRawValue(field);
  if (localRaw) return localRaw;
  return legacyStorage?.getItem(field);
};

const loadRestrictedFallbackCache = (
  legacyStorage?: LegacyVaultStorage,
): void => {
  for (const field of VAULT_FIELDS) {
    try {
      const raw = readFallbackRawValue({ field, legacyStorage });
      if (raw === undefined) continue;
      if (raw === null) continue;
      cache[field] = raw;
    } catch {
      // ignore
    }
  }
};

const bootstrapWebVault = async (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  try {
    await getCryptoKey();
    await hydrateVaultFields(legacyStorage);
    initialized = true;
    await queueWebVaultFlush();
  } catch {
    // Graceful fallback for restricted web/iframe environments where IndexedDB or subtle crypto is blocked
    loadRestrictedFallbackCache(legacyStorage);
    initialized = true;
  }
};

export const initializeSecureUserVault = async (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  if (initialization) return initialization;
  initialization = bootstrapWebVault(legacyStorage);
  return initialization;
};

export const readVaultFields = async (
  fields: readonly VaultField[] = VAULT_FIELDS,
): Promise<VaultFields> => {
  if (!initialized) throw new Error("SECURE_VAULT_NOT_INITIALIZED");
  return Object.fromEntries(
    fields.flatMap((field) =>
      cache[field] === undefined ? [] : [[field, cache[field]]],
    ),
  ) as VaultFields;
};

export const writeVaultFields = async (fields: VaultFields): Promise<void> => {
  if (!initialized) throw new Error("SECURE_VAULT_NOT_INITIALIZED");
  for (const [field, value] of Object.entries(fields) as [
    VaultField,
    string,
  ][]) {
    try {
      await persistEncryptedField(field, value);
    } catch {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(field, value);
        }
      } catch {
        // ignore storage errors
      }
    }
    cache[field] = value;
  }
  lastVaultError = undefined;
};

export const getCachedVaultField = (field: VaultField) => cache[field];
export const setCachedVaultField = (field: VaultField, value: string) => {
  cache[field] = value;
  if (!initialized) return;
  pendingWrites = pendingWrites
    .then(() => writeVaultFields({ [field]: value }))
    .catch(() => {
      lastVaultError = "SECURE_VAULT_WRITE_FAILED";
      console.error("Secure user vault write failed.");
    });
};
export const removeVaultField = async (field: VaultField) => {
  delete cache[field];
  if (!initialized) throw new Error("SECURE_VAULT_NOT_INITIALIZED");
  try {
    window.localStorage.removeItem(getEncryptedStorageKey(field));
    window.localStorage.removeItem(field);
  } catch {
    // ignore
  }
  lastVaultError = undefined;
};
export const removeCachedVaultField = (field: VaultField) => {
  delete cache[field];
  if (!initialized) return;
  pendingWrites = pendingWrites
    .then(() => {
      try {
        window.localStorage.removeItem(getEncryptedStorageKey(field));
        window.localStorage.removeItem(field);
      } catch {
        // ignore
      }
    })
    .catch(() => {
      lastVaultError = "SECURE_VAULT_WRITE_FAILED";
      console.error("Secure user vault deletion failed.");
    });
};
export const clearVault = async () => {
  await pendingWrites;
  Object.keys(cache).forEach((field) => delete cache[field as VaultField]);
  if (typeof window !== "undefined" && window.localStorage) {
    VAULT_FIELDS.forEach((field) =>
      window.localStorage.removeItem(getEncryptedStorageKey(field)),
    );
  }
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
