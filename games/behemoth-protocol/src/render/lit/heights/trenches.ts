/**
 * A trench (SPEC §4.5 "Trenches"): how tall each part stands, in game pixels over the ground it is
 * dug in. A picture cannot go below the ground, so the ditch's floor lies at the ground's own level
 * and the bank of spoil thrown up on the side the hull comes from stands over it, its crest `crest`
 * high; the light shades the wall between. A low parados `parados` high runs along the far side, a
 * duckboard lies `boards` over the floor, and sandbags stand `bags` on the crest. Troops standing in
 * a trench are drawn `troops` lower than their pictures say (render/views/unitViews.ts, the light
 * pilot's `rides`): their shoulders under the crest, their helmets and weapons over it. The group
 * joins the one `HEIGHTS` (render/lit/heights.ts).
 */
export const trench = { crest: 2.2, parados: 0.6, boards: 0.2, bags: 2.8, troops: -2.3 } as const;
