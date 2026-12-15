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

export function getGroupAccentColor(
  group: MicronutrientGroup,
  isDark: boolean,
): string {
  switch (group) {
    case "vitamin":
      return isDark ? "#FBBF24" : "#D97706";
    case "mineral":
      return isDark ? "#38BDF8" : "#0284C7";
    case "carbohydrate":
      return isDark ? "#34D399" : "#059669";
    case "fatty_acid":
      return isDark ? "#FB923C" : "#EA580C";
    case "amino_acid":
      return isDark ? "#C084FC" : "#9333EA";
    default:
      return isDark ? "#2DD4BF" : "#0D9488";
  }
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
