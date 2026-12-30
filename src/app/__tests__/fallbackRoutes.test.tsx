import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import NotFoundScreen from "../+not-found";
import FoodsRedirect from "../foods";

const mockReplace = jest.fn();

jest.mock("expo-router", () => {
  const ReactLib = jest.requireActual("react");
  return {
    Redirect: ({ href }: { href: string }) =>
      ReactLib.createElement("MockRedirect", { href }),
    router: {
      replace: (...args: unknown[]) => mockReplace(...args),
    },
  };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe("fallback routes", () => {
  beforeEach(() => {
    mockReplace.mockClear();
  });

  it("renders localized not-found content and navigates home on action", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(React.createElement(NotFoundScreen));
    });
    try {
      const textContent = renderer.root
        .findAllByType(Text)
        .map((node) => node.props.children);
      expect(textContent).toContain("notFound.title");
      expect(textContent).toContain("notFound.description");
      expect(textContent).toContain("notFound.goHome");

      const button = renderer.root.findByProps({ accessibilityLabel: "notFound.goHome" });
      act(() => {
        button.props.onPress();
      });
      expect(mockReplace).toHaveBeenCalledWith("/");
    } finally {
      act(() => {
        renderer.unmount();
      });
    }
  });

  it("redirects direct /foods visits to the foods tab route", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(React.createElement(FoodsRedirect));
    });
    try {
      const redirect = renderer.root.findByType("MockRedirect" as never);
      expect(redirect.props.href).toBe("/(auth)/(tabs)/(foods)");
    } finally {
      act(() => {
        renderer.unmount();
      });
    }
  });
});
