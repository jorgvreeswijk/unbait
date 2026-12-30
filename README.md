# Unbait

**See what articles are really about.**

[Website](https://unbait.link) | [Install](#quick-start) | [Privacy](#privacy)

Unbait is a browser extension that replaces clickbait headlines with clear, informative titles and provides AI-powered summaries to help you decide what's worth reading. It works on news sites, blogs, and YouTube.

## What It Does

Unbait sends article metadata (headline, description, URL) to the AI service of your choice, which returns a straightforward, non-sensationalized title. You see the real story at a glance, without the emotional manipulation. On YouTube, it can also rewrite video titles and replace flashy thumbnails with neutral ones. With Gist summaries enabled, you can also click any headline to get an instant AI-generated verdict on whether the content is worth your time.

## Features

- **One-click de-clickbait** -- click the button and watch headlines transform
- **Always On mode** -- automatically de-clickbait your favorite sites on every visit
- **Easy OpenRouter setup** -- sign in to connect, start with free models, or select a paid model
- **Direct-provider support** -- existing Anthropic Claude, OpenAI GPT, and Google Gemini keys keep working
- **YouTube support (Beta)** -- rewrite video titles, replace thumbnails with neutral frames, and use the transcript depth slider to control how deep the AI analyzes video content
- **Gist summaries** -- click any headline for an instant AI verdict: read, optional, or skip
- **Language setting** -- get titles and summaries in your preferred language
- **Toggle original titles** -- click any rewritten headline to see the original
- **Per-provider caching** -- results are cached so you don't burn API credits on repeat visits
- **Privacy-first** -- no servers, no analytics, no tracking. Your data stays local or goes to your selected AI service; OpenRouter forwards requests to the model provider

## Quick Start

1. **Install** the extension from the [Chrome Web Store](https://unbait.link) or [build for Firefox](#firefox)
2. **Connect with OpenRouter** in the extension, then click Connect in the new tab and sign in to authorize Unbait
3. **Reopen Unbait**. The default model, `openrouter/free`, uses available free models; no manual key copying is needed on supported browsers
4. **Navigate to a news site** and click **De-clickbait!**

That's it. Headlines will be rewritten in place. On Safari or browsers without the identity API, create an [OpenRouter key](https://openrouter.ai/keys) and paste it in the extension instead. Manual OpenRouter keys also work on Chrome and Firefox.

## Supported Browsers

| Browser | Status |
|---------|--------|
| Chrome | Supported |
| Firefox 140+ (desktop) | Supported from source; unsigned development build |
| Safari | Supported |
| Brave | Supported |
| Edge | Supported |
| Opera | Supported |
| Other Chromium browsers | Should work |

## AI Providers

| Provider | Model | Best For |
|----------|-------|----------|
| **OpenRouter** (default) | `openrouter/free`, or a model ID you select | Easy sign-in, free starting option |
| **Anthropic Claude** | Claude Haiku | Best quality, great at nuance |
| **OpenAI GPT** | GPT-4o Mini | Fast and reliable |
| **Google Gemini** | Gemini Flash | Free tier available |

OpenRouter sign-in authorizes a key and saves it in your browser's local extension storage. You can also enter an OpenRouter key manually. Existing direct-provider selections and keys are preserved on upgrade. Direct-provider keys are never automatically uploaded to OpenRouter.

`openrouter/free` routes among available free models. Availability, quality, and speed vary, and free accounts have request limits. Each page may use several requests, including summaries and sponsor detection. Unbait does not switch automatically to paid models when the free allowance runs out. To use a different model, expand **Model**, choose from the dropdown, and click **Save model**. The list loads the current [OpenRouter catalog](https://openrouter.ai/models), grouped into free and paid models. Your current selection stays available if the catalog cannot load. Paid models use your OpenRouter credits or provider billing configured in OpenRouter. Clear the cache and reload pages to regenerate previously cached results with the new model.

Removing a key from Unbait disconnects this browser; revoke the key in [OpenRouter settings](https://openrouter.ai/keys) to disable it everywhere. See [OpenRouter's OAuth documentation](https://openrouter.ai/docs/guides/overview/auth/oauth) and [rate limits](https://openrouter.ai/docs/api_reference/limits).

## YouTube Support (Beta)

Unbait works on YouTube too:

- **Title rewriting** -- replaces sensationalized video titles with honest descriptions
- **Neutral thumbnails** -- swaps clickbait face thumbnails with a neutral frame from the video
- **Transcript depth slider** -- control how much of the video transcript the AI uses for analysis (more depth = more accurate titles, but uses more tokens)

YouTube frequently changes its DOM structure, so this feature is in beta. If something breaks, please [open an issue](https://github.com/jorgvreeswijk/Clickbeet/issues).

## Building from Source

### Chrome

1. Clone the repository:
   ```bash
   git clone https://github.com/erlichmen/unbait.git
   cd unbait
   ```
2. Open `chrome://extensions/` in Chrome
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** and select the `extension/` folder

### Firefox

1. Clone this fork and run `python3 scripts/build-firefox.py` (Python 3 required).
2. Open `about:debugging#/runtime/this-firefox` in Firefox 140 or later.
3. Click **Load Temporary Add-on** and choose `dist/firefox/manifest.json`.
4. Open Unbait from the extensions menu, connect with OpenRouter or enter a provider API key, and
   try **De-clickbait this page** on a normal news page. Accept the site-access
   prompt when enabling a site's Full/Gist mode or Always Gist.

Temporary add-ons are removed when Firefox closes. Rebuild and reload the
add-on after editing source files. The generated `dist/unbait-firefox.zip` is
an **unsigned** package for testing or submission to Mozilla; permanent
installation in standard Firefox requires Mozilla signing. This fork does not
yet have a Mozilla Add-ons listing. Android has not been tested.

The Firefox build shares the `extension/` JavaScript, styles and icons. Only its
generated manifest differs: it uses background scripts instead of a service
worker, and declares transmission of website content, browsing URLs and API
credentials to your selected AI service through Firefox's data-consent system.
See [Mozilla's background documentation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
and [data-consent documentation](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).

Validation:

```bash
node scripts/test-firefox-permissions.js
node scripts/test-scan-errors.js
node scripts/test-headline-language.js
node scripts/test-article-context.js
node scripts/test-title-cache.js
node scripts/test-openrouter.js
node scripts/test-openrouter-auth.js
node scripts/test-openrouter-models.js
python3 scripts/build-firefox.py
node scripts/test-firefox-background.js
npx --yes web-ext@9.4.0 lint --source-dir dist/firefox
```

### Safari

1. Clone the repository
2. Open the Xcode project in the `safari/` directory
3. Build and run in Xcode
4. Enable the extension in Safari > Settings > Extensions

Vanilla JavaScript, with no bundler or runtime dependencies. Firefox packaging
uses Python's standard library; Mozilla's optional validator uses npm.

With **Language → Same as content (auto)**, news headlines follow the page's
declared language (`<html lang>`), falling back to the original headline when
it is unavailable. YouTube titles retain the video's original title language.
An explicit language selection overrides Auto. After upgrading from an older
prompt, use **Clear title cache**, reload the page, and scan again to replace
previously cached translations.

## How It Works

When you click De-clickbait (or visit a site with Always On enabled), Unbait:

1. Scans the page for article headlines and metadata
2. Sends the headline, description, and URL to your selected AI service (OpenRouter forwards content to the model provider)
3. The AI returns a clear, factual title
4. Unbait replaces the headline in-place on the page
5. Results are cached locally so repeat visits are instant and free

For YouTube, Unbait extracts the video transcript (if available) and sends it along with the title for deeper analysis.

6. (Optional) Click the G icon on any headline for a quick AI summary and verdict

## Privacy

Unbait has **no backend servers, no analytics, and no tracking**.

- Your API key is stored locally in your browser
- Article data is sent from your browser to your selected AI service
- With OpenRouter, article and transcript content passes through OpenRouter to the selected model provider; their respective privacy policies apply
- No data passes through any Unbait server
- No telemetry, no usage stats, nothing

Read the full [Privacy Policy](https://unbait.link/privacy).

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on reporting bugs, suggesting features, and submitting code.

## Security

If you discover a security vulnerability, please report it responsibly. See [SECURITY.md](SECURITY.md) for details. Do not open a public GitHub issue for security concerns.

## License

GPL-3.0 License. See [LICENSE](LICENSE) for details.

## Support

If Unbait saves you from clickbait, consider buying me a beer:

- **PayPal:** [paypal.me/unbaitlink](https://www.paypal.com/paypalme/unbaitlink)
- **GitHub Sponsors:** [github.com/sponsors/jorgvreeswijk](https://github.com/sponsors/jorgvreeswijk) (coming soon)

---

Built with coffee and AI by [Jorg Vreeswijk](https://github.com/jorgvreeswijk).

Unbait was vibe-coded with a lot of joy. Expect fast iterations and creative solutions.
