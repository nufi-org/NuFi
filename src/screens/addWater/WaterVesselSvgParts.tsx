import React from "react";
import Svg, {
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

interface WaterVesselLiquidLayerProps {
  clamped: number;
  wavePath: string;
  fillY: number;
  waveCrest: number;
  clipId: string;
  gradId: string;
  isHero: boolean;
}

export const WaterVesselLiquidLayer = ({
  clamped,
  wavePath,
  fillY,
  waveCrest,
  clipId,
  gradId,
  isHero,
}: WaterVesselLiquidLayerProps) => {
  if (clamped <= 0) return null;
  return (
    <>
      <Path
        d={wavePath}
        fill={`url(#${gradId})`}
        clipPath={`url(#${clipId})`}
      />
      <Path
        d={`M 0 ${fillY + 1} Q 25 ${fillY - waveCrest + 1} 50 ${fillY + 1} T 100 ${fillY + 1}`}
        fill="none"
        stroke="#e0f2fe"
        strokeWidth={isHero ? 2.2 : 1.4}
        strokeOpacity={0.7}
        clipPath={`url(#${clipId})`}
      />
    </>
  );
};

interface WaterVesselSpecularHighlightProps {
  isHero: boolean;
  fillTopY: number;
  fillBottomY: number;
  isDark: boolean;
  clipId: string;
}

export const WaterVesselSpecularHighlight = ({
  isHero,
  fillTopY,
  fillBottomY,
  isDark,
  clipId,
}: WaterVesselSpecularHighlightProps) => {
  if (!isHero) return null;
  return (
    <Path
      d={`M 36 ${fillTopY + 8} L 38 ${fillBottomY - 10}`}
      fill="none"
      stroke="#ffffff"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeOpacity={isDark ? 0.16 : 0.55}
      clipPath={`url(#${clipId})`}
    />
  );
};

export const WaterVesselDetailAccent = ({
  detail,
  strokeColor,
  isHero,
}: {
  detail: string | undefined;
  strokeColor: string;
  isHero: boolean;
}) => {
  if (!detail) return null;
  return (
    <Path
      d={detail}
      fill="none"
      stroke={strokeColor}
      strokeWidth={isHero ? 2.8 : 2.3}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
};

export const WaterOverflowArtwork = ({ isDark }: { isDark: boolean }) => (
  <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
    <Defs>
      <LinearGradient id="overflow-water-grad" x1="0" y1="0" x2="0" y2="1">
        <Stop
          offset="0%"
          stopColor={isDark ? "#0ea5e9" : "#38bdf8"}
          stopOpacity={isDark ? "0.26" : "0.22"}
        />
        <Stop
          offset="45%"
          stopColor={isDark ? "#0284c7" : "#0ea5e9"}
          stopOpacity={isDark ? "0.38" : "0.30"}
        />
        <Stop
          offset="100%"
          stopColor={isDark ? "#0369a1" : "#0284c7"}
          stopOpacity={isDark ? "0.55" : "0.42"}
        />
      </LinearGradient>
    </Defs>
    <Rect x="0" y="0" width="100" height="100" fill="url(#overflow-water-grad)" />
    <Path
      d="M0 10 Q25 4 50 10 T100 10 L100 14 L0 14 Z"
      fill={isDark ? "#7dd3fc" : "#bae6fd"}
      fillOpacity="0.45"
    />
  </Svg>
);
