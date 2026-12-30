import { useEffect, useRef, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { WaterVesselGlyph } from "../WaterVesselGlyph";
import type { VesselShapeConfig } from "../waterVesselCustomization";
import type { WaterVesselPreset } from "../waterLoggingLogic";
import { CupSwitchPreviewOutline } from "./CupSwitchPreviewOutline";
import type { useHeroDrag } from "./useHeroDrag";
import { useHeroDragResponders } from "./useHeroDragResponders";

export function HeroDragSurface({
  drag,
  heroVessel,
  heroShape,
  heroLabel,
  formattedCurrentAmount,
  heroCapacityLabel,
  heroGlyphSize,
  fillRatio,
  isDark,
  isRTL,
  isWeb,
  isOverflowActive,
  triggerBounce,
}: {
  drag: ReturnType<typeof useHeroDrag>;
  heroVessel: WaterVesselPreset;
  heroShape: VesselShapeConfig;
  heroLabel: string;
  formattedCurrentAmount: string;
  heroCapacityLabel: string;
  heroGlyphSize: number;
  fillRatio: number;
  isDark: boolean;
  isRTL: boolean;
  isWeb: boolean;
  isOverflowActive: boolean;
  triggerBounce: () => void;
}) {
  const { t } = useTranslation();
  const attachWebHeroNode = drag.attachWebHeroNode;
  const surfaceRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    attachWebHeroNode(surfaceRef.current);
    return () => attachWebHeroNode(null);
  }, [attachWebHeroNode]);
  const responderProps = useHeroDragResponders({
    drag,
    isWeb,
    isOverflowActive,
    triggerBounce,
  });
  return (
    <View
      ref={surfaceRef}
      testID="add-water-hero-drag-surface"
      accessibilityLabel={t("home.addWater.labels.heroA11y", {
        vessel: heroLabel,
        amount: formattedCurrentAmount,
        capacity: heroCapacityLabel,
      })}
      {...responderProps}
      style={
        isWeb
          ? ({ cursor: "ns-resize", userSelect: "none" } as never)
          : undefined
      }
      className="items-center justify-center rounded-full bg-sky-50/90 p-2.5 dark:bg-sky-950/35"
    >
      <WaterVesselGlyph
        idSuffix={`hero-${heroVessel.id}`}
        silhouette={heroVessel.silhouette}
        shape={heroShape}
        fillRatio={fillRatio}
        size={heroGlyphSize}
        isDark={isDark}
        isHero
        isRTL={isRTL}
      />
      {drag.cupSwitchPreview ? (
        <CupSwitchPreviewOutline
          preview={drag.cupSwitchPreview}
          size={heroGlyphSize}
        />
      ) : null}
    </View>
  );
}
