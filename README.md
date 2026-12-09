# Wanderly

Aplikacja na telefon do wspólnego planowania wyjazdów: budżet, wydatki (także w euro), listy do spakowania
i do załatwienia, rozliczenie „kto komu ile”. Każdy ma konto, zakłada wyjazdy i zaprasza do nich ekipę linkiem.

## Dla użytkowników
1. Otwórz adres aplikacji w Safari (iPhone) albo Chrome (Android).
2. Stuknij **Udostępnij → Do ekranu początkowego** (iPhone) albo **Zainstaluj aplikację** (Android).
3. Załóż konto, utwórz wyjazd i w zakładce **Ekipa** wyślij znajomym link z zaproszeniem.

## Stan prac
- [x] Konta, wyjazdy, zaproszenia linkiem, ekipa, osoby bez konta
- [ ] Koszty: kategorie, plan / wydane, euro, kalkulator paliwa
- [ ] Listy: do spakowania, do kupienia i załatwienia
- [ ] Rozliczenie „kto komu ile”
- [ ] Praca bez zasięgu, paragony

## Jak to działa
- `web/`: aplikacja (PWA), publikowana na GitHub Pages przez workflow **Publikacja aplikacji**.
- `supabase/migrations/`: schemat bazy z politykami dostępu (RLS).
- `scripts/test.mjs`: testy logiki (`npm test`).
