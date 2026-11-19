import { Dimensions } from "react-native";

// قراءة أبعاد الشاشة مرة واحدة وثابتة (Static) عند تشغيل التطبيق
const { width, height } = Dimensions.get("window");

// الأبعاد المرجعية الأساسية (Baseline 100%)
const guidelineBaseWidth = 375;
const guidelineBaseHeight = 812;

// دوال التحجيم الثابتة (لا تعتمد على تغيير الحالة setState نهائياً)
export const scale = (size: number) => (width / guidelineBaseWidth) * size;

export const verticalScale = (size: number) =>
  (height / guidelineBaseHeight) * size;

export const moderateScale = (size: number, factor = 0.5) =>
  size + (scale(size) - size) * factor;
