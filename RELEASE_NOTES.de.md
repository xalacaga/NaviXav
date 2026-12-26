# NaviXav 2.6.0

Veröffentlicht am 2026-12-26.

## Neu

- PMDG-Lizenzvertrag: NaviXav zeigt jetzt den mit Ihrem PMDG-Flugzeug gelieferten Vertrag an und zeigt die PMDG-CDU auf der MCDU-Karte erst nach Ihrer Zustimmung, die in den Einstellungen widerrufen werden kann.

## Behoben

- Das Modul Abfertigung zeigt jetzt das tatsächlich in MSFS geladene Flugzeug, auch wenn der SimBrief-Flugplan für einen anderen Typ erstellt wurde.
- Die MCDU-Karte zeigt jetzt das System des tatsächlich in MSFS geladenen Flugzeugs, Boeing-CDU eingeschlossen, statt des Typs aus dem SimBrief-Flugplan, und folgt einem Flugzeugwechsel.
- Die Warnung „Standardeinstellung nicht gewählt“ wird nicht mehr bei Flugzeugen wie der PMDG 737 ausgelöst, deren Höhenmesser auf STD 1013 hPa steht, ohne den STD-Modus an MSFS zu melden.
- Live-METAR: Mit dieser Einstellung werden die Betriebspisten jetzt anhand der aktuellen Beobachtung gewählt statt anhand der älteren aus dem SimBrief-Flugplan.
- Meldet ein METAR keinen Wind (/////KT), wird der Wind aus dem TEMPO- oder BECMG-Trend nicht mehr als aktueller Wind übernommen.
- Sicherheit: Eine im Browser geöffnete Website kann NaviXav keine Befehle mehr senden und seine Einstellungen nicht mehr lesen.
- Ein einzelner ungültiger Wert in der Einstellungsdatei setzt nicht mehr alle Einstellungen samt SimBrief-Konto zurück; eine beschädigte Datei wird beiseitegelegt statt überschrieben.
- NaviXav schreibt im laufenden Betrieb nicht mehr alle drei Sekunden in seine Navigationsdatenbank.
- Zugriff per Telefon und Tablet: Geräte im lokalen Netzwerk können nur noch eine festgelegte Liste von Funktionen nutzen; alles andere bleibt dem PC vorbehalten.
- Eingespielter Verkehr: Rollende Flugzeuge bewegen sich zwischen zwei Positionsmeldungen jetzt gleichmäßig, statt anzuhalten und dann vorzuspringen.
- Karte: Rollende Flugzeuge bewegen sich zwischen zwei Positionsmeldungen jetzt gleichmäßig, statt stehen zu bleiben und dann zu springen, und rollende VATSIM-Flugzeuge driften nicht mehr über ihre gemeldete Position hinaus.
- Benutzerhandbuch: Die bisher fehlenden Turbulenz-Einstellungen sind jetzt beschrieben.

Das Installationsprogramm wird vor jeder automatischen Aktualisierung anhand seiner SHA-256-Prüfsumme verifiziert.
