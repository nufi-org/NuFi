import Storage from "@/src/storage";
import type { AnalyzerBodyType, AnalyzerGender, AnalyzerGoal } from "./activityAnalyzerMath";

export const persistActivityAnalyzerResult = ({
  gender,
  bmr,
  calculatedTDEE,
  bodyType,
  userGoal,
  bodyFat,
}: {
  gender: AnalyzerGender;
  bmr: number;
  calculatedTDEE: number;
  bodyType: AnalyzerBodyType;
  userGoal: AnalyzerGoal;
  bodyFat: number | null;
}) => {
  Storage.setItem("USER_GENDER", gender);
  Storage.setItem("LOCAL_BMR", bmr.toString());
  Storage.setItem("LOCAL_TDEE", calculatedTDEE.toString());
  Storage.setItem("USER_BODY_TYPE", bodyType);
  Storage.setItem("USER_TARGET_GOAL", userGoal);
  if (bodyFat) Storage.setItem("USER_BODY_FAT", bodyFat.toString());
};
