using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using ScrabbleBackend.Game;
using ScrabbleBackend.WordDictionaries;

namespace ScrabbleBackend.Tests;

public sealed class SjpDictionaryTests : IDisposable
{
    private readonly string directory = Path.Combine(Path.GetTempPath(), "scrabble-sjp-tests-" + Guid.NewGuid().ToString("N"));
    private readonly string bundled;

    public SjpDictionaryTests()
    {
        bundled = Path.Combine(directory, "WordDictionaries", "WordLists");
        Directory.CreateDirectory(bundled);
        var lines = Enumerable.Range(0, 100_000).Select(number =>
        {
            var letters = new char[4];
            for (var i = 0; i < letters.Length; i++)
            {
                letters[i] = GameEngine.Alphabet[number % GameEngine.Alphabet.Length];
                number /= GameEngine.Alphabet.Length;
            }
            return ("AAA" + new string(letters)).PadRight(16);
        });
        var path = Path.Combine(bundled, "slowa.txt");
        File.WriteAllLines(path, lines.Concat(["kot", "żółć", "źdźbło", "QWERTY"]));
        var source = new DictionarySource("20261101", "https://sjp.pl/sl/growy/sjp-20261101.zip",
            Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))));
        File.WriteAllText(Path.Combine(bundled, "source.json"), JsonSerializer.Serialize(source, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    }

    private SjpDictionary Create(Func<HttpRequestMessage, HttpResponseMessage> respond) =>
        new(new TestEnvironment { ContentRootPath = directory }, new TestClientFactory(respond), NullLogger<SjpDictionary>.Instance);

    [Fact]
    public async Task OfflineUsesVerifiedListAndReportsWarningWithoutAcceptingForeignLetters()
    {
        var dictionary = Create(_ => throw new HttpRequestException("offline"));
        await dictionary.InitializeAsync();
        Assert.True(dictionary.Contains(" KOT "));
        Assert.True(dictionary.Contains("ŻÓŁĆ".Normalize(NormalizationForm.FormD)));
        Assert.True(dictionary.Contains("ŹDŹBŁO"));
        Assert.False(dictionary.Contains("QWERTY"));
        Assert.False(dictionary.Contains("zzzzzzzzzzzzzz"));
        Assert.NotNull(dictionary.Status.Warning);
        Assert.Equal("20261101", dictionary.Status.Version);
    }

    [Fact]
    public async Task DownloadsOfficialGameArchiveAndReusesVersionedVerifiedCache()
    {
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, true))
        {
            var entry = zip.CreateEntry("slowa.txt");
            using var writer = new StreamWriter(entry.Open());
            writer.Write(File.ReadAllText(Path.Combine(bundled, "slowa.txt")));
            writer.WriteLine("bot");
        }
        var archive = buffer.ToArray();
        var downloads = 0;
        HttpResponseMessage Respond(HttpRequestMessage request)
        {
            Assert.Equal("sjp.pl", request.RequestUri!.Host);
            if (request.RequestUri.AbsolutePath == "/sl/growy/")
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<a href=\"sjp-20991231.zip\">pobierz</a>") };
            Assert.Equal("/sl/growy/sjp-20991231.zip", request.RequestUri.AbsolutePath);
            downloads++;
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(archive) };
        }
        var dictionary = Create(Respond);
        await dictionary.InitializeAsync();
        Assert.True(dictionary.Contains("BOT"));
        Assert.Equal("20991231", dictionary.Status.Version);
        Assert.Null(dictionary.Status.Warning);
        var restored = Create(Respond);
        await restored.InitializeAsync();
        Assert.True(restored.Contains("BOT"));
        Assert.Equal(1, downloads);
    }

    [Fact]
    public async Task RejectsModifiedDictionaryInsteadOfSilentlyAcceptingUnverifiedWords()
    {
        File.AppendAllText(Path.Combine(bundled, "slowa.txt"), "niezweryfikowane");
        var dictionary = Create(_ => throw new InvalidOperationException("Nie powinno być żądania sieciowego."));
        await Assert.ThrowsAsync<InvalidDataException>(dictionary.InitializeAsync);
    }

    public void Dispose()
    {
        Directory.Delete(directory, true);
    }

    private sealed class TestClientFactory(Func<HttpRequestMessage, HttpResponseMessage> respond) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new TestHandler(respond));
    }

    private sealed class TestHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }
}
