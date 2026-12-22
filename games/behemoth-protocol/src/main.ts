import Phaser from 'phaser';
import { deskFromUrl, latencyFromUrl, PERF, perfScene, qualityFromUrl, rateFromUrl, RESOLUTION, renderScale } from './config';
import { chooseRate, makeAudioContext } from './audio/context';
import { probe } from './audio/probe';
import { deskProblems, deskSession } from './audio/deskSession';
import { BootScene } from './scenes/BootScene';
import { DepotScene } from './scenes/DepotScene';
import { MapScene } from './scenes/MapScene';
import { RecordScene } from './scenes/RecordScene';
import { SummaryScene } from './scenes/SummaryScene';
import { EventScene } from './scenes/EventScene';
import { TitleScene } from './scenes/TitleScene';
import { TerrainPreviewScene } from './scenes/TerrainPreviewScene';
import { DemoBattleScene, TopDownBattleScene } from './scenes/TopDownBattleScene';
import { DevConsole, devEnabled } from './dev/console';
import { exposeTextAudit } from './dev/textAudit';
import { lightPilot, lightQuality, setLightQuality, startLight } from './render/lightSwitch';
import { VERSION } from './version';

// Before the game is made: it puts saved tuning tweaks back first.
const dev = devEnabled() ? new DevConsole() : null;

// `?desk`: the sound desk's saved settings go onto the sound's tables before anything plays (audio/deskSession.ts).
if (deskFromUrl()) {
  deskSession();
  for (const problem of deskProblems()) console.warn(`sound desk: ${problem}`);
}

// `?perf` (src/perf/tour.ts): a chunk of its own, fetched only then, and first, so it can time every shader the page links.
const perf = PERF ? await import('./perf/tour') : null;
perf?.watchShaders();

// The light (render/light/pilot.ts), at the page's quality (`?quality`; full without it). Its code, the lit pictures (as
// they are and lit once), and the light package are a chunk of their own, fetched now at every quality. At full and low
// the pilot makes its light layer; at off, or in a browser without WebGL2, it makes none, and a battle draws the
// pictures lit once with no light worked a frame.
await startLight(qualityFromUrl(), () => import('./render/light/pilot'));

const rs = renderScale(RESOLUTION);
// Our own context, so the output buffer and the sample rate are ours to choose (audio/context.ts); Phaser unlocks it on the
// first click as it would its own. Its rate can't change once it is made: the probe (a few tens of ms) decides it first.
const context = makeAudioContext(latencyFromUrl(), await chooseRate(rateFromUrl(), probe));
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: rs.width,
  height: rs.height,
  backgroundColor: '#0d0f0c',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.NONE,
    zoom: rs.cssZoom,
  },
  ...(context ? { audio: { context } } : {}),
  scene: [BootScene, TitleScene, MapScene, TopDownBattleScene, DepotScene, EventScene, SummaryScene, DemoBattleScene, TerrainPreviewScene, RecordScene],
});
dev?.attach(game);
perf?.tour(game, { scene: perfScene(), version: VERSION, pilot: lightPilot, quality: lightQuality, setQuality: setLightQuality });
if (dev) exposeTextAudit(game);

// Scenes listen for the scale manager's resize event and re-apply the camera zoom.
window.addEventListener('resize', () => {
  const next = renderScale(RESOLUTION);
  game.scale.setZoom(next.cssZoom);
  if (next.width !== game.scale.width || next.height !== game.scale.height) game.scale.resize(next.width, next.height);
});
