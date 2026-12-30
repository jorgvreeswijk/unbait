# OpenRouter Implementation Plan

**Goal:** Add OpenRouter as the default connection with browser sign-in, free default inference, and preserved direct providers.

**Architecture:** Use a dedicated extension page for PKCE sign-in. Extend existing OpenAI-compatible request functions with an optional provider configuration; all request paths use the selected model. Existing local provider settings remain valid.

**Tech Stack:** Vanilla JavaScript, browser extension APIs, Node assert/vm regression scripts, Python standard-library Firefox packager.

## Global constraints

- No runtime dependencies or backend service.
- Never send a legacy provider key to OpenRouter.
- OAuth credentials and verifier stay in extension contexts; use S256 and validate callback state and exact redirect origin/path.
- Default `openrouter/free`; no automatic paid fallback.
- Preserve existing provider selection and Safari non-streaming behavior.

## Task 1: Connection and inference

- [x] Add `extension/popup/openrouter-connect.html` and `.js` with an explicit connect button, browser identity flow, PKCE validation, storage after successful exchange, and recoverable errors. Add mocked auth tests in `scripts/test-openrouter-auth.js`.
- [x] Update popup provider options, connection button, manual key validation, model setting, and initial provider selection.
- [x] Extend the background's OpenAI streaming/batch/summary/text functions with provider/model configuration, update every credential read and cache provider validation, and add routing regression tests.
- [x] Update content-script default provider resolution without breaking existing caches.
- [x] Add OpenRouter hosts and identity permission to applicable manifests; include the auth page in Safari sync. Preserve unsupported-browser manual fallback.

## Task 2: Integration verification

- [x] Update README and privacy disclosures, including model billing and Safari fallback.
- [x] Run all existing Node regression scripts and new auth/routing tests; build Firefox and run its regression script and available validator.
- [x] Synchronize Safari resources, check diffs and JavaScript syntax, inspect UI if a browser is available.
- [x] Review the final changes for credential leakage, broken defaults, missing feature paths, cache behavior, and packaging regressions. Record live-account/browser limitations honestly.

## Verification result

- All 10 `scripts/test-*.js` scripts passed (including Firefox startup after rebuilding).
- Mozilla web-ext 9.4.0: 0 errors, 0 notices, 0 warnings.
- Source JS syntax and diff whitespace checks passed; Safari macOS/iOS resource copies synchronized.
- Browser preview with mock extension APIs checked new-user defaults, invalid and saved model feedback, dummy manual key save, switching provider, preserved existing OpenAI setup, and unsupported sign-in fallback.
- Independent review: spec and quality approved; no important findings.
- Live OpenRouter account authorization and live model inference were not performed. Safari native browser/Xcode runtime was not tested; manual OpenRouter key entry is its supported fallback.
