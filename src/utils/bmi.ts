import type { User } from "@/src/query/hooks/useMe";

const getBmiCategory = (bmi: number) => {
  if (!Number.isFinite(bmi) || bmi <= 0) {
    return "Invalid BMI";
  }

  if (bmi < 18.5) {
    return "Underweight";
  } else if (bmi < 25.0) {
    return "Normal";
  } else if (bmi < 30.0) {
    return "Overweight";
  } else if (bmi < 35.0) {
    return "Obesity Class I";
  } else if (bmi < 40.0) {
    return "Obesity Class II";
  }
  return "Extreme Obesity";
};

const calculateBMI = ({ weight, height }: User) => {
  if (!Number.isFinite(weight)) return "N/A";
  if (!Number.isFinite(height)) return "N/A";
  if (weight <= 0) return "N/A";
  if (height <= 0) return "N/A";

  return (weight / (height / 100) ** 2).toFixed(2);
};

export { getBmiCategory, calculateBMI };
