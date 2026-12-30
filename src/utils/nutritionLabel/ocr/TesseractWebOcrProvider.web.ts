import Tesseract from "tesseract.js";
import { getFeatureFlag } from "../../../components/shared/featureFlags";
import {
  NutritionWorkerError,
  getErrorMessage,
  getErrorName,
  isFatalWorkerFaultMessage,
} from "../errors";
import type {
  LocalOcrEngine,
  OcrCapabilities,
  OcrLine,
  OcrRead,
  OcrScript,
} from "../types";

export interface LocalTesseractWebAssets {
  workerUri: string;
  coreUri: string;
  languageDataUri: string;
}

export interface TesseractWebOcrEngineState {
  circuitOpen: boolean;
  workerFaultCount: number;
  reinitUsed: boolean;
  disposed: boolean;
}

const TESSDATA_VERSION = "4.0.0_best_int";
const ENGINE_VERSION = `tesseract.js/7.0.0+eng,ara/${TESSDATA_VERSION}`;
const WORKER_FAULT_CIRCUIT_THRESHOLD = 2;

const DISPOSED_MESSAGE = "The local OCR worker has been disposed.";
const CIRCUIT_OPEN_MESSAGE =
  "The local OCR engine stopped after repeated worker faults. Manual entry or engine reset is required.";

const asSameOriginPath = (path: string): URL => {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error(
      "Offline OCR assets must be served from this application origin.",
    );
  }
  return url;
};

const assertLocalAsset = async (url: URL): Promise<void> => {
  if (typeof caches === "undefined") {
    throw new Error("Local offline OCR caching is unavailable in this browser.");
  }
  const cache = await caches.open("nufi-nutrition-ocr-assets-v1");
  const cached = await cache.match(url.href);
  if (cached) return;
  const response = await fetch(url.href);
  if (!response.ok) {
    throw new Error(`Local OCR asset is unavailable: ${url.pathname}`);
  }
  await cache.put(url.href, response.clone());
  await response.body?.cancel();
};

const getLines = (page: Tesseract.Page): OcrLine[] =>
  (page.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.flatMap((line) => {
        const box = line.bbox;
        if (!line.text.trim()) return [];
        if (box.x1 <= box.x0) return [];
        if (box.y1 <= box.y0) return [];
        return [
          {
            text: line.text,
            bounds: {
              x: box.x0,
              y: box.y0,
              width: box.x1 - box.x0,
              height: box.y1 - box.y0,
            },
            confidence: Math.min(1, Math.max(0, line.confidence / 100)),
            tokens: line.words.map((word) => ({
              text: word.text,
              bounds: {
                x: word.bbox.x0,
                y: word.bbox.y0,
                width: word.bbox.x1 - word.bbox.x0,
                height: word.bbox.y1 - word.bbox.y0,
              },
              confidence: Math.min(1, Math.max(0, word.confidence / 100)),
            })),
          },
        ];
      }),
    ),
  );

const stripScripts = (scripts: OcrScript[]): string => {
  const languages = [...new Set(scripts)]
    .sort((left, right) => left.localeCompare(right))
    .join("+");
  if (!languages) {
    throw new NutritionWorkerError(
      "ocr_unavailable",
      "At least one local OCR script must be requested.",
      { stage: "ocr" },
    );
  }
  return languages;
};

interface WorkerHandle {
  promise: Promise<Tesseract.Worker>;
  token: number;
}

interface RawWorkerLike {
  addEventListener: (
    type: string,
    listener: (event: unknown) => void,
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (event: unknown) => void,
  ) => void;
}

interface WorkerFaultParams {
  message: string;
  errorName: string;
  token: number;
}

const readRawWorker = (instance: Tesseract.Worker): RawWorkerLike | undefined => {
  const rawWorker = (instance as unknown as { worker?: RawWorkerLike }).worker;
  if (!rawWorker) return undefined;
  if (typeof rawWorker.addEventListener !== "function") return undefined;
  return rawWorker;
};

const resolveRawWorkerMessage = (
  event: { message?: string; error?: unknown } | undefined,
): string => {
  if (event?.message) return event.message;
  if (event?.error !== undefined) return getErrorMessage(event.error);
  return "OCR worker stopped unexpectedly.";
};

export class TesseractWebOcrProvider implements LocalOcrEngine {
  readonly version = ENGINE_VERSION;
  readonly capabilities: OcrCapabilities = {
    supportsArabic: true,
    supportsEnglish: true,
    hasBoundingBoxes: true,
    ocrEngineVersion: ENGINE_VERSION,
  };

  private worker: WorkerHandle | undefined;
  private workerInstance: Tesseract.Worker | undefined;
  private workerLanguages: string | undefined;
  private recognitionQueue: Promise<unknown> = Promise.resolve();
  private disposed = false;
  private activeFaultReject: ((error: Error) => void) | undefined;
  private workerToken = 0;
  private workerFaultCount = 0;
  private reinitUsed = false;
  private circuitOpen = false;
  private lastFault: { token: number; error: NutritionWorkerError } | undefined;

  private constructor(
    private readonly workerOptions: {
      workerPath: string;
      corePath: string;
      langPath: string;
    },
  ) {}

  static async create(
    assets: LocalTesseractWebAssets,
  ): Promise<TesseractWebOcrProvider> {
    assertLabEnabled();
    const workerUri = asSameOriginPath(assets.workerUri);
    const coreUri = asSameOriginPath(assets.coreUri);
    const languageDataUri = asSameOriginPath(assets.languageDataUri);
    const languageBase = languageDataUri.href.endsWith("/")
      ? languageDataUri
      : new URL(`${languageDataUri.href}/`);
    try {
      for (const asset of [
        workerUri,
        coreUri,
        new URL(coreUri.href.replace(/\.wasm\.js$/, ".wasm")),
        new URL(`${TESSDATA_VERSION}/eng.traineddata.gz`, languageBase),
        new URL(`${TESSDATA_VERSION}/ara.traineddata.gz`, languageBase),
      ]) {
        await assertLocalAsset(asset);
      }
    } catch (error) {
      throw asOcrError(error);
    }
    return new TesseractWebOcrProvider({
      workerPath: workerUri.href,
      corePath: coreUri.href,
      langPath: new URL(
        TESSDATA_VERSION,
        `${languageDataUri.href.replace(/\/?$/, "/")}`,
      ).href,
    });
  }

  getEngineState(): TesseractWebOcrEngineState {
    return {
      circuitOpen: this.circuitOpen,
      workerFaultCount: this.workerFaultCount,
      reinitUsed: this.reinitUsed,
      disposed: this.disposed,
    };
  }

  recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng", "ara"],
  ): Promise<OcrRead> {
    if (this.disposed) {
      return Promise.reject(this.createDisposedError());
    }
    if (this.circuitOpen) {
      return Promise.reject(this.createCircuitError());
    }
    const next = this.recognitionQueue.then(() =>
      this.recognizeSequentially(imageUri, scripts),
    );
    this.recognitionQueue = next.catch(() => undefined);
    return next;
  }

  private async recognizeSequentially(
    imageUri: string,
    scripts: OcrScript[],
  ): Promise<OcrRead> {
    this.assertReady();
    const { instance: worker, token } = await this.getWorker({ scripts });
    this.assertReady();
    const { data } = await this.raceWorkerRecognition({ worker, imageUri, token });
    const bitmap = await createImageBitmap(await (await fetch(imageUri)).blob());
    try {
      return {
        text: data.text,
        lines: getLines(data),
        imageWidth: bitmap.width,
        imageHeight: bitmap.height,
        engineVersion: this.version,
      };
    } finally {
      bitmap.close();
    }
  }

  private assertReady(): void {
    assertLabEnabled();
    if (this.disposed) throw this.createDisposedError();
    if (this.circuitOpen) throw this.createCircuitError();
  }

  private throwKnownFault(input: { token: number }): void {
    if (this.lastFault?.token !== input.token) return;
    throw this.lastFault.error;
  }

  private startRecognition(input: {
    worker: Tesseract.Worker;
    imageUri: string;
  }): Promise<Awaited<ReturnType<Tesseract.Worker["recognize"]>>> {
    const recognition = Promise.resolve().then(() =>
      input.worker.recognize(input.imageUri, {}, { blocks: true }),
    );
    recognition.catch(() => undefined);
    return recognition;
  }

  private async raceWorkerRecognition(input: {
    worker: Tesseract.Worker;
    imageUri: string;
    token: number;
  }): Promise<Awaited<ReturnType<Tesseract.Worker["recognize"]>>> {
    const { worker, imageUri, token } = input;
    this.throwKnownFault({ token });
    let rejectFault: ((error: Error) => void) | undefined;
    const faultPromise = new Promise<never>((_, reject) => {
      rejectFault = reject;
    });
    faultPromise.catch(() => undefined);
    this.activeFaultReject = rejectFault;
    const recognition = this.startRecognition({ worker, imageUri });
    try {
      return await Promise.race([recognition, faultPromise]);
    } catch (error) {
      throw this.resolveRecognitionFailure({ error, token });
    } finally {
      if (this.activeFaultReject === rejectFault) {
        this.activeFaultReject = undefined;
      }
    }
  }

  private resolveRecognitionFailure(input: {
    error: unknown;
    token: number;
  }): Error {
    const { error, token } = input;
    if (error instanceof NutritionWorkerError) return error;
    const message = getErrorMessage(error);
    if (!isFatalWorkerFaultMessage(message)) return asOcrError(error);
    if (this.lastFault?.token === token) return this.lastFault.error;
    return this.handleWorkerFault({
      message,
      errorName: getErrorName(error),
      token,
    });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.rejectActiveFault(this.createDisposedError());
    const { handle, instance } = this.detachWorker();
    await this.terminateWorker({ handle, instance });
  }

  async resetEngine(): Promise<void> {
    this.rejectActiveFault(this.createDisposedError());
    const { handle, instance } = this.detachWorker();
    this.disposed = false;
    this.circuitOpen = false;
    this.workerFaultCount = 0;
    this.reinitUsed = false;
    this.lastFault = undefined;
    this.recognitionQueue = Promise.resolve();
    await this.terminateWorker({ handle, instance });
  }

  private async terminateWorker(input: {
    handle: WorkerHandle | undefined;
    instance: Tesseract.Worker | undefined;
  }): Promise<void> {
    if (input.instance) {
      await Promise.resolve(input.instance.terminate()).catch(() => undefined);
      return;
    }
    if (input.handle) {
      void input.handle.promise
        .then((worker) => worker.terminate())
        .catch(() => undefined);
    }
  }

  private detachWorker(): {
    handle: WorkerHandle | undefined;
    instance: Tesseract.Worker | undefined;
  } {
    const snapshot = { handle: this.worker, instance: this.workerInstance };
    this.worker = undefined;
    this.workerInstance = undefined;
    this.workerLanguages = undefined;
    return snapshot;
  }

  private async getWorker(input: {
    scripts: OcrScript[];
  }): Promise<{ instance: Tesseract.Worker; token: number }> {
    const languages = this.resolveWorkerLanguages(input.scripts);
    this.throwIfCircuitOpen();
    const handle = this.ensureWorker({ languages });
    try {
      return { instance: await handle.promise, token: handle.token };
    } catch (error) {
      throw this.resolveWorkerCreationFailure(error, handle);
    }
  }

  private resolveWorkerLanguages(scripts: OcrScript[]): string {
    const languages = stripScripts(scripts);
    if (this.worker && this.workerLanguages !== languages) {
      throw new NutritionWorkerError(
        "ocr_unavailable",
        "An OCR provider session can use only one sequential language worker.",
        { stage: "ocr" },
      );
    }
    return languages;
  }

  private throwIfCircuitOpen(): void {
    if (!this.circuitOpen) return;
    throw this.createCircuitError();
  }

  private ensureWorker(input: { languages: string }): WorkerHandle {
    if (!this.worker) {
      this.workerLanguages = input.languages;
      this.worker = this.spawnWorker({ languages: input.languages });
    }
    return this.worker;
  }

  private resolveWorkerCreationFailure(
    error: unknown,
    handle: WorkerHandle,
  ): Error {
    const message = getErrorMessage(error);
    if (!isFatalWorkerFaultMessage(message)) {
      if (this.worker === handle) {
        this.worker = undefined;
        this.workerInstance = undefined;
      }
      return asOcrError(error);
    }
    if (this.lastFault?.token === handle.token) return this.lastFault.error;
    return this.handleWorkerFault({
      message,
      errorName: getErrorName(error),
      token: handle.token,
    });
  }

  private spawnWorker(input: { languages: string }): WorkerHandle {
    const token = ++this.workerToken;
    const errorHandler = (data: unknown): void => {
      try {
        const message = getErrorMessage(data);
        if (!isFatalWorkerFaultMessage(message)) return;
        this.handleWorkerFault({
          message,
          errorName: getErrorName(data),
          token,
        });
      } catch {
        // Worker error handlers must never throw into the tesseract message loop.
      }
    };
    const promise = Tesseract.createWorker(
      input.languages,
      Tesseract.OEM.LSTM_ONLY,
      {
        ...this.workerOptions,
        gzip: true,
        cacheMethod: "write",
        workerBlobURL: false,
        errorHandler,
      },
    );
    promise.catch(() => undefined);
    const handle: WorkerHandle = { promise, token };
    void promise.then(
      (instance) => this.attachWorkerHandlers(instance, handle),
      () => undefined,
    );
    return handle;
  }

  private isActiveWorkerHandle(handle: WorkerHandle): boolean {
    if (this.disposed) return false;
    return this.worker === handle;
  }

  private attachWorkerHandlers(
    instance: Tesseract.Worker,
    handle: WorkerHandle,
  ): void {
    if (!this.isActiveWorkerHandle(handle)) return;
    this.workerInstance = instance;
    const rawWorker = readRawWorker(instance);
    if (!rawWorker) return;
    rawWorker.addEventListener("error", (event: unknown) => {
      this.handleRawWorkerError({ event, token: handle.token });
    });
    rawWorker.addEventListener("messageerror", () => {
      this.handleWorkerFault({
        message: "OCR worker message could not be decoded.",
        errorName: "MessageError",
        token: handle.token,
      });
    });
  }

  private handleRawWorkerError(input: { event: unknown; token: number }): void {
    const errorEvent = input.event as { message?: string; error?: unknown };
    this.handleWorkerFault({
      message: resolveRawWorkerMessage(errorEvent),
      errorName: getErrorName(errorEvent?.error),
      token: input.token,
    });
  }

  private handleWorkerFault(params: WorkerFaultParams): NutritionWorkerError {
    if (this.disposed) return this.createDisposedError();
    const knownFault = this.getKnownFault({ token: params.token });
    if (knownFault) return knownFault;
    if (!this.isCurrentWorker({ token: params.token })) {
      return this.createEngineFailure(params);
    }
    const dead = this.detachWorker();
    this.terminateDetachedWorker(dead);
    this.workerFaultCount += 1;
    const fatalError = this.createEngineFailure(params);
    if (this.workerFaultCount >= WORKER_FAULT_CIRCUIT_THRESHOLD) {
      return this.openCircuit(params, fatalError);
    }
    this.reinitUsed = true;
    this.lastFault = { token: params.token, error: fatalError };
    this.rejectActiveFault(fatalError);
    return fatalError;
  }

  private getKnownFault(input: {
    token: number;
  }): NutritionWorkerError | undefined {
    if (this.lastFault?.token !== input.token) return undefined;
    return this.lastFault.error;
  }

  private isCurrentWorker(input: { token: number }): boolean {
    if (!this.worker) return false;
    return this.worker.token === input.token;
  }

  private terminateDetachedWorker(input: {
    handle: WorkerHandle | undefined;
    instance: Tesseract.Worker | undefined;
  }): void {
    if (input.instance) {
      void Promise.resolve(input.instance.terminate()).catch(() => undefined);
      return;
    }
    if (input.handle) {
      void input.handle.promise
        .then((worker) => worker.terminate())
        .catch(() => undefined);
    }
  }

  private createEngineFailure(params: WorkerFaultParams): NutritionWorkerError {
    return new NutritionWorkerError("ocr_engine_failure", params.message, {
      errorName: params.errorName,
      stage: "ocr",
      fatal: true,
    });
  }

  private openCircuit(
    params: WorkerFaultParams,
    fatalError: NutritionWorkerError,
  ): NutritionWorkerError {
    this.circuitOpen = true;
    const circuitError = new NutritionWorkerError(
      "ocr_circuit_open",
      CIRCUIT_OPEN_MESSAGE,
      {
        errorName: params.errorName,
        stage: "ocr",
        fatal: true,
        circuitOpen: true,
        cause: fatalError,
      },
    );
    this.lastFault = { token: params.token, error: circuitError };
    this.rejectActiveFault(circuitError);
    return circuitError;
  }

  private rejectActiveFault(error: Error): void {
    const reject = this.activeFaultReject;
    this.activeFaultReject = undefined;
    reject?.(error);
  }

  private createDisposedError(): NutritionWorkerError {
    return new NutritionWorkerError("ocr_unavailable", DISPOSED_MESSAGE, {
      stage: "ocr",
    });
  }

  private createCircuitError(): NutritionWorkerError {
    return (
      this.lastFault?.error ??
      new NutritionWorkerError("ocr_circuit_open", CIRCUIT_OPEN_MESSAGE, {
        stage: "ocr",
        fatal: true,
        circuitOpen: true,
      })
    );
  }
}

export const createTesseractWebOcrProvider = (
  assets: LocalTesseractWebAssets,
): Promise<TesseractWebOcrProvider> => TesseractWebOcrProvider.create(assets);

const asOcrError = (error: unknown): NutritionWorkerError => {
  if (error instanceof NutritionWorkerError) return error;
  const message = getErrorMessage(error);
  return new NutritionWorkerError(
    /memory|allocation/i.test(message) ? "worker_oom" : "ocr_unavailable",
    message,
    {
      errorName: getErrorName(error),
      stage: "ocr",
    },
  );
};

const assertLabEnabled = (): void => {
  if (getFeatureFlag("nutritionLabelLabEnabled")) return;
  throw new NutritionWorkerError(
    "ocr_unavailable",
    "Nutrition-label lab mode is disabled.",
    { stage: "ocr" },
  );
};
