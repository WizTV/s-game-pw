import { TestBed } from '@angular/core/testing';
import { ScoreService } from './score-service';
import { TileModel } from '../models/tile-model';
import { BoardCell } from '../models/game-state-model';

const tile = (letter: string, points: number): TileModel => ({
    id: `tile-${letter}-${points}`,
    letter,
    points,
    color: '#fff',
});

const emptyBoard = (): BoardCell[] => new Array(225).fill(null);

describe('ScoreService', () => {
    let service: ScoreService;

    beforeEach(() => {
        TestBed.configureTestingModule({});
        service = TestBed.inject(ScoreService);
    });

    describe('calculateWordScore', () => {
        it('sums letter points on normal squares', () => {
            // Row 4, cols 6-8 (indices 66-68) — all NORMAL
            const result = service.calculateWordScore([
                { index: 66, cell: tile('S', 1) },
                { index: 67, cell: tile('W', 1) },
                { index: 68, cell: tile('A', 1) },
            ]);
            expect(result.totalScore).toBe(3);
        });

        it('applies letter multipliers', () => {
            // Index 3 is a Double Letter square
            const result = service.calculateWordScore([
                { index: 3, cell: tile('A', 1) },
            ]);
            expect(result.totalScore).toBe(2);
        });

        it('applies word multipliers to the whole word', () => {
            // Index 0 is a Triple Word square
            const result = service.calculateWordScore([
                { index: 0, cell: tile('A', 1) },
                { index: 1, cell: tile('B', 3) },
            ]);
            // (1 + 3) * 3 = 12
            expect(result.totalScore).toBe(12);
        });
    });

    describe('calculateMoveScore', () => {
        it('scores the main word and crossing words', () => {
            const committed = emptyBoard();
            committed[82] = tile('P', 2); // row 5, col 7
            committed[97] = tile('U', 3); // row 6, col 7
            committed[112] = tile('A', 1); // STAR, no multiplier
            const result = service.calculateMoveScore(
                [{ index: 67, tile: tile('S', 1) }], // row 4, col 7
                committed,
            );
            expect(result.words).toEqual([{ text: 'SPUA', score: 7 }]);
            expect(result.total).toBe(7);
            expect(result.bingo).toBe(false);
        });

        it('extends the main word through committed tiles', () => {
            const committed = emptyBoard();
            committed[66] = tile('K', 2); // row 4, col 6
            const result = service.calculateMoveScore(
                [
                    { index: 67, tile: tile('O', 1) },
                    { index: 68, tile: tile('T', 1) },
                ],
                committed,
            );
            expect(result.words).toEqual([{ text: 'KOT', score: 4 }]);
            expect(result.total).toBe(4);
        });

        it('extends both ends of an existing word at once', () => {
            const committed = emptyBoard();
            committed[111] = tile('K', 2); // row 7, col 6
            committed[113] = tile('T', 1); // row 7, col 8
            const result = service.calculateMoveScore(
                [
                    { index: 110, tile: tile('A', 1) }, // row 7, col 5
                    { index: 112, tile: tile('O', 1) }, // row 7, col 7 (STAR)
                    { index: 114, tile: tile('Y', 2) }, // row 7, col 9
                ],
                committed,
            );
            expect(result.words).toEqual([{ text: 'AKOTY', score: 14 }]);
            expect(result.total).toBe(14);
        });

        it('awards the bingo bonus for using all 7 rack tiles', () => {
            // Row 13, cols 2-8 (197-203); index 200 is a Triple Letter square
            const pending = [197, 198, 199, 200, 201, 202, 203].map(
                (index) => ({ index, tile: tile('A', 1) }),
            );
            const result = service.calculateMoveScore(pending, emptyBoard());
            expect(result.bingo).toBe(true);
            // 6 normal letters + 1 triple letter = 9, plus 50 for bingo
            expect(result.total).toBe(59);
        });

        it('returns zero for an empty move', () => {
            expect(service.calculateMoveScore([], emptyBoard())).toEqual({
                words: [],
                total: 0,
                bingo: false,
            });
        });

        it('does not reuse premiums on committed tiles', () => {
                const committed = emptyBoard();
                committed[0] = tile('K', 2);
                committed[1] = tile('O', 1);
                const result = service.calculateMoveScore([{ index: 2, tile: tile('T', 2) }], committed);
                expect(result.words).toEqual([{ text: 'KOT', score: 5 }]);
        });

        it('extends a vertical word without reading an empty preceding square', () => {
                const committed = emptyBoard();
                committed[97] = tile('K', 2);
                committed[112] = tile('O', 1);
                const result = service.calculateMoveScore([
                    { index: 127, tile: tile('T', 2) },
                    { index: 142, tile: tile('Y', 2) },
                ], committed);
                expect(result.words).toEqual([{ text: 'KOTY', score: 7 }]);
        });

        it('doubles the opening word at the star while a blank stays worth zero', () => {
                const result = service.calculateMoveScore([
                    { index: 111, tile: tile('K', 0) },
                    { index: 112, tile: tile('O', 1) },
                ], emptyBoard());
                expect(result.total).toBe(2);
        });
    });
});
