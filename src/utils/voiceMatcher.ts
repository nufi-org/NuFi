import { normalizeArabicText } from "./foodSearchEngine";

export interface FoodItem {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const normalizeVoiceText = (text: string) =>
  normalizeArabicText(text)
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const aliases: Record<string, string[]> = {
  "local-apple": ["apple", "تفاحة", "تفاح"],
  "local-banana": ["banana", "موز"],
  "local-chicken": ["chicken breast", "chicken", "صدور دجاج", "دجاج"],
  "local-brown-rice": ["brown rice", "rice", "رز بني", "أرز بني", "أرز"],
  "local-egg": ["egg", "boiled egg", "بيض", "بيضة"],
  "local-oats": ["oats", "oatmeal", "شوفان"],
};

/**
 * تبحث في قاعدة البيانات المحلية عن الطعام المطابق للنص الصوتي
 */
export const findFoodFromVoiceText = (spokenText: string, localFoodDatabase: FoodItem[]): FoodItem | null => {
  if (!spokenText || !localFoodDatabase.length) return null;
  const cleanedText = normalizeVoiceText(spokenText);
  if (!cleanedText) return null;

  return (
    localFoodDatabase.find((food) => {
      const names = [
        food.name,
        ...(food.name_en ? [food.name_en] : []),
        ...(food.name_ar ? [food.name_ar] : []),
        ...(aliases[food.id] ?? []),
      ];
      return names.some((name) => {
        const normalizedName = normalizeVoiceText(name);
        return normalizedName.length > 0 && cleanedText.includes(normalizedName);
      });
    }) ?? null
  );
};