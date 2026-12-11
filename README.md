# Centrum drużyny siatkówki 🏐

Strona dla szkolnej drużyny siatkarskiej, która przygotowuje się do **WOMY – Warszawskiej Olimpiady Młodzieży**. Działa w przeglądarce na telefonie i komputerze. Można ją też zainstalować na ekranie głównym jak aplikację.

**Strona online:** https://nikodynn.github.io/WOMy/

![Zrzut ekranu: interaktywne boisko z ustawieniem R1](docs/screenshot.png)

## Co potrafi

| Zakładka | Do czego służy |
|---|---|
| **Ustawienia R1–R6** | Interaktywne boisko w systemie 5-1 z libero. Przełączasz obrót i moment akcji: strefy, przyjęcie, zagrywkę i grę po przejściu. W przyjęciu przeciągasz żetony, żeby zapisać swój wariant. Przycisk „Odtwórz” animuje przejście na pozycje. |
| **Mecze** | Jedna osoba z ławki klika „punkt dla nas” albo „punkt dla rywala”, a strona sama pilnuje obrotów. Szybki zapis: przyjęcie (błąd, pozytywne, idealne) albo zagrywka przy nazwisku, potem sposób zdobycia punktu i zawodnik i powód punktu. |
| **Statystyki** | Side-out i break w każdym ustawieniu, bilans punktów, skuteczność po danej jakości przyjęcia, skąd biorą się punkty. Strona od razu pokazuje najsłabsze ustawienie. |
| **Kalendarz** | Treningi, mecze i etapy WOMY. Każdy zaznacza „będę” albo „nie będę”, a u góry strony widać odliczanie do najbliższego meczu. |
| **Rywale** | Notatki o drużynach: zagrywka, przyjęcie, atak i wasz plan na nich. |
| **Przygotowanie** | Lista rzeczy do spakowania dla każdego (legitymacja, zgody, strój…) i gotowość całej drużyny, a do tego cel tygodnia i notatki trenera. |
| **Skład** | Zawodnicy, numery, pozycje i ustawienie wyjściowe. Tu jest też kopia zapasowa danych. |

## Gdzie są dane

Wszystko zapisuje się **w przeglądarce na danym urządzeniu** (localStorage), bez kont i bez serwera. Żeby przenieść dane na inny telefon, wejdź w **Skład → Kopia zapasowa**:

1. Trener albo kapitan klika **Pobierz kopię (.json)**.
2. Wysyła plik drużynie, np. na grupie.
3. Każdy klika **Wczytaj kopię** i wybiera ten plik.

> Wyczyszczenie danych przeglądarki usuwa też dane strony. Po każdym meczu róbcie kopię.

## Jak działa obrót

Numer ustawienia oznacza strefę, w której stoi rozgrywający (R1 to rozgrywający w strefie 1). W meczu ustawienia idą w kolejności **R1 → R6 → R5 → R4 → R3 → R2**. W zakładce Skład wybierasz, kto stoi za rozgrywającym: przyjmujący (najczęściej) albo środkowy.

## Struktura projektu

```
index.html              – układ strony i zakładki
assets/style.css        – wygląd (jasny i ciemny motyw)
assets/app.js           – cała logika: ustawienia, mecz, statystyki, zapis danych
assets/icon.svg, *.png  – ikony
manifest.webmanifest    – instalacja na telefonie
docs/screenshot.png     – zrzut ekranu do README
```

Bez frameworków i bez budowania: to zwykły HTML, CSS i JavaScript. Żeby uruchomić stronę u siebie, otwórz `index.html` w przeglądarce albo wpisz:

```bash
python3 -m http.server 8000
# potem wejdź na http://localhost:8000
```

## Jak pracujemy razem

Zobacz [CONTRIBUTING.md](CONTRIBUTING.md).

## Licencja

[MIT](LICENSE)
