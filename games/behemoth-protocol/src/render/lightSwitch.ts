import type { LightPilot } from './light/pilot';

/**
 * The dynamic light pilot for this page (SPEC §11.5; render/light/pilot.ts), or null. main.ts sets
 * it before the game is made, when `?light` asks for it and the browser has WebGL2: only then is
 * the pilot's code fetched. While it is null nothing here costs anything, and every view draws as
 * it always has; what must draw differently under the light asks here.
 */
let pilot: LightPilot | null = null;

export function setLightPilot(made: LightPilot | null): void {
  pilot = made;
}

export function lightPilot(): LightPilot | null {
  return pilot;
}
