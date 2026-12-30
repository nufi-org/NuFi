#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.resolve("src/assets/foodVisuals");
const SIZE = 96;

const PALETTES = {
  light: {
    bg: "#F0FDF4",
    bgAlt: "#ECFDF5",
    border: "#BBF7D0",
    ink: "#166534",
    accent: "#059669",
    accentSoft: "#A7F3D0",
    warm: "#D97706",
    warmSoft: "#FDE68A",
    cool: "#0369A1",
    coolSoft: "#BAE6FD",
    pink: "#BE185D",
    pinkSoft: "#FBCFE8",
  },
  dark: {
    bg: "#052E16",
    bgAlt: "#064E3B",
    border: "#166534",
    ink: "#D1FAE5",
    accent: "#34D399",
    accentSoft: "#065F46",
    warm: "#FBBF24",
    warmSoft: "#78350F",
    cool: "#7DD3FC",
    coolSoft: "#0C4A6E",
    pink: "#F9A8D4",
    pinkSoft: "#831843",
  },
};

const art = {
  dish_apple: (p) => `
    <path d="M48 35c-10-10-24-5-24 10 0 14 10 26 21 26 3 0 2-2 3-2s0 2 3 2c11 0 21-12 21-26 0-15-14-20-24-10z" fill="${p.accent}"/>
    <path d="M48 35c0-8 4-13 10-16" stroke="${p.warm}" stroke-width="4" stroke-linecap="round" fill="none"/>
    <ellipse cx="59" cy="24" rx="7" ry="4" transform="rotate(-25 59 24)" fill="${p.accentSoft}"/>
    <path d="M38 46c2-5 6-7 9-7" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>`,
  dish_banana: (p) => `
    <path d="M24 30c4 30 24 44 48 38-12-4-22-16-25-32-2-10-10-12-23-6z" fill="${p.warmSoft}"/>
    <path d="M24 30c4 30 24 44 48 38" stroke="${p.warm}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M27 32c7-4 13-4 17 0" stroke="${p.ink}" stroke-width="4" stroke-linecap="round" fill="none"/>
    <path d="M68 66l5 5" stroke="${p.ink}" stroke-width="4" stroke-linecap="round"/>`,
  dish_egg: (p) => `
    <path d="M48 22c-15 0-26 17-26 32 0 11 9 19 26 19s26-8 26-19c0-15-11-32-26-32z" fill="${p.bg}" stroke="${p.ink}" stroke-width="3"/>
    <circle cx="48" cy="54" r="11" fill="${p.warm}"/>
    <circle cx="44" cy="50" r="3" fill="${p.warmSoft}"/>`,
  dish_chicken: (p) => `
    <path d="M39 29c11-8 27-4 30 9 3 12-5 22-16 23-5 0-9 2-12 7-4 5-12 6-16 0-4-6 0-13 5-17 6-5 5-14 9-22z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M64 61c5 2 8 6 7 10-1 3-6 3-8 0-2-3-3-6-2-9" fill="${p.bg}" stroke="${p.ink}" stroke-width="3"/>
    <path d="M40 41c3-4 7-6 11-6" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.85"/>`,
  dish_rice: (p) => `
    <path d="M21 48h54c-2 16-12 25-27 25S23 64 21 48z" fill="${p.coolSoft}" stroke="${p.cool}" stroke-width="3"/>
    <path d="M29 48c2-11 10-18 19-18s17 7 19 18z" fill="${p.bg}" stroke="${p.ink}" stroke-width="3"/>
    <path d="M38 42c2-4 6-6 10-6M49 42c2-4 6-6 10-6" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.6"/>
    <path d="M26 73h44" stroke="${p.cool}" stroke-width="4" stroke-linecap="round"/>`,
  dish_oats: (p) => `
    <path d="M20 45h56c-2 17-13 27-28 27S22 62 20 45z" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="3"/>
    <ellipse cx="48" cy="43" rx="22" ry="8" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="2.5"/>
    <circle cx="40" cy="41" r="2.5" fill="${p.warm}"/><circle cx="50" cy="44" r="2.5" fill="${p.warm}"/><circle cx="58" cy="41" r="2.5" fill="${p.warm}"/>
    <path d="M30 74h36" stroke="${p.accent}" stroke-width="4" stroke-linecap="round"/>`,
  dish_bread: (p) => `
    <path d="M22 42c0-10 8-16 17-15 4-6 14-6 18 0 9-1 17 5 17 15v25c0 4-3 7-7 7H29c-4 0-7-3-7-7V42z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M32 49l12 11M47 49l12 11M35 66l9-8M50 66l9-8" stroke="${p.warm}" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>`,
  dish_milk: (p) => `
    <path d="M34 27h28v8l6 9v32c0 4-3 7-7 7H35c-4 0-7-3-7-7V44l6-9v-8z" fill="${p.bg}" stroke="${p.cool}" stroke-width="3"/>
    <path d="M31 44h34l-3-5H34z" fill="${p.coolSoft}"/>
    <path d="M40 58h16M40 65h10" stroke="${p.cool}" stroke-width="3" stroke-linecap="round"/>
    <path d="M34 27h28" stroke="${p.cool}" stroke-width="4" stroke-linecap="round"/>`,
  dish_fish: (p) => `
    <path d="M21 50c9-14 25-19 40-12l14-9v42l-14-9c-15 7-31 2-40-12z" fill="${p.coolSoft}" stroke="${p.cool}" stroke-width="3"/>
    <circle cx="35" cy="47" r="2.5" fill="${p.ink}"/>
    <path d="M51 42c3 5 3 11 0 16" stroke="${p.cool}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <path d="M40 62c5 5 12 6 18 3" stroke="${p.cool}" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.7"/>`,
  dish_beef: (p) => `
    <path d="M25 39c2-12 14-18 27-16 13 2 22 12 20 24-2 13-14 20-27 18-14-2-22-12-20-26z" fill="${p.pinkSoft}" stroke="${p.pink}" stroke-width="3"/>
    <path d="M35 40c7-5 17-6 26-3M36 50c7-4 15-5 22-3" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>
    <circle cx="34" cy="60" r="3" fill="${p.bg}" stroke="${p.pink}" stroke-width="2.5"/>`,
  cat_fruits: (p) => `
    <circle cx="38" cy="57" r="15" fill="${p.pinkSoft}" stroke="${p.pink}" stroke-width="3"/>
    <circle cx="61" cy="59" r="13" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M58 46c0-7 5-12 12-14" stroke="${p.accent}" stroke-width="4" stroke-linecap="round" fill="none"/>
    <ellipse cx="66" cy="30" rx="7" ry="4" transform="rotate(-20 66 30)" fill="${p.accentSoft}"/>
    <path d="M38 42c2-8 7-12 13-14" stroke="${p.accent}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  cat_vegetables: (p) => `
    <path d="M21 64c6-20 20-34 46-42-3 24-16 41-40 46l-6-4z" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="3"/>
    <path d="M30 61c8-11 18-19 30-25" stroke="${p.accent}" stroke-width="3.5" stroke-linecap="round" fill="none"/>
    <path d="M28 72l-7 6M38 71l-2 8" stroke="${p.ink}" stroke-width="3" stroke-linecap="round"/>`,
  cat_dairy: (p) => `
    <rect x="28" y="30" width="30" height="47" rx="5" fill="${p.bg}" stroke="${p.cool}" stroke-width="3"/>
    <path d="M28 45h30M33 30l10-10h10l5 10" stroke="${p.cool}" stroke-width="3" stroke-linejoin="round" fill="${p.coolSoft}"/>
    <path d="M36 56h14M36 64h9" stroke="${p.cool}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="66" cy="58" r="12" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M61 55c2-3 5-4 8-3" stroke="${p.warm}" stroke-width="2.5" stroke-linecap="round" fill="none"/>`,
  cat_grains: (p) => `
    <path d="M33 73c2-22 9-38 20-49" stroke="${p.warm}" stroke-width="4" stroke-linecap="round" fill="none"/>
    <path d="M38 56c-9 0-13-5-14-11 7 0 12 3 14 11zM42 47c8 0 12-4 14-10-7-1-12 2-14 10zM47 38c-7-1-10-5-11-10 6-1 10 2 11 10zM53 31c6 0 10-3 12-8-6-1-10 2-12 8z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M26 73h44" stroke="${p.warm}" stroke-width="4" stroke-linecap="round"/>`,
  cat_meat_poultry: (p) => `
    <path d="M24 36c9-9 24-9 33 1 7-1 13 4 13 11 0 8-7 13-14 11-7 13-27 17-38 5-8-9-5-20 6-28z" fill="${p.pinkSoft}" stroke="${p.pink}" stroke-width="3"/>
    <path d="M35 45c7-4 14-5 21-3M33 55c6-3 12-4 18-2" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>
    <circle cx="64" cy="55" r="5" fill="${p.bg}" stroke="${p.pink}" stroke-width="2.5"/>`,
  cat_seafood: (p) => `
    <path d="M20 51c10-15 27-20 42-12l15-10v44l-15-10c-15 8-32 3-42-12z" fill="${p.coolSoft}" stroke="${p.cool}" stroke-width="3"/>
    <circle cx="35" cy="48" r="2.5" fill="${p.ink}"/>
    <path d="M52 43c3 5 3 12 0 17" stroke="${p.cool}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <path d="M28 34c5-3 10-5 15-5" stroke="${p.cool}" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.6"/>`,
  cat_bakery: (p) => `
    <path d="M22 46c0-10 8-17 18-16 4-6 13-6 17 0 9-1 17 6 17 16v22H22V46z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M31 50l10 9M44 49l10 9M35 63l8-7M48 63l8-7" stroke="${p.warm}" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>`,
  cat_beverage: (p) => `
    <path d="M30 34h36l-5 42H35l-5-42z" fill="${p.bg}" stroke="${p.cool}" stroke-width="3"/>
    <path d="M27 34h42" stroke="${p.cool}" stroke-width="4" stroke-linecap="round"/>
    <path d="M38 50h20M38 58h14" stroke="${p.coolSoft}" stroke-width="5" stroke-linecap="round"/>
    <path d="M50 27c0-5 4-8 8-8" stroke="${p.warm}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>`,
  cat_snacks_sweets: (p) => `
    <circle cx="48" cy="54" r="22" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <circle cx="40" cy="46" r="3.5" fill="${p.warm}"/><circle cx="55" cy="49" r="3.5" fill="${p.warm}"/>
    <circle cx="43" cy="61" r="3.5" fill="${p.warm}"/><circle cx="57" cy="62" r="3.5" fill="${p.warm}"/>
    <path d="M36 31c3-5 8-8 14-9" stroke="${p.pink}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  cat_legumes_nuts: (p) => `
    <path d="M32 26c14-3 28 8 32 24 3 12-4 21-16 22-12 1-19-7-22-19-3-13-2-24 6-27z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M38 36c3 11 9 20 18 26" stroke="${p.warm}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.75"/>
    <path d="M33 33c5-2 10-2 15 1" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>`,
  cat_fats_oils: (p) => `
    <path d="M48 22c10 16 18 26 18 38 0 11-8 18-18 18s-18-7-18-18c0-12 8-22 18-38z" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M39 59c1 6 5 10 10 11" stroke="${p.bg}" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.85"/>
    <path d="M70 28c2 5 3 8 3 11 0 3-2 5-5 5s-5-2-5-5c0-3 3-7 7-11z" fill="${p.accentSoft}" stroke="${p.accent}" stroke-width="2"/>`,
  cat_prepared_meals: (p) => `
    <path d="M21 50h54c-2 16-12 25-27 25S23 66 21 50z" fill="${p.bg}" stroke="${p.ink}" stroke-width="3"/>
    <path d="M30 50c3-7 9-11 18-11s15 4 18 11" fill="${p.warmSoft}" stroke="${p.warm}" stroke-width="3"/>
    <path d="M38 31c-3-4 3-6 0-10M48 30c-3-4 3-6 0-10M58 31c-3-4 3-6 0-10" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.55"/>
    <path d="M25 79h46" stroke="${p.ink}" stroke-width="4" stroke-linecap="round"/>`,
  indicator_packaged: (p) => `
    <rect x="23" y="30" width="50" height="42" rx="5" fill="${p.bg}" stroke="${p.ink}" stroke-width="3"/>
    <path d="M23 40h50M35 30v10M61 30v10" stroke="${p.ink}" stroke-width="2.5"/>
    <path d="M34 54v10M40 54v10M45 54v10M52 54v10M58 54v10M64 54v10" stroke="${p.ink}" stroke-width="2.5" stroke-linecap="round"/>
    <rect x="23" y="30" width="50" height="42" rx="5" fill="none" stroke="${p.accent}" stroke-width="1.5" opacity="0.4"/>`,
  badge_micronutrient: (p) => `
    <rect x="19" y="38" width="58" height="26" rx="13" transform="rotate(-35 48 51)" fill="${p.bg}" stroke="${p.cool}" stroke-width="3"/>
    <path d="M42 47l20 14" stroke="${p.cool}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
    <circle cx="48" cy="54" r="13" fill="${p.coolSoft}" stroke="${p.cool}" stroke-width="2.5" opacity="0.95"/>
    <path d="M48 44l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="${p.cool}" opacity="0.9"/>
    <circle cx="68" cy="28" r="4" fill="${p.warm}" opacity="0.85"/>`,
};

const KEYS = [
  "dish_apple", "dish_banana", "dish_egg", "dish_chicken", "dish_rice",
  "dish_oats", "dish_bread", "dish_milk", "dish_fish", "dish_beef",
  "cat_fruits", "cat_vegetables", "cat_dairy", "cat_grains",
  "cat_meat_poultry", "cat_seafood", "cat_bakery", "cat_beverage",
  "cat_snacks_sweets", "cat_legumes_nuts", "cat_fats_oils",
  "cat_prepared_meals", "indicator_packaged", "badge_micronutrient",
];

const buildSvg = (key, variant) => {
  const p = PALETTES[variant];
  const inner = art[key](p);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 96 96" role="img">
  <rect x="3" y="3" width="90" height="90" rx="24" fill="${variant === "dark" ? p.bg : p.bgAlt}" stroke="${p.border}" stroke-width="2"/>
  ${inner}
</svg>`;
};

fs.mkdirSync(OUT_DIR, { recursive: true });
const summary = [];
for (const key of KEYS) {
  for (const variant of ["light", "dark"]) {
    const svg = buildSvg(key, variant);
    const file = `${key}_${variant}.png`;
    const target = path.join(OUT_DIR, file);
    const buffer = await sharp(Buffer.from(svg))
      .png({ compressionLevel: 9, palette: true, colors: 64, effort: 10 })
      .toBuffer();
    fs.writeFileSync(target, buffer);
    summary.push({
      key,
      variant,
      file,
      bytes: buffer.length,
      sha256: crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16),
    });
  }
}
const totalBytes = summary.reduce((sum, item) => sum + item.bytes, 0);
const uniqueHashes = new Set(summary.map((item) => item.sha256)).size;
console.log(JSON.stringify({ files: summary.length, totalBytes, uniqueHashes, summary }, null, 2));
if (uniqueHashes !== summary.length) {
  console.error("Duplicate asset hashes detected");
  process.exit(1);
}
