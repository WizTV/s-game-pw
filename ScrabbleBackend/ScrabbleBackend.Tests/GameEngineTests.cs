using ScrabbleBackend.Game;
using ScrabbleBackend.WordDictionaries;

namespace ScrabbleBackend.Tests;

public sealed class TestDictionary(params string[] words) : IWordDictionary
{
    public IEnumerable<string> Words => words;
    public bool Contains(string word) => words.Contains(word, StringComparer.OrdinalIgnoreCase);
}

public class GameEngineTests
{
    private static Tile Tile(string letter, int points = 1) => new(Guid.NewGuid().ToString("N"), letter, points);
    private static Placement At(int index, Tile tile, string? letter = null) => new(index, tile.Id, letter);

    [Fact]
    public void DealsTwoIndependentRacksAndExactlyOneHundredPolishTiles()
    {
        var game = new GameEngine(new TestDictionary()).Create("local", "Ala");
        Assert.Equal(86, game.Bag.Count);
        Assert.All(game.Racks, rack => Assert.Equal(7, rack.Count));
        var tiles = game.Bag.Concat(game.Racks.SelectMany(r => r)).ToArray();
        Assert.Equal(100, tiles.Select(t => t.Id).Distinct().Count());
        Assert.Equal(2, tiles.Count(t => t.Points == 0));
        Assert.Equal(9, tiles.Count(t => t.Letter == "A"));
        Assert.Contains(tiles, t => t.Letter == "Ź" && t.Points == 9);
    }

    [Fact]
    public void OpeningWordUsesDoubleWordAtTheStar()
    {
        var engine = new GameEngine(new TestDictionary("KOT"));
        var k = Tile("K", 2); var o = Tile("O"); var t = Tile("T", 2);
        var game = new GameState { Racks = [[k, o, t], []] };
        var result = engine.Evaluate(game, [At(111, k), At(112, o), At(113, t)]);
        Assert.Equal(10, result.Total);
        Assert.Single(result.Words);
    }

    [Fact]
    public void SingleVerticalAdditionIsNotScoredAsAnExtraOneLetterWord()
    {
        var engine = new GameEngine(new TestDictionary("KOT"));
        var t = Tile("T", 2);
        var game = new GameState { Racks = [[t], []] };
        game.Board[97] = Tile("K", 2);
        game.Board[112] = Tile("O");
        var result = engine.Evaluate(game, [At(127, t)]);
        Assert.Equal(new WordScore("KOT", 5), Assert.Single(result.Words));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    public void DoesNotReuseOccupiedPremiums(int index)
    {
        var engine = new GameEngine(new TestDictionary("KA"));
        var a = Tile("A");
        var game = new GameState { Racks = [[a], []] };
        game.Board[index] = Tile("K", 2);
        Assert.Equal(3, engine.Evaluate(game, [At(index + 1, a)]).Total);
    }

    [Fact]
    public void ChecksEveryCrossingWordBeforeChangingTheGame()
    {
        var engine = new GameEngine(new TestDictionary("KA"));
        var k = Tile("K", 2); var a = Tile("A");
        var game = new GameState { Racks = [[k, a], []] };
        game.Board[112] = Tile("O");
        var exception = Assert.Throws<GameRuleException>(() => engine.Play(game, [At(96, k), At(97, a)]));
        Assert.Contains("AO", exception.Message);
        Assert.Null(game.Board[96]);
        Assert.Equal(2, game.Racks[0].Count);
        Assert.Equal(0, game.Scores[0]);
    }

    [Fact]
    public void ScoresMainAndCrossingWordsWithOnlyNewPremiums()
    {
        var engine = new GameEngine(new TestDictionary("KA", "AO"));
        var k = Tile("K", 2); var a = Tile("A");
        var game = new GameState { Racks = [[k, a], []] };
        game.Board[112] = Tile("O");
        var result = engine.Evaluate(game, [At(96, k), At(97, a)]);
        Assert.Equal(7, result.Total);
        Assert.Equal(2, result.Words.Length);
    }

    [Fact]
    public void BlankRequiresPolishLetterAndKeepsZeroPoints()
    {
        var engine = new GameEngine(new TestDictionary("OŚ"));
        var blank = Tile("", 0); var o = Tile("O");
        var game = new GameState { Racks = [[o, blank], []] };
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(111, o), At(112, blank)]));
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(111, o), At(112, blank, "Q")]));
        var result = engine.Evaluate(game, [At(111, o), At(112, blank, "ś")]);
        Assert.Equal(2, result.Total);
        Assert.Equal("Ś", result.Tiles[112].Letter);
        Assert.Equal(0, result.Tiles[112].Points);
    }

    [Fact]
    public void RejectsSingleOpeningLetterGapsAndReusedTileIds()
    {
        var engine = new GameEngine(new TestDictionary("AA"));
        var a = Tile("A"); var b = Tile("A");
        var game = new GameState { Racks = [[a, b], []] };
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(112, a)]));
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(112, a), At(114, b)]));
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(111, a), At(112, a)]));
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(-1, a)]));
    }

    [Fact]
    public void DoesNotTreatRowWrappingAsAdjacency()
    {
        var engine = new GameEngine(new TestDictionary("AA"));
        var a = Tile("A");
        var game = new GameState { Racks = [[a], []] };
        game.Board[15] = Tile("A");
        Assert.Throws<GameRuleException>(() => engine.Evaluate(game, [At(14, a)]));
    }

    [Fact]
    public void SevenTilesReceiveFiftyPointBonus()
    {
        var engine = new GameEngine(new TestDictionary("AAAAAAA"));
        var rack = Enumerable.Range(0, 7).Select(_ => Tile("A")).ToList();
        var game = new GameState { Racks = [rack, []] };
        var result = engine.Evaluate(game, rack.Select((t, i) => At(106 + i, t)).ToArray());
        Assert.True(result.Bingo);
        Assert.Equal(66, result.Total);
    }

    [Fact]
    public void ExchangeDrawsBeforeReturningTilesAndRequiresSevenInBag()
    {
        var engine = new GameEngine(new TestDictionary());
        var game = engine.Create("local", "Ala");
        var returned = game.Racks[0].ToArray();
        var opponent = game.Racks[1].ToArray();
        engine.Exchange(game, returned.Select(t => t.Id).ToArray());
        Assert.DoesNotContain(game.Racks[0], t => returned.Any(old => old.Id == t.Id));
        Assert.All(returned, t => Assert.Contains(t, game.Bag));
        Assert.Equal(opponent, game.Racks[1]);
        Assert.Equal(86, game.Bag.Count);
        game.Bag = game.Bag.Take(6).ToList();
        Assert.Throws<GameRuleException>(() => engine.Exchange(game, [game.Racks[1][0].Id]));
    }

    [Fact]
    public void SixScorelessTurnsEndGameAndDeductBothRacksExactlyOnce()
    {
        var engine = new GameEngine(new TestDictionary());
        var game = new GameState { Racks = [[Tile("Ź", 9)], [Tile("F", 5)]] };
        for (var i = 0; i < 6; i++) engine.Pass(game);
        Assert.True(game.IsGameOver);
        Assert.Equal([-9, -5], game.Scores);
        Assert.Equal(2, game.Winner);
        Assert.Throws<GameRuleException>(() => engine.Pass(game));
        Assert.Equal([-9, -5], game.Scores);
    }

    [Fact]
    public void GoingOutAddsOpponentsRemainderAndDeductsItFromOpponent()
    {
        var engine = new GameEngine(new TestDictionary("AT"));
        var a = Tile("A");
        var game = new GameState { Racks = [[a], [Tile("Ź", 9)]], Scores = [10, 5] };
        game.Board[112] = Tile("T", 2);
        engine.Play(game, [At(111, a)]);
        Assert.True(game.IsGameOver);
        Assert.Equal([22, -4], game.Scores);
        Assert.Equal([0, 9], game.Deductions);
        Assert.Equal(1, game.Winner);
    }

    [Fact]
    public void BotFindsLegalMoveFromItsOwnRack()
    {
        var dictionary = new TestDictionary("KOT", "TO", "KO");
        var engine = new GameEngine(dictionary);
        var game = new GameState
        {
            Mode = "bot", CurrentPlayer = 1,
            Racks = [[Tile("A")], [Tile("K", 2), Tile("O"), Tile("T", 2)]],
            Bag = [Tile("A"), Tile("A")]
        };
        new BotPlayer(dictionary, engine).TakeTurn(game);
        Assert.Equal("play", Assert.Single(game.History).Type);
        Assert.True(game.Scores[1] > 0);
        Assert.NotNull(game.Board[112]);
        Assert.Equal(0, game.CurrentPlayer);
    }
}
