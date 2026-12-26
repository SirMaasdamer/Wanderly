# Wanderly

Aplikacja na telefon do wspólnego planowania wyjazdów: budżet, wydatki (także w euro), listy do spakowania
i do załatwienia, rozliczenie „kto komu ile”. Każdy ma konto, zakłada wyjazdy i zaprasza do nich ekipę linkiem.

## Dla użytkowników
1. Otwórz adres aplikacji w Safari (iPhone) albo Chrome (Android).
2. Stuknij **Udostępnij → Do ekranu początkowego** (iPhone) albo **Zainstaluj aplikację** (Android).
3. Załóż konto, utwórz wyjazd i w zakładce **Ekipa** wyślij znajomym link z zaproszeniem.

## Stan prac
- [x] Konta, wyjazdy, zaproszenia linkiem, ekipa, osoby bez konta
- [x] Koszty: kategorie, plan / wydane, waluty z kursem NBP, kalkulator paliwa, podział po równo albo ręcznie
- [x] Listy: do spakowania (wspólne i osobiste), do kupienia i załatwienia
- [x] Rozliczenie „kto komu ile” ze spłatami
- [x] Miejsca do zobaczenia na mapie (OpenStreetMap), wyszukiwanie, przypisanie do dnia, nawigacja
- [x] Samouczek, polecanie aplikacji, zgłoszenia błędów i pomysłów z odpowiedziami
- [x] Dania do spróbowania z podpiętymi restauracjami
- [x] Pulpit zależny od etapu wyjazdu, rozliczenie w Kosztach, mapa na cały ekran
- [x] Start od razu z kopii w telefonie, także bez internetu
- [x] Komunikat „Co nowego” po istotnych aktualizacjach
- [x] Bilety i dokumenty (PDF, zdjęcia, Wallet, kody, linki), przy miejscach, dostępne offline, prywatne
- [x] Plan dnia i widok „Dziś”, pogoda (Open-Meteo), pełny tryb offline z kolejką zmian
- [x] Zdjęcia paragonów, szablony list, podsumowanie z eksportem do Excela, ściągawki krajów
- [x] Powiadomienia push (codziennie rano: bilety, terminy, plan dnia)

## Jak to działa
- `web/`: aplikacja (PWA), publikowana na GitHub Pages przez workflow **Publikacja aplikacji**.
- `supabase/migrations/`: schemat bazy z politykami dostępu (RLS).
- `scripts/test.mjs`: testy logiki (`npm test`).
