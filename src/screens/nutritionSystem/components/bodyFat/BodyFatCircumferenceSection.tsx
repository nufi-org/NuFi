import { View } from "react-native";
import type { CircumferenceReadings } from "@/src/types/nutritionSystem";
import { BodyFatOptionalShapeCard } from "./BodyFatOptionalShapeCard";
import { BodyFatSiteRow } from "./BodyFatSiteRow";
import type { BodyFatSiteInfo, BodyFatSiteKey } from "./types";

interface BodyFatCircumferenceSectionProps {
  sex: string;
  sites: BodyFatSiteInfo[];
  circumferences: CircumferenceReadings;
  verifyOpen: Record<BodyFatSiteKey, boolean>;
  shapeOpen: boolean;
  onToggleVerify: (site: BodyFatSiteKey, currentShown: boolean) => void;
  onReadingChange: (
    site: BodyFatSiteKey,
    index: 0 | 1,
    value: number | null,
  ) => void;
  onToggleShape: () => void;
  onChestChange: (value: number | null) => void;
  onThighChange: (value: number | null) => void;
}

export function BodyFatCircumferenceSection({
  sex,
  sites,
  circumferences,
  verifyOpen,
  shapeOpen,
  onToggleVerify,
  onReadingChange,
  onToggleShape,
  onChestChange,
  onThighChange,
}: BodyFatCircumferenceSectionProps) {
  return (
    <View className="gap-3">
      {sites
        .filter((row) => row.visible)
        .map((row) => {
          const showSecond =
            verifyOpen[row.key] || circumferences[row.key][1] !== null;
          return (
            <BodyFatSiteRow
              key={row.key}
              siteKey={row.key}
              label={row.label}
              avg={row.avg}
              readings={circumferences[row.key]}
              showSecond={showSecond}
              onToggleVerify={() => onToggleVerify(row.key, showSecond)}
              onReadingChange={(index, value) =>
                onReadingChange(row.key, index, value)
              }
            />
          );
        })}

      <BodyFatOptionalShapeCard
        sex={sex}
        chest={circumferences.chest}
        thigh={circumferences.thigh}
        shapeOpen={shapeOpen}
        onToggleShape={onToggleShape}
        onChestChange={onChestChange}
        onThighChange={onThighChange}
      />
    </View>
  );
}
