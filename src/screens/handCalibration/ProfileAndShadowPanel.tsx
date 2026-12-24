import React from "react";
import { View } from "react-native";
import {
  useProfileAndShadowController,
  type ProfileAndShadowPanelProps,
} from "./profileAndShadowModel";
import {
  ProfileLabelAndHandSection,
  ProfileLocksAndBiasSection,
  ProfileStatusBanner,
  ProfileStorageExportShadowSection,
} from "./ProfileAndShadowSections";

export type { ProfileAndShadowPanelProps };

export const ProfileAndShadowPanel: React.FC<ProfileAndShadowPanelProps> = (
  props,
) => {
  const ctrl = useProfileAndShadowController(props);

  return (
    <View className="gap-5">
      <ProfileStatusBanner ctrl={ctrl} />
      <ProfileLabelAndHandSection ctrl={ctrl} />
      <ProfileLocksAndBiasSection ctrl={ctrl} />
      <ProfileStorageExportShadowSection ctrl={ctrl} />
    </View>
  );
};

export default ProfileAndShadowPanel;
