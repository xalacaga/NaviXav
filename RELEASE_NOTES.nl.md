# NaviXav 2.6.0

Uitgebracht op 2026-12-26.

## Nieuw

- PMDG-licentieovereenkomst: NaviXav toont nu de overeenkomst die bij uw PMDG-toestel hoort en toont de PMDG-CDU op de MCDU-kaart pas na uw aanvaarding, die in de instellingen kan worden ingetrokken.

## Opgelost

- De module Turnaround toont nu het vliegtuig dat echt in MSFS is geladen, ook als het SimBrief-vliegplan voor een ander type is gemaakt.
- De MCDU-kaart toont nu het systeem van het vliegtuig dat echt in MSFS is geladen, Boeing-CDU inbegrepen, in plaats van het type uit het SimBrief-vliegplan, en volgt een wissel van toestel.
- De waarschuwing 'Standaardinstelling niet geselecteerd' gaat niet meer af bij toestellen zoals de PMDG 737 waarvan de hoogtemeter op STD 1013 hPa staat zonder de STD-modus aan MSFS te melden.
- Live METAR: met deze instelling worden de banen in gebruik nu gekozen op basis van de actuele waarneming in plaats van de oudere uit het SimBrief-vliegplan.
- Als een METAR geen wind meldt (/////KT), wordt de wind uit de TEMPO- of BECMG-trend niet langer als de actuele wind gebruikt.
- Beveiliging: een website die in uw browser openstaat kan geen opdrachten meer naar NaviXav sturen of de instellingen lezen.
- Één ongeldige waarde in het instellingenbestand wist niet langer alle instellingen, inclusief het SimBrief-account; een beschadigd bestand wordt apart gezet in plaats van overschreven.
- NaviXav schrijft tijdens het gebruik niet langer elke drie seconden naar zijn navigatiedatabase.
- Toegang via telefoon en tablet: apparaten op het lokale netwerk kunnen alleen nog een vaste lijst met functies gebruiken; al het andere blijft voorbehouden aan de pc.
- Geïnjecteerd verkeer: taxiënde vliegtuigen rijden nu vloeiend door tussen twee positiemeldingen, in plaats van te stoppen en daarna vooruit te springen.
- Kaart: taxiënde vliegtuigen bewegen nu vloeiend tussen twee positiemeldingen, in plaats van stil te staan en daarna te verspringen, en taxiënde VATSIM-toestellen drijven niet meer voorbij hun gemelde positie.
- Gebruikershandleiding: de turbulentie-instellingen, die tot nu toe ontbraken, worden nu beschreven.

Het installatieprogramma wordt vóór elke automatische update geverifieerd aan de hand van zijn SHA-256-controlesom.
