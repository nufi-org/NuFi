import { View } from "react-native";
import GridLayout from "@/src/components/GridLayout";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type {
  CustomizationScreenId,
  LayoutItem,
} from "@/src/store/customizationStore";
import {
  CustomizationAddPickerModal,
  CustomizationFooterClearance,
} from "./customizableScreenLayout/CustomizableScreenSections";
import { useCustomizableScreenController } from "./customizableScreenLayout/useCustomizableScreenController";

interface CustomizableScreenLayoutProps {
  screenId: CustomizationScreenId;
  initialHorizontalInset?: number;
  items: LayoutItem[];
  widgets: CustomizableWidget[];
  renderItem: (item: LayoutItem) => React.ReactNode;
}

const CustomizableScreenLayout = (props: CustomizableScreenLayoutProps) => {
  const { activeEditMode, addPickerModel, gridProps } =
    useCustomizableScreenController(props);

  return (
    <View>
      <GridLayout {...gridProps} />
      {activeEditMode ? (
        <>
          <CustomizationFooterClearance />
          <CustomizationAddPickerModal model={addPickerModel} />
        </>
      ) : null}
    </View>
  );
};

export default CustomizableScreenLayout;
