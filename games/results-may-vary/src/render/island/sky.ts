// The sky and the light by the hour (SPEC 4.3, 19.1): the sky's colours, top and horizon, through the day, and how
// much daylight falls on the island (0 at night, 1 by day), from the clock's time of day.

/** Keyframes: hour of day, the sky's top and its horizon (RGB). Interpolated by the minute; wraps at midnight. */
const SKY: readonly [number, [number, number, number], [number, number, number]][] = [
  [0, [9, 13, 33], [24, 30, 58]],
  [4.5, [12, 17, 44], [40, 42, 74]],
  [5.5, [36, 48, 96], [196, 128, 112]],
  [6.5, [70, 112, 172], [244, 190, 140]],
  [8, [86, 150, 206], [196, 226, 238]],
  [12, [74, 146, 212], [186, 222, 240]],
  [16, [86, 148, 204], [206, 226, 232]],
  [17.5, [66, 104, 168], [246, 186, 128]],
  [18.5, [44, 52, 104], [214, 112, 88]],
  [19.5, [18, 24, 58], [70, 52, 86]],
  [21, [9, 13, 33], [24, 30, 58]],
  [24, [9, 13, 33], [24, 30, 58]],
];

const mix = (a: number[], b: number[], t: number): [number, number, number] => [
  Math.round(a[0]! + (b[0]! - a[0]!) * t),
  Math.round(a[1]! + (b[1]! - a[1]!) * t),
  Math.round(a[2]! + (b[2]! - a[2]!) * t),
];

export const rgb = (c: readonly number[], a = 1): string => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);

/** The sky's top and horizon colours at an hour (fractional, 0 to 24). */
export function skyAt(hour: number): { top: [number, number, number]; horizon: [number, number, number] } {
  for (let i = 1; i < SKY.length; i++) {
    const [h1, t1, z1] = SKY[i]!;
    const [h0, t0, z0] = SKY[i - 1]!;
    if (hour <= h1) {
      const t = (hour - h0) / (h1 - h0);
      return { top: mix(t0, t1, t), horizon: mix(z0, z1, t) };
    }
  }
  return { top: [...SKY[0]![1]], horizon: [...SKY[0]![2]] };
}

/** Daylight on the island, 0 to 1: dark from 20:00 to 05:00, rising to full by 07:00, falling from 17:30. */
export function daylight(hour: number): number {
  if (hour < 5 || hour >= 20) return 0;
  if (hour < 7) return (hour - 5) / 2;
  if (hour < 17.5) return 1;
  return (20 - hour) / 2.5;
}
