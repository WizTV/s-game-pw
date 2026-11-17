using ScrabbleBackend.WordDictionaries;

namespace ScrabbleBackend.Game;

public sealed class GameEngine(IWordDictionary dictionary)
{
    public const string Alphabet = "AĄBCĆDEĘFGHIJKLŁMNŃOÓPRSŚTUWYZŹŻ";
    private static readonly int[] TripleWord = [0, 7, 14, 105, 119, 210, 217, 224];
    private static readonly int[] DoubleWord = [16, 28, 32, 42, 48, 56, 64, 70, 112, 154, 160, 168, 176, 182, 192, 196, 208];
    private static readonly int[] TripleLetter = [20, 24, 76, 80, 84, 88, 136, 140, 144, 148, 200, 204];
    private static readonly int[] DoubleLetter = [3, 11, 36, 38, 45, 52, 59, 92, 96, 98, 102, 108, 116, 122, 126, 128, 132, 165, 172, 179, 186, 188, 213, 221];

    public GameState Create(string mode, string name)
    {
        if (mode is not ("local" or "bot" or "online"))
            throw new GameRuleException("Nieznany tryb gry.");
        var game = new GameState { Mode = mode };
        game.Names = [CleanName(name), mode == "bot" ? "Komputer" : "Gracz 2"];
        var distribution = new (string Letters, int Count, int Points)[]
        {
            ("A",9,1), ("I",8,1), ("E",7,1), ("O",6,1), ("NZ",5,1), ("RSW",4,1),
            ("Y",4,2), ("CDKLMPT",3,2), ("BGHJŁU",2,3), ("ĄĘFÓŚŻ",1,5),
            ("Ć",1,6), ("Ń",1,7), ("Ź",1,9), ("?",2,0)
        };
        foreach (var group in distribution)
            foreach (var letter in group.Letters)
                for (var i = 0; i < group.Count; i++)
                    game.Bag.Add(new Tile(Guid.NewGuid().ToString("N"), letter == '?' ? "" : letter.ToString(), group.Points));
        Shuffle(game.Bag);
        Refill(game, 0);
        Refill(game, 1);
        return game;
    }

    public static string CleanName(string? name)
    {
        var value = name?.Trim();
        if (string.IsNullOrEmpty(value) || value.Length > 24 || value.Any(char.IsControl))
            throw new GameRuleException("Podaj nazwę gracza (1–24 znaki).");
        return value;
    }

    public MoveScore Evaluate(GameState game, Placement[] placements)
    {
        if (placements.Length is < 1 or > 7)
            throw new GameRuleException("Ułóż od 1 do 7 płytek.");
        var added = new Dictionary<int, Tile>();
        var used = new HashSet<string>();
        foreach (var placement in placements)
        {
            if (placement.Index is < 0 or >= 225 || game.Board[placement.Index] is not null ||
                added.ContainsKey(placement.Index) || !used.Add(placement.TileId))
                throw new GameRuleException("Nieprawidłowe lub zajęte pole planszy.");
            var tile = game.Racks[game.CurrentPlayer].Find(t => t.Id == placement.TileId)
                ?? throw new GameRuleException("Tej płytki nie ma na Twojej podstawce.");
            if (tile.Points == 0)
            {
                var letter = placement.Letter?.ToUpperInvariant();
                if (letter?.Length != 1 || !Alphabet.Contains(letter[0]))
                    throw new GameRuleException("Wybierz polską literę dla blanka.");
                tile = tile with { Letter = letter };
            }
            added.Add(placement.Index, tile);
        }

        var indices = added.Keys.ToArray();
        var horizontal = indices.All(i => i / 15 == indices[0] / 15);
        if (!horizontal && !indices.All(i => i % 15 == indices[0] % 15))
            throw new GameRuleException("Płytki muszą leżeć w jednym wierszu lub jednej kolumnie.");
        var step = horizontal ? 1 : 15;
        Tile? At(int i) => added.GetValueOrDefault(i) ?? game.Board[i];
        for (var i = indices.Min(); i <= indices.Max(); i += step)
            if (At(i) is null)
                throw new GameRuleException("Między płytkami nie może być luk.");
        if (game.Board.All(t => t is null))
        {
            if (!added.ContainsKey(112))
                throw new GameRuleException("Pierwsze słowo musi przechodzić przez gwiazdkę.");
            if (added.Count < 2)
                throw new GameRuleException("Pierwsze słowo musi mieć przynajmniej dwie litery.");
        }
        else if (!indices.Any(i => Neighbors(i).Any(n => game.Board[n] is not null)))
            throw new GameRuleException("Nowe słowo musi łączyć się z płytkami na planszy.");

        var words = new List<WordScore>();
        var seen = new HashSet<(int Start, int Step)>();
        foreach (var index in indices)
            foreach (var direction in new[] { 1, 15 })
            {
                var run = GetRun(index, direction, At);
                if (run.Count < 2 || !seen.Add((run[0], direction))) continue;
                var text = string.Concat(run.Select(i => At(i)!.Letter));
                if (!dictionary.Contains(text))
                    throw new GameRuleException($"Słowa „{text}” nie ma w słowniku.");
                var sum = 0;
                var multiplier = 1;
                foreach (var i in run)
                {
                    var isNew = added.ContainsKey(i);
                    sum += At(i)!.Points * (isNew ? LetterMultiplier(i) : 1);
                    if (isNew) multiplier *= WordMultiplier(i);
                }
                words.Add(new WordScore(text, sum * multiplier));
            }
        if (words.Count == 0)
            throw new GameRuleException("Ruch musi utworzyć słowo o długości co najmniej dwóch liter.");
        var bingo = added.Count == 7;
        return new MoveScore(words.ToArray(), words.Sum(w => w.Score) + (bingo ? 50 : 0), bingo, added);
    }

    public void Play(GameState game, Placement[] placements)
    {
        EnsureActive(game);
        var result = Evaluate(game, placements);
        var player = game.CurrentPlayer;
        foreach (var (index, tile) in result.Tiles)
        {
            game.Board[index] = tile;
            game.Racks[player].RemoveAll(t => t.Id == tile.Id);
        }
        game.Scores[player] += result.Total;
        Refill(game, player);
        game.History.Insert(0, new TurnEntry(player + 1, "play", result.Words, result.Total, result.Bingo));
        CompleteTurn(game, result.Total > 0);
    }

    public void Exchange(GameState game, string[] ids)
    {
        EnsureActive(game);
        if (game.Bag.Count < 7)
            throw new GameRuleException("Wymiana wymaga co najmniej 7 płytek w worku.");
        if (ids.Length is < 1 or > 7 || ids.Distinct().Count() != ids.Length)
            throw new GameRuleException("Zaznacz od 1 do 7 różnych płytek do wymiany.");
        var rack = game.Racks[game.CurrentPlayer];
        var returned = rack.Where(t => ids.Contains(t.Id)).ToList();
        if (returned.Count != ids.Length)
            throw new GameRuleException("Tej płytki nie ma na Twojej podstawce.");
        rack.RemoveAll(t => ids.Contains(t.Id));
        Refill(game, game.CurrentPlayer);
        game.Bag.AddRange(returned);
        Shuffle(game.Bag);
        game.History.Insert(0, new TurnEntry(game.CurrentPlayer + 1, "exchange", [], 0, false));
        CompleteTurn(game, false);
    }

    public void Pass(GameState game)
    {
        EnsureActive(game);
        game.History.Insert(0, new TurnEntry(game.CurrentPlayer + 1, "pass", [], 0, false));
        CompleteTurn(game, false);
    }

    public static void Resign(GameState game)
    {
        EnsureActive(game);
        game.IsGameOver = true;
        game.Winner = 2 - game.CurrentPlayer;
        game.EndReason = $"{game.Names[game.CurrentPlayer]} poddaje partię.";
        game.History.Insert(0, new TurnEntry(game.CurrentPlayer + 1, "resign", [], 0, false));
    }

    private static void CompleteTurn(GameState game, bool scored)
    {
        game.ScorelessTurns = scored ? 0 : game.ScorelessTurns + 1;
        var emptied = game.Bag.Count == 0 && game.Racks[game.CurrentPlayer].Count == 0;
        if (emptied || game.ScorelessTurns >= 6)
        {
            game.IsGameOver = true;
            game.EndReason = emptied ? "Worek i podstawka gracza są puste." : "Sześć kolejnych tur bez punktów.";
            for (var p = 0; p < 2; p++)
            {
                game.Deductions[p] = game.Racks[p].Sum(t => t.Points);
                game.Scores[p] -= game.Deductions[p];
            }
            if (emptied) game.Scores[game.CurrentPlayer] += game.Deductions[1 - game.CurrentPlayer];
            game.Winner = game.Scores[0] == game.Scores[1] ? null : game.Scores[0] > game.Scores[1] ? 1 : 2;
        }
        else game.CurrentPlayer = 1 - game.CurrentPlayer;
    }

    private static void EnsureActive(GameState game)
    {
        if (game.IsGameOver) throw new GameRuleException("Ta partia już się zakończyła.");
    }

    private static void Refill(GameState game, int player)
    {
        while (game.Racks[player].Count < 7 && game.Bag.Count > 0)
        {
            game.Racks[player].Add(game.Bag[^1]);
            game.Bag.RemoveAt(game.Bag.Count - 1);
        }
    }

    private static void Shuffle(List<Tile> tiles)
    {
        for (var i = tiles.Count - 1; i > 0; i--)
        {
            var j = Random.Shared.Next(i + 1);
            (tiles[i], tiles[j]) = (tiles[j], tiles[i]);
        }
    }

    public static IEnumerable<int> Neighbors(int index)
    {
        if (index % 15 > 0) yield return index - 1;
        if (index % 15 < 14) yield return index + 1;
        if (index >= 15) yield return index - 15;
        if (index < 210) yield return index + 15;
    }

    public static int? Next(int index, int step)
    {
        var next = index + step;
        return next is < 0 or >= 225 || (Math.Abs(step) == 1 && next / 15 != index / 15) ? null : next;
    }

    public static List<int> GetRun(int index, int step, Func<int, Tile?> at)
    {
        var start = index;
        while (Next(start, -step) is int previous && at(previous) is not null) start = previous;
        var run = new List<int>();
        for (int? i = start; i.HasValue && at(i.Value) is not null; i = Next(i.Value, step))
            run.Add(i.Value);
        return run;
    }

    public static int LetterMultiplier(int index) => TripleLetter.Contains(index) ? 3 : DoubleLetter.Contains(index) ? 2 : 1;
    public static int WordMultiplier(int index) => TripleWord.Contains(index) ? 3 : DoubleWord.Contains(index) ? 2 : 1;
}
