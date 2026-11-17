# Scrabble po polsku

Grywalna wersja dla dwóch graczy z polskimi płytkami i słownikiem SJP.PL.

## Tryby

- **Przy jednym stole**: osobne podstawki i ekran przekazania urządzenia.
- **Z komputerem**: bot układa legalne słowa i krzyżówki, a gdy nie znajdzie
  ruchu, wymienia płytki lub pasuje. Wyszukuje słowa do 8 liter i wybiera
  najlepszy znaleziony ruch w limicie około 1,2 s; nie jest botem turniejowym.
- **Online**: gospodarz tworzy pokój i przekazuje kod drugiej osobie.
  Obie osoby otwierają **ten sam adres aplikacji**. Serwer sprawdza ruchy;
  przeciwnik nie otrzymuje zawartości Twojej podstawki. Stan odświeża się co 2 s.

## Uruchomienie lokalne

Wymagania: .NET SDK 10, Node.js zgodny z Angular 22 i npm.

Pierwszy terminal, z katalogu repozytorium:

```powershell
dotnet run --project .\ScrabbleBackend\ScrabbleBackend\ScrabbleBackend.csproj
```

Drugi terminal:

```powershell
Set-Location .\ScrabbleFrontend
npm ci
npm start
```

Otwórz `http://localhost:4200`. Proxy Angulara kieruje żądania do backendu
na porcie 5000. Backend musi działać także dla trybu lokalnego i bota.
Pierwszy start wczytuje duży słownik i indeks bota, więc może chwilę potrwać.

## Dwa komputery / internet

Najprostsze wdrożenie to jeden serwer udostępniający zarówno interfejs, jak i API:

```powershell
.\scripts\Publish.ps1
Set-Location .\publish
dotnet .\ScrabbleBackend.dll --urls http://0.0.0.0:5000
```

W sieci lokalnej otwórz na obu urządzeniach `http://ADRES-IP-SERWERA:5000`
i zezwól na ten port w zaporze serwera. Przez internet aplikację trzeba
umieścić na publicznie dostępnym serwerze **za HTTPS**, np. za reverse proxy.
Kod pokoju nie udostępnia automatycznie komputera przez NAT i nie łączy
dwóch osobnych instalacji backendu. Nie trzeba udostępniać serwera Angular CLI.

Klucz dostępu zapisuje się w `sessionStorage` danej karty. Odświeżenie strony
przywraca partię; zamknięcie karty lub rozpoczęcie nowej gry może utracić dostęp.
Do sprawdzenia online na jednym komputerze użyj dwóch niezależnych kart
otwartych od adresu głównego, nie kopii karty z już zapisaną sesją.

Partie są zapisywane atomowo w `App_Data\games` i przeżywają restart serwera.
Przy uruchamianiu i tworzeniu partii usuwane są zapisy nieaktywne od 7 dni.
Limit serwera to 500 zapisanych partii. `App_Data` zawiera prywatne klucze —
nie publikuj go ani nie dodawaj do Git. Zachowaj ten katalog przy aktualizacji.

## Słownik internetowy SJP.PL

Źródłem jest **oficjalna lista do gier**, nie zbiór definicji ani OSPS:
<https://sjp.pl/sl/growy/>.

- Dołączono niezmienioną listę z wydania **2026-11-01** oraz informacje
  o pochodzeniu i sumie SHA-256.
- Przy uruchomieniu backend sprawdza SJP.PL i pobiera nowszą listę, jeśli istnieje.
  Zaktualizowana kopia trafia do `App_Data\dictionary`.
- Gdy internet/SJP.PL nie działa, używana jest ostatnia zweryfikowana lista;
  ostrzeżenie pojawia się w logach i w `GET /api/dictionary`.
- `GET /api/dictionary` podaje wydanie, źródło, licencję i liczbę wczytanych słów.
- Backend sprawdza **każde** nowe słowo, również krzyżówki i odmiany.
  Nie odrzuca poprawnych słów z powodu wielkich liter lub polskich znaków.
- Licencja słownika: **CC BY 4.0**, autor: **SJP.PL**,
  <https://creativecommons.org/licenses/by/4.0/>.
  Szczegóły: [NOTICE.txt](ScrabbleBackend/ScrabbleBackend/WordDictionaries/WordLists/NOTICE.txt).

## Zasady i obsługa

Plansza 15 × 15, 100 polskich płytek, 7 na podstawce. Kliknij literę, a następnie
pole lub przeciągnij płytkę. Kliknięcie płytki oczekującej zwraca ją na podstawkę.
Blank wymaga wyboru litery i zawsze jest wart 0 pkt. Podgląd punktów nie oznacza
jeszcze zatwierdzenia słowa przez słownik.

Pierwsze słowo musi przechodzić przez środek (2W). Premie działają tylko na nowe
płytki, we wszystkich tworzonych słowach. 7 płytek w ruchu daje 50 pkt premii.
Wymiana wymaga 7 płytek w worku; nowe litery losuje się przed zwrotem starych.
Pas i wymiana zużywają turę.

Partia kończy się po opróżnieniu worka i podstawki jednego gracza albo po
6 kolejnych turach bez punktów. Niewyłożone litery są odejmowane; przy wyjściu
gracz otrzymuje dodatkowo wartość pozostałych liter przeciwnika.
Można również poddać partię podczas swojej tury.

## Sprawdzenie projektu

```powershell
dotnet test .\ScrabbleBackend\ScrabbleBackend.sln
Set-Location .\ScrabbleFrontend
npm test -- --watch=false
npm run build
```

Testy obejmują punktację, krzyżówki, blanki, wymiany, koniec gry, bota,
odrębne podstawki, autoryzację pokoi, ochronę przed powtórzonymi ruchami
i odtworzenie partii z dysku.

Nieoficjalna implementacja gry; nie jest powiązana z właścicielami marki Scrabble.
