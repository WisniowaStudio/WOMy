# Centrum drużyny siatkówki

Strona szkolnej drużyny siatkarskiej przygotowującej się do **WOMY – Warszawskiej Olimpiady Młodzieży**. Gramy systemem 5-1 z libero. Na stronie trener ustawia skład, zawodnicy sprawdzają ustawienia i zaznaczają obecność, a osoba na ławce zapisuje mecz na żywo.

## Zakładki

| Zakładka | Do czego służy |
|---|---|
| Ustawienia R1–R6 | Boisko z ustawieniem w każdym obrocie: strefy, przyjęcie zagrywki ze strzałkami, nasza zagrywka, gra po przejściu i animacja całej akcji. |
| Mecze | Zapis meczu na żywo: punkty, akcje zawodników, zmiany, cofanie i kolejne sety. |
| Statystyki | Side-out, break, bilans każdego ustawienia, statystyki zawodników i skąd biorą się punkty. |
| Highlights | Filmy z meczów: wgrany plik albo link (YouTube, Google Drive). |
| Kalendarz | Treningi, mecze i WOMY z odliczaniem w nagłówku oraz obecnością „Będę” / „Nie będę”. |
| Rywale | Notatki o drużynach przeciwnych i nasz plan na każdą z nich. |
| Skład | Zawodnicy z pozycjami, ustawienie wyjściowe (R1) i kopia zapasowa danych. |
| Panel trenera | Tylko z logowaniem i tylko dla trenera: nazwa drużyny, hasła, kod odzyskiwania, konta zawodników, kopia zapasowa, usunięcie drużyny. |

## Jak otworzyć

- **Na komputerze:** kliknij dwukrotnie plik `index.html`. Strona działa bez instalowania czegokolwiek.
- **W internecie:** wrzuć folder do repozytorium i włącz GitHub Pages (plik `.nojekyll` jest już na miejscu).

Bez internetu strona też działa, tylko z zapasową czcionką.

## Logowanie i wspólne dane (opcjonalnie)

Strona może korzystać z darmowego Supabase. Wtedy cała drużyna ma te same dane na wszystkich urządzeniach:

- trener zakłada drużynę i dostaje kod odzyskiwania hasła;
- wszyscy logują się samym loginem i hasłem, bez e-maila;
- zawodnik zaznacza swoją obecność i dodaje filmy, a skład, kalendarz i rywali zmienia tylko trener.

Instrukcja krok po kroku jest w pliku [SUPABASE.md](SUPABASE.md). Bez tej konfiguracji (puste pola w `assets/config.js`) strona działa jak niżej: dane zostają w przeglądarce.

## Jak przenieść dane

Dane zapisują się w przeglądarce na danym urządzeniu. Żeby przenieść je na inne urządzenie albo wysłać drużynie:

1. Otwórz zakładkę **Skład** (przy logowaniu: **Panel trenera**) i przewiń do sekcji „Kopia zapasowa i przenoszenie danych”.
2. Kliknij **„Pobierz kopię (.json)”** (albo „Kopiuj dane”) i wyślij plik, np. na grupie.
3. Na drugim urządzeniu kliknij **„Wczytaj kopię”** i wybierz ten plik.

Kopia zawiera skład, kalendarz, mecze, rywali i listę filmów, ale bez samych nagrań wgranych z urządzenia.
