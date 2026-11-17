using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using ScrabbleBackend.Game;

namespace ScrabbleBackend.WordDictionaries;

public sealed record DictionarySource(string Version, string DownloadUrl, string Sha256);
public sealed record DictionaryStatus(string Version, string SourceUrl, string License, int WordCount, string? Warning);

public sealed class SjpDictionary(IWebHostEnvironment environment, IHttpClientFactory clients, ILogger<SjpDictionary> logger) : IWordDictionary
{
    private HashSet<string> words = new(StringComparer.Ordinal);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    public DictionaryStatus Status { get; private set; } = new("", "https://sjp.pl/sl/growy/", "CC BY 4.0", 0, null);
    public IEnumerable<string> Words => words;

    public async Task InitializeAsync()
    {
        var bundled = Path.Combine(environment.ContentRootPath, "WordDictionaries", "WordLists");
        var cache = Path.Combine(environment.ContentRootPath, "App_Data", "dictionary");
        var source = ReadSource(bundled);
        var path = Path.Combine(bundled, "slowa.txt");
        if (File.Exists(Path.Combine(cache, "source.json")))
        {
            var cachedSource = ReadSource(cache);
            if (string.CompareOrdinal(cachedSource.Version, source.Version) > 0)
            {
                source = cachedSource;
                path = Path.Combine(cache, $"slowa-{source.Version}.txt");
            }
        }
        Verify(path, source.Sha256);
        string? warning = null;
        try
        {
            var client = clients.CreateClient("sjp");
            var page = await client.GetStringAsync("https://sjp.pl/sl/growy/");
            var match = Regex.Match(page, """href=["'](sjp-(\d{8})\.zip)["']""");
            if (!match.Success) throw new InvalidDataException("SJP.PL nie udostępnił odnośnika do listy do gier.");
            var version = match.Groups[2].Value;
            if (string.CompareOrdinal(version, source.Version) > 0)
            {
                var url = "https://sjp.pl/sl/growy/" + match.Groups[1].Value;
                var bytes = await client.GetByteArrayAsync(url);
                using var archive = new ZipArchive(new MemoryStream(bytes));
                var entry = archive.GetEntry("slowa.txt") ?? throw new InvalidDataException("Brak listy słów w archiwum SJP.PL.");
                if (entry.Length is < 1_000_000 or > 200_000_000)
                    throw new InvalidDataException("Nieprawidłowy rozmiar listy SJP.PL.");
                Directory.CreateDirectory(cache);
                var temporary = Path.Combine(cache, "slowa.tmp");
                entry.ExtractToFile(temporary, true);
                var loaded = LoadWords(temporary);
                if (loaded.Count < 100_000) throw new InvalidDataException("Lista SJP.PL jest niekompletna.");
                source = new DictionarySource(version, url, Hash(temporary));
                path = Path.Combine(cache, $"slowa-{version}.txt");
                File.Move(temporary, path, true);
                var metadata = Path.Combine(cache, "source.json");
                File.WriteAllText(metadata + ".tmp", JsonSerializer.Serialize(source, JsonOptions));
                File.Move(metadata + ".tmp", metadata, true);
            }
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or InvalidDataException)
        {
            warning = "Nie udało się sprawdzić aktualizacji SJP.PL. Używana jest ostatnia zweryfikowana lista.";
            logger.LogWarning(exception, "{Warning} Wydanie: {Version}", warning, source.Version);
        }
        words = LoadWords(path);
        if (words.Count < 100_000) throw new InvalidDataException("Słownik SJP.PL jest niekompletny.");
        Status = new DictionaryStatus(source.Version, "https://sjp.pl/sl/growy/", "CC BY 4.0", words.Count, warning);
        logger.LogInformation("SJP.PL: wydanie {Version}, {Count} słów.", source.Version, words.Count);
    }

    public bool Contains(string word) => words.Contains(word.Trim().Normalize().ToUpperInvariant());

    private static HashSet<string> LoadWords(string path) => File.ReadLines(path)
        .Select(w => w.Trim().Normalize().ToUpperInvariant())
        .Where(w => w.Length is >= 2 and <= 15 && w.All(GameEngine.Alphabet.Contains))
        .ToHashSet(StringComparer.Ordinal);

    private static DictionarySource ReadSource(string folder) =>
        JsonSerializer.Deserialize<DictionarySource>(File.ReadAllText(Path.Combine(folder, "source.json")), JsonOptions)
        ?? throw new InvalidDataException("Brak informacji o pochodzeniu słownika SJP.PL.");

    private static string Hash(string path)
    {
        using var stream = File.OpenRead(path);
        return Convert.ToHexString(SHA256.HashData(stream));
    }

    private static void Verify(string path, string expected)
    {
        if (Hash(path) != expected) throw new InvalidDataException("Suma kontrolna słownika SJP.PL jest nieprawidłowa.");
    }
}
