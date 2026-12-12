import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useProportionalScale } from "@/src/utils/scaling";

const BottomNavBarButton = () => {
  return <Pressable className="flex-1 items-center justify-center" />;
};

const BottomNavBar = () => {
  const { responsiveSize } = useProportionalScale();
  return (
    <SafeAreaView edges={["bottom"]}>
      <View
        className="w-full flex-row bg-lime-500"
        style={{ height: responsiveSize(64, { min: 56, max: 76 }) }}
      >
        <BottomNavBarButton />
        <BottomNavBarButton />
        <BottomNavBarButton />
        <BottomNavBarButton />
      </View>
    </SafeAreaView>
  );
};

export default BottomNavBar;
