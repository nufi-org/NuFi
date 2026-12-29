import type { ImageSourcePropType } from "react-native";
import type { Ionicons } from "@expo/vector-icons";

export type FoodSourceKind = "foundation" | "fndds" | "sr_legacy" | "addon";

export interface FoodSourceBadgeModel {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  containerWithImage: string;
  containerNoImage: string;
  textWithImage: string;
  textNoImage: string;
}

export interface MacroCardModel {
  id: "calories" | "protein" | "carbs" | "fat";
  title: string;
  value: number;
  unit: string;
  icon: ImageSourcePropType;
  iconColor: string;
}
