# Logowanie przez Supabase – instrukcja

Bez tej konfiguracji strona działa jak dotąd: dane zapisują się w przeglądarce na jednym urządzeniu. Po wykonaniu kroków poniżej drużyna ma wspólne dane w internecie. Wszyscy (trener i zawodnicy) logują się **samym loginem i hasłem**, a każdy widzi zmiany innych od razu. Trener podaje też e-mail, który służy tylko do linku „Nie pamiętam hasła”.

Całość zajmuje około 15 minut i nic nie kosztuje (darmowy plan Supabase).

## 1. Załóż projekt

1. Wejdź na <https://supabase.com> i zaloguj się (np. kontem GitHub).
2. Kliknij **New project**.
3. Wpisz nazwę (np. `womy`), ustaw hasło do bazy (zapisz je gdzieś, strona go nie potrzebuje) i wybierz region **Central EU (Frankfurt)**.
4. Kliknij **Create new project** i poczekaj, aż projekt się uruchomi (1–2 minuty).

## 2. Wklej migracje (SQL)

W menu po lewej otwórz **SQL Editor** → **New query**. Wklej po kolei zawartość każdego pliku z folderu `supabase/migrations/` i za każdym razem kliknij **Run**. Kolejność jest ważna:

| Krok | Plik | Co robi |
|---|---|---|
| 1 | `001_tabele.sql` | tabele: drużyny, hasła, konta zawodników i trenerów, dane strony |
| 2 | `002_uprawnienia.sql` | kto co może czytać i zmieniać (RLS) |
| 3 | `003_funkcje.sql` | zakładanie drużyny, logowanie, panel trenera |
| 4 | `004_wyzwalacze.sql` | konta zawodników zakładają się same po dodaniu do składu |
| 5 | `005_filmy.sql` | prywatny schowek na filmy (do 50 MB, tylko wideo) |
| 6 | `006_realtime.sql` | zmiany widoczne u wszystkich na żywo |
| 7 | `007_email_trenera.sql` | e-mail trenera do linku „Nie pamiętam hasła” |
| 8 | `008_komentarze.sql` | komentarze pod filmami w Highlights |
| 9 | `009_mecze_dla_wszystkich.sql` | bez roli Statystyk: mecze dodaje i nagrywa każdy w drużynie |

Plik `008_komentarze.sql` dodaje komentarze pod filmami: każdy członek drużyny komentuje i usuwa swoje komentarze, trener może usunąć każdy, a usunięcie filmu usuwa też jego komentarze.

Każdy plik można wkleić ponownie bez błędu, np. gdy pojawi się jego nowsza wersja. Najprościej wkleić wtedy znowu wszystkie po kolei, od `001`.

Po każdym **Run** na dole powinno być „Success. No rows returned”. Jeśli pojawi się błąd, sprawdź, czy poprzednie pliki zostały wklejone.

## 3. Wyłącz potwierdzanie e-maila

Konta zawodników mają wymyślone adresy zamiast prawdziwych e-maili, więc potwierdzanie musi być wyłączone.

1. **Authentication** → **Sign In / Providers** → **Email**.
2. Wyłącz **Confirm email**.
3. Zostaw włączone **Allow new users to sign up** (bez tego nie da się założyć drużyny ani ustawić hasła).
4. Kliknij **Save**.

## 4. Adres strony i poczta (link „Nie pamiętam hasła”)

Supabase wysyła trenerowi link do zmiany hasła. Link musi wracać na stronę drużyny:

1. **Authentication** → **URL Configuration**.
2. **Site URL**: `https://wisniowastudio.github.io/WOMy/`
3. **Redirect URLs** → **Add URL**: `https://wisniowastudio.github.io/WOMy/` i **Save**.

**Wbudowana poczta Supabase** wysyła e-maile tylko na adresy osób z zespołu Twojej organizacji w Supabase i najwyżej 2 na godzinę. Gdy trenerem jest właściciel projektu Supabase, to wystarczy. Gdy trenerem jest ktoś inny, zrób jedno z dwóch:

- dodaj jego e-mail do zespołu: zębatka organizacji → **Team** → **Invite**,
- albo ustaw własny serwer poczty: **Authentication** → **Emails** → **SMTP Settings** (np. darmowy Brevo albo konto Gmail z hasłem aplikacji).

Treść wiadomości po polsku ustawisz w **Authentication** → **Emails** → **Reset Password** (link zostaw jako `{{ .ConfirmationURL }}`).

## 5. Wpisz adres i klucz do `assets/config.js`

1. **Project Settings** (zębatka) → **Data API**: skopiuj **Project URL** (np. `https://abcdefgh.supabase.co`).
2. **Project Settings** → **API Keys**: skopiuj klucz **anon** (zakładka „Legacy API keys”) albo **publishable** (zaczyna się od `sb_publishable_`). Oba działają.
3. Otwórz `assets/config.js` i wpisz:

```js
window.WOMY_SUPABASE = {
  url: 'https://abcdefgh.supabase.co',
  anonKey: 'tu-wklej-klucz'
};
```

Ten klucz jest publiczny: widzi go każdy, kto otworzy stronę. Dane chronią reguły z migracji (RLS), a nie tajność klucza.

**Nigdy nie wpisuj tu klucza `service_role` ani `secret`.** Ten klucz omija wszystkie zabezpieczenia i daje pełny dostęp do bazy.

4. Wrzuć zmieniony plik na GitHub (razem z resztą strony).

## 6. Sprawdź, czy działa

1. Otwórz stronę. Zamiast zakładek pojawi się ekran logowania.
2. Kliknij **Załóż drużynę**. Wpisz nazwę drużyny, swój login (domyślnie „Trener”), swój e-mail, hasło trenera i hasło grupowe dla zawodników.
3. Strona pokaże Twój login i e-mail do zmiany hasła. Kliknij „Wchodzę”.
4. Otwórz **Skład** i dodaj zawodnika, np. „Ola Kowalska”.
5. Otwórz **Panel trenera** i sprawdź login zawodniczki (tu: `Ola`).
6. Otwórz okno prywatne (incognito) i wejdź na stronę.
7. Wpisz login `Ola` i hasło grupowe. Strona poprosi o własne hasło (min. 8 znaków, dwa razy).
8. Sprawdź jako Ola: nie ma zakładki „Panel trenera”, w Składzie nie ma „+” ani ołówków, a w Kalendarzu można zaznaczyć tylko swoją obecność.
9. W oknie trenera dodaj wydarzenie w Kalendarzu. Powinno pojawić się u Oli bez odświeżania.

## Jak to działa na co dzień

- **Trener:** swój login + hasło trenera.
- **Zawodnik, pierwszy raz:** login + hasło grupowe, potem własne hasło.
- **Zawodnik, kolejne razy:** login + własne hasło. Hasło grupowe już nie działa.
- **Loginy są unikalne na całej stronie**, także między drużynami: login sam wskazuje konto i drużynę. Gdy „Ola” jest już zajęta, nowa zawodniczka dostaje np. „OlaN” albo „Ola2”. Trener zakładający drużynę wybiera login, którego nikt jeszcze nie ma.
- **Zawodnik zapomniał hasła:** trener klika „Resetuj hasło” w Panelu trenera. Zawodnik loguje się znowu hasłem grupowym i ustawia nowe.
- **Trener zapomniał hasła:** „Nie pamiętam hasła” na ekranie logowania. Trener wpisuje swój e-mail i klika link z wiadomości. Strona otworzy się na ekranie „Ustaw nowe hasło”. Link działa tylko raz i przez ograniczony czas. To jedyny e-mail, jaki wysyła strona.
- **Zmiana e-maila trenera:** w Panelu trenera, z obecnym hasłem. Działa od razu, bez linku potwierdzającego.
- **Za dużo prób:** po 10 złych hasłach (grupowych albo trenera) dla jednego loginu logowanie blokuje się na 15 minut. Po 50 złych hasłach grupowych w całej drużynie pierwsze logowania tej drużyny blokują się na 15 minut.
- Zalogowanie przetrwa zamknięcie przeglądarki, aż do kliknięcia „Wyloguj”.

## Warto wiedzieć

- **E-mail trenera nikt nie widzi.** Strona dostaje go z bazy dopiero po podaniu dobrego hasła trenera i używa go tylko do zalogowania w Supabase. Kto ma dostęp do skrzynki trenera, może zmienić jego hasło, więc trener podaje adres, którego używa tylko on.
- **Hasło grupowe jest najważniejszym sekretem drużyny.** Do pierwszego logowania wystarczy login zawodnika (łatwy do zgadnięcia, np. imię) i hasło grupowe. Podawaj je tylko drużynie, a gdy wycieknie, zmień je w Panelu trenera. Kto już ustawił własne hasło, nie jest zagrożony.
- **Darmowy projekt usypia się po tygodniu bez użycia.** Strona pokaże wtedy błąd połączenia. Wejdź na supabase.com, otwórz projekt i kliknij **Restore project**. Dane zostają.
- Darmowy plan ma limity (m.in. 500 MB bazy i 1 GB plików). Filmy najlepiej dodawać jako linki (YouTube, Google Drive). Wgrane pliki mogą mieć do 50 MB.
- Konta zawodników mają wymyślone adresy w domenie `gracze.womy.app` (np. `p-…@gracze.womy.app`). Nikt nie dostaje na nie poczty, a imię nie trafia do adresu. Jeśli przy ustawianiu hasła zawodnika pojawi się błąd o złym adresie e-mail, domenę trzeba zmienić w trzech miejscach naraz: funkcje `player_email` i `key_from_email` w `003_funkcje.sql` (potem wklej plik ponownie) oraz `PLAYER_DOMAIN` w `assets/app.js`.
- Drużyna założona wersją z kodem odzyskiwania (trener bez e-maila): po wklejeniu `007` trener loguje się jak dotąd loginem i hasłem, a w Panelu trenera wpisuje swój e-mail i obecne hasło w sekcji „E-mail do zmiany hasła” (zapis od razu, bez linku). Kody odzyskiwania przestają działać.
- Po wklejeniu nowych migracji loginy, które powtarzały się w różnych drużynach, dostają numer (np. drugie „Ola” zmienia się w „Ola2”). Starsze konto zachowuje login. Nowy login widać w Panelu trenera.
- Przy włączonym logowaniu kopię zapasową i przycisk „Wczytaj kopię” trener ma w Panelu trenera. „Wczytaj kopię” przenosi dane z wersji bez logowania do bazy drużyny (bez wgranych plików filmów).
- „Usuń drużynę” usuwa dane, filmy i wszystkie konta, także konto trenera. Nową drużynę zakłada się od nowa przez „Załóż drużynę”.
- Zawodnicy to uczniowie, więc wpisujcie minimum danych: imię i inicjał nazwiska wystarczą. Przed przeniesieniem danych do internetu warto mieć zgodę szkoły lub rodziców.
- Żeby wrócić do wersji bez logowania, wyczyść `url` i `anonKey` w `assets/config.js`.
