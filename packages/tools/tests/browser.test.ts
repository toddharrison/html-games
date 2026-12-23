import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findShell } from '../src/index.mjs';

// A browser opened by a script is gone once the script ends, however it ends. The browser here is a
// stand-in (standin-browser.mjs, named by CHROME_HEADLESS) that speaks enough of the DevTools protocol for
// `openBrowser` to come up as it does on a real one, so this runs in CI, where no browser is installed.
//
// Not covered, because no code can: a script killed by SIGKILL (`kill -9`, or a timeout's second, hard
// kill) runs no exit handler, and its browser is left running.

const here = import.meta.dirname;
const scratch: string[] = [];
const browsers: number[] = [];

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tools-test-'));
  scratch.push(dir);
  return dir;
}

/** Whether a process is still running (one that has died but not yet been reaped is not). */
function running(pid: number): boolean {
  try {
    return !execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).trim().startsWith('Z');
  } catch {
    return false;
  }
}

async function goneWithin(pid: number, ms: number): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (!running(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !running(pid);
}

/** Runs opener.mjs with the stand-in as its browser, until the browser is up. */
async function openScript(how: string): Promise<{ child: ChildProcess; pid: number; args: string[]; ended: Promise<{ code: number | null; signal: string | null }> }> {
  const dir = folder();
  const shell = join(dir, 'standin-browser.mjs');
  copyFileSync(join(here, 'standin-browser.mjs'), shell);
  chmodSync(shell, 0o755);
  const report = join(dir, 'report.json');
  const child = spawn(process.execPath, [join(here, 'opener.mjs'), how], {
    env: { ...process.env, CHROME_HEADLESS: shell, STANDIN_REPORT: report },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ended = new Promise<{ code: number | null; signal: string | null }>((ok) => child.once('exit', (code, signal) => ok({ code, signal })));
  child.stderr!.resume();
  await new Promise<void>((ok, fail) => {
    child.stdout!.on('data', (d) => String(d).includes('open') && ok());
    child.once('exit', (code) => fail(new Error(`the script ended (${code}) before its browser was up`)));
  });
  const { pid, args } = JSON.parse(readFileSync(report, 'utf8'));
  browsers.push(pid);
  // Only close() removes the browser's profile; the kill on exit leaves it.
  scratch.push(args.find((a: string) => a.startsWith('--user-data-dir='))!.slice('--user-data-dir='.length));
  return { child, pid, args, ended };
}

afterEach(() => {
  for (const pid of browsers.splice(0)) if (running(pid)) process.kill(pid, 'SIGKILL');
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the browser is killed however its script ends', () => {
  it('opens with the same flags and a throwaway profile, which close() removes', { timeout: 20000 }, async () => {
    const { pid, args, ended } = await openScript('close');
    const profile = args.find((a) => a.startsWith('--user-data-dir='))!.slice('--user-data-dir='.length);
    expect(profile.startsWith(join(tmpdir(), 'tools-test-browser-'))).toBe(true);
    expect(args).toEqual(['--remote-debugging-port=0', '--no-first-run', `--user-data-dir=${profile}`, '--mute-audio', '--allow-file-access-from-files', 'about:blank']);
    expect(await ended).toEqual({ code: 0, signal: null });
    expect(await goneWithin(pid, 3000)).toBe(true);
    expect(existsSync(profile)).toBe(false);
  });

  it('when the script calls process.exit with the browser open', { timeout: 20000 }, async () => {
    const { pid, ended } = await openScript('exit');
    expect(await ended).toEqual({ code: 0, signal: null });
    expect(await goneWithin(pid, 3000)).toBe(true);
  });

  it('when the script throws', { timeout: 20000 }, async () => {
    const { pid, ended } = await openScript('throw');
    expect((await ended).code).toBe(1);
    expect(await goneWithin(pid, 3000)).toBe(true);
  });

  const signals = { SIGINT: 'Ctrl+C', SIGTERM: "a timeout's kill", SIGHUP: 'its terminal closed' } as const;
  for (const [signal, why] of Object.entries(signals) as [keyof typeof signals, string][]) {
    it(`when the script is sent ${signal} (${why}), turned into an exit`, { timeout: 20000 }, async () => {
      const { child, pid, ended } = await openScript('wait');
      expect(running(pid)).toBe(true);
      child.kill(signal);
      expect(await ended).toEqual({ code: 1, signal: null });
      expect(await goneWithin(pid, 3000)).toBe(true);
    });
  }
});

describe('findShell', () => {
  const saved = { home: process.env.HOME, chrome: process.env.CHROME_HEADLESS };
  afterEach(() => {
    process.env.HOME = saved.home;
    if (saved.chrome === undefined) delete process.env.CHROME_HEADLESS;
    else process.env.CHROME_HEADLESS = saved.chrome;
  });

  /** A home folder holding a headless shell in each cache, version, and folder named. */
  function home(shells: string[]): string {
    const dir = folder();
    for (const s of shells) {
      mkdirSync(resolve(dir, s, '..'), { recursive: true });
      writeFileSync(join(dir, s), '');
    }
    process.env.HOME = dir;
    delete process.env.CHROME_HEADLESS;
    return dir;
  }

  it('takes CHROME_HEADLESS first, as it is, even with a cached shell there', () => {
    home(['Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-mac/chrome-headless-shell']);
    process.env.CHROME_HEADLESS = '/some/chromium';
    expect(findShell()).toBe('/some/chromium');
  });

  it("then Playwright's cache on a Mac before Linux's, the newest version first", () => {
    const dir = home([
      '.cache/ms-playwright/chromium_headless_shell-1300/chrome-linux/chrome-headless-shell',
      'Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-mac/chrome-headless-shell',
      'Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-mac/chrome-headless-shell',
      'Library/Caches/ms-playwright/chromium-1247/chrome-mac/chrome-headless-shell',
    ]);
    expect(findShell()).toBe(join(dir, 'Library/Caches/ms-playwright/chromium_headless_shell-1247/chrome-mac/chrome-headless-shell'));
  });

  it("finds Linux's cache, skipping a version folder with no shell in it", () => {
    const dir = home(['.cache/ms-playwright/chromium_headless_shell-1234/chrome-linux/chrome-headless-shell', '.cache/ms-playwright/chromium_headless_shell-1247/chrome-linux/README']);
    expect(findShell()).toBe(join(dir, '.cache/ms-playwright/chromium_headless_shell-1234/chrome-linux/chrome-headless-shell'));
  });

  it('says how to get one when there is none', () => {
    home([]);
    expect(() => findShell()).toThrow('No headless Chromium found: run `npx playwright install chromium-headless-shell` or set CHROME_HEADLESS');
  });
});
