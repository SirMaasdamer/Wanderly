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
- Dolny pasek: Pulpit, Plan, Miejsca (+ dania), Koszty (+ rozliczenie), Listy. Podstrony (`SUBPAGES`: bilety, ekipa, podsumowanie, kraj)
  wracają do zakładki, z której je otwarto. Nawigacja: zakładki `go(hash, { replace: true })`, „‹” w nagłówku to `goUp()` (cofa w historii do celu). Okienka: `sheet(html, { refresh, key })`;
  okienko otwarte kliknięciem w innym okienku staje się kolejnym poziomem (pasek z „‹ poprzednie” i ✕, wpis w historii).
  `openOnce(key, open)` cofa się, jeśli okienko o tym kluczu jest poziom niżej.
  Po zapisie `closeSheet()` wraca poziom niżej (odświeża go przez `refresh`), `closeAll()` zamyka wszystko; podgląd pliku
  przez `openViewer()`. Główny przycisk formularza w okienku trafia do stopki (wyłączenie: `data-nofoot`).

- Pulpit (`web/dashboard.js`) ma trzy układy według `tripPhase()`: przed wyjazdem, w trakcie, po powrocie. „Zostaje w budżecie” = budżet
  minus wydane i planowane (`summarize().left`), wszędzie tak samo.
- Mapa w Miejscach to podgląd (`preview`: palec przewija stronę), stuknięcie otwiera `openFullMap()` (`S.full`); po zmianach działaj na `activeMap()`.
- Szybki start: ekran rysuje się z kopii w telefonie (`storedSession()`, `adoptCached()`), a `refresh()` dociąga dane w tle i przerysowuje tylko
  przy zmianie i nie w trakcie pisania (`softRepaint()`). Brak sesji zgłoszony przez bibliotekę przy braku sieci nie oznacza wylogowania.
  Zapytania mają limit czasu (`withTimeout`); zapis, który nie zdążył, trafia do kolejki offline.

## Co nowego (komunikat dla użytkowników)
- `CHANGES` w `web/news.js`: okienko raz po aktualizacji z wpisami nowszymi niż ostatnio widziane, cała lista w Koncie → Ostatnie nowości.
- Wpis dostają TYLKO istotne zmiany: nowa funkcja albo coś, co zmieniło miejsce lub działanie. Poprawki błędów, wyglądu i drobiazgi: bez wpisu.
  Najwyżej kilka wpisów na publikację, krótki tytuł i jedno-dwa zdania. `d` = data i godzina publikacji (czas polski), nowsza niż poprzednie.
- Nowy użytkownik widzi samouczek, a nie nowości. Wpisy starsze niż ok. 3 miesiące usuwaj.

## Baza (Supabase, projekt `wanderly`, ref `kgooatbwgpnfabrmuwzl`, eu-central-1)
- Dostęp do wyjazdu ma tylko zalogowany uczestnik (`trip_members`), pilnują tego polityki RLS
  z funkcjami `private.is_member` / `private.is_organizer`. W `trip_members` zalogowani mogą zmieniać tylko
  kolumny `display_name` i `role` (grant na kolumny): `user_id` i `trip_id` zmieniają wyłącznie funkcje.
- Tabele w `private` też mają włączony RLS (bez polityk; czytają je tylko funkcje jako właściciel `postgres`).
  Funkcji `private.is_member`, `is_organizer`, `member_trip` nie odbieraj prawa wykonania: używają ich polityki.
- Zakładanie wyjazdu, zaproszenia i dołączanie: funkcje `create_trip`, `create_invite`, `invite_info`, `join_trip`.
  Baza trzyma tylko skrót SHA-256 tokenu zaproszenia; token jest wyłącznie w linku (`#z=…`).
- Zaproszenia po e-mailu: `trip_email_invites` + `invite_by_email`, `my_invites`, `answer_email_invite` (dopasowanie
  po potwierdzonym adresie konta, `private.my_email()`; maili nie wysyłamy, zaproszenie widać na liście wyjazdów). Na telefonie logowanie po dodaniu ikony,
  w aplikacji „Mam zaproszenie” przyjmuje wklejony link.
- Koszty zapisuje funkcja `save_expense` (koszt + udziały w jednej transakcji, suma udziałów = `amount_pln`).
  Kursy walut: `fx_rate(waluta, data)` pyta NBP (tabela A, rozszerzenie `http`) i trzyma wynik w `private.fx_rates`;
  najwyżej 100 pobrań z NBP dziennie na osobę (`private.fx_log`, odpowiedzi z pamięci się nie liczą).
- Miejsca: tabela `places`; wyszukiwanie `geocode(tekst, lat, lng)` przez Nominatim (User-Agent Wanderly, 1 zapytanie/s,
  w kolejce najwyżej 3 s czekania, pamięć 30 dni w `private.geocode_cache`). Główna droga dodawania: link z Map Google; krótkie linki (maps.app.goo.gl)
  rozwija `resolve_maps_link(url)` (tylko adresy Google Maps), a współrzędne i nazwę wyciąga `logic.js`.
  Wzorzec domen Google jest w dwóch miejscach i musi być taki sam: `isGoogleMaps` (logic.js) i `resolve_maps_link`.
  Mapa w `web/map.js` bez bibliotek, kafelki CARTO Voyager @2x (w CSP `img-src`, podpis © OpenStreetMap © CARTO).
- Dania do spróbowania (`web/dishes.js`, ekran `#w/<id>/dania`, przełącznik w zakładce Miejsca): `dishes` + `dish_places`
  (restauracje, w których danie polecają; klucze złożone `(id, trip_id)` pilnują jednego wyjazdu). Zapis tylko przez
  `save_dish(..., p_new)` w kolejce offline; w aplikacji danie ma listę `place_ids`. Na żywo słuchamy tylko `dishes`.
- Bilety: tabela `tickets` (plik, kod, link, dzień, miejsce, `is_private` = widzi tylko autor) i prywatny kubełek
  `tickets` (ścieżka `<wyjazd>/<uuid>/<nazwa>`; dostęp do pliku daje wpis w tabeli, więc najpierw wpis, potem wysyłka).
  Pobrane pliki trzymamy offline w Cache Storage `wly-tickets` (service worker czyści tylko cache `wanderly-…`).
- Plan dnia: `plan_items` + godziny `places.start_time`, `tickets.at_time`; oś dnia składa `buildDay()` (logic.js), ekran w `web/plan.js`.
- Tryb offline (`web/offline.js`): zapisy przez `mutate()`; bez sieci trafiają do kolejki `wly_outbox` i wysyłają się po powrocie.
  Nowe wpisy dostają id z telefonu (`crypto.randomUUID`), insert = upsert z ignoreDuplicates, koszt = `save_expense(..., p_new_id)`.
- Pogoda: `web/weather.js` (Open-Meteo forecast + archiwum rok wcześniej, w CSP `connect-src`).
- Paragony: `expenses.receipt_path` + prywatny kubełek `receipts` (dostęp przez wpis kosztu). Szablony list: `list_templates` (własne),
  gotowe w `web/extras.js`. Ściągawki krajów: `web/countries.js` (dane statyczne, `trips.country`).
- Powiadomienia: `push_subscriptions` (zapis przez `save_push_subscription`, tylko adresy usług push przeglądarek:
  `private.push_endpoint_ok` w bazie i `PUSH_HOST` w funkcji, oba wzorce takie same), funkcja Edge `daily-push`
  (`supabase/functions/daily-push`, verify_jwt=false, własna autoryzacja): szyfrowanie Web Push i VAPID bez bibliotek.
  Klucze VAPID generuje funkcja przy pierwszym użyciu (prywatny w Vault, publiczny w `app_config`), sekret harmonogramu
  `push_cron_secret` w Vault; pg_cron `wanderly-daily-push` woła funkcję codziennie o 7:00 UTC. Test powiadomień najwyżej
  raz na minutę (`push_test_slot`, tylko dla service_role). Błędy funkcja zwraca ogólnym komunikatem, szczegóły są w logach.
  Kod funkcji w repo = wdrożony.
- Zgłoszenia: tabela `feedback` (każdy widzi swoje), autor aplikacji w `private.admins` (wpisany ręcznie, poza migracjami)
  widzi wszystkie przez `feedback_all()` i odpowiada przez `feedback_answer()`.
- Kwoty w logice liczymy w groszach (`cents`), żeby rozliczenie zawsze się sumowało.
- Migracje zapisuj w `supabase/migrations/<wersja>_<nazwa>.sql` dokładnie tak, jak zostały zastosowane
  (wersja z `supabase_migrations.schema_migrations`).
- Po każdej migracji: test RLS na dwóch-trzech udawanych użytkownikach w transakcji z `rollback` i przegląd advisorów.

## Konta i hasła
- Nowe hasło: co najmniej 10 znaków, litery i cyfry: `passwordProblem()` w logic.js, to samo ustawione w Supabase Auth
  (Authentication → Sign In / Providers → Email). Pola haseł przez `pwField()` w app.js (przycisk pokaż/ukryj, `pw-toggle`).
- Wylogowanie czyści z telefonu wszystkie klucze `wly_` (kopie wyjazdów, zaproszenia, kolejkę zmian) i bilety offline;
  zostają tylko `wly_theme`, `wly_noinstall`, `wly_news_seen` i `wly_tour_…`. Przy niewysłanych zmianach najpierw pyta.

## Publikacja
- Testy przed commitem: `npm test`. W testach przeglądarkowych (Playwright sync) czekaj przez `page.wait_for_timeout`,
  nie `time.sleep` — inaczej podstawione odpowiedzi bazy nie dochodzą.
- Po KAŻDEJ zmianie plików w `web/` podbij `wanderly-vN` w `web/sw.js`: aplikacja działa z pamięci telefonu, więc bez tego nikt nie dostanie
  zmian. Nowe pliki dopisz do `SHELL` (pilnuje tego test). Nowa wersja pobiera się w tle i strona przeładowuje się sama po starcie.
- Push na `main` publikuje folder `web/` na GitHub Pages (workflow **Publikacja aplikacji**).

## Prywatność
- Repozytorium jest publiczne: żadnych tokenów zaproszeń, haseł, danych wyjazdów ani adresów e-mail
  (także w testach). Klucz `sb_publishable_…` w `web/config.js` jest publiczny z założenia.
