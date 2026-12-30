import { focusManager } from "@tanstack/react-query";
import React from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { act, create } from "react-test-renderer";
import {
  _queryClient,
  invalidateQueriesWithDelay,
  QueryProvider,
} from "./QueryProvider";

const setPlatform = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", {
    value: os,
    configurable: true,
  });
};

const Child = () => null;

describe("QueryProvider", () => {
  afterEach(() => {
    setPlatform("ios");
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("subscribes to native app state changes and removes the listener on unmount", () => {
    setPlatform("ios");
    const remove = jest.fn();
    let listener: ((status: AppStateStatus) => void) | undefined;
    const addEventListener = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        listener = handler;
        return { remove } as never;
      });
    const setFocused = jest
      .spyOn(focusManager, "setFocused")
      .mockImplementation(() => {});

    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        React.createElement(
          QueryProvider,
          undefined,
          React.createElement(Child),
        ),
      );
    });

    expect(addEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function),
    );
    act(() => listener?.("active"));
    expect(setFocused).toHaveBeenCalledWith(true);
    act(() => listener?.("background"));
    expect(setFocused).toHaveBeenCalledWith(false);

    act(() => renderer.unmount());
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("ignores app state changes on web", () => {
    setPlatform("web");
    let listener: ((status: AppStateStatus) => void) | undefined;
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, handler) => {
        listener = handler;
        return { remove: jest.fn() } as never;
      });
    const setFocused = jest
      .spyOn(focusManager, "setFocused")
      .mockImplementation(() => {});

    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        React.createElement(
          QueryProvider,
          undefined,
          React.createElement(Child),
        ),
      );
    });
    act(() => listener?.("active"));
    expect(setFocused).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("invalidates queries after the delayed timeout", () => {
    jest.useFakeTimers();
    const invalidateQueries = jest
      .spyOn(_queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    invalidateQueriesWithDelay({ queryKey: ["delayed"] });
    expect(invalidateQueries).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1299);
    expect(invalidateQueries).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["delayed"] });
  });
});
