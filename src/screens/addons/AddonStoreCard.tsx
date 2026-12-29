import React from "react";
import { View } from "react-native";
import { useProportionalScale } from "../../utils/scaling";
import { useAddonTranslator } from "../../i18n/addonTranslations";
import { getLocalizedText } from "./localizationAndRouting";
import { styles } from "./addonStoreCardStyles";
import {
  AddonStoreStatusMessages,
  CardActionButtons,
  CardTitleGroup,
  resolveNetworkMessage,
} from "./addonStoreCardParts";
import type { AddonStoreCardProps } from "./addonStoreCardTypes";

export { resolveSafeIconName } from "./addonStoreCardStyles";
export type { AddonStoreCardProps } from "./addonStoreCardTypes";

export const AddonStoreCard = (props: AddonStoreCardProps) => {
  const { item, installed, installedVersion, isRTL, language, labels, isDark } =
    props;
  const { t: tAddon } = useAddonTranslator(item.id);
  const { scale, responsiveSize } = useProportionalScale();
  const addonText = getLocalizedText(item, language);
  const networkMessage = resolveNetworkMessage(
    item,
    language,
    tAddon,
    labels.requiresNetwork,
  );
  const installedVersionLabel = installedVersion
    ? `${labels.installedVersion}: ${installedVersion}`
    : undefined;
  const rowDir = {
    flexDirection: "row" as const,
    direction: isRTL ? ("rtl" as const) : ("ltr" as const),
  };
  const textAlign = isRTL ? ("right" as const) : ("left" as const);

  return (
    <View
      testID={`store-addon-card-${item.id}`}
      style={[
        styles.card,
        {
          direction: isRTL ? "rtl" : "ltr",
          backgroundColor: isDark ? "#18181B" : "#FFFFFF",
          borderColor: isDark ? "#27272A" : "#E2E8F0",
        },
      ]}
    >
      <View style={[styles.cardHeaderRow, rowDir]}>
        <CardTitleGroup
          item={item}
          title={addonText.title}
          imageUrl={props.imageUrl}
          fallbackIconName={props.fallbackIconName}
          accentColor={props.accentColor}
          isDark={isDark}
          rowDir={rowDir}
          textAlign={textAlign}
          labels={labels}
          onOpenDetails={props.onOpenDetails}
        />

        <View style={[styles.cardActionsGroup, rowDir]}>
          <CardActionButtons
            item={item}
            installed={installed}
            updateAvailable={props.updateAvailable}
            progress={props.progress}
            showQuickAdd={props.showQuickAdd}
            placedOnScreen={props.placedOnScreen}
            labels={labels}
            actionPadX={scale(10, { min: 8, max: 12 })}
            actionPadY={responsiveSize(5, { min: 4, max: 6 })}
            actionFontSize={responsiveSize(11.5, { min: 10.5, max: 12.5 })}
            onDownload={props.onDownload}
            onDelete={props.onDelete}
            onQuickAdd={props.onQuickAdd}
          />
        </View>
      </View>

      <AddonStoreStatusMessages
        item={item}
        installed={installed}
        installedVersionLabel={installedVersionLabel}
        networkAvailable={props.networkAvailable}
        networkMessage={networkMessage}
        labels={labels}
        textAlign={textAlign}
        rowDir={rowDir}
      />
    </View>
  );
};
