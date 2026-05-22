# Azure Key Vault Secret Formatter

A Chrome extension that enhances the Azure Portal Key Vault secret viewer with a **"Show and format secret value"** button. It reveals the secret in one click and, when the value is JSON, renders it in a syntax-highlighted, nicely formatted overlay — making it far easier to read complex configuration secrets.

---

## The Problem

When viewing a secret on `portal.azure.com` → Key Vault → Secrets → *your secret* → **Show Secret Value**, the secret is displayed in a tiny, single-line password field. If the value is a long JSON blob (common for application configuration secrets), it is essentially unreadable.

---

## Features

| Feature | Details |
|---|---|
| **One-click reveal + format** | Clicks the portal's own "Show Secret Value" button and waits for the value to load automatically |
| **JSON detection & formatting** | Detects valid JSON and pretty-prints it with 2-space indentation |
| **Syntax highlighting** | Keys, strings, numbers, booleans and `null` are coloured for quick scanning |
| **Copy buttons** | Copies either the raw original value or the formatted JSON to the clipboard |
| **Non-intrusive** | The button is injected using the portal's own CSS classes so it blends in visually |
| **SPA-aware** | Uses a `MutationObserver` to survive Azure Portal's single-page navigation (no reload needed when switching secrets) |

---

## Installation

1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. The extension is now active on `portal.azure.com`.

> **Note:** The extension only runs on `https://portal.azure.com/*` and requires no special permissions beyond `clipboardWrite` (used for the copy-to-clipboard buttons).

---

## Usage

1. Navigate to **Azure Portal → Key Vault → Secrets → *your secret* → *a secret version***.
2. You will see a new **"Show and format secret value"** button next to the existing "Show Secret Value" button.
3. Click it. The extension will:
   - Automatically click **"Show Secret Value"** to trigger the portal's API call.
   - Wait up to 10 seconds for the secret to be fetched.
   - Open an overlay panel displaying the secret value.
   - If the value is **valid JSON**, it is formatted and syntax-highlighted.
   - If the value is **not JSON**, it is displayed as plain text in a monospace font.
4. Use **Copy raw value** or **Copy formatted JSON** to put the value in your clipboard.
5. Press **Escape** or click the backdrop to close the overlay.

---

## File Structure

```
AzurePortalExtension/
├── manifest.json   # Chrome extension manifest (Manifest V3)
├── content.js      # Injected content script — all logic lives here
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## How It Works

### Button injection
A `MutationObserver` watches `document.body` for the element matching `[data-formelement*="showSecretButton"]` (the portal's KV secret panel). As soon as it appears, the new button is inserted immediately after it using `insertAdjacentElement('afterend', ...)`.

### Secret retrieval
After clicking the portal's own show button, the script polls every 250 ms (for up to 10 s) for a non-empty value in `textarea[aria-label="Secret value"]` or `.azc-password-input`.

### Overlay rendering
The overlay is a fixed-position modal injected into `document.body`. JSON values are formatted with `JSON.stringify(parsed, null, 2)` and then regex-coloured with inline `<span>` styles. No external libraries are used.

---

## Security Notes

- The extension only activates on `portal.azure.com`.
- It does **not** transmit the secret value anywhere — all processing is local in the browser tab.
- The `clipboardWrite` permission is used solely for the in-overlay copy buttons.
- Secret values are never stored (no `localStorage`, no `chrome.storage`).

---

## License

MIT
