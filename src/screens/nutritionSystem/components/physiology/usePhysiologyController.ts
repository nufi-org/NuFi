import { useTranslation } from "react-i18next";
import {
  usePhysiologyStoreState,
  usePhysiologyViewModels,
  useToggleFoodSource,
} from "./usePhysiologyControllerParts";

export type { FoodSourceField } from "./usePhysiologyControllerParts";

export function usePhysiologyController() {
  const { t } = useTranslation();
  const store = usePhysiologyStoreState();
  const views = usePhysiologyViewModels({
    profile: store.profile,
    rawBodyComp: store.rawBodyComp,
    rawHydrationMl: store.rawHydrationMl,
    auditLog: store.auditLog,
    t,
  });
  const toggleSource = useToggleFoodSource({
    profile: store.profile,
    updateProfile: store.updateProfile,
  });
  return {
    profile: store.profile,
    ...views,
    updateProfile: store.updateProfile,
    toggleSource,
  };
}
