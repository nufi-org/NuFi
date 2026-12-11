import { Dimensions } from "react-native";

// الأبعاد المرجعية الأساسية (Baseline 100%)
const guidelineBaseWidth = 375;
const guidelineBaseHeight = 812;

// دوال التحجيم المتجاوبة مع حجم الشاشة
export const scale = (size: number) =>
  (Dimensions.get("window").width / guidelineBaseWidth) * size;

export const verticalScale = (size: number) =>
  (Dimensions.get("window").height / guidelineBaseHeight) * size;

export const moderateScale = (size: number, factor = 0.5) =>
  size + (scale(size) - size) * factor;
