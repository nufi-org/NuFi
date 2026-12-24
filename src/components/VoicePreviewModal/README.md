# VoicePreviewModal Module

## Public Entries
- `@/src/components/VoicePreviewModal` (named export `VoicePreviewModal`, `VoicePreviewModalProps`).
- `@/src/components/VoicePreviewModal/VoiceUndoToast` (public subpath used by `SearchBar` and `VoiceMicButton`).

## Structure
- `index.tsx` — thin modal shell routing each `VoiceFlowState` to its view.
- `voicePreviewModel.ts` — shared formatting, totals, alternative dedup, transcript validation (`<= 500` chars), and legacy payload adapter.
- `useVoicePreviewController.ts` — draft undo/redo history, unsaved-changes discard guard, web `Escape` handler, `RequestLifecycleGuard` abort/correlation tokens, and confirm-save idempotency ledger.
- `VoiceListeningView.tsx`, `VoiceTranscriptPreviewView.tsx`, `VoiceReviewView.tsx`, `VoiceReviewItemCard.tsx`, `VoiceErrorFallbackView.tsx` — focused UI views.

## Feature Flag & Race Hazards
- `voicePreviewAdvancedEnabled`: toggles draft undo/redo and unsaved-changes discard prompt.
- Rapid double-taps on save are deduplicated via `IdempotencyLedger`; stale reparse attempts abort prior active tokens on close/unmount.
