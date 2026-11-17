using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;

namespace ScrabbleBackend.Game;

public sealed class GameRooms
{
    private sealed class Session(GameRoom room)
    {
        public GameRoom Room { get; set; } = room;
    }

    private readonly ConcurrentDictionary<string, Session> rooms = new();
    private readonly GameEngine engine;
    private readonly BotPlayer bot;
    private readonly string directory;
    private readonly object creationGate = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public GameRooms(GameEngine engine, BotPlayer bot, IWebHostEnvironment environment)
    {
        this.engine = engine;
        this.bot = bot;
        directory = Path.Combine(environment.ContentRootPath, "App_Data", "games");
        Directory.CreateDirectory(directory);
        foreach (var path in Directory.EnumerateFiles(directory, "*.json"))
        {
            var room = JsonSerializer.Deserialize<GameRoom>(File.ReadAllText(path), JsonOptions)
                ?? throw new InvalidDataException($"Nieprawidłowy zapis partii: {path}");
            if (room.UpdatedAt < DateTime.UtcNow.AddDays(-7)) File.Delete(path);
            else rooms.TryAdd(room.Code, new Session(room));
        }
    }

    public GameAccess Create(CreateGameRequest request)
    {
        lock (creationGate)
        {
            foreach (var (code, session) in rooms)
                lock (session)
                    if (session.Room.UpdatedAt < DateTime.UtcNow.AddDays(-7) && rooms.TryRemove(code, out _))
                        File.Delete(Path.Combine(directory, code + ".json"));
            if (rooms.Count >= 500) throw new GameRuleException("Serwer ma już maksymalną liczbę partii. Spróbuj później.");
            string codeValue;
            do
            {
                const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
                codeValue = string.Concat(Enumerable.Range(0, 6).Select(_ => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)]));
            } while (rooms.ContainsKey(codeValue));
            var room = new GameRoom
            {
                Code = codeValue,
                Tokens = [NewToken(), ""],
                Game = engine.Create(request.Mode, request.Name)
            };
            Save(room);
            rooms[room.Code] = new Session(room);
            return new GameAccess(room.Code, room.Tokens[0]);
        }
    }

    public GameAccess Join(string code, JoinGameRequest request)
    {
        var session = Find(code);
        lock (session)
        {
            var room = Clone(session.Room);
            if (room.Game.Mode != "online" || room.Tokens[1] != "")
                throw new GameRuleException("Ten pokój nie jest dostępny do dołączenia.");
            room.Game.Names[1] = GameEngine.CleanName(request.Name);
            room.Tokens[1] = NewToken();
            room.Version++;
            Save(room);
            session.Room = room;
            return new GameAccess(room.Code, room.Tokens[1]);
        }
    }

    public GameView Read(string code, string token)
    {
        var session = Find(code);
        lock (session) return View(session.Room, Authenticate(session.Room, token));
    }

    public GameView Act(string code, string token, ActionRequest request)
    {
        var session = Find(code);
        lock (session)
        {
            var room = Clone(session.Room);
            var player = Authenticate(room, token);
            if (request.Version != room.Version)
                throw new GameRuleException("Stan gry się zmienił. Odśwież partię i spróbuj ponownie.");
            if (room.Game.Mode == "online" && room.Tokens[1] == "")
                throw new GameRuleException("Poczekaj, aż drugi gracz dołączy do pokoju.");
            if (room.Game.Mode != "local" && room.Game.CurrentPlayer != player)
                throw new GameRuleException("Teraz jest tura przeciwnika.");
            switch (request.Type)
            {
                case "play": engine.Play(room.Game, request.Placements ?? []); break;
                case "exchange": engine.Exchange(room.Game, request.TileIds ?? []); break;
                case "pass": engine.Pass(room.Game); break;
                case "resign": GameEngine.Resign(room.Game); break;
                default: throw new GameRuleException("Nieznana akcja gry.");
            }
            if (room.Game.Mode == "bot") bot.TakeTurn(room.Game);
            room.Version++;
            Save(room);
            session.Room = room;
            return View(room, player);
        }
    }

    private Session Find(string code) =>
        rooms.TryGetValue(code.ToUpperInvariant(), out var session) ? session :
            throw new KeyNotFoundException("Nie znaleziono pokoju. Sprawdź kod lub utwórz nową grę.");

    private static int Authenticate(GameRoom room, string token)
    {
        if (string.IsNullOrEmpty(token)) throw new UnauthorizedAccessException("Brak klucza dostępu do partii.");
        var player = Array.IndexOf(room.Tokens, token);
        return player >= 0 ? player : throw new UnauthorizedAccessException("Nieprawidłowy klucz dostępu do partii.");
    }

    private static GameView View(GameRoom room, int player)
    {
        var g = room.Game;
        var rackPlayer = g.Mode == "local" ? g.CurrentPlayer : player;
        return new GameView(room.Code, g.Mode, room.Version, g.Names, g.Board,
            g.Racks[rackPlayer].ToArray(), g.Racks.Select(r => r.Count).ToArray(), g.Bag.Count,
            g.CurrentPlayer + 1, player + 1, g.Scores, g.Mode == "online" && room.Tokens[1] == "",
            g.IsGameOver, g.Winner, g.EndReason, g.Deductions, g.History.ToArray());
    }

    private static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private static GameRoom Clone(GameRoom room) =>
        JsonSerializer.Deserialize<GameRoom>(JsonSerializer.Serialize(room, JsonOptions), JsonOptions)!;

    private void Save(GameRoom room)
    {
        room.UpdatedAt = DateTime.UtcNow;
        var path = Path.Combine(directory, room.Code + ".json");
        var temporary = path + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(room, JsonOptions));
        File.Move(temporary, path, true);
    }
}
