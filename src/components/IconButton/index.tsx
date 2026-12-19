import { Pressable, View } from "react-native";
import { IconButtonProps } from "./types";
import { useProportionalScale } from "@/src/utils/scaling";

const IconButton = (props: IconButtonProps) => {
  const { icon, onPress, testID, accessibilityLabel } = props;
  const { responsiveSize } = useProportionalScale();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className="rounded-full p-2 active:bg-gray-200 dark:active:bg-gray-700"
      style={{
        padding: responsiveSize(8, { min: 6, max: 12 }),
      }}
    >
      <View style={{ pointerEvents: "none" }}>{icon}</View>
    </Pressable>
  );
};

export default IconButton;
