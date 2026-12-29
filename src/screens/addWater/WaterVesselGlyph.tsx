import React from "react";
import {
  Animated,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import Svg, {
  ClipPath,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import type { WaterVesselSilhouette } from "./waterLoggingLogic";
import type { VesselShapeConfig } from "./waterVesselCustomization";
import {
  WaterOverflowArtwork,
  WaterVesselDetailAccent,
  WaterVesselLiquidLayer,
  WaterVesselSpecularHighlight,
} from "./WaterVesselSvgParts";
import { buildWaterVesselRenderModel } from "./waterVesselGlyphModel";
import { useWaterOverflowAnimation } from "./useWaterOverflowAnimation";

interface WaterVesselGlyphProps {
  silhouette: WaterVesselSilhouette;
  fillRatio: number;
  size: number;
  isDark?: boolean;
  isHero?: boolean;
  shape?: VesselShapeConfig;
  isRTL?: boolean;
  idSuffix?: string;
}

export const WaterVesselGlyph: React.FC<WaterVesselGlyphProps> = ({
  silhouette,
  fillRatio,
  size,
  isDark = false,
  isHero = false,
  shape,
  isRTL = false,
  idSuffix,
}) => {
  const model = buildWaterVesselRenderModel({
    silhouette,
    fillRatio,
    isDark,
    isHero,
    shape,
    isRTL,
    idSuffix,
  });
  const { spec } = model;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id={model.clipId}>
          <Path d={spec.body} />
        </ClipPath>
        <LinearGradient id={model.gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.90" />
          <Stop offset="45%" stopColor="#38bdf8" stopOpacity="0.94" />
          <Stop
            offset="100%"
            stopColor={isDark ? "#0369a1" : "#0284c7"}
            stopOpacity="0.98"
          />
        </LinearGradient>
      </Defs>
      <Path d={spec.body} fill={model.bodyBg} />
      <WaterVesselLiquidLayer
        clamped={model.clamped}
        wavePath={model.wavePath}
        fillY={model.fillY}
        waveCrest={model.waveCrest}
        clipId={model.clipId}
        gradId={model.gradId}
        isHero={isHero}
      />
      <WaterVesselSpecularHighlight
        isHero={isHero}
        fillTopY={spec.fillTopY}
        fillBottomY={spec.fillBottomY}
        isDark={isDark}
        clipId={model.clipId}
      />
      <Path
        d={spec.body}
        fill="none"
        stroke={model.strokeColor}
        strokeWidth={isHero ? 3 : 2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <WaterVesselDetailAccent
        detail={spec.detail}
        strokeColor={model.strokeColor}
        isHero={isHero}
      />
    </Svg>
  );
};

interface WaterOverflowOverlayProps {
  visible: boolean;
  isDark?: boolean;
}

export const WaterOverflowOverlay: React.FC<WaterOverflowOverlayProps> = ({
  visible,
  isDark = false,
}) => {
  const { height } = useWindowDimensions();
  const progress = useWaterOverflowAnimation(visible);
  if (!visible) return null;
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
  });
  return (
    <Animated.View
      testID="add-water-overflow-overlay"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 5,
          transform: [{ translateY }],
          opacity: progress.interpolate({
            inputRange: [0, 0.15, 1],
            outputRange: [0, 0.85, 1],
          }),
        },
      ]}
    >
      <WaterOverflowArtwork isDark={isDark} />
    </Animated.View>
  );
};
