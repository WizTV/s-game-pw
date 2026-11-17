export interface PendingPlacement {
    index: number;
    tileId: string;
    letter?: string;
}

export interface MoveWord {
    text: string;
    score: number;
}

export type MoveRejectReason =
    | 'EMPTY_MOVE'
    | 'SPLIT_LINE'
    | 'HAS_GAP'
    | 'NO_STAR'
    | 'NO_ADJACENCY'
    | 'INVALID_PLACEMENT'
    | 'TOO_SHORT';

export interface MoveResult {
    valid: boolean;
    reason?: MoveRejectReason;
    words?: MoveWord[];
    total?: number;
    bingo?: boolean;
}

export interface HistoryEntry {
    player: number;
    words: MoveWord[];
    bingo: boolean;
    type: 'play' | 'pass' | 'exchange' | 'resign';
    total: number;
}
