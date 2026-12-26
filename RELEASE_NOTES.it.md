# NaviXav 2.6.0

Pubblicato il 2026-12-26.

## Novità

- Contratto di licenza PMDG: NaviXav mostra ora il contratto fornito con il tuo aereo PMDG e mostra il CDU PMDG nella scheda MCDU solo dopo la tua accettazione, revocabile nelle impostazioni.

## Correzioni

- Il modulo Scalo mostra ora l'aereo realmente caricato in MSFS, anche se il piano di volo SimBrief è stato preparato per un altro tipo.
- La scheda MCDU presenta ora il sistema dell'aereo realmente caricato in MSFS, CDU Boeing compreso, anziché il tipo del piano di volo SimBrief, e segue un cambio di aereo.
- L'allarme «Regolazione standard non selezionata» non scatta più su aerei come il PMDG 737 il cui altimetro è su STD 1013 hPa senza segnalare il modo STD a MSFS.
- METAR in diretta: con questa impostazione le piste in uso vengono ora scelte in base all'osservazione attuale e non a quella, più vecchia, del piano di volo SimBrief.
- Quando un METAR non riporta il vento (/////KT), il vento della tendenza TEMPO o BECMG non viene più preso per il vento attuale.
- Sicurezza: un sito web aperto nel browser non può più inviare comandi a NaviXav né leggerne le impostazioni.
- Un solo valore non valido nel file delle impostazioni non azzera più tutto, account SimBrief compreso; un file danneggiato viene messo da parte invece di essere sovrascritto.
- NaviXav non scrive più nel proprio database di navigazione ogni tre secondi mentre è in esecuzione.
- Accesso da telefono e tablet: i dispositivi della rete locale possono usare solo un elenco preciso di funzioni; tutto il resto è riservato al PC.
- Traffico iniettato: gli aerei in rullaggio avanzano ora in modo continuo tra due rilevamenti di posizione, invece di fermarsi e poi balzare in avanti.
- Mappa: gli aerei in rullaggio avanzano ora in modo continuo tra due rilevamenti di posizione, invece di bloccarsi e poi balzare, e quelli di VATSIM non vanno più oltre la posizione pubblicata.
- Guida all'uso: le impostazioni della turbolenza, finora assenti, sono ora descritte.

Il programma di installazione è verificato tramite il suo checksum SHA-256 prima di ogni aggiornamento automatico.
