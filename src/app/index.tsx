import { Redirect } from "expo-router";
import Storage from "../storage";

const HomeScreen = () => {
  let redirectTo: "/onboarding" | "/login" | "/(auth)/(tabs)/(home)" =
    "/onboarding";

  try {
    const onboardingCompleted = Storage.getItem("ONBOARDING_COMPLETED");
    const isGuest = Storage.getItem("IS_GUEST");

    if (onboardingCompleted === "true") {
      redirectTo = isGuest === "true" ? "/(auth)/(tabs)/(home)" : "/login";
    }
  } catch (error) {
    console.warn("Error reading storage:", error);
  }

  return <Redirect href={redirectTo} />;
};

export default HomeScreen;
