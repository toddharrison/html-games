/**
 * The Lance: how tall each part stands, in game pixels above the ground. A long, low wedge: its
 * faces lie lower than the Class II's deck and its ridge not as high, its pods lower still. Each
 * group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/** The Lance's own parts. */
export const lance = {
  /**
   * Where its guns sit, as `GunRig` takes it (render/hulls/gunRig.ts): the shared mounts and the
   * casemate's gun are pictured on the Class II's deck (8), and ride by the difference. A face
   * stands about this high where its mounts are; the add-ons (panels, radome, hitch, sponson
   * housing) ride the same.
   */
  deck: 4,
  /** The faces fall from the ridge along the centerline to their edges; the aft deck between them is flat, a little under the ridge. */
  ridge: 5.2,
  edge: 3,
  aft: 4.6,
  /** A plate seam, a vent, or a dent sunk into the hull, and the reactor's housing sunk in the aft deck. */
  seam: 0.3,
  well: 1,
  /** The prow's blade over the nose, at its outer edge and on its flat; a rivet standing on it. */
  blade: 6.4,
  bladeEdge: 5.4,
  rivet: 0.4,
  /** The casemate's housing: its roof at the centerline, and its foot. Its gun's underside (the Class II's 11.9, ridden down by the deck) is over it. */
  casemate: 7.2,
  casemateFoot: 5.8,
  /** How far a port sinks into it. */
  port: 0.8,
  /** The pods, as the Class II's with every height scaled by this: low and tucked under the stern. */
  pods: 0.6,
} as const;
