# Wanderly – zasady pracy nad aplikacją

Specyfikacja produktu: dokument „Aplikacja do planowania wyjazdów – specyfikacja”
(https://claude.ai/artifact/3iJvE2JnhbWTyhmEfDxak7). Właściciel projektu nie programuje: Claude pisze kod,
zakłada bazę i publikuje; właściciel testuje na telefonie i decyduje o funkcjach.

## Budowa
- Aplikacja to PWA w czystym JavaScripcie, w folderze `web/`, wzorowana na Domowniku (repozytorium `obiady-na-zapas`).
- Biblioteki leżą w `web/vendor/` (bez CDN); CSP w `web/index.html` pozwala tylko na kod z tej strony i połączenia z Supabase.
- Bez skryptów inline i atrybutów `onclick`: zdarzenia przez `data-act` / `data-form` w `web/app.js`.
- Każdy tekst od użytkownika wstawiany do HTML przechodzi przez `esc()` z `web/logic.js`.
- Logika bez DOM i bez bazy trafia do `web/logic.js` i dostaje testy w `scripts/test.mjs`.

## Baza (Supabase, projekt `wanderly`, ref `kgooatbwgpnfabrmuwzl`, eu-central-1)
- Dostęp do wyjazdu ma tylko zalogowany uczestnik (`trip_members`), pilnują tego polityki RLS
  z funkcjami `private.is_member` / `private.is_organizer`.
- Zakładanie wyjazdu, zaproszenia i dołączanie: funkcje `create_trip`, `create_invite`, `invite_info`, `join_trip`.
  Baza trzyma tylko skrót SHA-256 tokenu zaproszenia; token jest wyłącznie w linku (`#z=…`).
- Koszty zapisuje funkcja `save_expense` (koszt + udziały w jednej transakcji, suma udziałów = `amount_pln`).
  Kursy walut: `fx_rate(waluta, data)` pyta NBP (tabela A, rozszerzenie `http`) i trzyma wynik w `private.fx_rates`.
- Kwoty w logice liczymy w groszach (`cents`), żeby rozliczenie zawsze się sumowało.
- Migracje zapisuj w `supabase/migrations/<wersja>_<nazwa>.sql` dokładnie tak, jak zostały zastosowane
  (wersja z `supabase_migrations.schema_migrations`).
- Po każdej migracji: test RLS na dwóch-trzech udawanych użytkownikach w transakcji z `rollback` i przegląd advisorów.

## Publikacja
- Testy przed commitem: `npm test`.
- Po zmianie plików w `web/` podbij nazwę pamięci podręcznej w `web/sw.js` (`wanderly-vN`).
- Push na `main` publikuje folder `web/` na GitHub Pages (workflow **Publikacja aplikacji**).

## Prywatność
- Repozytorium jest publiczne: żadnych tokenów zaproszeń, haseł, danych wyjazdów ani adresów e-mail
  (także w testach). Klucz `sb_publishable_…` w `web/config.js` jest publiczny z założenia.
