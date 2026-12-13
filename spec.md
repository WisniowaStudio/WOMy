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
| `index.html` | cały układ: nagłówek, pasek zakładek na komputer (`#tabs`), sekcje wszystkich ekranów (`<section class="view" id="v-…">`, ukryte poza aktywną), stopka, dolny pasek zakładek na telefon (`#btabs`), `#toast`; w `<head>` krótki skrypt ustawiający motyw (punkt 2.1) |
| `assets/style.css` | wszystkie style |
| `assets/app.js` | cała logika |
| `assets/config.js` | `window.WOMY_SUPABASE = { url: '', anonKey: '' }`. Puste wartości oznaczają tryb lokalny. Wpisany adres projektu i publiczny klucz anon (albo publishable) włączają tryb Supabase (rozdział 13). Nigdy nie wpisuje się tu klucza `service_role` ani `secret` |
| `supabase/migrations/001_tabele.sql` … `008_komentarze.sql` | kod SQL dla bazy Supabase, wklejany po kolei w SQL Editor (punkt 13.8). Każdy plik zaczyna się krótkim komentarzem po polsku i można go wkleić ponownie bez błędu |
| `SUPABASE.md` | instrukcja po polsku: założenie projektu, kolejność migracji, wyłączenie „Confirm email”, gdzie znaleźć adres i klucz, adres strony i poczta dla linku „Nie pamiętam hasła”, jak sprawdzić działanie, przejście drużyn ze starszej wersji, usypianie darmowego projektu |
| `assets/icon.svg` | ikona 512×512: granatowy kwadrat `#123b73` z zaokrągleniem 112, na nim pomarańczowe boisko `#ef8a3a` z ciemniejszym pasem przy siatce `#e67d2e`, biała siatka u góry i żółta piłka `#ffd23f` z białą obwódką i granatowymi szwami |
| `manifest.webmanifest` | nazwa „Centrum drużyny siatkówki”, krótka nazwa „Drużyna”, `lang` pl, `display` standalone, `start_url` i `scope` „./”, tło `#ffffff`, kolor motywu `#123b73`, ikona `assets/icon.svg` (`sizes` any) |
| `README.md` | strona główna repozytorium, bez instrukcji: tytuł „Centrum drużyny siatkówki”, pod nim duży link do strony `https://wisniowastudio.github.io/WOMy/`, jedno zdanie o drużynie i WOMY z informacją, że logujemy się loginem i hasłem od trenera, tabela zakładek (krótki opis każdej), a na dole drobnym drukiem odnośniki do `SUPABASE.md` i `spec.md` |
| `.nojekyll` | pusty plik dla GitHub Pages |
| `.gitignore` | pliki z promptami (`prompt*.md`, `*prompt*.md`) zostają tylko lokalnie i nie trafiają do repozytorium |

### 0.2 Technologia

- Czysty HTML, CSS i JavaScript, **bez frameworków, bibliotek, npm i kroku budowania**. Zasoby z internetu to czcionki z Google Fonts i jedyny wyjątek od zasady „bez bibliotek”: **supabase-js** w przypiętej wersji 2.120.0 z CDN jsDelivr (`@supabase/supabase-js@2.120.0/dist/umd/supabase.js`, z atrybutami `integrity` i `crossorigin="anonymous"`). Bez internetu strona działa z czcionką zapasową, a w trybie lokalnym nie potrzebuje supabase-js.
- Strona musi działać po **dwukrotnym kliknięciu `index.html`** (adres `file://`) oraz na GitHub Pages. Dlatego skrypty są dołączone zwykłymi `<script … defer>`, a nie jako moduły ES, w kolejności: supabase-js, `assets/config.js`, `assets/app.js`. Strona nie pobiera żadnych własnych plików przez `fetch`.
- `<html lang="pl">`, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, `<meta name="theme-color" content="#123b73">`, link do manifestu i ikony, tytuł karty „Centrum drużyny siatkówki”.
- Zakładki działają przez adres po `#` (zdarzenie `hashchange`), bez przeładowania strony. Szczegóły meczu mają adres `#mecz/<id>`.
- Każda zakładka ma jedną funkcję rysującą jej treść od nowa ze stanu danych. Kliknięcia obsługuje jedno nasłuchiwanie na `<main>`, które czyta atrybut `data-act` przycisku (zmiany pól: `data-chg`). Formularze są rozpoznawane po `id` (`#mf` nowy mecz, `#nsf` następny set, `#evf` wydarzenie, `#rvf` rywal, `#pf` zawodnik, `#hf` film).
- Identyfikatory nowych dokumentów: 8 losowych znaków `[a-z0-9]`.
- Tekst od użytkownika (nazwiska, notatki, tytuły) zawsze trafia na stronę przez funkcję zamieniającą `& < > " '` na encje albo przez `textContent`. Linki od użytkownika są dopuszczane tylko z `https://`.
- Daty zapisane jako tekst `RRRR-MM-DD` w czasie lokalnym. Skróty miesięcy: sty, lut, mar, kwi, maj, cze, lip, sie, wrz, paź, lis, gru. Skróty dni: nd, pn, wt, śr, cz, pt, sb.

### 0.3 Warstwa danych

Cała strona korzysta z jednej warstwy danych z czterema operacjami: **nasłuchiwanie kolekcji** (wywołanie przy każdej zmianie z pełną listą dokumentów), **zapis** dokumentu (`put`), **scalenie** pól (`upd`, zagnieżdżone obiekty scalane głęboko) i **usunięcie** (`del`). Kolekcje: `players`, `events`, `matches`, `rivals`, `cfg`, `checks`, `clips`, `comments` (pola w punkcie 12.2).

**Tryb lokalny (domyślny, obowiązkowy):**
- localStorage, klucz `druzyna-siatkowka-v1`, wartość JSON `{ kolekcja: { id: dokument } }`.
- Zdarzenie `storage` odświeża dane w innych kartach tej samej przeglądarki.
- Osobne klucze localStorage: `me` (wybór „Jestem” na ekranie Więcej: id zawodnika, `"trener"` albo pusty tekst) i `am` (id aktywnego meczu albo `null`), oba jako JSON. We wszystkich trybach są też klucze `podglad` (punkt 12.1) i `motyw` (punkt 2.1).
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
- Każdy ekran działa zgodnie z rozdziałami 3–10, a wszystkie napisy są dokładnie takie jak w tym dokumencie.
- Dane zostają po odświeżeniu strony. Kopia zapasowa pobrana i wczytana na czystej przeglądarce odtwarza te same dane.
- Na szerokościach 360, 390, 768 i 1280 px, w jasnym i ciemnym motywie, nic nie wystaje poza ekran, żaden napis nie jest ucięty (poza nazwą drużyny z wielokropkiem), dolny pasek niczego nie zasłania, a wszystko, co da się kliknąć, ma co najmniej 44 px wysokości.
- Wszystko obsłużysz klawiaturą, kolejność Tab zgadza się z układem, a fokus jest widoczny. Kontrast tekstu wynosi co najmniej 4,5:1 w obu motywach.
- Przy ustawieniu systemu „ogranicz ruch” nie ma animacji.
- Z pustym `assets/config.js` strona działa dokładnie jak bez logowania. Z wypełnionym działa scenariusz z punktu 13.9.
- Próba na skróty (tryb lokalny, każda z czterech szerokości, oba motywy):
  1. dodaj 7 zawodników z pozycjami (pierwszy skład wypełnia się sam), sprawdź R1–R6 i animację,
  2. rozegraj set z zapisem przyjęć, ataków (także „Atak w grze”), bloku, obrony i zmiany, cofnij jedną akcję, zakończ mecz z tablicy wyniku,
  3. w szczegółach meczu kliknij „Wszystkie statystyki meczu”,
  4. wybierz zawodnika w tabeli „Zawodnicy”, potem w liście „Mecz” wybierz „Wszystkie mecze”,
  5. dodaj film jako link i komentarz do niego,
  6. przejdź przez wszystkie pozycje ekranu Więcej i zmień motyw,
  7. konsola przeglądarki jest bez błędów.
- Stara kopia zapasowa z meczami bez obron i ze starymi wpisami wczytuje się bez błędów, a jej mecze liczą się w statystykach.

---

## 1. Cel i użytkownicy

Strona szkolnej drużyny siatkarskiej przygotowującej się do **WOMY – Warszawskiej Olimpiady Młodzieży**. System gry: **5-1 z libero**. Za rozgrywającym zawsze stoi przyjmujący. Strona nie objaśnia zasad siatkówki, bo drużyna je zna.

| Kto | Co robi |
|---|---|
| Trener | Ustawia skład i ustawienie wyjściowe, dodaje terminy, prowadzi notatki o rywalach. |
| Zawodnicy | Sprawdzają ustawienia, zaznaczają obecność. |
| Osoba na ławce | Zapisuje mecz na żywo: punkty, akcje zawodników (także obrony) i zmiany. |

---

## 2. System wyglądu

### 2.1 Kolory (zmienne CSS)

Każdy kolor używany w kilku miejscach jest zmienną CSS i ma wartość dla obu motywów.

| Zmienna | Jasny | Ciemny | Do czego |
|---|---|---|---|
| `--bg` | `#eef2f7` | `#0b1626` | tło strony |
| `--ink` | `#0f1c2e` | `#eef2f8` | tekst główny |
| `--mut` | `#5a6678` | `#9eabbf` | tekst pomocniczy, podpisy, etykiety sekcji, nieaktywne zakładki |
| `--line` | `#e2e6ee` | `#22324d` | ramki kart, pól i przycisków |
| `--line2` | `#eef1f6` | `#1a2a44` | linie między wierszami list i tabel |
| `--card` | `#ffffff` | `#112039` | karty, przyciski drugorzędne, pola formularzy, oba paski zakładek |
| `--soft` | `#f5f7fb` | `#0e1b31` | nagłówki i stopki tabel, pole komentarza, panele „kto?”, formularze wewnątrz kart |
| `--deep` | `#123b73` | `#0d2547` | nagłówek strony |
| `--navy` | `#123b73` | `#163a6e` | granatowe karty (tablica wyniku, szczegóły meczu, „Najbliżej”, najsłabsze ustawienie), wybrane pole przełącznika, wybrane przyciski zapisu |
| `--blue` | `#1a4f96` | (ten sam) | strefa wolna boiska |
| `--blue-t` | `#1a4f96` | `#8fb6ec` | niebieski tekst: side-out, przycisk z nazwą zawodnika, linki tekstowe |
| `--court` | `#ef8a3a` | (ten sam) | przycisk główny, pole R*n*, plakietka „Mecz”, ramka zawodnika z przodu |
| `--ball` | `#ffd23f` | (ten sam) | żółte akcenty na granacie: liczba dni, „W TRAKCIE”, „Kontynuuj”, „Zakończ mecz”, znaczek osoby, obwódka wybranego przycisku |
| `--good` | `#1b7f49` | `#52d28f` | punkt dla nas, „Idealne”, bilans dodatni |
| `--good-t` | `#156a3b` | `#6fe0a3` | zielony tekst na jasnozielonym tle (wygrany mecz, komunikat o przepisach) |
| `--bad` | `#c4321d` | `#ff7d66` | punkt rywala, „Usuń”, błędy |
| `--okbg` | `#e6f5ec` | `#123526` | tło wygranej i komunikatu „zgodne z przepisami” |
| `--errbg` | `#fdeaea` | `#3a1616` | tło przegranej, błędu ustawienia i ostrzeżenia w szczegółach meczu |
| `--peach` | `#fde4cf` | `#4a2a12` | aktywna zakładka, pigułka akcji filmu, ikona „Rywale” |
| `--peach-ink` | `#b4520f` | `#ffb27a` | ikona aktywnej zakładki, break, numery w Składzie, pinezka |
| `--pill-ink` | `#8a3d0a` | `#ffc999` | tekst pigułki akcji filmu |
| `--pin` | `#fdf0e4` | `#33230f` | tło przypiętego komentarza trenera |
| `--sel` | `#eef2f7` | `#1a2c4a` | wybrana opcja listy, wybrany mecz na liście, przyciski pomocnicze, kafelki setów bez wyniku |
| `--rank` | `#e8edf5` | `#22324d` | kółka miejsc 2 i 3 w „Najwięcej punktów” |
| `--tint-blue` | `#e8eef8` | `#18305a` | ikona „Kalendarz” na ekranie Więcej |
| `--tint-gray` | `#eef0f4` | `#1f2b40` | ikona „Panel trenera” na ekranie Więcej |
| `--dis` | `#c9d3e2` | `#2a3a55` | wyszarzony przycisk „Wyślij” |
| `--focus` | `#1a4f96` | `#ffd23f` | obwódka fokusu na jasnym tle |
| `--warnbg` | `#fff3c4` | `#4a3c0a` | tło paska błędu połączenia |
| `--warnink` | `#5a4500` | `#ffe9a0` | tekst paska błędu połączenia |

Kolory stałe:

- Kolory żetonów są w tabeli w punkcie 4.2.
- Karta boiska `#1a4f96`, pas przy siatce `#e67d2e`, linie białe `#fff`, siatka `#0f1c2e` z białą taśmą.
- Strzałki ruchu: rozgrywający `#d7192d`, pozostali `#0f1c2e` (krycie 0,75).
- Błąd ustawienia na żetonie: obwódka `#ff2d2d` o grubości 4.
- Teksty na granacie: etykiety `#c9d7ee`, nazwy `#dfe8f6`, daty i podpisy `#a9bcdc`. „Anuluj mecz” `#ffb4a6`. Bilans w karcie najsłabszego ustawienia: ujemny `#ff9a85`, dodatni `#7fe0a8`.
- Duże przyciski zakończenia akcji: zielone `#1b7f49` i czerwone `#c4321d` z białym tekstem, w obu motywach.
- Pigułka wyniku w szczegółach meczu: „Wygrana” `#1b7f49`, „Przegrana” `#c4321d`, „Remis” `#5a6678`, wszystkie z białym tekstem; „W trakcie” `--ball` z ciemnym tekstem.
- Czerwona kropka trwającego meczu w pasku zakładek: `#c4321d`.

Kontrast tekstu do tła wynosi co najmniej 4,5:1 w obu motywach, także dla szarych podpisów.

**Motyw:** przełącznik „Motyw” na ekranie Więcej (punkt 3.6) ma trzy pola: „Auto”, „Jasny”, „Ciemny”.
- „Auto” (domyślnie): strona idzie za ustawieniem systemu (`color-scheme: light dark`, `prefers-color-scheme`), a `<html>` nie ma atrybutu `data-theme`.
- „Jasny” i „Ciemny”: `<html data-theme="light">` albo `"dark"`.
- Wybór zapisuje się w localStorage pod kluczem `motyw` (JSON: `"light"` albo `"dark"`; „Auto” usuwa klucz). Krótki skrypt w `<head>` ustawia atrybut przed pierwszym narysowaniem strony, więc nie ma mignięcia złego motywu. Zmiana w innej karcie tej samej przeglądarki działa od razu.

### 2.2 Kroje pisma

- **Barlow Condensed** 600/700: nazwa drużyny, tytuły ekranów, liczby, wyniki, R*n*, żetony. **Barlow** 400/500/600/700: reszta tekstu. Oba z Google Fonts.
- Zapas, gdy czcionki się nie wczytają: `Barlow, system-ui, sans-serif`. Nigdy krój szeryfowy.
- Tekst główny: 16 px, interlinia 1,5.
- Rozmiary:
  - nazwa drużyny (`h1`): 24 px (komputer 30 px), w jednym wierszu,
  - tytuł ekranu (`h2`): 28 px (komputer 34 px),
  - nagłówki kart (`h3`): 16 px, 700; tytuły tabel (`h4`): 14,5 px, 700,
  - **etykiety sekcji** (`.lab`): 12 px, 600, wielkie litery, odstęp liter 0,6 px, kolor `--mut`,
  - etykiety pól: 13 px, 600, `--mut`,
  - drobny tekst: 12–13 px.
- Najmniejszy napis na stronie: 10 px (podpis linii końcowej na boisku, przeskalowany razem z grafiką).

### 2.3 Elementy wspólne

| Element | Wygląd | Zachowanie |
|---|---|---|
| **Przycisk** (drugorzędny) | min. 44 px wysokości, padding 8×16 px, zaokrąglenie 12 px, ramka 1 px `--line`, tło `--card`, tekst 15 px, 600 | najechanie: ramka `--mut` |
| **Przycisk główny** (`.primary`) | tło i ramka `--court`, ciemny tekst `#0f1c2e`, 700 | — |
| **Przycisk granatowy** (`.navyb`) | tło `--navy`, biały tekst 700 | „Wszystkie statystyki meczu →” |
| **Przycisk „Dodaj …”** (`.addbtn`) | przycisk główny 44 px z ikoną „+” (obrys 2,6) i napisem: „Nowy mecz”, „Dodaj film”, „Dodaj wydarzenie”, „Dodaj rywala”, „Dodaj” (zawodnik) | otwiera formularz w karcie pod spodem, `aria-expanded`. Otwarty: biały z ramką, „+” obrócony o 45° (wygląda jak „×”) |
| **Przełącznik segmentowy** (`.seg`) | biały pasek (`--card`), ramka `--line`, zaokrąglenie 14 px, padding 3 px; pola równej szerokości, 44 px, zaokrąglenie 11 px | wybrane pole: tło `--navy`, biały tekst 700, `aria-pressed="true"` |
| **Pigułki filtrów** (`.pills`) | jeden wiersz pigułek 44 px, pełne zaokrąglenie, tło `--card`, ramka `--line`; liczba przy napisie szara | wiersz przewija się w poziomie bez paska przewijania. Wybrana: tło `--navy`, biały tekst. Na komputerze pigułki „Moment akcji” i filtry filmów łamią się do kolejnych wierszy |
| **Chip** (`.chip`) | min. 44 px, padding 6×14 px, pełne zaokrąglenie, 14,5 px | wybrany (`aria-pressed="true"`): tło `--navy`, biały tekst. „Nie będę” wybrane: tło `--bad` |
| **Przycisk tekstowy** (`.x`) | min. 44 px, bez tła i ramki, 14,5 px, 600, tekst `--bad` | „Usuń”, „Usuń mecz”, „Przywróć…”. Wersja szara (`.mutx`, `--mut`) dla „Anuluj”, „Zamknij”, „Wstecz” |
| **Potwierdzenie usunięcia** | napis podkreślony, 700 | pierwsze kliknięcie zmienia napis na „Na pewno?” (albo na tekst z `data-confirm`). Drugie kliknięcie w ciągu 3 s wykonuje akcję. Po 3 s napis wraca |
| **Ołówek** (`.pencil`) | 44×44 px, bez tła i ramki, kolor `--mut`, ikona 20 px | najechanie albo fokus: tło `--sel`. Tryb edycji: ikona ptaszka w kolorze `--good` |
| **Pole formularza** | min. 44 px, 16 px, padding 8×12, zaokrąglenie 12, ramka 1 px `--line`, tło `--card` | pole wielowierszowe min. 84 px (u rywali 72 px), rozciągane w pionie |
| **Karta** (`.card`) | tło `--card`, ramka 1 px `--line`, zaokrąglenie 16 px, padding 16 px | — |
| **Formularz** (`.form`) | karta z polami w siatce kolumn po min. 170 px | wysłanie bez przeładowania strony |
| **Lista** (`.list`) | wiersze z linią `--line2` u dołu, padding 10 px | — |
| **Sekcja zwijana** (`details`) | nagłówek 44 px, grubość 600; przed tekstem strzałka z dwóch kresek 8×8 px | zamknięta: strzałka w prawo, otwarta: w dół (obrót 0,2 s) |
| **Panel „kto?”** (`.pick`) | tło `--soft`, ramka `--line`, zaokrąglenie 12, padding 12; w pierwszym wierszu pogrubione pytanie i szary tekstowy „Anuluj” z prawej, pod nimi chipy na tle `--card` | używany przy wyborze zawodnika w zapisie meczu, przy zmianie zawodnika i przy ołówku na boisku |
| **Tabela danych** (`.t`) | prawdziwa `<table>` z `<thead>`, `<th scope>` i w razie potrzeby `<tfoot>`; karta `--card` z ramką, zaokrąglenie 14 px, `border-collapse: separate; border-spacing: 0; overflow: clip`, 14 px; komórki 10×8 px z linią `--line2`; wiersz nagłówka 12 px, 600, `--mut` na tle `--soft`; liczby do prawej albo wyśrodkowane, cyfry tabelaryczne; stopka pogrubiona na tle `--soft` | mieści się w 360 px bez przewijania (stały układ kolumn) |
| **Kafelek z liczbą** (`.tile`) | karta, zaokrąglenie 14 px; podpis 13 px `--mut`, liczba Barlow Condensed 700, 32 px, drobny podpis 12 px | — |
| **Komunikat** (`#toast`) | na środku, nad dolnym paskiem zakładek (na telefonie 72 px + bezpieczny margines + 12 px od dołu, na komputerze 24 px), tło `--ink`, tekst `--bg`, zaokrąglenie 12, maks. min(92% ekranu, 520 px) | pojawia się płynnie (0,3 s) i znika po 3,5 s. Czytniki ekranu go odczytują (`role="status"`) |
| **Fokus z klawiatury** | obwódka 3 px `--focus`, odstęp 2 px; na granatowych powierzchniach (nagłówek, tablica wyniku, karty granatowe, boisko) żółta `#ffd23f` | dotyczy przycisków, pól, opcji list i linków. Kolejność Tab zgadza się z układem |
| **Ikony** | SVG w kodzie strony, obrys `currentColor`, bez emoji | przyciski z samą ikoną mają `aria-label` |
| **Mniej ruchu** | — | przy ustawieniu systemu „ogranicz ruch” wszystkie animacje i przejścia są wyłączone |

Wszystko, co da się kliknąć, ma co najmniej 44 px wysokości (wyjątki: „Usuń” przy komentarzu i link w stopce).

### 2.4 Progi szerokości

| Szerokość | Co się zmienia |
|---|---|
| < 900 px (telefon) | dolny pasek zakładek, nagłówek 60 px, wszystko w jednej kolumnie, stopka tylko na ekranie Więcej |
| ≥ 900 px (komputer) | pasek zakładek pod nagłówkiem, nagłówek 72 px, treść maks. 1100 px, układy wielokolumnowe z rozdziałów 4–10, stopka na każdym ekranie |
| 900–1019 px | pasek zakładek ma 5 pozycji jak na telefonie (z „Więcej”) |
| ≥ 1020 px | pasek ma wszystkie zakładki, bez „Więcej” i bez wiersza „‹ Więcej” |
| ≤ 600 px | Skład (edycja): wiersz zawodnika w trzech rzędach |
| ≤ 420 px | Skład (podgląd ustawienia wyjściowego): rola nad osobą; ekran „Drużyna założona”: podpisy nad wartościami |

Zasada: na żadnej szerokości od 360 px w górę nic nie wystaje poza ekran, żaden napis nie jest ucięty (poza nazwą drużyny w nagłówku, ucinaną wielokropkiem), a dolny pasek niczego nie zasłania.

---

## 3. Układ strony

**Telefon:** nagłówek, treść jednego ekranu, dolny pasek zakładek przyklejony do dołu ekranu, komunikat. Treść ma dolny odstęp, więc pasek niczego nie zasłania.

**Komputer:** nagłówek, pasek zakładek przyklejony do góry ekranu, treść (maks. 1100 px, wyśrodkowana), stopka, komunikat.

Każdy ekran to `<section class="view" id="v-…">`. Widoczny jest tylko aktywny; `<body data-tab="…">` mówi, który.

### 3.1 Nagłówek (`header.top`)

Tło `--deep`, wysokość 60 px (komputer 72 px), jeden wiersz.

| Element | Treść | Szczegóły |
|---|---|---|
| Nazwa drużyny (`h1#teamName`) | z pola „Nazwa drużyny” w Składzie (w trybie Supabase w Panelu trenera), domyślnie „Nasza drużyna”; na ekranie logowania „Centrum drużyny siatkówki” | Barlow Condensed 700, 24 px (komputer 30 px), biała. Za długa nazwa kończy się wielokropkiem, pełna jest w podpowiedzi |
| Odliczanie, telefon (`#cd`) | „*Rodzaj* **za N dni**”, np. „WOMY **za 5 dni**”; zamiast „za N dni” także „Dziś” (0 dni) i „Jutro” (1 dzień). Rodzaj to „Trening”, „Mecz”, „WOMY” albo „Inne” | pigułka 32 px na tle bieli o kryciu 12%, tekst `#dfe8f6` 13 px, część czasowa żółta. Pole kliknięcia 44 px. Otwiera ekran Więcej |
| Odliczanie, komputer (`#cdD`) | „*nazwa wydarzenia* · *dzień* *miesiąc* **za N dni**”, np. „WOMY – ćwierćfinał · 18 gru **za 5 dni**” | pigułka 38 px, 14,5 px. Otwiera Kalendarz |
| Znaczek osoby (`#meBtn`) | koło 34 px, żółte (`--ball`), granatowy tekst Barlow Condensed: „#7” dla zawodnika z numerem, „T” dla trenera, pierwsza litera imienia dla zawodnika bez numeru, ikona osoby, gdy nikt nie jest wybrany | pole kliknięcia 44 px; etykieta „Jestem: *Imię Nazwisko*” albo „Jestem: nikt nie jest wybrany”. Na komputerze obok koła pełne imię i nazwisko („Trener” albo „Kim jesteś?”), całość na półprzezroczystej pigułce. Otwiera ekran Więcej |

Nazwa wydarzenia: jeśli nie zaczyna się od nazwy rodzaju, przed nią jest rodzaj i dwukropek, np. „Mecz: Sparing z SP 45”, ale „WOMY – ćwierćfinał” bez „WOMY:”.

Które wydarzenie liczy odliczanie: najbliższe wydarzenie dziś lub później, przy czym **Mecz** i **WOMY** mają pierwszeństwo przed Treningiem i Innym. Trening pokazuje się tylko wtedy, gdy nie ma żadnego meczu. Bez wydarzeń pigułki nie ma.

Na ekranie logowania nagłówek ma tylko nazwę, bez pigułki i znaczka.

### 3.2 Stan danych i pasek błędu połączenia

Tekst stanu danych (`#stat`) jest na ekranie Więcej, pod kartą osoby (13 px, `--mut`):

| Sytuacja | Tekst |
|---|---|
| łączenie z bazą | „Łączenie z danymi drużyny…” |
| baza odpowiedziała | „Dane drużyny zsynchronizowane: każdy widzi to samo.” |
| brak odpowiedzi po 10 s | „Nie udało się jeszcze połączyć: dane mogą być nieaktualne.” |
| błąd połączenia | „Brak połączenia z danymi drużyny.” |
| brak wspólnej bazy, strona otwarta w Claude bez logowania | „Tryb lokalny: zaloguj się w Claude, żeby zmiany trafiały do całej drużyny.” |
| brak wspólnej bazy, strona otwarta poza Claude | „Dane zapisują się na tym urządzeniu. Przeniesiesz je kopią zapasową w zakładce Skład.” |
| tryb Supabase, nikt nie jest zalogowany | „Zaloguj się, żeby zobaczyć dane drużyny.” |

W trybie Supabase po zalogowaniu stan pokazuje pierwsze cztery teksty.

**Pasek błędu połączenia** (`#netbar`, `role="status"`): przy błędzie połączenia albo braku odpowiedzi po 10 s nad treścią każdego ekranu jest wąski żółty pasek (`--warnbg`, tekst `--warnink`, 13,5 px, 600, zaokrąglenie 10) z tym samym tekstem. Znika, gdy połączenie wróci.

### 3.3 Dolny pasek zakładek (telefon, `nav#btabs`)

- Przyklejony do dołu ekranu, wysokość 72 px + `env(safe-area-inset-bottom)`, tło `--card`, linia `--line` u góry.
- Pięć pozycji równej szerokości, każda to link z ikoną (22 px, obrys 2) w polu 56×30 px (zaokrąglenie 15) i napisem 12 px, 600, `--mut`:

| Napis | Adres |
|---|---|
| „Boisko” | `#ustawienia` |
| „Mecze” | `#mecz` |
| „Statystyki” | `#statystyki` |
| „Filmy” | `#highlights` |
| „Więcej” | `#wiecej` |

- Aktywna pozycja: pole ikony `--peach`, ikona `--peach-ink`, napis `--ink`, 700, `aria-current="page"`.
- Kalendarz, Rywale, Skład i Panel trenera otwierają się z ekranu Więcej pod swoimi adresami (`#kalendarz`, `#rywale`, `#sklad`, `#trener`). Wtedy aktywne jest „Więcej”.
- **Czerwona kropka** (10 px, `#c4321d`, obwódka w kolorze tła) przy ikonie „Mecze”, gdy jest niezakończony mecz. Czytniki ekranu słyszą „Mecze (mecz w trakcie)”.
- Ekran logowania nie ma paska.

### 3.4 Pasek zakładek na komputerze (`nav#tabs`)

- Pod nagłówkiem, przyklejony do góry ekranu przy przewijaniu, wysokość 60 px, tło `--card`, linia `--line` u dołu.
- Pozycje: ikona (20 px) i napis w jednym wierszu, 44 px wysokości, padding 0×16 px, zaokrąglenie 12, 15 px, 600, `--mut`; najechanie: tło `--sel`. Aktywna: tło `--peach`, ikona `--peach-ink`, napis `--ink`, 700.
- Od 1020 px: „Boisko”, „Mecze”, „Statystyki”, „Filmy”, „Kalendarz”, „Rywale”, „Skład”, a u zalogowanego trenera w trybie Supabase także „Panel trenera”. Bez „Więcej”.
- Od 900 do 1019 px: pięć pozycji jak na telefonie, z „Więcej”.
- Czerwona kropka trwającego meczu jak na telefonie.

### 3.5 Adresy i przechodzenie

- Nieznany albo pusty adres otwiera Boisko. Tak samo `#trener` dla każdego, kto nie jest zalogowanym trenerem.
- `#mecz/<id>` otwiera szczegóły meczu (punkt 5.2). Mecz, którego nie ma (albo właśnie zniknął), wraca do listy `#mecz` z komunikatem „Nie ma takiego meczu.”; strona sprawdza to dopiero po wczytaniu danych.
- Po zmianie ekranu strona przewija się na samą górę.
- **Wiersz „‹ Więcej”**: nad Kalendarzem, Rywalami, Składem i Panelem trenera jest link „‹ Więcej” (44 px, `--blue-t`, 600) prowadzący do `#wiecej`. Od 1020 px go nie ma.

### 3.6 Ekran „Więcej” (`#wiecej`)

Od góry:

1. **Karta osoby:** znaczek 46 px (jak w nagłówku), obok pogrubione imię i nazwisko (dla trenera „Trener”, gdy nikt nie jest wybrany „Kim jesteś?”) i szary opis: rola i pozycje, np. „Zawodnik · Przyjmujący, Libero” („Statystyk · …” w trybie Supabase, „Trener” albo „Trener · login *login*”; bez wyboru „Wybierz siebie z listy.”).
   - tryb Supabase: po prawej przycisk „Wyloguj” (działa od razu, bez pytania),
   - tryb lokalny i wspólny: zamiast niego pole „Jestem” (`#meSel`): „— wybierz —”, zawodnicy jako „#7 Imię Nazwisko” (według numeru), na końcu „Trener”. Wybór zapamiętuje urządzenie (localStorage `me`).

   Pod kartą szary tekst stanu danych (punkt 3.2).
2. **Granatowa karta „Najbliżej”** (gdy jest wydarzenie z odliczania): etykieta „NAJBLIŻEJ”, pogrubiona nazwa wydarzenia, pod nią „*dzień* *miesiąc* · *godzina*” (i miejsce, jeśli jest), z prawej żółte „Za 5 dni” / „Dziś” / „Jutro” (Barlow Condensed 34 px). Dla wybranego zawodnika pod spodem dwa przyciski obecności „Będę” (wybrany: żółty z ciemnym tekstem) i „Nie będę” (wybrany: żółty), działające jak w Kalendarzu.
3. **Lista linków** (karta, wiersze 60 px z ikoną w kolorowym kwadracie 36 px, pogrubionym tytułem, szarym opisem i strzałką „›”):
   - „Kalendarz i obecność” (`#kalendarz`, ikona kalendarza na `--tint-blue`): „*N* wydarzeń w tym tygodniu” (z odmianą: 1 wydarzenie, 2–4 wydarzenia, 5 wydarzeń) albo „Brak wydarzeń”. Tydzień to poniedziałek–niedziela z dzisiejszym dniem,
   - „Rywale” (`#rywale`, tarcza na `--peach`): „*N* drużyn” (1 drużyna, 2–4 drużyny, 5 drużyn),
   - „Skład” (`#sklad`, ludzie na `--okbg`): „*N* zawodników” (1 zawodnik),
   - „Panel trenera” (`#trener`, koło zębate na `--tint-gray`, tylko trener w trybie Supabase): „Konta, nazwa drużyny, kopia zapasowa”.
4. **„Motyw”**: przełącznik segmentowy „Auto”, „Jasny”, „Ciemny” (punkt 2.1).
5. **Stopka** na dole ekranu.

### 3.7 Stopka

Linia `--line` u góry, 14 px, kolor `--mut`. Z lewej „Centrum drużyny siatkówki · przygotowania do WOMY Warszawa”, z prawej link „Kod na GitHubie” (`https://github.com/WisniowaStudio/WOMy`, podkreślony, w kolorze tekstu). Na telefonie stopka jest tylko na ekranie Więcej i na ekranie logowania, na komputerze na każdym ekranie.

---

## 4. Zakładka „Boisko” (`#ustawienia`)

Telefon, od góry: przełącznik „Ustawienie”, karta boiska (maks. 520 px, wyśrodkowana) z legendą, panel sterowania. Komputer: z lewej karta boiska (maks. 470 px) z legendą na całą wysokość, z prawej przełącznik „Ustawienie” i pod nim panel sterowania.

### 4.1 Boisko (SVG 300×350)

| Warstwa | Opis |
|---|---|
| Karta boiska | `.court-card`: tło `#1a4f96`, zaokrąglenie 20 px, padding 6 px, cień `0 8px 24px rgba(18,59,115,.25)`; wewnątrz SVG z prostokątem `#1a4f96` (strefa wolna) o zaokrągleniu 14 |
| Napis nad siatką | „Siatka · strona rywala”, 11 px, `#c9d7ee`, wyśrodkowany |
| Siatka | pas `#0f1c2e` (7 jednostek) z białą taśmą (3 jednostki) u góry, szerszy niż boisko |
| Boisko | kwadrat 270×270 `#ef8a3a` z białą linią 2 px; pas strefy ataku do linii 3 m w kolorze `#e67d2e`, linia 3 m biała |
| Numery stref | „1”–„6”, Barlow Condensed 700, 30 px, biały o kryciu 0,32. Widoczne tylko w trybach „Strefy” i „Nasza zagrywka” |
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
- **Libero** zastępuje środkowego z tylnej linii we wszystkich trybach poza „Strefy”. Wyjątek: w trybie „Nasza zagrywka”, gdy ten środkowy zagrywa ze strefy 1, zostaje on na boisku. Żeton, którego nie ma na boisku, płynnie znika (krycie 0, 0,45 s) w miejscu swojego zastępcy.
- Zmiana ustawienia albo trybu: żetony przesuwają się płynnie w 0,7 s (`cubic-bezier(.3,.7,.2,1)`). W animacji „Odtwórz akcję” ruch trwa 2 s (`cubic-bezier(.45,.05,.3,1)`).
- Błąd ustawienia: żetony winnych zawodników mają czerwoną obwódkę `#ff2d2d` o grubości 4.

**Legenda** pod boiskiem, w jednym łamanym wierszu (12,5 px, `--mut`, kółka 10 px):
- „Rozgrywający” (żółte),
- „Atakujący” (malinowe),
- „Przyjmujący” (niebieskie),
- „Środkowy” (granatowe z szarą obwódką 1 px),
- „Libero” (zielone).

### 4.3 Kłódka (`#lockbtn`)

Ustawienie przy przyjęciu zagrywki jest stałe: pochodzi tylko z tabeli w punkcie 4.5 i nikt go nie zmienia dla drużyny, także trener. Kłódka służy wyłącznie do chwilowego podglądu przesuniętych pozycji na własnym urządzeniu.

**Wygląd**

- Koło 44×44 px w prawym górnym rogu boiska, bez tła i ramki.
- Ikona kłódki 18×18 px, obrys 2,2 px.
- W obu stanach ten sam kolor i krycie: biały, krycie 0,7 (1 po najechaniu albo przy fokusie). Stan rozróżnia tylko ikona.
- **Zamknięta:** kabłąk wpięty w korpus z obu stron. Etykieta i podpowiedź: „Pozycje zablokowane – kliknij, aby przesuwać u siebie”.
- **Otwarta:** kabłąk podniesiony i odpięty z prawej strony (prawe ramię kończy się wyraźnie nad korpusem). Etykieta i podpowiedź: „Przesuwasz pozycje u siebie (podgląd) – kliknij, aby zablokować”.

**Kiedy wolno przesuwać**

- Kłódka działa tak samo dla wszystkich: trenera, statystyka, zawodnika i trybu bez logowania.
- Stan kłódki dotyczy tylko tego urządzenia i nie jest nigdzie zapisywany. Otwarcie u jednej osoby nic nie zmienia u innych. Po wejściu na stronę (także po odświeżeniu) kłódka jest zamknięta.
- Przeciąganie działa tylko w trybie „Przyjęcie zagrywki” przy otwartej kłódce. Wtedy kursor nad żetonem to „łapka”, a przewijanie dotykiem na boisku jest wyłączone. W pozostałych przypadkach dotyk przewija stronę.
- Próba przeciągnięcia przy zamkniętej kłódce pokazuje komunikat „Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.”
- W trybie zmiany ołówka (punkt 4.7) przeciąganie jest wyłączone, także przy otwartej kłódce.
- Kliknięcie kłódki tylko ją otwiera albo zamyka, bez żadnego pytania.

**Podgląd tylko w pamięci strony**

- Przesunięte pozycje to podgląd tylko na tym urządzeniu, trzymany w pamięci strony osobno dla każdego ustawienia R1–R6. Nie trafiają do bazy, do localStorage ani do kopii zapasowej. Nie ma zapisu pozycji przyjęcia dla drużyny.
- Podgląd zostaje przy przełączaniu ustawień R1–R6, momentów akcji i zakładek oraz po zamknięciu kłódki: boisko dalej pokazuje przesunięte pozycje, tylko nie da się ich ruszać.
- Gdy w którymkolwiek ustawieniu pozycje różnią się od tabeli, nad boiskiem jest pasek podglądu (ten sam co przy ołówku, punkt 4.7): „Podgląd zmian – ustawienie drużyny się nie zmienia.” z przyciskiem „Wróć do ustawienia drużyny”. Przy obu podglądach naraz (ołówek i pozycje przyjęcia) pasek jest jeden, a przycisk czyści oba (pozycje przyjęcia we wszystkich R1–R6).
- „Przywróć domyślne ustawienie przyjęcia” (punkt 4.4) widzi każdy. Kliknięcie od razu, bez pytania, przywraca pozycje z tabeli tylko w bieżącym ustawieniu.
- Podgląd pozycji przyjęcia kończy się:
  - po odświeżeniu strony albo zamknięciu karty,
  - po wylogowaniu (wylogowanie działa od razu, bez pytania),
  - po kliknięciu „Wróć do ustawienia drużyny” (wszystkie ustawienia),
  - po kliknięciu „Przywróć domyślne ustawienie przyjęcia” (tylko bieżące ustawienie).

### 4.4 Panel sterowania

Od góry:

1. Etykieta sekcji „USTAWIENIE” i przełącznik segmentowy w kolejności meczowej: „R1”, „R6”, „R5”, „R4”, „R3”, „R2” (Barlow Condensed 18 px). Domyślnie wybrane jest R1. Na telefonie przełącznik stoi nad boiskiem.
2. Etykieta „MOMENT AKCJI” i pigułki: „Strefy”, „Przyjęcie zagrywki”, „Nasza zagrywka”, „Gra po przejściu”. Domyślnie wybrane są „Strefy”.
3. Jeden wiersz przycisków (52 px, zaokrąglenie 14):
   - główny „Odtwórz akcję” z ikoną trójkąta, z podpowiedzią „przyjęcie → rozegranie → atak → powrót”,
   - drugorzędny „Następny obrót →”: przechodzi do kolejnego ustawienia w kolejności meczowej (R1 → R6 → … → R2 → R1).
4. **Karta opisu**:
   - tytuł „R*n* · rozgrywający w strefie *n*” (Barlow Condensed 22 px, komputer 26 px),
   - siatka z etykietą `--mut` i pogrubioną wartością:
     - „Przód”: trzy nazwiska ze stref 4, 3, 2, oddzielone „ · ”,
     - „Tył”: trzy nazwiska ze stref 5, 6, 1 (z libero zamiast środkowego, jeśli wchodzi),
     - „Zagrywa”: osoba ze strefy 1.

     Zamiast nazwiska, gdy rola nie ma przypisanej osoby, stoi nazwa roli.
   - w trybach „Strefy” i „Przyjęcie zagrywki” komunikat o przepisach (punkt 4.6),
   - w trybie „Przyjęcie zagrywki”, u każdego, gdy pozycje na boisku w bieżącym ustawieniu (z podglądu, punkt 4.3) różnią się od tabeli: czerwony przycisk tekstowy „Przywróć domyślne ustawienie przyjęcia” dla bieżącego ustawienia (działanie w punkcie 4.3).

Kliknięcie ustawienia, trybu albo „Następny obrót” przerywa animację.

### 4.5 Pozycje w czterech trybach i animacji

**Strefy w R1** (stałe ustawienie wyjściowe):

| Strefa | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Rola | Rozgrywający | Przyjmujący 1 | Środkowy 1 | Atakujący | Przyjmujący 2 | Środkowy 2 |

Strefa roli po obrotach: `((p − 1 − k) mod 6) + 1`, gdzie *p* to strefa w R1, a *k* = `(7 − R) mod 6`. Strefy 2, 3, 4 to przód, a 1, 5, 6 to tył.

**„Strefy”:** każdy w środku swojej strefy. Środki stref (x, y):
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

- Pozycje przyjęcia pochodzą tylko z tej tabeli: korzystają z niej boisko, animacja akcji i zapis meczu. Nie ma ustawienia przyjęcia zapisanego dla drużyny; dokument `cfg/receive` nie jest ani czytany, ani zapisywany. Na boisku (także w animacji) podgląd z kłódki (punkt 4.3) zastępuje wartości z tabeli tylko na danym urządzeniu i tylko do odświeżenia strony. Zapis meczu zawsze korzysta z tabeli.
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

**„Odtwórz akcję”**: cztery etapy po kolei (łącznie 10,9 s). Podpis każdego etapu jest na dole boiska.

| Etap | Podpis | Start | Co się dzieje |
|---|---|---|---|
| 1 | „1. Przyjęcie zagrywki” | 0 s | pozycje przyjęcia ze strzałkami, normalne tempo |
| 2 | „2. Rozgrywający wbiega do siatki” | 1,8 s | rusza się tylko rozgrywający, do (0,62, 0,05), w 2 s |
| 3 | „3. Atakujący nabiegają do ataku” | 4,4 s | atakujący z przodu idą pod siatkę (x celu, y 0,13), z tyłu za linię 3 m (x celu, y 0,42). Libero zostaje na swoim miejscu z przyjęcia. Ruch trwa 2 s |
| 4 | „4. Powrót na swoje pozycje” | 7,8 s | pozycje z „Gra po przejściu”, w 2 s |
| koniec | „Linia końcowa i pole zagrywki” | 10,9 s | zwykłe tempo animacji, zostaje tryb „Gra po przejściu” |

### 4.6 Sprawdzanie przepisów

Działa w trybach „Strefy” i „Przyjęcie zagrywki”.

- Pary przód–tył: 4–5, 3–6 i 2–1. Zawodnik z przodu musi mieć mniejsze y (stać bliżej siatki) niż jego para z tyłu.
- Rzędy: 4 musi być na lewo od 3, a 3 na lewo od 2. Tak samo 5 na lewo od 6, a 6 na lewo od 1.

| Wynik | Wygląd i treść |
|---|---|
| poprawnie | zielone pole (`--okbg`, tekst `--good-t`, 600) z ptaszkiem: „Ustawienie zgodne z przepisami.” |
| błąd | czerwone pole (`--errbg`): pogrubione „Błąd ustawienia”, potem „ (zaznaczone na czerwono):”, a pod spodem po jednym zdaniu na błąd: „*Imię Nazwisko* (strefa *a*) musi stać bliżej siatki niż *Imię Nazwisko* (strefa *b*).” albo „… musi stać bardziej w lewo niż … (strefa *b*).”. Do tego czerwone obwódki na żetonach |

### 4.7 Ołówek i podgląd zmian (`#editbtn`)

Ołówek pozwala sprawdzić na boisku inny skład bez zmieniania składu drużyny. Widzi go i może go używać każdy: trener, statystyk, zawodnik oraz tryb bez logowania.

**Ołówek**

- Koło 44×44 px w lewym górnym rogu boiska, symetrycznie do kłódki. Bez tła i ramki.
- Ikona ołówka 18×18 px, obrys 2,2 px, kolor biały, krycie 0,7 (1 po najechaniu albo przy fokusie), czyli jak kłódka.
- Etykieta i podpowiedź: „Zmień zawodników na boisku (tylko podgląd)”. `aria-pressed` pokazuje, czy tryb zmiany jest włączony.
- Kliknięcie włącza **tryb zmiany**. Ikona zmienia się wtedy w ptaszka (`#52d28f`, krycie 1). Ponowne kliknięcie kończy tryb zmiany.
- Tryb zmiany wyłącza się po wyjściu z zakładki i po odświeżeniu strony. Podgląd zostaje.

**Tryb zmiany**

- Żetony stojące na boisku są przyciskami (`role="button"`, `aria-pressed`). Etykieta ma postać „Imię Nazwisko (Rola)”, a przy pustej roli „Rola: nie przypisano”. Wybiera się je klawiszem Tab, a potem Enter albo Spacją. Kursor nad żetonem to „rączka”. Żetonu, którego w danym trybie nie ma na boisku (np. libero w „Strefach”), nie da się wybrać.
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
- Gdy podgląd różni się od pierwszego składu, nad boiskiem jest pasek. Ma tło `--card`, ramkę `--line`, żółtą kreskę `--ball` 4 px z lewej, zaokrąglenie 12 px, tekst 14 px, 600. Na pasku jest napis „Podgląd zmian – ustawienie drużyny się nie zmienia.” i przycisk „Wróć do ustawienia drużyny”, który przywraca ustawienie wyjściowe ze Składu. Ten sam pasek pokazuje podgląd pozycji przyjęcia (punkt 4.3). Przy obu podglądach pasek jest jeden, a przycisk czyści oba. Gdy po kolejnych zmianach skład znowu jest taki jak pierwszy, podgląd i pasek znikają same.
- Wyjście z zakładki i odświeżenie strony **nie** kończą podglądu. Podgląd kończy się (boisko wraca do pierwszego składu) tylko:
  - po kliknięciu „Wróć do ustawienia drużyny”,
  - po wylogowaniu (tryb Supabase),
  - gdy trener zmieni pierwszy skład (ustawienie wyjściowe w Składzie, także przez automatyczne uzupełnienie) albo usunie zawodnika z pierwszego składu lub z podglądu. Wtedy boisko pokazuje nowy skład trenera, a strona pokazuje komunikat „Trener zmienił pierwszy skład – podgląd wyczyszczony.” Strona sprawdza to dopiero wtedy, gdy dane drużyny są już wczytane z bazy.

---

## 5. Zakładka „Mecze” (`#mecz`)

Nagłówek ekranu: tytuł „Mecze” (Barlow Condensed 28 px), a z prawej przycisk główny „Nowy mecz” z ikoną + (`#plusm`). Przycisk jest ukryty, gdy na tym urządzeniu trwa zapis meczu, oraz dla osób bez prawa zapisu meczów.

Na telefonie ekran pokazuje albo listę, albo szczegóły jednego meczu, albo trwający mecz. Na komputerze lista i szczegóły stoją obok siebie (lista maks. 380 px z lewej, szczegóły z prawej). Bez meczu w adresie komputer pokazuje obok listy szczegóły najnowszego zakończonego meczu, a wybrany wiersz listy ma tło `--sel`.

### 5.1 Lista meczów

1. **Formularz nowego meczu** (karta pod nagłówkiem, po kliknięciu „Nowy mecz”):

   | Pole | Typ | Domyślnie / podpowiedź |
   |---|---|---|
   | „Rywal” | tekst, wymagany, z podpowiedziami nazw z zakładki Rywale | „np. SP 123” |
   | „Data” | data | dzisiaj |
   | „Zaczynamy w” | lista „R1”, „R6”, „R5”, „R4”, „R3”, „R2” | R1 |
   | „Pierwsza zagrywka” | lista „Rywal (przyjmujemy)”, „My” | Rywal (przyjmujemy) |

   Przyciski: główny „Zacznij mecz” oraz szary tekstowy „Anuluj”. Kursor od razu stoi w polu „Rywal”. Po starcie mecz dostaje kopię ustawienia wyjściowego (`lu`), a urządzenie zapamiętuje go jako aktywny (localStorage `am`).

2. **Granatowa karta każdego niezakończonego meczu** (tło `--navy`, zaokrąglenie 16):
   - żółte „W TRAKCIE” z kropką (12 px, 700),
   - pogrubione „vs *Rywal* · set *n*”,
   - szare „*dzień* *miesiąc* · w setach *a*:*b*” (liczą się tylko zakończone sety, bez bieżącego),
   - z prawej wynik bieżącego seta „12:9” (Barlow Condensed 34 px),
   - żółty przycisk „Kontynuuj” (osoby z prawem zapisu meczu) albo „Podgląd” (pozostali).

   Karta poza przyciskiem jest linkiem do szczegółów meczu. Usuwanie meczu jest tylko w szczegółach.

3. **„Zakończone”** (etykieta sekcji) i karta z wierszami, od najnowszej daty. Cały wiersz (min. 68 px) jest linkiem do `#mecz/<id>`:
   - pole wyniku w setach 50×44 px (Barlow Condensed 22 px, zaokrąglenie 10): wygrana `--okbg` z tekstem `--good-t`, przegrana `--errbg` z tekstem `--bad`, remis szare (`--sel`),
   - pogrubiony rywal, pod nim szare „12 gru · 25:20, 18:25, 15:11” (wyniki setów),
   - strzałka „›”.

   Bez zakończonych meczów: „Nie ma jeszcze zakończonych meczów. Kliknij **Nowy mecz**, żeby zacząć.” (bez prawa zapisu: „Nie ma jeszcze zakończonych meczów.”).

**Podgląd trwającego meczu** (osoby bez prawa zapisu, przycisk „Podgląd”): tablica wyniku bez przycisków, karta stanu z przyciskiem „Wróć do listy” i „Ostatnie akcje”. Podgląd zmienia się na żywo i zamyka się sam, gdy mecz się skończy.

### 5.2 Szczegóły meczu (`#mecz/<id>`)

Od góry:

1. **Granatowy nagłówek** (zaokrąglenie 16): link „‹ Mecze” (na komputerze ukryty, bo lista jest obok); pod nim w trzech kolumnach: z lewej „My” i nasz wynik w setach (Barlow Condensed 64 px, komputer 80 px), na środku pigułka „Wygrana” (zielona), „Przegrana” (czerwona) albo „Remis” (szara) i data, z prawej nazwa rywala i jego wynik. Dla niezakończonego meczu pigułka „W trakcie” (żółta), a wynik liczy tylko zakończone sety.
2. **Kafelki setów**: „Set *n*” i wynik (Barlow Condensed 28 px), trzy w rzędzie, kolejne w następnych rzędach. Wynik zielony przy wygranym secie, czerwony przy przegranym.
3. **„W skrócie”** (karta): trzy liczby (30 px) z podpisami: side-out % (`--blue-t`), break % (`--peach-ink`), asy. Gdy któreś ustawienie ma ujemny bilans, pod nimi czerwone pole: „Najwięcej punktów straciliśmy w R*n* (−x)” (ustawienie z najniższym bilansem).
4. **„Najwięcej punktów”** (karta, obok „W skrócie” na komputerze): trzech zawodników z największą liczbą punktów (atak + as + blok punktowy), z numerem miejsca w kółku 24 px (pierwsze żółte, pozostałe `--rank`) i „**n** pkt”. Ukryta, gdy w meczu nie ma akcji zawodników.
5. **„Filmy z meczu”** (karta-link, tylko gdy mecz ma filmy): ikona odtwarzania, pod tytułem „*N* filmy · *M* komentarzy” (z odmianą). Otwiera Filmy z filtrem tego meczu (punkt 7.2).
6. Dla niezakończonego meczu: „Kontynuuj mecz” (przycisk główny) albo „Podgląd meczu”.
7. Granatowy przycisk na całą szerokość „Wszystkie statystyki meczu →”: otwiera Statystyki z „Mecz” = ten mecz i „Zawodnik” = „Wszyscy zawodnicy”.
8. Czerwony tekstowy „Usuń mecz” (osoby z prawem zapisu meczu): pierwsze kliknięcie zmienia napis na „Na pewno?” na 3 s, drugie usuwa mecz i wraca do listy (bez komunikatu „Nie ma takiego meczu.”).

### 5.3 Trwający mecz

Widok zapisu otwiera się na `#mecz`, gdy urządzenie ma aktywny mecz. Na komputerze tablica wyniku zajmuje całą szerokość, pod nią z lewej karta stanu i sekcje 1–3, a z prawej wąska kolumna (maks. 340 px) z Cofnij, Zmiana i „Ostatnie akcje”. Na telefonie te elementy są pod sekcjami.

1. **Tablica wyniku** (tło `--navy`, zaokrąglenie 16):
   - u góry żółte „● MECZ W TRAKCIE” i szare „vs *Rywal* · *data*”,
   - „My” i nasz wynik seta (Barlow Condensed 76 px, komputer 96 px), na środku żółte „Set *n*”, pod nim „*a* : *b* w setach” i wyniki poprzednich setów „25:20, 18:25”, z prawej nazwa rywala (łamana, nigdy ucinana) i jego wynik,
   - przyciski (44 px, zaokrąglenie 10): „Następny set” (przezroczysty, biała ramka; otwiera i zamyka formularz następnego seta), „Zakończ mecz” (żółty; pierwsze kliknięcie: „Na pewno zakończyć?”), „Anuluj mecz” (jasnoczerwony tekst; pierwsze kliknięcie: „Usunąć cały mecz?” na 3 s, drugie usuwa trwający mecz ze wszystkimi setami i akcjami, wraca do listy i pokazuje komunikat; anulowany mecz nie trafia do statystyk). Na telefonie przyciski są w wierszu pod wynikiem, na komputerze w prawym górnym rogu tablicy.
2. **Formularz „Następny set”** (karta pod tablicą, gdy otwarty): „Zaczynamy w” (domyślnie bieżące ustawienie), „Pierwsza zagrywka” („Rywal”, „My”), przycisk główny „Zacznij set *n+1*” i szary „Anuluj”.
3. **Karta stanu:** pomarańczowe pole „R*n*” (44 px), pogrubione „Przyjmujemy” albo „Zagrywamy”, pod spodem szare „zagrywa rywal” albo „zagrywa *Imię I.*”. Z prawej przycisk „Pokaż ustawienie”, który otwiera Boisko w tym obrocie w trybie przyjęcia.
4. **„1. Przyjęcie – kto i jak?”** (karta, gdy przyjmujemy): trzech przyjmujących z bieżącego ustawienia (przyjmujący 1, przyjmujący 2 i libero, od lewej tak, jak stoją w przyjęciu; libero z szarym dopiskiem „· libero”). Wiersz: krótka nazwa („#11 Alicja L.”) i trzy równe przyciski (44 px, ramka 1,5 px, zaokrąglenie 10): „Błąd” (czerwona ramka i tekst), „Pozytywne”, „Idealne” (zielona ramka i tekst). Wybrany przycisk jest granatowy z białym tekstem; ponowne kliknięcie go odznacza. Na telefonie nazwa jest nad przyciskami, na komputerze w kolumnie 170 px.

   **„1. Zagrywka”** (gdy zagrywamy): jeden wiersz z krótką nazwą zagrywającego i szarym „· zagrywa” oraz przyciski „Błąd”, „Pozytywna”, „As”.
5. **„2. W trakcie akcji”** (karta): dwa duże przyciski (48 px, komputer 52 px) „Atak w grze (0)” i „Obrona”. Wybrany jest granatowy z żółtą obwódką 3 px i otwiera pod spodem panel „*Atak w grze*: kto?” albo „Obrona: kto?”. Wybór osoby od razu zapisuje akcję bez punktu, zamyka panel i dopisuje wiersz w „Ostatnie akcje”. Ponowne kliknięcie wybranego przycisku albo „Anuluj” zamyka panel. Pod chipami szara notka „Wybór osoby od razu zapisuje akcję. *Nazwa* nie zmienia wyniku.”
6. **„3. Jak skończyła się akcja?”** (karta):
   - zielona etykieta „PUNKT DLA NAS” i trzy zielone przyciski (54 px, komputer 58 px): „Atak”, „Blok”, „Błąd rywala”,
   - czerwona etykieta „PUNKT DLA RYWALA” i cztery czerwone: „Błąd ataku”, „Zablokowani”, „Atak rywala”, „Inny błąd” (na telefonie 2×2, na komputerze w jednym rzędzie),
   - po „Atak”, „Blok”, „Błąd ataku” albo „Zablokowani” pod daną grupą otwiera się panel „*Nazwa*: kto?” z chipami zawodników, chipem „Bez zawodnika” i szarym „Anuluj”; przycisk, który czeka na wybór, ma żółtą obwódkę 3 px. Ponowne kliknięcie tego samego przycisku zamyka panel,
   - szara etykieta „BEZ SZCZEGÓŁÓW” i dwa przyciski 48 px na białym tle: „+1 Punkt dla nas” (zielona ramka i tekst) i „+1 Punkt dla rywala” (czerwona). Dodają punkt bez powodu i bez zawodnika.

   **Kto jest w panelu „kto?”** (zawodnicy z przodu mają pomarańczową ramkę 2 px i są pierwsi, w kolejności stref 4, 3, 2; zawodnicy z tyłu mają szary dopisek „· 2. linia”):

   | Akcja | Kto jest do wyboru |
   |---|---|
   | Atak, Błąd ataku, Zablokowani, Atak w grze | przód bez rozgrywającego oraz przyjmujący i atakujący z tyłu; nigdy libero ani środkowy z tyłu |
   | Blok | tylko przód (z rozgrywającym, jeśli jest z przodu) |
   | Obrona | wszyscy na boisku, także libero |

   Gdy w składzie brakuje ról: „Przypisz zawodników do ról w zakładce Skład, żeby strona wiedziała, kto jest na boisku (obwódka) i kto zagrywa.”
7. **Cofnij i Zmiana** (dwa przyciski obok siebie, 48 px): „Cofnij” z ikoną strzałki (nieaktywny, gdy w secie nic nie ma) i „Zmiana” (podpowiedź „Zmiana zawodnika”, z licznikiem „ · N w secie”, gdy były zmiany). „Zmiana” otwiera panel zmiany (wybrany: granatowy):
   - krok 1: „Kto schodzi?”, chipy osób na boisku według bieżącego składu meczu (z libero), np. „#11 Alicja L. · Przyjmujący 2”, i szary „Anuluj”,
   - krok 2: „Kto wchodzi za #11 Alicja L. (Przyjmujący 2)?”, chipy osób z ławki (spoza składu meczu), według numeru, z pozycjami po przecinku, np. „#7 Iga S. · Przyjmujący, Libero”. Bez ławki: „Brak zawodników na ławce. Dodaj ich w zakładce Skład.” Szare „Wstecz” i „Anuluj”.
8. **„Ostatnie akcje”** (karta): najnowsze na górze, jeden wiersz na jedno kliknięcie; 3 wiersze na telefonie, 8 na komputerze. Z prawej wynik seta po tej akcji (pogrubiony; zielony po naszym punkcie, czerwony po punkcie rywala, szary po akcji bez punktu):
   - punkt: „R6 · przyjęcie + · **Atak** #2 Basia K.” albo „R1 · zagrywka · **Punkt dla rywala**” (pogrubiony powód, potem zawodnik, jeśli był); jakość przyjęcia „−”, „+” albo „#”,
   - akcja bez punktu: „#5 Katarzyna Zielińska · Obrona”, „#5 Katarzyna Zielińska · Atak 0”, „#4 Dorota Zielińska · Przyjęcie Pozytywne”,
   - zmiana: „**Zmiana:** #7 Iga Szymańska za #11 Alicja Lewandowska (Przyjmujący 2)”.

   Pusty set: „W tym secie nie ma jeszcze akcji.”

### 5.4 Zasady zapisu meczu

- **Obroty:**
  - wygrana akcja przy przyjęciu oznacza obrót (R1 → R6 → R5 → R4 → R3 → R2 → R1) i przejście na zagrywkę,
  - wygrana przy zagrywce: bez zmian,
  - przegrana: przechodzimy na przyjęcie bez obrotu.

  Stan zawsze jest liczony od nowa z listy akcji seta, zaczynając od `r0` i `s0`.
- **Wynik seta** to liczba punktów `ra` z `w: 1` (nasze) i `w: 0` (rywala). Set jest wygrany, gdy mamy więcej punktów. Strona nie kończy seta sama: nowy set zaczyna „Następny set”. Wynik meczu w setach liczy wszystkie sety (remis w secie nie liczy się nikomu); w trwającym meczu liczą się tylko sety przed bieżącym.
- **Akcje, które same dopisują punkt:**

  | Akcja | Punkt | Powód |
  |---|---|---|
  | Przyjęcie: Błąd | rywala | „Złe przyjęcie” |
  | Zagrywka: As | nasz | „As” |
  | Zagrywka: Błąd | rywala | „Błąd zagrywki” |
  | Atak +1 | nasz | „Atak” |
  | Atak −1 | rywala | „Błąd ataku” albo „Zablokowani” (zależnie od przycisku) |
  | Blok punktowy | nasz | „Blok” |

  **Bez punktu:** „Atak w grze (0)” (atak 0), **obrona** (`k: 'def'`, `v: 'pkt'`), pozytywne i idealne przyjęcie, pozytywna zagrywka.
- **Jakość przyjęcia akcji** ustawia się z przyjęcia zawodnika: Idealne → `#`, Pozytywne → `+`, Błąd → `-`.
- **Cofanie** usuwa ostatni wpis seta (także obronę). Punkt i akcja zawodnika, które powstały jednym kliknięciem, mają wspólny numer `n` i cofają się razem. Cofnięcie zmiany zawodnika przywraca poprzednią osobę i pokazuje „Cofnięto zmianę”.
- **Zmiany zawodników** dotyczą tylko tego meczu (pole `lu`). Ustawienie wyjściowe w Składzie i Boisko ich nie widzą.
- **Zakończenie meczu** zapisuje `done: true`, czyści aktywny mecz na urządzeniu i otwiera szczegóły tego meczu (`#mecz/<id>`).
- **Wpisy spoza obecnych przycisków** (np. atak −1 albo zagrywka bez punktu, powód punktu wybrany osobno, akcje usuniętego zawodnika) zostają w danych i liczą się w statystykach jak każde inne.

**W trybie Supabase** mecze zapisują i usuwają trener oraz statystyk. Zawodnik nie widzi „Nowy mecz”, „Kontynuuj” ani „Usuń mecz”; przy trwającym meczu ma „Podgląd”.

---

## 6. Zakładka „Statystyki” (`#statystyki`)

### 6.1 Wybór zawodnika i meczu

Pod tytułem „Statystyki” (na komputerze obok niego) są dwie własne listy wyboru: przyciski 52 px (zaokrąglenie 12) z małym podpisem „Zawodnik” / „Mecz” i wybraną wartością.

- **„Zawodnik”**: „Wszyscy zawodnicy”, potem zawodnicy według numeru w skrócie („#5 Kasia Z.”), a na końcu „Usunięty zawodnik”, jeśli w meczach są akcje usuniętych osób.
- **„Mecz”**: „Wszystkie mecze”, potem mecze od najnowszego jako „vs SP 45 · 12 gru”.
- Domyślnie wszyscy i wszystkie. Wybór trwa do odświeżenia strony.
- Lista otwiera się jako karta pod przyciskami (cień, zaokrąglenie 12, opcje 44 px, wybrana opcja pogrubiona na tle `--sel`). Esc albo kliknięcie obok ją zamyka. Strzałki góra/dół, Home i End przesuwają fokus po opcjach, Enter albo Spacja wybiera. Strzałka w dół na zamkniętym przycisku otwiera listę.
- Dostępność: przycisk ma `aria-haspopup="listbox"` i `aria-expanded`, lista `role="listbox"`, opcje `role="option"` z `aria-selected`.
- Mecz albo zawodnik, którego już nie ma, wraca do „Wszystkie” / „Wszyscy”.

**Definicje:**
- Statystyki drużyny (side-out, break, bilanse ustawień, „Skąd punkty”, „Przyjęcie a punkt”) liczy się z punktów `ra[]`. Akcja przy przyjęciu = punkt z `s: 0`, przy zagrywce = `s: 1`. Side-out = wygrane przy przyjęciu / wszystkie przy przyjęciu. Break = wygrane przy zagrywce / wszystkie przy zagrywce. Bilans ustawienia = punkty zdobyte − stracone w nim (według pola `r`).
- „Elementy gry” i kafelki z akcjami zawodników liczy się z `ps[]`.
- **Punkty zawodnika** = ataki +1 + asy + bloki punktowe.
- Skuteczność ataku = ataki +1 / wszystkie ataki. Przyjęcie „dobre” = (pozytywne + idealne) / wszystkie przyjęcia. Zagrywka „% pozyt.” = (pozytywne + asy) / wszystkie zagrywki.
- Procenty zaokrąglone do całości; bez prób „–”. Liczba dodatnia ma „+”, ujemna znak minus „−”, zero jest bez znaku.

### 6.2 Widok „Wszyscy zawodnicy”

Od góry (na komputerze w dwóch kolumnach: [mecz | podsumowanie], [ustawienia | trzy kafelki], „Elementy gry” na całą szerokość, [„Każde ustawienie” | powody i „Przyjęcie a punkt”], „Zawodnicy” na całą szerokość):

1. **Mecz:**
   - jeden mecz: karta wyniku: „2 : 1” (Barlow Condensed 34 px), obok „Wygrana” (zielone), „Przegrana” (czerwone) albo „Remis” (szare), z prawej „vs *Rywal* · *data*”, pod spodem kafelki setów („Set *n*”, wynik 24 px) na tle zielonym przy wygranym secie i czerwonym przy przegranym,
   - wszystkie mecze: etykieta „ZAKOŃCZONE MECZE” i karta z zakończonymi meczami (pole wyniku, rywal, „data · wyniki setów”, „›”). Kliknięcie meczu wybiera go w liście „Mecz”.
2. **„PODSUMOWANIE MECZU”** (jeden mecz) albo „PODSUMOWANIE”: cztery kafelki w rzędzie: „Ataki” (ataki +1), „Asy”, „Bloki” (punktowe), „Obrony”.
3. **Granatowa karta ustawień:** dwie połowy „NAJSŁABSZE” R*n* i „NAJLEPSZE” R*n* z bilansem (Barlow Condensed; ujemny `#ff9a85`, dodatni `#7fe0a8`). Najsłabsze = najniższy bilans, najlepsze = najwyższy; przy remisie wygrywa ustawienie wcześniejsze w kolejności R1, R6, R5, R4, R3, R2. Liczą się tylko ustawienia z co najmniej jednym punktem. Gdy to samo ustawienie jest najsłabsze i najlepsze, karta ma jedną połowę „BILANS”. Bez punktów karty nie ma.
4. **Trzy kafelki:** „Side-out” (%, `--blue-t`, podpis „*a*/*b* przyjęć”), „Break” (%, `--peach-ink`, „*a*/*b* zagrywek”), „Akcje” (liczba punktów, „1 mecz” albo „N mecze/ów” z danymi).
5. **„Elementy gry”**: osobne tabele, każda pod nagłówkiem `h4`, z jednym wierszem liczb (Barlow Condensed 24 px, wyśrodkowane; liczby błędów większe od zera na czerwono):

   | Tabela | Kolumny |
   |---|---|
   | „Atak” | Błąd · W grze · Punkt · Skut. (niebieska) |
   | „Przyjęcie” | Błąd · Pozytywne · Idealne · Dobre (zielona) |
   | „Zagrywka” | Błąd · Pozytywna · As · % pozyt. (`--peach-ink`) |
   | „Blok” | Punktowy |
   | „Obrona” | Obrony |

   Na telefonie Atak, Przyjęcie i Zagrywka mają pełną szerokość, a Blok i Obrona stoją obok siebie. Na komputerze wszystkie w trzech kolumnach.
6. **„Każde ustawienie”**: tabela „Ustawienie” / „Side-out” / „Break” / „Bilans”, wiersze R1, R6, R5, R4, R3, R2. Procent z małym szarym „(*a*/*b*)”, bilans zielony, gdy dodatni, czerwony, gdy ujemny.
7. **„Skąd nasze punkty”** i **„Skąd punkty rywala”**: tabele „Powód” / „Punkty”, od najczęstszego; „Brak informacji” (punkty bez powodu, szary) na końcu i tylko wtedy, gdy jest większy od zera. Bez punktów danej strony: „Brak punktów.”
8. **„Przyjęcie a punkt”**: tabela „Przyjęcie” / „Wygrane” („*a*/*b*”) / „%” dla „Błąd”, „Pozytywne” i „Idealne”, a gdy są akcje przy przyjęciu bez oceny, także „Brak informacji”. Stare oceny `!` liczą się jako błąd.
9. **„Zawodnicy”** (tabela zwarta, 13 px): „Zawodnik” / „Pkt” / „Atak” (skuteczność) / „Przyj.” (dobre %) / „Asy” / „Blok” / „Obr.”. Na komputerze dochodzą kolumny „Pozycja”, „Atak +1” i „Zagr. % pozyt.”, a nagłówki są pełne: „Atak skut.”, „Przyj. dobre”, „Obrony”. Nazwa zawodnika to niebieski przycisk, który wybiera go w liście „Zawodnik”. Kolejność według numeru, „Usunięty zawodnik” na końcu. W stopce tabeli pogrubiony wiersz „Razem”. Pod tabelą szary podpis: „Atak i przyjęcie w % skuteczności, blok i obrona: liczba. Kliknij zawodnika, żeby zobaczyć szczegóły.” Tabeli nie ma, gdy nie ma akcji zawodników.

Bez żadnych danych w zakresie: pod meczem (albo listą meczów) „Brak danych. Nagrajcie mecz albo sparing w zakładce Mecze, a tu zobaczycie, w którym ustawieniu tracicie najwięcej punktów.” („Mecze” to link).

### 6.3 Widok jednego zawodnika

1. Przy wybranym meczu: pasek wyniku (pole wyniku w setach, „vs *Rywal* · *data*”, wyniki setów).
2. Trzy kafelki: „Punkty” (podpis „N mecze/ów”, w których zawodnik ma akcje, albo „vs *Rywal*”), „Atak” (skuteczność, `--blue-t`, „*a*/*b* skut.”), „Przyjęcie” (dobre %, zielone, „*a*/*b* dobre”).
3. „Elementy gry” tego zawodnika (jak w 6.2).
4. Przy wszystkich meczach: karta „W meczach” z wierszem na każdy mecz, w którym zawodnik ma akcje: „vs *Rywal* · *data*” i pogrubione „*n* pkt”. Kliknięcie wybiera mecz.

Bez akcji zawodnika: „Brak akcji tego zawodnika w tym zakresie. Nagrajcie mecz albo sparing w zakładce Mecze, …” („Mecze” to link).

---

## 7. Zakładka „Filmy” (`#highlights`)

Miejsce na filmy z meczów. Każdy zawodnik może dodać film: wgrać plik albo wkleić link. Każdy może komentować każdy film, a komentarze trenera są przypięte na górze (punkt 7.4).

Nagłówek ekranu: „Filmy” oraz przycisk główny „Dodaj film” z ikoną + (`#plush`, `aria-expanded`). Formularz otwiera się w karcie pod nagłówkiem. W trakcie wysyłania pliku przycisk jest wyłączony.

### 7.1 Formularz dodawania (`#hf`)

Kafelek formularza (`.form`), od góry:

1. **Przełącznik rodzaju** (segmentowy): „Plik wideo” (domyślnie) i „Link”.
2. **Tryb „Plik wideo”:** przycisk „Wybierz film” (otwiera wybór pliku, tylko pliki wideo; na telefonie także aparat i galerię), a obok szary napis „Nie wybrano pliku”. Po wyborze napis zmienia się na „*nazwa pliku* · *rozmiar* MB” (rozmiar z przecinkiem, np. „12,4 MB”). Gdy plik przekracza limit, dopisek „(za duży, limit 32 MB)” (w trybie Supabase „limit 50 MB”).
3. **Tryb „Link”:** pole „Link do filmu” (wymagane, podpowiedź „https://youtu.be/…”). Pole pliku jest wtedy ukryte.
4. Pole „Tytuł” (maks. 80 znaków, podpowiedź „np. As w 3. secie”). Puste pole: tytułem zostaje nazwa pliku bez rozszerzenia, a przy linku „Film”.
5. Lista „Zawodnik”: „Cała drużyna” oraz wszyscy zawodnicy w skrócie „#7 Iga S.”, po numerach. Domyślnie wybrana jest osoba z wyboru „Jestem” (w trybie Supabase zalogowany zawodnik), jeśli to zawodnik.
6. Lista „Akcja”: „Atak”, „Blok”, „Zagrywka”, „Przyjęcie”, „Obrona”, „Rozegranie”, „Cała akcja”, „Inne”.
7. Lista „Mecz”: „Bez meczu” oraz wszystkie mecze jako „vs *rywal* · *dzień* *miesiąc*” (np. „vs SP 45 · 12 gru”). Trwający mecz jest na górze i domyślnie wybrany, potem mecze od najnowszego.
8. Przycisk „Wgraj film” (w trybie linku „Dodaj link”). W trakcie wysyłania jest wyszarzony z napisem „Wysyłanie filmu…”. Obok szary tekstowy „Anuluj”.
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

Gdy filmy dotyczą co najmniej dwóch różnych osób (lub osoby i całej drużyny), nad listą jest jeden przewijany wiersz pigułek: „Wszystkie *N*”, potem każdy zawodnik z filmami („#5 Katarzyna Z. *N*”) i na końcu „Cała drużyna *N*”. Liczba jest szara. Wybrana pigułka jest granatowa; ponowne kliknięcie wraca do „Wszystkie”.

**Filtr meczu:** po wejściu przez „Filmy z meczu” w szczegółach meczu (punkt 5.2) na początku wiersza jest pigułka „vs *Rywal* ×” (ramka `--navy`, etykieta „Filtr meczu vs *Rywal*, usuń filtr”), a lista pokazuje tylko filmy tego meczu. Kliknięcie pigułki usuwa filtr. Filtr meczu trwa tylko do wyjścia z ekranu Filmy.

### 7.3 Karta filmu (`.hcard`)

Jedna kolumna kart (na komputerze dwie), od najnowszego. Karta to karta `--card` z zaokrągleniem 16 px:

- **Okno filmu** w proporcji 16:9, ciemne tło `#0b1626`:
  - wgrany plik: odtwarzacz z kontrolkami przeglądarki (start, pasek czasu, głośność, pełny ekran), film cały widoczny bez przycinania (czarne pasy przy innych proporcjach). Zanim film ruszy, na oknie leży duże białe kółko 58 px z trójkątem (przycisk „Odtwórz film: *tytuł*”); kliknięcie uruchamia film, a kółko znika,
  - link: granatowy gradient z białym kółkiem 58 px z trójkątem „play”, napis „Otwórz film” i szara nazwa strony (np. „youtu.be”, „drive.google.com”). Całe okno jest linkiem otwieranym w nowej karcie,
  - plik zapisany na innym urządzeniu: napis „Ten film jest zapisany tylko na urządzeniu, z którego go wgrano.”
  - plik w trybie Supabase: odtwarzacz z podpisanym adresem ważnym 1 godzinę (`createSignedUrl`), odnawianym przed wygaśnięciem; gdy adresu nie da się pobrać: „Nie udało się wczytać filmu. Odśwież stronę.”
- **Pod oknem**:
  - pigułka z akcją (np. „Zagrywka”; tło `--peach`, tekst `--pill-ink`, 700) i obok szary mecz („vs SP 45 · 12 gru”), jeśli wybrany,
  - tytuł (`h3`, Barlow Condensed 22 px, długi tytuł łamie się w kilku wierszach),
  - szary wiersz „**#5 Katarzyna Z.** · dodał(a) *osoba*, *dzień* *miesiąc*” (zawodnik pogrubiony w kolorze tekstu; zamiast niego „Cała drużyna”), przy pliku tylko z urządzenia z dopiskiem „ · tylko na tym urządzeniu”; po prawej czerwony tekstowy „Usuń”,
  - na dole karty sekcja komentarzy (punkt 7.4).
- **„Usuń”** widzi tylko osoba, która dodała film, oraz „Trener” (wybrany w „Jestem”, w trybie Supabase zalogowany trener). Pierwsze kliknięcie zmienia napis na „Na pewno?” na 3 s, drugie usuwa film razem z plikiem i wszystkimi komentarzami do niego.
- Grający film nie zatrzymuje się, gdy ktoś inny doda albo usunie inny film: odświeżają się tylko zmienione karty.

Bez filmów: „Kliknij **Dodaj film**, żeby wgrać pierwszy film z meczu: as, blok, najlepsza akcja.”

### 7.4 Komentarze pod filmem (`.hcom`)

Sekcja pod wierszem „… · dodał(a) …”, oddzielona cienką linią (`--line`). Od góry:

1. **Nagłówek** „Komentarze *N*” (14 px, 700; N to liczba wszystkich komentarzy filmu, szara). Gdy komentarzy nie ma, nagłówka nie ma, jest tylko pole do pisania.
2. **Komentarze trenera** (autor `trener`), przypięte: zawsze pierwsze, od najnowszego. Tło `--pin`, zaokrąglenie 12, padding 10×12. Nad tekstem pinezka (SVG, kreska `--peach-ink`), pogrubione „Trener” i szare „· przypięte · *dzień* *miesiąc*”. Komentarzy trenera nigdy nie zwija.
3. **Komentarze pozostałych**, od najstarszego, bez tła. Nad tekstem pogrubiony autor w skrócie („#7 Iga S.”) i szare „· *dzień* *miesiąc*”. Gdy autora nie ma już w składzie: „Były zawodnik”.
4. **Zwijanie:** gdy komentarzy pozostałych osób jest więcej niż 3, widać 3 najnowsze z nich (nadal od najstarszego), a nad nimi tekstowy przycisk „Pokaż wszystkie (*N*)” (N to liczba komentarzy pozostałych osób). Po kliknięciu widać wszystkie, a przycisk zmienia się w „Zwiń”. Stan zwinięcia jest tylko w pamięci strony; po odświeżeniu listy są zwinięte.
5. **„Usuń” przy komentarzu:** mały tekstowy czerwony „Usuń” po prawej, w wierszu autora. Widzi go autor komentarza i trener. Pierwsze kliknięcie zmienia napis na „Na pewno?” na 3 s, drugie usuwa komentarz (bez komunikatu).
6. **Pole do pisania** na dole sekcji: jednowierszowe pole 44 px na tle `--soft` (maks. 300 znaków, podpowiedź „Napisz komentarz…”, etykieta dla czytników „Komentarz do filmu *tytuł*”) i obok granatowy przycisk „Wyślij”. „Wyślij” jest wyłączony i wyszarzony (`--dis`), gdy pole jest puste (same spacje też). Enter wysyła. W trakcie wysyłania przycisk jest wyłączony. Po udanym wysłaniu pole się czyści, a kursor zostaje w polu (bez komunikatu). Gdy nikt nie jest wybrany w „Jestem”, zamiast pola jest szary napis „Wybierz, kim jesteś, w zakładce Więcej, żeby komentować.” („Więcej” to link).
7. **Treść:** przycięta z obu stron, 1–300 znaków. Na stronę trafia przez `esc()`, z zachowaniem podziału na wiersze; długie słowa i linki łamią się w obrębie karty (także przy 360 px). Autor to osoba z wyboru „Jestem” (w trybie Supabase zalogowana osoba; trener jako `trener`).

**Odświeżanie:** sekcja komentarzy odświeża się osobno, bez tworzenia karty i odtwarzacza od nowa, więc grający film nie zatrzymuje się ani nie przeładowuje, gdy ktoś doda albo usunie komentarz. Wpisywany tekst i kursor w polu komentarza zostają na miejscu, gdy w tym czasie przyjdzie nowy komentarz (także od innej osoby); lista komentarzy odświeża się wtedy od razu.

---

## 8. Zakładka „Kalendarz” (`#kalendarz`)

Nad nagłówkiem wiersz „‹ Więcej” (punkt 3.5). Nagłówek ekranu: „Kalendarz i obecność” oraz przycisk główny „Dodaj wydarzenie” z ikoną + (`#plusc`).

Na komputerze z prawej stoi kolumna (maks. 320 px) z **najbliższym meczem**: granatowa karta „NAJBLIŻSZY MECZ” (najbliższe nadchodzące wydarzenie rodzaju Mecz albo WOMY, a bez nich najbliższe wydarzenie z etykietą „NAJBLIŻEJ”) z nazwą, „*dzień* *miesiąc* · *godzina* · *miejsce*” i żółtym „Za 5 dni”, a pod nią karta „Obecność”: trzy liczby (zielona „będzie”, czerwona „nie będzie”, „bez odpowiedzi”) i listy imion „**Będą:**”, „**Nie będzie:**”, „**Bez odpowiedzi:**” (pusta: „—”).

**Formularz** (karta pod nagłówkiem, kursor od razu w polu „Nazwa”):

| Pole | Typ | Szczegóły |
|---|---|---|
| „Rodzaj” | lista: „Trening”, „Mecz”, „WOMY”, „Inne” | domyślnie Trening |
| „Nazwa” | tekst, wymagany | podpowiedź „np. WOMY – półfinał” |
| „Data” | data, wymagana | domyślnie dzisiaj |
| „Godzina” | czas | opcjonalnie |
| „Miejsce” | tekst | podpowiedź „hala, adres” |
| „Uwagi” | tekst | podpowiedź „zbiórka 30 min wcześniej” |

Przyciski: główny „Dodaj” oraz szary tekstowy „Anuluj”.

**Wydarzenie** (karta, siatka: data 58 px | treść; na komputerze data 86 px | treść | „Usuń”):
- **data:** dzień miesiąca (40 px, komputer 44 px, Barlow Condensed), pod nim „gru · pt” (skrót miesiąca i dnia tygodnia, 14 px, `--mut`), pod nim godzina (600, `--ink`),
- **plakietka rodzaju:** „Trening” i „Inne” na tle `--sel`, „Mecz” na tle `--court` z ciemnym tekstem, „WOMY” na tle `--ball` z ciemnym tekstem,
- **nazwa** (`h3`), miejsce (`--mut`), uwagi,
- **obecność:** chipy „Będę” (wybrany: granatowy) i „Nie będę” (wybrany: czerwony). Nie widzi ich „Trener”. Bez wyboru w „Jestem” kliknięcie pokazuje „Najpierw wybierz w zakładce Więcej, kim jesteś.” W trybie Supabase chipy dotyczą zalogowanego zawodnika i nie widzi ich trener,
- **podsumowanie** (sekcja zwijana, 14 px): „Będzie N · Nie N · Bez odpowiedzi N”, a po rozwinięciu „Będą: imiona…” i „Nie będzie: imiona…” (albo „—”),
- **„Usuń”** (tekstowy, z potwierdzeniem): na telefonie czerwony pod treścią, wyrównany do lewej; na komputerze szary z prawej, czerwony po najechaniu.

Kolejność: nadchodzące (dziś i później) według daty i godziny. Bez nich: „Brak nadchodzących wydarzeń. Kliknij **Dodaj wydarzenie**, żeby dodać trening albo mecz.” Minione są w zwijanej karcie „Minione (N)”, od najnowszych.

W trybie Supabase zawodnik i statystyk nie widzą „Dodaj wydarzenie”, formularza ani „Usuń”, a pusta lista to „Brak nadchodzących wydarzeń.”

---

## 9. Zakładka „Rywale” (`#rywale`)

Nad nagłówkiem wiersz „‹ Więcej” (punkt 3.5). Nagłówek ekranu: „Rywale” oraz przycisk główny „Dodaj rywala” z ikoną + (`#plusr`).

**Formularz** (karta): pole „Nowa drużyna” (wymagane, podpowiedź „np. SP 45 Mokotów”), przyciski „Dodaj rywala” i szary tekstowy „Anuluj”.

**Karta rywala** (karta, jedna kolumna; na komputerze trzy kolumny; alfabetycznie):
- nazwa (`h3`, Barlow Condensed 24 px) i czerwony tekstowy „Usuń” (z potwierdzeniem),
- cztery pola wielowierszowe:
  - „Zagrywka”,
  - „Przyjęcie i obrona”,
  - „Atak i kluczowi zawodnicy”,
  - „Nasz plan na nich” (podpowiedź „np. zagrywać na nr 7, blok na lewym skrzydle”).

  Zapis następuje po wyjściu z pola.

Bez rywali: „Kliknij **Dodaj rywala**, żeby dodać drużynę, z którą gracie na WOMY.”

W trybie Supabase zawodnik i statystyk widzą karty tylko do odczytu: bez „Dodaj rywala” i „Usuń”, a zamiast pól wielowierszowych szary podpis pola i pod nim tekst z zachowaniem nowych wierszy (puste pole: szare „—”). Bez rywali: „Trener nie dodał jeszcze rywali.”

---

## 10. Zakładka „Skład” (`#sklad`)

Nad tytułem wiersz „‹ Więcej” (punkt 3.5). Tytuł „Skład i ustawienie wyjściowe”. Od góry:

1. **„Nazwa drużyny”**: pole tekstowe (maks. 420 px, podpowiedź „np. SP 12 Warszawa”). Zapis po wyjściu z pola; nazwa od razu pojawia się w nagłówku.

2. Dwie karty (na komputerze obok siebie, na telefonie jedna pod drugą):

   **„Ustawienie wyjściowe (R1)”** (pierwsza), a z prawej stonowany ołówek (etykieta „Edytuj ustawienie wyjściowe”, podpowiedź „Edytuj ustawienie wyjściowe”):
   - **podgląd:** lista 7 ról („Rozgrywający”, „Przyjmujący 1”, „Środkowy 1”, „Atakujący”, „Przyjmujący 2”, „Środkowy 2”, „Libero”). Przy każdej pogrubione „#n Imię Nazwisko” albo szare „nie przypisano”. Kolumna roli ma 140 px, a przy ≤ 420 px rola jest nad osobą,
   - **edycja:** przy każdej roli lista wyboru. Najpierw „— rola —”, potem grupa z nazwą pasującej pozycji (np. „Środkowy”) z zawodnikami, którzy ją mają, a na końcu grupa „Pozostali” z resztą (gdy nikt nie pasuje, jedna grupa „Zawodnicy”). Każda osoba to „#n Imię Nazwisko · pozycje po przecinku”. Zmiana zapisuje się od razu. Ołówek zamienia się w zielony ptaszek (etykieta „Zatwierdź ustawienie wyjściowe”, podpowiedź „Zatwierdź zmiany”), który wraca do podglądu.

   **„Zawodnicy (N)”** (druga, liczba szara), a z prawej przycisk główny „Dodaj” z ikoną + (`#plusp`; czytniki ekranu słyszą „Dodaj zawodnika”, `aria-expanded`):
   - **formularz dodawania** (pod nagłówkiem, na tle `--soft`, gdy „Dodaj” jest otwarty): „Nr” (klawiatura numeryczna), „Imię i nazwisko” (wymagane), w osobnym wierszu „Pozycje” z sześcioma przełącznikami (domyślnie żaden) oraz przyciski „Dodaj zawodnika” i szary tekstowy „Zamknij”. Po dodaniu formularz **zostaje otwarty** i czyści pola, a kursor wraca do „Nr”, więc można od razu dodać kolejną osobę.
   - **wiersz zawodnika (podgląd):** numer (Barlow Condensed 24 px, `--peach-ink`, wyśrodkowany w kolumnie 44 px; „–”, gdy brak), obok imię i nazwisko (600), a pod nimi pozycje oddzielone „ · ” (13,5 px, `--mut`). Z prawej ołówek 44×44 px (etykieta „Edytuj: #n Imię Nazwisko”, podpowiedź „Edytuj zawodnika”). Kolejność według numeru, potem alfabetycznie.
   - **edycja jednego zawodnika** (po kliknięciu jego ołówka; naraz edytuje się tylko jeden wiersz, a kliknięcie ołówka innej osoby przełącza edycję na nią):
     - pierwszy rząd: pole numeru (72 px, na telefonie 64 px), pole imienia i nazwiska, tekstowy „Usuń” (z potwierdzeniem) i zielony **ptaszek** (etykieta „Zatwierdź zmiany: #n Imię Nazwisko”, podpowiedź „Zatwierdź zmiany”),
     - drugi rząd: sześć przełączników pozycji: „Rozgrywający”, „Atakujący”, „Przyjmujący”, „Środkowy”, „Libero”, „Uniwersalny”. **Można zaznaczyć kilka naraz.** Przełącznik to zaokrąglony przycisk 44 px; zaznaczony ma tło `--navy` i biały tekst. Kliknięcie zapisuje od razu,
     - na telefonie: numer, imię i nazwisko oraz ptaszek w pierwszym rzędzie, pozycje w drugim, „Usuń” w trzecim (do lewej),
     - numer i nazwisko zapisują się po wyjściu z pola. Ptaszek zamyka edycję. Dopóki wiersz jest edytowany, widok się nie przerysowuje, więc żadne kliknięcie się nie gubi. Usunięcie osoby wybranej w „Jestem” czyści ten wybór. Edytowany wiersz ma tło `--soft`.
   - pusto: „Jeszcze nikogo. Kliknij **Dodaj** obok nagłówka, żeby dodać zawodników.”

   Edycja i otwarty formularz nie są zapamiętywane, więc po odświeżeniu strona zawsze pokazuje podgląd.

   **Automatyczny pierwszy skład:** gdy rola w ustawieniu wyjściowym jest pusta (albo przypisana osoba została usunięta), strona sama wpisuje tam zawodnika, który ma pasującą pozycję i nie ma jeszcze innej roli.
   - Pasujące pozycje: Rozgrywający → „Rozgrywający”, Przyjmujący 1 i 2 → „Przyjmujący”, Środkowy 1 i 2 → „Środkowy”, Atakujący → „Atakujący”, Libero → „Libero”. „Uniwersalny” nie pasuje do żadnej roli.
   - Role są wypełniane w kolejności: Rozgrywający, Przyjmujący 1, Środkowy 1, Atakujący, Przyjmujący 2, Środkowy 2, Libero. Pierwszeństwo mają osoby z mniejszą liczbą pozycji, potem z niższym numerem.
   - Uzupełnianie dzieje się po dodaniu zawodnika, po zmianie jego pozycji i po zatwierdzeniu edycji zawodnika ptaszkiem. Nie dzieje się po ręcznej zmianie w ustawieniu wyjściowym, więc rolę celowo ustawioną na „— rola —” strona zostawia pustą.
   - Każda zmiana ustawienia wyjściowego (ręczna albo automatyczna) kończy podgląd zmian na boisku na wszystkich urządzeniach (punkt 4.7).
   - Pojawia się komunikat „Dodano do pierwszego składu: #n Imię Nazwisko (Rola)”, a przy kilku osobach są one wymienione po przecinku.

**W trybie Supabase:** pola „Nazwa drużyny” i sekcji kopii zapasowej nie ma w Składzie (są w Panelu trenera). Zawodnik i statystyk widzą skład tylko do odczytu: bez „Dodaj”, ołówków i edycji; pusta lista to „Trener nie dodał jeszcze zawodników.” Dodanie zawodnika przez trenera od razu zakłada mu konto z loginem (punkt 13.2).

3. **„Kopia zapasowa i przenoszenie danych”** (osobna karta):
   - opis: „Pobierz plik z całą drużyną (skład, kalendarz, mecze, rywale, lista filmów bez samych nagrań) i wyślij go innym, np. na grupie. Po wczytaniu pliku ich strona będzie miała te same dane. Wpisy o tych samych nazwach zostaną nadpisane.”,
   - przyciski:
     - „Pobierz kopię (.json)”: plik `druzyna-RRRR-MM-DD.json`. Zależnie od miejsca otwarcia strony pojawia się okno zapisu pliku albo plik pobiera się od razu,
     - „Kopiuj dane”: dane trafiają do schowka,
     - „Wczytaj kopię”: wybór pliku `.json`, maks. 5 MB.

---

## 11. Wszystkie komunikaty (toasty)

| Kiedy | Tekst |
|---|---|
| zapis zawodnika bez punktu | „*#n Imię Nazwisko*: *Rodzaj* *ocena*” (np. „#5 Katarzyna Zielińska: Atak 0”, „#5 Katarzyna Zielińska: Obrona”) |
| zapis punktu | „Punkt dla nas: *powód*” albo „Punkt dla rywala: *powód*” (bez powodu: samo „Punkt dla nas”) |
| zmiana zawodnika | „Zmiana: #7 Iga S. za #11 Alicja L.” |
| automatyczne uzupełnienie pierwszego składu | „Dodano do pierwszego składu: #5 Katarzyna Zielińska (Przyjmujący 1)” |
| cofnięcie zmiany | „Cofnięto zmianę” |
| przeciąganie przy zamkniętej kłódce | „Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.” |
| trener zmienił pierwszy skład w trakcie podglądu zmian na boisku | „Trener zmienił pierwszy skład – podgląd wyczyszczony.” |
| obecność bez wyboru osoby | „Najpierw wybierz w zakładce Więcej, kim jesteś.” |
| adres `#mecz/<id>` z meczem, którego nie ma | „Nie ma takiego meczu.” |
| kopia zapisana | „Kopia zapisana.” |
| zapis kopii odrzucony | „Anulowano zapis.” |
| zapis kopii nieudany | „Nie udało się zapisać pliku. Użyj przycisku Kopiuj dane.” |
| pobieranie zablokowane | „Pobieranie zablokowane. Użyj przycisku Kopiuj dane.” |
| skopiowano dane | „Skopiowano dane do schowka.” / błąd: „Nie udało się skopiować.” |
| wczytano kopię | „Wczytano N wpisów.” |
| zły plik | „To nie jest plik kopii tej strony.” / „Nie da się odczytać pliku.” / „Plik jest za duży.” |
| brak uprawnień do zapisu | „Nie masz uprawnień do zapisu. Poproś właściciela strony o dostęp z edycją.” |
| baza pełna | „Baza danych jest pełna. Usuńcie stare mecze lub wydarzenia.” |
| film dodany | „Dodano film.” / link: „Dodano link do filmu.” |
| film bez pliku lub zły plik | „Wybierz film z telefonu lub komputera.” / „To nie jest plik wideo.” |
| film za duży | „Film ma *X* MB, a limit to 32 MB. Skróć go w telefonie albo dodaj jako link.” |
| zły link | „Wklej link zaczynający się od https://” |
| wysyłanie filmu nieudane | „Nie udało się wgrać filmu. Spróbuj ponownie.” / brak miejsca: „Brak miejsca na filmy. Usuńcie starsze nagrania.” |
| usunięto film | „Usunięto film.” / błąd: „Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go wgrała, albo właściciel strony.” |
| dodanie komentarza nieudane | „Nie udało się dodać komentarza.” (wpisany tekst zostaje w polu; udane dodanie jest bez komunikatu) |
| usunięcie komentarza nieudane | „Nie udało się usunąć komentarza. Może go usunąć tylko autor albo trener.” (udane usunięcie jest bez komunikatu) |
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
- **Tryb Supabase:** dane drużyny są w bazie Supabase (tabela `docs`), a każdy widzi zmiany na żywo. Co kto może zapisać, ustala baza (punkt 13.4). Na urządzeniu zostaje tylko sesja logowania (supabase-js, localStorage), aktywny mecz, podgląd zmian na boisku i motyw; żadne hasło nie jest zapisywane w localStorage.
- **Zawsze na urządzeniu:** wybór „Jestem” (poza trybem Supabase), aktywny mecz, podgląd zmian na boisku i motyw (`motyw`, punkt 2.1). Stan kłódki i podgląd pozycji przyjęcia (punkt 4.3) nie są zapisywane: są tylko w pamięci strony, a po wejściu na stronę kłódka jest zamknięta i pozycje są z tabeli.
- **Podgląd zmian na boisku** (punkt 4.7): localStorage, klucz `podglad`, wartość JSON `{ "p": { idZawodnika: rola }, "base": { rola: idZawodnika } }`. `p` to role zawodników w podglądzie (rola to `S`, `OH1`, `MB1`, `OPP`, `OH2`, `MB2` albo `L`, każda najwyżej raz). `base` to pierwszy skład bez usuniętych zawodników (pusta rola to `""`), z którego powstał podgląd. Gdy pierwszy skład trenera przestaje się z nim zgadzać, podgląd znika. Brak klucza (albo zła wartość) oznacza, że boisko pokazuje pierwszy skład. Klucz nie trafia do bazy ani do kopii zapasowej. Inne karty tej samej przeglądarki widzą zmianę od razu. Wylogowanie usuwa klucz.
- **Stare klucze:** po starcie strona usuwa z localStorage klucze `szkic_przyjecie` i `podglad_przyjecie`, jeśli zostały w przeglądarce. Strona ich nie używa.
- **Filmy:** ze wspólną bazą plik trafia do wspólnego magazynu plików strony, a wpis do kolekcji `clips`; wgrywać może każdy, kto ma dostęp do strony. Bez wspólnej bazy plik zostaje w pamięci przeglądarki (IndexedDB `womy-filmy`), a wpis w danych lokalnych. Kopia zapasowa zawiera opisy filmów, ale nie same nagrania.

### 12.2 Model danych

| Kolekcja / dokument | Pola |
|---|---|
| `players/{id}` | `num`, `name`, `pos` (lista pozycji; starsze wpisy mogą mieć jedną pozycję jako tekst) |
| `events/{id}` | `type` (`trening`/`mecz`/`womy`/`inne`), `title`, `date` (RRRR-MM-DD), `time`, `place`, `note`, `att` {idZawodnika: `tak`/`nie`} |
| `matches/{id}` | `opp`, `date`, `at` (znacznik czasu), `done`, `lu` {rola: idZawodnika}, `sets[]` |
| `matches.sets[]` | `r0` (ustawienie startowe), `s0` (1 = my zagrywamy), `ra[]` punkty, `ps[]` akcje zawodników, `sb[]` zmiany |
| `ra[]` | `r` ustawienie, `s` 1 = nasza zagrywka, `q` jakość przyjęcia (`-`/`+`/`#`; starsze `!` = błąd), `w` 1 = nasz punkt, `y` powód, `n` numer wpisu |
| `ps[]` | `p` idZawodnika, `k` (`rec` przyjęcie / `att` atak / `blk` blok / `srv` zagrywka / `def` obrona), `v` (`neg`/`poz`/`perf` · `+`/`0`/`-` · `pkt` · `err`/`poz`/`as` · `pkt`), `n`. Obrona to zawsze `k: "def"`, `v: "pkt"` i nie dodaje punktu; starsze dane bez obron działają bez zmian |
| `sb[]` | `slot` rola, `out` schodzący, `in` wchodzący, `n` |
| `rivals/{id}` | `name`, `serve`, `recv`, `att`, `plan` |
| `clips/{id}` | `title`, `player` (idZawodnika albo puste = cała drużyna), `kind` (akcja), `match` (idMeczu albo puste), `by` (kto dodał: idZawodnika albo `trener`), `at` (znacznik czasu), `src` (`asset`/`local`/`link`/`sb`), `aid` i `url` (plik we wspólnym magazynie plików), `lid` (plik w pamięci urządzenia), `path` (plik w buckecie `clips` Supabase: `<team_id>/<id>.<rozszerzenie>`), `url` (link https), `size` (bajty). W trybie Supabase `by` to id zawodnika albo `trener` |
| `comments/{id}` | jeden komentarz pod filmem: `clip` (idFilmu z `clips`), `by` (autor: idZawodnika albo `trener`), `text` (1–300 znaków, przycięty), `at` (znacznik czasu ms). Komentarze z `by` = `trener` są przypięte. Usunięcie filmu usuwa jego komentarze: bez logowania robi to strona, w trybie Supabase wyzwalacz w bazie |
| `cfg/team` | `name` |
| `cfg/lineup` | `S`, `OH1`, `MB1`, `OPP`, `OH2`, `MB2`, `L` → idZawodnika (stare pole `order` jest ignorowane) |
| stare dokumenty | `cfg/checklist`, `cfg/plan`, `cfg/receive` i `checks/*` istnieją w starszych danych, ale strona ich nie używa. `cfg/receive` w kopii zapasowej jest przy wczytywaniu pomijany bez błędu |

Kopia zapasowa: `{ "app": "druzyna-siatkowka", "version": 1, "exported": data ISO, "data": { kolekcja: { id: dokument } } }`. Przy wczytywaniu przyjmowane są tylko identyfikatory `[A-Za-z0-9_-]{1,40}` i dokumenty-obiekty. W trybie Supabase wczytuje ją tylko trener: dokumenty trafiają do tabeli `docs` paczkami po 200 (nadpisują te o tych samych id), a filmy inne niż linki są pomijane, bo pliki nie są częścią kopii.

Komentarze w kopii: eksport zawiera `comments`, ale tylko komentarze do filmów, które też są w kopii. Wczytywanie pomija komentarze do filmów, których nie ma ani na stronie, ani w tej samej kopii (w trybie Supabase także komentarze do pominiętych filmów z plikami).

Zasady zapisu:
- Zapisy do jednego dokumentu idą po kolei, a jeśli w trakcie przyjdzie nowsza wersja, zapisuje się tylko ona.
- Gdy ktoś pisze w polu, odświeżanie widoku czeka, aż wyjdzie z pola. Wyjątek: pole komentarza pod filmem; wtedy widok odświeża się od razu, ale samego pola nie rusza (punkt 7.4).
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

Przed zalogowaniem strona pokazuje tylko nagłówek z nazwą „Centrum drużyny siatkówki”, kartę logowania i stopkę. Nie ma pasków zakładek, odliczania, znaczka osoby ani danych drużyny.

Karta: tło `--card`, ramka `--line`, zaokrąglenie 16 px, maks. 480 px, wyśrodkowana; tytuł Barlow Condensed, przycisk główny pomarańczowy, odnośniki niebieskie (`--blue-t`) podkreślone. Błąd to pole z czerwoną kreską po lewej (`.auth-msg`), informacja to pole z zieloną kreską (`.auth-info`). Przycisk w trakcie pracy jest wyłączony z napisem „Chwileczkę…”. Po błędzie wpisane pola zostają.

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

- Znaczek w nagłówku i karta osoby na ekranie Więcej pokazują zalogowaną osobę, a zamiast pola „Jestem” jest „Wyloguj” (punkty 3.1 i 3.6). Wszystko, co korzystało z „Jestem” (obecność, autor filmu i komentarza, prawo do usunięcia filmu i komentarza), korzysta z zalogowanej osoby.
- Widoki tylko do odczytu opisują punkty 4.3, 5.1, 8, 9 i 10. Przyciski, których dana osoba nie może użyć, są ukryte, a baza i tak odrzuca takie zmiany.

### 13.4 Uprawnienia

| Kto | Może |
|---|---|
| Trener | wszystko: skład, ustawienie wyjściowe, kalendarz, rywale, mecze, usuwanie dowolnych filmów i komentarzy, przypięte komentarze pod filmami, zakładka „Panel trenera” |
| Statystyk (przełącznik w Panelu trenera) | jak zawodnik, a do tego dodawanie, zapis, kontynuowanie, anulowanie i usuwanie meczów |
| Zawodnik | oglądać wszystkie zakładki poza Panelem trenera; zaznaczać tylko własną obecność; dodawać filmy i usuwać własne; komentować każdy film i usuwać własne komentarze (komentarz zawodnika nigdy nie jest przypięty); zmieniać zawodników na boisku i przesuwać pozycje przyjęcia w podglądzie na swoim urządzeniu (punkty 4.3 i 4.7) |

Jak to sprawdza baza (RLS włączone na wszystkich tabelach, domyślnie wszystko zabronione):

| Tabela / operacja | Kto |
|---|---|
| `docs` odczyt | członkowie tej drużyny |
| `docs` dodanie | trener; statystyk w `matches`; każdy członek w `clips`, gdy `data.by` to on sam; każdy członek w `comments`, gdy `data.by` to on sam, `data.text` ma 1–300 znaków, a film `data.clip` jest w `clips` tej drużyny (zawodnik nie doda komentarza z `by` = `trener`, więc przypięcia nie da się podrobić) |
| `docs` zmiana | trener; statystyk w `matches` (komentarzy nie zmienia nikt poza trenerem) |
| `docs` usunięcie | trener; statystyk w `matches`; autor filmu w `clips`; autor komentarza w `comments` |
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
- Odtwarzanie przez `createSignedUrl` ważny 1 godzinę. Strona odnawia adres przed wygaśnięciem, a na otwartym ekranie Filmy sprawdza to co 2 minuty.
- Wgrywanie: najpierw plik, potem wpis. Gdy wpisu nie da się zapisać, plik jest usuwany. Usuwanie: najpierw plik, potem wpis.

### 13.6 Zakładka „Panel trenera” (`#trener`)

Tylko dla zalogowanego trenera: na komputerze (od 1020 px) ostatnia pozycja paska zakładek, poza tym link na ekranie Więcej. Nad nagłówkiem wiersz „‹ Więcej”. Każda sekcja to osobna karta. Sekcje od góry:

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

Wyzwalacze: `docs` dostaje `updated_at` i `updated_by` przy każdym zapisie; dodanie zawodnika zakłada konto z loginem; zmiana `cfg/team` zmienia nazwę w `teams`; usunięcie zawodnika usuwa jego konto i użytkownika Auth; usunięcie filmu (`clips`) usuwa jego komentarze (`comments`), także gdy film usuwa ktoś, kto nie jest autorem komentarzy (funkcja `docs_clip_comments`, SECURITY DEFINER).

Funkcje dla strony: `create_team`, `my_session`, `touch_login`, `player_lookup`, `player_check_group`, `coach_email` i `login_available` (także bez logowania), `player_claim`, `doc_merge`, `set_attendance`, oraz tylko dla trenera `set_group_password`, `set_coach_email`, `set_login`, `set_coach_login`, `set_stat`, `reset_player`, `delete_team`.

### 13.8 Migracje

Wklejane po kolei w SQL Editor: `001_tabele.sql`, `002_uprawnienia.sql`, `003_funkcje.sql`, `004_wyzwalacze.sql`, `005_filmy.sql`, `006_realtime.sql`, `007_email_trenera.sql`, `008_komentarze.sql` (kolekcja `comments`, uprawnienia do komentarzy i ich usuwanie razem z filmem). Każdy plik da się wkleić ponownie bez błędu (`if not exists`, `create or replace`, `drop policy if exists`). Polityki tabeli `docs` nie czytają tabeli `docs` wprost, bo baza odrzuca wtedy każdy zapis błędem „infinite recursion detected in policy”; to, czy komentowany film jest w drużynie, sprawdza funkcja `clip_in_team(team, clip)` (security definer, dostęp tylko dla zalogowanych).

### 13.9 Gotowe, gdy

- Trener zakłada drużynę z e-mailem do zmiany hasła, dodaje zawodnika w Składzie i widzi jego login w Panelu trenera.
- W oknie incognito zawodnik loguje się loginem i hasłem grupowym, ustawia własne hasło i wchodzi. Nie widzi Panelu trenera ani przycisków edycji, a w Kalendarzu zaznacza tylko swoją obecność.
- Zmiana trenera (np. nowe wydarzenie) pojawia się u zawodnika bez odświeżania.
- Po „Wyloguj” hasło grupowe już nie działa dla tego konta, a własne tak. Po „Resetuj hasło” znowu działa hasło grupowe.
- 11 złych prób dla jednego loginu kończy się komunikatem „Za dużo prób. Spróbuj za 15 minut.”
- Trener po „Nie pamiętam hasła” dostaje e-mail, link otwiera ekran „Ustaw nowe hasło”, a po zapisaniu działa tylko nowe hasło.
