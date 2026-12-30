import { StyleSheet, View } from "react-native";
import type { CupSwitchPreviewState } from "./useHeroCupGesture";

export function CupSwitchPreviewOutline({
  preview,
  size,
}: {
  preview: CupSwitchPreviewState;
  size: number;
}) {
  const isUpsize = preview.direction === "up";
  const outlineSize = Math.max(48, size + 16);
  const scale = isUpsize ? 1.08 : 0.92;
  const borderColor = isUpsize ? "#38bdf8" : "#0ea5e9";
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
      className="items-center justify-center"
    >
      <View
        testID="add-water-cup-switch-preview"
        style={{
          width: outlineSize,
          height: outlineSize,
          borderRadius: outlineSize / 2,
          borderWidth: 2,
          borderStyle: "dashed",
          borderColor,
          opacity: 0.72,
          transform: [{ scale }],
        }}
      />
    </View>
  );
}
