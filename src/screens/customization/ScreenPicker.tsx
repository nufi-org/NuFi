import {
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import ScreenView from "@/src/components/ScreenView";
import {
  CUSTOMIZATION_SCREENS,
  type CustomizableWidget,
  getUnifiedWidgetRegistry,
} from "@/src/screens/customization/builtInRegistry";
import { useLocalSearchParams } from "expo-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Text, View, type ScrollViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  getFirstParam,
  resolveCustomizationFocusSection,
} from "@/src/utils/navigation/focusTarget";
import {
  GridDensitySection,
  RegistryErrorBanner,
  ScreenPickerRow,
} from "./ScreenPickerParts";

const ScreenPicker = () => {
  const { t } = useTranslation();
  const localParams = useLocalSearchParams<{
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const resolvedFocusSection = resolveCustomizationFocusSection(
    localParams.focusSection,
  );
  const resolvedFocusNonce = getFirstParam(localParams.focusTs) ?? null;
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const gridResolution = useCustomizationStore((state) => state.gridResolution);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const [registryError, setRegistryError] = useState(false);
  const loadRegistry = useCallback(() => {
    setRegistryError(false);
    void getUnifiedWidgetRegistry().then(setWidgets, () =>
      setRegistryError(true),
    );
  }, []);
  useEffect(() => {
    let active = true;
    void getUnifiedWidgetRegistry().then(
      (loaded) => {
        if (active) setWidgets(loaded);
      },
      () => {
        if (active) setRegistryError(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <ScreenView scrollable padding scrollRef={scrollViewRef}>
      <FocusHighlightProvider
        scrollViewRef={scrollViewRef}
        contentRef={contentRef}
        targetId={resolvedFocusSection ?? null}
        targetNonce={resolvedFocusNonce}
      >
        <View ref={contentRef} collapsable={false} className="gap-3">
          <Text className="mb-1 text-xl font-bold text-black dark:text-white">
            {t("customization.chooseScreen")}
          </Text>
          <GridDensitySection gridResolution={gridResolution} />
          {registryError ? (
            <RegistryErrorBanner onRetry={loadRegistry} />
          ) : null}
          {CUSTOMIZATION_SCREENS.map((screen) => {
            const count = widgets.filter(
              (widget) => widget.screenId === screen.id,
            ).length;
            return (
              <ScreenPickerRow
                key={screen.id}
                screen={screen}
                widgetCount={count}
              />
            );
          })}
        </View>
      </FocusHighlightProvider>
    </ScreenView>
  );
};

export default ScreenPicker;
