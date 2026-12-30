# OpenRouter onboarding

Approved in chat on 2026-10-01.

- New users default to OpenRouter; existing selected providers and credentials remain usable.
- Connect with OpenRouter uses S256 PKCE in a dedicated extension page, with a browser identity redirect where supported. Cancellation, invalid redirects, and exchange errors never overwrite credentials. Unsupported browsers retain manual OpenRouter key entry.
- Store the returned key locally, never in content scripts or logs. No Unbait backend or OAuth client secret.
- Default model is `openrouter/free`. A native model dropdown loads the public OpenRouter text-model catalog, groups free and paid models, preserves saved IDs if unavailable, and requires Save model to apply a selection. No automatic paid fallback.
- Route news/YouTube title rewriting, article/video summaries, and sponsor detection through the selected OpenRouter model using the existing OpenAI-compatible request paths. Preserve direct providers and Safari batch handling.
- Update host permissions, browser builds, setup instructions, and privacy disclosures for OpenRouter as an intermediary.
- Verify mocked OAuth success/rejection/cancellation, request routing for each feature, new-user defaults and existing settings, model changes, cache writes, and existing regression scripts. Live authorization requires a user account and remains a manual check.
