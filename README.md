# Projekt strony internetowej

Prosty punkt wyjścia oparty na HTML i CSS. Nie wymaga instalowania zależności ani budowania przed publikacją.

## Praca lokalna

- Otwórz `index.html` w przeglądarce.
- Treść i strukturę strony zmieniaj w `index.html`.
- Kolory, odstępy i wygląd zmieniaj w `style.css`.

## Publikacja na Vercel

1. Umieść pliki projektu w repozytorium GitHub, GitLab lub Bitbucket.
2. W panelu Vercel wybierz **Add New → Project** i zaimportuj repozytorium.
3. Wybierz ustawienia dla projektu bez frameworka (Other). Nie ustawiaj polecenia budowania ani osobnego katalogu wynikowego.
4. Wybierz **Deploy**. Po zakończeniu wdrożenia Vercel udostępni adres strony.

Kolejne zmiany wypchnięte do podłączonego repozytorium mogą być automatycznie wdrażane przez Vercel.

## Publikowanie kolejnych zmian

Po zmianie plików zapisz je w Git i wyślij na GitHuba, na przykład:

```powershell
git add index.html style.css
git commit -m "Aktualizacja strony"
git push
```

Jeśli zmieniasz inne pliki lub dodajesz nowe, dodaj je również za pomocą `git add`, podając ich nazwy. Nie dodawaj haseł, tokenów ani innych sekretów do repozytorium.

Vercel automatycznie rozpoczyna wdrożenie po wysłaniu zmian. Zmiany na gałęzi produkcyjnej (zwykle `main`) trafiają na główny adres strony; inne gałęzie zazwyczaj otrzymują osobne adresy podglądu. Sama edycja i zapis pliku na komputerze nie powodują publikacji — potrzebne są commit i push. Status wdrożenia można sprawdzić w zakładce **Deployments** projektu w Vercel.
