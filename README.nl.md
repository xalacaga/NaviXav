# NaviXav

**Officiële website:** [navixav.fr](https://navixav.fr/en)

**Documentatie:** [Français](README.fr.md) · [English](README.md) ·
[Deutsch](README.de.md) · [Español](README.es.md) ·
[Italiano](README.it.md) · [Português](README.pt.md) · Nederlands ·
[Polski](README.pl.md)

NaviXav is een lokale applicatie voor IFR-vluchtondersteuning bij Microsoft
Flight Simulator. Ze haalt het laatste SimBrief-vluchtplan op, vult de
terminalinformatie aan met gegevens uit de simulator en presenteert alles in een
interface die is afgestemd op de vluchtvoorbereiding en de MCDU-invoer.

De toepassing heeft een eigen Windows-venster, weergegeven door Microsoft
WebView2 en verbonden met de lokale dienst op `127.0.0.1`. Instellingen,
navigatiegegevens en caches blijven op de computer. De systeembrowser opent
alleen op uitdrukkelijk verzoek, bijvoorbeeld voor SimBrief,
ChartFox-aanmelding, FSLTL/AIG-downloads en projectondersteuning.

Het venster is volledig schaalbaar. De interface herschikt haar panelen,
bedieningselementen, tabbladen en de kaarthoogte afhankelijk van de beschikbare
ruimte, tot een minimale grootte van 720 × 560 pixels.

> NaviXav is uitsluitend bedoeld voor vluchtsimulatie. De weergegeven
> informatie moet worden geverifieerd aan de hand van de officiële publicaties
> en de geldende ATC-instructies.

## Functies

### SimBrief-vluchtplan

- automatisch ophalen van het laatste OFP bij het opstarten;
- ondersteuning van de SimBrief Pilot ID of gebruikersnaam;
- weergave van de volledige route, van vertrek tot bestemming;
- markering van het volgende routepunt op basis van de werkelijke positie van
  het vliegtuig, waarbij reeds gepasseerde punten worden gedimd;
- massa's, brandstof, vluchttijd, uitwijkhaven en dispatchgegevens;
- informatie over het toestel, registratie en opgegeven uitrusting.
De balk voor de actieve vlucht toont resterende tijd uit resterende afstand en
grondsnelheid waar bruikbaar, anders vóór vertrek de SimBrief-ETE. Na het
opslaan vernieuwt het vluchtplan op de achtergrond zonder het dialoogvenster
open te houden. Verkeersopdrachten vanuit het MSFS-paneel behouden andere
instellingen, inclusief SimBrief-identificatie.


### MSFS-vliegplan (.PLN)

Voor piloten die geen SimBrief gebruiken, leest NaviXav ook het vliegplan dat
in de MSFS-planner is voorbereid. Kies **MSFS-vliegplan (.PLN)** als bron van
het vliegplan in **Instellingen**:

- de in MSFS geladen vlucht (`CustomFlight.PLN`) wordt automatisch gelezen,
  bij het opstarten en bij elke **Plan aanvullen**;
- met de knop **.PLN-bestand openen** in de werkbalk kies je in plaats daarvan
  elk `.PLN`-bestand dat vanuit MSFS is opgeslagen; het blijft geldig voor de
  sessie;
- luchthavens, kruishoogte, routepunten en luchtwegen, SID- en STAR-namen en
  geplande banen worden precies zo gebruikt als een SimBrief-OFP: dezelfde
  procedures, dezelfde kaarten, dezelfde tracking;
- een `.PLN` bevat geen gewichten, brandstof, uitwijkhaven of weer: het
  dispatch-gedeelte blijft leeg en de METAR/TAF worden live opgehaald.

### Vluchtweer

- essentiële METAR- en TAF-informatie voor vertrek, aankomst en uitwijkhaven;
- wind en temperatuur tijdens de kruisvlucht uit het SimBrief-OFP;
- in de modus **Live METAR** automatische vernieuwing om de vijf minuten via
  aviationweather.gov en een knop voor directe vernieuwing;
- grafische weergave van weer, wind, zicht en wolkenbasis zonder automatisch de
  baan of procedures van het plan te wijzigen.

### IFR-voorbereiding

NaviXav vult aan en toont:

- de vertrekbaan en de aankomstbaan;
- de SID en de bijbehorende transitie;
- de STAR en de bijbehorende transitie;
- de nadering en de bijbehorende VIA;
- de ILS-frequentie en -identificatie;
- de hoogte- en snelheidsbeperkingen;
- de transitiehoogte en het transitieniveau;
- de onderscheppingshoogte van de nadering;
- de hoogte bij doorstart;
- de motivering en het betrouwbaarheidsniveau van elke keuze.

De blokken **Vertrek · Route · Aankomst** kunnen worden ingeklapt om ruimte vrij
te maken in de interface.

Elke SimBrief-import en herberekening controleert SID–route–STAR–naderingsaansluitingen aan de hand van de werkelijk gevlogen eindpunten in MSFS-data, ook wanneer transitienamen afwijken van de aansluitpunten. Ontbrekende aansluitingen vereisen bevestiging; er wordt geen willekeurige transitie gekozen. Baanvertakkingen die het STAR-begin exact herhalen veroorzaken geen terugkeer naar de ingang meer; afwijkende beperkingen blijven behouden. De route behoudt DCT en luchtwegen uit het OFP. Gekozen transities die niet in de database staan worden als niet geverifieerd aangeduid.

### Vluchtopvolging

Het tabblad **Vluchtopvolging** gebruikt de MSFS-positie in realtime om te
tonen:

- de automatisch herkende vluchtfase;
- de grondsnelheid (GS) en de aangewezen snelheid (IAS) die MSFS levert;
- het volgende punt en de afstand ertoe;
- de laterale afwijking ten opzichte van het actieve segment;
- de resterende afstand;
- de volgende hoogte- of snelheidsbeperking;
- de verticale snelheid die nodig is om die beperking te halen;
- het Top of Descent uit het prestatieprofiel van het nieuwste SimBrief-OFP na
  controle tegen de actieve route, met een 3°-schatting als terugval en behoud
  van de gepubliceerde STAR- en naderingsplafonds;
- de afwijking ten opzichte van het geplande verticale profiel.

Na de landing bewaart het lokale logboek een beknopte vluchtsamenvatting en een
begrensde tijdlijn: vluchtfasen, start- en landingsbaan met de waargenomen wind,
en stabiele wijzigingen aan landingsgestel, flaps, spoilers, parkeerrem,
verlichting en stuurautomaatmodi. Gebeurtenissen worden als gegevens opgeslagen
en afgespeeld in de taal die dan is geselecteerd. Alle samenvattingen kunnen
via de interface worden gewist en er worden geen vluchtgegevens naar externe
diensten verzonden.

In de begeleide interface verschijnen deze waarden als een cockpitsynoptiek met
evenwichtige instrumenttegels, duidelijke statusaccenten en lichtindicatoren.
De klassieke interface behoudt de oorspronkelijke compacte tegels.
De Aircraft-pagina gebruikt de live door MSFS gemelde titel als primaire
identiteit en wordt automatisch bijgewerkt wanneer een ander toestel wordt
geladen. Het SimBrief-toestel blijft afzonderlijk zichtbaar, omdat de gewichten
en prestaties van de dispatch bij het geïmporteerde OFP blijven horen.
Als een toestel van derden `TITLE` leeg laat, gebruikt NaviXav automatisch de
officiële waarde `ATC MODEL`.
Voor de buitenverlichting vergelijkt NaviXav ook de SimVars van de afzonderlijke
schakelaars met het officiële MSFS-masker `LIGHT STATES`. Complexe toestellen
die alleen de gezamenlijke status publiceren, laten daardoor niet langer alle
indicatoren en waarschuwingen ten onrechte uit staan.
Vanaf 50 NM vóór de TOD vraagt het normale waarschuwingssysteem om de daling
voor te bereiden; op 10 NM verschijnt een afzonderlijke TOD-waarschuwing die
actief blijft totdat de daling is ingezet.

In **Aircraft** verschijnt **PDF-documentatie** alleen als Community-handleidingen
passen bij het toestel in het SimBrief-plan, ook zonder MSFS-verbinding. De profielnaam
kan de aanbieder aangeven, zoals Fenix; bij een dubbelzinnig algemeen profiel wordt geen
aanbieder willekeurig gekozen. Alleen de PDFs van dat toestel worden getoond. De lezer
vervangt de informatie op de Aircraft-pagina; **Terug naar Aircraft** herstelt deze.
Zoeken toont fragmenten met directe paginatoegang. Gescande PDFs zonder tekst blijven
leesbaar, maar kunnen zo niet worden doorzocht.

Voor flaps, spoilers en parkeerrem vergelijkt NaviXav de officiële SimVars voor
hendel, effectieve stand, klepstand en cockpitindicator. Vliegtuigconfiguratie
en vluchtgebeurtenissen blijven daardoor bijwerken als een toestel van derden
één standaardwaarde van MSFS laat vaststaan.
Een speciale adapter voor de Fenix A319/A320/A321 leest de drie cockpitbedieningen
rechtstreeks uit. Wijzigingen aan flaps, speedbrakes en parkeerrem worden daardoor
ook gemeld wanneer de motoren en hydraulische systemen uitgeschakeld zijn.

Bij de Fenix A319/A320/A321 leest NaviXav de STD-modus van de EFIS aan de gezagvoerderskant voor de weergave en QNH/STD-waarschuwingen. Een tegenstrijdige generieke MSFS-SimVar overschrijft die modus niet meer. Als de Fenix-meting ontbreekt of ongeldig is, blijft de instelling onbekend en worden deze waarschuwingen niet afgeleid van de generieke druk. Deze meting bewaakt de copilootkant niet.

Bij deze Fenix-toestellen worden ook beide motoranti-icebedieningen rechtstreeks
gelezen. Is die meting niet beschikbaar, dan blijft de toestand onbekend in
plaats van een vals alarm vanuit de standaard-SimVar te geven.

Bij de Fenix A319/A320/A321 leest STD-detectie de werkelijke barometerstand van de gezagvoerder (B_FCU_EFIS1_BARO_STD), in plaats van de invoer S_FCU_EFIS1_BARO_STD. Een invoer die terugvalt naar nul veroorzaakt geen vals alarm meer bij weergegeven STD. Ontbrekende of ongeldige waarden blijven onbekend.

ILS-bewaking gebruikt de ontvanger die het geladen vliegtuig aanwijst. Fenix A319/A320/A321 en FlyByWire A32NX gebruiken NAV3 van de gezagvoerder; andere vliegtuigen gebruiken de door MSFS geselecteerde index NAV1 tot NAV4. Als index of frequentie ontbreekt, blijft de waarschuwing stil in plaats van een andere ontvanger te vergelijken.

Op de Fenix A320 leest NaviXav het actieve vliegplan van het FMGC via de lokale gateway van de Fenix-EFB (alleen-lezen: er wordt nooit iets naar het vliegtuig geschreven). Op de kaart wordt de FMS-route alleen daar geel gestippeld getekend waar ze afwijkt van de NaviXav-route — na een DIRECT TO of een nieuwe STAR — met de pseudo-punten van het profiel ((LIM), (DECEL)) en een legenda-item; een knop „FMGC-uitwijk“ toont het uitwijkplan in grijs. De door het FMGC gepubliceerde T/C en T/D vervangen de schattingen op de kaart en in de vluchtopvolging, waarvan de bron dan „FMGC van het vliegtuig” luidt. Tijdens de vlucht vervangt de FMGC-fase (klim, kruisvlucht, daling, nadering) de uit telemetrie afgeleide fase. De vluchtopvolging krijgt een waarde „Actief FMGC-waypoint” (TO-waypoint, afstand, fase; oranje wanneer het FMGC naar een ander waypoint vliegt dan de NaviXav-route), de FMGC-aankomsttijd en de FMS-gewichten (ZFW en brandstof, oranje als het ZFW afwijkt van het OFP), plus twee waarschuwingen: het 250 kt-snelheidslimietpunt en het vertragingspunt. De MCDU-kaart opent met een „FMGC-controle” die regel voor regel vergelijkt wat NaviXav plant met wat het FMGC bevat — FROM/TO, uitwijkhaven, vluchtnummer, kruisniveau, banen, SID, route, STAR en nadering herkend aan hun waypoints, ZFW, startsnelheden — en sluit af met een alleen-lezen spiegel van MCDU 1 en 2. Het logboek bewaart het FMGC-vluchtnummer en de voorspelde aankomsttijd. Zonder Fenix, of als de gateway verdwijnt, ontbreekt dit alles gewoon en gelden de onderstaande schattingen. Het is een ongedocumenteerde Fenix-interface die bij een update kan veranderen.

Twee andere connectoren voeden hetzelfde scherm, met minder gegevens. Op de **FlyByWire A32NX/A380X** leest NaviXav de MCDU-schermen via SimBridge, de optionele lokale FlyByWire-dienst (zijn Remote MCDU-kanaal), en de FMGC-fase via de variabele van het vliegtuig; de route zelf blijft in het vliegtuig. Op de **PMDG 737/777** leest NaviXav de CDU-schermen die de PMDG-SDK via SimConnect uitzendt zodra `EnableCDUBroadcast.0=1` (en `.1` voor de copiloot) in het optiebestand van het vliegtuig staat; niets anders uit de SDK wordt gedecodeerd. De PMDG-CDU verschijnt pas nadat u in NaviXav de bij het vliegtuig geleverde licentieovereenkomst hebt aanvaard; de aanvaarding kan in de instellingen worden ingetrokken. Beide zijn alleen-lezen: er wordt nooit een toetsaanslag verzonden. De MCDU-spiegel noemt zijn bron (Fenix EFB, FlyByWire SimBridge, PMDG SDK); de FMGC-controle en de profielpunten hebben het volledige plan nodig en bestaan daarom alleen met de Fenix. `navixav probe-fms` meldt welk van de drie kanalen antwoordt op het geladen vliegtuig.

De getoonde TOD is een SimBrief- of NaviXav-schatting, geen uitlezing van de MCDU. Het FMS-profiel kan bij dezelfde route en vlieghoogte een ander punt bepalen. Vervroegen beperkingen het SimBrief-punt, dan wordt de bron een berekende schatting.

Vluchtvolging en het paneel in de simulator tonen tijdens de daling “Daling bezig” in plaats van TOD, daarna “Nadering”. Horizontale segmenten behouden de melding wanneer het hoogteverlies de daling bevestigt. De status komt uit telemetrie, niet uit de DES-modus van het FMS.

### Turnaround, radio en turbulentie

- **Turnaround-module met GSX Pro** (alleen zichtbaar als GSX Pro is
  geïnstalleerd): live bovenaanzicht van het vliegtuig op de standplaats met
  de plane-watch-silhouetten, de cabine die vol raakt tijdens het boarden,
  ruimen en tanks die worden geladen, en slurf, trappen, catering, tankwagen,
  bagagebanden, GPU en trekker die komen en gaan. Elke dienst heeft een
  voortgangsbalk, de geschatte TOBT wordt vergeleken met het vertrek uit de
  OFP en een definitief beladings- en balansblad meldt elke LMC. Echte stoel-,
  ruim- en zwaartepuntgegevens worden uit het vliegtuig gelezen als het die
  publiceert (Fenix-EFB, MSFS-laadstations).
- **Radio en intercom offline**: klaring op de standplaats, einde boarding
  vanuit de cabine, beladingsblad klaar, pushback goedgekeurd, taxiklaring
  langs de berekende route, opstellen en start met de wind, overdracht aan
  departure, en bij aankomst de standplaats en de blokken. Alles komt uit de
  geladen vlucht; het zwijgt bij VATSIM- of IVAO-verkeer. Het is geen
  luchtverkeersleidingsdienst.
- **Turbulentie**: risico op clear-air turbulentie langs de route op basis van
  de windschering in de OFP, en door piloten gemelde turbulentie (PIREP,
  AIREP) nabij de route, met een melding als die vóór u op uw hoogte ligt.
- **Gevoelde turbulentie**: turbulentie die u voelt in MSFS, standaard uit. De
  sterkte komt van de windschering in het OFP, meldingen van piloten in de
  buurt, wat de simulator toont (wolken, neerslag, windschering, harde wind laag
  bij de grond) en het terrein bovenwinds. Elke windstoot tilt het toestel op of
  laat het zakken, van lichte schokjes tot zware klappen, met niveaus
  gekalibreerd door een meting tijdens de vlucht. Een knop in de werkbalk zet
  haar aan en stelt haar tijdens de vlucht in van 25 tot 200 %, met optionele
  cabinegeluiden. Ze werkt nooit op de grond, neemt geleidelijk toe tussen 200
  en 500 ft boven de grond, stopt meteen bij een abnormale stand en zwijgt
  tijdens de actieve pauze van MSFS; het venster Turbulentie toont het werkelijk
  in de simulator gemeten effect.

### Filmcamera (MSFS 2024)

Een Camera-knop links in de werkbalk opent een compacte regiekamer die uw
toestel filmt met de camera-API van MSFS 2024. Een automatische regisseur kiest
de shots per vluchtfase: een rondje bij de standplaats, een toeschouwer naast de
baan tijdens de startaanloop, een camera die wacht op het voorspelde
landingspunt in korte finale, overvluchten en achtervolging dicht bij de grond,
formatievliegen onderweg en de echte verkeerstoren van het vertrek- of
aankomstvliegveld, die inzoomt naarmate het toestel zich verwijdert.

U kunt een van de zes shots vastzetten, naar het volgende schakelen, het huidige
vasthouden, een rustig, normaal of levendig tempo kiezen, de toegestane shots
kiezen en harde wissels vervangen door camerabewegingen rond het toestel. Het
onderdeel Kadrering stelt afstand, hoogte en hoek van elk shot live in, met
herstellen voor één shot of voor alle. De camera houdt het gezichtsveld van uw
eigen MSFS-weergave aan, zodat het beeld nooit vervormt, en één klik geeft het
beeld terug aan de piloot. Ook een tablet op het lokale netwerk kan de camera
bedienen.

### MCDU-kaart

Het tabblad **MCDU-kaart** past de pagina's aan het vliegtuigtype aan: Airbus
MCDU, Boeing CDU of een algemeen FMS voor andere toestellen. Niet te
automatiseren startprestaties worden niet aangeboden:

- `FROM/TO`, vluchtnummer en uitwijkhaven;
- Cost Index en kruisniveau;
- ZFW, ZFWCG, aantal passagiers, blok-, taxi-, traject- en reservebrandstof;
- baan, SID, transitie en transitiehoogte;
- route `VIA/TO`;
- STAR, transitie, nadering en VIA;
- QNH, temperatuur, wind, ILS-frequentie en eindkoers;
- RADIO- of BARO-minima en RVR.

### Directe verbinding met MSFS

NaviXav gebruikt SimConnect om:

- de aanwezigheid van de simulator te detecteren;
- een groen of rood lampje in de bovenbalk te tonen;
- de positie van het vliegtuig in realtime te volgen;
- hoogte, hoogte boven de grond, koers, grondsnelheid en verticale snelheid uit
  te lezen;
- STD te onderscheiden van de QNH die op de hoogtemeter blijft ingesteld;
- luchthavens, banen met baanrand- en baanasverlichting, procedures, waypoints
  en radionavigatiemiddelen op te halen;
- geleidelijk een lokale database op te bouwen in `data/navixav.sqlite`.

De knop **Verkeer** op Kaart of Taxi bestuurt weergave en injectie in MSFS; hij
staat standaard uit. Bronnen zijn VATSIM, IVAO, OpenSky (echt ADS-B-verkeer) en
statisch verkeer. De keuzelijsten delen dezelfde lokale instelling; het venster
leest wijzigingen vanuit het MSFS-paneel elke drie seconden.

Een instelling zonder verband met verkeer wijzigen herstart de injectie of
bestaande vliegtuigen niet meer. Wijzigingen aan bron, modellen en actief
statisch verkeer blijven van toepassing. Modules delen een MSFS-meting met
tijdstempel maximaal 250 ms; injectie gebruikt positie en hoogte van de speler
uit dezelfde toestand. Een verlopen meting of mislukte verbinding presenteert
geen oude positie als actueel.

Instellingen biedt **FSLTL Base Models** of **AIG AI Traffic**, één set
tegelijk. Beide installaties worden gedetecteerd; FSLTL-, AIG- en
Community-paden zijn handmatig in te voeren. NaviXav leest `aircraft.cfg` en
VMR-regels zonder bibliotheken te installeren of wijzigen. FSLTL opent de
[FlyByWire-download](https://flybywiresim.com/downloads/) voor **FSLTL Traffic
Base Models**; AIG opent de [officiële website](https://www.alpha-india.net/).
AI Manager installeert `aig-aitraffic-oci`; ontbrekende aanvullende pakketten
worden gemeld.

OpenSky zoekt echt verkeer binnen de ingestelde straal. Anonieme toegang wordt elke vier minuten vernieuwd om binnen het dagelijkse openbare quotum te blijven. Bij HTTP 429 toont NaviXav in beide interfaces duidelijk **Dagquotum van OpenSky opgebruikt** en respecteert het de opgegeven wachttijd in plaats van voortdurend opnieuw te proberen; bestaand verkeer blijft geanimeerd tot de bron herstelt. Injectie hangt af van beschikbare
modellen: FSLTL kan een generiek model gebruiken bij een onbekend type; AIG
biedt deze terugval niet. Een vliegtuig op de kaart is dus niet noodzakelijk
geïnjecteerd. NaviXav blokkeert of stopt zijn injectie bij detectie van FSLTL
Traffic Injector of AIG Traffic Controller. Sluit die injector en schakel
Verkeer uit en weer in; hervatten gebeurt niet automatisch.

Instellingen tonen voor elke bron altijd de verkeersstraal en het maximumaantal vliegtuigen. Standaardwaarden zijn **40 NM** en **10 vliegtuigen**, instelbaar van 1 tot 100 NM en van 1 tot 200 vliegtuigen. De dichtstbijzijnde vliegtuigen krijgen voorrang.

**Statisch verkeer** gebruikt alleen parkeerplaatsen die al in de
MSFS-navigatiecache staan. Een geladen vlucht en parkeergegevens zijn nodig; de
bron kiezen downloadt geen ontbrekende voorzieningen. Nabije plaatsen worden
eerst bezet. Kaart en injectie delen de
cache; een leeg resultaat wordt na drie seconden opnieuw geprobeerd. Statische
vliegtuigen blijven geparkeerd en taxiën of vertrekken niet.

Kaart en Taxi onderscheiden laden, door MSFS bevestigde aanmaak, geen geschikt
verkeer, fouten en verouderde status. De tooltip vermeldt geselecteerde en
overgeslagen vliegtuigen. Bevestiging betreft objectaanmaak, niet zichtbaarheid
of gegarandeerde vloeiendheid. Aanmaak gebeurt in groepen; de catalogus wordt
bij snelle wisselingen tot een minuut hergebruikt. Een aparte
SimConnect-verbinding animeert met een streeffrequentie van 30 updates per
seconde; Taxiposities worden geïnterpoleerd. Lokale logboeken meten frequentie
en pauzes. Uitschakelen en sluiten geven verbindingen vrij en verwijderen alleen
door NaviXav aangemaakte objecten.

De volgfunctie gebruikt geldige tijdstempels van afzonderlijke OpenSky-posities: ontvangst maakt een oude meting niet actueel en posities die in verkeerde volgorde binnenkomen worden genegeerd. Zonder bruikbare individuele tijdstempel behoudt NaviXav zijn voorzichtige lokale schatting. Verborgen kaart- en taxiweergaven pauzeren hun verkeersmetingen en tekenwerk; bij het tonen hervatten ze de metingen en passen ze hun afmetingen aan. Vluchtregistratie en MSFS-injectie blijven actief.

Periodieke metingen van positie, verkeer, VATSIM-verkeersleiders en simulatorstatus voorkomen overlappende aanvragen voor dezelfde meting en negeren antwoorden die door een contextwijziging achterhaald zijn. In de taxiweergave blijven bij een tijdelijke fout de laatste posities maximaal tien seconden na de laatste geslaagde meting zichtbaar, met een waarschuwing. Een bevestigde lege meting of het uitschakelen van verkeer wist de posities onmiddellijk.

Op de grond beëindigt een stilstandmelding de voorspelling en brengt de vloeiende overgang het vliegtuig zonder resterende vaart naar de gemelde parkeerpositie. Zonder nieuwe bewegingsmelding vertraagt de voorspelling en blijft het tijdvenster beperkt tot vijf seconden; overgangen blijven geleidelijk. Kleine positieschommelingen van een al geparkeerd vliegtuig worden gefilterd. Deze regels gebruiken bronposities, zonder gebouwen te detecteren.

Het MSFS-paneel toont nu Mijn vlucht: volgend punt en afstand, resterende tijd, volgende beperking en TOD, gesynchroniseerd met het NaviXav-venster en de taal daarvan. Vluchtwaarden verdwijnen na tien seconden zonder update. Verkeer toont bevestigde, geselecteerde en overgeslagen vliegtuigen, laden, fouten en verouderde toestanden; de groene stip vereist bevestigde creaties. De terugkeerknop opent het venster voor details. Installeer paneel 1.2.1 opnieuw via Instellingen en herstart MSFS om de nieuwe bestanden te laden.

MSFS-paneel 1.2.1 herstelt automatisch de verbinding met NaviXav na een onderbreking of poortwijziging. Een onbereikbare verbinding wordt niet langer als een afgesloten toepassing weergegeven. Verzoeken hebben een echte time-out en weergavefouten stoppen het herstel niet meer. Start MSFS opnieuw na het bijwerken van het paneel via de instellingen.

**Het MSFS-paneel installeren** kopieert
alleen dat pakket naar Community; **Verwijderen** wist het. Verschillen
geïnstalleerde en meegeleverde versies, dan biedt Instellingen herinstallatie.
Knoppen blijven tijdens de bewerking vergrendeld en geanimeerd. Herstart MSFS zo
nodig om het pakket opnieuw te laden. Terugkeer naar het venster werkt in
venster- of randloze modus; exclusief volledig scherm kan de focus behouden.

De simulator moet draaien met een geladen vlucht om nieuwe gegevens op te
halen. Reeds gecachete informatie blijft offline beschikbaar.

Wanneer het gedetailleerde SimBrief-navlog gevalideerde coördinaten bevat,
gebruikt NaviXav die meteen voor de routeweergave en vraagt het alleen
ontbrekende posities op via MSFS Facilities. Gepubliceerde procedurekoppelingen
voorkomen eveneens onnodige positieaanvragen. Daardoor wordt het eerste plan
sneller geladen, terwijl corridorcontroles en de lokale MSFS-cache als
terugvaloptie behouden blijven.

### Kaart

De kaart omvat:

- een OpenStreetMap-achtergrond;
- optionele bijna-realtime neerslagradar (RainViewer), actieve SIGMETs en
  METAR-windveren voor vertrek en aankomst (aviationweather.gov), rechtstreeks
  op de kaart met lokaal onthouden laagschakelaars; deze waarnemingen zijn geen
  kopie van het in MSFS geladen weerveld;
- de SimBrief-route met haar punten;
- afzonderlijke kleuren voor de SID, het en-routedeel, de STAR en de nadering;
- de banen en de geselecteerde baan;
- de positie en de koers van het vliegtuig;
- een spoor van de verplaatsing;
- een automatische volgmodus;
- zoomen, verschuiven en aanpassen aan de luchthaven of de route.

De werkbalken voor Kaart en Taxi groeperen weergave, kaartlagen en verkeer. Knoppen zijn 40 pixels hoog, zoomknoppen blijven bij elkaar en de bediening past zich aan compacte vensters aan. Taxiklaring en routeacties blijven bij elkaar.

In brede vensters blijven kaart- en taxibediening tijdens het scrollen onder de vluchtbalk, op basis van de gemeten hoogte. Bij een modulewisseling worden de maten vóór het scrollen bijgewerkt. In compacte vensters scrollen balk en bediening normaal mee.

De animatie behoudt haar ritme na een laat beeld zonder een volledige extra wachttijd. Nabije vliegtuigen krijgen voorrang op 30 Hz; verder dan 10 NM geldt 15 Hz en verder dan 40 NM 5 Hz. Stilstaande geparkeerde vliegtuigen worden niet elk beeld herberekend. Versnelling wordt afgevlakt, koersen volgen de kortste draai en stoppen blijft onmiddellijk. De voorspellingsgrenzen bij parkeren blijven behouden.

### Taxiën op de grond

Het tabblad **Taxiën** toont een afzonderlijk luchthavenplan, los van de
vluchtkaart en uitsluitend opgebouwd uit native MSFS-faciliteiten:

- het canvas vult alle beschikbare ruimte, ook in compacte vensters;
- een donkere luchtvaartachtergrond met metrisch raster en noordpijl geeft
  schaal en oriëntatie zonder de drukte van een wegenkaart;
- banen, primaire taxibanen, opstelplaatsen en het vliegtuig krijgen visuele prioriteit;
- benoemde taxibanen blijven zichtbaar, ook wanneer MSFS ze als algemene
  `path`-segmenten classificeert; alleen naamloze secundaire verbindingen en
  toegangen tot opstelplaatsen zijn standaard verborgen en worden met
  **Secundair** op verzoek getoond;
- bij vertrek stelt NaviXav, wanneer het vliegtuig binnen 180 m van een stand
  aan de grond staat, automatisch een route naar de gekozen baan voor;
- de vertrektoegang is de voor vliegtuigen bereikbare aansluiting die het dichtst
  bij de gekozen baandrempel ligt, ook als MSFS een verder wachtpunt markeert;
- een klik op een andere stand vervangt het voorstel onmiddellijk; bij aankomst
  blijft de bestemmingsstand een handmatige keuze;
- afgelegd en resterend traject, nuttige namen, wachtpunten, volgende manoeuvre
  en resterende afstand worden duidelijk weergegeven;
- elke door het MSFS-netwerk bevestigde baankruising splitst de route bij een
  expliciet wachtpunt; de route wordt geweigerd als die instructie niet kan worden weergegeven;
- na een afwijking wordt de route vanaf de werkelijke vliegtuigpositie herberekend;
- de grondsnelheid verschijnt live op de kaart, met een waarschuwing bij het
  naderen van de maximale taxisnelheid en een knipperend alarm met pieptoon
  daarboven; de limiet wordt strenger in bochten, voor een stopbalk en bij de
  stand, en geldt nooit op een baan.

SimConnect-parkeerpaden koppelen alleen opstelplaatsen aan het taxinetwerk en
kunnen nooit kunstmatige snelkoppelingen dwars over banen vormen.

### Officiële nationale AIS-kaarten

NaviXav raadpleegt rechtstreeks de publicaties van de nationale autoriteiten,
zonder tussenkomst van EUROCONTROL/EAD:

- Frankrijk: SIA eAIP (`LF`);
- Spanje en de Canarische Eilanden: ENAIRE AIP (`LE`, `GC`, `GE`);
- Nederland: LVNL eAIP (`EH`);
- Zweden: LFV eAIP (`ES`);
- België en Luxemburg: skeyes eAIP (`EB`, `EL`);
- Oostenrijk: Austro Control eAIP (`LO`);
- Verenigd Koninkrijk: NATS eAIP (`EG`);
- Verenigde Staten en gedekte gebieden: FAA d-TPP.

Voor deze luchthavens kan NaviXav:

- in het tabblad **Officiële kaarten** alle PDF's van vertrek en aankomst
  tonen, gerangschikt op type;
- elk document in de interface of afzonderlijk openen;
- standaard de SID, STAR of nadering selecteren die bij de huidige vlucht past;
- automatisch de naderingskaart vinden die overeenkomt met de gekozen baan en
  het gekozen naderingstype;
- op verzoek alleen de daadwerkelijk geraadpleegde PDF's downloaden;
- de publicatie in de lokale AIRAC-cache bewaren;
- de officiële kaart in de MCDU-kaart tonen;
- de SIA ILS CAT I-minima uitlezen wanneer het formaat wordt herkend;
- de DA, de DH en de RVR voorstellen vóór validatie.

Uitgelezen waarden worden nooit stilzwijgend toegepast: ze moeten in de
interface worden gevalideerd. De knop **Officiële laag** wordt alleen
aangeboden voor een document met gevalideerde georeferentie. Ze volgt de
kaartkeuze: de PDF van het vertrek kan alleen over het vertrek worden gelegd en
die van de aankomst alleen over de aankomst. Deze regel geldt voor alle bronnen.

Een land wordt pas aan de automatische lijst toegevoegd nadat directe en
stabiele toegang tot zijn officiële PDF's is gevalideerd. Een ontbrekende bron
wordt dus nooit stilzwijgend vervangen door een externe aggregator.

ChartFox is als optionele bron beschikbaar in hetzelfde tabblad **Kaarten**.
Koppel je ChartFox-/VATSIM-account via **Instellingen** en kies daarna ChartFox
voor vertrek of aankomst. De aanmelding gebruikt de systeembrowser en OAuth 2.0
met PKCE; NaviXav vraagt nooit om VATSIM-inloggegevens en beschermt het
gebruikerstoken lokaal met Windows DPAPI. Documenten worden alleen op verzoek
geladen, niet op schijf bewaard, zijn uitsluitend voor vluchtsimulatie en
behouden de vermelding “Chart data powered by ChartFox”. ChartFox-lagen blijven
uitgeschakeld totdat NaviXav de scope `charts:geos` krijgt.
Wanneer een bron insluiting verbiedt, legt NaviXav de beperking uit en biedt het
de ChartFox-pagina van de kaart aan in plaats van een lege viewer.
Als een nationale connector de luchthaven dekt, biedt NaviXav eerst aan om de
kaart naar de officiële catalogus om te schakelen en in de toepassing te blijven.

## Vereisten

- Windows 10 of Windows 11, 64-bit;
- Microsoft WebView2 Runtime, automatisch geïnstalleerd door het
  installatieprogramma;
- Microsoft Flight Simulator voor de gegevens en de realtime opvolging;
- een SimBrief-account met een gegenereerd OFP, of een in MSFS voorbereid
  vliegplan (`.PLN`);
- een internetverbinding voor SimBrief, de kaartachtergrond en de nationale
  AIS- of FAA-publicaties.

Het installatieprogramma bevat Python, de bibliotheken, pywebview, de zelfstandige
SimConnect-connector van NaviXav en de ondertekende Microsoft
WebView2-bootstrapper. Geen van deze onderdelen hoeft afzonderlijk te worden
geïnstalleerd. MSFS is niet verplicht om reeds opgeslagen gegevens te
raadplegen.

SimConnect wordt door NaviXav nooit in Windows geïnstalleerd of opnieuw
geïnstalleerd. De applicatie draagt een privékopie van de moderne DLL in haar
eigen map. Als de machine al over SimConnect beschikt, worden de installatie,
de versie en de instellingen daarvan niet vervangen of gewijzigd. Deze
privé-DLL communiceert met de SimConnect-dienst van MSFS: alleen de simulator
moet geïnstalleerd en gestart zijn om live gegevens te ontvangen.

### Talen van de interface

De taal wordt gekozen in **Instellingen**, is meteen actief en blijft op de
computer bewaard. NaviXav biedt interfaces in het Frans, Engels, Duits, Spaans,
Italiaans, Portugees, Nederlands en Pools. Luchtvaartafkortingen,
procedure-identificaties, METAR's en MCDU-waarden blijven bewust in hun
internationale notatie.

## Snelle installatie op Windows

1. Het bestand `NaviXav-Setup-<versie>.exe` downloaden van de laatste
   [GitHub-release](https://github.com/xalacaga/NaviXav/releases/latest).
2. Het installatieprogramma starten.
3. De pagina met de controle van de vereisten nakijken.
4. De voorgestelde map behouden of wijzigen en op **Installeren** klikken.
5. NaviXav starten via het menu Start of de optionele snelkoppeling op het
   bureaublad.

Het installatieprogramma controleert Microsoft WebView2 en installeert het
automatisch als het ontbreekt. De installatie gebeurt voor de huidige gebruiker
en vereist normaal gezien geen beheerdersrechten.

Er is ook een draagbaar archief beschikbaar: pak
`NaviXav-<versie>-windows-x64-portable.zip` uit en start `NaviXav.exe`. Gebruik
op een machine zonder WebView2 eerst het volledige installatieprogramma.

Het installatieprogramma biedt daarnaast optioneel een **natuurlijke
ATC-stem** (ongeveer 170 MB): een offline spraaksynthese (Kokoro, met eSpeak NG
meegeleverd als afzonderlijk programma onder zijn GPL-licentie) die de radio- en
intercomberichten in hele zinnen uitspreekt. Bestaande installaties kunnen hem
downloaden via **Instellingen > Cockpitaudio**; de draagbare versie gebruikt het
afzonderlijke archief `NaviXav-<version>-voice-engine.zip`, uitgepakt naast
`NaviXav.exe`. Zonder deze stem gebruikt de toren opgenomen zinnen.

### Vanaf de broncode

```powershell
git clone https://github.com/xalacaga/NaviXav.git
cd NaviXav
.\NaviXav.bat
```

Bij de eerste start doet het script het volgende:

1. Python zoeken;
2. de virtuele omgeving `.venv` aanmaken;
3. NaviXav en de afhankelijkheden installeren;
4. de private lokale dienst starten;
5. de interface openen in het NaviXav-venster.

Volgende starts hergebruiken de reeds geïnstalleerde omgeving.

### Een distributie bouwen

Vanuit PowerShell, in de projectmap:

```powershell
.\scripts\build_windows.ps1
```

Het script:

1. controleert 64-bits Windows, Python en de SimConnect-SDK van MSFS 2024;
2. installeert ontbrekende bouwgereedschappen;
3. haalt de officiële WebView2-bootstrapper op en verifieert de
   Microsoft-handtekening;
4. voert de tests uit zonder de live MSFS-integratie;
5. levert het installatieprogramma, het draagbare archief en hun
   SHA-256-controlesommen in `release\`.

De in stap 1 genoemde MSFS 2024 SimConnect-SDK betreft alleen de machine die
NaviXav bouwt. De actuele DLL wordt privé met NaviXav meegeleverd en wordt niet
op gebruikersmachines geïnstalleerd of geregistreerd. Een oude MSFS 2020-DLL
wordt geweigerd.

### Distributiebestanden

Na een geslaagde build:

| Bestand | Gebruik |
|---|---|
| `release\NaviXav-Setup-<versie>.exe` | aanbevolen Windows-installatieprogramma |
| `release\NaviXav-<versie>-windows-x64-portable.zip` | draagbare versie |
| `release\*.sha256` | controlesommen van de gedistribueerde bestanden |

De map `release\` wordt bewust genegeerd door Git. De uitvoerbare bestanden zijn
bouwartefacten die in een GitHub-release worden gepubliceerd, geen bronnen die
onder versiebeheer horen.

## Handmatige installatie

Vanuit PowerShell, in de projectmap:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m navixav.desktop
```

Dit commando opent het NaviXav-venster. Voor een diagnose van de lokale dienst
zonder venster:

```powershell
.\.venv\Scripts\python.exe -m navixav.desktop --no-open
```

De dienst blijft dan alleen bereikbaar op `http://127.0.0.1:8765`.

## Configuratie

De dagelijkse configuratie gebeurt via de knop **Instellingen** in de interface.

### Bron van het vliegplan

**Bron van het vliegplan** bepaalt waar het plan vandaan komt:

- **SimBrief**: het laatste OFP van het onderstaande account (standaard);
- **MSFS-vliegplan (.PLN)**: de in MSFS geladen vlucht, of een `.PLN`-bestand
  dat vanuit de werkbalk is geopend. De SimBrief-gegevens zijn dan niet nodig
  en het weer wordt altijd live opgehaald.

### SimBrief-account

Vul een van de twee velden in:

- **SimBrief Pilot ID**: numerieke identificatie die in de instellingen van het
  SimBrief-account wordt getoond;
- **SimBrief-gebruikersnaam**: alias van het account.

De Pilot ID wordt aanbevolen. Na het opslaan haalt NaviXav onmiddellijk het
laatst beschikbare OFP op. Bij elke volgende start wordt dat laatste plan
automatisch geladen.

### Beschikbare instellingen

Tijdens het opslaan van instellingen toont de knop een animatie en “Opslaan…”. De knop blijft uitgeschakeld tot de bewerking klaar is om dubbele verzendingen te voorkomen en wordt ook na een fout weer beschikbaar. De animatie respecteert de voorkeur voor minder beweging.

De interface laat ook toe om in te stellen:

- de METAR-bron;
- de voorkeursvolgorde van de naderingen;
- de maximale staartwindcomponent;
- de maximale zijwindcomponent;
- de minimale baanlengte;
- de weergave van de interface: automatisch, licht of donker;
- de interface-indeling: vluchtgestuurd, met een faseafhankelijke contextstrook
  en voorbereide vertrek-/aankomst-/naderingskaarten, of klassiek om zonder
  herstart meteen naar de vorige presentatie terug te keren;
- de MSFS Community-map waarmee de dekking van toestelprocedures wordt geïnventariseerd;
- de maximale taxisnelheid, de lagere limiet voor bochten en het geluidsalarm
  voor de taxisnelheid;
- de RNP-capaciteit van het toestel.

In de geïnstalleerde versie worden de waarden bewaard in
`%LOCALAPPDATA%\NaviXav\user_settings.json`.

### Procedures per toestel

De module **Procedures** koppelt het in MSFS geladen toestel aan de lokale
proceduredatabase van NaviXav. Ze toont normale procedures per vluchtfase, hun
voortgang en de punten die SimConnect automatisch bevestigt. De bronvermelding
volgt de gekozen taal. De dekking staat in het standaard ingeklapte onderdeel
**Procedures per toestel** van de instellingen.

## Eerste gebruik

1. Een vluchtplan aanmaken in SimBrief.
2. Microsoft Flight Simulator starten en een vlucht laden.
3. NaviXav starten via het menu Start, of met `NaviXav.bat` in
   ontwikkelingsmodus.
4. **Instellingen** openen en de SimBrief Pilot ID opslaan.
5. Wachten tot het laatste OFP automatisch is geladen.
6. Het lampje **MSFS verbonden** rechtsboven controleren.
7. De keuzes voor baan, SID, STAR en nadering nakijken.
8. De beperkingen en de officiële kaart raadplegen.
9. De minima valideren voordat ze in de MCDU worden overgenomen.

Met de knop **Plan aanvullen** kan het laatste OFP opnieuw worden opgehaald
nadat in SimBrief een vlucht is aangemaakt of gewijzigd.

## Gebruik van de kaart

- **Kaartachtergrond**: toont of verbergt OpenStreetMap.
- **Taxiën**: opent het afzonderlijke grondplan; **Secundair** toont of verbergt
  toegangen en minder belangrijke taxibanen.
- **Officiële laag**: verschijnt alleen voor de gegeorefereerde kaart van de
  momenteel getoonde luchthaven en regelt de dekking ervan.
- **Volledige route**: kadert de volledige vluchtroute in.
- **Volgen**: houdt het vliegtuig gecentreerd.
- **Aanpassen**: kadert de geselecteerde luchthaven in.
- **+ / −**: wijzigt het zoomniveau.
- **Muiswiel**: zoomt onder de aanwijzer.
- **Slepen**: verschuift de kaart.

Met de luchthavenknoppen schakel je snel tussen de vertrek- en de
aankomstluchthaven.

## Venster en responsieve weergave

### Toegang via telefoon en tablet op het lokale netwerk

Schakel **Toegang voor telefoon en tablet** in bij **Instellingen**, sla op en
start NaviXav opnieuw. Open het beveiligde adres dat op de pc wordt getoond op
een apparaat in hetzelfde wifi-netwerk. De mobiele interface toont live
vluchtvolging, kaart, beperkingen, MCDU-, vliegtuig- en officiële kaartgegevens
en, wanneer het vliegtuig zijn FMS publiceert, de FMGC-controle, de alleen-lezen
MCDU-spiegel (een tweede scherm voor de MCDU op een tablet), de FMGC-route op de
kaart en het uitwijkplan. Instellingen, afsluiten en updates blijven
voorbehouden aan de pc. Sta NaviXav,
als Windows dit vraagt, alleen toe op privénetwerken.

Op externe schermen smaller dan 760 px wordt de MSFS-verbindingsstatus beperkt
tot de gekleurde statusstip, zodat `MSFS connected` niet buiten de werkbalk
valt. Het vertaalde label blijft beschikbaar voor ondersteunende technologieën.
De mobiele werkbalk biedt ook een eigen taalkeuze zonder de instellingen die
alleen op de pc beschikbaar zijn vrij te geven.

NaviXav past de interface automatisch aan bij het schalen:

- boven 1100 px verhuist de modulenavigatie naar een compacte zwevende balk
  linksboven met een duidelijke actieve markering; de korte keuze **Vluchtplan**
  opent Vertrek, Route en Aankomst als een gewone exclusieve module zonder
  inklapfunctie, is standaard geselecteerd en elke keuze schuift rechtstreeks naar de inhoud. Het
  hoofdgebied gebruikt alle resterende breedte en een geopende officiële PDF
  vult het volledige raster. Smallere vensters houden de horizontale keuze en
  mobiele schermen hun toegankelijke zijpaneel. Wanneer een globale vluchtmelding
  een tweede kopregel toevoegt, schuift de desktopbalk automatisch omlaag en na
  het verdwijnen van de melding weer omhoog;
- boven 1100 px kunnen de kaarten Vertrek, Route en Aankomst naast elkaar
  worden getoond;
- onder 1100 px gaan deze kaarten naar één kolom;
- onder 980 px nemen de werkbalk en de kaartbediening de volledige beschikbare
  breedte in;
- onder 760 px worden de tabbladen scrollbaar, worden de knoppen herverdeeld en
  blijven de tabellen horizontaal raadpleegbaar;
- onder 520 px gaan de statistieken en de complexe panelen naar één kolom.

De kaart reageert op elke wijziging van de venstergrootte en herberekent haar
canvas onmiddellijk. De minimale grootte van het native venster is
720 × 560 pixels.

## De applicatie afsluiten

Gebruik de knop **Afsluiten** in de bovenbalk. NaviXav stopt de server netjes,
sluit het venster en de SimConnect-verbinding en geeft daarna poort `8765` vrij.
Het venster rechtstreeks sluiten geeft hetzelfde resultaat.

In de diagnosemodus `--no-open` zorgt ook `Ctrl+C` in de console voor een
normale afsluiting.

## Startopties

De Windows-starter aanvaardt de volgende opties:

```powershell
.\NaviXav.bat --port 9000
.\NaviXav.bat --no-open
```

- `--port` wijzigt de lokale poort;
- `--no-open` start alleen de lokale dienst, voor diagnose.

Het luisteradres blijft bewust vastgelegd op `127.0.0.1`.

## Aanvullende commando's

NaviXav kan ook vanuit PowerShell worden gebruikt:

```powershell
# Het laatste SimBrief-plan tonen
.\.venv\Scripts\navixav.exe plan

# Een tekstuele MCDU-kaart genereren
.\.venv\Scripts\navixav.exe plan --mcdu

# JSON-uitvoer produceren
.\.venv\Scripts\navixav.exe plan --json

# Luchthavens importeren uit MSFS
.\.venv\Scripts\navixav.exe import LFBO LFPO

# De lokale database bekijken
.\.venv\Scripts\navixav.exe navdata

# De gegevens van een luchthaven tonen
.\.venv\Scripts\navixav.exe airport LFBO --runway 32R
```

## Lokale gegevens

NaviXav gebruikt de volgende locaties:

| Locatie | Inhoud |
|---|---|
| `%LOCALAPPDATA%\NaviXav\user_settings.json` | configuratie van de geïnstalleerde versie |
| `%LOCALAPPDATA%\NaviXav\navixav.sqlite` | navigatiedatabase opgebouwd vanuit MSFS |
| `%LOCALAPPDATA%\NaviXav\cache\` | gecachete nationale AIS- en FAA-kaarten |
| `%LOCALAPPDATA%\NaviXav\webview\` | lokale opslag van het WebView2-venster |
| `%LOCALAPPDATA%\NaviXav\logs\navixav.log` | logboek van de geïnstalleerde versie |
| `data\` en `.venv\` | gegevens en omgeving van de ontwikkelingsmodus |

Deze lokale gegevens, de geheimen en de caches zijn niet bedoeld voor
versiebeheer.

Het logboek registreert starts en afsluitingen, fouten, trage API-oproepen,
ophaaltijden van SimBrief, aanvultijden van MSFS en cachevullingen. Het
registreert noch de Pilot ID, noch de gebruikersnaam, noch de volledige route.
De omvang is beperkt tot 2 MB, met vijf oudere versies die bewaard blijven
(`navixav.log.1` tot `navixav.log.5`).

Bij een eerste toegang tot een luchthaven of een procedure meldt de interface
dat de MSFS-cache wordt gevuld en dat dit enkele tientallen seconden kan duren.
Volgende toegangen hergebruiken de lokale gegevens.

## Git-versiebeheer

De bronrepository is bedoeld om te worden gehost op:
`https://github.com/xalacaga/NaviXav.git`.

Het bestand `.gitignore` sluit met name uit:

- `.env`, de gebruikersinstellingen en de lokale databases;
- `.claude/`, `CLAUDE.md`, `.codex/`, `AGENTS.md` en `CODEX.md`;
- de Graphify-gegevens en `graphify-out/`;
- de Python-omgevingen, testcaches en bouwuitvoer;
- `dist\`, `build\` en `release\`.

De Claude-/Codex-geheugens kunnen dus lokaal worden bijgehouden zonder in de
Git-repository te worden gepubliceerd.

### Automatische updates

Bij het opstarten raadpleegt NaviXav uitsluitend de laatste publieke release
van de repository `xalacaga/NaviXav`. Als de versie hoger is dan de
geïnstalleerde, verschijnt er een knop **Update** in de bovenbalk. De
installatie begint pas na bevestiging door de gebruiker.

Het installatieprogramma wordt gedownload naar
`%LOCALAPPDATA%\NaviXav\updates\`, waarna de SHA-256-controlesom wordt
vergeleken met de door GitHub gepubliceerde. Ontbreekt de controlesom of wijkt
ze af, dan wordt het bestand verwijderd en nooit uitgevoerd. Een storing van
GitHub of van het internet blokkeert noch het opstarten, noch de vluchtfuncties.
Vóór de installatie wacht een losstaande Windows-helper tot het actieve
NaviXav-proces volledig is afgesloten. Daarna werkt hij de werkelijk gebruikte
map bij, start de toepassing opnieuw en bewaart een `.install.log` naast het
gedownloade installatieprogramma.

Bij die eerste herstart opent de **Versiegeschiedenis** automatisch één keer om
de wijzigingen te tonen; daarna blijft zij via de interface beschikbaar.

De repository is openbaar leesbaar. Een gebruiker kan de code inzien en releases
downloaden zonder GitHub-account, maar alleen gemachtigde medewerkers kunnen
naar de repository schrijven.

### Versie en releasenotities

De versie volgt het semantische formaat `MAJOR.MINOR.PATCH`. Conventionele
commitberichten bepalen automatisch het volgende niveau:

- `feat:` levert normaal gezien een minor-versie op;
- `fix:` levert een patch-versie op;
- `BREAKING CHANGE` of `!:` levert een major-versie op;
- de overige wijzigingen leveren een patch-versie op.

De versie en de notities lokaal voorbereiden:

```powershell
.\scripts\prepare_release.ps1 -Bump auto
```

Het installatieprogramma, het draagbare archief, de controlesommen en de
notities publiceren in een GitHub-release:

```powershell
.\scripts\publish_release.ps1 -Bump auto
```

Het tweede script vereist een schone repository en een geauthenticeerde GitHub
CLI. Het voert de tests uit, bouwt de leveringen, maakt de commit en de tag van
de versie aan, pusht `main` en de tag en maakt vervolgens de GitHub-release aan.
`CHANGELOG.md` bewaart de geschiedenis en `RELEASE_NOTES.md` bevat de notities
van de huidige versie.

## Probleemoplossing

### Poort 8765 is al in gebruik

Waarschijnlijk staat er nog een NaviXav-instantie open. Sluit het venster ervan
of klik op **Afsluiten** in de interface. Het uitvoerbaar bestand detecteert een
bestaande instantie; als een andere applicatie 8765 bezet, kiest het automatisch
een vrije poort tussen 8766 en 8775.

Om het proces te identificeren:

```powershell
Get-NetTCPConnection -LocalPort 8765 -State Listen
```

Het is ook mogelijk om de applicatie op een andere poort te starten:

```powershell
.\NaviXav.bat --port 9000
```

### Het NaviXav-venster opent niet

- het volledige installatieprogramma opnieuw uitvoeren zodat het WebView2
  controleert;
- nagaan of Windows en Microsoft Edge WebView2 Runtime up-to-date zijn;
- `%LOCALAPPDATA%\NaviXav\logs\navixav.log` raadplegen;
- nagaan of een antivirusprogramma `NaviXav.exe` of de processen
  `msedgewebview2.exe` niet blokkeert.

Het draagbare archief kan WebView2 niet zelf installeren. Gebruik op een machine
zonder dit onderdeel `NaviXav-Setup-<versie>.exe`.

### Het MSFS-lampje blijft rood

- nagaan of de simulator draait;
- een vlucht volledig laden;
- enkele seconden wachten en daarna op het lampje klikken;
- het installatieprogramma opnieuw uitvoeren als de privékopie van
  `SimConnect.dll` die met NaviXav wordt geleverd, is verwijderd of door een
  antivirusprogramma in quarantaine is geplaatst.

### Er wordt geen SimBrief-plan geladen

- de Pilot ID of de gebruikersnaam controleren in **Instellingen**;
- een OFP aanmaken op SimBrief voordat het ophalen opnieuw wordt geprobeerd;
- de internetverbinding controleren.

### Er wordt geen MSFS-plan geladen

- laad een vlucht in de MSFS-planner, zodat `CustomFlight.PLN` bestaat;
- of open een vanuit MSFS opgeslagen `.PLN`-bestand met de knop in de
  werkbalk;
- controleer of het bestand zowel een vertrek- als een bestemmingsluchthaven
  noemt.

### Een officiële kaart is niet beschikbaar

- nagaan of het ICAO-voorvoegsel gedekt is door SIA, ENAIRE, LVNL, LFV,
  skeyes, Austro Control, NATS of FAA;
- de internetverbinding controleren;
- bevestigen dat de baan en de nadering zijn bepaald;
- de minima handmatig invoeren als het uitlezen niet beschikbaar is.

## Huidige beperkingen

- de werkelijk toegestane procedure kan afwijken van het plan naargelang de
  ATIS, het weer en de ATC-instructies;
- de minima hangen af van de categorie van het vliegtuig, de uitrusting en de
  operationele omstandigheden;
- het automatisch uitlezen van de minima is beperkt tot herkende SIA-formaten;
- een PDF zonder gevalideerde georeferentie blijft raadpleegbaar, maar kan niet
  als laag worden gebruikt;
- nieuwe MSFS-gegevens vereisen dat de simulator bereikbaar is.

Bevestig belangrijke informatie altijd voordat ze in de simulator wordt
ingevoerd.

## Architectuur en vertrouwelijkheid

- `navixav/desktop.py` beheert het native venster en de levenscyclus van het
  proces;
- `navixav/web/app.py` levert de FastAPI-API die uitsluitend aan `127.0.0.1` is
  gebonden;
- `navixav/web/static/` bevat de responsieve HTML/CSS/JavaScript-interface;
- `navixav/planner/` vult het IFR-plan aan;
- `navixav/navdata/` bouwt de uit MSFS afgeleide database op en bevraagt ze;
- `navixav/live/` verzorgt de SimConnect-opvolging;
- `navixav/sia.py`, `navixav/faa.py` en `navixav/national_aip.py` beheren de
  officiële publicaties.

De lokale dienst luistert nooit op het externe netwerk. De SimBrief Pilot ID, de
voorkeuren, de vluchtsamenvattingen en de gecachete PDF's blijven op de machine. Alleen
de verzoeken die nodig zijn voor SimBrief, OpenStreetMap, het weer en de
officiële AIS-publicaties verlaten de computer.

## Licentie

De huidige broncode van NaviXav wordt aangeboden onder de
[PolyForm Noncommercial License 1.0.0](LICENSE). Dit is een
**source-availablelicentie**, geen opensourcelicentie.

Copyright 2026 Xavier BEGUE (xalacaga)

De licentie staat gebruik, wijziging en verspreiding toe voor de daarin
omschreven niet-commerciële doeleinden. Elk commercieel gebruik vereist een
afzonderlijke schriftelijke licentie van de rechthebbende. Dit omvat het
opnemen van alle of een deel van de huidige code in een betaalde of
inkomstengenererende toepassing, de verkoop van een gewijzigde versie of
commerciële verspreiding.

Zie [Commerciële licenties](COMMERCIAL_LICENSE.md) voor de reikwijdte en
contactgegevens. Codebijdragen vereisen voorafgaande overeenstemming omdat
NaviXav niet-commerciële en commerciële licenties combineert; zie
[Bijdragen](CONTRIBUTING.md).

Git-releases met tag v1.4.12 en eerdere zijn afzonderlijk onder Apache 2.0
gepubliceerd; eerder verleende rechten blijven geldig. Componenten van derden,
navigatiegegevens, officiële kaarten en kaartachtergronden behouden hun eigen
voorwaarden, beschreven in [NOTICE](NOTICE) en
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

## Tests

Het reproduceerbare profiel dat wordt gebruikt om de distributie te bouwen:

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not live_msfs"
```

De tests met de markering `live_msfs` bevragen een daadwerkelijk gestarte
simulator en maken dus geen deel uit van de automatische controle van het
installatieprogramma.

## Dankwoord

NaviXav groeit door wat de gebruikers ervan melden. Met dank aan
[Cojarop](https://flightsim.to/profile/Cojarop) voor het voorstel om de
hoogte- en snelheidsbeperkingen op de kaart te tonen, en voor de door de
verkeersleider opgegeven taxiroute.
