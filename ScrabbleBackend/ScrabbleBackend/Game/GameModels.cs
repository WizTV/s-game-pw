namespace ScrabbleBackend.Game;

public sealed record Tile(string Id, string Letter, int Points)
{
    public string Color => "#f5e6ca";
}

public sealed record Placement(int Index, string TileId, string? Letter = null);
public sealed record WordScore(string Text, int Score);
public sealed record TurnEntry(int Player, string Type, WordScore[] Words, int Total, bool Bingo);
public sealed record MoveScore(WordScore[] Words, int Total, bool Bingo, Dictionary<int, Tile> Tiles);
public sealed record CreateGameRequest(string Mode, string Name);
public sealed record JoinGameRequest(string Name);
public sealed record ActionRequest(string Type, int Version, Placement[]? Placements = null, string[]? TileIds = null);
public sealed record GameAccess(string Code, string Token);

public sealed class GameRuleException(string message) : Exception(message);

public sealed class GameState
{
    public string Mode { get; set; } = "local";
    public Tile?[] Board { get; set; } = new Tile?[225];
    public List<Tile>[] Racks { get; set; } = [[], []];
    public List<Tile> Bag { get; set; } = [];
    public string[] Names { get; set; } = ["Gracz 1", "Gracz 2"];
    public int[] Scores { get; set; } = [0, 0];
    public int CurrentPlayer { get; set; }
    public int ScorelessTurns { get; set; }
    public bool IsGameOver { get; set; }
    public int? Winner { get; set; }
    public string EndReason { get; set; } = "";
    public int[] Deductions { get; set; } = [0, 0];
    public List<TurnEntry> History { get; set; } = [];
}

public sealed class GameRoom
{
    public string Code { get; set; } = "";
    public string[] Tokens { get; set; } = ["", ""];
    public int Version { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public GameState Game { get; set; } = new();
}

public sealed record GameView(
    string Code, string Mode, int Version, string[] Names, Tile?[] Board,
    Tile[] Rack, int[] RackCounts, int BagCount, int CurrentPlayer, int YourPlayer,
    int[] Scores, bool Waiting, bool IsGameOver, int? Winner, string EndReason,
    int[] Deductions, TurnEntry[] History);
