import { router, useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";

declare function isSafeExternalUrl(value: string): boolean;

function openExternalDestination() {
  const { destination } = useLocalSearchParams<{ destination: string }>();
  // ruleid: nufi.react-native.untrusted-external-url
  void Linking.openURL(destination);
  if (isSafeExternalUrl(destination)) {
    // ok: nufi.react-native.untrusted-external-url
    void Linking.openURL(destination);
  }
  if (!isSafeExternalUrl(destination)) return;
  // ok: nufi.react-native.untrusted-external-url
  void Linking.openURL(destination);
  if (destination && isSafeExternalUrl(destination)) {
    // ok: nufi.react-native.untrusted-external-url
    void Linking.openURL(destination);
  }
}

function navigateFromRouteParameter() {
  const { destination } = useLocalSearchParams<{ destination: string }>();
  // ruleid: nufi.expo.untrusted-navigation-target
  router.push(destination);
  // ok: nufi.expo.untrusted-navigation-target
  router.push({ pathname: "/detail", params: { destination } });
  // ok: nufi.expo.untrusted-navigation-target
  router.push(resolveAddonActionRoute(destination));
  // ruleid: nufi.expo.untrusted-navigation-target
  router.push({ pathname: destination });
}

function sendRouteParameterAsRequestUrl() {
  const { endpoint } = useLocalSearchParams<{ endpoint: string }>();
  // ruleid: nufi.expo.untrusted-request-destination
  void fetch(endpoint);
}

function requestFromWorkerEvent(event) {
  // ok: nufi.expo.untrusted-request-destination
  void fetch(event.data.endpoint);
}
