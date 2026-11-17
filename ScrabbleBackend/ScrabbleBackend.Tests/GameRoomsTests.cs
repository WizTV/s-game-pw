using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.FileProviders;
using ScrabbleBackend.Game;

namespace ScrabbleBackend.Tests;

public sealed class GameRoomsTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), "scrabble-tests-" + Guid.NewGuid().ToString("N"));
    private readonly GameEngine engine = new(new TestDictionary("KOT"));

    private GameRooms Store()
    {
        var dictionary = new TestDictionary("KOT");
        return new GameRooms(engine, new BotPlayer(dictionary, engine), new TestEnvironment { ContentRootPath = directory });
    }

    [Fact]
    public void OnlinePlayersHaveSeparatePrivateRacksAndAuthenticatedAccess()
    {
        var store = Store();
        var host = store.Create(new CreateGameRequest("online", "Ala"));
        Assert.True(store.Read(host.Code, host.Token).Waiting);
        Assert.Throws<GameRuleException>(() => store.Act(host.Code, host.Token, new ActionRequest("pass", 0)));
        Assert.Throws<UnauthorizedAccessException>(() => store.Read(host.Code, ""));
        Assert.Throws<UnauthorizedAccessException>(() => store.Read(host.Code, "wrong-token"));
        var guest = store.Join(host.Code, new JoinGameRequest("Jan"));
        var first = store.Read(host.Code, host.Token);
        var second = store.Read(guest.Code, guest.Token);
        Assert.False(first.Waiting);
        Assert.Equal(1, first.YourPlayer);
        Assert.Equal(2, second.YourPlayer);
        Assert.Equal(first.Board, second.Board);
        Assert.DoesNotContain(first.Rack, tile => second.Rack.Any(other => other.Id == tile.Id));
        Assert.Throws<GameRuleException>(() => store.Join(host.Code, new JoinGameRequest("Trzeci")));
    }

    [Fact]
    public void RejectsWrongPlayerAndStaleOrReplayedActions()
    {
        var store = Store();
        var host = store.Create(new CreateGameRequest("online", "Ala"));
        var guest = store.Join(host.Code, new JoinGameRequest("Jan"));
        Assert.Throws<GameRuleException>(() => store.Act(host.Code, guest.Token, new ActionRequest("pass", 1)));
        Assert.Throws<GameRuleException>(() => store.Act(host.Code, host.Token, new ActionRequest("pass", 0)));
        var next = store.Act(host.Code, host.Token, new ActionRequest("pass", 1));
        Assert.Equal(2, next.CurrentPlayer);
        Assert.Equal(2, next.Version);
        Assert.Throws<GameRuleException>(() => store.Act(host.Code, host.Token, new ActionRequest("pass", 1)));
        Assert.Equal(2, store.Read(host.Code, guest.Token).Version);
        Assert.Single(store.Read(host.Code, guest.Token).History);
    }

    [Fact]
    public void LocalTurnsSwapRacksAndSurviveServerRestart()
    {
        var store = Store();
        var access = store.Create(new CreateGameRequest("local", "Ala"));
        var first = store.Read(access.Code, access.Token);
        var second = store.Act(access.Code, access.Token, new ActionRequest("pass", 0));
        Assert.DoesNotContain(second.Rack, tile => first.Rack.Any(other => other.Id == tile.Id));
        var restored = Store().Read(access.Code, access.Token);
        Assert.Equal(2, restored.CurrentPlayer);
        Assert.Equal(second.Rack, restored.Rack);
        Assert.Equal(86, restored.BagCount);
        Assert.Equal("pass", Assert.Single(restored.History).Type);
    }

    [Fact]
    public void LocalAndBotGamesCannotBeJoined()
    {
        var store = Store();
        foreach (var mode in new[] { "local", "bot" })
        {
            var access = store.Create(new CreateGameRequest(mode, "Ala"));
            Assert.Throws<GameRuleException>(() => store.Join(access.Code, new JoinGameRequest("Jan")));
        }
    }

    public void Dispose()
    {
        if (Directory.Exists(directory)) Directory.Delete(directory, true);
    }

}

internal sealed class TestEnvironment : IWebHostEnvironment
{
    public string ApplicationName { get; set; } = "ScrabbleBackend.Tests";
    public string EnvironmentName { get; set; } = "Testing";
    public string ContentRootPath { get; set; } = "";
    public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    public string WebRootPath { get; set; } = "";
    public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
}
