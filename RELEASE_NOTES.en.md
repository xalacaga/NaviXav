# NaviXav 2.6.0

Released on 2026-12-26.

## Added

- PMDG licence agreement: NaviXav now displays the agreement shipped with your PMDG aircraft and only shows the PMDG CDU on the MCDU card once you accept it; acceptance can be withdrawn in the settings.

## Fixed

- The Turnaround module now draws the aircraft actually loaded in MSFS, even when the SimBrief flight plan was prepared for another type.
- The MCDU card now presents the CDU of the aircraft actually loaded in MSFS, a Boeing included, instead of the type of the SimBrief flight plan, and follows a change of aircraft.
- The "Standard setting not selected" alert no longer fires on aircraft such as the PMDG 737 whose altimeter is set to STD 1013 hPa without reporting the STD mode to MSFS.
- Live METAR: with this setting, the runways in use are now chosen from the current observation instead of the older one in the SimBrief flight plan.
- When a METAR reports no wind (/////KT), the wind of its TEMPO or BECMG trend is no longer taken for the current wind.
- Security: a website open in your browser can no longer send commands to NaviXav or read its settings.
- A single invalid value in the settings file no longer resets every setting, SimBrief account included; a damaged file is set aside instead of being overwritten.
- NaviXav no longer writes to its navigation database every three seconds while it is running.
- Phone and tablet access: devices on the local network can now only use an explicit list of functions; everything else stays reserved for the PC.
- Injected traffic: taxiing aircraft now roll continuously between two position reports instead of stopping and then jumping forward.
- Map: taxiing aircraft now move continuously between two position reports instead of freezing and then jumping, and taxiing VATSIM aircraft no longer drift past their reported position.
- User guide: the Turbulence settings, missing until now, are described.

The installer is verified against its SHA-256 checksum before any automatic update.
