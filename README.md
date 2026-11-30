# ZCOM

Wersja robocza aplikacji społecznościowej oparta na Next.js i Supabase. Wpisy i profile są publiczne; do publikowania, komentowania, polubień i zgłoszeń potrzebne jest konto.

Interfejs dopasowuje się do szerokości ekranu. Przełącznik na górnym pasku zmienia jasny i ciemny motyw oraz zapamiętuje wybór w przeglądarce. Daty wpisów są wyświetlane z godziną w lokalnej strefie czasowej użytkownika.
Językiem interfejsu jest angielski; treści i nazwy podane przez użytkowników pozostają bez zmian.
Kliknięcie wpisu otwiera jego osobny widok z komentarzami. Ikona komentarzy otwiera ten sam widok i kieruje zalogowanego użytkownika do pola komentarza.
Na profilach można zobaczyć liczbę obserwujących; zalogowani użytkownicy mogą obserwować inne konta. Lista obserwowanych jest widoczna tylko dla jej właściciela, w stałym panelu po lewej stronie wpisów lub pod nimi na małych ekranach.
Wzajemne obserwowanie tworzy znajomość. Znajomi mogą rozpocząć prywatną rozmowę z profilu lub w sekcji Friends. Czat pokazuje awatary i wiadomości w stałym, przewijanym obszarze; jego kafelek można otworzyć w osobnym oknie. Po ustaniu znajomości historia pozostaje widoczna uczestnikom, ale wysyłanie wiadomości jest zablokowane.
W zaakceptowanym czacie znajomi mogą rozpocząć rozmowę głosową 1:1. Obie osoby muszą mieć otwartą stronę, zaakceptować dostęp do mikrofonu i korzystać z HTTPS (lub localhost). Dostępne są przyciski odbierania, odrzucania, wyciszania i kończenia połączenia. Informacje o połączeniach są sprawdzane co 2,5 sekundy, co zwiększa liczbę zapytań do Supabase. Połączenia używają WebRTC i publicznego serwera STUN Cloudflare; bez TURN nie zadziałają w niektórych sieciach. Adres IP może być widoczny drugiej osobie i serwerowi STUN. Dane sygnalizacyjne są przechowywane w Supabase, dostępne tylko uczestnikom; zakończone połączenia są usuwane przy późniejszym rozpoczęciu rozmowy, najwcześniej po dobie. Aplikacja nie nagrywa dźwięku.
Ikona obok przełącznika motywu otwiera powiadomienia o polubieniach, komentarzach i wiadomościach. Można je odłączyć do okna jak kafelek wpisu. W ustawieniach Security można włączyć wymaganie zgody na nową rozmowę. Odrzucone wiadomości trafiają do ukrytej domyślnie kategorii Spam; nadawca może nadal pisać, a odbiorca może później zaakceptować rozmowę. Wiadomości i powiadomienia w aplikacji odświeżają się co 10 sekund; nie są wysyłane e-mailem ani jako powiadomienia systemowe.
Wyszukiwarka na górnym pasku przeszukuje treść wpisów lub nazwy użytkowników, zależnie od wybranej kategorii. Wyniki są wyświetlane po 25 na stronę. Po prawej znajdują się karty Explore, otwartych profili, wpisów i wyszukiwań; ponowne otwarcie tej samej strony nie tworzy duplikatu. Karty można przestawiać przeciągając je lub klawiszami strzałek, a poza Explore także zamykać. Podczas przeciągania pozostałe karty płynnie ustępują miejsca. Lista i kolejność są zapamiętywane w przeglądarce.
Ustawienia profilu mają własną kartę nawigacji. Umożliwiają zmianę awatara, nazwy, bio, hasła i e-maila, wylogowanie oraz usunięcie konta po potwierdzeniu hasła i nazwy. Data urodzenia i wyliczana z niej grupa wiekowa są prywatne, nie wpływają na działanie konta i wymagają wieku co najmniej 13 lat. Nie zastępuje to weryfikacji wieku przy rejestracji.
Przełączanie kart, profili, wpisów i wyszukiwań nie przeładowuje całej strony. Podczas pobierania danych wskaźnik ładowania pojawia się w obszarze treści.
Na komputerze przeciągnięcie kafelka wpisu, powiadomień lub czatu w lewo płynnie zmienia go w podgląd okna na przyciemnionym tle; upuszczenie ponad połowy kafelka poza panel otwiera okno nad Explore. Przy przeciąganiu okna do panelu lub nad jego górną krawędź podgląd płynnie zmniejsza się do kafelka. Okno można przesuwać za szklany górny pasek, zmieniać jego rozmiar za krawędzie i narożniki, zwinąć, zamknąć lub odłożyć do panelu przeciągnięciem albo przyciskiem. Linki w oknie otwierają treść w tym samym oknie. Pozycja, rozmiar, kolejność i stan zwinięcia są zapamiętywane w przeglądarce; na małym ekranie dostępne są zwykłe kafelki.
Zmiany treści, polubień i obserwowania nie odświeżają automatycznie pozostałych widoków wpisów; aby zobaczyć je wszędzie, odśwież stronę.

## Uruchomienie lokalne

1. Zainstaluj Node.js i uruchom `npm install` (`npm.cmd install` w PowerShell, jeśli skrypty są zablokowane).
2. Skopiuj `.env.example` do `.env.local` i wpisz adres projektu Supabase oraz klucz publishable. Do usuwania kont ustaw również `SUPABASE_SECRET_KEY` na serwerowy klucz secret lub starszy `service_role`; nie udostępniaj go ani nie dodawaj do repozytorium.
3. W nowym projekcie Supabase otwórz **SQL Editor**, wklej zawartość `supabase/schema.sql` i uruchom ją raz. Następnie uruchom raz `supabase/social-messaging.sql` i `supabase/voice-calls.sql`. Skrypty tworzą tabele, zasady dostępu i publiczny zasobnik plików.
4. W Supabase **Authentication → URL Configuration** dodaj `http://localhost:3000` do dozwolonych adresów przekierowania. Dodaj także adresy wdrożeń, z których użytkownicy będą się logować.
5. Uruchom `npm run dev` (lub `npm.cmd run dev`) i otwórz `http://localhost:3000`.

W istniejącej bazie utworzonej przed zmianą domyślnej nazwy profilu uruchom raz `supabase/english-profile-default.sql` w SQL Editor. Skrypt zmienia domyślną nazwę nowych profili bez modyfikowania istniejących.
W istniejącej bazie przed wdrożeniem funkcji obserwowania uruchom raz `supabase/follows.sql` w SQL Editor. Nowe projekty korzystające z `supabase/schema.sql` nie potrzebują tego dodatkowego skryptu.
W istniejącej bazie przed wdrożeniem ustawień profilu uruchom raz `supabase/profile-settings.sql` w SQL Editor. Nie uruchamiaj go w nowej bazie utworzonej z aktualnego `schema.sql`.
W istniejącej bazie przed wdrożeniem wiadomości i powiadomień uruchom raz `supabase/social-messaging.sql` w SQL Editor, po migracjach obserwowania i ustawień profilu.
Przed wdrożeniem rozmów głosowych uruchom raz `supabase/voice-calls.sql` po `supabase/social-messaging.sql`.

Logowanie przez Google wymaga dodatkowego skonfigurowania dostawcy Google w Supabase i klienta OAuth w Google Cloud. Adres przekierowania do wpisania w Google jest pokazany w ustawieniach dostawcy Google w Supabase. Sekret klienta należy wpisać w panelu Supabase, a nie do kodu ani repozytorium. Po konfiguracji ustaw `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` i wykonaj nowe wdrożenie (lokalnie uruchom ponownie serwer). Szczegóły: [dokumentacja Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Vercel i synchronizacja

W ustawieniach projektu Vercel dodaj `NEXT_PUBLIC_SUPABASE_URL` i `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dla odpowiednich środowisk, następnie wykonaj nowe wdrożenie. To wartości publiczne; nigdy nie umieszczaj tam sekretów z prefiksem `NEXT_PUBLIC_`. Ustawienia logowania Supabase muszą dopuszczać adres wdrożenia.
Do usuwania kont dodaj także `SUPABASE_SECRET_KEY` jako poufną zmienną środowiskową serwera Vercel, bez prefiksu `NEXT_PUBLIC_`. Klucz ma uprawnienia administratora: nie umieszczaj go w kodzie ani nie udostępniaj. Bez niego usuwanie kont zwróci błąd konfiguracji. Zmiana e-maila wymaga potwierdzeń zgodnie z konfiguracją Supabase, potencjalnie na starym i nowym adresie. Usuwanie konta usuwa pliki z zasobnika przed usunięciem konta; jeśli operacja częściowo się nie powiedzie, należy ją ponowić. Kopie zapasowe i zewnętrzne kopie danych nie są usuwane tą operacją.

Po zapisie zmian w Git i wykonaniu `git push` Vercel tworzy nowe wdrożenie. Gałąź produkcyjna publikuje stronę główną, a pozostałe gałęzie zazwyczaj tworzą podgląd. Sam zapis pliku nie publikuje zmian.

## Przed publicznym uruchomieniem

To prototyp, nie gotowy serwis produkcyjny. Przed otwarciem rejestracji należy m.in. wdrożyć i przetestować moderację zgłoszeń, ochronę przed spamem i nadużyciami, zasady dotyczące treści, zarządzanie kontami oraz kopie zapasowe. Publiczne pliki są dostępne każdemu, kto zna ich adres. Maksymalny rozmiar pojedynczego pliku wynosi 10 MB (10 000 000 bajtów); koszty i limity Supabase oraz Vercel należy monitorować.
