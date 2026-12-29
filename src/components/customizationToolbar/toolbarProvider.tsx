import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  ActiveItemActionsState,
  CustomizationToolbarContextValue,
  EditToolbarConfig,
  SetActiveItemActionsFn,
  SetActiveToolbarFn,
} from "./toolbarTypes";

const TOOLBAR_CONFIG_KEYS: (keyof EditToolbarConfig)[] = [
  "screenId",
  "hasUnsavedChanges",
  "canUndo",
  "canRedo",
  "isSaving",
  "onBack",
  "onUndo",
  "onRedo",
  "onSave",
  "onCancel",
  "onReset",
  "onOpenAdd",
];

const isSameToolbarConfig = (
  a: EditToolbarConfig | null,
  b: EditToolbarConfig,
) => Boolean(a) && TOOLBAR_CONFIG_KEYS.every((key) => a?.[key] === b[key]);

const resolveNextToolbarState = (
  current: EditToolbarConfig | null,
  screenId: string,
  config: EditToolbarConfig | null,
) => {
  if (config === null) {
    return current?.screenId === screenId ? null : current;
  }
  return isSameToolbarConfig(current, config) ? current : config;
};

const resolveNextItemActionsState = (
  current: ActiveItemActionsState | null,
  screenId: string,
  content: ReactNode | null,
) => {
  if (content === null) {
    return current?.screenId === screenId ? null : current;
  }
  return current?.screenId === screenId && current.content === content
    ? current
    : { screenId, content };
};

const CustomizationToolbarContext =
  createContext<CustomizationToolbarContextValue | null>(null);
const CustomizationToolbarSetterContext =
  createContext<SetActiveToolbarFn | null>(null);
const CustomizationItemActionsSetterContext =
  createContext<SetActiveItemActionsFn | null>(null);
export const ItemActionsCollapseSetterContext = createContext<(() => void) | null>(
  null,
);

export const CustomizationToolbarProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [activeToolbar, setToolbarState] = useState<EditToolbarConfig | null>(
    null,
  );
  const [activeItemActions, setItemActionsState] =
    useState<ActiveItemActionsState | null>(null);

  const setActiveToolbar = useCallback<SetActiveToolbarFn>(
    (screenId, config) => {
      setToolbarState((current) =>
        resolveNextToolbarState(current, screenId, config),
      );
    },
    [],
  );

  const setActiveItemActions = useCallback<SetActiveItemActionsFn>(
    (screenId, content) => {
      setItemActionsState((current) =>
        resolveNextItemActionsState(current, screenId, content),
      );
    },
    [],
  );

  const value = useMemo(
    () => ({
      activeToolbar,
      activeItemActions,
      setActiveToolbar,
      setActiveItemActions,
    }),
    [activeItemActions, activeToolbar, setActiveItemActions, setActiveToolbar],
  );

  return (
    <CustomizationItemActionsSetterContext.Provider
      value={setActiveItemActions}
    >
      <CustomizationToolbarSetterContext.Provider value={setActiveToolbar}>
        <CustomizationToolbarContext.Provider value={value}>
          {children}
        </CustomizationToolbarContext.Provider>
      </CustomizationToolbarSetterContext.Provider>
    </CustomizationItemActionsSetterContext.Provider>
  );
};

export const useCustomizationToolbarContext = () =>
  useContext(CustomizationToolbarContext);

export const useSetCustomizationToolbar = () =>
  useContext(CustomizationToolbarSetterContext);

export const useSetCustomizationItemActions = () =>
  useContext(CustomizationItemActionsSetterContext);
