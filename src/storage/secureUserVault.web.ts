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

const getCryptoKey = (): Promise<CryptoKey> => {
  if (cryptoKeyPromise) return cryptoKeyPromise;
  cryptoKeyPromise = (async () => {
    if (
      typeof window === "undefined" ||
      !window.crypto?.subtle ||
      !window.crypto.getRandomValues
    ) {
      throw new Error("SECURE_VAULT_UNAVAILABLE");
    }

    const database = await openDatabase();
    const existingKey = await new Promise<CryptoKey | undefined>(
      (resolve, reject) => {
        const request = database
          .transaction(KEY_STORE, "readonly")
          .objectStore(KEY_STORE)
          .get(KEY_ID);
        request.onsuccess = () => resolve(request.result as CryptoKey | undefined);
        request.onerror = () => reject(new Error("SECURE_VAULT_UNAVAILABLE"));
      },
    );
    if (existingKey) return existingKey;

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
  })().catch((error: unknown) => {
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

export const initializeSecureUserVault = async (
  legacyStorage?: LegacyVaultStorage,
): Promise<void> => {
  if (initialization) return initialization;
  initialization = (async () => {
    try {
      await getCryptoKey();
      for (const field of VAULT_FIELDS) {
        const encrypted = window.localStorage.getItem(
          getEncryptedStorageKey(field),
        );
        if (encrypted !== null) cache[field] = await decryptField(encrypted);

        const legacyValue = legacyStorage?.getItem(field);
        if (legacyValue === undefined || !legacyStorage) continue;
        if (encrypted === null) {
          await persistEncryptedField(field, legacyValue);
          cache[field] = legacyValue;
        }
        legacyStorage.removeItem(field);
      }

      initialized = true;
      pendingWrites = pendingWrites.then(async () => {
        for (const field of VAULT_FIELDS) {
          const value = cache[field];
          if (value !== undefined) await persistEncryptedField(field, value);
        }
      });
      await pendingWrites;
    } catch {
      // Graceful fallback for restricted web/iframe environments where IndexedDB or subtle crypto is blocked
      for (const field of VAULT_FIELDS) {
        try {
          const raw =
            (typeof window !== "undefined" &&
              window.localStorage?.getItem(field)) ||
            legacyStorage?.getItem(field);
          if (raw !== undefined && raw !== null) {
            cache[field] = raw;
          }
        } catch {
          // ignore
        }
      }
      initialized = true;
    }
  })();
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
      if (
        field === "USER_AGE" ||
        field === "USER_HEIGHT" ||
        field === "USER_WEIGHT"
      ) {
        const numberValue = Number(value);
        if (!Number.isFinite(numberValue) || numberValue <= 0) continue;
        if (field === "USER_AGE") payload.age = numberValue;
        if (field === "USER_HEIGHT") payload.heightCm = numberValue;
        if (field === "USER_WEIGHT") payload.weightKg = numberValue;
        continue;
      }
      if (field === "USER_GENDER") payload.gender = value;
      if (field === "USER_TARGET_GOAL") payload.goal = value;
    }
  } finally {
    for (const field of include) delete stored[field];
  }
  return payload;
};

export const sendAnalysisPayload = async (
  endpoint: string,
  payload: AnalysisPayload,
): Promise<Response> => {
  const clearPayload = () => {
    for (const key of Object.keys(payload)) Reflect.deleteProperty(payload, key);
  };
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    clearPayload();
    throw new Error("ANALYSIS_ENDPOINT_MUST_USE_HTTPS");
  }
  if (url.protocol !== "https:") {
    clearPayload();
    throw new Error("ANALYSIS_ENDPOINT_MUST_USE_HTTPS");
  }
  const safePayload: AnalysisPayload = {};
  if (typeof payload.age === "number" && Number.isFinite(payload.age)) {
    safePayload.age = payload.age;
  }
  if (typeof payload.gender === "string") safePayload.gender = payload.gender;
  if (
    typeof payload.heightCm === "number" &&
    Number.isFinite(payload.heightCm)
  ) {
    safePayload.heightCm = payload.heightCm;
  }
  if (
    typeof payload.weightKg === "number" &&
    Number.isFinite(payload.weightKg)
  ) {
    safePayload.weightKg = payload.weightKg;
  }
  if (typeof payload.goal === "string") safePayload.goal = payload.goal;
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
    for (const field of Object.keys(safePayload) as (keyof AnalysisPayload)[]) {
      delete safePayload[field];
    }
    clearPayload();
  }
};
