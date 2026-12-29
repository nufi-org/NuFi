import { useColorScheme } from "nativewind";
import { useProportionalScale } from "@/src/utils/scaling";

export function useMealPreferencesAppearance() {
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  return {
    isDark: colorScheme === "dark",
    stepperSize: responsiveSize(38, { min: 34, max: 44 }),
    orderBtnSize: responsiveSize(34, { min: 32, max: 40 }),
    checkboxSize: responsiveSize(24, { min: 22, max: 28 }),
  };
}
