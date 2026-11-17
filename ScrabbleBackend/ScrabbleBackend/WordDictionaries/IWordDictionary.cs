namespace ScrabbleBackend.WordDictionaries;

public interface IWordDictionary
{
    bool Contains(string word);
    IEnumerable<string> Words { get; }
}
