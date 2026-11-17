import { BoardCell } from './game-state-model';
import { HistoryEntry } from './move-model';
import { TileModel } from './tile-model';

export type GameMode = 'local' | 'bot' | 'online';
export interface GameAccess {
  code: string;
  token: string;
}

export interface GameView {
  code: string;
  mode: GameMode;
  version: number;
  names: [string, string];
  board: BoardCell[];
  rack: TileModel[];
  rackCounts: [number, number];
  bagCount: number;
  currentPlayer: 1 | 2;
  yourPlayer: 1 | 2;
  scores: [number, number];
  waiting: boolean;
  isGameOver: boolean;
  winner: 1 | 2 | null;
  endReason: string;
  deductions: [number, number];
  history: HistoryEntry[];
}
