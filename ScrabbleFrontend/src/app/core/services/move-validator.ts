import { BoardCell } from '../models/game-state-model';
import { MoveRejectReason } from '../models/move-model';
import { BOARD_SIZE, STAR_INDEX } from '../constants/board-layout';

export type ValidationResult =
    | { valid: true }
    | { valid: false; reason: MoveRejectReason };

const rowIndex = (index: number): number => Math.floor(index / BOARD_SIZE);
const colIndex = (index: number): number => index % BOARD_SIZE;

const NEIGHBOR_OFFSETS = [1, -1, BOARD_SIZE, -BOARD_SIZE];

export function validateMove(
    pendingIndices: number[],
    committed: BoardCell[],
): ValidationResult {
    if (pendingIndices.length === 0) {
        return { valid: false, reason: 'EMPTY_MOVE' };
    }
    if (new Set(pendingIndices).size !== pendingIndices.length ||
        pendingIndices.some(i => !Number.isInteger(i) || i < 0 || i >= 225 || committed[i] !== null)) {
        return { valid: false, reason: 'INVALID_PLACEMENT' };
    }

    const rows = new Set(pendingIndices.map(rowIndex));
    const cols = new Set(pendingIndices.map(colIndex));

    const isSingleRow = rows.size === 1;
    const isSingleCol = cols.size === 1;
    if (!isSingleRow && !isSingleCol) {
        return { valid: false, reason: 'SPLIT_LINE' };
    }

    // Every cell between the first and last pending tile must be occupied —
    // either by this move or by an already-committed tile (extending both
    // ends of an existing word is legal).
    const step = isSingleRow ? 1 : BOARD_SIZE;
    const pendingSet = new Set(pendingIndices);
    const min = Math.min(...pendingIndices);
    const max = Math.max(...pendingIndices);
    for (let i = min; i <= max; i += step) {
        const occupied = pendingSet.has(i) || committed[i] !== null;
        if (!occupied) {
            return { valid: false, reason: 'HAS_GAP' };
        }
    }

    const boardIsEmpty = committed.every((cell) => cell === null);

    if (boardIsEmpty) {
        if (!pendingIndices.includes(STAR_INDEX)) return { valid: false, reason: 'NO_STAR' };
        return pendingIndices.length >= 2 ? { valid: true } : { valid: false, reason: 'TOO_SHORT' };
    }

    const touchesExisting = pendingIndices.some((index) =>
        NEIGHBOR_OFFSETS.some((offset) => {
            const neighbor = index + offset;
            if (neighbor < 0 || neighbor >= committed.length) return false;
            // Prevent wrapping around row edges (e.g. index 14 + 1 = 15 is col 0 of next row)
            if (offset === 1 && colIndex(index) === BOARD_SIZE - 1) return false;
            if (offset === -1 && colIndex(index) === 0) return false;
            return committed[neighbor] !== null;
        }),
    );

    return touchesExisting
        ? { valid: true }
        : { valid: false, reason: 'NO_ADJACENCY' };
}
