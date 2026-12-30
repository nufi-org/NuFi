import { Image, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ConsumedAtChip } from "@/src/components/ConsumedAtChip";
import { HandPortionWidget } from "@/src/components/HandPortionWidget";
import type { WidgetSize } from "@/src/store/customizationStore";
import type { IoniconName, Measurement } from "../constants";
import type { HandWidgetFood } from "../useMeasurementScreen";

type MeasurementHeaderSectionProps = {
  displayName: string;
  highResImage?: string;
  categoryIconName: IoniconName;
  categoryTitle?: string;
  isHandWidgetVisible: boolean;
  handWidgetFood: HandWidgetFood | null;
  handWidgetSize: WidgetSize;
  measurements: Measurement[];
  activeHandOverrideGrams: number | null;
  onApplyEstimateGrams: (grams: number) => void;
  onSwitchToGrams: () => void;
};

export const MeasurementHeaderSection = ({
  displayName,
  highResImage,
  categoryIconName,
  categoryTitle,
  isHandWidgetVisible,
  handWidgetFood,
  handWidgetSize,
  measurements,
  activeHandOverrideGrams,
  onApplyEstimateGrams,
  onSwitchToGrams,
}: MeasurementHeaderSectionProps) => (
  <>
    <Text className="text-2xl font-bold text-center text-black dark:text-white">
      {displayName}
    </Text>

    <View className="w-full">
      <ConsumedAtChip variant="form" testID="measurement-consumed-at-chip" />
    </View>

    {highResImage ? (
      <Image
        className="w-full rounded-lg"
        style={{ width: "100%", height: 160, resizeMode: "cover" }}
        source={{ uri: highResImage }}
      />
    ) : (
      <View className="h-32 w-full items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/40">
        <Ionicons name={categoryIconName} size={48} color="#059669" />
        {categoryTitle ? (
          <Text className="mt-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {categoryTitle}
          </Text>
        ) : null}
      </View>
    )}

    {isHandWidgetVisible && handWidgetFood ? (
      <HandPortionWidget
        food={handWidgetFood}
        measurements={measurements}
        activeEstimateGrams={activeHandOverrideGrams}
        size={handWidgetSize}
        onApplyEstimateGrams={onApplyEstimateGrams}
        onSwitchToGrams={onSwitchToGrams}
      />
    ) : null}
  </>
);
