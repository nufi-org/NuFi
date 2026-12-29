import { useCallback, useState } from "react";
import type {
  CircumferenceReadings,
  CircumferenceSiteReadings,
} from "@/src/types/nutritionSystem";
import type { BodyFatSiteKey } from "./types";

interface BodyFatReadingsProfile {
  sex: string;
  circumferences: CircumferenceReadings;
}

type UpdateCircumferences = (patch: {
  circumferences: CircumferenceReadings;
}) => void;

export function useBodyFatReadings(
  profile: BodyFatReadingsProfile,
  updateProfile: UpdateCircumferences,
) {
  const [verifyOpen, setVerifyOpen] = useState<Record<BodyFatSiteKey, boolean>>({
    neck: profile.circumferences.neck[1] !== null,
    waist: profile.circumferences.waist[1] !== null,
    hip: profile.circumferences.hip[1] !== null,
  });
  const [shapeOpen, setShapeOpen] = useState(
    profile.sex === "male"
      ? profile.circumferences.chest !== null ||
          profile.circumferences.thigh !== null
      : profile.circumferences.thigh !== null,
  );

  const updateSiteReading = useCallback(
    (site: BodyFatSiteKey, index: 0 | 1, value: number | null) => {
      const current = [
        ...profile.circumferences[site],
      ] as CircumferenceSiteReadings;
      current[index] = value;
      updateProfile({
        circumferences: {
          ...profile.circumferences,
          [site]: current,
        },
      });
    },
    [profile.circumferences, updateProfile],
  );

  const toggleVerify = useCallback(
    (site: BodyFatSiteKey, currentShown: boolean) => {
      setVerifyOpen((prev) => ({ ...prev, [site]: !currentShown }));
    },
    [],
  );
  const toggleShape = useCallback(() => setShapeOpen((prev) => !prev), []);
  const updateChest = useCallback(
    (chest: number | null) =>
      updateProfile({
        circumferences: { ...profile.circumferences, chest },
      }),
    [profile.circumferences, updateProfile],
  );
  const updateThigh = useCallback(
    (thigh: number | null) =>
      updateProfile({
        circumferences: { ...profile.circumferences, thigh },
      }),
    [profile.circumferences, updateProfile],
  );

  return {
    verifyOpen,
    shapeOpen,
    updateSiteReading,
    toggleVerify,
    toggleShape,
    updateChest,
    updateThigh,
  };
}
