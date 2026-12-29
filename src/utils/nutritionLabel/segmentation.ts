import { normalizeLabelText } from "./normalization";
import type { ImageRect, OcrLine } from "./types";

export type NutritionZone = "header" | "body" | "footer" | "unknown";

export interface TextRow {
  lines: OcrLine[];
  bounds: ImageRect;
  text: string;
}

export interface SegmentedNutritionTable {
  header: TextRow[];
  body: TextRow[];
  footer: TextRow[];
  layoutUncertain: boolean;
}

const FOOTER_CUES = [
  "daily value",
  "percent daily value",
  "not a significant source",
  "reference intake",
  "القيمة اليومية",
  "المدخول المرجعي",
];
const HEADER_CUES = [
  "nutrition facts",
  "nutrition information",
  "serving size",
  "per serving",
  "per 100",
  "حقائق التغذية",
  "الحصة",
];

export const groupLinesIntoRows = (
  lines: OcrLine[],
  verticalTolerance = 0.6,
  locale = "en",
): TextRow[] => {
  const sorted = [...lines].sort(
    (left, right) =>
      left.bounds.y + left.bounds.height / 2 -
      (right.bounds.y + right.bounds.height / 2),
  );
  const rows: TextRow[] = [];
  for (const line of sorted) {
    const centerY = line.bounds.y + line.bounds.height / 2;
    const row = rows.find((candidate) => {
      const candidateCenterY = candidate.bounds.y + candidate.bounds.height / 2;
      const tolerance =
        Math.max(candidate.bounds.height, line.bounds.height) * verticalTolerance;
      return Math.abs(candidateCenterY - centerY) <= tolerance;
    });
    if (row) {
      row.lines.push(line);
      row.bounds = unionRects(row.bounds, line.bounds);
      row.text = sortCellsForLocale(row.lines, locale)
        .map(({ text }) => text)
        .join(" ");
      continue;
    }
    rows.push({ lines: [line], bounds: { ...line.bounds }, text: line.text });
  }
  return rows.sort((left, right) => left.bounds.y - right.bounds.y);
};

const unionRects = (left: ImageRect, right: ImageRect): ImageRect => {
  const x = Math.min(left.x, right.x);
  const y = Math.min(left.y, right.y);
  const rightEdge = Math.max(left.x + left.width, right.x + right.width);
  const bottomEdge = Math.max(left.y + left.height, right.y + right.height);
  return { x, y, width: rightEdge - x, height: bottomEdge - y };
};

const NUTRIENT_CUE_REGEX =
  /(?:calories|energy|protein|carbohydrates?|carbs|total fat|saturated fat|fiber|fibre|sugars?|sodium|salt|السعرات|طاقة|بروتين|كربوهيدرات|دهون|ألياف|سكر|صوديوم|ملح)/iu;

const findFirstNutrientIndex = (rows: TextRow[], headerIndex: number): number =>
  rows.findIndex((row, index) => {
    if (index <= headerIndex) return false;
    if (!NUTRIENT_CUE_REGEX.test(row.text)) return false;
    return /[0-9٠-٩]/.test(row.text);
  });

const resolveFirstBodyIndex = (
  firstNutrientIndex: number,
  headerIndex: number,
): number => {
  if (firstNutrientIndex >= 0) return firstNutrientIndex;
  if (headerIndex >= 0) return headerIndex + 1;
  return 0;
};

const rowHasBodyCue = (row: TextRow): boolean => {
  if (!/[0-9٠-٩]/.test(row.text)) return false;
  return /%|٪|\b(?:g|mg|kcal)\b|غرام|ملغ/i.test(row.text);
};

export const segmentNutritionTable = (
  lines: OcrLine[],
  locale = "en",
): SegmentedNutritionTable => {
  const rows = groupLinesIntoRows(lines, 0.6, locale);
  if (rows.length === 0) {
    return { header: [], body: [], footer: [], layoutUncertain: true };
  }
  const normalized = rows.map(({ text }) => normalizeLabelText(text));
  const headerIndex = normalized.findIndex((text) =>
    HEADER_CUES.some((cue) => text.includes(normalizeLabelText(cue))),
  );
  const footerIndex = normalized.findIndex((text, index) => {
    if (index <= Math.max(headerIndex, 0)) return false;
    return FOOTER_CUES.some((cue) => text.includes(normalizeLabelText(cue)));
  });
  const firstBodyIndex = resolveFirstBodyIndex(
    findFirstNutrientIndex(rows, headerIndex),
    headerIndex,
  );
  const endBodyIndex = footerIndex >= 0 ? footerIndex : rows.length;
  const header = rows.slice(0, firstBodyIndex);
  const body = rows.slice(firstBodyIndex, endBodyIndex);
  const footer = rows.slice(endBodyIndex);
  const hasBodyCue = body.some(rowHasBodyCue);
  return {
    header,
    body,
    footer,
    layoutUncertain: headerIndex < 0 || !hasBodyCue,
  };
};

export const sortCellsForLocale = <T extends { bounds: ImageRect }>(
  cells: T[],
  locale: string,
): T[] =>
  [...cells].sort((left, right) =>
    locale.toLowerCase().startsWith("ar")
      ? right.bounds.x - left.bounds.x
      : left.bounds.x - right.bounds.x,
  );

export const splitRowIntoCells = (
  row: TextRow,
  locale: string,
  horizontalGapFactor = 1.5,
): TextRow[] => {
  const orderedLines = sortCellsForLocale(row.lines, locale);
  if (orderedLines.length < 2) return [row];
  const cells: TextRow[] = [];
  for (const line of orderedLines) {
    const previous = cells.at(-1);
    if (!previous) {
      cells.push({ lines: [line], bounds: { ...line.bounds }, text: line.text });
      continue;
    }
    const previousLine = previous.lines.at(-1);
    if (!previousLine) continue;
    const gap = locale.toLowerCase().startsWith("ar")
      ? previousLine.bounds.x - (line.bounds.x + line.bounds.width)
      : line.bounds.x - (previousLine.bounds.x + previousLine.bounds.width);
    const threshold =
      Math.max(previousLine.bounds.height, line.bounds.height) * horizontalGapFactor;
    if (gap > threshold) {
      cells.push({ lines: [line], bounds: { ...line.bounds }, text: line.text });
      continue;
    }
    previous.lines.push(line);
    previous.bounds = unionRects(previous.bounds, line.bounds);
    previous.text = previous.lines.map(({ text }) => text).join(" ");
  }
  return cells;
};
