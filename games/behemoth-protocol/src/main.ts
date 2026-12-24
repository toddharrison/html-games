import Phaser from 'phaser';
import { isSoftware, rendererOf } from '@html-games/light/machine';
import { follow } from '@html-games/sound';
import { pageSetup, RESOLUTION, renderScale } from './config';
import { chooseTier, makeAudioContexts, shareMusic, soundFacts } from './audio/context';
import { followMute } from './audio/mute';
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
import { DevConsole } from './dev/console';
import { exposeTextAudit } from './dev/textAudit';
import { startLine } from './render/light/lightChoice';
import { checkLight, lightPilot, lightQuality, setLightQuality, startLight } from './render/light/lightSwitch';
import { openPage } from './scenes/page';
import { VERSION } from './version';
import { startUp, step } from './startup/screen';

// The page's address, read here, once: into the page's setup (config.ts `pageSetup`), which is handed down from here
// (scenes/page.ts `openPage`). The scenes find it there and hand a battle's sound and light what each needs; the bot
// switch and the light's rate, the page's own state in their layers, are handed theirs as the page is opened.
const setup = pageSetup(new URLSearchParams(window.location.search));
const asked = setup.values;
openPage(setup);

// The start-up screen (index.html, startup/): up since the page's first paint; each step of the start below is reported to
// it as it is done, through the boot's (BootScene) to the first screen's first frame, which it fades off.
startUp(setup.firstScreen, asked.slowstart);
await step('code');

// Before the game is made: it puts saved tuning tweaks back first.
const dev = setup.dev ? new DevConsole(setup) : null;

// `?desk`: the sound desk's saved settings go onto the sound's tables before anything plays (audio/deskSession.ts).
if (asked.desk) {
  deskSession();
  for (const problem of deskProblems()) console.warn(`sound desk: ${problem}`);
}

// `?perf` (src/perf/tour.ts): a chunk of its own, fetched only then, and first, so it can time every shader the page links.
const perf = asked.perf ? await import('./perf/tour') : null;
perf?.watchShaders();

// The light (render/light/pilot.ts), at the page's quality (`?quality`; full without it, until the check below). Its
// code, the lit pictures (as they are and lit once), and the light package are a chunk of their own, fetched now at
// every quality. At full and low the pilot makes its light layer; at off, or in a browser without WebGL2, it makes
// none, and a battle draws the pictures lit once with no light worked a frame.
const pilotCode = () => import('./render/light/pilot');
await startLight(setup.quality, pilotCode);
await step('pictures');

// The start's light check (render/light/lightChoice.ts): with no quality asked for, a browser drawing in software, a light
// too slow on this machine, or no WebGL2 starts the page at off, and its first title says why (`?lightcheck=` pretends
// each). Asked for, nothing is checked. Under `?perf` it is worked out and reported, not acted on.
const lightChoice = await checkLight(asked.quality, asked.lightcheck, !asked.perf, (await pilotCode()).probeFrame);
await step('check');

const rs = renderScale(RESOLUTION);
// Our own context, so the output buffer and the sample rate are ours to choose (audio/context.ts); Phaser unlocks it on the
// first click as it would its own. Its rate can't change once it is made: the probe (a few tens of ms) decides the sound first.
// Beside it, made by the same choice, the music's own (`?contexts=one`: none), so the two are worked on two threads.
const tier = await chooseTier(asked.rate, probe);
await step('sound');
const sound = makeAudioContexts(asked.latency, tier, asked.contexts);
const context = sound?.effects;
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
// The music's context does whatever Phaser's is doing: started by the same first click, stopped when the window loses
// focus, closed with it. Mute and volume follow Phaser's onto its own gain. One that won't start with Phaser's (two
// seconds after it runs) is given up, and the music is made on Phaser's from then on, as before.
if (sound?.music) {
  const { effects, music } = sound;
  follow(effects, music.ctx, {
    onStuck: () => {
      shareMusic(effects);
      console.info("The music plays on the effects' audio context: a second would not start.");
    },
  });
  if (game.isBooted) followMute(game.sound, music.out);
  else game.events.once(Phaser.Core.Events.BOOT, () => followMute(game.sound, music.out));
}
perf?.tour(game, { scene: setup.perfScene, version: VERSION, pilot: lightPilot, quality: lightQuality, setQuality: setLightQuality, start: startLine(lightChoice), rendererOf, isSoftware, soundFacts });
if (dev) exposeTextAudit(game);

// Scenes listen for the scale manager's resize event and re-apply the camera zoom.
window.addEventListener('resize', () => {
  const next = renderScale(RESOLUTION);
  game.scale.setZoom(next.cssZoom);
  if (next.width !== game.scale.width || next.height !== game.scale.height) game.scale.resize(next.width, next.height);
});
