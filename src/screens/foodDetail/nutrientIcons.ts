import { ImageSourcePropType } from "react-native";
import {
  AminoAcidIcon,
  CaffeineIcon,
  CalciumIcon,
  CarotenoidIcon,
  CholesterolIcon,
  CholineIcon,
  CopperIcon,
  EnergyIcon,
  FattyAcidIcon,
  FiberIcon,
  FluorideIcon,
  FolateIcon,
  GenericNutrientIcon,
  IronIcon,
  MagnesiumIcon,
  ManganeseIcon,
  PhosphorusIcon,
  PotassiumIcon,
  SeleniumIcon,
  SodiumIcon,
  StarchCarbIcon,
  SugarIcon,
  Vitamin_AIcon,
  Vitamin_B12Icon,
  Vitamin_B1Icon,
  Vitamin_B2Icon,
  Vitamin_B3Icon,
  Vitamin_B5Icon,
  Vitamin_B6Icon,
  Vitamin_BIcon,
  Vitamin_CIcon,
  Vitamin_DIcon,
  Vitamin_EIcon,
  Vitamin_KIcon,
  WaterDropIcon,
  ZincIcon,
} from "@/src/assets/icons";
import type { MicronutrientGroup, NutrientIconKey } from "@/src/utils/micronutrients";

export const NUTRIENT_ICON_SOURCE_MAP: Record<
  NutrientIconKey,
  ImageSourcePropType
> = {
  caffeine: CaffeineIcon,
  calcium: CalciumIcon,
  iron: IronIcon,
  magnesium: MagnesiumIcon,
  phosphorus: PhosphorusIcon,
  potassium: PotassiumIcon,
  sodium: SodiumIcon,
  zinc: ZincIcon,
  copper: CopperIcon,
  fluoride: FluorideIcon,
  manganese: ManganeseIcon,
  selenium: SeleniumIcon,
  vitamin_a: Vitamin_AIcon,
  carotenoid: CarotenoidIcon,
  vitamin_e: Vitamin_EIcon,
  vitamin_d: Vitamin_DIcon,
  vitamin_c: Vitamin_CIcon,
  vitamin_b1: Vitamin_B1Icon,
  vitamin_b2: Vitamin_B2Icon,
  vitamin_b3: Vitamin_B3Icon,
  vitamin_b5: Vitamin_B5Icon,
  vitamin_b6: Vitamin_B6Icon,
  folate: FolateIcon,
  vitamin_b12: Vitamin_B12Icon,
  choline: CholineIcon,
  vitamin_k: Vitamin_KIcon,
  vitamin_b: Vitamin_BIcon,
  cholesterol: CholesterolIcon,
  fiber: FiberIcon,
  sugar: SugarIcon,
  starch_carb: StarchCarbIcon,
  water: WaterDropIcon,
  energy: EnergyIcon,
  fatty_acid: FattyAcidIcon,
  amino_acid: AminoAcidIcon,
  generic: GenericNutrientIcon,
};

export function getNutrientIconSource(
  iconKey: NutrientIconKey,
): ImageSourcePropType {
  return NUTRIENT_ICON_SOURCE_MAP[iconKey] ?? GenericNutrientIcon;
}

const GROUP_ACCENT_COLORS: Record<MicronutrientGroup | "generic", { dark: string; light: string }> = {
  vitamin: { dark: "#FBBF24", light: "#D97706" },
  mineral: { dark: "#38BDF8", light: "#0284C7" },
  carbohydrate: { dark: "#34D399", light: "#059669" },
  fatty_acid: { dark: "#FB923C", light: "#EA580C" },
  amino_acid: { dark: "#C084FC", light: "#9333EA" },
  other: { dark: "#2DD4BF", light: "#0D9488" },
  generic: { dark: "#2DD4BF", light: "#0D9488" },
};

export function getGroupAccentColor(
  group: MicronutrientGroup,
  isDark: boolean,
): string {
  const colors = GROUP_ACCENT_COLORS[group] ?? GROUP_ACCENT_COLORS.generic;
  return isDark ? colors.dark : colors.light;
}

export function getGroupBadgeBgClass(group: MicronutrientGroup): string {
  switch (group) {
    case "vitamin":
      return "bg-amber-100 dark:bg-amber-900/40";
    case "mineral":
      return "bg-sky-100 dark:bg-sky-900/40";
    case "carbohydrate":
      return "bg-emerald-100 dark:bg-emerald-900/40";
    case "fatty_acid":
      return "bg-orange-100 dark:bg-orange-900/40";
    case "amino_acid":
      return "bg-purple-100 dark:bg-purple-900/40";
    default:
      return "bg-teal-100 dark:bg-teal-900/40";
  }
}
