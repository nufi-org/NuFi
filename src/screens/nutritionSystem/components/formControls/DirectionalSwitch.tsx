import { Switch } from "react-native";
import type { DirectionalSwitchProps } from "./directionalSwitchModel";

export function DirectionalSwitch(props: DirectionalSwitchProps) {
  return <Switch {...props} />;
}
