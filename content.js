/* =============================================================
 * Azure Key Vault Secret Formatter - Content Script
 * Injects a "Show and format secret value" button next to the
 * existing "Show Secret Value" button on Azure Portal KV pages.
 * ============================================================= */

(function () {
  'use strict';

  const FORMAT_BTN_ID = 'kv-show-format-secret-btn';
  const OVERLAY_ID    = 'kv-format-secret-overlay';
  let domObserver = null;

  /* ----------------------------------------------------------
   * Bootstrap
   * ---------------------------------------------------------- */
  function init() {
    tryInjectButton();

    // Watch for portal SPA navigation / dynamic DOM updates
    if (domObserver) domObserver.disconnect();
    domObserver = new MutationObserver(debounce(tryInjectButton, 300));
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  function debounce(fn, delay) {
    let timer;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, delay);
    };
  }

  /* ----------------------------------------------------------
   * Button injection
   * ---------------------------------------------------------- */
  function tryInjectButton() {
    // Only inject once per secret panel instance
    if (document.getElementById(FORMAT_BTN_ID)) return;

    const showSecretContainer = findShowSecretContainer();
    if (!showSecretContainer) return;

    const wrapper = document.createElement('div');
    wrapper.id = FORMAT_BTN_ID;
    // Match the portal's own show-secret button spacing
    wrapper.style.cssText = 'display: inline-block; margin-left: 8px; padding-bottom: 15px; vertical-align: top;';

    const btn = document.createElement('div');
    btn.setAttribute('role', 'button');
    // Reuse portal's primary button classes so it looks native
    btn.className = 'fxs-button fxt-button fxs-inner-solid-border fxs-portal-button-primary';
    btn.setAttribute('tabindex', '0');
    btn.setAttribute('aria-disabled', 'false');
    btn.setAttribute('title', 'Show and format secret value');
    btn.style.cursor = 'pointer';

    const label = document.createElement('span');
    label.className = 'fxs-button-text';
    label.textContent = 'Show and format secret value';

    btn.appendChild(label);
    wrapper.appendChild(btn);

    // Insert immediately after the portal's "Show Secret Value" div
    showSecretContainer.insertAdjacentElement('afterend', wrapper);

    btn.addEventListener('click', handleFormatClick);
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') handleFormatClick();
    });
  }

  /* ----------------------------------------------------------
   * DOM finders
   * ---------------------------------------------------------- */

  /** The outer wrapper div that contains the "Show Secret Value" button. */
  function findShowSecretContainer() {
    // Primary selector: data-formelement attribute set by the portal's KO binding
    const byBind = document.querySelector('[data-formelement*="showSecretButton"]');
    if (byBind) return byBind;

    // Fallback: find the button by its title and walk up to its simplebutton wrapper
    const byTitle = document.querySelector('[title="Show Secret Value"]');
    if (byTitle) {
      return byTitle.closest('.fxc-simplebutton') || byTitle.parentElement;
    }
    return null;
  }

  /** The inner clickable element of the portal's "Show Secret Value" button. */
  function findShowSecretButton() {
    return document.querySelector('[title="Show Secret Value"]');
  }

  /**
   * The read-only textarea that contains the revealed secret.
   * It lives inside a div with class fxc-copyablelabel-hideTextbox (hidden until revealed).
   */
  function findSecretTextarea() {
    return document.querySelector('textarea[aria-label="Secret value"]');
  }

  /** The password-type input that is also used to display the secret. */
  function findPasswordInput() {
    return document.querySelector('.azc-password-input');
  }

  /* ----------------------------------------------------------
   * Value retrieval
   * ---------------------------------------------------------- */

  /**
   * Returns the current secret string, or null if not yet loaded.
   * Checks both the textarea and the password/text input.
   */
  function getSecretValue() {
    const textarea = findSecretTextarea();
    if (textarea && textarea.value && textarea.value.trim()) {
      return textarea.value.trim();
    }

    const input = findPasswordInput();
    if (input && input.value && input.value.trim()) {
      return input.value.trim();
    }

    return null;
  }

  /**
   * Polls until the secret value appears in the DOM or the timeout elapses.
   */
  function waitForSecretValue(timeoutMs) {
    return new Promise(function (resolve) {
      var start = Date.now();
      var interval = setInterval(function () {
        if (getSecretValue() || Date.now() - start >= timeoutMs) {
          clearInterval(interval);
          resolve();
        }
      }, 250);
    });
  }

  /* ----------------------------------------------------------
   * Main click handler
   * ---------------------------------------------------------- */
  async function handleFormatClick() {
    const showBtn = findShowSecretButton();

    // Step 1 – trigger the portal's own "Show Secret Value" if the value is not yet loaded
    if (!getSecretValue()) {
      if (!showBtn || showBtn.getAttribute('aria-disabled') === 'true') {
        showToast('The "Show Secret Value" button is disabled or not found.');
        return;
      }
      showBtn.click();
      showToast('Fetching secret value…', 2500);
      await waitForSecretValue(10000); // wait up to 10 s for the portal API call
    }

    const value = getSecretValue();
    if (!value) {
      showToast('Secret value could not be retrieved. Please try clicking "Show Secret Value" manually first.', 4000);
      return;
    }

    // Show the formatted overlay (formats JSON if applicable)
    showFormattedOverlay(value);
  }

  /* ----------------------------------------------------------
   * Reveal & resize the native portal textarea
   * ---------------------------------------------------------- */
  function revealAndResizeTextarea(value) {
    const textarea = findSecretTextarea();
    if (!textarea) return;

    // Remove the CSS class that hides the textarea wrapper
    const hideWrapper = textarea.closest('.fxc-copyablelabel-hideTextbox');
    if (hideWrapper) {
      hideWrapper.classList.remove('fxc-copyablelabel-hideTextbox');
    }

    // Also ensure the copyable-label container is not marked disabled/hidden
    const copyLabel = textarea.closest('.fxc-copyablelabel');
    if (copyLabel) {
      copyLabel.classList.remove('fxc-copyablelabel-disabled');
    }

    // Resize styles – override the portal's fixed/tiny sizing
    Object.assign(textarea.style, {
      height: 'auto',
      minHeight: '120px',
      maxHeight: '400px',
      overflowY: 'auto',
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: '12px',
      lineHeight: '1.5',
      resize: 'vertical',
      whiteSpace: 'pre',
      wordBreak: 'break-all',
      display: 'block',
    });

    // Calculate a sensible row count (capped at 20 visible rows)
    const lineCount = value.split('\n').length;
    textarea.rows = Math.min(Math.max(lineCount + 1, 5), 20);

    textarea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ----------------------------------------------------------
   * Formatted overlay
   * ---------------------------------------------------------- */
  function showFormattedOverlay(rawValue) {
    // Remove any existing overlay first
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();

    // Try to parse and pretty-print as JSON
    let displayValue = rawValue;
    let isJson = false;
    try {
      const parsed = JSON.parse(rawValue);
      displayValue = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (_) {
      // Not JSON – show raw value
    }

    /* ---------- backdrop ---------- */
    const backdrop = document.createElement('div');
    backdrop.id = OVERLAY_ID;
    backdrop.style.cssText = [
      'position:fixed',
      'inset:0',
      'background:rgba(0,0,0,0.55)',
      'z-index:2000000',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'font-family:"Segoe UI",sans-serif',
    ].join(';');

    /* ---------- modal card ---------- */
    const modal = document.createElement('div');
    modal.style.cssText = [
      'background:#1e1e1e',
      'color:#d4d4d4',
      'border-radius:6px',
      'padding:20px',
      'max-width:80vw',
      'min-width:min(600px,90vw)',
      'max-height:85vh',
      'display:flex',
      'flex-direction:column',
      'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
      'gap:12px',
    ].join(';');

    /* ---------- header row ---------- */
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';

    const title = document.createElement('span');
    title.textContent = isJson ? 'Secret Value  (formatted JSON)' : 'Secret Value';
    title.style.cssText = 'color:#fff;font-size:14px;font-weight:600;';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.style.cssText = [
      'background:none',
      'border:none',
      'color:#aaa',
      'font-size:18px',
      'line-height:1',
      'cursor:pointer',
      'padding:2px 6px',
      'border-radius:3px',
    ].join(';');
    closeBtn.addEventListener('mouseenter', function () { closeBtn.style.color = '#fff'; });
    closeBtn.addEventListener('mouseleave', function () { closeBtn.style.color = '#aaa'; });
    closeBtn.addEventListener('click', function () { backdrop.remove(); });

    header.appendChild(title);
    header.appendChild(closeBtn);

    /* ---------- content pre ---------- */
    const pre = document.createElement('pre');
    pre.style.cssText = [
      'background:#252526',
      'padding:16px',
      'border-radius:4px',
      'overflow:auto',
      'font-family:Consolas,"Courier New",monospace',
      'font-size:13px',
      'line-height:1.6',
      'flex:1',
      'margin:0',
      'white-space:pre-wrap',
      'word-break:break-all',
      'max-height:60vh',
    ].join(';');

    // Apply simple JSON syntax colouring if applicable
    pre.innerHTML = isJson ? syntaxHighlight(displayValue) : escapeHtml(displayValue);

    /* ---------- footer ---------- */
    const footer = document.createElement('div');
    footer.style.cssText = 'display:flex;gap:8px;';

    const copyRawBtn = createFooterButton('Copy raw value');
    const copyFmtBtn = isJson ? createFooterButton('Copy formatted JSON') : null;

    copyRawBtn.addEventListener('click', function () {
      copyText(rawValue, copyRawBtn, 'Copy raw value');
    });

    if (copyFmtBtn) {
      copyFmtBtn.addEventListener('click', function () {
        copyText(displayValue, copyFmtBtn, 'Copy formatted JSON');
      });
    }

    footer.appendChild(copyRawBtn);
    if (copyFmtBtn) footer.appendChild(copyFmtBtn);

    /* ---------- assemble ---------- */
    modal.appendChild(header);
    modal.appendChild(pre);
    modal.appendChild(footer);
    backdrop.appendChild(modal);

    // Close on backdrop click
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) backdrop.remove();
    });

    // Close on Escape
    function onEscape(e) {
      if (e.key === 'Escape') {
        backdrop.remove();
        document.removeEventListener('keydown', onEscape);
      }
    }
    document.addEventListener('keydown', onEscape);

    document.body.appendChild(backdrop);

    // Focus the modal so keyboard users can interact
    modal.setAttribute('tabindex', '-1');
    modal.focus();
  }

  /* ----------------------------------------------------------
   * Helpers
   * ---------------------------------------------------------- */

  function createFooterButton(text) {
    const btn = document.createElement('button');
    btn.textContent = text;
    btn.style.cssText = [
      'padding:6px 14px',
      'background:#0078d4',
      'color:#fff',
      'border:none',
      'border-radius:3px',
      'cursor:pointer',
      'font-size:12px',
      'font-family:inherit',
    ].join(';');
    btn.addEventListener('mouseenter', function () { btn.style.background = '#106ebe'; });
    btn.addEventListener('mouseleave', function () { btn.style.background = '#0078d4'; });
    return btn;
  }

  function copyText(text, btn, originalLabel) {
    navigator.clipboard.writeText(text).then(function () {
      btn.textContent = 'Copied!';
      setTimeout(function () { btn.textContent = originalLabel; }, 2000);
    }).catch(function () {
      // Fallback for environments where clipboard API is restricted
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      btn.textContent = 'Copied!';
      setTimeout(function () { btn.textContent = originalLabel; }, 2000);
    });
  }

  /**
   * Applies minimal JSON syntax highlighting using HTML spans.
   * Only colours strings, numbers, booleans, and null.
   */
  function syntaxHighlight(jsonStr) {
    var escaped = escapeHtml(jsonStr);
    return escaped.replace(
      /("(\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d*)?([eE][+\-]?\d+)?)/g,
      function (match) {
        var style = 'color:#ce9178'; // string
        if (/^"/.test(match)) {
          if (/:$/.test(match)) {
            style = 'color:#9cdcfe'; // key
          }
        } else if (/true|false/.test(match)) {
          style = 'color:#569cd6'; // boolean
        } else if (/null/.test(match)) {
          style = 'color:#569cd6'; // null
        } else {
          style = 'color:#b5cea8'; // number
        }
        return '<span style="' + style + '">' + match + '</span>';
      }
    );
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Shows a small non-blocking toast notification at the bottom of the screen. */
  function showToast(message, durationMs) {
    var duration = durationMs || 3000;
    var toastId  = 'kv-format-toast';

    var existing = document.getElementById(toastId);
    if (existing) existing.remove();

    var toast = document.createElement('div');
    toast.id = toastId;
    toast.style.cssText = [
      'position:fixed',
      'bottom:24px',
      'right:24px',
      'background:#323130',
      'color:#fff',
      'padding:10px 16px',
      'border-radius:4px',
      'z-index:2000001',
      'font-family:"Segoe UI",sans-serif',
      'font-size:13px',
      'box-shadow:0 2px 10px rgba(0,0,0,0.4)',
      'pointer-events:none',
    ].join(';');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () { if (toast.parentNode) toast.remove(); }, duration);
  }

  /* ----------------------------------------------------------
   * Start
   * ---------------------------------------------------------- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
