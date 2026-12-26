# NaviXav 2.6.0

Opublikowano 2026-12-26.

## Nowości

- Umowa licencyjna PMDG: NaviXav wyświetla teraz umowę dostarczoną z samolotem PMDG i pokazuje CDU PMDG na karcie MCDU dopiero po jej akceptacji, którą można wycofać w ustawieniach.

## Poprawki

- Moduł Obsługa postoju pokazuje teraz samolot faktycznie załadowany w MSFS, nawet jeśli plan lotu SimBrief przygotowano dla innego typu.
- Karta MCDU pokazuje teraz system samolotu faktycznie załadowanego w MSFS, łącznie z CDU Boeinga, zamiast typu z planu lotu SimBrief, i nadąża za zmianą samolotu.
- Alarm „Nie wybrano nastawy standardowej” nie włącza się już w samolotach takich jak PMDG 737, których wysokościomierz jest ustawiony na STD 1013 hPa bez zgłaszania trybu STD do MSFS.
- METAR na żywo: przy tym ustawieniu drogi startowe w użyciu są teraz wybierane według bieżącej obserwacji, a nie starszej z planu lotu SimBrief.
- Gdy METAR nie podaje wiatru (/////KT), wiatr z trendu TEMPO lub BECMG nie jest już traktowany jako bieżący.
- Bezpieczeństwo: strona otwarta w przeglądarce nie może już wysyłać poleceń do NaviXav ani odczytywać jego ustawień.
- Pojedyncza błędna wartość w pliku ustawień nie kasuje już wszystkich ustawień, w tym konta SimBrief; uszkodzony plik jest odkładany na bok zamiast nadpisywany.
- NaviXav nie zapisuje już co trzy sekundy danych do swojej bazy nawigacyjnej podczas pracy.
- Dostęp z telefonu i tabletu: urządzenia w sieci lokalnej mogą korzystać tylko z określonej listy funkcji; wszystko inne jest zarezerwowane dla komputera.
- Wstrzykiwany ruch: kołujące samoloty poruszają się teraz płynnie między dwoma odczytami pozycji, zamiast zatrzymywać się i przeskakiwać do przodu.
- Mapa: kołujące samoloty poruszają się teraz płynnie między dwoma odczytami pozycji, zamiast zatrzymywać się i przeskakiwać, a samoloty z VATSIM nie dryfują już poza zgłoszoną pozycję.
- Przewodnik użytkownika: opisano brakujące dotąd ustawienia turbulencji.

Instalator jest weryfikowany za pomocą sumy kontrolnej SHA-256 przed każdą automatyczną aktualizacją.
