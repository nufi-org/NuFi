import React from "react";
import { View } from "react-native";
import {
  useSilhouetteController,
  type ResizableHandSilhouetteProps,
} from "./silhouetteController";
import {
  SilhouetteCanvas,
  SilhouettePresetsAndReadout,
  SilhouetteTopBar,
} from "./SilhouetteSections";

export {
  useSilhouetteController,
  type ResizableHandSilhouetteProps,
  type SilhouetteController,
} from "./silhouetteController";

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
