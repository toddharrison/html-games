// The island's lines: rock and water by name, as the scientist would say them (SPEC 5.3, 19.3). Keys start `island.`:
// `island.rock.<cell kind>` for every solid kind (content/cells.ts), and `island.sea`. Open air has no name.

export const ISLAND_TEXT: Record<string, string> = {
  'island.sea': 'sea water',
  'island.rock.sand': 'sand',
  'island.rock.soil': 'soil',
  'island.rock.ash': 'volcanic ash',
  'island.rock.scoria': 'scoria',
  'island.rock.clinker': 'clinker',
  'island.rock.coral': 'coral limestone',
  'island.rock.pillowBasalt': 'pillow basalt',
  'island.rock.basalt': 'basalt',
  'island.rock.dike': 'dike rock',
  'island.rock.magma': 'magma',
  'island.rock.rubble': 'rubble',
  'island.rock.wall': 'masonry',
  'island.rock.heldAir': 'air, held solid',
  'island.rock.heldSea': 'sea water, held solid',
};
