# VoicePreviewModal Module

## Public Entries
- `@/src/components/VoicePreviewModal` (named export `VoicePreviewModal`, `VoicePreviewModalProps`).
- `@/src/components/VoicePreviewModal/VoiceUndoToast` (public subpath used by `SearchBar` and `VoiceMicButton`).
- Other internal files under this directory are restricted by ESLint/ratchet.

## Structure
- `index.tsx` — thin modal shell routing each `VoiceFlowState` and editing state to its view.
- `voicePreviewModel.ts` — shared formatting, totals, matched count, alternative dedup, transcript validation (`MAX_VOICE_TRANSCRIPT_LENGTH = 1000`), and legacy payload adapter (`EXPECTED_VOICE_SCHEMA_VERSION = 1`).
- `useVoicePreviewController.ts` — draft undo/redo history (depth 25), unsaved-changes discard guard, web `Escape` handling, `RequestLifecycleGuard` abort/correlation tokens, and confirm-save idempotency ledger (`IdempotencyLedger`).
- `useVoiceTriageState.ts` — state hook wrapping the pure triage session model: expand/collapse, focus, confirm/unconfirm, picker activity, and pending demotion reconciliation.
- `voiceTriageModel.ts` — public re-export barrel for the triage API; implemented across `voiceTriageTypes.ts`, `voiceTriageOrdering.ts`, `voiceTriageSession.ts`, `voiceTriageInteractions.ts`, and `voiceTriageCandidates.ts` (stable item keys, review signals, low-confidence threshold `0.5`, session creation/reconciliation, pending demotion flush, ordered rows, ranking).
- `VoiceReviewView.tsx` — review container composing `VoiceReviewHeader.tsx`, `VoiceReviewTriageSummary.tsx`, `VoiceReviewEmptyState.tsx`, item cards, and `VoiceReviewFooter.tsx` (follow-up input, companion suggestions, totals, cancel/save).
- `VoiceReviewItemCard.tsx` — item card orchestration using `useVoiceReviewItemCard.ts`, `voiceReviewItemModel.ts`, `voiceReviewItemTypes.ts`, `voiceMealSlotOptions.ts`, `VoiceReviewItemControls.tsx`, `VoiceReviewItemDetails.tsx`, and `VoiceUnmatchedItemCard.tsx`.
- `voiceReviewViewTypes.ts` — exported props contract for `VoiceReviewView`.
- `VoiceListeningView.tsx`, `VoiceTranscriptPreviewView.tsx`, `VoiceTranscriptEditor.tsx`, `VoicePermissionRequestView.tsx`, `VoiceErrorFallbackView.tsx`, `VoiceUnsavedGuardBanner.tsx` — focused UI views/banners.
- `VoiceUndoToast.tsx` — public post-save undo toast.
- Shared deterministic helpers live in `src/utils/voiceTriageConfidence.ts` (`normalizeVoiceConfidence`, `VOICE_LOW_CONFIDENCE_THRESHOLD`) and `src/utils/voiceCandidateSwap.ts` (`swapVoiceItemCandidate`), imported by hooks without crossing the restricted module boundary.

## Feature Flag & Race Hazards
- `voicePreviewAdvancedEnabled`: toggles draft undo/redo and unsaved-changes discard prompt.
- Rapid double-taps on save are deduplicated via `IdempotencyLedger`; stale reparse attempts abort prior active tokens on close/unmount.
- Review triage supports alternatives/companions/follow-ups, meal-time and portion switching, and explicit pending-demotion handling.

## Architecture Ratchet
`node scripts/check-architecture-ratchet.mjs` passes with 0 violations across 115 files. All files under this module stay within the 250-line facade / 300-line module ceilings; external code must import only the public entries above.

## Tests
- `__tests__/VoicePreviewModal.test.tsx`
- `__tests__/VoicePreviewModal.stress.test.tsx`
- `__tests__/voiceTriageModel.node-test.ts` (Node-run model test; excluded from Jest's `*.test.*` match)
