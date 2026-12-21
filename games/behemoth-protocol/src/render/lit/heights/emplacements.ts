/**
 * The enemy's fixed positions: how tall each part stands, in game pixels above the ground. Each
 * group here joins the one `HEIGHTS` (render/lit/heights.ts). Structures stand true to scale (a
 * pixel is about half a metre); a gun's turret stands over the body it sits on, and a wreck is the
 * body slumped to `ruin` of its height.
 */

/** The gun emplacement: a round concrete revetment (rim, wall's top, the lip inside it, the sunk bay), the thicker berm on its face, and the gun on its heavy mount. */
export const gunEmplacement = { rim: 1.4, wall: 3.2, lip: 2.2, floor: 0.8, berm: 3.9, shieldEdge: 4.8, shield: 5.6, barrel: 4.6, crest: 5, muzzle: 5.2, ruin: 0.55 } as const;

/** The howitzer pit: the parapet round a sunk floor (its outer edge, crown, inner face), the floor, the racked rounds standing nose up. */
export const howitzerPit = { edge: 2.4, parapet: 3.2, crown: 3.5, face: 2, floor: 0.6, rounds: 1.6, ruin: 0.6 } as const;

/** The howitzer's gun (the pit's, and the howitzer car's, which it stands on): a short fat barrel behind a wide gun shield, over the ground. */
export const howitzerGun = { barrelEdge: 5.4, barrel: 6.2, bore: 5.4, shieldEdge: 6.2, shield: 6.8, cradle: 7.2 } as const;

/** The weapon tower: the parapet's outer edge, the parapet, the roof inside it, the corner legs; the turret's foot and its crown, the twin guns. */
export const weaponTower = { edge: 9, parapet: 10.2, roof: 9.6, leg: 11, turretFoot: 12, turretTop: 13.6, guns: 13, ruin: 0.3 } as const;

/** The rocket bunker: a low thick pillbox (its rim, and its crown, bevelled between), the firing slit let into it; the launcher box and its slits. */
export const rocketBunker = { rim: 2.4, crown: 3.9, slit: 1.4, boxEdge: 4.6, box: 5.2, tubes: 4, ruin: 0.5 } as const;

/** The command post: a blockhouse (outer edge, parapet, roof), its door, the dish (rim and middle, the feed horn), the masts, the vents. */
export const commandPost = { edge: 4, parapet: 5.6, roof: 5, door: 3.6, dishRim: 7.4, dish: 6.6, feed: 8.2, mastEdge: 9, mast: 10.2, ventEdge: 6.8, vent: 6.4, ruin: 0.5 } as const;

/** The field battery: an earth berm round the gun pit (its outer rim and its crest), the pit's floor, the crates, the berm's crest toward the approach; the howitzer's trail, barrel, brake, and shield. */
export const fieldBattery = { rim: 1.6, berm: 2.8, floor: 0.4, crateEdge: 2.2, crate: 2.8, crest: 3.6, trail: 1.6, barrel: 4.6, crown: 5, brake: 5.2, shieldEdge: 5.4, shield: 5.8, ruin: 0.6 } as const;

/** The hedge gun: the split trail on the ground, the wheels (tyre and hub), the camouflage net spread over the trail; the barrel, its brake, and the shield. */
export const hedgeGun = { trail: 1.4, wheel: 2.6, hub: 2.2, net: 3.2, netStep: 0.3, barrel: 3.6, crown: 4, brake: 4.2, shieldEdge: 5.2, shield: 5.6, ruin: 0.5 } as const;
