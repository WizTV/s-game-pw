import { Injectable } from '@angular/core';
import { BOARD_LAYOUT, BOARD_SIZE } from '../constants/board-layout';
import { BoardCell } from '../models/game-state-model';
import { TileModel } from '../models/tile-model';
import { MoveWord } from '../models/move-model';

export interface PlacedTile {
  index: number;
  cell: BoardCell;
}

export interface ScoreResult {
  baseScore: number;
  wordScores: number[];
  totalScore: number;
}

export interface MoveScoreResult {
  words: MoveWord[];
  total: number;
  bingo: boolean;
}

const BINGO_BONUS = 50;
const RACK_SIZE = 7;

const rowOf = (index: number): number => Math.floor(index / BOARD_SIZE);
const colOf = (index: number): number => index % BOARD_SIZE;

@Injectable({ providedIn: 'root' })
export class ScoreService {
  // Calculate score for a single word
  calculateWordScore(placedTiles: PlacedTile[], newIndices = new Set(placedTiles.map(t => t.index))): ScoreResult {
    if (placedTiles.length === 0) {
      return { baseScore: 0, wordScores: [], totalScore: 0 };
    }

    let baseScore = 0;
    let wordMultiplier = 1;
    const wordScores: number[] = [];

    // First pass: letter scores with multipliers
    for (const tile of placedTiles) {
      if (!tile.cell) continue;

      const layoutType = newIndices.has(tile.index) ? BOARD_LAYOUT[tile.index] : 'NORMAL';
      let letterMultiplier = 1;

      switch (layoutType) {
        case 'LTT':
          letterMultiplier = 3;
          break;
        case 'LTD':
          letterMultiplier = 2;
          break;
      }

      const letterScore = tile.cell.points * letterMultiplier;
      baseScore += letterScore;

      if (layoutType === 'TWD') {
        wordMultiplier *= 3;
      } else if (layoutType === 'WLD' || layoutType === 'STAR') {
        wordMultiplier *= 2;
      }
    }

    // Apply word multiplier to base score
    let totalScore = baseScore * wordMultiplier;

    // Calculate individual word scores for display
    let runningScore = 0;
    for (let i = 0; i < placedTiles.length; i++) {
      const tile = placedTiles[i];
      if (!tile.cell) continue;

      const layoutType = newIndices.has(tile.index) ? BOARD_LAYOUT[tile.index] : 'NORMAL';
      let letterMultiplier = 1;

      switch (layoutType) {
        case 'LTT':
          letterMultiplier = 3;
          break;
        case 'LTD':
          letterMultiplier = 2;
          break;
      }

      runningScore += tile.cell.points * letterMultiplier;
      wordScores[i] = runningScore;
    }

    // Apply word multiplier to each score in wordScores
    if (wordMultiplier > 1) {
      for (let i = 0; i < wordScores.length; i++) {
        wordScores[i] *= wordMultiplier;
      }
    }

    return {
      baseScore,
      wordScores,
      totalScore,
    };
  }

  /**
   * Score a whole move: the main word (full run in the placed line,
   * including already-lying tiles) plus every newly formed crossing word.
   * `committed` must not contain the pending tiles.
   */
  calculateMoveScore(
    pending: { index: number; tile: TileModel }[],
    committed: BoardCell[],
  ): MoveScoreResult {
    const words: MoveWord[] = [];
    if (pending.length === 0) {
      return { words, total: 0, bingo: false };
    }

    const tileAt = (index: number): TileModel | null => {
      const placed = pending.find((p) => p.index === index);
      if (placed) return placed.tile;
      return committed[index];
    };

    const mainIsHorizontal = pending.every(
      (p) => rowOf(p.index) === rowOf(pending[0].index),
    );

    const newIndices = new Set(pending.map(p => p.index));
    const mainRun = this.buildRun(mainIsHorizontal, pending, tileAt);
    if (mainRun.length >= 2) words.push(this.toMoveWord(mainRun, newIndices));

    const seenLines = new Set<string>([
      mainIsHorizontal ? `r${rowOf(pending[0].index)}` : `c${colOf(pending[0].index)}`,
    ]);

    for (const p of pending) {
      const run = this.buildCrossingRun(p.index, mainIsHorizontal, tileAt);
      if (run.length < 2) continue;
      const lineKey = mainIsHorizontal
        ? `c${colOf(p.index)}`
        : `r${rowOf(p.index)}`;
      if (seenLines.has(lineKey)) continue;
      seenLines.add(lineKey);
      words.push(this.toMoveWord(run, newIndices));
    }

    const bingo = pending.length === RACK_SIZE;
    const total =
      words.reduce((sum, w) => sum + w.score, 0) +
      (bingo ? BINGO_BONUS : 0);

    return { words, total, bingo };
  }

  /**
   * Full contiguous run of tiles along the main line (row or column),
   * extending the pending tiles through already-committed tiles.
   */
  private buildRun(
    horizontal: boolean,
    pending: { index: number; tile: TileModel }[],
    tileAt: (index: number) => TileModel | null,
  ): { index: number; tile: TileModel }[] {
    const result: { index: number; tile: TileModel }[] = [];

    if (horizontal) {
      const row = rowOf(pending[0].index);
      let start = colOf(pending[0].index);
      let end = colOf(pending[0].index);
      for (const p of pending) {
        start = Math.min(start, colOf(p.index));
        end = Math.max(end, colOf(p.index));
      }
      while (start > 0 && tileAt(row * BOARD_SIZE + start - 1)) start--;
      while (end < BOARD_SIZE - 1 && tileAt(row * BOARD_SIZE + end + 1)) end++;
      for (let col = start; col <= end; col++) {
        const index = row * BOARD_SIZE + col;
        const tile = tileAt(index)!;
        result.push({ index, tile });
      }
      return result;
    }

    const col = colOf(pending[0].index);
    let start = rowOf(pending[0].index);
    let end = rowOf(pending[0].index);
    for (const p of pending) {
      start = Math.min(start, rowOf(p.index));
      end = Math.max(end, rowOf(p.index));
    }
    while (start > 0 && tileAt((start - 1) * BOARD_SIZE + col)) start--;
    while (end < BOARD_SIZE - 1 && tileAt((end + 1) * BOARD_SIZE + col)) end++;
    for (let row = start; row <= end; row++) {
      const index = row * BOARD_SIZE + col;
      const tile = tileAt(index)!;
      result.push({ index, tile });
    }
    return result;
  }

  /**
   * Contiguous run in the direction perpendicular to the main word,
   * through the given pending tile.
   */
  private buildCrossingRun(
    index: number,
    mainIsHorizontal: boolean,
    tileAt: (index: number) => TileModel | null,
  ): { index: number; tile: TileModel }[] {
    const result: { index: number; tile: TileModel }[] = [];

    if (mainIsHorizontal) {
      const col = colOf(index);
      let up = rowOf(index);
      let down = rowOf(index);
      while (up > 0 && tileAt((up - 1) * BOARD_SIZE + col)) up--;
      while (down < BOARD_SIZE - 1 && tileAt((down + 1) * BOARD_SIZE + col)) down++;
      for (let row = up; row <= down; row++) {
        const i = row * BOARD_SIZE + col;
        const tile = tileAt(i)!;
        result.push({ index: i, tile });
      }
      return result;
    }

    const row = rowOf(index);
    let left = colOf(index);
    let right = colOf(index);
    while (left > 0 && tileAt(row * BOARD_SIZE + left - 1)) left--;
    while (right < BOARD_SIZE - 1 && tileAt(row * BOARD_SIZE + right + 1)) right++;
    for (let col = left; col <= right; col++) {
      const i = row * BOARD_SIZE + col;
      const tile = tileAt(i)!;
      result.push({ index: i, tile });
    }
    return result;
  }

  private toMoveWord(run: { index: number; tile: TileModel }[], newIndices: Set<number>): MoveWord {
    const text = run.map((r) => r.tile.letter || '·').join('');
    const score = this.calculateWordScore(
      run.map((r) => ({ index: r.index, cell: r.tile })),
      newIndices,
    ).totalScore;
    return { text, score };
  }

  /**
   * Get the letter multiplier for a given board index.
   */
  getLetterMultiplier(index: number): number {
    const layoutType = BOARD_LAYOUT[index];
    switch (layoutType) {
      case 'LTT':
        return 3;
      case 'LTD':
        return 2;
      default:
        return 1;
    }
  }

  /**
   * Get the display text for a given board index.
   */
  getLayoutDisplayText(index: number): string {
    const layoutType = BOARD_LAYOUT[index];
    switch (layoutType) {
      case 'LTT':
        return '3L';
      case 'LTD':
        return '2L';
      case 'TWD':
        return '3W';
      case 'WLD':
        return '2W';
      case 'STAR':
        return '★';
      default:
        return '';
    }
  }

  /**
   * Get the word multiplier for a given board index.
   */
  getWordMultiplier(index: number): number {
    const layoutType = BOARD_LAYOUT[index];
    switch (layoutType) {
      case 'TWD':
        return 3;
      case 'WLD':
      case 'STAR':
        return 2;
      default:
        return 1;
    }
  }
}
