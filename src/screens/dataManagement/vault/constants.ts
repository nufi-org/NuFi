export const VAULT_STORAGE_KEY = "DATA_LAYOUT_VAULT" as const;
export const VAULT_TTL_DAYS = 7;
export const VAULT_TTL_MS = VAULT_TTL_DAYS * 24 * 60 * 60 * 1000;
export const MAX_VAULT_BATCHES = 24;
export const MAX_VAULT_ENTRIES_PER_BATCH = 5000;
export const MAX_VAULT_COMPRESSED_BYTES = 1024 * 1024;
