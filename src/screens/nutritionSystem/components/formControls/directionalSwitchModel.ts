export const SWITCH_TRACK_WIDTH = 40;
export const SWITCH_TRACK_HEIGHT = 20;
export const SWITCH_THUMB_SIZE = 20;
export const SWITCH_TRACK_COLOR_OFF = "#D1D5DB";
export const SWITCH_TRACK_COLOR_ON = "#10B981";
export const SWITCH_THUMB_COLOR = "#FAFAFA";

export interface DirectionalSwitchColors {
  false?: string;
  true?: string;
}

export interface DirectionalSwitchProps {
  accessibilityLabel: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  trackColor?: DirectionalSwitchColors;
}

export function resolveSwitchThumbLeft(params: {
  value: boolean;
  isRTL: boolean;
}): number {
  const maxLeft = SWITCH_TRACK_WIDTH - SWITCH_THUMB_SIZE;
  if (params.isRTL) {
    return params.value ? 0 : maxLeft;
  }
  return params.value ? maxLeft : 0;
}
