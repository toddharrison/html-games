// Goods and industries (SPEC 6.1, 6.2). M1a uses them to found industries where there is a reason, to
// write law tables over every good, and to check that every good is made and wanted somewhere (SPEC 5.7).
// The daily economy that moves them is M1b.

export type IndustryKind =
  | 'farm' | 'ranch' | 'iceWorks' | 'mine' | 'refinery' | 'foundry' | 'factory' | 'laboratory' | 'mill' | 'distillery' | 'shipyard';

export const GOODS = [
  'grain', 'livestock', 'rations',
  'ice', 'ore', 'fuel', 'chemicals',
  'metals', 'machinery', 'electronics', 'textiles', 'shipParts',
  'medicine', 'liquor', 'luxuries', 'arms', 'narcotics',
] as const;
export type Good = (typeof GOODS)[number];

export interface IndustryData {
  makes: Good[];
  uses: Good[];
  /** What it needs where it stands: a resource on its body, or people enough. */
  needs: 'arable' | 'ore' | 'ice' | 'gas' | 'people';
  /** People a place must have before it opens this (for 'people' industries). (tuning) */
  minPop: number;
}

export const INDUSTRIES: Record<IndustryKind, IndustryData> = {
  farm: { makes: ['grain'], uses: ['chemicals'], needs: 'arable', minPop: 0 },
  ranch: { makes: ['livestock'], uses: ['grain'], needs: 'arable', minPop: 1500 },
  iceWorks: { makes: ['ice'], uses: ['machinery'], needs: 'ice', minPop: 0 },
  mine: { makes: ['ore'], uses: ['machinery'], needs: 'ore', minPop: 0 },
  refinery: { makes: ['fuel', 'chemicals'], uses: [], needs: 'gas', minPop: 0 },
  foundry: { makes: ['metals', 'arms'], uses: ['ore', 'fuel'], needs: 'people', minPop: 3000 },
  factory: { makes: ['machinery', 'electronics', 'luxuries'], uses: ['metals', 'chemicals'], needs: 'people', minPop: 8000 },
  laboratory: { makes: ['medicine', 'narcotics', 'chemicals'], uses: ['chemicals', 'ice'], needs: 'people', minPop: 6000 },
  mill: { makes: ['textiles', 'rations'], uses: ['grain', 'livestock'], needs: 'people', minPop: 2500 },
  distillery: { makes: ['liquor'], uses: ['grain', 'ice'], needs: 'people', minPop: 1200 },
  shipyard: { makes: ['shipParts'], uses: ['metals', 'machinery', 'electronics'], needs: 'people', minPop: 4000 },
};

/** The order industries are considered in, so nothing depends on object key order. */
export const INDUSTRY_ORDER: IndustryKind[] = [
  'farm', 'ranch', 'iceWorks', 'mine', 'refinery', 'foundry', 'mill', 'distillery', 'laboratory', 'factory', 'shipyard',
];

/** What every population uses, whatever its industries (SPEC 6.2). Stations and hard ground need ice. */
export const POPULATION_USES: Good[] = ['grain', 'rations', 'textiles', 'medicine', 'liquor', 'luxuries', 'narcotics', 'fuel', 'shipParts'];
export const HARD_GROUND_USES: Good[] = ['ice', 'livestock'];
