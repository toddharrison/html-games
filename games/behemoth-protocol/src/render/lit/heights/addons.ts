/**
 * The add-ons, the trailer, and the drones: how tall each part stands, in game pixels above the
 * ground. Each group here joins the one `HEIGHTS` (render/lit/heights.ts). What sits on the hull is
 * given over the ground as on the Class II's deck (heights/behemoth.ts), as its mounts are.
 */

/** What bolts onto a hull. */
export const addons = {
  /** The ram plow's blade: its cutting edge at the front, low, rising across the blade to its top edge at the back, over the prow's tip; its seam cut in, its rivets standing proud. */
  plowEdge: 2,
  plowTop: 7.5,
  rivet: 0.3,
  /** The tow hitch's A-plate, at the tow bar's height, and its pin. */
  hitch: 3,
  pin: 3.6,
  /** A blowout panel: a plate standing a little proud of the deck; blown, the hatch it leaves opens into the magazine's well. */
  panel: 9.2,
  panelOpen: 6.5,
  /** The ECM radome: its collar on the deck, the cyan band round the collar, and the dome's crown. */
  collar: 9,
  band: 9.3,
  dome: 11.5,
  /** A sponson housing, hung off a tread pod: its top level with the deck, so the gun on it stands as on the deck. */
  sponson: 8,
  /**
   * The amphibious kit, beside a tread pod (whose track's top run is at 5): a float along the pod's outer edge, its middle
   * row a little under the track and its edges rounded off below that, a strap round it standing proud, and a bracket over
   * the pod's outer row standing on the track; the screw's housing at the pod's rear, its walls at the float's height, its
   * mouth sunk between them and the blades standing edge on in it.
   */
  float: 4.4,
  floatEdge: 3.8,
  strap: 0.3,
  bracket: 5.2,
  screw: 4.4,
  mouth: 1.5,
  blade: 3.2,
} as const;

/**
 * The trailer: lower than the hull, as a smaller rig. Its treads' top run and its bed; each bay sunk
 * into the bed, and a module standing in its bay drawn standing on nothing, riding the bay's floor
 * (render/views/trailerView.ts says so): its housing's top over that floor. The burnt-out bed left behind
 * lies on the ground, the treads gone from under it.
 */
export const trailer = {
  track: 3.5,
  bed: 5.5,
  bay: 4.5,
  /** The bed's coupling plate at the front and its bumper at the rear, standing proud of it. */
  coupling: 0.4,
  /** The tow bar, at the hitch's height. */
  bar: 3,
  /** A module's housing over its bay's floor, its outline a chamfer under that; an empty bay's lip is the bed's edge. */
  module: 2.6,
  /** What lies on a module (a missile on its rail, a rocket in its saddles, a parked drone) stands this much over its housing. */
  load: 0.8,
  /** The warning light on a jettisoned trailer, over the bed. */
  lamp: 0.5,
} as const;

/**
 * A drone in the air: its underside at the height it flies (over everything on the hull, the dorsal
 * ring's raised gun included), open air under all of it, and its body a little thicker than life.
 * Each is a height over the ground.
 */
export const drone = {
  under: 18,
  outline: 19,
  arm: 19.2,
  blade: 19.4,
  rotor: 19.6,
  hub: 20,
  light: 20.2,
} as const;
