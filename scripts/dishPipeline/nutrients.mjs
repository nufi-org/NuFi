// Bitmask flags, sparse nutrient packing, and Missing != Zero helpers.

export const DISH_FLAGS = {
  HAS_COMPONENTS: 0x01,
  HAS_BATCH: 0x02,
  REQUIRED_LOCALES_COMPLETE: 0x04,
  AWAITING_USER_INPUT: 0x08,
  QUARANTINE_REVIEW: 0x10,
  CATALOG_ONLY: 0x20,
  VERIFIED_SOURCES: 0x40,
};

export const COMPONENT_FLAGS = {
  ABSORBED_FRYING_OIL: 0x01,
  FAT_DRAIN_APPLIED: 0x02,
  LOCAL_CHECK_PASSED: 0x04,
  REFUSE_EXCLUDED: 0x08,
  GAP_FLAG_PRESENT: 0x10,
  EXTERNAL_EVIDENCE: 0x20,
};

export const USDA_FLAGS = {
  HAS_NUTRIENTS: 0x01,
  HAS_PORTION: 0x02,
  VERIFIED_LOCAL: 0x04,
  HAS_MISSING_NUTRIENTS: 0x08,
  FNDDS: 0x10,
  FOUNDATION: 0x20,
  SR_LEGACY: 0x40,
};

export const DATASET_FLAGS = {
  Foundation: USDA_FLAGS.FOUNDATION,
  FNDDS: USDA_FLAGS.FNDDS,
  "SR Legacy": USDA_FLAGS.SR_LEGACY,
};

export function setFlag(flags, bit) {
  return (flags | bit) & 0xff;
}

export function hasFlag(flags, bit) {
  return (Number(flags) & bit) === bit;
}

const bitmaskBytes = (slots) => Math.max(1, Math.ceil(slots / 8));

/**
 * Pack sparse nutrient entries into (presence bitmask, packed pairs).
 * An entry with null/undefined/non-finite amount is "missing": it is NOT set
 * in the bitmask and NOT written to the packed buffer. Missing is never zero.
 */
const normalizePackEntry = (entry) => {
  const slot = Number(entry?.slot);
  const amount = entry?.amount;
  if (!Number.isInteger(slot) || slot < 0) return null;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return { slot, amount };
};

const dedupeBySlot = (present) => {
  const seen = new Set();
  return present.filter(({ slot }) => {
    if (seen.has(slot)) return false;
    seen.add(slot);
    return true;
  });
};

export function packSparseNutrients(entries = []) {
  const present = entries.map(normalizePackEntry).filter(Boolean);
  const unique = dedupeBySlot(present);
  unique.sort((a, b) => a.slot - b.slot);
  const maxSlot = unique.reduce((max, { slot }) => Math.max(max, slot + 1), 0);
  const slots = Math.max(maxSlot, 1);
  const bitmask = Buffer.alloc(bitmaskBytes(slots));
  for (const { slot } of unique) {
    bitmask[slot >> 3] |= 1 << (slot & 7);
  }
  // Packed layout: uint16 count, then repeated (uint16 slot, float64 amount LE).
  const packed = Buffer.alloc(2 + unique.length * 10);
  packed.writeUInt16LE(unique.length, 0);
  unique.forEach(({ slot, amount }, index) => {
    const offset = 2 + index * 10;
    packed.writeUInt16LE(slot, offset);
    packed.writeDoubleLE(amount, offset + 2);
  });
  return { slots, presentCount: unique.length, bitmask, packed };
}

const isSlotMarkedPresent = (bitmask, slot) => {
  if (bitmask.length <= slot >> 3) return true;
  return (bitmask[slot >> 3] & (1 << (slot & 7))) !== 0;
};

/** Unpack packed nutrients back to a Map slot -> amount. Missing slots are absent. */
export function unpackSparseNutrients(rawBitmask, rawPacked) {
  const result = new Map();
  if (!rawPacked || rawPacked.length < 2) return result;
  const bitmask = Buffer.from(rawBitmask ?? []);
  const packed = Buffer.from(rawPacked);
  const count = packed.readUInt16LE(0);
  for (let index = 0; index < count; index += 1) {
    const offset = 2 + index * 10;
    if (offset + 10 > packed.length) break;
    const slot = packed.readUInt16LE(offset);
    if (!isSlotMarkedPresent(bitmask, slot)) continue;
    result.set(slot, packed.readDoubleLE(offset + 2));
  }
  return result;
}

/** Missing != Zero: return null when the nutrient slot is not present. */
export function getNutrientAmount(nutrientsMap, slot) {
  return nutrientsMap.has(slot) ? nutrientsMap.get(slot) : null;
}
