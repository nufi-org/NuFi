import HealthyFoodAmico from "@/src/assets/images/onboarding/Healthy Food Amico.png";
import HealthyFoodBro from "@/src/assets/images/onboarding/Healthy Food Bro.png";
import ThinkingFaceBro from "@/src/assets/images/onboarding/Thinking face Bro.png";
import VeganFoodBro from "@/src/assets/images/onboarding/Vegan Food Bro.png";
import type { ImageSourcePropType } from "react-native";

export type OnboardingSlide = {
  id: string;
  titleKey: string;
  subtitleKey: string;
  descriptionKey?: string;
  image: ImageSourcePropType;
  isMeasurements?: boolean;
};

export const ONBOARDING_SLIDES: OnboardingSlide[] = [
  {
    id: "welcome",
    titleKey: "onboarding.slides.welcome.title",
    subtitleKey: "onboarding.slides.welcome.subtitle",
    descriptionKey: "onboarding.slides.welcome.description",
    image: HealthyFoodAmico,
    isMeasurements: false,
  },
  {
    id: "track",
    titleKey: "onboarding.slides.track.title",
    subtitleKey: "onboarding.slides.track.subtitle",
    descriptionKey: "onboarding.slides.track.description",
    image: HealthyFoodBro,
    isMeasurements: false,
  },
  {
    id: "goals",
    titleKey: "onboarding.slides.goals.title",
    subtitleKey: "onboarding.slides.goals.subtitle",
    descriptionKey: "onboarding.slides.goals.description",
    image: ThinkingFaceBro,
    isMeasurements: false,
  },
  {
    id: "measurements",
    titleKey: "onboarding.slides.measurements.title",
    subtitleKey: "onboarding.slides.measurements.subtitle",
    image: VeganFoodBro,
    isMeasurements: true,
  },
];
