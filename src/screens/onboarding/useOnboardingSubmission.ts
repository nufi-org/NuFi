import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { router } from "expo-router";
import { validateMeasurements } from "./measurementValidation";
import {
  type OnboardingSubmissionValues,
  persistOnboardingCompletion,
} from "./onboardingSubmissionPersistence";

export const useOnboardingSubmission = (values: OnboardingSubmissionValues) => {
  const { t } = useTranslation();
  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleFinishAndStart = useCallback(() => {
    if (isSubmittingRef.current) return;

    const validation = validateMeasurements({
      weightKg: values.weightKg,
      heightCm: values.heightCm,
      ageYears: values.ageYears,
    });
    if (!validation.valid) {
      Alert.alert(t(validation.error.titleKey), t(validation.error.messageKey));
      return;
    }

    isSubmittingRef.current = true;
    if (isMountedRef.current) setIsSubmitting(true);

    try {
      persistOnboardingCompletion({
        ...values,
        guestFirstName: t("profile.GUEST_NAME"),
      });
      router.replace("/(auth)/(tabs)/(home)");
    } catch (error) {
      isSubmittingRef.current = false;
      if (isMountedRef.current) setIsSubmitting(false);
      throw error;
    }
  }, [t, values]);

  return { isSubmitting, handleFinishAndStart };
};
