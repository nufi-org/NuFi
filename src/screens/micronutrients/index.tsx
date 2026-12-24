import React, { memo } from "react";
import {
  MicronutrientsBanners,
  MicronutrientsClinicalNotice,
  MicronutrientsCompletenessCard,
  MicronutrientsDriversCard,
  MicronutrientsHeaderCard,
  MicronutrientsInteractionsCard,
  MicronutrientsItemsSection,
  MicronutrientsScrollShell,
  MicronutrientsSummaryStrip,
} from "./MicronutrientsSections";
import { useMicronutrientsController } from "./micronutrientsModel";

const MicronutrientsScreen = memo(function MicronutrientsScreen() {
  const model = useMicronutrientsController();

  return (
    <MicronutrientsScrollShell
      focusTargetId={model.focusTargetId}
      focusNonce={model.focusNonce}
    >
      <MicronutrientsHeaderCard model={model.header} />
      <MicronutrientsBanners model={model.banners} />
      <MicronutrientsDriversCard model={model.drivers} />
      <MicronutrientsCompletenessCard model={model.completeness} />
      <MicronutrientsSummaryStrip model={model.summary} />
      <MicronutrientsInteractionsCard model={model.interactions} />
      <MicronutrientsItemsSection model={model.itemsSection} />
      <MicronutrientsClinicalNotice notice={model.clinicalNotice} />
    </MicronutrientsScrollShell>
  );
});

export default MicronutrientsScreen;
