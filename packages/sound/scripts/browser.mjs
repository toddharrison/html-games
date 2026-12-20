// A locally installed headless Chromium, driven over the DevTools protocol, for scripts that need a real
// browser: Web Audio only exists in one. Nothing is added to the lockfile and CI downloads nothing: it
// uses Playwright's cached headless shell if there is one (`npx playwright install
// chromium-headless-shell`), or any Chromium binary named in CHROME_HEADLESS.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export function findShell() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  const caches = [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright')];
  for (const cache of caches) {
    const dirs = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
    for (const d of dirs) {
      for (const sub of readdirSync(join(cache, d))) {
        const bin = join(cache, d, sub, 'chrome-headless-shell');
        if (existsSync(bin)) return bin;
      }
    }
  }
  throw new Error('No headless Chromium found: run `npx playwright install chromium-headless-shell` or set CHROME_HEADLESS');
}

function launch(bin, profile, args) {
  const proc = spawn(bin, [
    '--remote-debugging-port=0',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    '--mute-audio',
    // A page opened from disk must be able to run.
    '--allow-file-access-from-files',
    ...args,
    'about:blank',
  ]);
  // The browser must not outlive this script, however it ends: a throw, Ctrl+C, or a timeout's kill.
  // Left alone it runs on for days.
  const reap = () => proc.kill('SIGKILL');
  process.once('exit', reap);
  proc.once('exit', () => process.off('exit', reap));
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => process.exit(1));
  return new Promise((ok, fail) => {
    let err = '';
    proc.stderr.on('data', (d) => {
      err += d;
      const m = /DevTools listening on (ws:\S+)/.exec(err);
      if (m) ok({ proc, ws: m[1] });
    });
    proc.on('exit', (code) => fail(new Error(`browser exited (${code}): ${err}`)));
  });
}

function devtools(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method) return listeners.forEach((l) => l(msg));
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.fail(new Error(msg.error.message));
    else p.ok(msg.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      pending.set(++id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return new Promise((ok) => (ws.onopen = () => ok({ send, on: (l) => listeners.push(l), close: () => ws.close() })));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * What a key code is called (`KeyboardEvent.key`) and its legacy number (`keyCode`), for the keys a
 * script presses. A page that reads `code` needs neither; Phaser reads `keyCode`, and without it a
 * press of Enter or an arrow never arrives.
 */
const NAMED_KEYS = {
  Backquote: ['`', 192],
  Minus: ['-', 189],
  Equal: ['=', 187],
  BracketLeft: ['[', 219],
  BracketRight: [']', 221],
  Backslash: ['\\', 220],
  Semicolon: [';', 186],
  Quote: ["'", 222],
  Comma: [',', 188],
  Period: ['.', 190],
  Slash: ['/', 191],
  Space: [' ', 32],
  Enter: ['Enter', 13],
  Escape: ['Escape', 27],
  Tab: ['Tab', 9],
  Backspace: ['Backspace', 8],
  Delete: ['Delete', 46],
  Home: ['Home', 36],
  End: ['End', 35],
  PageUp: ['PageUp', 33],
  PageDown: ['PageDown', 34],
  ArrowLeft: ['ArrowLeft', 37],
  ArrowUp: ['ArrowUp', 38],
  ArrowRight: ['ArrowRight', 39],
  ArrowDown: ['ArrowDown', 40],
  ShiftLeft: ['Shift', 16],
  ShiftRight: ['Shift', 16],
  ControlLeft: ['Control', 17],
  ControlRight: ['Control', 17],
  AltLeft: ['Alt', 18],
  AltRight: ['Alt', 18],
};

/** A key code as the DevTools protocol wants it: `code`, `key`, and `windowsVirtualKeyCode`. */
function keyEvent(code) {
  const named = NAMED_KEYS[code];
  if (named) return { code, key: named[0], windowsVirtualKeyCode: named[1] };
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return { code, key: letter[1].toLowerCase(), windowsVirtualKeyCode: letter[1].charCodeAt(0) };
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return { code, key: digit[1], windowsVirtualKeyCode: 48 + Number(digit[1]) };
  const fn = /^F(\d{1,2})$/.exec(code);
  if (fn) return { code, key: code, windowsVirtualKeyCode: 111 + Number(fn[1]) };
  return { code, key: code };
}

/**
 * Start the browser and open one page. `args` are more flags for the browser; `name` labels its throwaway
 * profile folder. Returns helpers: `goto(url)`, `evaluate(js)`, `waitFor(js)`, `key(code)`, `screenshot()`
 * (PNG bytes), the page `errors` seen so far, and `close()`. For what those don't cover: `send(method,
 * params)` is the DevTools protocol itself, on this page, and `on(listener)` hears every event the page
 * sends as it comes (`{ method, params }`: a console line of any kind, an exception), where `errors`
 * only gathers them. `missingFiles`: a request for a file that isn't there (a status of 400 or more, or a
 * request that failed) goes into `errors` too, as `missing file: 404 <url>` (a failure's reason in place
 * of the status).
 *
 * What `evaluate` hands back comes as one message: a long render's bytes are too big for it (the call
 * never returns). Keep renders in the page and fetch them one at a time.
 */
export async function openBrowser({ width = 1152, height = 648, args = [], name = 'html-games', missingFiles = false } = {}) {
  const profile = mkdtempSync(join(tmpdir(), `${name}-browser-`));
  const { proc, ws } = await launch(findShell(), profile, args);
  const cdp = await devtools(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => cdp.send(method, params, sessionId);
  await page('Runtime.enable');
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (missingFiles) await page('Network.enable');
  const errors = [];
  const listeners = [];
  const requests = new Map();
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (missingFiles) {
      if (msg.method === 'Network.requestWillBeSent') requests.set(msg.params.requestId, msg.params.request.url);
      if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) errors.push(`missing file: ${msg.params.response.status} ${msg.params.response.url}`);
      if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) errors.push(`missing file: ${msg.params.errorText} ${requests.get(msg.params.requestId) ?? ''}`);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push(d.exception?.description ?? d.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    for (const l of listeners) l(msg);
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return {
    errors,
    evaluate,
    send: page,
    on: (listener) => listeners.push(listener),
    async goto(url) {
      await page('Page.navigate', { url });
      await sleep(300);
    },
    async waitFor(expression, timeoutMs = 60000) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        const v = await evaluate(expression).catch(() => undefined);
        if (v) return v;
        await sleep(100);
      }
      throw new Error(`timed out waiting for ${expression}`);
    },
    async key(code, holdMs = 60) {
      const k = keyEvent(code);
      await page('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
      await sleep(holdMs);
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    },
    async screenshot() {
      const { data } = await page('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(data, 'base64');
    },
    async close() {
      cdp.close();
      // The browser is still writing its profile until it's gone.
      const gone = new Promise((ok) => proc.once('exit', ok));
      proc.kill();
      await Promise.race([gone, sleep(2000)]);
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
