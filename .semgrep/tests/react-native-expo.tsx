import { router, useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";

declare function isSafeExternalUrl(value: string): boolean;

function useOpenExternalDestination() {
  const { destination } = useLocalSearchParams<{ destination: string }>();
  // ruleid: nufi.react-native.untrusted-external-url
  void Linking.openURL(destination);
  const trimmedDestination = destination.trim();
  // ruleid: nufi.react-native.untrusted-external-url
  void Linking.openURL(trimmedDestination);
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

function useNavigateFromRouteParameter() {
  const { destination } = useLocalSearchParams<{ destination: string }>();
  // ruleid: nufi.expo.untrusted-navigation-target
  router.push(destination);
  const normalizedDestination = destination.trim();
  // ruleid: nufi.expo.untrusted-navigation-target
  router.push(normalizedDestination);
  // ok: nufi.expo.untrusted-navigation-target
  router.push({ pathname: "/detail", params: { destination } });
  // ok: nufi.expo.untrusted-navigation-target
  router.push(resolveAddonActionRoute(destination));
  // ruleid: nufi.expo.untrusted-navigation-target
  router.push({ pathname: destination });
}

function useSendRouteParameterAsRequestUrl() {
  const { endpoint } = useLocalSearchParams<{ endpoint: string }>();
  // ruleid: nufi.expo.untrusted-request-destination
  void fetch(endpoint);
  const normalizedEndpoint = endpoint.trim();
  // ruleid: nufi.expo.untrusted-request-destination
  void fetch(normalizedEndpoint);
}

function requestFromWorkerEvent(event) {
  // ok: nufi.expo.untrusted-request-destination
  void fetch(event.data.endpoint);
}
