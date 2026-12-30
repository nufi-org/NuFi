import type { CaptureQualityIssue, ImageRect } from "./types";

export type NutritionWorkerErrorCode =
  | "ocr_unavailable"
  | "worker_oom"
  | "ocr_engine_failure"
  | "ocr_circuit_open"
  | "ocr_timeout"
  | "ocr_budget_exceeded";

export interface NutritionWorkerErrorOptions {
  errorName?: string;
  stage?: string;
  fatal?: boolean;
  circuitOpen?: boolean;
  cause?: unknown;
}

const FATAL_CODES = new Set<NutritionWorkerErrorCode>([
  "ocr_engine_failure",
  "ocr_circuit_open",
]);

export const isFatalWorkerFaultCode = (
  code: NutritionWorkerErrorCode,
): boolean => FATAL_CODES.has(code);

export class NutritionWorkerError extends Error {
  readonly stage?: string;
  readonly fatal: boolean;
  readonly circuitOpen: boolean;
  readonly originalErrorName?: string;

  constructor(
    readonly code: NutritionWorkerErrorCode,
    message: string,
    options: NutritionWorkerErrorOptions = {},
  ) {
    super(message);
    this.name = "NutritionWorkerError";
    this.stage = options.stage;
    this.fatal = options.fatal ?? isFatalWorkerFaultCode(code);
    this.circuitOpen =
      options.circuitOpen ?? code === "ocr_circuit_open";
    this.originalErrorName = options.errorName;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export class NutritionLabAbortedError extends Error {
  readonly code = "ocr_aborted" as const;

  constructor(message = "The nutrition-label capture was cancelled.") {
    super(message);
    this.name = "NutritionLabAbortedError";
  }
}

export interface NutritionLabRunContextInfo {
  sessionId: string;
  runId: string;
  frameDimensions: { width: number; height: number };
  cropBounds: ImageRect;
}

export class NutritionLabCaptureQualityError extends Error {
  readonly category = "CAPTURE_QUALITY_WARNING" as const;
  readonly code = "capture_quality_gate" as const;
  readonly issues: CaptureQualityIssue[];
  readonly context: NutritionLabRunContextInfo;
  readonly metrics?: {
    contrast: number;
    clippedGlareRatio: number;
  };

  constructor(
    message: string,
    params: {
      issues: CaptureQualityIssue[];
      context: NutritionLabRunContextInfo;
      metrics?: { contrast: number; clippedGlareRatio: number };
    },
  ) {
    super(message);
    this.name = "NutritionLabCaptureQualityError";
    this.issues = params.issues;
    this.context = params.context;
    this.metrics = params.metrics;
  }
}

export const NUTRITION_CAPTURE_QUALITY_WARNING = "CAPTURE_QUALITY_WARNING";
export const NUTRITION_OCR_ENGINE_FAILURE = "OCR_ENGINE_FAILURE";

export type NutritionErrorCategory =
  typeof NUTRITION_CAPTURE_QUALITY_WARNING | typeof NUTRITION_OCR_ENGINE_FAILURE;

export interface NutritionLabErrorDiagnostic {
  category: NutritionErrorCategory;
  code: string;
  errorName: string;
  message: string;
  stage: string;
  sessionId: string;
  runId: string;
  frameDimensions: { width: number; height: number };
  cropBounds: ImageRect;
  qualityIssues?: CaptureQualityIssue[];
  circuitOpen?: boolean;
}

export class NutritionLabEngineFailure extends Error {
  readonly category = NUTRITION_OCR_ENGINE_FAILURE;
  readonly code: string;
  readonly diagnostic: NutritionLabErrorDiagnostic;
  readonly circuitOpen: boolean;

  constructor(diagnostic: NutritionLabErrorDiagnostic, cause?: unknown) {
    super(diagnostic.message);
    this.name = "NutritionLabEngineFailure";
    this.code = diagnostic.code;
    this.diagnostic = diagnostic;
    this.circuitOpen = diagnostic.circuitOpen ?? false;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

const FATAL_WORKER_MESSAGE_PATTERNS: readonly RegExp[] = [
  /reading ['"]M_ID['"]/i,
  /\bM_ID\b/,
  /(?:^|\/)200\.js\b/i,
  /Cannot read propert(?:y|ies) of undefined/i,
  /worker (?:has been )?terminated/i,
  /RuntimeError:\s*(?:memory access out of bounds|unreachable)/i,
  /WebAssembly\.(?:RuntimeError|CompileError)/i,
  /abort\(/i,
];

export const isFatalWorkerFaultMessage = (message: string): boolean => {
  if (!message.trim()) return false;
  if (/memory allocation failed|out of memory|allocation failure/i.test(message)) {
    return false;
  }
  return FATAL_WORKER_MESSAGE_PATTERNS.some((pattern) =>
    pattern.test(message),
  );
};

const getObjectField = (value: unknown, field: string): unknown => {
  if (!value) return undefined;
  if (typeof value !== "object") return undefined;
  return (value as Record<string, unknown>)[field];
};

const getStringField = (value: unknown, field: string): string | undefined => {
  const fieldValue = getObjectField(value, field);
  if (typeof fieldValue !== "string") return undefined;
  if (!fieldValue.trim()) return undefined;
  return fieldValue;
};

export const getErrorName = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.name) return error.name;
  }
  const name = getStringField(error, "name");
  if (name) return name;
  return typeof error;
};

const stringifyUnknown = (error: unknown): string => {
  try {
    return String(error);
  } catch {
    return "Unknown nutrition-label error.";
  }
};

export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.message) return error.message;
  }
  if (typeof error === "string") return error;
  const message = getStringField(error, "message");
  if (message) return message;
  return stringifyUnknown(error);
};

const EPHEMERAL_URL_PATTERN = /blob:[^\s"'`)]+/gi;
const DATA_URL_PATTERN = /data:[^\s"'`)]+/gi;
const FILE_URI_PATTERN =
  /\b(?:file|content|ph|assets-library):[^\s"'`)]+/gi;
const SENSITIVE_QUERY_PATTERN =
  /([?&](?:token|key|api_key|apikey|secret|sig|signature|access_token|auth|authorization|password|passwd|credential|session_token)=)[^&\s"'`)]+/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const WINDOWS_PATH_PATTERN = /\b[A-Za-z]:\\[^\s"'`)]+/g;
const UNIX_PATH_PATTERN =
  /(?<![\w:/])\/(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+/g;
const isEmailLocalChar = (char: string): boolean =>
  /[A-Za-z0-9._%+-]/.test(char);
const isEmailLabelChar = (char: string): boolean =>
  /[A-Za-z0-9-]/.test(char);
const isAsciiLetter = (char: string | undefined): boolean =>
  char !== undefined && /[A-Za-z]/.test(char);

const resolveEmailDotEnd = (value: string, dotIndex: number): number => {
  let tldEnd = dotIndex + 1;
  while (isAsciiLetter(value[tldEnd])) tldEnd += 1;
  return tldEnd - (dotIndex + 1) >= 2 ? tldEnd : -1;
};

const findEmailDomainEnd = (value: string, start: number): number => {
  let index = start;
  let labelLength = 0;
  let validEnd = -1;
  while (index < value.length) {
    const char = value[index];
    if (char === ".") {
      const candidate =
        labelLength > 0 ? resolveEmailDotEnd(value, index) : -1;
      if (candidate !== -1) validEnd = candidate;
      labelLength = 0;
      index += 1;
      continue;
    }
    if (!isEmailLabelChar(char)) break;
    labelLength += 1;
    index += 1;
  }
  return validEnd;
};

const redactEmailAddresses = (value: string): string => {
  let result = "";
  let index = 0;
  while (index < value.length) {
    const at = value.indexOf("@", index);
    if (at === -1) return result + value.slice(index);
    let localStart = at;
    while (localStart > index && isEmailLocalChar(value[localStart - 1])) {
      localStart -= 1;
    }
    const domainEnd = findEmailDomainEnd(value, at + 1);
    if (localStart < at && domainEnd > at + 1) {
      result += `${value.slice(index, localStart)}[email]`;
      index = domainEnd;
    } else {
      result += value.slice(index, at + 1);
      index = at + 1;
    }
  }
  return result;
};

export const sanitizeDiagnosticText = (value: string): string =>
  redactEmailAddresses(
    value
      .replace(EPHEMERAL_URL_PATTERN, "blob:[redacted]")
      .replace(DATA_URL_PATTERN, "data:[redacted]")
      .replace(FILE_URI_PATTERN, "[file]:[redacted]")
      .replace(BEARER_PATTERN, "Bearer [redacted]")
      .replace(JWT_PATTERN, "[token]")
      .replace(SENSITIVE_QUERY_PATTERN, "$1[redacted]")
      .replace(WINDOWS_PATH_PATTERN, "[path]")
      .replace(UNIX_PATH_PATTERN, "[path]"),
  );

const emptyRect: ImageRect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

const resolveContext = (
  context: Partial<NutritionLabRunContextInfo> | undefined,
): NutritionLabRunContextInfo => ({
  sessionId: context?.sessionId ?? "",
  runId: context?.runId ?? "",
  frameDimensions: context?.frameDimensions ?? { width: 0, height: 0 },
  cropBounds: context?.cropBounds ?? { ...emptyRect },
});

const resolveStage = (
  fallback: string,
  context: Partial<NutritionLabRunContextInfo> & { stage?: string },
): string => {
  if (context.stage) return context.stage;
  if (fallback) return fallback;
  return "scan";
};

type DiagnosticContext = Partial<NutritionLabRunContextInfo> & {
  stage?: string;
};

const resolvePositiveDimensions = (
  candidate: { width: number; height: number },
  fallback: { width: number; height: number },
): { width: number; height: number } => {
  if (candidate.width > 0) return candidate;
  return fallback;
};

const resolvePositiveCrop = (candidate: ImageRect, fallback: ImageRect): ImageRect => {
  if (candidate.width > 0) return candidate;
  return fallback;
};

const buildCaptureQualityDiagnostic = (
  error: NutritionLabCaptureQualityError,
  context: DiagnosticContext,
  resolved: NutritionLabRunContextInfo,
): NutritionLabErrorDiagnostic => ({
  category: NUTRITION_CAPTURE_QUALITY_WARNING,
  code: error.code,
  errorName: error.name,
  message: sanitizeDiagnosticText(error.message),
  stage: resolveStage("preflight", { ...context, ...error.context }),
  sessionId: error.context.sessionId || resolved.sessionId,
  runId: error.context.runId || resolved.runId,
  frameDimensions: resolvePositiveDimensions(
    error.context.frameDimensions,
    resolved.frameDimensions,
  ),
  cropBounds: resolvePositiveCrop(error.context.cropBounds, resolved.cropBounds),
  qualityIssues: [...error.issues],
});

const resolveWorkerStage = (
  context: DiagnosticContext,
  error: NutritionWorkerError,
): string => {
  if (context.stage) return context.stage;
  if (error.stage) return error.stage;
  return "ocr";
};

const buildWorkerDiagnostic = (
  error: NutritionWorkerError,
  context: DiagnosticContext,
  resolved: NutritionLabRunContextInfo,
): NutritionLabErrorDiagnostic => ({
  category: NUTRITION_OCR_ENGINE_FAILURE,
  code: error.code,
  errorName: error.originalErrorName ?? error.name,
  message: sanitizeDiagnosticText(error.message),
  stage: resolveWorkerStage(context, error),
  sessionId: resolved.sessionId,
  runId: resolved.runId,
  frameDimensions: resolved.frameDimensions,
  cropBounds: resolved.cropBounds,
  circuitOpen: error.circuitOpen,
});

const buildFallbackDiagnostic = (
  error: unknown,
  context: DiagnosticContext,
  resolved: NutritionLabRunContextInfo,
): NutritionLabErrorDiagnostic => {
  const message = getErrorMessage(error);
  const code = isFatalWorkerFaultMessage(message)
    ? "ocr_engine_failure"
    : "scan_failed";
  return {
    category: NUTRITION_OCR_ENGINE_FAILURE,
    code,
    errorName: getErrorName(error),
    message: sanitizeDiagnosticText(message),
    stage: resolveStage("scan", context),
    sessionId: resolved.sessionId,
    runId: resolved.runId,
    frameDimensions: resolved.frameDimensions,
    cropBounds: resolved.cropBounds,
  };
};

export const classifyNutritionLabError = (
  error: unknown,
  context: DiagnosticContext = {},
): NutritionLabErrorDiagnostic => {
  const resolved = resolveContext(context);
  if (error instanceof NutritionLabCaptureQualityError) {
    return buildCaptureQualityDiagnostic(error, context, resolved);
  }
  if (error instanceof NutritionLabEngineFailure) {
    return {
      ...error.diagnostic,
      message: sanitizeDiagnosticText(error.diagnostic.message),
    };
  }
  if (error instanceof NutritionWorkerError) {
    return buildWorkerDiagnostic(error, context, resolved);
  }
  return buildFallbackDiagnostic(error, context, resolved);
};

export const isNutritionLabAbortError = (error: unknown): boolean =>
  error instanceof NutritionLabAbortedError;

export const asOcrEngineError = (
  error: unknown,
  stage = "ocr",
): Error => {
  if (error instanceof NutritionWorkerError) return error;
  if (error instanceof NutritionLabAbortedError) return error;
  if (error instanceof NutritionLabCaptureQualityError) return error;
  if (error instanceof NutritionLabEngineFailure) return error;
  const message = getErrorMessage(error);
  if (isFatalWorkerFaultMessage(message)) {
    return new NutritionWorkerError("ocr_engine_failure", message, {
      errorName: getErrorName(error),
      stage,
      fatal: true,
    });
  }
  return new NutritionWorkerError(
    /memory|allocation/i.test(message) ? "worker_oom" : "ocr_unavailable",
    message,
    {
      errorName: getErrorName(error),
      stage,
    },
  );
};
