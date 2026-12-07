# 5.10 The sky

The terrain of space (the user, 2026-12-04: stars decide their systems; terrain in systems and between them; it changes a trip, not the deck). Like the history (5.2), it comes from a process, not a table: a patch of a galaxy's arm where stars were born in clouds at different times, lived by their mass, and died, leaving what they leave. Generated first, on its own stream `sky`; the geography (5.1) reads it. Every number here is *(tuning)* and provisional.

## 5.10.1 The process
1. **The clouds.** 1–3 giant molecular clouds lie across the map (dark, cold, dusty). Stars are born at their edges.
2. **Births.** Each system's star has a **birth** in millions of years ago: most are old (the arm's disc, 1–10 billion years); a system near a cloud is young (under 40 million), often in a **cluster** of young stars. Its **mass** is drawn heavy at the small end (most stars are red dwarfs; O and B stars are rare). One in three has a **second star**.
3. **Lives.** Mass sets the lifetime (a table of bands, integer: a G star 10,000 million years, an O star 5); the birth and the lifetime set the **stage** now.
4. **Deaths.** A dead light star is a white dwarf (a recent death is still inside its planetary nebula); a dead heavy star went supernova and left a neutron star (a pulsar or a magnetar) or a black hole, with a remnant shell if it was recent (under 100,000 years). A supernova's shell sweeps the dust; a remnant's field reaches out.
5. **Bodies follow.** The star's light sets its habitable zone; its stage and history set what each orbit holds (5.10.3).

## 5.10.2 Stars
| Stage | Kinds | What it means for the system |
|---|---|---|
| Protostar | A young star still gathering, in its cloud | A disc of dust and ice, no worlds yet (rocks to mine, ice); flares; the cloud's cover |
| Main sequence | Classes O, B, A, F, G, K, M by mass; brown dwarfs below M | Fair worlds only round F, G, K stars over a billion years old, in the zone; M dwarfs' zone worlds are marginal (locked, flaring); A stars' marginal (hard light); O and B none (too young, too bright) |
| Subgiant, giant, supergiant | Swelling as the core runs out | The zone moved out: inner worlds scorched (hostile), frozen outer moons thawed (marginal) |
| Variable | Pulsing giants; young flare stars | Flares: bursts of radiation in the system |
| White dwarf | A light star's end; recent ones in a planetary nebula | Dead worlds; a debris belt rich in metals |
| Neutron star | A heavy star's end: pulsar or magnetar | Irradiated rocks, metal-rich debris; a magnetic field round it |
| Black hole | The heaviest stars' end | An accretion disc; lanes bend round it (longer); nothing fair |

A star has: stage, class, mass (hundredths of the sun's), birth, second star (or none), flare (0–3), and a name when charted.

## 5.10.3 Bodies by their star
New body kinds beside world, moon, belt: **disc** (a protostar's dust and ice, or a dead star's debris or accretion disc), **cluster** (a giant's trojan rocks, ahead of it and behind in its orbit), **comets** (an icy cloud at the system's edge). Ports on them are stations, as on belts. A body may carry why it is as it is: scorched, thawed, locked, irradiated, molten. If no star in the sector can hold a fair world, the likeliest becomes a G star with one (settlers came because one was there). **Each world is drawn as what it is** on the chart's system view and beneath the ship (the user, 2026-12-05: "on the chart it should visually show the different types of planets"): living (seas, land, ice caps, cloud), dry, bare rock and moons, ice, ember, and giants (banded, some ringed), lit from the star's side, larger as the view zooms; pointing at one says what it looks like (`render/worlds.ts`).

## 5.10.4 Between the systems
Regions on the map, each a shape (an ellipse, a ring, or a chain of blobs), a density 0–100, a cause (the cloud, a star, a death), and a name when charted. A lane passing through crosses **stretches** of them.

| Region | Comes from | In it |
|---|---|---|
| Dark cloud | The molecular clouds | Sight cut hard both ways; slow going; cover |
| Emission nebula | Gas round young O and B stars at a cloud's edge | Sight cut; a little radiation |
| Reflection nebula | Dust lit by a bright star nearby | Sight cut a little |
| Star cluster | Young stars born together | Glare: sight cut a little |
| Dust lane | Filaments off the clouds | Slow going; the hull and sensors scoured |
| Remnant shell | A recent supernova | Radiation: sensors and comms worn; harm outside |
| Planetary nebula | A recently dead light star | Sight cut a little |
| Magnetic field | A magnetar or pulsar | Sensors noisy (sight cut), comms dead |
| Rogue planet | A world thrown out of its system | A landmark on the chart |

## 5.10.5 In transit
- **Slow going is in the days.** A lane's days include its dust and its bend round a black hole; the course screen shows why.
- **Sight** (10.7): in a region, the scope sees less far and is seen less far. Patrols come less often in cover; pirates' havens favour it (the history: bands base where they can't be seen).
- **Wear** (8.4): a day in radiation or dust wears the parts it names, on top of their own wear.
- **Comms** (10.7, 7.3.1): dead in a magnetic field: no wire, no call for a tow.
- **Flares:** in a flaring system, now and then a burst: the sensors and comms worn, harm to anyone outside.
- **Belts:** a system leg across a belt, disc, or cluster without the helm manned scrapes the hull now and then.
- **The log** says when she enters and leaves a region; the contact report says when a contact came out of cover.

## 5.10.6 Shown
- **The chart:** regions drawn as glows, darks, filaments, and rings; stars by colour and size, remnants by their own marks, clusters as crowds of points; the course's stretches through regions.
- **The system map:** the star (and its second) at the centre in its colour; belts, discs, clusters, and comets as what they are; the zone faintly.
- **Behind the ship:** the stars tinted by the region she is in; a nebula's glow; the local star's light.
- **The gazetteer:** each star's kind and stage, each region's cause and effect (learned as the rest of the almanac is, 5.8).
