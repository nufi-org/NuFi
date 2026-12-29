import { Platform } from "react-native";
import {
  MAX_MEASURE_ATTEMPTS,
  MEASURE_RETRY_MS,
  NO_SCROLL_FLASH_DELAY_MS,
  POST_SCROLL_FLASH_DELAY_MS,
  attemptScrollAndFlash,
  beginHighlightRun,
  cleanupHighlightRun,
  clearHighlightTimers,
  getDomRectTop,
  resolveActiveNonce,
  resolveClearedTarget,
  resolveTargetSignature,
  scheduleHighlightFlash,
  tryMeasureOffsetY,
  type HighlightRunContext,
  type HostViewRef,
} from "./focusHighlightModel";

const originalOS = Platform.OS;

const setPlatformOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
};

const makeContext = (
  overrides: Partial<HighlightRunContext> = {},
): HighlightRunContext => ({
  state: { cancelled: false, attempts: 0 },
  targetId: "target-1",
  targetNonce: "nonce-1",
  signature: "target-1::nonce-1",
  scrollViewRef: { current: null },
  contentRef: { current: null },
  topOffset: 16,
  sectionsRef: { current: new Map() },
  retryTimerRef: { current: null },
  flashDelayTimerRef: { current: null },
  lastConsumedRef: { current: null },
  setActiveTarget: jest.fn(),
  ...overrides,
});

const createMeasureNode = (
  onLayout: (
    onOk: (x: number, y: number, w: number, h: number) => void,
    onErr: () => void,
  ) => void,
): HostViewRef =>
  ({
    measureLayout: (
      _relativeTo: unknown,
      onOk: (x: number, y: number, w: number, h: number) => void,
      onErr: () => void,
    ) => onLayout(onOk, onErr),
  }) as unknown as HostViewRef;

describe("focusHighlightModel helpers", () => {
  afterEach(() => {
    setPlatformOS(originalOS);
    jest.useRealTimers();
  });

  it("reads finite DOM rect tops safely", () => {
    expect(getDomRectTop(null)).toBeNull();
    expect(getDomRectTop(5)).toBeNull();
    expect(getDomRectTop({})).toBeNull();
    expect(getDomRectTop({ getBoundingClientRect: () => ({ top: Number.NaN }) })).toBeNull();
    expect(getDomRectTop({ getBoundingClientRect: () => ({ top: 42 }) })).toBe(42);
  });

  it("resolves native measurement success and failure paths", () => {
    const onSuccess = jest.fn();
    const onFail = jest.fn();
    const target = createMeasureNode((onOk) => onOk(0, 150, 10, 20));
    tryMeasureOffsetY(target, {} as HostViewRef, onSuccess, onFail);
    expect(onSuccess).toHaveBeenCalledWith(150);
    expect(onFail).not.toHaveBeenCalled();

    onSuccess.mockClear();
    tryMeasureOffsetY(
      createMeasureNode((onOk) => onOk(0, Number.NaN, 0, 0)),
      {} as HostViewRef,
      onSuccess,
      onFail,
    );
    expect(onFail).toHaveBeenCalledTimes(1);

    tryMeasureOffsetY(
      createMeasureNode((_onOk, onErr) => onErr()),
      {} as HostViewRef,
      onSuccess,
      onFail,
    );
    expect(onFail).toHaveBeenCalledTimes(2);

    const throwing = {
      measureLayout: () => {
        throw new Error("boom");
      },
    } as unknown as HostViewRef;
    tryMeasureOffsetY(throwing, {} as HostViewRef, onSuccess, onFail);
    expect(onFail).toHaveBeenCalledTimes(3);

    tryMeasureOffsetY({} as HostViewRef, {} as HostViewRef, onSuccess, onFail);
    expect(onFail).toHaveBeenCalledTimes(4);
  });

  it("uses web rect offsets and falls back when rects are missing", () => {
    setPlatformOS("web");
    const onSuccess = jest.fn();
    const onFail = jest.fn();
    const target = {
      getBoundingClientRect: () => ({ top: 100 }),
    } as unknown as HostViewRef;
    const content = {
      getBoundingClientRect: () => ({ top: 30 }),
    } as unknown as HostViewRef;
    tryMeasureOffsetY(target, content, onSuccess, onFail);
    expect(onSuccess).toHaveBeenCalledWith(70);

    const negativeTarget = {
      getBoundingClientRect: () => ({ top: 10 }),
    } as unknown as HostViewRef;
    tryMeasureOffsetY(negativeTarget, content, onSuccess, onFail);
    expect(onSuccess).toHaveBeenCalledWith(0);

    const brokenContent = {
      getBoundingClientRect: () => ({ top: Number.NaN }),
    } as unknown as HostViewRef;
    tryMeasureOffsetY(target, brokenContent, onSuccess, onFail);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it("resolves signatures, active nonces, and cleared targets", () => {
    expect(resolveTargetSignature(undefined, "n")).toBeNull();
    expect(resolveTargetSignature("t", undefined)).toBeNull();
    expect(resolveTargetSignature("t", "n")).toBe("t::n");
    expect(resolveActiveNonce(null, "t")).toBeNull();
    expect(resolveActiveNonce({ id: "other", nonce: "n" }, "t")).toBeNull();
    expect(resolveActiveNonce({ id: "t", nonce: "n" }, "t")).toBe("n");
    expect(resolveClearedTarget(null, "t", "n")).toBeNull();
    expect(resolveClearedTarget({ id: "t", nonce: "n" }, "other", "n")).toEqual({
      id: "t",
      nonce: "n",
    });
    expect(resolveClearedTarget({ id: "t", nonce: "n" }, "t", "other")).toEqual({
      id: "t",
      nonce: "n",
    });
    expect(resolveClearedTarget({ id: "t", nonce: "n" }, "t", "n")).toBeNull();
  });

  it("schedules and cancels flash timers with the last consumed signature", () => {
    jest.useFakeTimers();
    const ctx = makeContext();
    scheduleHighlightFlash(ctx, 100);
    expect(ctx.lastConsumedRef.current).toBe(ctx.signature);
    expect(jest.getTimerCount()).toBe(1);
    scheduleHighlightFlash(ctx, 50);
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(50);
    expect(ctx.setActiveTarget).toHaveBeenCalledWith({
      id: ctx.targetId,
      nonce: ctx.targetNonce,
    });

    const cancelled = makeContext({ state: { cancelled: true, attempts: 0 } });
    scheduleHighlightFlash(cancelled, 10);
    expect(cancelled.lastConsumedRef.current).toBeNull();
    expect(jest.getTimerCount()).toBe(0);

    const midCancel = makeContext();
    scheduleHighlightFlash(midCancel, 100);
    midCancel.state.cancelled = true;
    jest.advanceTimersByTime(100);
    expect(midCancel.setActiveTarget).not.toHaveBeenCalled();
  });

  it("clears pending timers", () => {
    jest.useFakeTimers();
    const ctx = makeContext();
    ctx.retryTimerRef.current = setTimeout(() => {}, 1000);
    ctx.flashDelayTimerRef.current = setTimeout(() => {}, 1000);
    clearHighlightTimers(ctx);
    expect(ctx.retryTimerRef.current).toBeNull();
    expect(ctx.flashDelayTimerRef.current).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("retries missing targets and stops at the attempt cap", () => {
    jest.useFakeTimers();
    const ctx = makeContext();
    ctx.state.cancelled = true;
    attemptScrollAndFlash(ctx);
    expect(ctx.state.attempts).toBe(0);

    ctx.state.cancelled = false;
    attemptScrollAndFlash(ctx);
    expect(ctx.state.attempts).toBe(1);
    expect(ctx.retryTimerRef.current).not.toBeNull();
    jest.advanceTimersByTime(MEASURE_RETRY_MS);
    expect(ctx.state.attempts).toBe(2);

    const capped = makeContext({
      state: { cancelled: false, attempts: MAX_MEASURE_ATTEMPTS - 1 },
    });
    attemptScrollAndFlash(capped);
    expect(capped.state.attempts).toBe(MAX_MEASURE_ATTEMPTS);
    expect(capped.retryTimerRef.current).toBeNull();
  });

  it("flashes without scrolling when refs are unavailable", () => {
    jest.useFakeTimers();
    const target = createMeasureNode((onOk) => onOk(0, 100, 1, 1));
    const ctx = makeContext({
      sectionsRef: { current: new Map([[ctxTargetId, target]]) },
    });
    attemptScrollAndFlash(ctx);
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(NO_SCROLL_FLASH_DELAY_MS);
    expect(ctx.setActiveTarget).toHaveBeenCalled();

    const missingContent = makeContext({
      sectionsRef: { current: new Map([[ctxTargetId, target]]) },
      scrollViewRef: { current: { scrollTo: jest.fn() } as never },
    });
    missingContent.state.attempts = 0;
    attemptScrollAndFlash(missingContent);
    expect(jest.getTimerCount()).toBe(1);
  });

  it("scrolls to the measured destination and flashes after scrolling", () => {
    jest.useFakeTimers();
    const scrollTo = jest.fn();
    const target = createMeasureNode((onOk) => onOk(0, 200, 10, 10));
    const ctx = makeContext({
      sectionsRef: { current: new Map([[ctxTargetId, target]]) },
      scrollViewRef: { current: { scrollTo } as never },
      contentRef: { current: {} as HostViewRef },
      topOffset: 20,
    });
    attemptScrollAndFlash(ctx);
    expect(scrollTo).toHaveBeenCalledWith({ y: 180, animated: true });
    jest.advanceTimersByTime(POST_SCROLL_FLASH_DELAY_MS);
    expect(ctx.setActiveTarget).toHaveBeenCalledWith({
      id: "target-1",
      nonce: "nonce-1",
    });
  });

  it("handles measurement failure retries and fallback flash", () => {
    jest.useFakeTimers();
    const target = createMeasureNode((_onOk, onErr) => onErr());
    const scrollViewRef = { current: { scrollTo: jest.fn() } as never };
    const contentRef = { current: {} as HostViewRef };
    const ctx = makeContext({
      sectionsRef: { current: new Map([[ctxTargetId, target]]) },
      scrollViewRef,
      contentRef,
    });
    attemptScrollAndFlash(ctx);
    expect(ctx.retryTimerRef.current).not.toBeNull();
    expect(ctx.state.attempts).toBe(1);

    const finalAttempt = makeContext({
      state: { cancelled: false, attempts: MAX_MEASURE_ATTEMPTS - 1 },
      sectionsRef: { current: new Map([[ctxTargetId, target]]) },
      scrollViewRef,
      contentRef,
    });
    attemptScrollAndFlash(finalAttempt);
    expect(finalAttempt.retryTimerRef.current).toBeNull();
    expect(jest.getTimerCount()).toBe(2);
    jest.advanceTimersByTime(NO_SCROLL_FLASH_DELAY_MS);
    expect(finalAttempt.setActiveTarget).toHaveBeenCalled();

    const cancelled = makeContext();
    cancelled.state.cancelled = true;
    attemptScrollAndFlash(cancelled);
    expect(cancelled.state.attempts).toBe(0);
  });

  it("starts, cleans up, and ignores callbacks after cancellation", () => {
    jest.useFakeTimers();
    const ctx = makeContext();
    ctx.retryTimerRef.current = setTimeout(() => {}, 1000);
    beginHighlightRun(ctx);
    expect(ctx.retryTimerRef.current).not.toBeNull();
    jest.advanceTimersByTime(MEASURE_RETRY_MS);
    expect(ctx.state.attempts).toBe(1);

    cleanupHighlightRun(ctx);
    expect(ctx.state.cancelled).toBe(true);
    expect(ctx.retryTimerRef.current).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });
});

const ctxTargetId = "target-1";
