import type { WheelPickerOption } from "@/src/utils/measurementUnits";

export const resolveSelectedWheelIndex = (
  options: WheelPickerOption[],
  selectedValue: number,
): number => {
  if (options.length === 0) return 0;
  let bestIndex = 0;
  let smallestDiff = Math.abs(options[0].value - selectedValue);
  for (let i = 1; i < options.length; i += 1) {
    const diff = Math.abs(options[i].value - selectedValue);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      bestIndex = i;
    }
  }
  return bestIndex;
};

export const resolveClampedWheelIndex = (
  offsetY: number,
  itemHeight: number,
  optionsLength: number,
): number =>
  Math.min(optionsLength - 1, Math.max(0, Math.round(offsetY / itemHeight)));

export const shouldSkipWheelSync = (
  skipNextEffect: boolean,
  unitChanged: boolean,
): boolean => {
  if (!skipNextEffect) return false;
  return !unitChanged;
};

export const shouldCommitDragScroll = (
  velocityY: number,
  platformOS: string,
): boolean => {
  if (velocityY < 0.08) return true;
  return platformOS === "web";
};
