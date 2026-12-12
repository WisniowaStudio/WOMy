# WOMy – specyfikacja strony „Centrum drużyny siatkówki”

**Jak czytać ten dokument**

- Tekst w „cudzysłowie” to **dokładny napis na stronie**, łącznie z wielkością liter i interpunkcją.
- `kod` to identyfikator w kodzie: klasa CSS, `id`, nazwa pola danych albo akcji (`data-act`).
- Kolory są podane jako *jasny motyw / ciemny motyw*. Jedna wartość oznacza, że kolor jest taki sam w obu motywach.
- Współrzędne na boisku: **x** od 0 (lewa linia boczna) do 1 (prawa), **y** od 0 (siatka) do 1 (linia końcowa naszej połowy). Patrzymy z naszej strony, siatka jest na górze.
- „Telefon” to szerokość okna poniżej podanego progu, „komputer” to szerokość powyżej.
- Rozdział 13 opisuje tryb z logowaniem (Supabase). Działa tylko wtedy, gdy `assets/config.js` ma adres i klucz projektu. Bez tego strona działa jak w rozdziałach 3–12 bez zmian.

---

## 0. Pliki i technologia

### 0.1 Pliki strony

| Plik | Zawartość |
|---|---|
| `index.html` | cały układ: nagłówek, pasek zakładek, sekcje wszystkich zakładek (`<section class="view" id="v-…">`, ukryte poza aktywną), stopka, `#toast` |
| `assets/style.css` | wszystkie style |
| `assets/app.js` | cała logika |
| `assets/config.js` | `window.WOMY_SUPABASE = { url: '', anonKey: '' }`. Puste wartości oznaczają tryb lokalny. Wpisany adres projektu i publiczny klucz anon (albo publishable) włączają tryb Supabase (rozdział 13). Nigdy nie wpisuje się tu klucza `service_role` ani `secret` |
| `supabase/migrations/001_tabele.sql` … `007_email_trenera.sql` | kod SQL dla bazy Supabase, wklejany po kolei w SQL Editor (punkt 13.8). Każdy plik zaczyna się krótkim komentarzem po polsku i można go wkleić ponownie bez błędu |
| `SUPABASE.md` | instrukcja po polsku: założenie projektu, kolejność migracji, wyłączenie „Confirm email”, gdzie znaleźć adres i klucz, adres strony i poczta dla linku „Nie pamiętam hasła”, jak sprawdzić działanie, przejście drużyn ze starszej wersji, usypianie darmowego projektu |
| `assets/icon.svg` | ikona 512×512: granatowy kwadrat `#123b73` z zaokrągleniem 112, na nim pomarańczowe boisko `#ef8a3a` z ciemniejszym pasem przy siatce `#e67d2e`, biała siatka u góry i żółta piłka `#ffd23f` z białą obwódką i granatowymi szwami |
| `manifest.webmanifest` | nazwa „Centrum drużyny siatkówki”, krótka nazwa „Drużyna”, `lang` pl, `display` standalone, `start_url` i `scope` „./”, tło `#ffffff`, kolor motywu `#123b73`, ikona `assets/icon.svg` (`sizes` any) |
| `README.md` | strona główna repozytorium, bez instrukcji: tytuł „Centrum drużyny siatkówki”, pod nim duży link do strony `https://nikodynn.github.io/WOMy/`, jedno zdanie o drużynie i WOMY z informacją, że logujemy się loginem i hasłem od trenera, tabela zakładek (krótki opis każdej), a na dole drobnym drukiem odnośniki do `SUPABASE.md` i `spec.md` |
| `.nojekyll` | pusty plik dla GitHub Pages |
| `.gitignore` | pliki z promptami (`prompt*.md`, `*prompt*.md`) zostają tylko lokalnie i nie trafiają do repozytorium |

### 0.2 Technologia

- Czysty HTML, CSS i JavaScript, **bez frameworków, bibliotek, npm i kroku budowania**. Zasoby z internetu to czcionki z Google Fonts i jedyny wyjątek od zasady „bez bibliotek”: **supabase-js** w przypiętej wersji 2.120.0 z CDN jsDelivr (`@supabase/supabase-js@2.120.0/dist/umd/supabase.js`, z atrybutami `integrity` i `crossorigin="anonymous"`). Bez internetu strona działa z czcionką zapasową, a w trybie lokalnym nie potrzebuje supabase-js.
- Strona musi działać po **dwukrotnym kliknięciu `index.html`** (adres `file://`) oraz na GitHub Pages. Dlatego skrypty są dołączone zwykłymi `<script … defer>`, a nie jako moduły ES, w kolejności: supabase-js, `assets/config.js`, `assets/app.js`. Strona nie pobiera żadnych własnych plików przez `fetch`.
- `<html lang="pl">`, `<meta name="viewport" content="width=device-width, initial-scale=1">`, `<meta name="theme-color" content="#123b73">`, link do manifestu i ikony, tytuł karty „Centrum drużyny siatkówki”.
- Zakładki działają przez adres po `#` (zdarzenie `hashchange`), bez przeładowania strony.
- Każda zakładka ma jedną funkcję rysującą jej treść od nowa ze stanu danych. Kliknięcia obsługuje jedno nasłuchiwanie na `<main>`, które czyta atrybut `data-act` przycisku. Formularze są rozpoznawane po `id` (`#mf` nowy mecz, `#nsf` następny set, `#evf` wydarzenie, `#rvf` rywal, `#pf` zawodnik, `#hf` film).
- Identyfikatory nowych dokumentów: 8 losowych znaków `[a-z0-9]`.
- Tekst od użytkownika (nazwiska, notatki, tytuły) zawsze trafia na stronę przez funkcję zamieniającą `& < > " '` na encje albo przez `textContent`. Linki od użytkownika są dopuszczane tylko z `https://`.
- Daty zapisane jako tekst `RRRR-MM-DD` w czasie lokalnym. Skróty miesięcy: sty, lut, mar, kwi, maj, cze, lip, sie, wrz, paź, lis, gru. Skróty dni: nd, pn, wt, śr, cz, pt, sb.

### 0.3 Warstwa danych

Cała strona korzysta z jednej warstwy danych z czterema operacjami: **nasłuchiwanie kolekcji** (wywołanie przy każdej zmianie z pełną listą dokumentów), **zapis** dokumentu (`put`), **scalenie** pól (`upd`, zagnieżdżone obiekty scalane głęboko) i **usunięcie** (`del`). Kolekcje: `players`, `events`, `matches`, `rivals`, `cfg`, `checks`, `clips` (pola w punkcie 12.2).

**Tryb lokalny (domyślny, obowiązkowy):**
- localStorage, klucz `druzyna-siatkowka-v1`, wartość JSON `{ kolekcja: { id: dokument } }`.
- Zdarzenie `storage` odświeża dane w innych kartach tej samej przeglądarki.
- Osobne klucze localStorage: `me` (wybór „Jestem”: id zawodnika, `"trener"` albo pusty tekst) i `am` (id aktywnego meczu albo `null`), oba jako JSON. We wszystkich trybach są też klucze `podglad`, `podglad_przyjecie` i `szkic_przyjecie` (punkt 12.1).
- Pliki filmów: IndexedDB, baza `womy-filmy`, wersja 1, magazyn obiektów `v`, klucz = pole `lid` wpisu, wartość = plik wideo. Odtwarzanie przez `URL.createObjectURL`.
- Gdy przeglądarka nie pozwala zapisać, komunikat „Przeglądarka nie pozwala zapisać danych na tym urządzeniu.”

**Tryb wspólny (opcjonalny):** gdy strona jest otwarta jako artefakt w Claude, istnieje `window.claude.use(nazwa)`, które zwraca obietnicę z obiektem albo `null`:
- `use('db')`: `collection(c).doc(id).set(d)`, `.update(patch)`, `.delete()` oraz `collection(c).onSnapshot(snap => …, err => …)`, gdzie `snap.docs[i].id`, `snap.docs[i].data()` i `snap.metadata.fromCache`. Błędy mają pole `code` (`invalid_argument` = brak uprawnień, `quota_exceeded` = baza pełna),
- `use('assets')`: `upload(blob)` → `{ id, url }` (plik serwowany pod `/_blob/` + id), `delete(id)`. Błędy: `unsupported_type` (pokazać `message` bez zmian), `quota_exceeded`, `not_found`,
- `use('downloads')`: `save({ filename, data })`. Odmowa użytkownika ma `code` `declined`.

Gdy `window.claude` nie istnieje albo zwraca `null`, strona działa w trybie lokalnym. Brak trybu wspólnego nigdy nie blokuje strony.

**Tryb Supabase (z logowaniem):** gdy `assets/config.js` ma niepuste `url` i `anonKey`, strona nie używa trybu lokalnego ani wspólnego. Te same cztery operacje działają na tabeli `docs` w Supabase:
- jeden wiersz = jeden dokument: `team_id`, `coll`, `id`, `data` (jsonb), `updated_at`, `updated_by`; klucz główny (`team_id`, `coll`, `id`),
- `put`: zapis całego dokumentu (`upsert`; zawodnik może tylko dodać nowy wpis, np. swój film),
- `upd`: funkcja bazy `doc_merge`, która scala zmianę głęboko po stronie serwera, więc dwie osoby zmieniające różne pola tego samego dokumentu nie nadpisują się nawzajem. Zawodnik zmienia swoją obecność funkcją `set_attendance`,
- `del`: usunięcie wiersza; gdy reguły bazy nie pozwolą, pojawia się komunikat o braku uprawnień,
- nasłuchiwanie: po zalogowaniu strona wczytuje wszystkie dokumenty drużyny (paczkami po 1000) i słucha zmian przez Supabase Realtime (`postgres_changes` z filtrem `team_id`). Po każdym ponownym połączeniu i po powrocie do karty po ponad minucie dane wczytują się od nowa,
- uprawnienia sprawdza baza (RLS i funkcje), nie tylko wygląd strony (punkt 13.4),
- filmy: prywatny bucket `clips` (punkt 13.5),
- przed zalogowaniem strona nie pokazuje żadnych danych drużyny. Wylogowanie czyści dane z pamięci strony.

### 0.4 Gotowe, gdy

- `index.html` otwarty z dysku działa bez błędów w konsoli przeglądarki.
- Każda zakładka działa zgodnie z rozdziałami 3–10, a wszystkie napisy są dokładnie takie jak w tym dokumencie.
- Dane zostają po odświeżeniu strony. Kopia zapasowa pobrana i wczytana na czystej przeglądarce odtwarza te same dane.
- Na szerokościach 360, 390, 768 i 1280 px, w jasnym i ciemnym motywie, nic nie wystaje poza ekran i żaden napis nie jest ucięty.
- Wszystko obsłużysz klawiaturą, a fokus jest widoczny.
- Przy ustawieniu systemu „ogranicz ruch” nie ma animacji.
- Z pustym `assets/config.js` strona działa dokładnie jak bez logowania. Z wypełnionym działa scenariusz z punktu 13.9.
- Próba na skróty: dodaj 7 zawodników z pozycjami (pierwszy skład wypełnia się sam), sprawdź R1–R6 i animację, rozegraj set z zapisem przyjęć, ataków i jednej zmiany, cofnij akcję, zakończ mecz, obejrzyj Statystyki, dodaj wydarzenie z obecnością, rywala i film (plik i link).

---

## 1. Cel i użytkownicy

Strona szkolnej drużyny siatkarskiej przygotowującej się do **WOMY – Warszawskiej Olimpiady Młodzieży**. System gry: **5-1 z libero**. Za rozgrywającym zawsze stoi przyjmujący. Strona nie objaśnia zasad siatkówki, bo drużyna je zna.

| Kto | Co robi |
|---|---|
| Trener | Ustawia skład i ustawienie wyjściowe, dodaje terminy, prowadzi notatki o rywalach, przesuwa pozycje przyjęcia na boisku i zapisuje je dla drużyny. |
| Zawodnicy | Sprawdzają ustawienia, zaznaczają obecność. |
| Osoba na ławce | Zapisuje mecz na żywo: punkty, akcje zawodników i zmiany. |

---

## 2. System wyglądu

### 2.1 Kolory (zmienne CSS)

| Zmienna | Jasny | Ciemny | Do czego |
|---|---|---|---|
| `--bg` | `#ffffff` | `#0b1626` | tło strony, pola formularzy |
| `--ink` | `#0f1c2e` | `#eef2f8` | tekst główny, wybrane chipy |
| `--mut` | `#5a6678` | `#9eabbf` | tekst pomocniczy, etykiety, ołówek |
| `--line` | `#e2e6ee` | `#22324d` | ramki, linie oddzielające |
| `--card` | `#f5f7fb` | `#112039` | tło kafelków, przycisków, pasków |
| `--deep` | `#123b73` | `#0d2547` | nagłówek, tablica wyniku |
| `--blue` | `#1a4f96` | (ten sam) | strefa wolna boiska, paski side-out |
| `--court` | `#ef8a3a` | (ten sam) | boisko, podkreślenie zakładki, przyciski +, R*n*, numery zawodników |
| `--ball` | `#ffd23f` | (ten sam) | odliczanie, obwódka fokusu, ramka panelu wyboru, rozgrywający, napis etapu animacji |
| `--good` | `#1b7f49` | `#52d28f` | punkt dla nas, „dobre” wartości, ptaszek |
| `--bad` | `#c4321d` | `#ff7d66` | punkt rywala, „Usuń”, błędy |

Kolory stałe:

- Kolory żetonów są w tabeli w punkcie 5.2.
- Linia zablokowanego boiska: `#e67d2e` (pas przy siatce), linie białe `#fff`, siatka `#0f1c2e` z białą taśmą.
- Strzałki ruchu: rozgrywający `#d7192d`, pozostali `#0f1c2e` (krycie 0,75).
- Błąd ustawienia na żetonie: obwódka `#ff2d2d` o grubości 4.
- Tło komunikatu „zgodne z przepisami”: `#e6f5ec` / `#123526`. Tło błędu ustawienia: `#fdeaea` / `#3a1616`.
- Teksty w nagłówku: podtytuł i etykiety `#c9d7ee`, nazwa wydarzenia `#dfe8f6`, data i stan `#a9bcdc`, lista „Jestem”: tło `#0f2f5c`, ramka `#3a63a0`, tekst biały.

Motyw zależy od ustawień systemu (`color-scheme: light dark`). Atrybut `data-theme="light"` albo `"dark"` na `<html>` wymusza jeden z nich.

### 2.2 Kroje pisma

- **Barlow Condensed** 600/700 (tytuły, liczby, żetony, R*n*, wynik) i **Barlow** 400/500/600 (tekst), z Google Fonts.
- Zapas, gdy czcionki się nie wczytają: `Barlow, system-ui, sans-serif`. Nigdy krój szeryfowy.
- Tekst główny: 16 px, interlinia 1,55.
- Rozmiary:
  - `h1` (nazwa drużyny): 26–46 px, zależnie od szerokości,
  - `h2` (tytuł zakładki): 26–40 px,
  - `h3`: 22 px (w panelach zapisu meczu 20 px, w panelu ustawienia 30 px),
  - etykiety pól: 14 px w kolorze `--mut`,
  - drobny tekst: 12,5–13 px.
- Najmniejszy napis na stronie: 10 px (podpis linii końcowej na boisku, przeskalowany razem z grafiką).

### 2.3 Elementy wspólne

| Element | Wygląd | Zachowanie |
|---|---|---|
| **Przycisk** | min. wysokość 44 px, padding 8×16 px, zaokrąglenie 10 px, ramka 1,5 px `--line`, tło `--card`, tekst 600 | — |
| **Chip** (`.chip`) | wysokość min. 40 px, padding 6×12 px, pełne zaokrąglenie, 15 px | wybrany (`.on` albo `aria-pressed="true"`): tło `--ink`, tekst `--bg`. „Nie będę” wybrane: tło `--bad`, tekst biały |
| **Przycisk tekstowy** (`.x`) | wysokość 40 px, padding 4×12 px, 14 px, tekst `--bad` | używany do „Usuń”, „Anuluj”, „Wstecz”, „Przywróć…” |
| **Potwierdzenie usunięcia** | — | pierwsze kliknięcie zmienia napis na „Na pewno?” (albo na tekst z `data-confirm`). Drugie kliknięcie w ciągu 3 s wykonuje akcję. Po 3 s napis wraca. |
| **Przycisk +** (`.plus`) | koło 52×52 px, tło `--court`, biały „+” 34 px, cień pomarańczowy; mniejsza wersja przy „Zawodnicy” 44×44 px, „+” 28 px | otwarty formularz: tło `--ink`, znak obrócony o 45° (wygląda jak „×”) |
| **Ołówek** (`.pencil`) | koło 44×44 px, bez tła i ramki, kolor `--mut`, krycie 0,7 (przy zawodnikach 0,5), ikona ołówka 20 px (przy zawodnikach 18 px) | najechanie albo fokus: krycie 1, tło `--card`. Tryb edycji: ikona ptaszka 20 px w kolorze `--good`, krycie 1 |
| **Ołówek na boisku** (`#editbtn`) | jak kłódka: koło 40×40 px, bez tła i ramki, ikona ołówka 17×17 px, obrys 2,2 px, biały, krycie 0,45 | najechanie albo fokus: krycie 0,9. Tryb zmiany: ikona ptaszka 17×17 px w kolorze `#52d28f`, krycie 1 (punkt 4.7) |
| **Pole formularza** | wysokość min. 44 px, 16 px, padding 8×10, zaokrąglenie 10, ramka 1,5 px `--line`, tło `--bg` | pole wielowierszowe min. 84 px, rozciągane w pionie |
| **Formularz** (`.form`) | kafelek `--card`, padding 16 px, zaokrąglenie 14 px; pola w siatce kolumn po min. 170 px | wysłanie bez przeładowania strony |
| **Lista** (`.list`) | wiersze z linią `--line` u dołu, padding 10 px | — |
| **Sekcja zwijana** (`details`) | nagłówek wysokości 44 px, grubość 600; przed tekstem strzałka z dwóch kresek 8×8 px | zamknięta: strzałka w prawo, otwarta: w dół (obrót 0,2 s) |
| **Panel wyboru** (`.pick`) | tło `--bg`, ramka 2 px `--ball`, zaokrąglenie 12, padding 10; pierwszy wiersz (pytanie) pełnej szerokości, pogrubiony, w kolorze `--ink` | używany przy „kto?” i przy zmianie zawodnika |
| **Komunikat** (`#toast`) | na dole na środku (20 px od dołu), tło `--ink`, tekst `--bg`, zaokrąglenie 12, maks. szerokość min(92% ekranu, 520 px) | pojawia się płynnie (0,3 s) i znika po 3,5 s. Czytniki ekranu go odczytują (`role="status"`) |
| **Fokus z klawiatury** | obwódka 3 px `--ball`, odstęp 2 px | dotyczy przycisków, pól, list i linków |
| **Mniej ruchu** | — | przy ustawieniu systemu „ogranicz ruch” wszystkie animacje i przejścia są wyłączone |

### 2.4 Progi szerokości

| Próg | Co się zmienia |
|---|---|
| ≤ 900 px | Ustawienia: boisko nad panelem, boisko maks. 520 px, wyśrodkowane |
| ≤ 700 px | Statystyki: karty zawodników zamiast tabeli |
| ≤ 640 px | zwarty nagłówek; w zapisie meczu nazwisko przyjmującego nad przyciskami; mniejsze liczby w Statystykach |
| ≤ 600 px | Kalendarz: węższa kolumna daty, „Usuń” pod treścią; Skład (edycja): wiersz zawodnika w dwóch rzędach |
| ≤ 560 px | zakładki w siatce 4 kolumny × 2 rzędy, „Ustawienia” bez dopisku „R1–R6” |
| ≤ 460 px | panel ustawienia: etykiety nad wartościami |
| ≤ 420 px | Skład (podgląd ustawienia wyjściowego): rola nad osobą |

Zasada: na żadnej szerokości od 360 px w górę nic nie wystaje poza ekran ani nie jest przycięte.

---

## 3. Układ strony

Od góry: **nagłówek**, **pasek zakładek** (przyklejony do góry ekranu), **treść jednej zakładki**, **stopka**, **komunikat**.

### 3.1 Nagłówek (`header.top`)

Tło `--deep`, tekst biały, odstępy 20–40 px (na telefonie 18/16/14 px).

| Element | Treść | Szczegóły |
|---|---|---|
| Nazwa drużyny (`h1#teamName`) | z pola „Nazwa drużyny” w Składzie (w trybie Supabase w Panelu trenera), domyślnie „Nasza drużyna”; na ekranie logowania „Centrum drużyny siatkówki” | długa nazwa łamie się, nie jest ucinana |
| Podtytuł | „Centrum drużyny · cel: WOMY Warszawa” | `#c9d7ee`, na telefonie 14 px |
| Odliczanie: liczba (`.big`) | „Dziś” (0 dni), „Jutro” (1 dzień), „Za N dni” | `--ball`, Barlow Condensed 700, 28–40 px |
| Odliczanie: nazwa | nazwa wydarzenia; jeśli nie zaczyna się od nazwy rodzaju, przed nią jest rodzaj i dwukropek, np. „Mecz: Sparing z SP 45”, ale „WOMY – ćwierćfinał” bez „WOMY:” | `#dfe8f6` |
| Odliczanie: data | „18 gru · 10:30” (dzień, skrót miesiąca, opcjonalnie godzina) | `#a9bcdc`, 14 px |
| Odliczanie: brak wydarzeń | „Dodaj mecze w kalendarzu, a tu pojawi się odliczanie.” | `#a9bcdc`, 14 px |
| Pole „Jestem” | etykieta „Jestem”, lista: „— wybierz —”, zawodnicy jako „#7 Imię Nazwisko” (posortowani według numeru), na końcu „Trener” | wybór zapamiętuje urządzenie (localStorage `me`). Na telefonie lista zajmuje całą szerokość. W trybie Supabase tego pola nie ma |
| Zalogowana osoba (`#who`, tylko tryb Supabase) | pogrubione „Trener” albo „**Imię Nazwisko** · Zawodnik” / „· Statystyk”, obok przycisk „Wyloguj” (przezroczysty, biały napis i obwódka `#3a63a0`, biała po najechaniu) | w miejscu pola „Jestem”; na ekranie logowania ukryte. Na telefonie pełna szerokość, imię z lewej, „Wyloguj” z prawej |
| Stan danych (`#stat`) | jeden z tekstów z tabeli niżej | 12,5 px, `#a9bcdc`, pełna szerokość pod resztą |

Które wydarzenie liczy odliczanie: najbliższe wydarzenie dziś lub później, przy czym **Mecz** i **WOMY** mają pierwszeństwo przed Treningiem i Innym. Trening pokazuje się tylko wtedy, gdy nie ma żadnego meczu.

Teksty stanu danych:

| Sytuacja | Tekst |
|---|---|
| łączenie z bazą | „Łączenie z danymi drużyny…” |
| baza odpowiedziała | „Dane drużyny zsynchronizowane: każdy widzi to samo.” |
| brak odpowiedzi po 10 s | „Nie udało się jeszcze połączyć: dane mogą być nieaktualne.” |
| błąd połączenia | „Brak połączenia z danymi drużyny.” |
| brak wspólnej bazy, strona otwarta w Claude bez logowania | „Tryb lokalny: zaloguj się w Claude, żeby zmiany trafiały do całej drużyny.” |
| brak wspólnej bazy, strona otwarta poza Claude | „Dane zapisują się na tym urządzeniu. Przeniesiesz je kopią zapasową w zakładce Skład.” |
| tryb Supabase, nikt nie jest zalogowany | „Zaloguj się, żeby zobaczyć dane drużyny.” |

W trybie Supabase po zalogowaniu stan pokazuje pierwsze cztery teksty. Na ekranie logowania nie ma odliczania ani paska zakładek.

Układ: na komputerze nazwa drużyny stoi w jednym wierszu, jeśli się mieści, a odliczanie i „Jestem” są obok albo w wierszu pod nią, wyrównane do dołu. Na telefonie (≤ 640 px) każdy blok zajmuje pełną szerokość.

### 3.2 Pasek zakładek (`nav#tabs`)

| Napis | Adres | Na telefonie (≤ 560 px) |
|---|---|---|
| „Ustawienia R1–R6” | `#ustawienia` | „Ustawienia” |
| „Mecze” | `#mecz` | „Mecze” |
| „Statystyki” | `#statystyki` | „Statystyki” |
| „Highlights” | `#highlights` | „Highlights” |
| „Kalendarz” | `#kalendarz` | „Kalendarz” |
| „Rywale” | `#rywale` | „Rywale” |
| „Skład” | `#sklad` | „Skład” |
| „Panel trenera” (tylko trener w trybie Supabase) | `#trener` | „Trener” |

- Przyklejony do góry ekranu, tło `--bg`, dolna linia `--line`.
- Napisy zakładek: 600, kolor `--mut`. Aktywna zakładka: kolor `--ink` i pomarańczowe podkreślenie 3 px (`--court`), `aria-current="page"`.
- Na telefonie siatka 4 kolumny × 2 rzędy (Ustawienia, Mecze, Statystyki, Highlights / Kalendarz, Rywale, Skład, a u trenera w trybie Supabase także „Trener”), napisy wyśrodkowane, 14,5 px.
- Nieznany albo pusty adres otwiera Ustawienia. Tak samo `#trener` dla każdego, kto nie jest zalogowanym trenerem. Po zmianie zakładki strona przewija się do paska zakładek, jeśli była niżej. Aktywna zakładka jest zawsze przewinięta do widoku.

### 3.3 Stopka

Linia `--line` u góry, 14 px, kolor `--mut`. Z lewej „Centrum drużyny siatkówki · przygotowania do WOMY Warszawa”, z prawej link „Kod na GitHubie” (`https://github.com/nikodynn/WOMy`, podkreślony, w kolorze tekstu).

---

## 4. Zakładka „Ustawienia R1–R6” (`#ustawienia`)

Dwie kolumny: z lewej **boisko** (maks. 460 px) z legendą, z prawej **panel sterowania**. Przy ≤ 900 px panel jest pod boiskiem, a boisko ma maks. 520 px i jest wyśrodkowane.

### 4.1 Boisko (SVG 300×350)

| Warstwa | Opis |
|---|---|
| Tło | cały prostokąt `#1a4f96` (strefa wolna), zaokrąglenie rogów 14 px, cień `0 10px 30px` |
| Napis nad siatką | „Siatka · strona rywala”, 11 px, `#c9d7ee`, wyśrodkowany |
| Siatka | pas `#0f1c2e` (7 jednostek) z białą taśmą (3 jednostki) u góry, szerszy niż boisko |
| Boisko | kwadrat 270×270 `#ef8a3a` z białą linią 2 px; pas strefy ataku do linii 3 m w kolorze `#e67d2e`, linia 3 m biała |
| Numery stref | „1”–„6”, Barlow Condensed 700, 30 px, biały o kryciu 0,32. Widoczne tylko w trybach „Strefy (formalnie)” i „Nasza zagrywka” |
| Strzałki ruchu | tylko w trybie „Przyjęcie zagrywki” (punkt 4.4) |
| Żetony | 7 żetonów (punkt 4.2) |
| Podpis pod boiskiem | „Linia końcowa i pole zagrywki”, 10 px, `#c9d7ee`. Podczas animacji zamienia się w żółty podpis etapu, 13 px, pogrubiony |
| Kłódka | w prawym górnym rogu (punkt 4.3) |
| Ołówek | w lewym górnym rogu, symetrycznie do kłódki (punkt 4.7) |

Nad boiskiem może być pasek podglądu zmian, a pod boiskiem lista zawodników trybu zmiany (punkt 4.7).

Pozycja na grafice: x = 15 + x·270, y = 40 + y·270 (w jednostkach SVG).

### 4.2 Żetony zawodników

Koło o promieniu 19, biała obwódka 2,5. W środku: numer zawodnika przypisanego do roli (maks. 3 znaki) albo skrót roli. Barlow Condensed 700, 17 px. **Pod żetonami nie ma podpisów.**

| Rola (`slot`) | Skrót | Kolor koła | Kolor tekstu |
|---|---|---|---|
| Rozgrywający `S` | „R” | `#ffd23f` | `#0f1c2e` |
| Atakujący `OPP` | „A” | `#c2185b` | biały |
| Przyjmujący 1 `OH1` | „P1” | `#1a4f96` | biały |
| Przyjmujący 2 `OH2` | „P2” | `#1a4f96` | biały |
| Środkowy 1 `MB1` | „Ś1” | `#0f1c2e` | biały |
| Środkowy 2 `MB2` | „Ś2” | `#0f1c2e` | biały |
| Libero `L` | „L” | `#24a866` | biały |

- Każdy żeton ma etykietę dostępności z imieniem i nazwiskiem albo nazwą roli.
- **Libero** zastępuje środkowego z tylnej linii we wszystkich trybach poza „Strefy (formalnie)”. Wyjątek: w trybie „Nasza zagrywka”, gdy ten środkowy zagrywa ze strefy 1, zostaje on na boisku. Żeton, którego nie ma na boisku, płynnie znika (krycie 0, 0,45 s) w miejscu swojego zastępcy.
- Zmiana ustawienia albo trybu: żetony przesuwają się płynnie w 0,7 s (`cubic-bezier(.3,.7,.2,1)`). W animacji „Odtwórz całą akcję” ruch trwa 2 s (`cubic-bezier(.45,.05,.3,1)`).
- Błąd ustawienia: żetony winnych zawodników mają czerwoną obwódkę `#ff2d2d` o grubości 4.

**Legenda** pod boiskiem (14 px, `--mut`, kółka 12 px):
- „Rozgrywający” (żółte),
- „Atakujący” (malinowe),
- „Przyjmujący” (niebieskie),
- „Środkowy” (granatowe z szarą obwódką 1 px),
- „Libero” (zielone).

### 4.3 Kłódka (`#lockbtn`)

**Wygląd**

- Koło 40×40 px w prawym górnym rogu boiska (4 px od krawędzi), bez tła i ramki.
- Ikona kłódki 17×17 px, obrys 2,2 px.
- **Zamknięta:** kabłąk zamknięty, kolor biały, krycie 0,45 (0,9 po najechaniu albo przy fokusie). Etykieta i podpowiedź: „Pozycje zablokowane, kliknij, aby przesuwać”.
- **Otwarta:** kabłąk otwarty z prawej strony, kolor `--ball`, krycie 0,85. Etykieta i podpowiedź: u osoby, która może zapisywać ustawienia (trener, tryb bez logowania), „Przesuwasz pozycje – zamknij, aby zapisać”, a u zawodnika i statystyka „Przesuwasz pozycje u siebie (podgląd) – kliknij, aby zablokować”.

**Kiedy wolno przesuwać**

- Kłódkę widzi każdy: trener, statystyk, zawodnik i tryb bez logowania.
- Stan kłódki dotyczy tylko tego urządzenia i nie jest nigdzie zapisywany. Otwarcie u jednej osoby nic nie zmienia u innych. Po wejściu na stronę (także po odświeżeniu) kłódka jest zamknięta.
- Przeciąganie działa tylko w trybie „Przyjęcie zagrywki” przy otwartej kłódce. Wtedy kursor nad żetonem to „łapka”, a przewijanie dotykiem na boisku jest wyłączone. W pozostałych przypadkach dotyk przewija stronę.
- Próba przeciągnięcia przy zamkniętej kłódce pokazuje komunikat „Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.”
- W trybie zmiany ołówka (punkt 4.7) przeciąganie jest wyłączone, także przy otwartej kłódce.
- Przeciągnięty żeton nigdy nie zapisuje się od razu dla drużyny. Co się z nim dzieje, zależy od osoby (niżej).

**Zawodnik i statystyk: podgląd na swoim urządzeniu**

- Przesunięte pozycje to podgląd tylko na tym urządzeniu. Nie trafiają do bazy ani do kopii zapasowej. Zapisują się w localStorage `podglad_przyjecie` (punkt 12.1), więc zostają po odświeżeniu strony.
- Gdy podgląd różni się od zapisanego ustawienia trenera, nad boiskiem jest pasek podglądu (ten sam co przy ołówku, punkt 4.7): „Podgląd zmian – ustawienie drużyny się nie zmienia.” z przyciskiem „Wróć do ustawienia trenera”. Przy obu podglądach naraz (ołówek i kłódka) pasek jest jeden, a przycisk czyści oba.
- Zamknięcie kłódki nie kończy podglądu, tylko blokuje dalsze przesuwanie.
- Podgląd pozycji przyjęcia kończy się:
  - po wylogowaniu,
  - po kliknięciu „Wróć do ustawienia trenera”,
  - gdy trener zapisze nowe pozycje przyjęcia dla danego ustawienia (R1–R6). Wtedy znika tylko podgląd tego ustawienia, a strona pokazuje komunikat „Trener zmienił ustawienie przyjęcia – podgląd wyczyszczony.” Strona sprawdza to dopiero po wczytaniu danych drużyny.

**Trener i tryb bez logowania: szkic zapisywany po potwierdzeniu**

- Przy otwartej kłódce przesunięte pozycje są **szkicem** na tym urządzeniu (localStorage `szkic_przyjecie`, punkt 12.1). Szkic zostaje po odświeżeniu strony, a boisko pokazuje go także przy zamkniętej kłódce.
- Gdy szkic różni się od zapisanego ustawienia, nad boiskiem jest pasek (jak pasek podglądu, ale z pomarańczową kreską `--court`): „Niezapisane zmiany przyjęcia (R1, R5)” z wypisanymi ustawieniami, których dotyczą, i przyciskiem „Zapisz albo odrzuć”, który otwiera okienko potwierdzenia.
- **Zamknięcie kłódki przy niezapisanych zmianach** otwiera okienko potwierdzenia (niżej). Zamknięcie bez zmian zamyka kłódkę od razu.
- **Wylogowanie przy niezapisanym szkicu** („Wyloguj” w nagłówku albo w Panelu trenera) najpierw otwiera to samo okienko, ale tylko z „Zapisz dla drużyny” i „Odrzuć zmiany”. Po wyborze następuje wylogowanie, a przy zapisie dopiero po wysłaniu zmian do bazy. `Esc` zamyka okienko i nie wylogowuje.
- „Przywróć domyślne ustawienie przyjęcia” (punkt 4.4) widzi tylko trener i tryb bez logowania:
  - przy otwartej kłódce przywraca pozycje z tabeli w szkicu, a zapis następuje dopiero po potwierdzeniu,
  - przy zamkniętej kłódce otwiera okienko potwierdzenia z „Zapisz dla drużyny” (zapisuje od razu) i „Odrzuć zmiany” (nic nie zmienia). `Esc` działa jak „Odrzuć zmiany”.
- Zapis dla drużyny trafia do `cfg/receive.R1…R6` (punkt 4.5). Dla każdego zmienionego ustawienia zapisują się role, których pozycje różnią się od tabeli. Gdy wszystkie są jak w tabeli, zapis tego ustawienia jest usuwany.

**Okienko potwierdzenia (`#dlg`)**

- Na przyciemnionym tle (`rgba(6, 14, 28, .55)`) wyśrodkowana karta `--card`, zaokrąglenie 16 px, padding 20 px, maks. 420 px szerokości i wysokość ekranu minus 32 px (dłuższa treść się przewija). `role="dialog"`, `aria-modal="true"`. Strona pod spodem się nie przewija.
- Tytuł „Wprowadzić zmiany dla całej drużyny?” (24 px), pod nim „Zmienione ustawienia: **R1, R5**”. Przy wylogowaniu na końcu jest dopisane „. Potem nastąpi wylogowanie.”, a przy przywracaniu jest napis „Przywrócenie domyślnego ustawienia przyjęcia: **R3**”.
- Przyciski:
  - główny „Zapisz dla drużyny”: zapisuje pozycje dla drużyny, czyści szkic i zamyka kłódkę,
  - „Odrzuć zmiany”: czyści szkic, przywraca zapisane pozycje i zamyka kłódkę,
  - „Wróć do przesuwania” (tylko przy zamykaniu kłódki): zamyka okienko, a kłódka zostaje otwarta.
- Przy otwarciu fokus trafia na „Zapisz dla drużyny”. Tab krąży tylko po przyciskach okienka. `Esc` działa jak „Wróć do przesuwania”. Po zamknięciu okienka fokus wraca tam, gdzie był.
- Na wąskim ekranie (≤ 420 px) przyciski są jeden pod drugim, na pełną szerokość. Na szerszym stoją obok siebie i zawijają się do kolejnego wiersza.

### 4.4 Panel sterowania

Od góry:

1. Etykieta „Ustawienie” (`--mut`) i chipy w kolejności meczowej: „R1”, „R6”, „R5”, „R4”, „R3”, „R2”. Wybrany chip jest ciemny. Domyślnie wybrane jest R1.
2. Etykieta „Moment akcji” i chipy: „Strefy (formalnie)”, „Przyjęcie zagrywki”, „Nasza zagrywka”, „Gra po przejściu”. Domyślnie wybrane są „Strefy (formalnie)”.
3. Dwa przyciski:
   - „Odtwórz całą akcję”, a pod nim drobny szary podpis (13 px) „przyjęcie → rozegranie → atak → powrót”,
   - „Następny obrót”: przechodzi do kolejnego ustawienia w kolejności meczowej (R1 → R6 → … → R2 → R1).
4. Linia oddzielająca, potem **panel informacji**:
   - tytuł „R*n* · rozgrywający w strefie *n*” (30 px),
   - wiersze z etykietą `--mut` i wartością 600:
     - „Przód 4–3–2”: trzy nazwiska ze stref 4, 3, 2, oddzielone „ · ”,
     - „Tył 5–6–1”: trzy nazwiska ze stref 5, 6, 1 (z libero zamiast środkowego, jeśli wchodzi),
     - „Zagrywa”: osoba ze strefy 1.

     Zamiast nazwiska, gdy rola nie ma przypisanej osoby, stoi nazwa roli. Przy ≤ 460 px etykiety są nad wartościami.
   - w trybach „Strefy (formalnie)” i „Przyjęcie zagrywki” komunikat o przepisach (punkt 4.6),
   - w trybie „Przyjęcie zagrywki”, tylko u trenera i w trybie bez logowania, gdy pozycje na boisku (zapisane albo ze szkicu) różnią się od tabeli: przycisk tekstowy „Przywróć domyślne ustawienie przyjęcia” dla bieżącego ustawienia (działanie w punkcie 4.3).

Kliknięcie ustawienia, trybu albo „Następny obrót” przerywa animację.

### 4.5 Pozycje w czterech trybach i animacji

**Strefy w R1** (stałe ustawienie wyjściowe):

| Strefa | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Rola | Rozgrywający | Przyjmujący 1 | Środkowy 1 | Atakujący | Przyjmujący 2 | Środkowy 2 |

Strefa roli po obrotach: `((p − 1 − k) mod 6) + 1`, gdzie *p* to strefa w R1, a *k* = `(7 − R) mod 6`. Strefy 2, 3, 4 to przód, a 1, 5, 6 to tył.

**„Strefy (formalnie)”:** każdy w środku swojej strefy. Środki stref (x, y):
- 1: (0,83, 0,80), 2: (0,83, 0,16), 3: (0,50, 0,16),
- 4: (0,17, 0,16), 5: (0,17, 0,80), 6: (0,50, 0,80).

**„Nasza zagrywka”:** jak strefy, ale przód stoi przy siatce (y 0,10), a zagrywający za linią końcową (0,86, 1,10).

**„Przyjęcie zagrywki”:** pozycje zgodne ze schematami trenera dla fazy przyjęcia.

| | Rozgrywający | Przyjmujący 1 | Środkowy z przodu | Atakujący | Przyjmujący 2 | Libero |
|---|---|---|---|---|---|---|
| **R1** | 0,92 / 0,893 | 0,73 / 0,786 | Ś1 0,36 / 0,591 | 0,08 / 0,627 | 0,20 / 0,786 | 0,50 / 0,822 |
| **R6** | 0,58 / 0,37 | 0,79 / 0,786 | Ś1 0,93 / 0,537 | 0,66 / 0,20 | 0,12 / 0,733 | 0,36 / 0,831 |
| **R5** | 0,22 / 0,591 | 0,49 / 0,831 | Ś2 0,08 / 0,502 | 0,93 / 0,564 | 0,27 / 0,769 | 0,84 / 0,822 |
| **R4** | 0,07 / 0,431 | 0,49 / 0,742 | Ś2 0,17 / 0,546 | 0,88 / 0,884 | 0,22 / 0,751 | 0,75 / 0,742 |
| **R3** | 0,64 / 0,413 | 0,16 / 0,68 | Ś2 0,94 / 0,502 | 0,50 / 0,884 | 0,69 / 0,706 | 0,43 / 0,733 |
| **R2** | 0,87 / 0,413 | 0,24 / 0,689 | Ś1 0,08 / 0,537 | 0,375 / 0,81 | 0,53 / 0,751 | 0,80 / 0,769 |

(Wartości to x / y. W R2 atakujący stoi z tyłu, między przyjmującymi P1 i P2. W R6 rozgrywający i atakujący stoją blisko siatki.)

- Pozycje zapisane dla drużyny są w `cfg/receive.R1…R6` i zastępują wartości z tabeli. Trafiają tam dopiero po zamknięciu kłódki i potwierdzeniu (punkt 4.3). Na boisku szkic trenera albo podgląd zawodnika zastępuje zapisane pozycje tylko na danym urządzeniu. Zapis meczu zawsze korzysta z pozycji zapisanych dla drużyny.
- Przeciągany żeton nie wyjdzie poza obszar x −0,04…1,10, y 0,03…1,15.

**Strzałki ruchu po przyjęciu** (tylko w tym trybie): każda strzałka zaczyna się przy krawędzi żetonu (21 jednostek od środka) i kończy grotem w celu. Łuk wygina się na zewnątrz o min(26 jednostek, 18% długości). Strzałek krótszych niż 30 jednostek się nie rysuje. Podczas przeciągania strzałki znikają, a po upuszczeniu rysują się od nowa.

| Kto | Cel (x, y) | Wygląd |
|---|---|---|
| Rozgrywający | 0,62, 0,05 | czerwona ciągła `#d7192d` |
| Przyjmujący z przodu | 0,07, 0,29 (lewe skrzydło); w R1 0,93, 0,29 (prawe) | czarna ciągła |
| Środkowy z przodu | 0,45, 0,29 | czarna ciągła |
| Atakujący z przodu | 0,93, 0,29 (prawe skrzydło); w R1 0,07, 0,29 (lewe) | czarna ciągła |
| Przyjmujący z tyłu | 0,45, 0,44 (za linią 3 m) | czarna przerywana (5/4) |
| Atakujący z tyłu | 0,86, 0,44 (za linią 3 m) | czarna przerywana |
| Libero | brak strzałki | — |

R1 jest wyjątkiem (atakujący w strefie 4): atakujący idzie na lewe skrzydło, a przyjmujący na prawe.

**„Gra po przejściu”** (pozycje do gry):
- przód: przyjmujący 0,17 / 0,12, środkowy 0,50 / 0,10, rozgrywający albo atakujący 0,83 / 0,12,
- tył: libero albo środkowy 0,17 / 0,80, przyjmujący 0,50 / 0,88, rozgrywający albo atakujący 0,83 / 0,80.

**„Odtwórz całą akcję”**: cztery etapy po kolei (łącznie 10,9 s). Podpis każdego etapu jest na dole boiska.

| Etap | Podpis | Start | Co się dzieje |
|---|---|---|---|
| 1 | „1. Przyjęcie zagrywki” | 0 s | pozycje przyjęcia ze strzałkami, normalne tempo |
| 2 | „2. Rozgrywający wbiega do siatki” | 1,8 s | rusza się tylko rozgrywający, do (0,62, 0,05), w 2 s |
| 3 | „3. Atakujący nabiegają do ataku” | 4,4 s | atakujący z przodu idą pod siatkę (x celu, y 0,13), z tyłu za linię 3 m (x celu, y 0,42). Libero zostaje na swoim miejscu z przyjęcia. Ruch trwa 2 s |
| 4 | „4. Powrót na swoje pozycje” | 7,8 s | pozycje z „Gra po przejściu”, w 2 s |
| koniec | „Linia końcowa i pole zagrywki” | 10,9 s | zwykłe tempo animacji, zostaje tryb „Gra po przejściu” |

### 4.6 Sprawdzanie przepisów

Działa w trybach „Strefy (formalnie)” i „Przyjęcie zagrywki”.

- Pary przód–tył: 4–5, 3–6 i 2–1. Zawodnik z przodu musi mieć mniejsze y (stać bliżej siatki) niż jego para z tyłu.
- Rzędy: 4 musi być na lewo od 3, a 3 na lewo od 2. Tak samo 5 na lewo od 6, a 6 na lewo od 1.

| Wynik | Wygląd i treść |
|---|---|
| poprawnie | zielony kafelek: „Ustawienie zgodne z przepisami.” |
| błąd | czerwony kafelek: pogrubione „Błąd ustawienia”, potem „ (zaznaczone na czerwono):”, a pod spodem po jednym zdaniu na błąd: „*Imię Nazwisko* (strefa *a*) musi stać bliżej siatki niż *Imię Nazwisko* (strefa *b*).” albo „… musi stać bardziej w lewo niż … (strefa *b*).”. Do tego czerwone obwódki na żetonach |

### 4.7 Ołówek i podgląd zmian (`#editbtn`)

Ołówek pozwala sprawdzić na boisku inny skład bez zmieniania składu drużyny. Widzi go i może go używać każdy: trener, statystyk, zawodnik oraz tryb bez logowania.

**Ołówek**

- Koło 40×40 px w lewym górnym rogu boiska (4 px od krawędzi), symetrycznie do kłódki. Bez tła i ramki.
- Ikona ołówka 17×17 px, obrys 2,2 px, kolor biały, krycie 0,45 (0,9 po najechaniu albo przy fokusie), czyli jak zamknięta kłódka.
- Etykieta i podpowiedź: „Zmień zawodników na boisku (tylko podgląd)”. `aria-pressed` pokazuje, czy tryb zmiany jest włączony.
- Kliknięcie włącza **tryb zmiany**. Ikona zmienia się wtedy w ptaszka (17×17 px, `#52d28f`, krycie 1). Ponowne kliknięcie kończy tryb zmiany.
- Tryb zmiany wyłącza się po wyjściu z zakładki i po odświeżeniu strony. Podgląd zostaje.

**Tryb zmiany**

- Żetony stojące na boisku są przyciskami (`role="button"`, `aria-pressed`). Etykieta ma postać „Imię Nazwisko (Rola)”, a przy pustej roli „Rola: nie przypisano”. Wybiera się je klawiszem Tab, a potem Enter albo Spacją. Kursor nad żetonem to „rączka”. Żetonu, którego w danym trybie nie ma na boisku (np. libero w „Strefach (formalnie)”), nie da się wybrać.
- **Klik w żeton** zaznacza go. Zaznaczony żeton ma żółtą obwódkę `#ffd23f` (koło o promieniu 24, grubość 4). Fokus z klawiatury to biała przerywana obwódka (promień 28,5, grubość 2,5, kreski 4/3).
- **Klik w drugi żeton** zamienia tych dwóch zawodników rolami. Jedna z ról może być pusta.
- Ponowny klik w zaznaczony żeton, „Anuluj” albo `Esc` odznacza żeton.
- Bez zaznaczenia pod boiskiem jest drobny szary napis (13 px): „Tryb zmiany: kliknij żeton, a potem drugi żeton albo zawodnika z listy.”
- Po zaznaczeniu pod boiskiem pojawia się panel wyboru (`.pick`), a w nim:
  - pytanie „Kto zamiast: #n Imię Nazwisko (Rola)?”, a przy pustej roli „Kto na pozycję: Rola?”,
  - pod pytaniem szare „Albo kliknij drugi żeton, żeby zamienić ich miejscami.” (13 px),
  - zawodnicy, którzy nie mają żadnej roli w podglądzie. Najpierw jest grupa z nazwą pasującej pozycji (np. „Środkowy”), potem „Pozostali”. Gdy nikt nie pasuje, jest jedna grupa „Zawodnicy”. Podpisy grup mają 13 px, 600 i kolor `--mut`. Każdy zawodnik to chip „#n Imię Nazwisko · pozycje po przecinku”. Klik wstawia zawodnika w zaznaczoną rolę, a fokus wraca na żeton,
  - gdy wszyscy zawodnicy mają już role: „Wszyscy zawodnicy są już na boisku.”,
  - na końcu przycisk tekstowy „Anuluj”.
- W trybie zmiany żetonów nie da się przeciągać, a klik służy tylko do wyboru. Poza trybem zmiany kłódka i przeciąganie działają jak w punkcie 4.3.
- Zmiana dotyczy przypisania zawodników do ról (`S`, `OH1`, `MB1`, `OPP`, `OH2`, `MB2`, `L`), także libero. Dlatego dopóki trwa podgląd, obowiązuje ona w ustawieniach R1–R6, we wszystkich czterech trybach, w strzałkach, w animacji, w panelu informacji i w komunikatach o przepisach.

**Podgląd tylko na tym urządzeniu**

- Skład drużyny się nie zmienia: podgląd nie trafia do bazy (`put`, `upd`, `del`) ani do kopii zapasowej. Zakładki Skład i Mecze dalej korzystają z pierwszego składu trenera. Podgląd działa także dla osób, które nie mogą edytować składu.
- Podgląd jest zapisany w localStorage pod kluczem `podglad` (punkt 12.1).
- Gdy podgląd różni się od pierwszego składu, nad boiskiem jest pasek. Ma tło `--card`, żółtą kreskę `--ball` 4 px z lewej, zaokrąglenie 10 px, tekst 14 px, 600. Na pasku jest napis „Podgląd zmian – ustawienie drużyny się nie zmienia.” i przycisk „Wróć do ustawienia trenera”, który przywraca ustawienie wyjściowe ze Składu. Ten sam pasek pokazuje podgląd pozycji przyjęcia (punkt 4.3). Przy obu podglądach pasek jest jeden, a przycisk czyści oba. Gdy po kolejnych zmianach skład znowu jest taki jak pierwszy, podgląd i pasek znikają same.
- Wyjście z zakładki i odświeżenie strony **nie** kończą podglądu. Podgląd kończy się (boisko wraca do pierwszego składu) tylko:
  - po kliknięciu „Wróć do ustawienia trenera”,
  - po wylogowaniu (tryb Supabase),
  - gdy trener zmieni pierwszy skład (ustawienie wyjściowe w Składzie, także przez automatyczne uzupełnienie) albo usunie zawodnika z pierwszego składu lub z podglądu. Wtedy boisko pokazuje nowy skład trenera, a strona pokazuje komunikat „Trener zmienił pierwszy skład – podgląd wyczyszczony.” Strona sprawdza to dopiero wtedy, gdy dane drużyny są już wczytane z bazy.

---

## 5. Zakładka „Mecze” (`#mecz`)

Nagłówek zakładki: tytuł „Mecze”, a z prawej przycisk **+** (`#plusm`, etykieta i podpowiedź „Dodaj nowy mecz”). Przycisk + jest ukryty, gdy trwa mecz.

### 5.1 Widok bez trwającego meczu

1. **Formularz nowego meczu** (tylko po kliknięciu +; przycisk zamienia się wtedy w ×):

   | Pole | Typ | Domyślnie / podpowiedź |
   |---|---|---|
   | „Rywal” | tekst, wymagany, z podpowiedziami nazw z zakładki Rywale | „np. SP 123” |
   | „Data” | data | dzisiaj |
   | „Zaczynamy w” | lista „R1”, „R6”, „R5”, „R4”, „R3”, „R2” | R1 |
   | „Pierwsza zagrywka” | lista „Rywal (przyjmujemy)”, „My” | Rywal (przyjmujemy) |

   Przyciski: „Zacznij mecz” oraz tekstowy „Anuluj”. Kursor od razu stoi w polu „Rywal”. Po starcie mecz dostaje kopię ustawienia wyjściowego (`lu`), a urządzenie zapamiętuje go jako aktywny (localStorage `am`).

2. **Pasek „Mecz w trakcie”** (gdy są niezakończone mecze): kafelek `--card` z pomarańczową kreską po lewej. Dla każdego meczu: „Mecz w trakcie: **Rywal** (RRRR-MM-DD)”, chip „Kontynuuj” i tekstowy „Usuń” (z potwierdzeniem).

3. **Lista zakończonych meczów**, od najnowszej daty. Wiersz:
   - kolorowe pole z wynikiem w setach „W:P” (22 px, Barlow Condensed): zielone przy wygranej, czerwone przy przegranej, szare przy remisie,
   - pogrubiony rywal, pod nim szare „RRRR-MM-DD · 25:20, 18:25” (wyniki setów),
   - z prawej chip „Statystyki” (otwiera Statystyki z tym meczem) i tekstowy „Usuń”.

   Bez zakończonych meczów: „Nie ma jeszcze zakończonych meczów. Kliknij **+** w prawym górnym rogu, żeby zacząć nowy.”

**W trybie Supabase** mecze zapisują i usuwają trener oraz statystyk. Zawodnik nie widzi +, „Kontynuuj” ani „Usuń”, a pusta lista to „Nie ma jeszcze zakończonych meczów.” Przy trwającym meczu ma chip „Podgląd”: tablica wyniku, stan (ustawienie, „Zagrywamy · zagrywa *osoba*” albo „Przyjmujemy”), chip „Wróć do listy” i dziennik akcji, bez przycisków zapisu. Podgląd zmienia się na żywo i zamyka się sam, gdy mecz się skończy.

### 5.2 Widok trwającego meczu (od góry)

1. **Tablica wyniku** (tło `--deep`, zaokrąglenie 16, siatka 3×2):
   - rząd 1: „My”, „Set *n*” (żółte, 20 px), nazwa rywala (14–17 px, łamana, nigdy ucinana),
   - rząd 2: nasz wynik, wyniki poprzednich setów „25:20, 18:25” (13 px), wynik rywala.
   - Liczby: Barlow Condensed 700, 56–110 px. Wyniki zawsze w jednym rzędzie, niezależnie od długości nazwy.

2. **Stan:** pomarańczowe pole „R*n*” (44 px), pogrubione „Przyjmujemy” albo „Zagrywamy”, przy zagrywce dopisek „ · zagrywa *Imię Nazwisko*”. Obok przycisk-chip „Pokaż ustawienie”, który otwiera Ustawienia w tym obrocie w trybie przyjęcia.

3. **Szybki zapis** (kafelek `--card`):
   - **„1. Przyjęcie: kto i jak?”** (gdy przyjmujemy): trzech przyjmujących z bieżącego ustawienia (przyjmujący 1, przyjmujący 2 i libero), od lewej, tak jak stoją w przyjęciu. Wiersz: krótka nazwa („#11 Alicja L.”) i trzy przyciski:
     - „Błąd” (czerwona ramka i tekst),
     - „Pozytywne” (zwykły),
     - „Idealne” (zielona ramka i tekst).

     Kliknięty przycisk robi się ciemny. Na komputerze nazwa ma kolumnę do 220 px, a przyciski po 170 px. Na telefonie nazwa jest nad trzema równymi przyciskami.
   - **„1. Zagrywka”** (gdy zagrywamy): jeden wiersz z krótką nazwą zagrywającego i szarym dopiskiem „zagrywa” oraz przyciski „Błąd” (czerwony), „Pozytywna”, „As” (zielony).
   - **„2. Jak skończyła się akcja?”**: dwie grupy dużych przycisków (54 px):
     - „Punkt dla nas”: zielone, biały tekst: „Atak”, „Blok”, „Błąd rywala”,
     - „Punkt dla rywala”: czerwone: „Błąd ataku”, „Zablokowani”, „Atak rywala”, „Inny błąd”.

     Kliknięty przycisk, który czeka na wybór zawodnika, ma żółtą obwódkę 4 px.
   - **Panel „kto?”** (po kliknięciu „Atak”, „Blok”, „Błąd ataku”, „Zablokowani” albo „Atak w grze (0)”): pytanie „*Nazwa*: kto?”, chipy zawodników i chip „Bez zawodnika” oraz tekstowy „Anuluj”. Zawodnicy z przodu mają pomarańczową ramkę i są pierwsi, zawodnicy z tyłu mają dopisek „ · 2. linia”.

     | Akcja | Kto jest do wyboru |
     |---|---|
     | Atak, Błąd ataku, Zablokowani, Atak w grze | przód bez rozgrywającego oraz przyjmujący i atakujący z tyłu; nigdy libero ani środkowy z tyłu |
     | Blok | tylko przód (z rozgrywającym, jeśli jest z przodu) |

     Ponowne kliknięcie tego samego przycisku zamyka panel.
   - **„W trakcie akcji:”** chip „Atak w grze (0)”: zapisuje atak 0 wybranego zawodnika bez punktu.

4. Dwa przyciski **bez szczegółów** (52 px, w dwóch kolumnach): zielony „Punkt dla nas” i czerwony „Punkt dla rywala”, a pod napisem drobne „bez szczegółów”. Dodają punkt bez powodu i bez zawodnika.

5. **„Ostatnia akcja (nasz punkt), dlaczego?”** albo „(punkt rywala)” (po pierwszym punkcie): chipy z powodem. Wybrany powód jest ciemny, a ponowne kliknięcie go kasuje.
   - nasz punkt: „Atak”, „Blok”, „As”, „Błąd rywala”,
   - punkt rywala: „Błąd zagrywki”, „Błąd ataku”, „Zablokowani”, „Złe przyjęcie”, „Atak rywala”, „Inny błąd”.

6. Przyciski:
   - „Zmiana zawodnika” (z licznikiem „ · N w secie”, gdy były zmiany),
   - „Cofnij ostatnią akcję” (nieaktywny, gdy w secie nic nie ma),
   - „Zakończ mecz” (pierwsze kliknięcie zmienia napis na „Na pewno zakończyć?”),
   - „Anuluj mecz” (czerwony tekstowy przycisk): pierwsze kliknięcie zmienia napis na „Usunąć cały mecz?” na 3 s, drugie usuwa trwający mecz w całości, ze wszystkimi setami i akcjami, i wraca do listy meczów. Anulowany mecz nie trafia do statystyk.

7. **Panel zmiany zawodnika** (po kliknięciu „Zmiana zawodnika”; ponowne kliknięcie go zamyka):
   - krok 1: „Kto schodzi?”, chipy osób na boisku według bieżącego składu meczu (z libero), np. „#11 Alicja L. · Przyjmujący 2”, i tekstowy „Anuluj”,
   - krok 2: „Kto wchodzi za #11 Alicja L. (Przyjmujący 2)?”, chipy osób z ławki (spoza składu meczu), posortowane według numeru, z pozycjami po przecinku, np. „#7 Iga S. · Przyjmujący, Libero”. Bez ławki: „Brak zawodników na ławce. Dodaj ich w zakładce Skład.” Przyciski tekstowe „Wstecz” i „Anuluj”.

8. Sekcja zwijana **„Następny set”**: „Zaczynamy w” (domyślnie bieżące ustawienie), „Pierwsza zagrywka” („Rywal”, „My”), przycisk „Zacznij set *n+1*”.

9. Sekcja zwijana **„Inne akcje zawodnika”** (strona pamięta, czy jest otwarta):
   - tytuł „Statystyki zawodników”,
   - przy zagrywce wiersz „Zagrywa *#n Imię I.*” z chipami „Błąd”, „Pozytywna”, „As”,
   - chipy wszystkich zawodników (z boiska z pomarańczową ramką i jako pierwsi, potem pozostali). Ponowne kliknięcie odznacza zawodnika,
   - gdy w składzie brakuje ról: „Przypisz zawodników do ról w zakładce Skład, żeby strona wiedziała, kto jest na boisku (obwódka) i kto zagrywa.”,
   - po wybraniu zawodnika wiersze z chipami:
     - „Przyjęcie”: Błąd, Pozytywne, Idealne,
     - „Atak”: +1, 0, −1,
     - „Blok”: Punktowy,
     - „Zagrywka”: Błąd, Pozytywna, As.

     Libero (rola L albo osoba, która ma wśród pozycji Libero) ma tylko „Przyjęcie”.
   - bez wybranego zawodnika: „Wybierz zawodnika, potem jego akcję.”,
   - bez zawodników w składzie: „Dodaj zawodników w zakładce Skład, żeby zapisywać ich akcje.”

10. **Dziennik** (14 px, `--mut`, najnowsze na górze, 8 wpisów z bieżącego seta):
    - punkt: „R6 · przyjęcie + · punkt · Atak” albo „R1 · zagrywka · strata · Błąd zagrywki”,
    - akcja zawodnika: „#5 Katarzyna Zielińska · Atak +1”,
    - zmiana: „**Zmiana:** #7 Iga Szymańska za #11 Alicja Lewandowska (Przyjmujący 2)”.

### 5.3 Zasady zapisu meczu

- **Obroty:**
  - wygrana akcja przy przyjęciu oznacza obrót (R1 → R6 → R5 → R4 → R3 → R2 → R1) i przejście na zagrywkę,
  - wygrana przy zagrywce: bez zmian,
  - przegrana: przechodzimy na przyjęcie bez obrotu.

  Stan zawsze jest liczony od nowa z listy akcji seta, zaczynając od `r0` i `s0`.
- **Wynik seta** to liczba punktów `ra` z `w: 1` (nasze) i `w: 0` (rywala). Set jest wygrany, gdy mamy więcej punktów. Strona nie kończy seta sama: nowy set zaczyna się z sekcji „Następny set”. Wynik meczu w setach liczy wszystkie sety (remis w secie nie liczy się nikomu).
- **Akcje, które same dopisują punkt:**

  | Akcja | Punkt | Powód |
  |---|---|---|
  | Przyjęcie: Błąd | rywala | „Złe przyjęcie” |
  | Zagrywka: As | nasz | „As” |
  | Zagrywka: Błąd | rywala | „Błąd zagrywki” |
  | Atak +1 | nasz | „Atak” |
  | Atak −1 | rywala | „Błąd ataku” albo „Zablokowani” (zależnie od przycisku) |
  | Blok punktowy | nasz | „Blok” |
- **Jakość przyjęcia akcji** ustawia się z przyjęcia zawodnika: Idealne → `#`, Pozytywne → `+`, Błąd → `-`.
- **Cofanie** usuwa ostatni wpis seta. Punkt i akcja zawodnika, które powstały jednym kliknięciem, mają wspólny numer `n` i cofają się razem. Cofnięcie zmiany zawodnika przywraca poprzednią osobę i pokazuje „Cofnięto zmianę”.
- **Zmiany zawodników** dotyczą tylko tego meczu (pole `lu`). Ustawienie wyjściowe w Składzie i zakładka Ustawienia ich nie widzą.
- **Zakończenie meczu** zapisuje `done: true`, czyści aktywny mecz na urządzeniu i otwiera Statystyki z tym meczem.

---

## 6. Zakładka „Statystyki” (`#statystyki`)

Od góry:

1. **Tytuł** (`h2`, 14 px odstępu pod spodem):
   - „Najsłabsze ustawienie: R*a* (±x), najlepsze: R*b* (±y)”,
   - gdy oba są tym samym ustawieniem: „Bilans ustawień: R*a* (±x)”.

   Bilans ustawienia = punkty zdobyte − punkty stracone w nim (według pola `r` punktu). Najsłabsze = najniższy bilans, najlepsze = najwyższy; przy remisie wygrywa ustawienie wcześniejsze w kolejności R1, R6, R5, R4, R3, R2. Liczone są tylko ustawienia z co najmniej jedną akcją.

**Definicje:** akcja przy przyjęciu = punkt z `s: 0`, przy zagrywce = `s: 1`. Side-out = wygrane akcje przy przyjęciu / wszystkie akcje przy przyjęciu. Break = wygrane przy zagrywce / wszystkie przy zagrywce. Procenty zaokrąglone do całości. Liczba dodatnia ma „+”, ujemna znak minus „−”, a zero jest bez znaku.
2. **„Zakres”**: lista „Wszystkie mecze” oraz każdy mecz jako „Rywal · RRRR-MM-DD” (maks. 360 px).
3. **Trzy kafelki w jednym rzędzie** (`--card`):

   | Kafelek | Liczba | Podpis |
   |---|---|---|
   | „Side-out” | wygrane przy przyjęciu / wszystkie przy przyjęciu, w % | „12/31 przy przyjęciu” |
   | „Break” | wygrane przy zagrywce / wszystkie przy zagrywce, w % | „13/25 przy zagrywce” |
   | „Akcje” | liczba akcji | „1 mecz” albo „N mecze/ów” |

   Liczby 40 px, na telefonie 24–32 px.
4. **„Statystyki zawodników”** (gdy są akcje zawodników):
   - **Tabela** na szerokościach powyżej 700 px.
     - Nagłówek grup: Blok | Atak | Zagrywka | Przyjęcie.
     - Kolumny:
       - „Zawodnik”,
       - „pkt”,
       - „+1”, „0”, „−1”, „skut.”,
       - „błąd”, „poz.”, „as”,
       - „błąd”, „poz.”, „ideal.”, „dobre”.
     - Liczby są do prawej, wartości większe od zera pogrubione, a zera szare.
     - „skut.” = +1 / wszystkie ataki, „dobre” = (pozytywne + idealne) / wszystkie przyjęcia, w %. Bez prób: „–”.
     - Kolejność według numeru, a usunięci zawodnicy („Usunięty zawodnik”) są na końcu.
   - **Karty** na telefonie (≤ 700 px). Każda karta ma nagłówek „#n Imię Nazwisko” i cztery wiersze:
     - „Atak” (z dopiskiem „skut. X%”): „+1 a · 0 b · −1 c”,
     - „Przyjęcie” (z dopiskiem „dobre X%”): „błąd · poz. · ideal.”,
     - „Zagrywka”: „błąd · poz. · as”,
     - „Blok”: „pkt”.
5. **„Każde ustawienie”**: sześć wierszy w kolejności R1, R6, R5, R4, R3, R2. Wiersz:
   - „R*n*” (28 px),
   - dwa paski: „Side-out” (niebieski `--blue`) i „Break” (pomarańczowy `--court`), z „X% (a/b)” po prawej,
   - bilans (26 px): zielony, gdy dodatni, czerwony, gdy ujemny.
6. **„Przyjęcie a punkt”**: dla każdej jakości przyjęcia (`q`) odsetek wygranych akcji przy przyjęciu z tą jakością. Paski „- Błąd”, „+ Pozytywne” i „# Idealne” z „X% (a/b)” (a = wygrane, b = wszystkie z tą jakością) albo „brak”. Szary pasek „Brak informacji” jest tylko wtedy, gdy są akcje przy przyjęciu bez oceny. Stare oceny `!` liczą się jako błąd.
7. **„Skąd nasze punkty”** (paski niebieskie) i **„Skąd punkty rywala”** (pomarańczowe): powody od najczęstszego, z liczbą. „Brak informacji” (szary pasek, punkty bez powodu) jest zawsze na końcu i tylko wtedy, gdy jest większy od zera. Najdłuższy pasek ma 100% szerokości. Gdy w zakresie nie ma punktów danej strony: „Brak punktów w tym zakresie.”

Bez żadnych akcji: tytuł „Statystyki”, pole „Zakres”, ewentualnie tabela zawodników, a pod nimi „Brak danych. Nagrajcie mecz albo sparing w zakładce Mecze, a tu zobaczycie, w którym ustawieniu tracicie najwięcej punktów.” („Mecze” to link).

---

## 7. Zakładka „Highlights” (`#highlights`)

Miejsce na filmy z meczów. Każdy zawodnik może dodać film: wgrać plik albo wkleić link.

Nagłówek zakładki: „Highlights” oraz przycisk + (`#plush`, etykieta i podpowiedź „Dodaj film”; po otwarciu formularza obraca się w ×, etykieta „Zamknij dodawanie filmu”). W trakcie wysyłania pliku + nie reaguje.

### 7.1 Formularz dodawania (`#hf`)

Kafelek formularza (`.form`), od góry:

1. **Przełącznik rodzaju** (dwa przyciski, wciśnięty ma ciemne tło): „Plik wideo” (domyślnie) i „Link”.
2. **Tryb „Plik wideo”:** przycisk „Wybierz film” (otwiera wybór pliku, tylko pliki wideo; na telefonie także aparat i galerię), a obok szary napis „Nie wybrano pliku”. Po wyborze napis zmienia się na „*nazwa pliku* · *rozmiar* MB” (rozmiar z przecinkiem, np. „12,4 MB”). Gdy plik przekracza limit, dopisek „(za duży, limit 32 MB)” (w trybie Supabase „limit 50 MB”).
3. **Tryb „Link”:** pole „Link do filmu” (wymagane, podpowiedź „https://youtu.be/…”). Pole pliku jest wtedy ukryte.
4. Pole „Tytuł” (maks. 80 znaków, podpowiedź „np. As w 3. secie”). Puste pole: tytułem zostaje nazwa pliku bez rozszerzenia, a przy linku „Film”.
5. Lista „Zawodnik”: „Cała drużyna” oraz wszyscy zawodnicy w skrócie „#7 Iga S.”, po numerach. Domyślnie wybrana jest osoba z pola „Jestem” (w trybie Supabase zalogowany zawodnik), jeśli to zawodnik.
6. Lista „Akcja”: „Atak”, „Blok”, „Zagrywka”, „Przyjęcie”, „Obrona”, „Rozegranie”, „Cała akcja”, „Inne”.
7. Lista „Mecz”: „Bez meczu” oraz wszystkie mecze jako „vs *rywal* · *dzień* *miesiąc*” (np. „vs SP 45 · 12 gru”). Trwający mecz jest na górze i domyślnie wybrany, potem mecze od najnowszego.
8. Przycisk „Wgraj film” (w trybie linku „Dodaj link”). W trakcie wysyłania jest wyszarzony z napisem „Wysyłanie filmu…”. Obok tekstowy „Anuluj”.
9. Szara notka pod spodem, zależna od trybu:
   - plik, wspólna baza: „Film zobaczy cała drużyna. Limit: 32 MB na film (ok. 20–40 s z telefonu). Dłuższy film dodaj jako link.”,
   - plik, tryb Supabase: „Film zobaczy cała drużyna. Limit: 50 MB na film (ok. 30–60 s z telefonu). Dłuższy film dodaj jako link.”,
   - plik, bez wspólnej bazy: „Film zapisze się tylko na tym urządzeniu. Żeby zobaczyła go cała drużyna, dodaj link (YouTube, Google Drive).”,
   - plik niedostępny dla tego konta: „Na tym koncie nie da się wgrywać plików. Dodaj link do filmu (YouTube, Google Drive).” Przycisk „Plik wideo” jest wtedy wyłączony, a formularz od razu otwiera się w trybie „Link”,
   - przed sprawdzeniem: „Sprawdzam, gdzie zapisać film…”,
   - link: „Link musi zaczynać się od https://. Film otworzy się w nowej karcie.”

Po udanym dodaniu formularz się zamyka, filtr wraca do „Wszystkie”, a nowy film jest pierwszy na liście.

**Limity:** we wspólnej bazie 32 MB na plik, w trybie Supabase 50 MB (tylko `video/*`), na samym urządzeniu 300 MB. Link musi zaczynać się od `https://` (maks. 500 znaków).

### 7.2 Filtr

Gdy filmy dotyczą co najmniej dwóch różnych osób (lub osoby i całej drużyny), nad listą jest rząd przycisków-pigułek: „Wszystkie *N*”, potem każdy zawodnik z filmami („#5 Katarzyna Z. *N*”) i na końcu „Cała drużyna *N*”. Liczba jest szara. Wybrana pigułka ma ciemne tło; ponowne kliknięcie wraca do „Wszystkie”.

### 7.3 Karta filmu (`.hcard`)

Siatka kart po min. 300 px (na telefonie jedna kolumna), od najnowszego. Karta to kafelek `--card` z zaokrągleniem 14 px:

- **Okno filmu** w proporcji 16:9, ciemne tło `#0b1626`:
  - wgrany plik: odtwarzacz z kontrolkami przeglądarki (start, pasek czasu, głośność, pełny ekran), film cały widoczny bez przycinania (czarne pasy przy innych proporcjach),
  - link: granatowy gradient z białym kółkiem z trójkątem „play”, napis „Otwórz film” i szara nazwa strony (np. „youtu.be”, „drive.google.com”). Całe okno jest linkiem otwieranym w nowej karcie,
  - plik zapisany na innym urządzeniu: napis „Ten film jest zapisany tylko na urządzeniu, z którego go wgrano.”
  - plik w trybie Supabase: odtwarzacz z podpisanym adresem ważnym 1 godzinę (`createSignedUrl`), odnawianym przed wygaśnięciem; gdy adresu nie da się pobrać: „Nie udało się wczytać filmu. Odśwież stronę.”
- **Pod oknem**:
  - pomarańczowa pigułka z akcją (np. „Zagrywka”) i obok szary mecz („vs SP 45 · 12 gru”), jeśli wybrany,
  - tytuł (`h3`, 24 px, długi tytuł łamie się w kilku wierszach),
  - pogrubiony zawodnik („#5 Katarzyna Z.” albo „Cała drużyna”); przy pliku tylko z urządzenia szary dopisek „· tylko na tym urządzeniu”,
  - na dole szary wiersz „Dodał(a): *osoba* · *dzień* *miesiąc*” i po prawej tekstowy „Usuń”.
- **„Usuń”** widzi tylko osoba, która dodała film, oraz „Trener” (w polu „Jestem”, w trybie Supabase zalogowany trener). Pierwsze kliknięcie zmienia napis na „Na pewno?” na 3 s, drugie usuwa film razem z plikiem.
- Grający film nie zatrzymuje się, gdy ktoś inny doda albo usunie inny film: odświeżają się tylko zmienione karty.

Bez filmów: „Kliknij **+** w prawym górnym rogu, żeby wgrać pierwszy film z meczu: as, blok, najlepsza akcja.”

---

## 8. Zakładka „Kalendarz” (`#kalendarz`)

Nagłówek zakładki: „Kalendarz i obecność” oraz przycisk + (`#plusc`, etykieta i podpowiedź „Dodaj wydarzenie”).

**Formularz** (po kliknięciu +, kursor od razu w polu „Nazwa”):

| Pole | Typ | Szczegóły |
|---|---|---|
| „Rodzaj” | lista: „Trening”, „Mecz”, „WOMY”, „Inne” | domyślnie Trening |
| „Nazwa” | tekst, wymagany | podpowiedź „np. WOMY – półfinał” |
| „Data” | data, wymagana | domyślnie dzisiaj |
| „Godzina” | czas | opcjonalnie |
| „Miejsce” | tekst | podpowiedź „hala, adres” |
| „Uwagi” | tekst | podpowiedź „zbiórka 30 min wcześniej” |

Przyciski: „Dodaj” oraz tekstowy „Anuluj”.

**Wydarzenie** (wiersz listy, siatka: data 86 px | treść | „Usuń”):
- **data:** dzień miesiąca (44 px, Barlow Condensed), pod nim „gru · pt” (skrót miesiąca i dnia tygodnia, 14 px, `--mut`), pod nim godzina (600, `--ink`),
- **plakietka rodzaju:** „Trening” i „Inne” na tle `--card`, „Mecz” na tle `--court` z białym tekstem, „WOMY” na tle `--ball` z ciemnym tekstem,
- **nazwa** (`h3`), miejsce (`--mut`), uwagi,
- **obecność:** chipy „Będę” (wybrany: ciemny) i „Nie będę” (wybrany: czerwony). Widać je tylko wtedy, gdy w „Jestem” wybrano zawodnika, a nie „Trener”. Bez wyboru kliknięcie pokazuje „Najpierw wybierz u góry, kim jesteś.” W trybie Supabase chipy dotyczą zalogowanego zawodnika i nie widzi ich trener,
- **podsumowanie** (sekcja zwijana, 14 px): „Będzie N · Nie N · Bez odpowiedzi N”, a po rozwinięciu „Będą: imiona…” i „Nie będzie: imiona…” (albo „—”),
- **„Usuń”** (tekstowy, z potwierdzeniem): na komputerze z prawej, na telefonie pod treścią, wyrównany do lewej.

Kolejność: nadchodzące (dziś i później) według daty i godziny. Bez nich: „Brak nadchodzących wydarzeń. Kliknij **+** w prawym górnym rogu, żeby dodać trening albo mecz.” Minione są w sekcji zwijanej „Minione (N)”, od najnowszych.

W trybie Supabase zawodnik i statystyk nie widzą +, formularza ani „Usuń”, a pusta lista to „Brak nadchodzących wydarzeń.”

---

## 9. Zakładka „Rywale” (`#rywale`)

Nagłówek zakładki: „Rywale” oraz przycisk + (`#plusr`, etykieta i podpowiedź „Dodaj rywala”).

**Formularz:** pole „Nowa drużyna” (wymagane, podpowiedź „np. SP 45 Mokotów”), przyciski „Dodaj rywala” i tekstowy „Anuluj”.

**Karta rywala** (kafelek `--card`, siatka kart po min. 330 px, alfabetycznie):
- nazwa (`h3`) i tekstowy „Usuń” (z potwierdzeniem),
- cztery pola wielowierszowe:
  - „Zagrywka”,
  - „Przyjęcie i obrona”,
  - „Atak i kluczowi zawodnicy”,
  - „Nasz plan na nich” (podpowiedź „np. zagrywać na nr 7, blok na lewym skrzydle”).

  Zapis następuje po wyjściu z pola.

Bez rywali: „Kliknij **+** w prawym górnym rogu, żeby dodać drużynę, z którą gracie na WOMY.”

W trybie Supabase zawodnik i statystyk widzą karty tylko do odczytu: bez + i „Usuń”, a zamiast pól wielowierszowych szary podpis pola i pod nim tekst z zachowaniem nowych wierszy (puste pole: szare „—”). Bez rywali: „Trener nie dodał jeszcze rywali.”

---

## 10. Zakładka „Skład” (`#sklad`)

Tytuł „Skład i ustawienie wyjściowe”. Od góry:

1. **„Nazwa drużyny”**: pole tekstowe (maks. 420 px, podpowiedź „np. SP 12 Warszawa”). Zapis po wyjściu z pola; nazwa od razu pojawia się w nagłówku.

2. Dwie kolumny (na wąskim ekranie jedna pod drugą):

   **„Ustawienie wyjściowe (R1)”** (pierwsza), a z prawej stonowany ołówek (etykieta „Edytuj ustawienie wyjściowe”, podpowiedź „Edytuj ustawienie wyjściowe”):
   - **podgląd:** lista 7 ról („Rozgrywający”, „Przyjmujący 1”, „Środkowy 1”, „Atakujący”, „Przyjmujący 2”, „Środkowy 2”, „Libero”). Przy każdej pogrubione „#n Imię Nazwisko” albo szare „nie przypisano”. Kolumna roli ma 150 px, a przy ≤ 420 px rola jest nad osobą,
   - **edycja:** przy każdej roli lista wyboru. Najpierw „— rola —”, potem grupa z nazwą pasującej pozycji (np. „Środkowy”) z zawodnikami, którzy ją mają, a na końcu grupa „Pozostali” z resztą (gdy nikt nie pasuje, jedna grupa „Zawodnicy”). Każda osoba to „#n Imię Nazwisko · pozycje po przecinku”. Zmiana zapisuje się od razu. Ołówek zamienia się w zielony ptaszek (etykieta „Zatwierdź ustawienie wyjściowe”, podpowiedź „Zatwierdź zmiany”), który wraca do podglądu.

   **„Zawodnicy (N)”** (druga), a z prawej **mniejszy przycisk +** (koło 44×44 px, pomarańczowe, biały „+” 28 px; etykieta „Dodaj zawodnika”, podpowiedź „Dodaj zawodnika”). Po otwarciu jest obrócony w „×” (etykieta „Zamknij dodawanie zawodnika”, podpowiedź „Zamknij”):
   - **formularz dodawania** (pod nagłówkiem, gdy + jest otwarty): „Nr” (klawiatura numeryczna), „Imię i nazwisko” (wymagane), w osobnym wierszu „Pozycje” z sześcioma przełącznikami (domyślnie żaden) oraz przyciski „Dodaj zawodnika” i tekstowy „Zamknij”. Po dodaniu formularz **zostaje otwarty** i czyści pola, a kursor wraca do „Nr”, więc można od razu dodać kolejną osobę.
   - **wiersz zawodnika (podgląd):** numer (22 px, `--court`, wyśrodkowany w kolumnie 48 px; „–”, gdy brak), obok pogrubione imię i nazwisko, a pod nimi pozycje oddzielone „ · ” (14 px, `--mut`). Z prawej **stonowany ołówek** 44×44 px z ikoną 18 px, krycie 0,5 (0,85 po najechaniu na wiersz, 1 na samym ołówku; etykieta „Edytuj: #n Imię Nazwisko”, podpowiedź „Edytuj zawodnika”). Kolejność według numeru, potem alfabetycznie.
   - **edycja jednego zawodnika** (po kliknięciu jego ołówka; naraz edytuje się tylko jeden wiersz, a kliknięcie ołówka innej osoby przełącza edycję na nią):
     - pierwszy rząd: pole numeru (72 px, na telefonie 64 px), pole imienia i nazwiska, tekstowy „Usuń” (z potwierdzeniem) i zielony **ptaszek** (etykieta „Zatwierdź zmiany: #n Imię Nazwisko”, podpowiedź „Zatwierdź zmiany”),
     - drugi rząd: sześć przełączników pozycji: „Rozgrywający”, „Atakujący”, „Przyjmujący”, „Środkowy”, „Libero”, „Uniwersalny”. **Można zaznaczyć kilka naraz.** Przełącznik to zaokrąglony przycisk 36 px; zaznaczony ma tło `--ink` i tekst `--bg`. Kliknięcie zapisuje od razu,
     - na telefonie: numer, imię i nazwisko oraz ptaszek w pierwszym rzędzie, pozycje w drugim, „Usuń” w trzecim (do lewej),
     - numer i nazwisko zapisują się po wyjściu z pola. Ptaszek zamyka edycję. Dopóki wiersz jest edytowany, widok się nie przerysowuje, więc żadne kliknięcie się nie gubi. Usunięcie osoby wybranej w „Jestem” czyści ten wybór.
   - pusto: „Jeszcze nikogo. Kliknij **+** obok nagłówka, żeby dodać zawodników.”

   Edycja i otwarty formularz nie są zapamiętywane, więc po odświeżeniu strona zawsze pokazuje podgląd.

   **Automatyczny pierwszy skład:** gdy rola w ustawieniu wyjściowym jest pusta (albo przypisana osoba została usunięta), strona sama wpisuje tam zawodnika, który ma pasującą pozycję i nie ma jeszcze innej roli.
   - Pasujące pozycje: Rozgrywający → „Rozgrywający”, Przyjmujący 1 i 2 → „Przyjmujący”, Środkowy 1 i 2 → „Środkowy”, Atakujący → „Atakujący”, Libero → „Libero”. „Uniwersalny” nie pasuje do żadnej roli.
   - Role są wypełniane w kolejności: Rozgrywający, Przyjmujący 1, Środkowy 1, Atakujący, Przyjmujący 2, Środkowy 2, Libero. Pierwszeństwo mają osoby z mniejszą liczbą pozycji, potem z niższym numerem.
   - Uzupełnianie dzieje się po dodaniu zawodnika, po zmianie jego pozycji i po zatwierdzeniu edycji zawodnika ptaszkiem. Nie dzieje się po ręcznej zmianie w ustawieniu wyjściowym, więc rolę celowo ustawioną na „— rola —” strona zostawia pustą.
   - Każda zmiana ustawienia wyjściowego (ręczna albo automatyczna) kończy podgląd zmian na boisku na wszystkich urządzeniach (punkt 4.7).
   - Pojawia się komunikat „Dodano do pierwszego składu: #n Imię Nazwisko (Rola)”, a przy kilku osobach są one wymienione po przecinku.

**W trybie Supabase:** pola „Nazwa drużyny” i sekcji kopii zapasowej nie ma w Składzie (są w Panelu trenera). Zawodnik i statystyk widzą skład tylko do odczytu: bez +, ołówków i edycji; pusta lista to „Trener nie dodał jeszcze zawodników.” Dodanie zawodnika przez trenera od razu zakłada mu konto z loginem (punkt 13.2).

3. **„Kopia zapasowa i przenoszenie danych”** (linia nad sekcją):
   - opis: „Pobierz plik z całą drużyną (skład, kalendarz, mecze, rywale, lista filmów bez samych nagrań) i wyślij go innym, np. na grupie. Po wczytaniu pliku ich strona będzie miała te same dane. Wpisy o tych samych nazwach zostaną nadpisane.”,
   - przyciski:
     - „Pobierz kopię (.json)”: plik `druzyna-RRRR-MM-DD.json`. Zależnie od miejsca otwarcia strony pojawia się okno zapisu pliku albo plik pobiera się od razu,
     - „Kopiuj dane”: dane trafiają do schowka,
     - „Wczytaj kopię”: wybór pliku `.json`, maks. 5 MB.

---

## 11. Wszystkie komunikaty (toasty)

| Kiedy | Tekst |
|---|---|
| zapis zawodnika bez punktu | „*#n Imię Nazwisko*: *Rodzaj* *ocena*” (np. „#5 Katarzyna Zielińska: Atak 0”) |
| zapis punktu | „Punkt dla nas: *powód*” albo „Punkt dla rywala: *powód*” (bez powodu: samo „Punkt dla nas”) |
| zmiana zawodnika | „Zmiana: #7 Iga S. za #11 Alicja L.” |
| automatyczne uzupełnienie pierwszego składu | „Dodano do pierwszego składu: #5 Katarzyna Zielińska (Przyjmujący 1)” |
| cofnięcie zmiany | „Cofnięto zmianę” |
| przeciąganie przy zamkniętej kłódce | „Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.” |
| trener zapisał nowe pozycje przyjęcia w trakcie podglądu zawodnika | „Trener zmienił ustawienie przyjęcia – podgląd wyczyszczony.” |
| okienko (nie toast): zamknięcie kłódki, wylogowanie albo „Zapisz albo odrzuć” przy niezapisanym szkicu, „Przywróć domyślne ustawienie przyjęcia” przy zamkniętej kłódce | tytuł „Wprowadzić zmiany dla całej drużyny?”, treść „Zmienione ustawienia: *R1, R5*” (przy wylogowaniu z dopiskiem „. Potem nastąpi wylogowanie.”, przy przywracaniu „Przywrócenie domyślnego ustawienia przyjęcia: *R3*”), przyciski „Zapisz dla drużyny”, „Odrzuć zmiany” i (przy zamykaniu kłódki) „Wróć do przesuwania” (punkt 4.3) |
| trener zmienił pierwszy skład w trakcie podglądu zmian na boisku | „Trener zmienił pierwszy skład – podgląd wyczyszczony.” |
| obecność bez wyboru osoby | „Najpierw wybierz u góry, kim jesteś.” |
| kopia zapisana | „Kopia zapisana.” |
| zapis kopii odrzucony | „Anulowano zapis.” |
| zapis kopii nieudany | „Nie udało się zapisać pliku. Użyj przycisku Kopiuj dane.” |
| pobieranie zablokowane | „Pobieranie zablokowane. Użyj przycisku Kopiuj dane.” |
| skopiowano dane | „Skopiowano dane do schowka.” / błąd: „Nie udało się skopiować.” |
| wczytano kopię | „Wczytano N wpisów.” |
| zły plik | „To nie jest plik kopii tej strony.” / „Nie da się odczytać pliku.” / „Plik jest za duży.” |
| brak uprawnień do zapisu | „Nie masz uprawnień do zapisu. Poproś właściciela strony o dostęp z edycją.” |
| baza pełna | „Baza danych jest pełna. Usuńcie stare mecze lub wydarzenia.” |
| film dodany | „Film dodany do Highlights.” / link: „Dodano link do Highlights.” |
| film bez pliku lub zły plik | „Wybierz film z telefonu lub komputera.” / „To nie jest plik wideo.” |
| film za duży | „Film ma *X* MB, a limit to 32 MB. Skróć go w telefonie albo dodaj jako link.” |
| zły link | „Wklej link zaczynający się od https://” |
| wysyłanie filmu nieudane | „Nie udało się wgrać filmu. Spróbuj ponownie.” / brak miejsca: „Brak miejsca na filmy. Usuńcie starsze nagrania.” |
| usunięto film | „Usunięto film.” / błąd: „Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go wgrała, albo właściciel strony.” |
| anulowanie meczu | „Mecz anulowany. Nic z niego nie zostało zapisane.” |
| inny błąd zapisu | „Nie udało się zapisać. Spróbuj ponownie.” |
| przeglądarka nie pozwala zapisać danych | „Przeglądarka nie pozwala zapisać danych na tym urządzeniu.” |
| tryb Supabase: baza odrzuciła zmianę | „Nie masz uprawnień do tej zmiany. Poproś trenera.” |
| tryb Supabase: film za duży / zły typ | „Film ma *X* MB, a limit to 50 MB. Skróć go w telefonie albo dodaj jako link.” / „To nie jest plik wideo.” |
| tryb Supabase: usunięcie filmu nieudane | „Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go dodała, albo trener.” |
| tryb Supabase: wczytano kopię | „Wczytano N wpisów.”, a gdy w kopii były wgrane pliki: dopisek „ Pominięte filmy z plikami: N.” |
| Panel trenera | „Nowy login: *login*”, „Twój nowy login: *login*”, „E-mail zapisany. Na niego przyjdzie link, gdy zapomnisz hasła.”, „Ten e-mail ma już inne konto. Wpisz inny.”, „To jest już Twój e-mail.”, „Wpisz obecne hasło trenera.”, „Login „*login*” jest już zajęty.”, „Login może mieć od 1 do 30 znaków, bez spacji i znaków @ / \.”, „Statystyk: *#n Imię Nazwisko*. Może zapisywać mecze.”, „Odebrano rolę Statystyk: *#n Imię Nazwisko*.”, „Hasło zresetowane. *Imię Nazwisko* zaloguje się znowu hasłem grupowym.”, „Nie udało się zresetować hasła. Spróbuj ponownie.”, „Hasło grupowe zmienione. Konta z własnym hasłem działają dalej.”, „Hasło trenera zmienione.”, „Obecne hasło jest nieprawidłowe.”, „Wpisz dokładnie nazwę drużyny, żeby ją usunąć.”, „Nie udało się usunąć drużyny. Spróbuj ponownie.” |
| logowanie | „Skopiowano. Zapisz to w bezpiecznym miejscu.”, „Hasło ustawione. Od teraz logujesz się nim.”, „Nowe hasło zapisane.” |

---

## 12. Dane i zapis

### 12.1 Wspólne i lokalne dane

- **Ze wspólną bazą:** wszyscy z drużyny widzą te same dane i zmiany na żywo. Zapisywać mogą osoby z prawem edycji.
- **Bez wspólnej bazy:** dane zapisują się w przeglądarce danego urządzenia. Inne karty tej samej przeglądarki widzą zmiany od razu. Między urządzeniami dane przenosi kopia zapasowa.
- **Tryb Supabase:** dane drużyny są w bazie Supabase (tabela `docs`), a każdy widzi zmiany na żywo. Co kto może zapisać, ustala baza (punkt 13.4). Na urządzeniu zostaje tylko sesja logowania (supabase-js, localStorage), aktywny mecz, podgląd zmian na boisku oraz podgląd albo szkic pozycji przyjęcia; żadne hasło nie jest zapisywane w localStorage.
- **Zawsze na urządzeniu:** wybór „Jestem” (poza trybem Supabase), aktywny mecz, podgląd zmian na boisku oraz podgląd i szkic pozycji przyjęcia. Stan kłódki nie jest zapisywany: po wejściu na stronę kłódka jest zamknięta.
- **Podgląd zmian na boisku** (punkt 4.7): localStorage, klucz `podglad`, wartość JSON `{ "p": { idZawodnika: rola }, "base": { rola: idZawodnika } }`. `p` to role zawodników w podglądzie (rola to `S`, `OH1`, `MB1`, `OPP`, `OH2`, `MB2` albo `L`, każda najwyżej raz). `base` to pierwszy skład bez usuniętych zawodników (pusta rola to `""`), z którego powstał podgląd. Gdy pierwszy skład trenera przestaje się z nim zgadzać, podgląd znika. Brak klucza (albo zła wartość) oznacza, że boisko pokazuje pierwszy skład. Klucz nie trafia do bazy ani do kopii zapasowej. Inne karty tej samej przeglądarki widzą zmianę od razu. Wylogowanie usuwa klucz.
- **Podgląd pozycji przyjęcia** (zawodnik i statystyk, punkt 4.3): localStorage, klucz `podglad_przyjecie`, wartość JSON `{ "R1": { "pos": { rola: [x, y] }, "base": "…" }, … }`. `pos` to pozycje wszystkich żetonów przyjęcia w tym ustawieniu, a `base` to zapisane ustawienie trenera (tekst JSON z pozycjami), z którego powstał podgląd. Gdy zapisane ustawienie przestaje się z nim zgadzać, podgląd tego ustawienia znika. Ustawienie bez różnic nie jest zapisywane. Klucz nie trafia do bazy ani do kopii zapasowej i znika po wylogowaniu.
- **Szkic pozycji przyjęcia** (trener i tryb bez logowania, punkt 4.3): localStorage, klucz `szkic_przyjecie`, wartość JSON `{ "R1": { rola: [x, y] }, … }` z niezapisanymi pozycjami. Do bazy (`cfg/receive`) trafia dopiero po zamknięciu kłódki i potwierdzeniu w okienku. Szkic równy zapisanemu ustawieniu znika sam. Klucz nie trafia do kopii zapasowej i znika po wylogowaniu.
- **Filmy:** ze wspólną bazą plik trafia do wspólnego magazynu plików strony, a wpis do kolekcji `clips`; wgrywać może każdy, kto ma dostęp do strony. Bez wspólnej bazy plik zostaje w pamięci przeglądarki (IndexedDB `womy-filmy`), a wpis w danych lokalnych. Kopia zapasowa zawiera opisy filmów, ale nie same nagrania.

### 12.2 Model danych

| Kolekcja / dokument | Pola |
|---|---|
| `players/{id}` | `num`, `name`, `pos` (lista pozycji; starsze wpisy mogą mieć jedną pozycję jako tekst) |
| `events/{id}` | `type` (`trening`/`mecz`/`womy`/`inne`), `title`, `date` (RRRR-MM-DD), `time`, `place`, `note`, `att` {idZawodnika: `tak`/`nie`} |
| `matches/{id}` | `opp`, `date`, `at` (znacznik czasu), `done`, `lu` {rola: idZawodnika}, `sets[]` |
| `matches.sets[]` | `r0` (ustawienie startowe), `s0` (1 = my zagrywamy), `ra[]` punkty, `ps[]` akcje zawodników, `sb[]` zmiany |
| `ra[]` | `r` ustawienie, `s` 1 = nasza zagrywka, `q` jakość przyjęcia (`-`/`+`/`#`), `w` 1 = nasz punkt, `y` powód, `n` numer wpisu |
| `ps[]` | `p` idZawodnika, `k` (`rec`/`att`/`blk`/`srv`), `v` (`neg`/`poz`/`perf` · `+`/`0`/`-` · `pkt` · `err`/`poz`/`as`), `n` |
| `sb[]` | `slot` rola, `out` schodzący, `in` wchodzący, `n` |
| `rivals/{id}` | `name`, `serve`, `recv`, `att`, `plan` |
| `clips/{id}` | `title`, `player` (idZawodnika albo puste = cała drużyna), `kind` (akcja), `match` (idMeczu albo puste), `by` (kto dodał: idZawodnika albo `trener`), `at` (znacznik czasu), `src` (`asset`/`local`/`link`/`sb`), `aid` i `url` (plik we wspólnym magazynie plików), `lid` (plik w pamięci urządzenia), `path` (plik w buckecie `clips` Supabase: `<team_id>/<id>.<rozszerzenie>`), `url` (link https), `size` (bajty). W trybie Supabase `by` to id zawodnika albo `trener` |
| `cfg/team` | `name` |
| `cfg/lineup` | `S`, `OH1`, `MB1`, `OPP`, `OH2`, `MB2`, `L` → idZawodnika (stare pole `order` jest ignorowane) |
| `cfg/receive` | `R1`…`R6` → {rola: [x, y]} |
| stare dokumenty | `cfg/checklist`, `cfg/plan` i `checks/*` istnieją w starszych danych, ale strona ich nie używa |

Kopia zapasowa: `{ "app": "druzyna-siatkowka", "version": 1, "exported": data ISO, "data": { kolekcja: { id: dokument } } }`. Przy wczytywaniu przyjmowane są tylko identyfikatory `[A-Za-z0-9_-]{1,40}` i dokumenty-obiekty. W trybie Supabase wczytuje ją tylko trener: dokumenty trafiają do tabeli `docs` paczkami po 200 (nadpisują te o tych samych id), a filmy inne niż linki są pomijane, bo pliki nie są częścią kopii.

Zasady zapisu:
- Zapisy do jednego dokumentu idą po kolei, a jeśli w trakcie przyjdzie nowsza wersja, zapisuje się tylko ona.
- Gdy ktoś pisze w polu, odświeżanie widoku czeka, aż wyjdzie z pola.
- Każdy tekst od użytkownika trafia na stronę przez `esc()` albo `textContent`.

---

## 13. Konto drużyny i logowanie (tryb Supabase)

Tryb włącza wypełniony `assets/config.js` (punkt 0.1). Konfigurację projektu opisuje `SUPABASE.md`. W kodzie strony jest tylko publiczny klucz anon albo publishable, nigdy `service_role`.

### 13.1 Konta

- **Logowanie bez e-maila i bez kodu drużyny:** trener i zawodnicy logują się tak samo: **login + hasło**.
- **E-mail trenera służy tylko do zmiany hasła:** trener podaje go przy zakładaniu drużyny. Na ten adres Supabase wysyła link „Nie pamiętam hasła”. Zawodnicy nie podają e-maila.
- **Login jest unikalny na całej stronie** (wszystkie drużyny w tej bazie), bez względu na wielkość liter, więc sam wskazuje konto i drużynę. Ma 1–30 znaków bez spacji, `@`, `/` i `\`. Pilnują tego indeksy unikalności i funkcje bazy (nadawanie i zmiana loginów idą po kolei pod blokadą).
- **Trener zakłada drużynę:** nazwa drużyny (maks. 60 znaków), **swój login** (domyślnie „Trener”), **swój e-mail**, hasło trenera (min. 8 znaków, dwa razy) i hasło grupowe dla zawodników (min. 6 znaków, inne niż hasło trenera). Login musi być wolny (strona sprawdza to przed założeniem konta: „Ten login jest już zajęty. Wybierz inny (login musi być unikalny na całej stronie).”). Strona pokazuje potem login i e-mail do zmiany hasła. Jedno konto trenera należy do jednej drużyny. Baza pozwala na kilku trenerów w drużynie, ale strona nie ma przycisku dodania drugiego.
- **Kod drużyny:** drużyna ma w bazie 6-znakowy kod (`teams.code`), ale logowanie go nie używa i strona go nie pokazuje.
- **Login zawodnika** powstaje sam, gdy trener doda zawodnika w Składzie: pierwsze słowo imienia (litery, cyfry, polskie znaki, `_` i `-`, maks. 24 znaki; gdy nic nie zostanie: „Zawodnik”). Gdy jest zajęty (w dowolnej drużynie), dochodzi inicjał nazwiska („OlaN”), a potem liczba („OlaN2”; samo imię: „Ola2”). Trener może go zmienić w Panelu trenera i podaje go zawodnikowi razem z hasłem grupowym. Loginy zawodników i trenerów też nie mogą się powtarzać (zawodnik o imieniu „Trener” dostaje „Trener2”).
- **Pierwsze logowanie zawodnika:** login + hasło grupowe jego drużyny. Potem ekran „Ustaw własne hasło” (min. 8 znaków, dwa razy, inne niż hasło grupowe). Dopiero wtedy powstaje konto w Supabase Auth i łączy się z kontem zawodnika.
- **Kolejne logowania:** login + własne hasło. Hasło grupowe nie działa dla konta, które ma już własne hasło.
- **Konta zawodników w Supabase Auth** mają sztuczne, losowe adresy: `p-<uuid>@gracze.womy.app`, gdzie uuid to losowy klucz konta (nie imię). Przy logowaniu strona dostaje adres od bazy po podaniu loginu. Potwierdzanie e-maili w Supabase jest wyłączone.
- **Konto trenera w Supabase Auth** ma jego prawdziwy e-mail. Przy logowaniu baza zwraca go stronie dopiero po sprawdzeniu hasła trenera (funkcja `coach_email`), więc login trenera nie zdradza jego adresu.
- **Reset hasła zawodnika:** przycisk w Panelu trenera. Konto wraca do stanu „Czeka na pierwsze logowanie”, użytkownik Auth jest usuwany przez funkcję bazy (SECURITY DEFINER, bez klucza `service_role`), a konto dostaje nowy losowy adres. Zalogowany zawodnik zostaje wylogowany najpóźniej po 2 minutach albo po powrocie do karty, z komunikatem „To konto nie jest już połączone z drużyną. Zawodnik loguje się znowu hasłem grupowym od trenera, a trener zmienia hasło przez „Nie pamiętam hasła”.”
- **Ochrona przed zgadywaniem:** najwyżej 10 złych haseł grupowych albo haseł trenera dla jednego loginu w ciągu 15 minut (licznik w tabeli `login_attempts`) i najwyżej 50 złych haseł grupowych w całej drużynie. Potem „Za dużo prób. Spróbuj za 15 minut.”, także przy dobrym haśle. Własne hasła chroni limit prób Supabase Auth („Za dużo prób. Spróbuj za kilka minut.”).
- **Zapomniane hasło trenera:** „Nie pamiętam hasła” na ekranie logowania: trener wpisuje swój e-mail i dostaje od Supabase link. Strona zawsze odpowiada tak samo, więc nie zdradza, czy adres ma konto. Link otwiera stronę na ekranie „Ustaw nowe hasło”. Link działa raz i przez ograniczony czas, a wygasły daje komunikat „Link do zmiany hasła wygasł albo był już użyty. Wyślij nowy w „Nie pamiętam hasła”.” Link wraca na adres strony, z której go wysłano (z pliku na dysku: na Site URL z Supabase).
- **Zmiana e-maila trenera:** w Panelu trenera, z obecnym hasłem trenera. Działa od razu, bez linku potwierdzającego (funkcja `set_coach_email` zmienia adres w Supabase Auth). E-mail przychodzi tylko przy „Nie pamiętam hasła”.
- **Drużyny ze starszych wersji:** trener z kodem odzyskiwania (bez e-maila) loguje się jak dotąd i wpisuje e-mail z obecnym hasłem w Panelu trenera; kody odzyskiwania przestają działać. Loginy, które powtarzały się w różnych drużynach, migracja zmienia na wolne (starsze konto zachowuje login, nowsze dostaje numer, np. „Ola” → „Ola2”).
- **Sesja** zostaje po zamknięciu przeglądarki (domyślne zachowanie supabase-js), aż do „Wyloguj”. „Wyloguj” kończy sesję tylko na tym urządzeniu.
- Hasła nie trafiają do localStorage ani do konsoli. Hasło grupowe jest w bazie tylko jako hash bcrypt (`crypt(…, gen_salt('bf'))`). Hasła kont trzyma Supabase Auth.

### 13.2 Ekran logowania (`#v-login`)

Przed zalogowaniem strona pokazuje tylko nagłówek („Centrum drużyny siatkówki”, podtytuł, stan „Zaloguj się, żeby zobaczyć dane drużyny.”), kartę logowania i stopkę. Nie ma paska zakładek, odliczania ani danych drużyny.

Karta: tło `--card`, zaokrąglenie 16 px, maks. 480 px, wyśrodkowana. Błąd to pole z czerwoną kreską po lewej (`.auth-msg`), informacja to pole z zieloną kreską (`.auth-info`). Przycisk w trakcie pracy jest wyłączony z napisem „Chwileczkę…”. Po błędzie wpisane pola zostają.

| Ekran | Zawartość |
|---|---|
| ładowanie | „Łączenie z danymi drużyny…” |
| „Zaloguj się” | pola „Login” (podpowiedź „np. Ola”) i „Hasło”; notka „Pierwszy raz? Wpisz hasło grupowe od trenera.”; przycisk „Zaloguj się”; odnośniki „Nie pamiętam hasła” i „Załóż drużynę”. Ten sam formularz dla trenera i zawodników |
| „Ustaw własne hasło” | „Witaj, **login**! To Twoje pierwsze logowanie. …”, pola „Nowe hasło (min. 8 znaków)” i „Powtórz hasło”, przyciski „Zapisz hasło i wejdź” i „Anuluj” |
| „Załóż drużynę” | notka „Logujesz się swoim loginem i hasłem trenera. …”; pola „Nazwa drużyny”, „Twój login” (wpisane „Trener”, podpowiedź „Bez spacji. Musi być unikalny na całej stronie, np. „TrenerKowalski”.”), „E-mail (tylko do zmiany hasła)” (podpowiedź w polu „np. trener@szkola.pl”, pod polem „Nie służy do logowania i nikt go nie zobaczy. Wyślemy na niego link, gdy zapomnisz hasła.”), „Hasło trenera (min. 8 znaków)”, „Powtórz hasło trenera”, „Hasło grupowe dla zawodników (min. 6 znaków)” z podpowiedzią „Podasz je zawodnikom razem z ich loginami. Służy tylko do pierwszego logowania.”; przycisk „Załóż drużynę”; odnośnik „Mam już drużynę: zaloguj się” |
| „Drużyna założona” | „Zapamiętaj swój login: nim logujesz się na każdym urządzeniu. Gdy zapomnisz hasła, kliknij „Nie pamiętam hasła” i wpisz swój e-mail.”; lista: „Twój login” (pogrubiony) i „E-mail do zmiany hasła”; notka o przekazaniu zawodnikom ich loginów i hasła grupowego; przyciski „Wchodzę” i „Kopiuj dane” (kopiuje dwa wiersze: login trenera, e-mail do zmiany hasła). Na wąskim ekranie (≤ 420 px) podpisy są nad wartościami |
| „Nie pamiętam hasła” | dwie notki: zawodnik prosi trenera o reset, trener wpisuje e-mail podany przy zakładaniu drużyny; pole „E-mail trenera”; przycisk „Wyślij link”; po wysłaniu zielona ramka „Jeśli ten e-mail należy do trenera, za chwilę przyjdzie wiadomość z linkiem do ustawienia nowego hasła. Sprawdź też folder spam.”; odnośnik „Wróć do logowania” |
| „Ustaw nowe hasło” | po kliknięciu linku z e-maila: „Link z e-maila zadziałał. Wpisz nowe hasło trenera: …”, pola „Nowe hasło (min. 8 znaków)” i „Powtórz nowe hasło”, przyciski „Zapisz hasło i wejdź” i „Anuluj” (wylogowuje). Po zapisaniu „Nowe hasło zapisane.” i wejście do drużyny |
| błąd | komunikat i przycisk „Spróbuj ponownie” (przeładowuje stronę), np. „Nie udało się wczytać logowania. Sprawdź internet i odśwież stronę.” albo „Zły adres albo klucz Supabase w pliku assets/config.js.” |

Komunikaty: „Zły login albo hasło.” (także nieznany login), „Wpisz poprawny adres e-mail.”, „Ten e-mail ma już konto z innym hasłem. Wpisz inny e-mail albo użyj „Nie pamiętam hasła”.”, „Ten e-mail ma już drużynę. Zaloguj się swoim loginem trenera.”, „Wysłano już dużo e-maili. Spróbuj ponownie za godzinę.”, „Supabase nie może wysłać e-maila na ten adres. …”, „Nowe hasło musi być inne niż poprzednie.”, „Ten login jest już zajęty. Wybierz inny (login musi być unikalny na całej stronie).”, „Login może mieć od 1 do 30 znaków, bez spacji i znaków @ / \.”, „Hasło musi mieć co najmniej 8 znaków.”, „Hasła nie są takie same.”, „Hasło grupowe musi mieć co najmniej 6 znaków.”, „Własne hasło musi być inne niż hasło grupowe.”, „Hasło grupowe musi być inne niż hasło trenera.”, „To hasło jest za słabe albo zbyt popularne. Wybierz inne.”, „Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.”, „Nie da się dokończyć pierwszego logowania. Poproś trenera o „Resetuj hasło” w Panelu trenera.”, „W Supabase jest włączone potwierdzanie e-maili. Trener musi je wyłączyć (SUPABASE.md, krok 3).”

### 13.3 Po zalogowaniu

- W nagłówku zamiast pola „Jestem” jest zalogowana osoba i „Wyloguj” (punkt 3.1). Wszystko, co korzystało z „Jestem” (obecność, autor filmu, prawo do usunięcia filmu), korzysta z zalogowanej osoby.
- Widoki tylko do odczytu opisują punkty 4.3, 5.1, 8, 9 i 10. Przyciski, których dana osoba nie może użyć, są ukryte, a baza i tak odrzuca takie zmiany.

### 13.4 Uprawnienia

| Kto | Może |
|---|---|
| Trener | wszystko: skład, ustawienie wyjściowe, zapis pozycji przyjęcia dla drużyny, kalendarz, rywale, mecze, usuwanie dowolnych filmów, zakładka „Panel trenera” |
| Statystyk (przełącznik w Panelu trenera) | jak zawodnik, a do tego dodawanie, zapis, kontynuowanie, anulowanie i usuwanie meczów |
| Zawodnik | oglądać wszystkie zakładki poza Panelem trenera; zaznaczać tylko własną obecność; dodawać filmy i usuwać własne; zmieniać zawodników na boisku i przesuwać pozycje przyjęcia w podglądzie na swoim urządzeniu (punkty 4.3 i 4.7) |

Jak to sprawdza baza (RLS włączone na wszystkich tabelach, domyślnie wszystko zabronione):

| Tabela / operacja | Kto |
|---|---|
| `docs` odczyt | członkowie tej drużyny |
| `docs` dodanie | trener; statystyk w `matches`; każdy członek w `clips`, gdy `data.by` to on sam |
| `docs` zmiana | trener; statystyk w `matches` |
| `docs` usunięcie | trener; statystyk w `matches`; autor filmu w `clips` |
| obecność | funkcja `set_attendance`: zmienia tylko `att[własne id]` (wartości `tak`, `nie` albo puste) |
| `teams` odczyt | członkowie tej drużyny; zmiany tylko przez funkcje |
| `accounts` odczyt | trener tej drużyny; zmiany tylko przez funkcje |
| `members` odczyt | własny wiersz albo trener tej drużyny; zmiany tylko przez funkcje |
| `team_secrets`, `login_attempts`, `coaches` | nikt z poziomu API (tylko funkcje SECURITY DEFINER) |

Nikt spoza drużyny nie widzi jej danych, a hashy haseł nie da się odczytać. Wszystkie funkcje SECURITY DEFINER mają `set search_path = public` i `grant execute` tylko dla ról, które ich potrzebują (`anon` tylko dla czterech funkcji logowania i sprawdzania wolnego loginu). Funkcje, które dostają hasło, nie zgłaszają błędów z hasłem w treści, tylko zwracają stan.

Ograniczenie Realtime: zdarzenie usunięcia wiersza `docs` zawiera tylko klucz główny (`team_id`, `coll`, losowe `id`) i Supabase wysyła je do wszystkich subskrybentów tabeli. Strona ignoruje cudze zdarzenia, a treść dokumentów nigdy w nich nie jest.

### 13.5 Filmy w trybie Supabase

- Prywatny bucket `clips`, limit 50 MB, tylko `video/*`. Ścieżka pliku: `<team_id>/<id>.<rozszerzenie>`.
- Czytać i wgrywać mogą członkowie drużyny w folderze swojej drużyny. Usuwać: trener każdy plik, pozostali własne (właściciel pliku albo autor wpisu filmu z tą ścieżką).
- Odtwarzanie przez `createSignedUrl` ważny 1 godzinę. Strona odnawia adres przed wygaśnięciem, a na otwartej zakładce Highlights sprawdza to co 2 minuty.
- Wgrywanie: najpierw plik, potem wpis. Gdy wpisu nie da się zapisać, plik jest usuwany. Usuwanie: najpierw plik, potem wpis.

### 13.6 Zakładka „Panel trenera” (`#trener`)

Ostatnia zakładka, tylko dla zalogowanego trenera (na telefonie „Trener”). Sekcje od góry:

1. **„Drużyna”:** pole „Nazwa drużyny” (przeniesione ze Składu, zapis po wyjściu z pola, nazwa trafia też do tabeli `teams`) oraz pole „Twój login” (login trenera, zapis po wyjściu z pola; zajęty: „Login „*login*” jest już zajęty.”). Pod spodem notka, że wszyscy logują się swoim loginem i hasłem, a loginy są unikalne na całej stronie.
2. **„Hasła”:** trzy kafelki obok siebie (na wąskim ekranie jeden pod drugim):
   - „Zmień hasło grupowe”: jedno pole (min. 6 znaków), przycisk „Zmień hasło grupowe”, notka, że konta z własnym hasłem działają dalej,
   - „Zmień hasło trenera”: „Obecne hasło”, „Nowe hasło”, „Powtórz nowe hasło”, przycisk „Zmień hasło trenera”. Obecne hasło jest sprawdzane ponownym zalogowaniem. Notka „Logujesz się loginem *login*.” Po udanej zmianie pola się czyszczą,
   - „E-mail do zmiany hasła”: pola „E-mail” (z obecnym adresem) i „Obecne hasło trenera” obok siebie, przycisk „Zapisz e-mail”, pod nim notka „Gdy zapomnisz hasła trenera, kliknij „Nie pamiętam hasła” na ekranie logowania: link przyjdzie na ten adres. Nie służy do logowania i nikt go nie widzi. Zmiana działa od razu.” Zapis od razu, bez linku potwierdzającego; złe hasło: „Obecne hasło jest nieprawidłowe.” Gdy trener nie ma e-maila (drużyna ze starszej wersji): pole jest puste, nad nim czerwona ramka „Nie masz jeszcze e-maila. Wpisz go, żeby nie stracić dostępu do drużyny.”, a przycisk jest wyróżniony.
3. **„Konta zawodników”:** notka i lista wszystkich zawodników (kolejność jak w Składzie). Wiersz: pogrubione „#n Imię Nazwisko”, pod nim stan („Ma własne hasło” na zielono albo „Czeka na pierwsze logowanie”) i „ostatnie logowanie 12 gru, 18:05” albo „jeszcze bez logowania”; pole „Login” (zapis po wyjściu z pola); przełącznik „Statystyk”; tekstowy czerwony „Resetuj hasło” z potwierdzeniem „Na pewno zresetować?”. Na telefonie elementy wiersza są jeden pod drugim. Bez zawodników: „Dodaj zawodników w zakładce Skład, a tu pojawią się ich konta.” Lista odświeża się przy wejściu do zakładki (nie częściej niż co 30 s) i po każdej zmianie.
4. **„Kopia zapasowa i przenoszenie danych”** (przeniesiona ze Składu, punkt 12.2).
5. **„Konto”:** przycisk „Wyloguj”.
6. **„Usuń drużynę”** (czerwonawe tło `--errbg`): opis „Usuwa wszystkie dane drużyny, pliki filmów oraz konta zawodników i trenera. Tego nie da się cofnąć.”, pole „Wpisz nazwę drużyny, żeby potwierdzić” i czerwony przycisk „Usuń drużynę” (pierwsze kliknięcie: „Na pewno? Kliknij jeszcze raz”). Nazwa musi się zgadzać bez względu na wielkość liter. Usuwa pliki z bucketu, potem drużynę (z dokumentami, kontami i użytkownikami Auth zawodników i trenerów), wylogowuje i pokazuje „Drużyna usunięta razem z danymi, filmami i wszystkimi kontami.”

### 13.7 Baza danych

| Tabela | Zawartość |
|---|---|
| `teams` | `id`, `code` (unikalny), `name`, `created_by`, `created_at` |
| `team_secrets` | `team_id`, `group_hash` (bcrypt), `updated_at` |
| `accounts` | konto zawodnika: `team_id`, `player_id`, `login` (unikalny na całej stronie bez względu na wielkość liter), `auth_key` (losowy uuid w adresie e-mail), `user_id` (puste = czeka na pierwsze logowanie), `is_stat`, `last_login` |
| `coaches` | konto trenera: `id`, `team_id`, `login` (unikalny na całej stronie razem z loginami zawodników), `auth_key` (losowy uuid w adresie konta), `user_id`, `last_login` (oraz puste już `recovery_hash` i `pending_key` ze starszej wersji). E-mail trenera jest tylko w Supabase Auth. Bez dostępu z API |
| `members` | kto należy do drużyny: `team_id`, `user_id` (unikalny), `role` (`coach`/`player`), `player_id` |
| `login_attempts` | nieudane hasła grupowe, hasła trenera i nieznane loginy: klucz: login małymi literami albo „T/<id drużyny>” (limit drużyny) i czas |
| `docs` | dokumenty strony (punkt 0.3), maks. 1 MB na dokument, kolekcje jak w 12.2 |

Wyzwalacze: `docs` dostaje `updated_at` i `updated_by` przy każdym zapisie; dodanie zawodnika zakłada konto z loginem; zmiana `cfg/team` zmienia nazwę w `teams`; usunięcie zawodnika usuwa jego konto i użytkownika Auth.

Funkcje dla strony: `create_team`, `my_session`, `touch_login`, `player_lookup`, `player_check_group`, `coach_email` i `login_available` (także bez logowania), `player_claim`, `doc_merge`, `set_attendance`, oraz tylko dla trenera `set_group_password`, `set_coach_email`, `set_login`, `set_coach_login`, `set_stat`, `reset_player`, `delete_team`.

### 13.8 Migracje

Wklejane po kolei w SQL Editor: `001_tabele.sql`, `002_uprawnienia.sql`, `003_funkcje.sql`, `004_wyzwalacze.sql`, `005_filmy.sql`, `006_realtime.sql`, `007_email_trenera.sql`. Każdy plik da się wkleić ponownie bez błędu (`if not exists`, `create or replace`, `drop policy if exists`).

### 13.9 Gotowe, gdy

- Trener zakłada drużynę z e-mailem do zmiany hasła, dodaje zawodnika w Składzie i widzi jego login w Panelu trenera.
- W oknie incognito zawodnik loguje się loginem i hasłem grupowym, ustawia własne hasło i wchodzi. Nie widzi Panelu trenera ani przycisków edycji, a w Kalendarzu zaznacza tylko swoją obecność.
- Zmiana trenera (np. nowe wydarzenie) pojawia się u zawodnika bez odświeżania.
- Po „Wyloguj” hasło grupowe już nie działa dla tego konta, a własne tak. Po „Resetuj hasło” znowu działa hasło grupowe.
- 11 złych prób dla jednego loginu kończy się komunikatem „Za dużo prób. Spróbuj za 15 minut.”
- Trener po „Nie pamiętam hasła” dostaje e-mail, link otwiera ekran „Ustaw nowe hasło”, a po zapisaniu działa tylko nowe hasło.
