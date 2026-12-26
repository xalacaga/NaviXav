# NaviXav

**Official website:** [navixav.fr](https://navixav.fr/en)

**Documentation:** [Français](README.fr.md) · English ·
[Deutsch](README.de.md) · [Español](README.es.md) ·
[Italiano](README.it.md) · [Português](README.pt.md) ·
[Nederlands](README.nl.md) · [Polski](README.pl.md)

NaviXav is a local IFR flight assistance application for Microsoft Flight
Simulator. It retrieves the latest SimBrief flight plan, completes the terminal
information using simulator data, and presents everything in an interface
designed for flight preparation and MCDU entry.

The application has its own Windows window, rendered by Microsoft WebView2 and
connected to the local service on `127.0.0.1`. Settings, navigation data and
caches stay on the computer. The system browser opens only on explicit request,
including SimBrief, ChartFox authentication, FSLTL/AIG downloads and project
support.

The window is fully resizable. The interface rearranges its panels, controls,
tabs and map height according to the space available, down to a minimum size of
720 × 560 pixels.

> NaviXav is intended for flight simulation only. The information displayed
> must be checked against official publications and applicable ATC
> instructions.

## Features

### SimBrief flight plan

- automatic retrieval of the latest OFP at startup;
- support for either the SimBrief Pilot ID or username;
- display of the complete route, from origin to destination;
- highlighting of the next route point based on the aircraft's actual position,
  with already-passed points dimmed;
- weights, fuel, flight time, alternate and dispatch data;
- aircraft information, registration and declared equipment.
The active-flight banner also shows remaining time: remaining distance and
ground speed when usable, otherwise the SimBrief ETE before takeoff. After
saving Settings, flight-plan refresh continues in the background without holding
the dialog open. MSFS-panel traffic commands preserve other settings, including
SimBrief identifiers.


### MSFS flight plan (.PLN)

For pilots who do not use SimBrief, NaviXav also reads the flight plan prepared
in the MSFS planner. Select **MSFS flight plan (.PLN)** as the flight plan
source in **Settings**:

- the flight loaded in MSFS (`CustomFlight.PLN`) is read automatically, at
  startup and on every **Complete the plan**;
- the **Open a .PLN file** toolbar button lets you pick any `.PLN` file saved
  from MSFS instead; it is kept for the session;
- airports, cruise altitude, route waypoints and airways, SID and STAR names
  and planned runways are used exactly like a SimBrief OFP: same procedures,
  same charts, same tracking;
- a `.PLN` carries no weights, fuel, alternate or weather: the dispatch section
  stays empty and the METAR/TAF are fetched live.

### Flight weather

- essential METAR and TAF information for departure, arrival and alternate;
- en-route wind and temperature from the SimBrief OFP;
- in **Live METAR** mode, automatic refresh every five minutes from
  aviationweather.gov, plus an immediate refresh button;
- graphical conditions, wind, visibility and ceiling without automatically
  changing the flight plan’s runway or procedures.

### IFR preparation

NaviXav completes and presents:

- the departure runway and the arrival runway;
- the SID and its transition;
- the STAR and its transition;
- the approach and its VIA;
- the ILS frequency and identifier;
- altitude and speed constraints;
- the transition altitude and transition level;
- the approach intercept altitude;
- the missed approach altitude;
- the rationale and confidence level behind every choice.

The **Departure · Route · Arrival** blocks can be collapsed to free up space in
the interface.

Every SimBrief import and recalculation checks SID–route–STAR–approach connections against the actual flown endpoints in MSFS data, even when transition names differ from connecting fixes. Missing connections require confirmation; no arbitrary transition is selected. Runway branches that exactly duplicate the STAR start no longer create a return to its entry; distinct constraints are preserved. The resulting route retains OFP DCT segments and airways. User-selected transitions absent from the database are marked unverified.

### Flight tracking

The **Flight tracking** tab uses the real-time MSFS position to display:

- the automatically detected flight phase;
- the ground speed (GS) and indicated airspeed (IAS) reported by MSFS;
- the next point and its distance;
- the lateral deviation from the active segment;
- the remaining distance;
- the next altitude or speed constraint;
- the vertical rate required to meet that constraint;
- the Top of Descent from the latest SimBrief performance profile after it is
  validated against the active route, with a 3° estimate as fallback and the
  published STAR/approach ceilings still applied;
- the deviation from the planned vertical profile.

#### Aircraft configuration

The **Aircraft configuration** block reads the landing gear, flaps,
speedbrakes, parking brake and the seven exterior lights straight from MSFS,
together with the altimeter setting, the autopilot modes, the selected
altitude, the fuel on board and the actual wind. Units are requested from the
simulator and never recomputed locally.
For exterior lights, NaviXav also cross-checks the individual switch SimVars
against MSFS's official `LIGHT STATES` mask, so complex aircraft that publish
only the aggregate state no longer leave every indicator and alert falsely off.

In the guided interface, these values use a cockpit-style synoptic with balanced
instrument tiles, explicit status accents and light indicators. The classic
interface keeps the original compact tiles.
The Aircraft page uses the title reported live by MSFS as its primary identity
and refreshes automatically when another aircraft is loaded. The SimBrief
aircraft remains shown separately because its dispatch weights and performance
figures still belong to the imported OFP.
If a third-party aircraft leaves `TITLE` empty, NaviXav automatically uses its
official `ATC MODEL` value instead.
From 50 NM before the TOD, the standard alert engine asks the pilot to prepare
the descent; at 10 NM it raises a separate imminent-TOD caution that remains
active until the descent is engaged.

In **Aircraft**, **PDF documentation** appears only when Community manuals match the
aircraft in the SimBrief plan, even without MSFS connected. The profile name can specify
the provider, such as Fenix; an ambiguous generic profile never selects a provider at
random. Only that aircraft’s PDFs are listed. The reader replaces the information within
the Aircraft page; **Back to Aircraft** restores it. Search shows snippets with direct
page access. Scanned PDFs without text remain readable but cannot be searched this way.

For flaps, spoilers and the parking brake, NaviXav cross-checks the official
handle, effective-position, surface-position and cockpit-indicator SimVars.
This keeps both Aircraft configuration and Flight events live when a third-party
aircraft leaves one of the standard MSFS values frozen.
A dedicated Fenix A319/A320/A321 adapter reads the three cockpit levers
directly, so flap, speedbrake and parking-brake changes are reported even with
the engines and hydraulic systems off.

On Fenix A319/A320/A321 aircraft, NaviXav reads the captain EFIS STD mode for the display and QNH/STD alerts. A conflicting generic MSFS SimVar no longer overrides that mode. If the Fenix read is unavailable or invalid, the setting remains unknown and these alerts are not triggered from generic pressure. This read does not monitor the first officer side.

For these Fenix aircraft, both cockpit engine anti-ice controls are also read
directly. If that reading is unavailable, the state stays unknown instead of
producing a false alert from the standard SimVar.

#### Visual alerts

NaviXav monitors that configuration and flags anything left out: gear not down
on approach, flaps or speedbrakes not configured, strobes or landing lights
off, parking brake still set, QNH or standard setting not selected when
crossing the transition altitude, selected altitude above the next constraint,
ILS frequency different from the planned one, anti-ice off in icing conditions,
fuel below the final reserve.

Three safeguards keep false alarms away:

- rules that depend on retractable gear, flaps or speedbrakes are only
  evaluated once the simulator confirms the aircraft has them;
- a condition must hold for a few seconds before an alert is raised, which
  removes the flicker when a threshold is crossed;
- alerts are suspended whenever the simulator runs at an accelerated rate.

Each alert clears and re-arms automatically once the correction is stable; a
click can still acknowledge it immediately. A
`MASTER CAUTION` or `MASTER WARNING` pill summarises the situation, and the
whole system can be switched off from the panel. Blinking, reserved for
critical alerts, is dropped when the system asks for reduced motion.

After landing, the local logbook stores a concise flight summary and a bounded
event timeline: flight phases, take-off and landing runway with the observed
wind, and stable changes to gear, flaps, spoilers, parking brake, lights and
autopilot modes. Events are stored as data and replay in the currently selected
language. All summaries can be purged from the interface, and no flight data is
sent to any external service.

On Fenix A319/A320/A321 aircraft, STD detection reads the actual captain barometer state (B_FCU_EFIS1_BARO_STD), rather than the S_FCU_EFIS1_BARO_STD input. An input returning to zero no longer causes a false alarm while STD is displayed. Unavailable or invalid readings remain unknown.

ILS monitoring uses the receiver assigned by the loaded aircraft. Fenix A319/A320/A321 and FlyByWire A32NX use the captain NAV3 receiver; other aircraft use the NAV1–NAV4 index selected by MSFS. If that index or frequency is unavailable, the warning remains silent instead of comparing an unrelated receiver.

On the Fenix A320, NaviXav reads the FMGC's active flight plan through the local gateway of the Fenix EFB (read-only, nothing is ever written to the aircraft). On the map, the FMS route is drawn in a yellow dashed line only where it departs from the NaviXav route — after a DIRECT TO or a new STAR — with the profile pseudo-points ((LIM), (DECEL)) and a legend entry; a “FMGC alternate” button shows the alternate plan in grey. The T/C and T/D published by the FMGC replace the estimates on the map and in flight tracking, whose source then reads “Aircraft FMGC”. In flight, the FMGC phase (climb, cruise, descent, approach) replaces the phase deduced from telemetry. Flight tracking gains an “FMGC active waypoint” value (TO waypoint, distance, phase; orange when the FMGC is flying to a different waypoint than the NaviXav route), the FMGC arrival time and the FMS weights (ZFW and fuel, orange when the ZFW differs from the OFP), plus two alerts: the 250 kt speed limit point and the deceleration point. The MCDU card opens with an “FMGC check” that compares, line by line, what NaviXav plans with what the FMGC contains — FROM/TO, alternate, flight number, cruise level, runways, SID, route, STAR and approach recognised by their fixes, ZFW, take-off speeds — and closes with a read-only mirror of MCDU 1 and 2. The logbook keeps the FMGC flight number and predicted arrival time. Without the Fenix, or if the gateway disappears, all of this is simply absent and the estimates below apply. This is an undocumented Fenix interface and may change with an update.

Two more connectors feed the same screen, with less data. On the **FlyByWire A32NX/A380X**, NaviXav reads the MCDU screens through SimBridge, the optional local FlyByWire service (its Remote MCDU channel), and the FMGC phase through the aircraft's own variable; the route itself stays inside the aircraft. On the **PMDG 737/777**, NaviXav reads the CDU screens that the PMDG SDK broadcasts through SimConnect once `EnableCDUBroadcast.0=1` (and `.1` for the first officer) is set in the aircraft options file; nothing else from the SDK is decoded. The PMDG CDU only appears once you have accepted, inside NaviXav, the licence agreement shipped with the aircraft; acceptance can be withdrawn in the settings. Both are read-only: no key press is ever sent. The MCDU mirror names its source (Fenix EFB, FlyByWire SimBridge, PMDG SDK); the FMGC check and the profile points need the full plan and therefore only exist with the Fenix. `navixav probe-fms` reports which of the three channels answers on the loaded aircraft.

The displayed TOD is a SimBrief or NaviXav estimate, not a reading from the MCDU. The FMS profile can place it elsewhere even with the same route and flight level. If constraints move the SimBrief point earlier, its displayed source becomes “Calculated estimate”.

Flight tracking and the in-game panel show “Descent in progress” instead of TOD during descent, then “Approach”. Level segments retain this indication when altitude loss confirms descent. This status comes from telemetry, not the FMS DES mode.

### Turnaround, radio and turbulence

- **Turnaround module with GSX Pro** (shown only when GSX Pro is installed):
  a live top view of the aircraft at its stand with plane-watch silhouettes,
  the cabin filling as passengers board, holds and tanks loading, and the
  jetway, stairs, catering, fuel truck, belt loaders, GPU and pushback tug
  coming and going. Each service has a progress bar, the estimated TOBT is
  compared with the OFP departure, and a final load and trim sheet flags any
  LMC. Real seat, hold and centre-of-gravity data are read from the aircraft
  when it publishes them (Fenix EFB, MSFS payload stations).
- **Offline radio and interphone**: clearance at the stand, boarding completed
  from the cabin, loadsheet ready, pushback approved, taxi clearance along the
  computed route, line-up and takeoff with the wind, handoff to departure, and
  on arrival the stand assignment and chocks in. Everything comes from the
  loaded flight; it falls silent with VATSIM or IVAO traffic. It is not an air
  traffic control service.
- **Turbulence**: clear-air turbulence risk forecast along the route from the
  OFP wind shear, and turbulence reported by pilots (PIREP, AIREP) near the
  route, with an information alert when it lies ahead at your level.
- **Felt turbulence**: turbulence you can feel in MSFS, off by default. Its
  intensity comes from the OFP wind shear, nearby pilot reports, what the
  simulator shows (cloud, precipitation, wind shear, strong low-level wind) and
  the terrain upwind. Each gust lifts or drops the aircraft, from light bumps to
  severe jolts, with levels calibrated by measurement in flight. A toolbar
  button switches it on and sets it from 25 to 200 % during the flight, with
  optional cabin sounds. It never acts on the ground, fades in between 200 and
  500 ft AGL, stops at once if the aircraft takes an abnormal attitude and stays
  silent during MSFS active pause; the Turbulence window shows the effect
  actually measured in the simulator.

### Cinematic camera (MSFS 2024)

A Camera button on the left of the toolbar opens a compact control room that
films your aircraft with the MSFS 2024 camera API. An automatic director chooses
the shots for the flight phase: orbit at the stand, a spotter by the runway on
the takeoff roll, a camera waiting at the predicted touchdown point on short
final, fly-bys and chase near the ground, formation flight en route, and the
real control tower of your departure or arrival airport, zooming in as the
aircraft moves away.

You can lock one of the six shots, cut to the next, hold the current shot,
choose a calm, normal or lively pace, pick the shots the director may use, and
replace hard cuts with tracking moves around the aircraft. The Framing section
sets the distance, height and angle of each shot live, with a reset for one shot
or all of them. The camera keeps the field of view of your own MSFS view, so the
picture is never distorted, and one click gives the view back to the pilot. A
tablet on the local network can run the camera too.

### MCDU card

The **MCDU card** tab adapts its pages to the aircraft type: Airbus MCDU,
Boeing CDU, or a generic FMS for other aircraft. It does not offer takeoff
performance values that cannot be automated:

- `FROM/TO`, flight number and alternate;
- Cost Index and cruise level;
- ZFW, ZFWCG, passenger count, block, taxi, trip and reserve fuel;
- runway, SID, transition and transition altitude;
- `VIA/TO` route;
- STAR, transition, approach and VIA;
- QNH, temperature, wind, ILS frequency and final course;
- RADIO or BARO minima and RVR.

### Direct connection to MSFS

NaviXav uses SimConnect to:

- detect the presence of the simulator;
- show a green or red indicator in the top bar;
- track the aircraft position in real time;
- read altitude, height above ground, heading, ground speed and vertical speed;
- distinguish STD from the QNH kept on the altimeter;
- retrieve airports, runways and their edge/centreline lighting, procedures,
  waypoints and radio navigation aids;
- progressively build a local database in `data/navixav.sqlite`.

The **Traffic** button on Map or Taxi controls both display and injection into
MSFS; it is off by default. Sources are VATSIM, IVAO, OpenSky (real ADS-B
traffic) and static traffic. Selectors share the same local setting; the window
also reads changes from the MSFS panel every three seconds.

Changing a setting unrelated to traffic no longer restarts injection or existing
aircraft. Source, model and active static-traffic settings still take effect.
Modules share a timestamped MSFS sample for at most 250 ms; injection takes the
player position and altitude from the same state. An expired sample or failed
connection does not supply an old position as if it were current.

Settings offers **FSLTL Base Models** or **AIG AI Traffic**, one set at a time.
Both installations are detected; FSLTL, AIG and Community paths can be entered
manually. NaviXav reads their `aircraft.cfg` and VMR rules without installing or
modifying the libraries. The FSLTL button opens the [FlyByWire
download](https://flybywiresim.com/downloads/): install **FSLTL Traffic Base
Models**. The AIG button opens the [official
site](https://www.alpha-india.net/): AI Manager installs `aig-aitraffic-oci`;
missing companion packages are reported.

OpenSky searches for real traffic within the configured radius. Anonymous access is refreshed every four minutes to remain within the public daily quota. If OpenSky returns HTTP 429, NaviXav explicitly displays **OpenSky daily quota exhausted** in both interfaces and waits for its retry delay instead of continuously retrying; existing traffic animation remains available until the source recovers. Injection depends on available
models: FSLTL can supply a generic model when the type is unknown; AIG has no
such fallback. A map aircraft is therefore not necessarily injected. NaviXav
blocks or stops its own injection when FSLTL Traffic Injector or AIG Traffic
Controller is detected. After closing that injector, switch Traffic off and on
to restart NaviXav injection; resumption is not automatic.

Settings always expose the traffic radius and maximum aircraft count for every source. Defaults are **40 NM** and **10 aircraft**, adjustable from 1 to 100 NM and from 1 to 200 aircraft. The nearest aircraft are retained first.

**Static traffic** uses only stands already present in the MSFS navigation
cache. A loaded flight and available parking data are required; selecting the
source does not download missing facilities. Nearest stands are filled first.
Map and injection share the cache; an empty result is
retried after three seconds. Static aircraft stay parked: they do not taxi or
take off.

On Map and Taxi, the indicator distinguishes loading, MSFS-confirmed creations,
no injectable traffic, errors and an old status. Its tooltip details selected
and skipped aircraft. Confirmation concerns object creation, not on-screen
visibility or guaranteed smoothness. Aircraft are created in batches; the model
catalogue can be reused for up to a minute during rapid source changes.
Animation uses a separate SimConnect connection targeting 30 updates per second;
Taxi positions are interpolated between reports. Local logs measure the rate and
pauses. Switching off or closing releases connections and removes only objects
created by NaviXav.

Tracking uses individual OpenSky position timestamps when valid: receiving an old report does not make it fresh, and out-of-order positions are ignored. Without a usable individual timestamp, NaviXav retains its conservative local estimate. Hidden Map and Taxi views suspend their traffic reads and drawing; showing them resumes reading and resizing. Flight tracking and MSFS injection remain active.

Periodic position, traffic, VATSIM controller and simulator status reads prevent overlapping requests for the same read and discard responses made obsolete by a context change. On the Taxi view, a temporary error retains the last positions for at most ten seconds after the last successful report, with a warning. A confirmed empty report or disabling traffic clears positions immediately.

On the ground, a stop report cancels prediction and smoothing converges on the reported parking position without retaining momentum. Without a new motion report, prediction slows down and its window is limited to five seconds; transitions remain gradual. Small position variations of an already parked aircraft are filtered. These rules use source positions, without building detection.

The MSFS panel now shows My flight: next waypoint and distance, time remaining, next constraint and TOD, synchronized with the NaviXav window and its language. Flight values are hidden after ten seconds without an update. Traffic shows confirmed, selected and skipped aircraft, loading, errors and stale states; the green dot requires confirmed creations. The return button opens the window for details. Reinstall panel 1.2.1 from Settings, then restart MSFS to load the new files.

MSFS panel 1.2.1 automatically reconnects to NaviXav after an interruption or port change. An unavailable connection is no longer reported as a stopped application. Requests have a real timeout, and display errors no longer stop reconnection. After updating the panel from Settings, restart MSFS to load its new files.

**Install the MSFS panel** copies
only this package into Community; **Remove** deletes it. If installed and
bundled versions differ, Settings offers reinstallation. Buttons remain locked
and animated during the operation. Restart MSFS to reload the package if
necessary. Returning to the window works in windowed or borderless mode;
exclusive fullscreen may retain focus.

The simulator must be running with a flight loaded in order to retrieve new
data. Information already cached remains available offline.

When the detailed SimBrief navlog provides validated coordinates, NaviXav uses
them immediately for the en-route plot and queries MSFS Facilities only for
missing positions. Published procedure links also avoid unnecessary positional
lookups. This shortens the first plan load while preserving route-corridor
checks and the local MSFS cache as a fallback.

### Map

The map includes:

- an OpenStreetMap background;
- optional near-real-time precipitation radar (RainViewer), active SIGMETs and
  departure/arrival METAR wind barbs (aviationweather.gov), drawn directly on
  the map with locally remembered layer switches; these observations are not a
  copy of the weather field loaded in MSFS;
- the SimBrief route drawn with its waypoints;
- distinct colours for the SID, the enroute portion, the STAR and the approach;
- the runways and the selected runway;
- the aircraft position and heading;
- a trail of the movement;
- an automatic follow mode;
- zoom, panning and fitting to the airport or the route;
- the complete track actually flown from departure to arrival;
- a customisable flight-track colour;
- a choice between OpenStreetMap Standard and OpenTopoMap, straight from the map
  bar or from Settings.

The Map and Taxi toolbars group view, display and traffic controls. Buttons provide a 40-pixel-high target, zoom controls stay together and controls adapt to compact windows. Taxi clearance and route actions remain together.

In wide windows, Map and Taxi controls stay below the flight strip while scrolling, using its measured height. Module changes update these measurements before scrolling. In compact windows, the strip and controls scroll normally to preserve map space.

Animation keeps its cadence after a late frame without adding a full extra wait. Nearby aircraft retain priority at 30 Hz; beyond 10 NM updates use 15 Hz, then 5 Hz beyond 40 NM. Settled parked aircraft are no longer recalculated every frame. Ground acceleration is smoothed, heading follows the shortest turn and stops remain immediate. Parking prediction limits remain in place.

### Ground taxiing

The **Taxiing** tab provides a dedicated airport diagram, separate from the
flight map and built only from native MSFS facilities:

- the canvas fills the available area and remains usable in compact windows;
- a dark aviation background with a metric grid and north arrow provides scale
  and orientation without the noise of a road map;
- runways, primary taxiways, stands and the aircraft are visually prioritised;
- named taxiways remain visible even when MSFS classifies them as generic
  `path` segments; only unnamed secondary links and stand access paths are
  hidden by default, and the **Secondary** button reveals them on demand;
- on departure, when the aircraft is on the ground within 180 m of a stand,
  NaviXav automatically proposes a route from that stand to the selected runway;
- the departure entry is the aircraft-accessible junction nearest the selected
  threshold, even when MSFS marks a more distant junction as a hold-short point;
- clicking another stand immediately replaces the proposal; on arrival, the
  destination stand remains a manual choice;
- the route separates travelled and remaining portions and shows only useful
  names, hold-short points, the next manoeuvre and remaining distance;
- every runway crossing confirmed by the MSFS network splits the route at an
  explicit hold-short point; the route is rejected if that instruction cannot be represented;
- after a deviation, the route is recalculated from the aircraft’s real position;
- the live ground speed is shown on the diagram, with a warning as it nears
  the maximum taxi speed and a flashing alarm with an audible beep beyond it;
  the limit tightens for turns, hold-short bars and the arrival stand, and
  never applies on a runway.

SimConnect parking paths are used only to attach stands to the taxi network.
They can never become shortcuts between taxiways, preventing artificial lines
across runways.

### Official national AIS charts

NaviXav queries national authority publications directly, without going through
EUROCONTROL/EAD:

- France: SIA eAIP (`LF`);
- Spain and the Canary Islands: ENAIRE AIP (`LE`, `GC`, `GE`);
- Netherlands: LVNL eAIP (`EH`);
- Sweden: LFV eAIP (`ES`);
- Belgium and Luxembourg: skeyes eAIP (`EB`, `EL`);
- Austria: Austro Control eAIP (`LO`);
- United Kingdom: NATS eAIP (`EG`);
- United States and covered territories: FAA d-TPP.

For these aerodromes, NaviXav can:

- present every departure and arrival PDF in the **Official charts** tab, sorted
  by type;
- open each document inside the interface or separately;
- select by default the SID, STAR or approach matching the current flight;
- automatically find the approach chart matching the selected runway and
  approach type;
- download on demand only the PDFs actually consulted;
- keep the publication in the local AIRAC cache;
- display the official chart in the MCDU card;
- extract SIA ILS CAT I minima when the format is recognised;
- propose the DA, DH and RVR before validation.

Extracted values are never applied silently: they must be validated in the
interface. The **Official overlay** button is offered only for a document with
validated georeferencing. It follows the chart selection: the departure PDF can
only be overlaid on the departure, and the arrival PDF only on the arrival.
This rule is identical for every source.

A country is only added to the automatic list after direct, stable access to
its official PDFs has been validated. A missing source is therefore never
silently replaced by a third-party aggregator.
The skeyes portal may return `HTTP 403` to automated access. In that case,
NaviXav reports the source as unavailable and does not try another provider.

ChartFox is available as an optional source in the same **Charts** tab. Connect
your ChartFox/VATSIM account from **Settings**, then choose ChartFox for the
departure or arrival airport. Authentication uses the system browser and OAuth
2.0 with PKCE; NaviXav never asks for VATSIM credentials and protects the user
token locally with Windows DPAPI. ChartFox documents are retrieved on demand,
are not stored on disk, are for flight simulation only and retain the required
“Chart data powered by ChartFox” attribution. ChartFox overlays remain disabled
until NaviXav is granted the `charts:geos` scope.
When a publication source forbids embedding, NaviXav explains the restriction
and opens the chart through its ChartFox page instead of showing a blank viewer.
If a national connector covers that airport, NaviXav first offers to switch the
card to the official catalogue and keep reading entirely inside the application.

## Requirements

- Windows 10 or Windows 11, 64-bit;
- Microsoft WebView2 Runtime, installed automatically by the installer;
- Microsoft Flight Simulator for data and real-time tracking;
- a SimBrief account with a generated OFP, or a flight plan prepared in
  MSFS (`.PLN`);
- an Internet connection for SimBrief, the map background and the national AIS
  or FAA publications.

The installer includes Python, the libraries, pywebview, NaviXav's standalone
SimConnect connector and the signed Microsoft WebView2 bootstrapper. None of
these tools need to be installed separately. MSFS is not required to consult
data already saved.

SimConnect is never installed or reinstalled into Windows by NaviXav. The
application ships a private copy of the modern DLL in its own folder. If the
machine already has SimConnect, its installation, version and settings are
neither replaced nor modified. This private DLL talks to the MSFS SimConnect
service: only the simulator needs to be installed and running to receive live
data.

### Interface languages

The language is chosen in **Settings**, applies immediately and is remembered on
the computer. NaviXav provides French, English, German, Spanish, Italian,
Portuguese, Dutch and Polish interfaces. Aeronautical abbreviations, procedure
identifiers, METAR and MCDU values deliberately remain in their international
notation.

## Quick installation on Windows

1. Download the `NaviXav-Setup-<version>.exe` file from the latest
   [GitHub Release](https://github.com/xalacaga/NaviXav/releases/latest).
2. Run the installer.
3. Check the prerequisites verification page.
4. Keep or change the proposed folder, then click **Install**.
5. Start NaviXav from the Start menu or the optional desktop shortcut.

The installer checks Microsoft WebView2 and installs it automatically if
missing. Installation is done for the current user and normally does not
require administrator rights.

A portable archive is also available: extract
`NaviXav-<version>-windows-x64-portable.zip`, then run `NaviXav.exe`. On a
machine without WebView2, use the full installer first.

The installer also offers an optional **natural ATC voice** (about 170 MB):
an offline speech engine (Kokoro, with eSpeak NG shipped as a separate program
under its GPL licence) that speaks the radio and interphone messages as whole
sentences. Existing installations can download it from **Settings > Cockpit
audio**; the portable version takes the separate
`NaviXav-<version>-voice-engine.zip` archive, extracted next to `NaviXav.exe`.
Without it, the tower uses recorded phrases.

### From source

```powershell
git clone https://github.com/xalacaga/NaviXav.git
cd NaviXav
.\NaviXav.bat
```

On first launch, the script:

1. looks for Python;
2. creates the `.venv` virtual environment;
3. installs NaviXav and its dependencies;
4. starts the private local service;
5. opens the interface in the NaviXav window.

Subsequent launches reuse the environment already installed.

### Building a distribution

From PowerShell, in the project folder:

```powershell
.\scripts\build_windows.ps1
```

The script:

1. checks 64-bit Windows, Python and the MSFS 2024 SimConnect SDK;
2. installs any missing build tools;
3. downloads the official WebView2 bootstrapper and verifies its Microsoft
   signature;
4. runs the tests excluding live MSFS integration;
5. produces the installer, the portable archive and their SHA-256 checksums in
   `release\`.

The MSFS 2024 SimConnect SDK mentioned in step 1 concerns only the machine that
builds NaviXav. Its current DLL is bundled privately with NaviXav; it is not
installed or registered on user machines. A legacy MSFS 2020 DLL is rejected.

### Distribution files

After a successful build:

| File | Purpose |
|---|---|
| `release\NaviXav-Setup-<version>.exe` | recommended Windows installer |
| `release\NaviXav-<version>-windows-x64-portable.zip` | portable version |
| `release\*.sha256` | checksums of the distributed files |

The `release\` folder is deliberately ignored by Git. The executables are build
artefacts to be published in a GitHub Release, not sources to be versioned.

## Manual installation

From PowerShell, in the project folder:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m navixav.desktop
```

This command opens the NaviXav window. To diagnose the local service without a
window:

```powershell
.\.venv\Scripts\python.exe -m navixav.desktop --no-open
```

The service then remains reachable only at `http://127.0.0.1:8765`.

## Configuration

Day-to-day configuration is done from the **Settings** button in the interface.

### Flight plan source

**Flight plan source** chooses where the plan comes from:

- **SimBrief**: the latest OFP of the account below (default);
- **MSFS flight plan (.PLN)**: the flight loaded in MSFS, or a `.PLN` file
  opened from the toolbar. The SimBrief identifiers are then not required and
  the weather is always taken live.

### SimBrief account

Fill in one of the two fields:

- **SimBrief Pilot ID**: the numeric identifier shown in the SimBrief account
  settings;
- **SimBrief username**: the account alias.

The Pilot ID is recommended. After saving, NaviXav immediately retrieves the
latest available OFP. On every subsequent startup, that last plan is loaded
automatically.

### Available settings

While settings are being saved, the Save button shows an animated indicator and “Saving…”. It stays disabled until the operation finishes to prevent duplicate submissions, then becomes available again, including after errors. The animation respects reduced-motion preferences.

The interface also lets you configure:

- the METAR source;
- the approach preference order;
- the maximum tailwind component;
- the maximum crosswind component;
- the minimum runway length;
- the interface appearance: automatic, light or dark;
- the interface layout: flight-guided, with a phase-aware context strip and
  prepared departure/arrival/approach charts, or classic for an instant return
  to the previous presentation without restarting;
- the MSFS Community folder used to inventory aircraft procedure coverage;
- the maximum taxi speed, the lower limit applied in turns and the audible
  taxi speed alarm;
- the aircraft's RNP capability.

In the installed version, the values are kept in
`%LOCALAPPDATA%\NaviXav\user_settings.json`.

### Aircraft procedures

The **Procedures** module matches the aircraft loaded in MSFS with NaviXav's
local procedure database. It presents normal procedures by flight phase, shows
their progress and identifies items confirmed automatically through SimConnect.
The source note follows the selected interface language. Procedure coverage can
be reviewed from the collapsed **Aircraft procedures** section in Settings.

## First use

1. Generate a flight plan in SimBrief.
2. Start Microsoft Flight Simulator and load a flight.
3. Start NaviXav from the Start menu, or with `NaviXav.bat` in development
   mode.
4. Open **Settings** and save the SimBrief Pilot ID.
5. Wait for the latest OFP to load automatically.
6. Check the **MSFS connected** indicator in the top right.
7. Review the runway, SID, STAR and approach choices.
8. Consult the constraints and the official chart.
9. Validate the minima before copying them into the MCDU.

The **Complete the plan** button retrieves the latest OFP again after
generating or modifying a flight in SimBrief.

## Using the map

- **Map background**: shows or hides the selected open-source map.
- **Base-map picker**: switches straight from the map between OpenStreetMap
  Standard and OpenTopoMap. The choice is saved into the settings.
- **Settings**: offers the same base-map choice and the colour of the complete
  flight track.
- **Official overlay**: appears only for the georeferenced chart of the
  aerodrome currently displayed, and adjusts its opacity.
- **Full route**: frames the entire flight route.
- **Follow**: keeps the aircraft centred.
- **Fit**: frames the selected airport.
- **+ / −**: changes the zoom level.
- **Wheel**: zooms under the pointer.
- **Drag**: pans the map.

The airport buttons make it quick to switch between the departure and the
arrival aerodrome.

## Window and responsive display

### Phone and tablet access on the local network

Enable **Phone and tablet access** in **Settings**, save, then restart NaviXav.
Open the protected address shown on the PC from a phone or tablet connected to
the same Wi-Fi. The mobile interface provides live tracking, the map,
constraints, MCDU data, aircraft data and official charts — including, when the aircraft publishes its FMS, the FMGC check, the read-only MCDU mirror (a second screen for the MCDU on a tablet), the FMGC route on the map and the alternate plan. Settings, shutdown
and updates remain restricted to the PC. If Windows asks, allow NaviXav on
private networks only.

On remote screens below 760 px, the MSFS connection state is reduced to its
coloured status dot so that `MSFS connected` cannot overflow the toolbar. The
translated status label remains available to assistive technologies. The
mobile toolbar also provides its own language selector without exposing the
PC-only settings.

NaviXav adapts its interface automatically when resized:

- above 1100 px, module switching moves into a compact floating rail on the
  upper left, with a clear active marker; the concise **Flight plan** entry opens the
  Departure, Route and Arrival cards as a regular exclusive module, without a
  collapse control, is selected by default, and every choice scrolls directly to its content. The main
  area uses all remaining window width, and an opened official PDF expands
  across the chart grid. Narrower desktop windows retain the horizontal
  selector and mobile screens retain their accessible drawer. When a global
  flight alert adds a second header row, the desktop rail automatically moves
  below it and returns to its higher position after the alert clears;
- above 1100 px, the Departure, Route and Arrival cards can be shown side by
  side;
- below 1100 px, these cards move to a single column;
- below 980 px, the toolbar and map controls take the full available width;
- below 760 px, the tabs become scrollable, buttons are redistributed and
  tables remain readable horizontally;
- below 520 px, statistics and complex panels switch to a column layout.

The map listens for every window size change and recomputes its canvas
immediately. The minimum size of the native window is 720 × 560 pixels.

## Stopping the application

Use the **Quit** button in the top bar. NaviXav shuts the server down cleanly,
closes the window and the SimConnect connection, then releases port `8765`.
Closing the window directly produces the same result.

In `--no-open` diagnostic mode, `Ctrl+C` in the console also performs a normal
shutdown.

## Startup options

The Windows launcher accepts the following options:

```powershell
.\NaviXav.bat --port 9000
.\NaviXav.bat --no-open
```

- `--port` changes the local port;
- `--no-open` starts only the local service, for diagnostics.

The listening address deliberately stays fixed at `127.0.0.1`.

## Additional commands

NaviXav can also be used from PowerShell:

```powershell
# Show the latest SimBrief plan
.\.venv\Scripts\navixav.exe plan

# Generate a text MCDU card
.\.venv\Scripts\navixav.exe plan --mcdu

# Produce JSON output
.\.venv\Scripts\navixav.exe plan --json

# Import airports from MSFS
.\.venv\Scripts\navixav.exe import LFBO LFPO

# Examine the local database
.\.venv\Scripts\navixav.exe navdata

# Show an airport's information
.\.venv\Scripts\navixav.exe airport LFBO --runway 32R
```

## Local data

NaviXav uses the following locations:

| Location | Contents |
|---|---|
| `%LOCALAPPDATA%\NaviXav\user_settings.json` | configuration of the installed version |
| `%LOCALAPPDATA%\NaviXav\navixav.sqlite` | navigation database built from MSFS |
| `%LOCALAPPDATA%\NaviXav\cache\` | cached national AIS and FAA charts |
| `%LOCALAPPDATA%\NaviXav\webview\` | local storage of the WebView2 window |
| `%LOCALAPPDATA%\NaviXav\logs\navixav.log` | log of the installed version |
| `data\` and `.venv\` | development-mode data and environment |

This local data, the secrets and the caches are not meant to be versioned.

The log records startups and shutdowns, errors, slow API calls, SimBrief
retrieval times, MSFS completion times and cache fills. It records neither the
Pilot ID, nor the username, nor the complete route. Its size is capped at 2 MB
with five older versions kept (`navixav.log.1` to `navixav.log.5`).

On first access to an aerodrome or a procedure, the interface warns that the
MSFS cache is being filled and that the operation may take several tens of
seconds. Subsequent accesses reuse the local data.

## Git versioning

The source repository is intended to be hosted at:
`https://github.com/xalacaga/NaviXav.git`.

The `.gitignore` file excludes in particular:

- `.env`, user settings and local databases;
- `.claude/`, `CLAUDE.md`, `.codex/`, `AGENTS.md` and `CODEX.md`;
- Graphify data and `graphify-out/`;
- Python environments, test caches and build outputs;
- `dist\`, `build\` and `release\`.

Claude/Codex memories can therefore be maintained locally without being
published in the Git repository.

### Automatic updates

At startup, NaviXav queries only the latest public Release of the
`xalacaga/NaviXav` repository. If its version is higher than the installed one,
an **Update** button appears in the top bar. Installation starts only after the
user confirms.

The installer is downloaded to `%LOCALAPPDATA%\NaviXav\updates\`, then its
SHA-256 checksum is compared with the one published by GitHub. If the checksum
is missing or different, the file is deleted and never executed. A GitHub or
Internet outage blocks neither startup nor the flight functions.
Before installation, a detached Windows helper waits until the running NaviXav
process has fully closed. It then updates the directory actually in use, restarts
the application and keeps an `.install.log` beside the downloaded installer.

On that first restart, **Version history** opens automatically once to show
what changed; it remains available from the interface afterwards.

The repository is publicly readable. A user can browse the code and download
Releases without a GitHub account, but only authorised collaborators can write
to the repository.

### Version and Release notes

The version follows the semantic format `MAJOR.MINOR.PATCH`. Conventional
commit messages automatically determine the next level:

- `feat:` normally produces a minor version;
- `fix:` produces a patch version;
- `BREAKING CHANGE` or `!:` produces a major version;
- other changes produce a patch version.

Prepare the version and its notes locally:

```powershell
.\scripts\prepare_release.ps1 -Bump auto
```

Publish the installer, the portable archive, their checksums and the notes in a
GitHub Release:

```powershell
.\scripts\publish_release.ps1 -Bump auto
```

The second script requires a clean repository and an authenticated GitHub CLI.
It runs the tests, builds the deliverables, creates the version commit and tag,
pushes `main` and the tag, then creates the GitHub Release. `CHANGELOG.md`
keeps the history and `RELEASE_NOTES.md` contains the current version's notes.

## Troubleshooting

### Port 8765 is already in use

A NaviXav instance is probably still open. Close its window or click **Quit** in
the interface. The executable detects an existing instance; if another
application occupies 8765, it automatically picks a free port between 8766 and
8775.

To identify the process:

```powershell
Get-NetTCPConnection -LocalPort 8765 -State Listen
```

It is also possible to start the application on another port:

```powershell
.\NaviXav.bat --port 9000
```

### The NaviXav window does not open

- run the full installer again so that it checks WebView2;
- make sure Windows and Microsoft Edge WebView2 Runtime are up to date;
- consult `%LOCALAPPDATA%\NaviXav\logs\navixav.log`;
- check that an antivirus is not blocking `NaviXav.exe` or the
  `msedgewebview2.exe` processes.

The portable archive cannot install WebView2 by itself. On a machine that does
not have this component, use `NaviXav-Setup-<version>.exe`.

### The MSFS indicator stays red

- check that the simulator is running;
- load a flight completely;
- wait a few seconds then click the indicator;
- run the installer again if the private copy of `SimConnect.dll` shipped with
  NaviXav has been deleted or quarantined by an antivirus.

### No SimBrief plan is loaded

- check the Pilot ID or username in **Settings**;
- generate an OFP on SimBrief before retrying the retrieval;
- check the Internet connection.

### No MSFS plan is loaded

- load a flight from the MSFS planner, so that `CustomFlight.PLN` exists;
- or open a `.PLN` file saved from MSFS with the toolbar button;
- check that the file names both a departure and a destination airport.

### An official chart is unavailable

- check that the ICAO prefix is covered by SIA, ENAIRE, LVNL, LFV, skeyes,
  Austro Control, NATS or FAA;
- check the Internet connection;
- confirm that the runway and the approach have been determined;
- use manual entry of the minima if extraction is unavailable.

## Current limitations

- the procedure actually cleared may differ from the plan depending on the
  ATIS, the weather and ATC instructions;
- minima depend on the aircraft category, its equipment and operational
  conditions;
- automatic extraction of minima is limited to recognised SIA formats;
- a PDF without validated georeferencing remains readable, but cannot be used
  as an overlay;
- new MSFS data requires the simulator to be reachable.

Always confirm important information before entering it into the simulator.

## Architecture and privacy

- `navixav/desktop.py` manages the native window and the process lifecycle;
- `navixav/web/app.py` provides the FastAPI API bound only to `127.0.0.1`;
- `navixav/web/static/` contains the responsive HTML/CSS/JavaScript interface;
- `navixav/planner/` completes the IFR plan;
- `navixav/navdata/` builds and queries the database derived from MSFS;
- `navixav/live/` handles SimConnect tracking;
- `navixav/sia.py`, `navixav/faa.py` and `navixav/national_aip.py` handle the
  official publications.

The local service never listens on the external network. The SimBrief Pilot ID,
the preferences, the flight summaries and the cached PDFs stay on the machine. Only
the requests needed for SimBrief, OpenStreetMap, the weather and the official
AIS publications leave the computer.

## Development process and AI transparency

NaviXav is developed with substantial assistance from generative AI tools, an
approach sometimes described as **AI-assisted development** or **vibe coding**.
AI is used for tasks including exploring implementation options, generating and
refactoring code, writing tests, translating the interface and maintaining
documentation.

The project is directed and maintained by Xavier BEGUE. The maintainer defines
the product goals, chooses which changes are accepted, reviews their behaviour,
runs the test suite and validates release builds. AI output is treated as a
draft, not as an authority: it can be incomplete or wrong, and issues and code
review from the community are welcome.

Transparency is part of the project rather than a claim that the process is
perfect. The source code, tests and commit history are public so that users and
contributors can inspect the result, report defects and propose improvements.

## Licence

The current NaviXav source is available under the
[PolyForm Noncommercial License 1.0.0](LICENSE). This is a **source-available**
licence, not an open-source licence.

Copyright 2026 Xavier BEGUE (xalacaga)

The licence permits use, modification and redistribution for its defined
noncommercial purposes. Commercial use requires a separate written licence
from the copyright holder. This includes incorporating all or part of the
current code into a paid or revenue-generating application, selling a modified
version, or commercially redistributing it.

See [Commercial licensing](COMMERCIAL_LICENSE.md) for the scope and contact
details. Code contributions require prior agreement because NaviXav uses both
noncommercial and commercial licensing; see [Contributing](CONTRIBUTING.md).

Git releases tagged v1.4.12 and earlier were separately published under Apache
2.0. Existing rights to those releases remain valid. Third-party
components, navigation data, official charts and map backgrounds are not
relicensed: their own terms are detailed in [NOTICE](NOTICE) and
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

## Tests

The reproducible profile used to build the distribution is:

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not live_msfs"
```

Tests marked `live_msfs` query a simulator that is actually running and are
therefore not part of the installer's automatic check.

## Acknowledgements

NaviXav grows from what the people who fly it report. Thanks to
[Cojarop](https://flightsim.to/profile/Cojarop) for suggesting the altitude
and speed constraints shown on the map, and the taxi route dictated by
the controller.
