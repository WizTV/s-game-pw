import { Injectable, signal, computed, inject, DestroyRef } from '@angular/core';
import { BoardCell } from '../models/game-state-model';
import { PendingPlacement } from '../models/move-model';
import { GameAccess, GameMode, GameView } from '../models/game-api-model';
import { ScoreService } from './score-service';
import { validateMove } from './move-validator';

export type Player = 1 | 2;
const STORAGE_KEY = 'polskie-scrabble-session';
const EMPTY_BOARD: BoardCell[] = new Array(225).fill(null);
export const POLISH_ALPHABET = 'AĄBCĆDEĘFGHIJKLŁMNŃOÓPRSŚTUWYZŹŻ';

class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly scoreService = inject(ScoreService);
  private readonly state = signal<GameView | null>(null);
  private readonly access = signal<GameAccess | null>(null);
  private readonly selectedIdsSignal = signal<Set<string>>(new Set());
  private readonly pendingSignal = signal<PendingPlacement[]>([]);
  private readonly notice = signal('');
  private readonly connectionError = signal('');
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;

  readonly busy = signal(false);
  readonly handover = signal(false);
  readonly blankChoice = signal<{ index: number; tileId: string } | null>(null);
  readonly game = this.state.asReadonly();
  readonly hasSession = computed(() => this.access() !== null);
  readonly selectedIds = this.selectedIdsSignal.asReadonly();
  readonly pending = this.pendingSignal.asReadonly();
  readonly currentPlayer = computed<Player>(() => this.state()?.currentPlayer ?? 1);
  readonly names = computed(() => this.state()?.names ?? ['Gracz 1', 'Gracz 2']);
  readonly scores = computed(() => this.state()?.scores ?? [0, 0]);
  readonly history = computed(() => this.state()?.history ?? []);
  readonly lastMove = computed(() => this.history().find(h => h.type === 'play') ?? null);
  readonly bagCount = computed(() => this.state()?.bagCount ?? 0);
  readonly isGameOver = computed(() => this.state()?.isGameOver ?? false);
  readonly hasPending = computed(() => this.pending().length > 0);
  readonly pendingIndices = computed(() => new Set(this.pending().map(p => p.index)));
  readonly rack = computed(() => {
    const pending = new Set(this.pending().map(p => p.tileId));
    return (this.state()?.rack ?? []).filter(t => !pending.has(t.id));
  });
  readonly board = computed(() => {
    const board = [...(this.state()?.board ?? EMPTY_BOARD)];
    for (const p of this.pending()) {
      const tile = this.state()?.rack.find(t => t.id === p.tileId);
      if (tile) board[p.index] = p.letter ? { ...tile, letter: p.letter } : tile;
    }
    return board;
  });
  readonly canPlay = computed(() => {
    const game = this.state();
    return !!game && this.access()?.code === game.code && !game.waiting && !game.isGameOver && !this.busy() &&
      !this.handover() && (game.mode === 'local' || game.currentPlayer === game.yourPlayer);
  });
  readonly canExchange = computed(() => this.canPlay() && this.selectedIds().size > 0 &&
    this.bagCount() >= 7 && !this.hasPending());
  readonly preview = computed(() => {
    const committed = this.state()?.board ?? EMPTY_BOARD;
    if (!validateMove(this.pending().map(p => p.index), committed).valid) return null;
    const board = this.board();
    return this.scoreService.calculateMoveScore(
      this.pending().map(p => ({ index: p.index, tile: board[p.index]! })), committed);
  });
  readonly message = computed(() => {
    if (this.connectionError()) return this.connectionError();
    if (this.notice()) return this.notice();
    const game = this.state();
    if (!game) return 'Wybierz tryb i rozpocznij partię.';
    if (game.isGameOver) return this.getWinnerText();
    if (game.waiting) return 'Czekamy na drugiego gracza. Przekaż mu kod pokoju.';
    if (this.busy()) return game.mode === 'bot' ? 'Sprawdzanie ruchu i tura komputera…' : 'Zapisywanie ruchu…';
    if (game.mode === 'online' && game.currentPlayer !== game.yourPlayer) return 'Tura przeciwnika.';
    return `${game.names[game.currentPlayer - 1]}: ${game.history.length ? 'Twój ruch.' : 'ułóż pierwsze słowo przez gwiazdkę.'}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      this.stopPolling();
    });
  }

  async restoreSession(): Promise<void> {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const value: unknown = JSON.parse(saved);
      if (!value || typeof value !== 'object' || !('code' in value) || !('token' in value) ||
          typeof value.code !== 'string' || typeof value.token !== 'string') {
        throw new ApiError('Zapis sesji jest nieprawidłowy. Rozpocznij nową partię.', 400);
      }
      this.access.set({ code: value.code, token: value.token });
      await this.refresh();
      if (this.state()?.mode === 'local' && !this.isGameOver()) this.handover.set(true);
    } catch (error) {
      this.showError(error);
      sessionStorage.removeItem(STORAGE_KEY);
    }
  }

  async startGame(mode: GameMode, name: string, roomCode = ''): Promise<boolean> {
    if (this.busy()) return false;
    this.stopPolling();
    const generation = ++this.generation;
    this.busy.set(true);
    this.notice.set('');
    this.connectionError.set('');
    try {
      const joining = roomCode.trim().length > 0;
      const access = await this.request<GameAccess>(
        joining ? `/api/games/${encodeURIComponent(roomCode.trim().toUpperCase())}/join` : '/api/games',
        { method: 'POST', body: JSON.stringify(joining ? { name } : { mode, name }) });
      if (generation !== this.generation) return false;
      this.state.set(null);
      this.handover.set(false);
      this.resetDraft();
      this.access.set(access);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(access));
      const view = await this.load();
      if (generation !== this.generation) return false;
      this.apply(view);
      return true;
    } catch (error) {
      if (generation === this.generation) this.showError(error);
      return false;
    } finally {
      if (generation === this.generation) {
        this.busy.set(false);
        this.schedulePoll();
      }
    }
  }

  leaveGame(): void {
    this.generation++;
    this.stopPolling();
    this.state.set(null);
    this.access.set(null);
    this.resetDraft();
    this.handover.set(false);
    this.notice.set('');
    this.connectionError.set('');
    this.busy.set(false);
    sessionStorage.removeItem(STORAGE_KEY);
  }

  async refresh(): Promise<void> {
    if (!this.access() || this.busy()) return;
    const generation = this.generation;
    try {
      const view = await this.load();
      if (generation !== this.generation) return;
      this.connectionError.set('');
      this.apply(view);
    } catch (error) {
      if (generation === this.generation) {
        this.showError(error);
        if (error instanceof ApiError && [401, 404].includes(error.status)) {
          this.access.set(null);
          sessionStorage.removeItem(STORAGE_KEY);
        }
      }
    } finally {
      if (generation === this.generation) this.schedulePoll();
    }
  }

  toggleTileSelection(tileId: string): void {
    if (!this.canPlay() || !this.rack().some(t => t.id === tileId)) return;
    const selected = new Set(this.selectedIds());
    if (!selected.delete(tileId)) selected.add(tileId);
    this.selectedIdsSignal.set(selected);
  }

  clearSelection(): void { this.selectedIdsSignal.set(new Set()); }
  getSelectedTiles() { return this.rack().filter(t => this.selectedIds().has(t.id)); }

  placeTileOnCell(index: number, tileId: string, letter?: string): boolean {
    if (!this.canPlay() || !Number.isInteger(index) || index < 0 || index >= 225 || this.board()[index]) return false;
    const existing = this.pending().find(p => p.tileId === tileId);
    const tile = this.state()?.rack.find(t => t.id === tileId);
    if (!tile) return false;
    if (tile.points === 0 && !letter && !existing?.letter) {
      this.blankChoice.set({ index, tileId });
      return false;
    }
    const chosen = letter ?? existing?.letter;
    if (tile.points === 0 && (!chosen || chosen.length !== 1 || !POLISH_ALPHABET.includes(chosen))) return false;
    this.pendingSignal.set([
      ...this.pending().filter(p => p.tileId !== tileId),
      { index, tileId, ...(chosen ? { letter: chosen } : {}) },
    ]);
    const selected = new Set(this.selectedIds());
    selected.delete(tileId);
    this.selectedIdsSignal.set(selected);
    this.notice.set('');
    return true;
  }

  chooseBlank(letter: string): void {
    const choice = this.blankChoice();
    if (choice) this.placeTileOnCell(choice.index, choice.tileId, letter);
    this.blankChoice.set(null);
  }

  placeSelectedOnCell(index: number): boolean {
    const selected = this.getSelectedTiles();
    return selected.length > 0 && this.placeTileOnCell(index, selected[0].id);
  }

  returnTileFromBoard(index: number): void {
    if (this.canPlay()) this.pendingSignal.update(p => p.filter(t => t.index !== index));
  }

  returnPendingToRack(tileId: string): void {
    const placement = this.pending().find(p => p.tileId === tileId);
    if (placement) this.returnTileFromBoard(placement.index);
  }

  cancelMove(): void {
    if (!this.canPlay()) return;
    this.resetDraft();
    this.notice.set('');
  }

  shuffleRack(): void {
    if (!this.canPlay()) return;
    this.state.update(state => {
      if (!state) return state;
      const rack = [...state.rack];
      for (let i = rack.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rack[i], rack[j]] = [rack[j], rack[i]];
      }
      return { ...state, rack };
    });
  }

  confirmMove(): Promise<boolean> {
    return this.act('play', { placements: this.pending() });
  }
  exchangeSelected(): Promise<boolean> {
    if (this.hasPending()) return Promise.resolve(false);
    return this.act('exchange', { tileIds: [...this.selectedIds()] });
  }
  skipTurn(): Promise<boolean> {
    if (this.hasPending()) {
      this.notice.set('Najpierw potwierdź lub cofnij ruch.');
      return Promise.resolve(false);
    }
    return this.act('pass');
  }
  resign(): Promise<boolean> { return this.act('resign'); }

  getWinnerText(): string {
    const game = this.state();
    if (!game?.isGameOver) return '';
    return game.winner ? `Koniec gry! Wygrywa ${game.names[game.winner - 1]} (${game.scores.join(' : ')}).` :
      `Koniec gry! Remis (${game.scores.join(' : ')}).`;
  }

  private async act(type: string, payload: object = {}): Promise<boolean> {
    if (!this.canPlay()) return false;
    const access = this.access()!;
    const generation = this.generation;
    this.stopPolling();
    this.busy.set(true);
    this.notice.set('');
    try {
      const view = await this.request<GameView>(`/api/games/${access.code}/actions`, {
        method: 'POST',
        body: JSON.stringify({ type, version: this.state()!.version, ...payload }),
      });
      if (generation !== this.generation) return false;
      this.apply(view);
      this.connectionError.set('');
      this.handover.set(view.mode === 'local' && !view.isGameOver);
      return true;
    } catch (error) {
      if (generation === this.generation) this.showError(error);
      return false;
    } finally {
      if (generation === this.generation) {
        this.busy.set(false);
        this.schedulePoll();
      }
    }
  }

  private load(): Promise<GameView> {
    return this.request<GameView>(`/api/games/${this.access()!.code}`);
  }

  private async request<T>(url: string, options: RequestInit = {}): Promise<T> {
    const token = this.access()?.token;
    const response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      const data: { message?: string; title?: string } = response.headers.get('content-type')?.includes('json')
        ? await response.json() : {};
      throw new ApiError(data.message ?? data.title ?? `Błąd serwera (${response.status}). Spróbuj ponownie.`, response.status);
    }
    return response.json();
  }

  private apply(view: GameView): void {
    const previous = this.state();
    if (previous?.code === view.code && previous.version >= view.version) return;
    if (previous?.code !== view.code) this.handover.set(false);
    if (previous?.code === view.code && view.mode === 'local' &&
        previous.currentPlayer !== view.currentPlayer && !view.isGameOver) {
      this.handover.set(true);
    }
    if (this.state()?.version !== view.version || this.state()?.code !== view.code) this.resetDraft();
    this.state.set(view);
  }

  private resetDraft(): void {
    this.pendingSignal.set([]);
    this.clearSelection();
    this.blankChoice.set(null);
  }

  private showError(error: unknown): void {
    if (error instanceof ApiError) this.notice.set(error.message);
    else {
      console.error('Błąd połączenia z grą:', error);
      this.connectionError.set('Nie udało się połączyć z serwerem. Sprawdź połączenie i użyj „Odśwież stan”.');
    }
  }

  private stopPolling(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedulePoll(): void {
    this.stopPolling();
    if (this.access() && this.state()?.mode === 'online' && !this.isGameOver()) {
      this.timer = setTimeout(() => { void this.refresh(); }, 2000);
    }
  }
}
