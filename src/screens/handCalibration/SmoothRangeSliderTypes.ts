export interface SmoothRangeSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  accessibilityLabel: string;
  minusAccessibilityLabel?: string;
  plusAccessibilityLabel?: string;
  isRtl?: boolean;
  showStepButtons?: boolean;
  formatValue?: (val: number) => string;
  label?: string;
}
