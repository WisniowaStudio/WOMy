# Jak pracujemy razem

1. **Pomysł albo błąd?** Załóż zgłoszenie w zakładce **Issues**. Opisz, co ma się zmienić i w której zakładce strony.
2. **Zmiana w kodzie:**
   - zrób nową gałąź: `git checkout -b nazwa-zmiany`
   - zmień pliki i sprawdź stronę u siebie (`python3 -m http.server 8000`)
   - wyślij zmiany: `git push -u origin nazwa-zmiany`
   - otwórz **Pull Request** do gałęzi `main`, a druga osoba go przegląda
3. Po scaleniu do `main` strona online aktualizuje się sama po około minucie.

## Zasady w kodzie

- Wszystkie teksty na stronie piszemy po polsku.
- Dane od użytkownika wstawiamy przez `esc()` albo `textContent`, nigdy jako gotowy HTML.
- Nie zmieniamy nazw kluczy w zapisanych danych (`druzyna-siatkowka-v1`, nazwy pól), bo ludzie stracą to, co już wpisali. Jeśli trzeba, dopisujemy konwersję.
- Sprawdzamy wygląd na telefonie (szerokość około 390 px) i w ciemnym motywie.
