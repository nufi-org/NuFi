import React from "react";
import { View } from "react-native";
import {
  VoiceReviewItemHints,
  VoiceReviewItemInlinePicker,
  VoiceReviewItemMacroSummary,
  VoiceReviewItemTopBar,
} from "./VoiceReviewItemDetailsHeaderSections";
import {
  VoiceReviewItemPortionSwitch,
  VoiceReviewItemQuantityChips,
} from "./VoiceReviewItemDetailsControls";
import type { VoiceReviewItemPresentation } from "./voiceReviewItemModel";
import type { VoiceReviewItemCardProps } from "./voiceReviewItemTypes";
import type { VoiceReviewItemCardController } from "./useVoiceReviewItemCard";

interface VoiceReviewItemDetailsProps {
  card: VoiceReviewItemCardController;
  props: VoiceReviewItemCardProps;
  presentation: VoiceReviewItemPresentation;
}

export const VoiceReviewItemDetails = ({
  card,
  props,
  presentation,
}: VoiceReviewItemDetailsProps) => {
  const { idx } = props;

  return (
    <View testID={`voice-expanded-body-${idx}`}>
      <VoiceReviewItemTopBar card={card} props={props} />
      <VoiceReviewItemInlinePicker card={card} props={props} />
      <VoiceReviewItemHints
        card={card}
        props={props}
        presentation={presentation}
      />
      <VoiceReviewItemMacroSummary presentation={presentation} />
      <VoiceReviewItemPortionSwitch
        card={card}
        props={props}
        presentation={presentation}
      />
      <VoiceReviewItemQuantityChips
        props={props}
        presentation={presentation}
      />
    </View>
  );
};
