# ZCOM

Wersja robocza aplikacji społecznościowej oparta na Next.js i Supabase. Wpisy i profile są publiczne; do publikowania, komentowania, polubień i zgłoszeń potrzebne jest konto.

Interfejs dopasowuje się do szerokości ekranu. Przełącznik na górnym pasku zmienia jasny i ciemny motyw oraz zapamiętuje wybór w przeglądarce. Daty wpisów są wyświetlane z godziną w lokalnej strefie czasowej użytkownika.
Językiem interfejsu jest angielski; treści i nazwy podane przez użytkowników pozostają bez zmian.
Kliknięcie wpisu otwiera jego osobny widok z komentarzami. Ikona komentarzy otwiera ten sam widok i kieruje zalogowanego użytkownika do pola komentarza.
Na profilach można zobaczyć liczbę obserwujących; zalogowani użytkownicy mogą obserwować inne konta. Lista obserwowanych jest widoczna tylko dla jej właściciela, w stałym panelu po lewej stronie wpisów lub pod nimi na małych ekranach.
Wyszukiwarka na górnym pasku przeszukuje treść wpisów lub nazwy użytkowników, zależnie od wybranej kategorii. Wyniki są wyświetlane po 25 na stronę. Po prawej znajdują się karty Explore, otwartych profili, wpisów i wyszukiwań; ponowne otwarcie tej samej strony nie tworzy duplikatu. Karty można przestawiać przeciągając je lub klawiszami strzałek, a poza Explore także zamykać. Podczas przeciągania pozostałe karty płynnie ustępują miejsca. Lista i kolejność są zapamiętywane w przeglądarce.

## Uruchomienie lokalne

1. Zainstaluj Node.js i uruchom `npm install` (`npm.cmd install` w PowerShell, jeśli skrypty są zablokowane).
2. Skopiuj `.env.example` do `.env.local` i wpisz adres projektu Supabase oraz klucz publishable. Nie wpisuj klucza `service_role` ani klucza secret.
3. W nowym projekcie Supabase otwórz **SQL Editor**, wklej zawartość `supabase/schema.sql` i uruchom ją raz. Skrypt tworzy tabele, zasady dostępu i publiczny zasobnik plików.
4. W Supabase **Authentication → URL Configuration** dodaj `http://localhost:3000` do dozwolonych adresów przekierowania. Dodaj także adresy wdrożeń, z których użytkownicy będą się logować.
5. Uruchom `npm run dev` (lub `npm.cmd run dev`) i otwórz `http://localhost:3000`.

W istniejącej bazie utworzonej przed zmianą domyślnej nazwy profilu uruchom raz `supabase/english-profile-default.sql` w SQL Editor. Skrypt zmienia domyślną nazwę nowych profili bez modyfikowania istniejących.
W istniejącej bazie przed wdrożeniem funkcji obserwowania uruchom raz `supabase/follows.sql` w SQL Editor. Nowe projekty korzystające z `supabase/schema.sql` nie potrzebują tego dodatkowego skryptu.

Logowanie przez Google wymaga dodatkowego skonfigurowania dostawcy Google w Supabase i klienta OAuth w Google Cloud. Adres przekierowania do wpisania w Google jest pokazany w ustawieniach dostawcy Google w Supabase. Sekret klienta należy wpisać w panelu Supabase, a nie do kodu ani repozytorium. Po konfiguracji ustaw `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` i wykonaj nowe wdrożenie (lokalnie uruchom ponownie serwer). Szczegóły: [dokumentacja Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Vercel i synchronizacja

W ustawieniach projektu Vercel dodaj `NEXT_PUBLIC_SUPABASE_URL` i `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dla odpowiednich środowisk, następnie wykonaj nowe wdrożenie. To wartości publiczne; nigdy nie umieszczaj tam sekretów z prefiksem `NEXT_PUBLIC_`. Ustawienia logowania Supabase muszą dopuszczać adres wdrożenia.

Po zapisie zmian w Git i wykonaniu `git push` Vercel tworzy nowe wdrożenie. Gałąź produkcyjna publikuje stronę główną, a pozostałe gałęzie zazwyczaj tworzą podgląd. Sam zapis pliku nie publikuje zmian.

## Przed publicznym uruchomieniem

To prototyp, nie gotowy serwis produkcyjny. Przed otwarciem rejestracji należy m.in. wdrożyć i przetestować moderację zgłoszeń, ochronę przed spamem i nadużyciami, zasady dotyczące treści, zarządzanie kontami oraz kopie zapasowe. Publiczne pliki są dostępne każdemu, kto zna ich adres. Maksymalny rozmiar pojedynczego pliku wynosi 10 MB (10 000 000 bajtów); koszty i limity Supabase oraz Vercel należy monitorować.
