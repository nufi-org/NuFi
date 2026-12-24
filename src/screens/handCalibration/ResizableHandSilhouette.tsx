import React from "react";
import { View } from "react-native";
import {
  useSilhouetteController,
  type ResizableHandSilhouetteProps,
} from "./silhouetteGeometry";
import {
  SilhouetteCanvas,
  SilhouettePresetsAndReadout,
  SilhouetteTopBar,
} from "./SilhouetteSections";

export type { ResizableHandSilhouetteProps };

export const ResizableHandSilhouette: React.FC<ResizableHandSilhouetteProps> = (
  props,
) => {
  const ctrl = useSilhouetteController(props);

  return (
    <View className="gap-3">
      <SilhouetteTopBar ctrl={ctrl} />
      <SilhouetteCanvas ctrl={ctrl} />
      <SilhouettePresetsAndReadout ctrl={ctrl} />
    </View>
  );
};

export default ResizableHandSilhouette;
