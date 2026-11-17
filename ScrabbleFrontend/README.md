# Interfejs Scrabble po polsku

Angularowy interfejs trzech trybów: lokalnego, z botem i online.

Instrukcja uruchomienia obu aplikacji, wdrożenia przez internet, opis zasad
i źródła słownika: [README projektu](../README.md).

```powershell
npm ci
npm start
npm test -- --watch=false
npm run build
```

Serwer deweloperski: `http://localhost:4200`.
Proxy przekazuje `/api` i `/words` do `http://127.0.0.1:5000`.
Walidacja słów i autorytatywny stan gry znajdują się w backendzie .NET.
