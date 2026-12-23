export type {
  DragBoundsSnapshot,
  MeasuredElementInfo,
  RenderedBounds,
  RenderedShape,
  RenderedShapeKind,
  WidgetCornerRadii,
  WidgetGeometry,
} from "./itemBounds/parsersAndGuards";
export {
  isSvgGeometricShape,
  parseSvgPoints,
  parseSvgViewBox,
} from "./itemBounds/parsersAndGuards";
export {
  cloneRenderedShape,
  extractShapeFromProps,
  extractShapeFromReactNode,
  finalizeRenderedShape,
} from "./itemBounds/shapeExtraction";
export {
  createDragBoundsSnapshot,
  deriveWidgetGeometry,
  hasMeaningfulBoundsChange,
  measureWebElementBounds,
} from "./itemBounds/elementMeasurement";
export {
  buildGeometryOutlineStyle,
  buildShapeOutlineStyle,
  computeGridSpanFromBounds,
  resolveDragOverlayRect,
  resolveItemEngineSlotStyle,
  resolveItemLeadingOffsetX,
  scalePolygonPoints,
} from "./itemBounds/layoutAndOverlay";
