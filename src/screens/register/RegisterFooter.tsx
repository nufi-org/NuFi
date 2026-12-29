import Button from "@/src/components/Button";
import Stepper from "@/src/components/Stepper";
import { translateText } from "@/src/i18n";
import type { PasswordErrors } from "./types";
import { isRegisterFormReady } from "./useRegisterForm";
import { View } from "react-native";

export const RegisterFooter = (params: {
  activeStep: number;
  passwordErrors: PasswordErrors;
  onNext: () => void;
}) => {
  const { activeStep, passwordErrors, onNext } = params;
  if (activeStep >= 3) return null;
  return (
    <View className="items-center justify-end pb-8">
      <Stepper
        steps={[
          translateText("Account"),
          translateText("Personal"),
          translateText("Review"),
        ]}
        activeStep={activeStep}
      />
      <Button
        label={
          activeStep === 2 ? translateText("Register") : translateText("Next")
        }
        disabled={!isRegisterFormReady(passwordErrors)}
        onPress={onNext}
      />
    </View>
  );
};
