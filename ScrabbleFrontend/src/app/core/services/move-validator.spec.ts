import { validateMove } from './move-validator';
import { BoardCell } from '../models/game-state-model';
import { TileModel } from '../models/tile-model';

const tile = (letter = 'A'): TileModel => ({
    id: `tile-${letter}`,
    letter,
    points: 1,
    color: '#fff',
});

const emptyBoard = (): BoardCell[] => new Array(225).fill(null);

describe('validateMove', () => {
    it('rejects an empty move', () => {
        expect(validateMove([], emptyBoard())).toEqual({
            valid: false,
            reason: 'EMPTY_MOVE',
        });
    });

    it('requires the star square on the first move', () => {
        expect(validateMove([112], emptyBoard())).toEqual({ valid: false, reason: 'TOO_SHORT' });
        expect(validateMove([111], emptyBoard())).toEqual({
            valid: false,
            reason: 'NO_STAR',
        });
        expect(validateMove([111, 112], emptyBoard())).toEqual({ valid: true });
        expect(validateMove([60, 61], emptyBoard())).toEqual({
            valid: false,
            reason: 'NO_STAR',
        });
    });

    it('requires tiles to lie in a single row or a single column', () => {
        const board = emptyBoard();
        board[112] = tile();
        // 111, 112 (row 7) plus 127 (row 8, col 7) — an L shape
        expect(validateMove([111, 113, 127], board)).toEqual({
            valid: false,
            reason: 'SPLIT_LINE',
        });
    });

    it('rejects gaps in the placed line', () => {
        const board = emptyBoard();
        board[112] = tile();
        // 111 and 114 with the empty cell 113 in between
        expect(validateMove([111, 114], board)).toEqual({
            valid: false,
            reason: 'HAS_GAP',
        });
        // vertical gap: rows 6 and 9 of col 7 (row 8 empty)
        expect(validateMove([97, 142], board)).toEqual({
            valid: false,
            reason: 'HAS_GAP',
        });
    });

    it('allows a gap filled by an already committed tile', () => {
        const board = emptyBoard();
        board[112] = tile(); // committed star tile between the two new tiles
        expect(validateMove([97, 127], board)).toEqual({ valid: true });
    });

    it('requires adjacency to an existing word after the first move', () => {
        const board = emptyBoard();
        board[112] = tile();
        expect(validateMove([111], board)).toEqual({ valid: true });
        expect(validateMove([60], board)).toEqual({
            valid: false,
            reason: 'NO_ADJACENCY',
        });
    });

    it('does not treat diagonal or wrapped neighbors as adjacent', () => {
        const board = emptyBoard();
        board[112] = tile(); // keeps the board non-empty
        // 14 is (row 0, col 14); 15 is (row 1, col 0) — wrapped "neighbor"
        board[15] = tile();
        expect(validateMove([14], board)).toEqual({
            valid: false,
            reason: 'NO_ADJACENCY',
        });
    });

    it('rejects duplicate, occupied and out-of-range placements', () => {
        const board = emptyBoard();
        board[112] = tile();
        for (const indices of [[111, 111], [112], [-1], [225], [1.5]]) {
            expect(validateMove(indices, board)).toEqual({ valid: false, reason: 'INVALID_PLACEMENT' });
        }
    });
});
