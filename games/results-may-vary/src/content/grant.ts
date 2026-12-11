// The grant application's reviewers (SPEC 4.4, 15.3): their titles, fields, and the tables their comments come from.
// sim/grant.ts rolls them on the `grant` stream. Text: `papers.title.<id>`, `papers.field.<id>`,
// `papers.reviewer1.<id>`, `papers.reviewer2.<method>`, `papers.reviewer3.<id>`.

/** How a reviewer is addressed. */
export const TITLES = ['professor', 'doctor'] as const;
export type TitleId = (typeof TITLES)[number];

/** The academy's fields. A reviewer signs with one; Reviewer 2's is the applicant's own. */
export const FIELDS = ['zoology', 'comparativeAnatomy', 'physics', 'biochemistry', 'mineralogy', 'physiology', 'naturalPhilosophy', 'statistics'] as const;
export type FieldId = (typeof FIELDS)[number];

/**
 * PLACEHOLDER (until the form's Discipline field, SPEC 4.4 field 2): the applicant's discipline is the one printed
 * first, Zoology, and so Reviewer 2's field.
 */
export const APPLICANT_FIELD: FieldId = 'zoology';

/** Reviewer 1 reads the methods (made from the discipline and the plot; no plot yet, so a short table). */
export const REVIEWER1 = ['components', 'steps', 'island'] as const;

/** Reviewer 2's method: the seven of SPEC 15.2. Its comment hints at the method without naming it. */
export const METHODS = ['infiltrator', 'brawler', 'inventor', 'squad', 'hunter', 'reporter', 'activist'] as const;
export type MethodId = (typeof METHODS)[number];

/** Reviewer 3 writes one line. */
export const REVIEWER3 = ['no', 'nothingToAdd', 'twice', 'colleagues'] as const;
