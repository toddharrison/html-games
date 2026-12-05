// Naming (SPEC 5.6): the families a sector's cultures are drawn from, each a syllable table for people and
// places, and the templates and word lists for systems, governments, organisations, and ships. Every
// generated name is checked against the deny list (content/deny.ts) and re-rolled if it trips it.
// SPEC 3 applies to every syllable and word here.

export interface NamingFamily {
  /** What the sector calls a culture of this family, before any drift: '{root}' is filled from its places. */
  givenStart: string[];
  givenEnd: string[];
  familyStart: string[];
  familyEnd: string[];
  placeStart: string[];
  placeEnd: string[];
  /** Words a settlement's name may take after its root ('Haddon Quay'). */
  placeWords: string[];
  /** Vowel shifts a daughter culture may pick up as it drifts (SPEC 5.2.2). */
  shifts: [string, string][];
}

export const FAMILIES: NamingFamily[] = [
  {
    // Plain and old-fashioned: Haddon Quay, Mabel Ashford.
    givenStart: ['Ab', 'Ad', 'Al', 'Bar', 'Bel', 'Cal', 'Cor', 'Dor', 'Ed', 'El', 'Fen', 'Gar', 'Hal', 'Hol', 'Jem', 'Kit', 'Lor', 'Mab', 'Mar', 'Ned', 'Nor', 'Od', 'Rob', 'Ros', 'Sil', 'Tob', 'Wen', 'Wil', 'Hes', 'Clem'],
    givenEnd: ['', 'a', 'el', 'ie', 'en', 'in', 'on', 'as', 'is', 'ett', 'ard', 'ric', 'wyn', 'ly', 'ter', 'ine'],
    familyStart: ['Ash', 'Black', 'Brook', 'Coll', 'Croft', 'Dun', 'Fair', 'Fletch', 'Hadd', 'Hale', 'Hart', 'Holl', 'Kemp', 'Lang', 'Mill', 'Pell', 'Rad', 'Shaw', 'Stan', 'Thorn', 'Tull', 'Ward', 'Webb', 'Whit', 'Wood', 'Gale'],
    familyEnd: ['er', 'on', 'ley', 'by', 'ford', 'wick', 'well', 'more', 'ham', 'den', 'ridge', 'field', 'son', 'cott'],
    placeStart: ['Ash', 'Brack', 'Elder', 'Gull', 'Hadd', 'Hearth', 'Kettle', 'Lantern', 'Marrow', 'Salt', 'Tally', 'Thorn', 'Hale', 'Wold', 'Fen', 'Cinder', 'Barrow'],
    placeEnd: ['', 'on', 'ton', 'ham', 'by', 'field', 'mere', 'stead', 'wick', 'ford', 'holm', 'gate', 'combe'],
    placeWords: ['Quay', 'Rest', 'Landing', 'Reach', 'Hollow', 'Cross', 'Hold', 'Point', 'Well', 'Deep', 'Moorings'],
    shifts: [['a', 'e'], ['o', 'u'], ['i', 'y'], ['ford', 'forth'], ['ley', 'lee']],
  },
  {
    // Southern and rolling: Varenta, Ilena Castello.
    givenStart: ['Al', 'Be', 'Ca', 'Da', 'Este', 'Fa', 'Gi', 'Ili', 'Lu', 'Ma', 'Ne', 'Ori', 'Pa', 'Re', 'Sa', 'Te', 'Va', 'Vi', 'Ze', 'Ro', 'Ce', 'Lo'],
    givenEnd: ['ra', 'na', 'no', 'lo', 'ria', 'dro', 'sio', 'mo', 'ta', 'ce', 'vio', 'lia', 'nzo', 'ena', 'ino'],
    familyStart: ['Bar', 'Cal', 'Del', 'Fon', 'Gar', 'Lor', 'Mar', 'Mon', 'Ost', 'Pal', 'Ren', 'Sal', 'Tor', 'Val', 'Ver', 'Cas', 'Ruz'],
    familyEnd: ['eda', 'ini', 'ano', 'etti', 'ero', 'ales', 'uzzi', 'enta', 'osa', 'avia', 'ello', 'ante'],
    placeStart: ['Alta', 'Bel', 'Cas', 'Dor', 'Fio', 'Lun', 'Mar', 'Nov', 'Ost', 'Ros', 'San', 'Ter', 'Val', 'Ver', 'Cor'],
    placeEnd: ['a', 'ia', 'ena', 'ara', 'ino', 'ona', 'ella', 'etta', 'enza', 'ano'],
    placeWords: ['Landing', 'Station', 'Harbour', 'Heights', 'Crossing'],
    shifts: [['o', 'u'], ['e', 'i'], ['ll', 'l'], ['ia', 'ea']],
  },
  {
    // Eastern and hard: Krasnovo, Mira Sokolova.
    givenStart: ['Bo', 'Dra', 'Ili', 'Ka', 'Lu', 'Mi', 'Ni', 'Ol', 'Ra', 'Sta', 'Ve', 'Vla', 'Yev', 'Zo', 'Ta', 'Ri', 'Ksa'],
    givenEnd: ['dan', 'na', 'ko', 'sha', 'mir', 'slav', 'ya', 'ra', 'vik', 'nka', 'lo', 'gor', 'sa'],
    familyStart: ['Bel', 'Dra', 'Gor', 'Kov', 'Lis', 'Mal', 'Nov', 'Orl', 'Pet', 'Rad', 'Sok', 'Vor', 'Zel', 'Kras', 'Stry'],
    familyEnd: ['ov', 'ova', 'enko', 'ich', 'ak', 'ski', 'in', 'ets', 'ar', 'ev'],
    placeStart: ['Bel', 'Dra', 'Gor', 'Kras', 'Lis', 'Nov', 'Ost', 'Rud', 'Sev', 'Vor', 'Zar', 'Kov', 'Mir'],
    placeEnd: ['grad', 'ovo', 'ets', 'ava', 'insk', 'ik', 'ana', 'ost', 'ice'],
    placeWords: ['Station', 'Works', 'Gate', 'Yards'],
    shifts: [['o', 'a'], ['v', 'w'], ['ch', 'k'], ['e', 'ie']],
  },
  {
    // Northern and plain-spoken: Stavheim, Sigrid Lundvik.
    givenStart: ['Al', 'Bjor', 'Ein', 'Fro', 'Gud', 'Hal', 'Ing', 'Kar', 'Lei', 'Rag', 'Sig', 'Sol', 'Tor', 'Ulf', 'Ves', 'As', 'Ey'],
    givenEnd: ['a', 'e', 'rid', 'vald', 'dis', 'mund', 'ny', 'run', 'ar', 'hild', 'geir', 'vor'],
    familyStart: ['Ar', 'Berg', 'Dahl', 'Ek', 'Fjel', 'Hag', 'Holm', 'Lund', 'Nor', 'Strand', 'Sund', 'Vik', 'Ask', 'Brand'],
    familyEnd: ['sen', 'strom', 'berg', 'lund', 'vik', 'dal', 'gard', 'ness', 'by'],
    placeStart: ['Ask', 'Fjel', 'Grim', 'Hval', 'Kalt', 'Nor', 'Sol', 'Stav', 'Tind', 'Vard', 'Eid', 'Hrim'],
    placeEnd: ['heim', 'vik', 'dal', 'ness', 'havn', 'stad', 'berg', 'oy'],
    placeWords: ['Haven', 'Hold', 'Watch', 'Deeps'],
    shifts: [['a', 'aa'], ['o', 'u'], ['vik', 'wick'], ['heim', 'ham']],
  },
  {
    // Island and open-voweled: Kailani, Malu Nohea.
    givenStart: ['A', 'Ka', 'Ke', 'Ma', 'Mo', 'Na', 'Ni', 'Pa', 'Ta', 'Te', 'Wa', 'Ha', 'Lo', 'Ia', 'Ri'],
    givenEnd: ['ni', 'na', 'lei', 'ko', 'ana', 'ru', 'mi', 'hi', 'la', 'wa', 'tu', 'ika'],
    familyStart: ['Aka', 'Hane', 'Kaio', 'Malu', 'Nohe', 'Pua', 'Tane', 'Wai', 'Lono', 'Ika'],
    familyEnd: ['ka', 'lani', 'mana', 'nui', 'hoa', 'loa', 'kai', 'ri'],
    placeStart: ['Ahu', 'Hale', 'Kai', 'Lani', 'Mau', 'Nalu', 'Wai', 'Moa', 'Tao', 'Koa'],
    placeEnd: ['nui', 'lua', 'ka', 'hiki', 'mano', 'wai', 'roa'],
    placeWords: ['Landing', 'Reef', 'Haven', 'Shoals'],
    shifts: [['a', 'e'], ['k', 't'], ['w', 'v'], ['i', 'e']],
  },
];

/** Systems are named by whoever charts them: after a place-root, or after the charter. */
export const SYSTEM_PATTERNS = ['{root}', '{root}', '{root}', "{family}'s Reach", "{family}'s Star", '{root} Drift'];

/** SPEC 5.10.4: a region, named by whoever first charts a lane across it ('{family}' theirs). */
export const REGION_PATTERNS: Record<string, readonly string[]> = {
  dark: ['The {root} Dark', "{family}'s Shadow", 'The {root} Murk'],
  emission: ['The {root} Glow', '{root} Nebula', "{family}'s Lantern"],
  reflection: ['The {root} Veil', "{family}'s Mirror", 'The {root} Haze'],
  cluster: ['The {root} Swarm', 'The {root} Cluster', "{family}'s Lights"],
  dust: ['The {root} Drifts', '{root} Dustway', "{family}'s Scour"],
  shell: ['The {root} Shell', "{family}'s Ring", 'The {root} Burst'],
  planetary: ['The {root} Eye', "{family}'s Smoke"],
  field: ['The {root} Hum', "{family}'s Static", 'The {root} Field'],
};

/** Places: settlements and stations (SPEC 5.4). '{founder}' is the founder's family name. */
export const PLACE_PATTERNS = {
  settlement: ['{root}', '{root}', '{root} {word}', "{founder}'s {word}", 'New {parent}'],
  hub: ['{root} Exchange', '{root} Crossing', '{system} Market'],
  depot: ['{root} Depot', '{system} Fuel Station', '{root} Tanks'],
  customs: ['{system} Customs Post', '{root} Post', 'The {system} Gate'],
  yard: ['{founder} Yards', '{root} Yards', '{system} Slipways'],
  platform: ['{root} Platform', '{system} Diggings', '{root} Rig'],
  haven: ['{root}', "{founder}'s Hole", 'The {word} Rock'],
};

/** Governments by kind (SPEC 5.3). Never a bare faction word (SPEC 3.3). */
export const POLITY_PATTERNS: Record<string, string[]> = {
  federation: ['the {root} Federation', 'the Federated Worlds of {root}', 'the {root} Union of Settlements'],
  league: ['the {root} League of Free Ports', 'the Free Ports of {root}', 'the {root} Compact'],
  charter: ['the {company} Charter', 'the {company} Territory', 'the {root} Concession', 'the {company} Charter of {root}', 'the {root} Company Lands'],
  junta: ['the {root} Directorate', 'the Military Council of {root}', 'the {root} Authority'],
  congregation: ['the {root} Congregation', 'the Covenant of {root}', 'the Gathered of {root}'],
  house: ['the Domain of House {family}', 'the {family} Holding', 'the Seat of House {family}'],
  commune: ['the {root} Commune', 'the Common Assembly of {root}', 'the {root} Cooperative'],
  protectorate: ['the {root} Protectorate', 'the Mandate of {root}'],
};

/** Organisations by kind (SPEC 5.2.2). */
export const ORG_PATTERNS: Record<string, string[]> = {
  mining: ['the {root} Mining Company', '{family} and {family2} Extraction', '{family} Mineral'],
  shipping: ['{family} Shipping', 'the {root} Carrying Company', '{family} and Daughters'],
  yards: ['{family} Yards', 'the {root} Shipbuilding Company'],
  trading: ['{family} and {family2}', 'the {root} Trading Company', '{family} Provisions'],
  lender: ['{family} Savings and Loan', 'the {root} Mutual Bank', '{family} Credit House', 'the {root} Building Society'],
  congregation: ['the Church of the {virtue}', 'the {virtue} Fellowship', 'the Meeting of the {virtue}'],
  house: ['House {family}'],
  union: ["the {root} Dockers' Union", "the Miners' Brotherhood of {root}", 'the {root} Hands'],
  band: ['the {colour} {crew}', "{given}'s {crew}", 'the {root} {crew}'],
};

export const VIRTUES = ['Patient Light', 'Still Water', 'Open Hand', 'Long Road', 'Plain Word', 'Sober Watch', 'Kept Promise', 'Quiet Hour', 'Clean Slate', 'Second Dawn'];
export const BAND_COLOURS = ['Red', 'Grey', 'Black-Flag', 'Rust', 'Ashen', 'Lamp', 'Bone', 'Copper'];
export const BAND_CREWS = ['Crew', 'Tally', 'Company', 'Lot', 'Boys', 'Brigade', 'Cousins', 'Hands'];

/** Ships of note (SPEC 5.6): merchant names from two words, navy names from one, colony ships by hope. */
export const SHIP_WORDS = {
  adjective: ['Patient', 'Second', 'Good', 'Hard', 'Long', 'Fair', 'Steady', 'Lucky', 'Honest', 'Stubborn', 'Quiet', 'Late', 'Plain', 'Old', 'Dutiful', 'Restless', 'Thrifty', 'Faithful', 'Distant', 'Modest', 'Willing', 'Sober', 'Merry', 'Iron', 'Little', 'Last', 'Grey', 'Golden', 'Brass', 'Common'],
  noun: ['Mule', 'Wind', 'Intent', 'Bargain', 'Odds', 'Weather', 'Hand', 'Hope', 'Promise', 'Lady', 'Penny', 'Mercy', 'Errand', 'Haul', 'Ox', 'Goose', 'Lantern', 'Anchor', 'Harvest', 'Margin', 'Ledger', 'Furrow', 'Compass', 'Shilling', 'Heron', 'Thrush', 'Plough', 'Tally', 'Kettle', 'Bucket'],
  navy: ['Resolute', 'Vigilant', 'Steadfast', 'Warden', 'Sentinel', 'Constant', 'Dauntless', 'Tenacious', 'Rampart', 'Bulwark', 'Arbiter', 'Reckoner', 'Herald', 'Lancer', 'Pike', 'Halberd', 'Bastion', 'Retort', 'Rebuke', 'Answer'],
  colony: ['Providence', 'Far Shore', 'First Light', 'Long Way', 'Covenant', 'Good Ground', 'Patience', 'Plenty', 'Endeavour', 'Fair Promise'],
};

/** How many naming cultures a sector starts with (SPEC 5.6). */
export const CULTURES_PER_SECTOR = [2, 3] as const;
