import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import Svg, {
  ClipPath,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import type { WaterVesselSilhouette } from "./waterLoggingLogic";
import {
  buildVesselSvgGeometry,
  getDefaultVesselShape,
  type VesselShapeConfig,
} from "./waterVesselCustomization";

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
  const resolvedShape = shape ?? getDefaultVesselShape(silhouette);
  const spec = buildVesselSvgGeometry(resolvedShape, isRTL);
  const clamped = Math.min(1, Math.max(0, fillRatio));
  const usableHeight = Math.max(1, spec.fillBottomY - spec.fillTopY);
  const fillHeight = usableHeight * clamped;
  const fillY = spec.fillBottomY - fillHeight;
  const safeSuffix = (idSuffix ?? silhouette).replace(/[^a-zA-Z0-9_-]/g, "_");
  const clipId = `vessel-clip-${safeSuffix}-${isHero ? "hero" : "side"}-${isRTL ? "rtl" : "ltr"}`;
  const gradId = `vessel-grad-${safeSuffix}-${isHero ? "hero" : "side"}`;
  const strokeColor = isHero
    ? isDark
      ? "#7dd3fc"
      : "#0284c7"
    : isDark
      ? "#64748b"
      : "#64748b";
  const bodyBg = isDark ? "#0c1e35" : "#f0f9ff";

  // Gentle curved liquid meniscus crest for tactile "living water" feedback
  const waveCrest = Math.min(3.5, Math.max(1.2, fillHeight * 0.08));
  const wavePath = `M 0 ${fillY} Q 25 ${fillY - waveCrest} 50 ${fillY} T 100 ${fillY} L 100 ${spec.fillBottomY + 4} L 0 ${spec.fillBottomY + 4} Z`;

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id={clipId}>
          <Path d={spec.body} />
        </ClipPath>
        <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.90" />
          <Stop offset="45%" stopColor="#38bdf8" stopOpacity="0.94" />
          <Stop
            offset="100%"
            stopColor={isDark ? "#0369a1" : "#0284c7"}
            stopOpacity="0.98"
          />
        </LinearGradient>
      </Defs>

      {/* Soft vessel glass interior */}
      <Path d={spec.body} fill={bodyBg} />

      {/* Living liquid wave fill clipped cleanly inside contour */}
      {clamped > 0 ? (
        <>
          <Path
            d={wavePath}
            fill={`url(#${gradId})`}
            clipPath={`url(#${clipId})`}
          />
          {/* Subtle surface shimmer highlight on top of meniscus */}
          <Path
            d={`M 0 ${fillY + 1} Q 25 ${fillY - waveCrest + 1} 50 ${fillY + 1} T 100 ${fillY + 1}`}
            fill="none"
            stroke="#e0f2fe"
            strokeWidth={isHero ? 2.2 : 1.4}
            strokeOpacity={0.7}
            clipPath={`url(#${clipId})`}
          />
        </>
      ) : null}

      {/* Subtle glass specular reflection inside vessel */}
      {isHero ? (
        <Path
          d={`M 36 ${spec.fillTopY + 8} L 38 ${spec.fillBottomY - 10}`}
          fill="none"
          stroke="#ffffff"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeOpacity={isDark ? 0.16 : 0.55}
          clipPath={`url(#${clipId})`}
        />
      ) : null}

      {/* Vessel outline */}
      <Path
        d={spec.body}
        fill="none"
        stroke={strokeColor}
        strokeWidth={isHero ? 3 : 2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Accents: handle / lid / straw / spout */}
      {spec.detail ? (
        <Path
          d={spec.detail}
          fill="none"
          stroke={strokeColor}
          strokeWidth={isHero ? 2.8 : 2.3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
    </Svg>
  );
};

interface WaterOverflowOverlayProps {
  visible: boolean;
  isDark?: boolean;
}

/**
 * Full-screen rising translucent water Easter egg overlay (> 2500 ml).
 * Uses GPU-friendly transform animations, honors reduced-motion preferences,
 * and stays pointerEvents="none" so warnings, Undo/Cancel, and cooldown Save stay usable.
 */
export const WaterOverflowOverlay: React.FC<WaterOverflowOverlayProps> = ({
  visible,
  isDark = false,
}) => {
  const { height } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {
        // Ignore on platforms where query is unsupported
      });

    const sub = AccessibilityInfo.addEventListener?.(
      "reduceMotionChanged",
      (enabled) => {
        setReduceMotion(Boolean(enabled));
      },
    );

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    const target = visible ? 1 : 0;
    if (reduceMotion) {
      progress.setValue(target);
      return;
    }

    const anim = Animated.timing(progress, {
      toValue: target,
      duration: visible ? 550 : 280,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [progress, reduceMotion, visible]);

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
    </Animated.View>
  );
};
