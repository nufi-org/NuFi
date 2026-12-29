import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";
import type { VaultPayload } from "../types";

const B64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const bytesToBase64 = (bytes: Uint8Array): string => {
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += B64[(triplet >> 18) & 63];
    output += B64[(triplet >> 12) & 63];
    output += i + 1 < bytes.length ? B64[(triplet >> 6) & 63] : "=";
    output += i + 2 < bytes.length ? B64[triplet & 63] : "=";
  }
  return output;
};

const base64Padding = (clean: string): number => {
  if (clean.endsWith("==")) return 2;
  if (clean.endsWith("=")) return 1;
  return 0;
};

const base64ByteIndex = (value: string | undefined): number =>
  B64.indexOf(value ?? "A");

const nonNegativeIndex = (value: number): number => {
  if (value < 0) return 0;
  return value;
};

const writeTripletBytes = (
  bytes: Uint8Array,
  triplet: number,
  outIndex: number,
): number => {
  let index = outIndex;
  if (index < bytes.length) bytes[index++] = (triplet >> 16) & 255;
  if (index < bytes.length) bytes[index++] = (triplet >> 8) & 255;
  if (index < bytes.length) bytes[index++] = triplet & 255;
  return index;
};

const base64ToBytes = (value: string): Uint8Array => {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const length = (clean.length * 3) / 4 - base64Padding(clean);
  const bytes = new Uint8Array(Math.max(0, length));
  let outIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = base64ByteIndex(clean[i]);
    const c1 = base64ByteIndex(clean[i + 1]);
    const c2 = nonNegativeIndex(base64ByteIndex(clean[i + 2]));
    const c3 = nonNegativeIndex(base64ByteIndex(clean[i + 3]));
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    outIndex = writeTripletBytes(bytes, triplet, outIndex);
  }
  return bytes;
};

export const compressVaultPayload = (payload: VaultPayload): string => {
  const json = JSON.stringify(payload);
  return bytesToBase64(zlibSync(strToU8(json)));
};

export const decompressVaultPayload = (encoded: string): VaultPayload => {
  const json = strFromU8(unzlibSync(base64ToBytes(encoded)));
  const parsed = JSON.parse(json) as VaultPayload;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("invalid_vault_payload");
  }
  return parsed;
};
