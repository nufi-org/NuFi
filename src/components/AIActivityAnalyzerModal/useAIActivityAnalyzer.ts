import { useState } from "react";
import {
  calculateActivityAnalysis,
  type AnalyzerBodyType,
  type AnalyzerGender,
  type AnalyzerGoal,
} from "./activityAnalyzerMath";
import { persistActivityAnalyzerResult } from "./activityAnalyzerStorage";

export const useAIActivityAnalyzer = ({
  userWeight,
  userHeight,
  userAge,
}: {
  userWeight: number;
  userHeight: number;
  userAge: number;
}) => {
  const [gender, setGender] = useState<AnalyzerGender>("male");
  const [userDescription, setUserDescription] = useState("");
  const [bodyType, setBodyType] = useState<AnalyzerBodyType>("average");
  const [userGoal, setUserGoal] = useState<AnalyzerGoal>("maintain");
  const [waist, setWaist] = useState("");
  const [neck, setNeck] = useState("");
  const [hip, setHip] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [finalMultiplier, setFinalMultiplier] = useState<number>(1.2);
  const [calculatedBodyFat, setCalculatedBodyFat] = useState<number | null>(
    null,
  );
  const idealWeight = Math.round(22 * Math.pow(userHeight / 100, 2));

  const handleAdvancedLocalAnalysis = () => {
    setIsAnalyzing(true);
    setAnalysisResult(null);
    setTimeout(() => {
      setIsAnalyzing(false);
      const result = calculateActivityAnalysis({
        gender,
        userDescription,
        bodyType,
        waist,
        neck,
        hip,
        userWeight,
        userHeight,
        userAge,
      });
      if (result.bodyFat !== null) setCalculatedBodyFat(result.bodyFat);
      setFinalMultiplier(result.multiplier);
      setAnalysisResult(result.analysisResult);
      persistActivityAnalyzerResult({
        gender,
        bmr: result.bmr,
        calculatedTDEE: result.calculatedTDEE,
        bodyType,
        userGoal,
        bodyFat: result.bodyFat,
      });
    }, 600);
  };

  return {
    gender,
    setGender,
    userDescription,
    setUserDescription,
    bodyType,
    setBodyType,
    userGoal,
    setUserGoal,
    waist,
    setWaist,
    neck,
    setNeck,
    hip,
    setHip,
    isAnalyzing,
    analysisResult,
    finalMultiplier,
    calculatedBodyFat,
    idealWeight,
    handleAdvancedLocalAnalysis,
  };
};
