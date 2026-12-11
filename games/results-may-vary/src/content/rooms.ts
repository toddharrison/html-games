// The room kinds of the starting base (SPEC 6.2, 6.8). A room is a named stretch of open cells; what it holds
// is its fixtures (content/fixtures.ts).

export const ROOM_KINDS = ['lab', 'quarters', 'chamber', 'stores', 'vats', 'power', 'pen', 'hatch', 'passage', 'dock'] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];
