# Zadanie: logowanie trenera i zawodników przez Supabase

Strona w tym folderze (index.html, assets/app.js, assets/style.css) działa już według spec.md. Teraz zbuduj rozdział 13 spec.md: konto drużyny, logowanie trenera i zawodników, uprawnienia i zakładkę „Panel trenera”. Serwerem jest **Supabase**. Ja sam wkleję migracje SQL do Supabase (SQL Editor), więc Twoim zadaniem jest napisać kod strony i pliki migracji.

Najpierw przeczytaj CAŁY spec.md (szczególnie rozdziały 0, 10, 12 i 13) oraz obecny kod warstwy danych w assets/app.js (`store`, `write`, `put`/`upd`/`del`, `listen`, tryby `local` i `shared`). Potem zrób listę zadań.

## Ustalenia (traktuj je jako obowiązujące, nawet gdy rozdział 13 mówi inaczej)

**Konto i logowanie**
- Trener zakłada drużynę: nazwa drużyny, **swój e-mail**, hasło trenera, hasło grupowe. Trener loguje się e-mailem i hasłem, bo dzięki temu działa „Nie pamiętam hasła” (reset przez e-mail z Supabase). Strona przekierowuje wtedy z powrotem na siebie.
- Drużyna dostaje **kod drużyny**: 6 znaków bez mylących (bez 0/O/1/I/L), np. „K7P2QX”. Zawodnicy logują się kodem, nie nazwą, bo nazwy szkół się powtarzają.
- Trener dodaje zawodnika w Składzie jak dotąd. Zawodnik automatycznie dostaje **login**: imię, a gdy się powtarza, imię i inicjał nazwiska („Ola”, „OlaN”, potem „OlaN2”). Login jest unikalny w drużynie i nie zależy od wielkości liter. Trener może go zmienić w Panelu trenera.
- **Pierwsze logowanie zawodnika:** kod drużyny + login + hasło grupowe. Jeśli się zgadzają, a konto czeka na pierwsze logowanie, strona od razu prosi o **własne hasło** (min. 8 znaków, wpisane dwa razy). Dopiero wtedy powstaje konto w Supabase Auth.
- **Kolejne logowania:** kod + login + własne hasło. Hasło grupowe nie działa dla konta, które ma już własne hasło.
- Konta zawodników w Supabase Auth mają **sztuczny e-mail** zbudowany z losowego id zawodnika (np. `p-<uuid>@gracze.womy.app`), nigdy z imienia. Strona pobiera go funkcją RPC po podaniu kodu i loginu. Potwierdzanie e-maili w Supabase będzie wyłączone.
- **Reset hasła zawodnika** robi trener jednym przyciskiem. Konto wraca wtedy do stanu „Czeka na pierwsze logowanie”, a użytkownik Auth zostaje usunięty funkcją SECURITY DEFINER, bez klucza `service_role`.
- Brute force: maks. 10 nieudanych prób hasła grupowego na kod + login w ciągu 15 minut, liczonych w tabeli w bazie. Potem komunikat „Za dużo prób. Spróbuj za 15 minut.”
- Sesja zostaje po zamknięciu przeglądarki (domyślne zachowanie supabase-js) aż do „Wyloguj”.

**Uprawnienia** (sprawdzane w bazie przez RLS i funkcje, a nie tylko ukryte w interfejsie)
- **Trener:** wszystko oraz Panel trenera. Schemat ma pozwalać na kilku trenerów w drużynie, ale interfejs dodawania drugiego trenera nie jest teraz potrzebny.
- **Statystyk** (zawodnik z uprawnieniem nadanym przez trenera): jak zawodnik, a do tego zapis i edycja meczów.
- **Zawodnik:**
  - widzi wszystkie zakładki oprócz Panelu trenera,
  - zaznacza tylko własną obecność, przez funkcję RPC, bez prawa do edycji wydarzenia,
  - dodaje filmy i usuwa tylko własne,
  - Skład, Kalendarz, Rywale i Mecze widzi tylko do odczytu: bez +, ołówków, „Usuń” i pól edycji,
  - kłódka na boisku i przeciąganie żetonów są tylko dla trenera.
- Pole „Jestem” w nagłówku znika po zalogowaniu. Zamiast niego jest imię zalogowanej osoby z rolą i przycisk „Wyloguj”. Wszystko, co dziś korzysta z „Jestem” (obecność, autor filmu, kto może usuwać), korzysta teraz z zalogowanej osoby.

**Dane**
- Zostaw obecny model dokumentów (kolekcje z rozdziału 12.2). W Supabase jedna tabela `docs`:
  - kolumny `team_id`, `coll`, `id`, `data jsonb`, `updated_at`, `updated_by`, klucz główny (`team_id`, `coll`, `id`),
  - RLS według ról jak wyżej,
  - włączony Realtime, żeby zmiany przychodziły na żywo.
- Dodaj do `store` trzeci tryb **`supabase`** z tymi samymi funkcjami `put`/`upd`/`del`/`listen`, żeby reszta kodu prawie się nie zmieniła. Operacja `upd` scala jsonb głęboko po stronie bazy (funkcja RPC) albo klienta. Wybierz bezpieczniej: bez gubienia równoległych zmian.
- **Filmy:**
  - prywatny bucket Storage `clips`, ścieżka `<team_id>/<id>.<rozszerzenie>`, limit 50 MB na plik, tylko typy `video/*`,
  - polityki: członkowie drużyny czytają, wgrywają do folderu swojej drużyny i usuwają swoje, trener usuwa wszystkie,
  - odtwarzanie przez podpisane URL (`createSignedUrl`, ważne np. 1 godzinę),
  - w spec i komunikatach limit 32 MB zmienia się w trybie supabase na 50 MB.
- Tryb lokalny zostaje: gdy nie ma konfiguracji Supabase, strona działa bez logowania, dokładnie jak teraz.
- Trener może przenieść stare dane: „Wczytaj kopię” w Panelu trenera wgrywa plik .json kopii do Supabase (bez plików filmów).

**Panel trenera:** zakładka `#trener`, ostatnia na pasku, widoczna tylko dla trenera (na telefonie siatka zakładek ma się dalej mieścić). Zawartość jak w rozdziale 13.3:
- **Drużyna:** nazwa drużyny (przeniesiona ze Składu) oraz kod drużyny z przyciskiem „Kopiuj”.
- **Hasła:** zmiana hasła grupowego, zmiana hasła trenera (z obecnym hasłem).
- **Konta zawodników:** login (do edycji), stan konta, ostatnie logowanie, „Resetuj hasło” z potwierdzeniem, przełącznik „Statystyk”.
- **Kopia zapasowa:** przeniesiona ze Składu.
- **„Wyloguj”** oraz **„Usuń drużynę”**: z potwierdzeniem przez wpisanie nazwy drużyny, usuwa też pliki filmów i konta zawodników.

**Ekran logowania** (gdy Supabase jest skonfigurowane, a nikt nie jest zalogowany): w stylu strony (rozdział 2), dwie zakładki „Zawodnik” i „Trener”, link „Załóż drużynę” (dla trenera) i „Nie pamiętam hasła” (dla trenera). Zawodnikowi bez hasła podpowiedź: „Pierwszy raz? Wpisz hasło grupowe od trenera.” Wszystkie napisy po polsku, komunikaty błędów jasne („Zły kod drużyny, login albo hasło.”).

## Pliki do napisania

1. **`supabase/migrations/`**: pliki SQL numerowane po kolei (`001_…sql`, `002_…sql`, …), każdy do wklejenia w SQL Editor w tej kolejności:
   - tabele: drużyny (hasło grupowe jako hash `crypt(…, gen_salt('bf'))` z pgcrypto), członkowie i role, konta zawodników, próby logowania, `docs`,
   - RLS na każdej tabeli (domyślnie wszystko zabronione),
   - funkcje RPC (SECURITY DEFINER z `set search_path = public`, z `grant execute` tylko tym rolom, które ich potrzebują),
   - trigger nadający login nowemu zawodnikowi,
   - bucket `clips` z politykami,
   - Realtime dla `docs`.

   Migracje mają się dać wkleić **ponownie bez błędu** (`if not exists`, `create or replace`, `drop policy if exists`). Na górze każdego pliku krótki komentarz po polsku, co robi.
2. **`assets/config.js`**: `window.WOMY_SUPABASE = { url: '', anonKey: '' }`. Puste wartości oznaczają tryb lokalny. Klucz anon jest publiczny, chroni go RLS. Nigdy nie używaj klucza `service_role` w kodzie strony.
3. **supabase-js** dołączony z CDN w przypiętej wersji (`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.x.x/dist/umd/supabase.min.js`) zwykłym `<script>`, przed config.js i app.js. Strona dalej ma działać z dysku (`file://`) i na GitHub Pages. To jedyny wyjątek od zasady „bez bibliotek”.
4. **`SUPABASE.md`**: instrukcja dla mnie krok po kroku, po polsku:
   - założenie projektu,
   - kolejność wklejania migracji,
   - wyłączenie „Confirm email” (Authentication → Sign In / Providers → Email),
   - ustawienie Site URL i Redirect URLs (adres GitHub Pages i ewentualnie localhost),
   - skąd wziąć URL i klucz anon do config.js,
   - jak sprawdzić, że działa: założyć drużynę, dodać zawodnika, zalogować się nim w oknie incognito,
   - uwaga: darmowy projekt usypia się po tygodniu bez używania.
5. Zmiany w index.html, app.js i style.css.

## Zasady pracy

- Pisz etapami, po każdym etapie `node --check assets/app.js`.
- Każdy tekst od użytkownika trafia na stronę przez `esc()` albo `textContent`.
- Nie zostawiaj haseł w localStorage ani w konsoli.
- Sprawdź RLS „na papierze”: dla każdej tabeli i operacji wypisz, kto może, i upewnij się, że:
  - zawodnik nie zmieni cudzej obecności, składu, meczu ani cudzego filmu,
  - nikt spoza drużyny nie zobaczy jej danych,
  - nikt nie odczyta hashy haseł.
- Tryb lokalny (bez config) ma działać tak jak przed zmianą: sprawdź go w przeglądarce, jeśli masz Playwright.
- Na koniec **zaktualizuj spec.md**:
  - rozdział 13 ma opisywać zbudowaną funkcję (bez „planowane”),
  - usuń zdanie o niebudowaniu rozdziału 13 z „Jak czytać” i z rozdziału 0,
  - dopisz `config.js`, `supabase/` i `SUPABASE.md` do tabeli plików w 0.1,
  - dopisz tryb supabase do 0.3 i 12.

  Spec ma być samym opisem strony, bez dat i historii zmian.
- Podsumuj krótko:
  - listę migracji w kolejności wklejania,
  - co muszę kliknąć w panelu Supabase,
  - co sprawdziłeś,
  - decyzje, które podjąłeś sam.
