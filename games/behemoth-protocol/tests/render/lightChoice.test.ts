import { describe, expect, it, vi } from 'vitest';
import { LIGHT } from '../../src/content/tuning';
import { LIGHT_CAUSES, QUALITIES } from '../../src/params';
import { chooseLight, isSoftware, noticeOf, startLine, TRIES, type Found, type LightChoice } from '../../src/render/lightChoice';

const MAC = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)';
const WINDOWS = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)';
const BASIC = 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const LLVMPIPE = 'llvmpipe (LLVM 15.0.7, 256 bits)';

const card = (name = MAC): Found => ({ webgl2: true, game: name, light: name });
/** A probe that must not run: the test fails on a call. */
const never = () => vi.fn((): number => expect.fail('the probe ran'));
const reads = (ms: number) => vi.fn(() => ms);

describe('choosing the light at the start', () => {
  it('takes what the address asks for, on any machine, looking at nothing and running no probe', () => {
    for (const q of QUALITIES) {
      for (const pretend of [null, ...LIGHT_CAUSES]) {
        const probe = never();
        const found = vi.fn(() => card(SWIFTSHADER));
        expect(chooseLight(q, pretend, found, probe)).toEqual({ quality: q, by: 'asked', probe: null });
        expect(found).not.toHaveBeenCalled();
        expect(probe).not.toHaveBeenCalled();
      }
    }
  });

  it('starts a software renderer at off without the probe, named in either context', () => {
    for (const soft of [SWIFTSHADER, BASIC, LLVMPIPE]) {
      for (const f of [card(soft), { webgl2: true, game: soft, light: MAC }, { webgl2: true, game: MAC, light: soft }]) {
        const probe = never();
        expect(chooseLight(null, null, () => f, probe)).toEqual({ quality: 'off', by: 'software', probe: null });
        expect(probe).not.toHaveBeenCalled();
      }
    }
  });

  it("puts a card (this Mac's, a Windows card's through Direct3D) to the probe, and starts it at full under the limit", () => {
    for (const name of [MAC, WINDOWS]) {
      const probe = reads(2.5);
      expect(chooseLight(null, null, () => card(name), probe)).toEqual({ quality: 'full', by: 'passed', probe: 2.5 });
      expect(probe).toHaveBeenCalledOnce();
    }
    // A browser that names neither: the probe decides.
    expect(chooseLight(null, null, () => ({ webgl2: true, game: null, light: null }), reads(30))).toEqual({ quality: 'off', by: 'slow', probe: 30 });
  });

  it('holds the probe to LIGHT.tooSlow: at or under it full, just over it off', () => {
    expect(LIGHT.tooSlow).toBe(16.7);
    expect(chooseLight(null, null, () => card(), reads(16.69))).toMatchObject({ quality: 'full', by: 'passed' });
    expect(chooseLight(null, null, () => card(), reads(16.7))).toMatchObject({ quality: 'full', by: 'passed' });
    expect(chooseLight(null, null, () => card(), reads(16.71))).toEqual({ quality: 'off', by: 'slow', probe: 16.71 });
  });

  it('reads the limit from LIGHT, so a tweak moves it', () => {
    const was = LIGHT.tooSlow;
    try {
      LIGHT.tooSlow = 2;
      expect(chooseLight(null, null, () => card(), reads(2.5))).toMatchObject({ quality: 'off', by: 'slow' });
    } finally {
      LIGHT.tooSlow = was;
    }
  });

  it('leaves full where the probe fails', () => {
    const fails = vi.fn((): number => {
      throw new Error('context lost');
    });
    expect(chooseLight(null, null, () => card(), fails)).toEqual({ quality: 'full', by: 'passed', probe: null });
  });

  it('starts at off without WebGL2, with no probe to run', () => {
    const probe = never();
    expect(chooseLight(null, null, () => ({ webgl2: false, game: MAC, light: null }), probe, true)).toEqual({ quality: 'off', by: 'nowebgl2', probe: null });
    expect(probe).not.toHaveBeenCalled();
  });

  it('lets ?lightcheck= stand in for what was found, each cause at off, the probe not run', () => {
    for (const cause of LIGHT_CAUSES) {
      const probe = never();
      expect(chooseLight(null, cause, () => card(), probe)).toEqual({ quality: 'off', by: cause, probe: null, pretend: true });
      expect(probe).not.toHaveBeenCalled();
    }
    // What it pretends wins over what was found.
    expect(chooseLight(null, 'slow', () => card(SWIFTSHADER), never())).toMatchObject({ by: 'slow', pretend: true });
  });

  it('runs the probe whatever decided for the performance report, which acts on nothing', () => {
    expect(chooseLight(null, null, () => card(SWIFTSHADER), reads(48), true)).toEqual({ quality: 'off', by: 'software', probe: 48 });
    expect(chooseLight(null, 'nowebgl2', () => card(), reads(2.4), true)).toEqual({ quality: 'off', by: 'nowebgl2', probe: 2.4, pretend: true });
    expect(chooseLight(null, null, () => card(), reads(2.4), true)).toEqual({ quality: 'full', by: 'passed', probe: 2.4 });
  });
});

describe('the software check, by the renderer\'s name', () => {
  it('knows a card', () => {
    expect(isSoftware(MAC)).toBe(false);
    expect(isSoftware(WINDOWS)).toBe(false);
  });

  it('knows SwiftShader, the Basic Render Driver, and llvmpipe as software', () => {
    expect(isSoftware(SWIFTSHADER)).toBe(true);
    expect(isSoftware(BASIC)).toBe(true);
    expect(isSoftware(LLVMPIPE)).toBe(true);
    expect(isSoftware('ANGLE (Mesa, llvmpipe (LLVM 15.0.7 256 bits), OpenGL 4.5)')).toBe(true);
  });

  it('says nothing of no name', () => {
    expect(isSoftware(null)).toBeNull();
    expect(isSoftware('')).toBeNull();
  });
});

const off = (by: LightChoice['by'], more: Partial<LightChoice> = {}): LightChoice => ({ quality: 'off', by, probe: null, ...more });

describe("the title's notice", () => {
  it('says why for each cause, in a line or two, naming ?quality=full, in plain words', () => {
    const said = new Set<string>();
    for (const cause of LIGHT_CAUSES) {
      const words = noticeOf(off(cause))!;
      expect(words).toBeTruthy();
      expect(words).toContain('?quality=full');
      expect(words.split('\n').length).toBeLessThanOrEqual(2);
      expect(words).not.toMatch(/webgl|renderer|rasteri[sz]er|software/i);
      said.add(words);
    }
    expect(said.size).toBe(LIGHT_CAUSES.length);
    expect(noticeOf(off('software'))).toMatch(/graphics card/);
    expect(noticeOf(off('software'))).toMatch(/hardware acceleration/);
    expect(noticeOf(off('slow'))).toMatch(/too slowly/);
    expect(noticeOf(off('nowebgl2'))).toMatch(/can't/);
  });

  it('fits two lines across the narrowest title (84 characters at 480 wide)', () => {
    for (const cause of LIGHT_CAUSES) for (const line of noticeOf(off(cause))!.split('\n')) expect(line.length).toBeLessThanOrEqual(84);
  });

  it('says nothing at full, or for a quality asked for', () => {
    expect(noticeOf({ quality: 'full', by: 'passed', probe: 2.5 })).toBeNull();
    for (const q of QUALITIES) expect(noticeOf({ quality: q, by: 'asked', probe: null })).toBeNull();
  });
});

describe("the light start's line (the performance report, the dev console)", () => {
  it('says each case', () => {
    expect(startLine({ quality: 'full', by: 'passed', probe: 2.4, took: 11.6 })).toBe(
      `The light start, with no quality in the address: full light; the light alone worked once and waited for 2.40 ms, at or under the limit of 16.7 ms (the middle of ${TRIES}); the check took 12 ms.`,
    );
    expect(startLine(off('slow', { probe: 21.3, took: 80 }))).toBe(
      `The light start, with no quality in the address: the light off, as the light alone was too slow; the light alone worked once and waited for 21.30 ms, over the limit of 16.7 ms (the middle of ${TRIES}); the check took 80 ms.`,
    );
    expect(startLine(off('software', { probe: 48.1, took: 260 }))).toBe(
      `The light start, with no quality in the address: the light off, as the browser is drawing in software (by its renderer name, without waiting for the light check); the light alone worked once and waited for 48.10 ms, over the limit of 16.7 ms (the middle of ${TRIES}); the check took 260 ms.`,
    );
    expect(startLine(off('software', { took: 1 }))).toMatch(/in software \(by its renderer name, without waiting for the light check\); the light check not run; the check took 1 ms\.$/);
    expect(startLine(off('nowebgl2'))).toBe('The light start, with no quality in the address: the light off, as this browser has no WebGL2; the light check could not run.');
    expect(startLine({ quality: 'full', by: 'passed', probe: null })).toMatch(/full light; the light check failed\.$/);
    expect(startLine(off('slow', { probe: 2.4, pretend: true }))).toMatch(/too slow \(pretended by \?lightcheck=slow\); the light alone worked once and waited for 2\.40 ms, at or under/);
    expect(startLine({ quality: 'low', by: 'asked', probe: null })).toBe('The light start: asked for in the address (?quality=low), so nothing was checked.');
  });
});
