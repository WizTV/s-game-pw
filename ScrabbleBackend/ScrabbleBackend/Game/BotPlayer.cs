using System.Diagnostics;
using ScrabbleBackend.WordDictionaries;

namespace ScrabbleBackend.Game;

public sealed class BotPlayer
{
    private sealed class Node
    {
        public Dictionary<char, Node> Children { get; } = [];
        public bool IsWord { get; set; }
    }

    private readonly Node root = new();
    private readonly IWordDictionary dictionary;
    private readonly GameEngine engine;

    public BotPlayer(IWordDictionary dictionary, GameEngine engine)
    {
        this.dictionary = dictionary;
        this.engine = engine;
        foreach (var word in dictionary.Words.Where(w => w.Length <= 8))
        {
            var node = root;
            foreach (var letter in word)
            {
                if (!node.Children.TryGetValue(letter, out var child))
                    node.Children[letter] = child = new Node();
                node = child;
            }
            node.IsWord = true;
        }
    }

    public void TakeTurn(GameState game)
    {
        if (game.IsGameOver || game.CurrentPlayer != 1) return;
        var watch = Stopwatch.StartNew();
        var rack = game.Racks[1];
        var empty = game.Board.All(t => t is null);
        var used = new HashSet<string>();
        var placements = new List<Placement>();
        var crossCache = new Dictionary<(int, int, char), bool>();
        Placement[]? best = null;
        var bestScore = -1;

        bool CrossValid(int index, int step, char letter)
        {
            var key = (index, step, letter);
            if (crossCache.TryGetValue(key, out var valid)) return valid;
            Tile? At(int i) => i == index ? new Tile("", letter.ToString(), 0) : game.Board[i];
            var run = GameEngine.GetRun(index, step == 1 ? 15 : 1, At);
            valid = run.Count < 2 || dictionary.Contains(string.Concat(run.Select(i => At(i)!.Letter)));
            crossCache[key] = valid;
            return valid;
        }

        void Search(int? position, int step, Node node, bool connected)
        {
            if (watch.ElapsedMilliseconds >= 1200) return;
            if (node.IsWord && placements.Count > 0 && connected &&
                (!position.HasValue || game.Board[position.Value] is null))
            {
                var score = engine.Evaluate(game, placements.ToArray());
                if (score.Total > bestScore)
                {
                    bestScore = score.Total;
                    best = placements.ToArray();
                }
            }
            if (!position.HasValue) return;
            var index = position.Value;
            if (game.Board[index] is Tile existing)
            {
                if (node.Children.TryGetValue(existing.Letter[0], out var child))
                    Search(GameEngine.Next(index, step), step, child, true);
                return;
            }
            if (placements.Count == rack.Count) return;
            var touches = empty ? index == 112 : GameEngine.Neighbors(index).Any(n => game.Board[n] is not null);
            foreach (var (letter, child) in node.Children)
            {
                if (!CrossValid(index, step, letter)) continue;
                var tried = new HashSet<string>();
                foreach (var tile in rack)
                {
                    if (used.Contains(tile.Id) || !tried.Add(tile.Letter) ||
                        (tile.Points != 0 && tile.Letter[0] != letter)) continue;
                    used.Add(tile.Id);
                    placements.Add(new Placement(index, tile.Id, tile.Points == 0 ? letter.ToString() : null));
                    Search(GameEngine.Next(index, step), step, child, connected || touches);
                    placements.RemoveAt(placements.Count - 1);
                    used.Remove(tile.Id);
                }
            }
        }

        foreach (var step in new[] { 1, 15 })
            foreach (var start in Enumerable.Range(0, 225).OrderBy(i => Math.Abs(i / 15 - 7) + Math.Abs(i % 15 - 7)))
            {
                if (watch.ElapsedMilliseconds >= 1200) break;
                if (GameEngine.Next(start, -step) is int previous && game.Board[previous] is not null) continue;
                var canConnect = false;
                var spaces = 0;
                for (int? i = start; i.HasValue && spaces <= rack.Count; i = GameEngine.Next(i.Value, step))
                {
                    var index = i.Value;
                    if (game.Board[index] is null) spaces++;
                    if (spaces > rack.Count) break;
                    if (empty ? index == 112 : game.Board[index] is not null ||
                        GameEngine.Neighbors(index).Any(n => game.Board[n] is not null))
                    {
                        canConnect = true;
                        break;
                    }
                }
                if (canConnect) Search(start, step, root, false);
            }

        if (best is not null) engine.Play(game, best);
        else if (game.Bag.Count >= 7) engine.Exchange(game, rack.Select(t => t.Id).ToArray());
        else engine.Pass(game);
    }
}
