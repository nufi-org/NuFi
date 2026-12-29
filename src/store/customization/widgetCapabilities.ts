import {
  getBuiltInWidgets,
  getWidgetSize,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import type {
  LayoutItem,
  LayoutPermissionItem,
  WidgetSize,
} from "./types";

export const getCapabilityFamily = (capabilityPrefix: string): string => {
  const separator = capabilityPrefix.indexOf(".");
  return separator < 0
    ? capabilityPrefix
    : capabilityPrefix.slice(0, separator);
};

export const resolveSupportedSize = (
  widget: Pick<CustomizableWidget, "defaultSize" | "supportedSizes">,
  requestedSize: unknown,
): WidgetSize => getWidgetSize(widget, requestedSize);

const hasDisabledCapability = (
  capability: string,
  widget?: Pick<CustomizableWidget, "capabilities">,
  item?: LayoutPermissionItem,
): boolean =>
  (widget?.capabilities ?? item?.capabilities ?? []).includes(capability);

export const canMoveWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !hasDisabledCapability("layout.move.disabled", widget, item);

export const canResizeWidget = (
  widget:
    | Pick<
        CustomizableWidget,
        "locked" | "capabilities" | "supportedSizes" | "sizing"
      >
    | undefined,
  item?: LayoutPermissionItem,
): boolean => {
  if (!widget) return false;
  if (widget.locked) return false;
  if (item?.locked) return false;
  if (widget.supportedSizes.length <= 1) return false;
  if (!widget.sizing.resizable) return false;
  return !hasDisabledCapability("layout.resize.disabled", widget, item);
};

export const canHideWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !hasDisabledCapability("layout.hide.disabled", widget, item);

export const canRemoveWidget = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean =>
  !widget?.locked &&
  !item?.locked &&
  !hasDisabledCapability("layout.remove.disabled", widget, item);

export const canWidgetBeRemoved = (
  widget: Pick<CustomizableWidget, "locked" | "capabilities"> | undefined,
  item?: LayoutPermissionItem,
): boolean => canRemoveWidget(widget, item);

export const isLockedItem = (item: LayoutItem): boolean =>
  Boolean(item.locked) ||
  (item.source === "builtin" &&
    getBuiltInWidgets().some(
      (widget) => widget.id === item.widgetId && widget.locked,
    ));

export const isSupportedOnScreen = (
  screenId: string,
  widget: CustomizableWidget,
): boolean =>
  widget.targetScreens
    ? widget.targetScreens.includes(screenId)
    : widget.screenId === screenId;

export const findPrefixConflict = (
  items: LayoutItem[],
  widget: CustomizableWidget,
): LayoutItem | undefined => {
  const prefix = widget.id.split(".")[0];
  return items.find(
    (candidate) =>
      candidate.visible && candidate.widgetId.split(".")[0] === prefix,
  );
};
