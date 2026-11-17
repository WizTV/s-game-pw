import { TestBed } from '@angular/core/testing';
import { GameService } from './game-service';
import { GameView } from '../models/game-api-model';

const view = (overrides: Partial<GameView> = {}): GameView => ({
  code: 'ABC234', mode: 'local', version: 0, names: ['Ala', 'Jan'],
  board: new Array(225).fill(null),
  rack: [
    { id: 'k', letter: 'K', points: 2, color: '#fff' },
    { id: 'o', letter: 'O', points: 1, color: '#fff' },
    { id: 'blank', letter: '', points: 0, color: '#fff' },
  ],
  rackCounts: [3, 7], bagCount: 86, currentPlayer: 1, yourPlayer: 1,
  scores: [0, 0], waiting: false, isGameOver: false, winner: null,
  endReason: '', deductions: [0, 0], history: [], ...overrides,
});
const response = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('GameService', () => {
  let service: GameService;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    sessionStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({});
    service = TestBed.inject(GameService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  async function start(state = view()) {
    fetchMock.mockResolvedValueOnce(response({ code: state.code, token: 'private-token' }));
    fetchMock.mockResolvedValueOnce(response(state));
    await service.startGame(state.mode, 'Ala');
  }

  it('creates a game and sends the private token only in the authorization header', async () => {
    await start();
    expect(service.bagCount()).toBe(86);
    expect(service.rack()).toHaveLength(3);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/games/ABC234');
    expect(fetchMock.mock.calls[1][1]?.headers).toHaveProperty('Authorization', 'Bearer private-token');
  });

  it('places, moves and returns a pending tile without mutating server state', async () => {
    await start();
    service.toggleTileSelection('k');
    expect(service.placeSelectedOnCell(112)).toBe(true);
    expect(service.rack()).toHaveLength(2);
    expect(service.game()?.board[112]).toBeNull();
    expect(service.placeTileOnCell(111, 'k')).toBe(true);
    expect(service.board()[112]).toBeNull();
    service.returnTileFromBoard(111);
    expect(service.rack()).toHaveLength(3);
    expect(service.board().every(t => t === null)).toBe(true);
  });

  it('requires a blank letter and forgets it when the blank returns to the rack', async () => {
    await start();
    expect(service.placeTileOnCell(112, 'blank')).toBe(false);
    expect(service.blankChoice()).toEqual({ index: 112, tileId: 'blank' });
    service.chooseBlank('Ź');
    expect(service.board()[112]?.letter).toBe('Ź');
    expect(service.board()[112]?.points).toBe(0);
    service.returnTileFromBoard(112);
    expect(service.rack().find(t => t.id === 'blank')?.letter).toBe('');
  });

  it('keeps an invalid word editable and displays the server rejection', async () => {
    await start();
    service.placeTileOnCell(111, 'k');
    service.placeTileOnCell(112, 'o');
    fetchMock.mockResolvedValueOnce(response({ message: 'Słowa nie ma w słowniku.' }, 400));
    expect(await service.confirmMove()).toBe(false);
    expect(service.pending()).toHaveLength(2);
    expect(service.currentPlayer()).toBe(1);
    expect(service.message()).toContain('słowniku');
  });

  it('clears the draft and hides the next local rack after a confirmed move', async () => {
    await start();
    service.placeTileOnCell(111, 'k');
    service.placeTileOnCell(112, 'o');
    fetchMock.mockResolvedValueOnce(response(view({ version: 1, currentPlayer: 2 })));
    expect(await service.confirmMove()).toBe(true);
    expect(service.pending()).toHaveLength(0);
    expect(service.handover()).toBe(true);
    expect(service.canPlay()).toBe(false);
    const body = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(body).toMatchObject({ type: 'play', version: 0, placements: [{ index: 111, tileId: 'k' }, { index: 112, tileId: 'o' }] });
  });

  it('blocks duplicate submissions while waiting for the server', async () => {
    await start();
    let resolve!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>(r => { resolve = r; }));
    const first = service.skipTurn();
    expect(await service.skipTurn()).toBe(false);
    resolve(response(view({ version: 1, currentPlayer: 2 })));
    expect(await first).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not expose playable controls while waiting or during an opponent turn', async () => {
    await start(view({ mode: 'online', waiting: true }));
    expect(service.canPlay()).toBe(false);
    expect(service.placeTileOnCell(112, 'k')).toBe(false);
    fetchMock.mockResolvedValueOnce(response(view({ mode: 'online', version: 1, currentPlayer: 2 })));
    await service.refresh();
    expect(service.canPlay()).toBe(false);
    expect(await service.skipTurn()).toBe(false);
  });

  it('refreshes an online position without erasing an unchanged draft', async () => {
    await start(view({ mode: 'online' }));
    service.placeTileOnCell(112, 'k');
    fetchMock.mockResolvedValueOnce(response(view({ mode: 'online' })));
    await service.refresh();
    expect(service.pending()).toHaveLength(1);
    fetchMock.mockResolvedValueOnce(response(view({ mode: 'online', version: 1 })));
    await service.refresh();
    expect(service.pending()).toHaveLength(0);
  });

  it('requires seven bag tiles for exchange and blocks finished games', async () => {
    await start(view({ bagCount: 6 }));
    service.toggleTileSelection('k');
    expect(service.canExchange()).toBe(false);
    fetchMock.mockResolvedValueOnce(response(view({ version: 1, isGameOver: true })));
    await service.refresh();
    expect(service.placeTileOnCell(112, 'k')).toBe(false);
    expect(await service.skipTurn()).toBe(false);
  });

  it('does not carry a local handover screen into a new bot game', async () => {
    await start();
    fetchMock.mockResolvedValueOnce(response(view({ version: 1, currentPlayer: 2 })));
    await service.skipTurn();
    expect(service.handover()).toBe(true);
    await start(view({ code: 'NEW234', mode: 'bot' }));
    expect(service.handover()).toBe(false);
    expect(service.canPlay()).toBe(true);
  });
});
