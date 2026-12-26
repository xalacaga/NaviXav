"use strict";

// One in-flight request per recurring read; old contexts cannot update the UI.
const activePolls = new Map();
let trafficGeneration = 0;
let groundTrafficExpiry = null;
let groundTrafficStale = false;
let groundTrafficHeld = false;
let panelFlightPublishedAt = -Infinity;

function beginPoll(key, context = () => true) {
  if (activePolls.has(key)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  const poll = {
    current: () => context(),
    async json(url, options = {}) {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (controller.signal.aborted) throw new Error("Polling timeout");
      return data;
    },
    finish() {
      clearTimeout(timer);
      activePolls.delete(key);
    },
  };
  activePolls.set(key, poll);
  return poll;
}

function resetGroundTraffic() {
  clearTimeout(groundTrafficExpiry);
  groundTrafficExpiry = null;
  groundTrafficHeld = false;
  groundTrafficStale = false;
  GROUND.clearTraffic();
  renderGroundTrafficFreshness();
}

function renderGroundTrafficFreshness() {
  const badge = $("ground-traffic-freshness");
  if (!badge) return;
  show(badge, groundTrafficStale && Boolean(latestStatus?.traffic_enabled));
  badge.textContent = groundTrafficStale
    ? t(groundTrafficHeld ? "taxi_traffic_held" : "taxi_traffic_expired") : "";
}

function trafficViewVisible(name) {
  return !document.hidden && Boolean($(`panel-${name}`)?.getClientRects().length);
}

function refreshVisibleTraffic() {
  if (document.hidden) return;
  if (trafficViewVisible("map")) {
    MAP.resize();
    if (latestStatus?.traffic_enabled) void refreshTraffic();
  }
  if (trafficViewVisible("ground")) {
    GROUND.resize();
    if (latestStatus?.traffic_enabled) void refreshGroundTraffic();
  }
}

const $ = (id) => document.getElementById(id);
const t = (key) => window.I18N.t(key);
const displayLocale = () => window.I18N.getLanguage();
const tf = (key, values = {}) => Object.entries(values).reduce(
  (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
  t(key)
);
/* Libellés que le service compose en français, traduits à l'affichage. */
const constraintText = (value) => window.I18N.constraintText(value);
const groundLabel = (value) => window.I18N.groundLabel(value);
const chartCategory = (value) => window.I18N.chartCategory(value);
/* Météo : le service envoie des codes, la mise en mots se fait ici. */
const weatherNote = (note) => window.I18N.weatherNote(note);
const phenomenonLabel = (item) => window.I18N.phenomenonLabel(item);

/**
 * Message d'erreur du service, rendu dans la langue de l'interface.
 *
 * Le service renvoie un code et ses paramètres plutôt qu'une phrase : il ne
 * connaît pas la langue choisie, qui ne vit que dans ce navigateur. Le message
 * français qui accompagne le code sert de repli, pour qu'un code oublié
 * affiche encore quelque chose d'utile plutôt que rien.
 */
function serviceError(detail) {
  if (typeof detail === "string") return detail;
  if (!detail || typeof detail !== "object") return null;
  const key = detail.code ? `err_${detail.code}` : null;
  if (key && window.I18N.has(key)) return tf(key, detail.params || {});
  return detail.message || null;
}

/** Localises explanations produced by the planner while preserving identifiers. */
function plannerText(value) {
  const text = String(value || "");
  if (!text || displayLocale() === "fr") return text;
  const exact = new Map([
    ["piste planifiée par SimBrief", t("reason_runway_simbrief")],
    ["SID donnée par SimBrief et validée en base", t("reason_sid_simbrief_validated")],
    ["STAR donnée par SimBrief et validée en base", t("reason_star_simbrief_validated")],
    ["et confirmée par le vent", t("reason_wind_confirmed")],
    ["point d'entrée de la STAR", t("reason_star_entry")],
    ["enchaîne avec la route", t("reason_star_route")],
    ["RNP requis, avion qualifié", t("reason_rnp_qualified")],
    ["transition la plus proche de la fin de la STAR", t("reason_transition_nearest_star")],
    ["transition imposée", t("reason_transition_forced")],
    ["transition imposée non vérifiée", t("reason_transition_unverified")],
    ["aucun raccord publié : transition à confirmer", t("reason_connection_missing")],
    ["aucun raccord publié : guidage radar à confirmer", t("reason_vectors_unconfirmed")],
    ["entrée unique publiée", t("reason_direct_entry")],
    ["piste imposée", t("source_forced")],
    ["approche imposée", t("source_forced")],
    ["SID imposée", t("source_forced")],
    ["STAR imposée", t("source_forced")],
    ["forcée, non vérifiée", "user-selected, not verified"],
    ["aucune SID en base", "no SID in the database"],
    ["aucune STAR en base", "no STAR in the database"],
    ["aucune approche en base", "no approach in the database"],
    ["transition partant du point de sortie de la STAR", "transition starting at the STAR exit point"],
    ["aucune transition publiée : guidage radar attendu", "no published transition: radar vectors expected"],
    ["première transition publiée, aucun lien avec la STAR", "first published transition, no connection with the STAR"],
    ["première transition publiée, aucun lien avec la route", "first published transition, no connection with the route"],
    ["aucune STAR retenue", "no STAR selected"],
    ["aucune SID retenue", "no SID selected"],
    ["publiée pour une autre piste", "published for another runway"],
    ["transition rejoignant le premier point en route", "transition connecting to the first en-route waypoint"],
    ["transition la plus proche du premier point en route", "transition nearest to the first en-route waypoint"],
    ["transition partant du dernier point en route", "transition starting at the last en-route waypoint"],
    ["transition la plus proche du dernier point en route", "transition nearest to the last en-route waypoint"],
    ["première transition publiée", "first published transition"],
    ["point de sortie de la SID", "SID exit point"],
    ["SID sans point de sortie identifiable", "SID with no identifiable exit point"],
    ["STAR sans point d'entrée", "STAR with no entry point"],
    ["rejoint la route", "connects with the route"],
    ["variante guidage radar (entrée sur repère d'interception)", "radar-vector variant (entry at the intercept fix)"],
    ["vent indisponible : piste la plus longue retenue", "wind unavailable: longest runway selected"],
    ["aucun lien avec le premier point en route", "no connection with the first en-route waypoint"],
    ["aucun lien avec le dernier point en route", "no connection with the last en-route waypoint"],
  ]);
  return text.split(" ; ").map((part) => {
    if (exact.has(part)) return exact.get(part);
    const connection = part.match(/^Raccord (SID|STAR) (.+) → (.+) non vérifié\.$/);
    if (connection) return tf("reason_link_unverified", { kind: connection[1], from: connection[2], to: connection[3] });
    const transition = part.match(/^Transition (.+) non publiée pour (.+)\.$/);
    if (transition) return tf("reason_transition_unpublished", { transition: transition[1], procedure: transition[2] });
    let match = part.match(/^type (.+) selon la préférence$/);
    if (match) return tf("reason_approach_type", { type: match[1] });
    match = part.match(/^(.+) à ([\d,.]+) NM de (.+)$/);
    if (match) return tf("reason_fix_distance", { fix: match[1], distance: match[2], target: match[3] });
    match = part.match(/^(sortie|entrée) sur (.+)$/);
    if (match) return `${match[1] === "sortie" ? "exit" : "entry"} at ${match[2]}`;
    match = part.match(/^aucune (SID|STAR) publiée pour la piste (.+)$/);
    if (match) return `no ${match[1]} published for runway ${match[2]}`;
    match = part.match(/^transition publiée (vers|depuis) (.+)$/);
    if (match) return `published transition ${match[1] === "vers" ? "to" : "from"} ${match[2]}`;
    match = part.match(/^choix serré entre (.+) et (.+)$/);
    if (match) return `close choice between ${match[1]} and ${match[2]}`;
    match = part.match(/^meilleure composante de vent de face \(([+-]?\d+) kt, traversier (\d+) kt\)$/);
    if (match) return `best headwind component (${match[1]} kt, crosswind ${match[2]} kt)`;
    match = part.match(/^écartées faute de qualification RNP : (.+)$/);
    if (match) return `excluded because the aircraft is not RNP-qualified: ${match[1]}`;
    match = part.match(/^configuration préférentielle(?: \((.+)\))?$/);
    if (match) return `preferred configuration${match[1] ? ` (${match[1]})` : ""}`;
    match = part.match(/^piste planifiée par SimBrief( et confirmée par le vent)?$/);
    if (match) return [t("reason_runway_simbrief"), match[1] ? t("reason_wind_confirmed") : ""].filter(Boolean).join(" ");
    return part;
  }).join("; ");
}

function warningText(value) {
  const text = String(value || "");
  if (!text || displayLocale() === "fr") return text;
  const rules = [
    [/^(.+) absent de la base de navigation\.$/, "$1 is missing from the navigation database."],
    [/^Aucune piste de départ déterminable à (.+)\.$/, "No departure runway can be determined at $1."],
    [/^Aucune piste d'arrivée déterminable à (.+)\.$/, "No arrival runway can be determined at $1."],
    [/^Aucune SID publiée pour (.+) dans la base\.$/, "No SID is published for $1 in the database."],
    [/^Aucune STAR publiée pour (.+) dans la base\.$/, "No STAR is published for $1 in the database."],
    [/^Aucune procédure d'approche publiée pour (.+)\.$/, "No approach procedure is published for $1."],
    [/^Aucune STAR n'est publiée pour la piste (.+) ; arrivée directe vers l'approche\.$/, "No STAR is published for runway $1; direct arrival to the approach."],
    [/^Aucune SID n'est publiée pour la piste (.+) ; départ en guidage radar\.$/, "No SID is published for runway $1; radar-vectored departure."],
    [/^La STAR « (.+) » n'est pas publiée pour la piste (.+) : elle mène à l'IAF d'une autre piste\.$/, "STAR “$1” is not published for runway $2: it leads to another runway’s IAF."],
    [/^La SID « (.+) » n'est pas publiée pour la piste (.+) : elle part d'un autre seuil\.$/, "SID “$1” is not published for runway $2: it starts from another threshold."],
    [/^La STAR (.+) se termine sur (.+), qui n'ouvre aucune approche de la piste (.+) : prévoir un guidage radar vers l'axe\.$/, "STAR $1 ends at $2, which starts no approach for runway $3: expect radar vectors to the final course."],
    [/^(SID|STAR) forcée « (.+) » introuvable en base\.$/, "User-selected $1 “$2” was not found in the database."],
    [/^La (SID|STAR) SimBrief « (.+) » n'est pas publiée pour la piste (.+)\.$/, "SimBrief $1 “$2” is not published for runway $3."],
    [/^Aucune approche publiée pour la piste (.+)\.$/, "No approach is published for runway $1."],
    [/^Approche forcée « (.+) » introuvable\.$/, "User-selected approach “$1” was not found."],
    [/^Piste forcée « (.+) » inconnue à (.+)\.$/, "User-selected runway “$1” is unknown at $2."],
    [/^Piste SimBrief « (.+) » inconnue à (.+)\.$/, "SimBrief runway “$1” is unknown at $2."],
    [/^(.+) : la piste (.+) prévue par SimBrief est hors limites \((.+)\)\.$/, "$1: runway $2 planned by SimBrief is outside the configured limits ($3)."],
    [/^METAR indisponible pour (.+) ; repli sur l'OFP SimBrief\.$/, "METAR unavailable for $1; using the SimBrief OFP instead."],
    // Avertissements du briefing météo (weather/briefing.py).
    [/^(.+) en conditions LIFR\.$/, "$1 in LIFR conditions."],
    [/^Météo indisponible pour (.+)\.$/, "Weather unavailable for $1."],
    [/^Aucun METAR pour (.+) : sélection de piste dégradée\.$/, "No METAR for $1: runway selection has reduced confidence."],
    [/^Cycles AIRAC différents : SimBrief (.+) contre navdata locale (.+)\. Une procédure peut avoir changé de nom ou disparu\.$/, "AIRAC cycle mismatch: SimBrief $1 versus local navdata $2. A procedure may have been renamed or removed."],
  ];
  for (const [pattern, replacement] of rules) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  if (text.startsWith("L'avion est déclaré non RNP")) {
    return "The aircraft is declared non-RNP, but this airport does not publish RNP requirements. Check the approach chart.";
  }
  if (text.startsWith("Avion déclaré non RNP")) {
    return text.replace("Avion déclaré non RNP", "Aircraft declared non-RNP")
      .replace("écartée(s)", "excluded").replace("Régler", "Enable").replace("si c'est inexact", "if this is incorrect");
  }
  return plannerText(text);
}

const CONFIDENCE_CLASS = {
  "élevée": "high",
  "modérée": "medium",
  "faible": "low",
  "aucune": "none",
};

const SOURCE_LABEL = {
  simbrief: "SimBrief",
  moteur: "source_computed",
  utilisateur: "source_forced",
};

let currentPlan = null;
let plannerOverrides = {};
let currentChart = null;
let currentIcao = null;
let currentMapRole = null;
let currentTaxiPlan = null;
let currentTaxiGuidance = null;
let automaticTaxiRouteKey = null;
let automaticTaxiRoutePending = false;
// Clairance saisie, telle que le pilote l'a tapée. Elle est renvoyée avec
// chaque position : le service ne garde aucun état de session.
let currentTaxiClearance = "";
let taxiRouteRevision = 0;
let taxiRouteRequestController = null;
let liveTimer = null;
let fmsTimer = null;
// Plan actif du FMS de l'avion, quand il le publie (Fenix). Null sinon.
let latestFms = null;
let latestAircraftPayload = null;
let simulatorTimer = null;
let weatherTimer = null;
// SIGMET en vigueur près de la route, rafraîchis indépendamment des METAR.
let currentSigmets = [];
let sigmetTimer = null;
let sigmetRequest = 0;
let radarTimer = null;
let radarRequest = 0;
let currentRadarFrame = null;
let vatsimTimer = null;
/* Postes en ligne par aérodrome, tels que le serveur les a rapportés. */
let vatsimPositions = {};
let trafficTimer = null;
let groundTrafficTimer = null;
/* Les réglages de trafic ne se commandent pas qu'ici : le panneau de la barre
   d'outils MSFS agit sur le même service. Ce relevé les relit. */
let trafficSettingsTimer = null;
let trafficChangePending = false;
/* Échéance du prochain relevé réseau, et relevé en cours. Le pilote doit
   pouvoir répondre à « c'est figé ou ça va se rafraîchir ? » sans compter. */
/* Indicatif de l'appareil dont la fiche est ouverte. */
let trafficCardCallsign = "";
let weatherRefreshInFlight = false;
let weatherRefreshState = "idle";
let weatherLastUpdatedAt = null;
let activeRoutePointIndex = null;
let latestAircraft = null;
let renderedAircraftTitle = "";
let flightGeometry = [];
let flightRouteTotalNm = 0;
let climbGuidanceState = {
  planKey: "",
  gradientFtPerNm: 450,
  topOfClimbDistanceNm: null,
  levelSinceMs: null,
  levelStartNm: null,
  latchedAltitudeFt: null,
  climbSeen: false,
  recoveredToc: null,
};
let currentFlightTrail = [];
let currentFlightTrailPlanKey = "";
let lastCurrentFlightTrailAt = 0;
let flightLog = [];
let flightRecording = true;
let lastFlightLogAt = 0;
let activeFlightSummary = null;
let previousFlightSummarySample = null;
let lastFlightSummaryAt = 0;
let flightEvents = [];
let flightEventSequence = 0;
let flightEventsPlanKey = "";
let flightEventsRenderKey = "";
const flightEventStates = new Map();
const collapsedFlightEventGroups = new Set();
let dispatchLive = null;
let dispatchLiveRenderedAt = 0;
let replayTimer = null;
let replayActive = false;
let replaySpeed = 1;
let replaySourceLabel = "";
let latestStatus = null;
let currentProcedures = null;
let selectedProcedurePhase = null;
let procedureAircraftKey = "";
const siaRequests = new Map();
const officialAirportRequests = new Map();
const siaOverlayCandidates = new Map();
let siaOverlayKey = null;

const EARTH_RADIUS_M = 6378137;
const LIVE_INTERVAL_MS = 1000;
const FMS_INTERVAL_MS = 4000;
const WEATHER_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const SIGMET_REFRESH_INTERVAL_MS = 10 * 60 * 1000;
// Appel local et bon marché : le service décide lui-même quand relire
// RainViewer. Toutes les deux minutes, l'image nouvelle apparaît vite.
const RADAR_REFRESH_INTERVAL_MS = 2 * 60 * 1000;
// Distance devant l'avion où un SIGMET traversé à son niveau est annoncé.
const SIGMET_LOOKAHEAD_NM = 60;
const SIGMET_LOOKAHEAD_STEP_NM = 5;
// Marge verticale : un SIGMET publié jusqu'au FL340 concerne encore le FL350.
const SIGMET_VERTICAL_MARGIN_FT = 1000;

/* Le réseau demande de ne pas interroger son flux plus d'une fois par quart de
   minute, et le serveur garde déjà sa réponse une minute. Deux minutes ici :
   un contrôleur ne prend ni ne quitte sa position à la seconde près. */
const VATSIM_REFRESH_INTERVAL_MS = 2 * 60 * 1000;

/* Le trafic en route vient du réseau, qui relève ses pilotes toutes les quinze
   secondes : demander plus souvent ne rendrait que la même réponse. */
const TRAFFIC_REFRESH_INTERVAL_MS = 15 * 1000;

/* Le trafic au sol vient du simulateur, où les positions sont exactes. Deux
   secondes suffisent à voir avancer un appareil qui roule, sans énumérer les
   objets des environs à chaque battement du suivi. */
const GROUND_TRAFFIC_INTERVAL_MS = 2000;

/* Le panneau MSFS interroge le service toutes les trois secondes ; la fenêtre
   fait de même pour les réglages de trafic, sans quoi elle continuerait
   d'afficher la source précédente après un changement fait dans le
   simulateur. Le relevé est local et ne coûte rien. */
const TRAFFIC_SETTINGS_INTERVAL_MS = 3000;
const CURRENT_FLIGHT_TRAIL_INTERVAL_MS = 5000;
const CURRENT_FLIGHT_TRAIL_MAX_POINTS = 3600;
const FLIGHT_LOG_INTERVAL_MS = 5000;
const FLIGHT_LOG_MAX_POINTS = 3600;
const FLIGHT_LOG_INDEX_KEY = "navixav-flight-log-index";
const FLIGHT_REPLAY_BASE_MS = 300;
const FLIGHT_SUMMARY_KEY = "navixav-flight-summaries";
const FLIGHT_SUMMARY_INTERVAL_MS = 5000;
const FLIGHT_SUMMARY_MAX_ENTRIES = 2000;
const PROCEDURE_PROGRESS_PREFIX = "navixav-procedure-progress";
// Rangée avec la progression : la phase la plus avancée que le vol ait vue.
const PROCEDURE_REACHED_KEY = "__reached";
/* Chronologie du vol : un changement doit tenir avant d'entrer au journal, et
   le journal conservé avec le résumé reste court pour ne pas saturer le
   stockage local d'un pilote qui garde cent vols. */
const FLIGHT_EVENT_CONFIRM_MS = 800;
const FLIGHT_EVENT_MAX = 200;
const FLIGHT_EVENT_STORED_MAX = 60;
const DISPATCH_LIVE_KEY = "navixav-dispatch-live";
const DISPATCH_LIVE_INTERVAL_MS = 2000;
const DISPATCH_SAMPLE_INTERVAL_S = 5;
const DISPATCH_FLOW_WINDOW_S = 5 * 60;
const DISPATCH_GAP_MS = 15000;
const APP_SESSION_ID = Date.now().toString(36);
const ONBOARDING_KEY = "navixav-onboarded";
const INTERFACE_MODE_KEY = "navixav-interface-mode";
const DEFAULT_TRAIL_COLOR = "#22d3ee";
let interfaceMode = localStorage.getItem(INTERFACE_MODE_KEY) === "classic"
  ? "classic"
  : "guided";

/* ------------------------------------------------------------------ utils */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function show(node, visible) {
  node.classList.toggle("hidden", !visible);
}

/**
 * Mesure les deux en-tetes reels plutot que de supposer une hauteur fixe.
 * La barre d'outils peut se replier selon la largeur, la langue et Windows ;
 * ces variables gardent le bandeau de vol et le module defile sous elle.
 */
function syncStickyLayoutOffsets() {
  const topbar = document.querySelector(".topbar");
  const context = $("flight-context");
  const topbarHeight = Math.ceil(topbar?.getBoundingClientRect().height || 0);
  const contextHeight = (
    interfaceMode === "guided" && context && !context.classList.contains("hidden")
  ) ? Math.ceil(context.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty("--topbar-height", `${topbarHeight}px`);
  document.documentElement.style.setProperty(
    "--flight-context-height",
    `${contextHeight}px`
  );
}

function initialiseStickyLayoutOffsets() {
  const observed = [document.querySelector(".topbar"), $("flight-context")].filter(Boolean);
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(syncStickyLayoutOffsets);
    observed.forEach((node) => observer.observe(node));
  }
  window.addEventListener("resize", syncStickyLayoutOffsets, { passive: true });
  syncStickyLayoutOffsets();
}

/**
 * L'interface classique reste toujours disponible, sans migration de donnees.
 * Le choix est volontairement local : revenir en arriere ne depend ni du
 * service, ni du simulateur, ni d'un redemarrage.
 */
function applyInterfaceMode(mode, persist = true) {
  interfaceMode = mode === "classic" ? "classic" : "guided";
  document.body.dataset.interface = interfaceMode;
  if (persist) localStorage.setItem(INTERFACE_MODE_KEY, interfaceMode);
  if ($("settings-interface")) $("settings-interface").value = interfaceMode;
  syncRouteStripVisibility();
  updateGuidedContext(latestAircraft);
  window.requestAnimationFrame(() => {
    MAP.resize();
    GROUND.resize();
  });
}

function confidenceClass(choice) {
  return CONFIDENCE_CLASS[choice?.confidence] || "none";
}

function needsCheck(choice) {
  return choice?.value && ["modérée", "faible", "aucune"].includes(choice.confidence);
}

/* ----------------------------------------------------------------- status */

/*
 * Le module Escale n'existe que pour qui a GSX Pro : installé d'après le
 * service, ou vu en marche dans le simulateur pendant la session. Sinon
 * l'onglet disparaît, et l'on quitte le module s'il était affiché.
 */
let gsxSeenRunning = false;

function syncTurnaroundAvailability(aircraft = latestAircraft) {
  if (aircraft?.ground_services) gsxSeenRunning = true;
  const available = Boolean(latestStatus?.gsx_installed) || gsxSeenRunning;
  const button = document.querySelector('.tabs button[data-tab="turnaround"]');
  if (!button) return;
  show(button, available);
  if (!available && button.classList.contains("active")) selectTab("terminal");
}

async function loadStatus() {
  const status = await fetch("/api/status").then((r) => r.json());
  latestStatus = status;
  syncTurbulenceFromStatus(status);
  syncTurnaroundAvailability();
  announceTowerEngineOnce(status);

  $("footer-version").textContent = `NaviXav ${status.version}`;
  const msfsPlan = status.plan_source === "msfs";
  $("footer-source").textContent = msfsPlan
    ? `${t("plan_source_msfs_short")} ${status.msfs_plan_file || "—"} · METAR ${status.metar_source}`
    : `SimBrief ${status.simbrief_target} · METAR ${status.metar_source}`;

  // Un seul point d'entrée vers le plan : SimBrief en ligne, ou un fichier
  // .PLN sur ce PC. Le client distant n'a ni l'un ni l'autre.
  show($("simbrief-create"), !msfsPlan && !status.remote_client);
  show($("msfs-plan-open"), msfsPlan && !status.remote_client);

  if (msfsPlan) {
    $("empty-hint").textContent = status.msfs_plan_file
      ? t("empty_hint_msfs")
      : t("no_msfs_plan");
  } else if (!status.simbrief_configured) {
    $("empty-hint").textContent = t("no_simbrief");
  } else {
    $("empty-hint").textContent = t("loading_latest");
  }
  document.body.classList.toggle("remote-client", Boolean(status.remote_client));
  show($("mobile-mode"), Boolean(status.remote_client));
  if ($("settings-lan-url")) {
    $("settings-lan-url").value = status.lan_url || "";
    show($("settings-lan-access"), Boolean(status.lan_url));
  }
  return status;
}

function refreshUpdateButtonText() {
  const button = $("update-install");
  const label = button.querySelector(".toolbar-label");
  const version = button.dataset.version;
  label.textContent = version
    ? `${t("update_available")} ${version}`
    : t("check_update");
  button.title = version ? t("update_title") : t("check_update_title");
  const ready = $("update-ready");
  if (ready) {
    show(ready, Boolean(version));
    ready.title = t("update_title");
    $("update-ready-label").textContent = version ? `${t("update_available")} ${version}` : t("update_available");
  }
  $("toolbar-more")?.classList.toggle("has-update", Boolean(version));
}

async function checkForUpdates(manual = false) {
  const button = $("update-install");
  const label = button.querySelector(".toolbar-label");
  if (manual) {
    button.disabled = true;
    label.textContent = t("checking_update");
  }
  try {
    const response = await fetch("/api/update/check", { cache: "no-store" });
    const update = await response.json();
    if (!response.ok) throw new Error(update.error || t("update_check_failed"));
    if (update.error) throw new Error(update.error);
    if (update.available) {
      button.dataset.version = update.latest_version;
      button.classList.add("available");
      refreshUpdateButtonText();
      if (manual) {
        showBanner(
          "info",
          `${t("update_available")} ${update.latest_version}`,
          [t("update_click_to_install")]
        );
      }
      return;
    }
    delete button.dataset.version;
    button.classList.remove("available");
    refreshUpdateButtonText();
    if (manual) {
      showBanner("info", t("up_to_date"), [t("up_to_date_body")]);
    }
  } catch (error) {
    if (manual) {
      showBanner("error", t("update_check_failed"), [String(error)]);
    }
    // Une coupure réseau ne doit jamais gêner le démarrage ou le vol.
  } finally {
    button.disabled = false;
    refreshUpdateButtonText();
  }
}

async function handleUpdateButton() {
  if ($("update-install").dataset.version) {
    await installAvailableUpdate();
  } else {
    await checkForUpdates(true);
  }
}

async function installAvailableUpdate() {
  const button = $("update-install");
  const label = button.querySelector(".toolbar-label");
  const version = button.dataset.version || "";
  if (!window.confirm(t("update_confirm").replace("{version}", version))) return;
  button.disabled = true;
  label.textContent = t("update_downloading");
  try {
    const response = await fetch("/api/update/install", {
      method: "POST",
      headers: { "X-NaviXav-Update": "install" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("update_failed"));
    localStorage.setItem(
      "navixav-version-history-pending",
      String(payload.version || version)
    );
    label.textContent = t("update_restarting");
    showBanner("info", t("update_ready"), [t("update_restart_body")]);
  } catch (error) {
    button.disabled = false;
    label.textContent = `${t("update_available")} ${version}`;
    showBanner("error", t("update_failed"), [String(error)]);
  }
}

/* ------------------------------------------------------ journal des versions */

/** Journal complet, livré avec l'application et lu sans réseau.
 *
 * Le texte des puces reste celui du dépôt, en anglais : il décrit trente et une
 * versions déjà publiées, qu'aucune traduction ne réécrira. Seuls le cadre et
 * les intitulés de rubrique suivent la langue de l'interface.
 */
function changelogKindLabel(section) {
  const key = `changelog_kind_${section.kind}`;
  const label = t(key);
  return label === key ? (section.title || "") : label;
}

function changelogDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(displayLocale(), {
    year: "numeric", month: "long", day: "numeric",
  });
}

function renderChangelog(data) {
  const body = $("changelog-body");
  body.innerHTML = "";
  const releases = data?.releases || [];
  if (!releases.length) {
    body.append(el("p", "changelog-note", t("changelog_empty")));
    return;
  }
  for (const release of releases) {
    const block = el("section", "changelog-release");
    const head = el("div", "changelog-release-head");
    head.append(el("span", "changelog-version", release.version));
    if (release.date) head.append(el("span", "changelog-date", changelogDate(release.date)));
    // Repérer la version installée évite de chercher où l'on en est.
    if (release.version === data.version) {
      head.append(el("span", "badge changelog-current", t("changelog_installed")));
    }
    block.append(head);
    for (const section of release.sections || []) {
      const label = changelogKindLabel(section);
      if (label) block.append(el("div", `changelog-kind kind-${section.kind}`, label));
      const list = el("ul", "changelog-items");
      for (const item of section.items || []) list.append(el("li", null, item));
      block.append(list);
    }
    body.append(block);
  }
}

async function openChangelog() {
  const dialog = $("changelog-dialog");
  const body = $("changelog-body");
  body.innerHTML = "";
  body.append(el("p", "changelog-note", t("changelog_loading")));
  dialog.showModal();
  try {
    const data = await fetch("/api/changelog", { cache: "no-store" }).then((r) => r.json());
    renderChangelog(data);
  } catch (error) {
    body.innerHTML = "";
    body.append(el("p", "changelog-note", `${t("changelog_failed")} — ${error}`));
  }
}

/*
 * Guide d'utilisation. Les noms de menus ne sont pas recopiés dans le guide :
 * ils viennent des libellés de l'interface, si bien qu'un libellé renommé se
 * retrouve aussitôt dans le texte qui y renvoie.
 */
const GUIDE_TERM_KEYS = {
  toolbar: { import: "complete", settings: "settings", update: "check_update", quit: "quit" },
  modules: {
    terminal: "tab_terminal", map: "tab_map", ground: "tab_ground", procedures: "tab_procedures",
    flight: "tab_flight", constraints: "tab_constraints", dispatch: "tab_dispatch",
    aircraft: "tab_aircraft", sia: "tab_charts", mcdu: "tab_mcdu", weather: "tab_weather",
  },
  settings: {
    general: "settings_section_general", flight: "settings_section_flight",
    audio: "settings_audio_title",
    display: "settings_section_display", traffic: "settings_section_traffic",
    turbulence: "settings_section_turbulence",
    msfs_panel: "settings_section_msfs_panel", connections: "settings_section_connections",
    aircraft_procedures: "aircraft_settings_title", about: "settings_section_about",
    changelog: "changelog_title",
  },
};

/** Remplace chaque {clé} par le libellé de l'interface ; une clé inconnue reste visible. */
function guideFill(text) {
  return String(text).replace(/\{([a-z_]+)\}/g, (match, key) => {
    const label = t(key);
    return label === key ? match : label;
  });
}

function guideTerm(sectionId, itemId, fallback) {
  const key = GUIDE_TERM_KEYS[sectionId]?.[itemId];
  const label = key ? t(key) : key;
  return key && label !== key ? label : guideFill(fallback);
}

function renderGuide() {
  if (typeof GUIDE === "undefined") return;
  const guide = GUIDE.text(window.I18N.getLanguage());
  $("guide-title").textContent = guide.title;
  $("guide-intro").textContent = guide.intro;
  const contents = $("guide-contents");
  const body = $("guide-body");
  contents.innerHTML = "";
  body.innerHTML = "";
  contents.setAttribute("aria-label", guide.contents);
  for (const sectionId of GUIDE.sections) {
    const section = guide.sections[sectionId];
    if (!section) continue;
    const anchor = el("button", "guide-contents-link", section.title);
    anchor.type = "button";
    anchor.addEventListener("click", () => {
      $(`guide-section-${sectionId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    contents.append(anchor);

    const block = el("section", "guide-section");
    block.id = `guide-section-${sectionId}`;
    block.append(el("h3", "guide-section-title", section.title));
    if (section.intro) block.append(el("p", "guide-section-intro", guideFill(section.intro)));
    const list = el("dl", "guide-items");
    for (const [itemId, [term, text]] of Object.entries(section.items)) {
      list.append(el("dt", null, guideTerm(sectionId, itemId, term)));
      list.append(el("dd", null, guideFill(text)));
    }
    block.append(list);
    body.append(block);
  }
}

function openGuide() {
  renderGuide();
  $("guide-body").scrollTop = 0;
  $("guide-dialog").showModal();
}

async function pollSimulatorStatus() {
  const context = () => true;
  const poll = beginPoll("pollSimulatorStatus", context);
  if (!poll) return;
  try {
    const indicator = $("sim-status");
    try {
      const status = await poll.json("/api/simulator", { cache: "no-store" });
      if (!poll.current()) return;
      const paused = Boolean(status.connected && status.paused);
      indicator.classList.toggle("online", Boolean(status.connected) && !paused);
      indicator.classList.toggle("paused", paused);
      indicator.classList.toggle("offline", !status.connected);
      $("sim-status-text").textContent = paused
        ? t("sim_paused")
        : (status.connected ? t("sim_connected") : t("sim_offline"));
      indicator.title = status.connected
        ? (paused
          ? tf("sim_paused_title", { source: status.source || "SimConnect" })
          : tf("sim_connected_title", { source: status.source || "SimConnect" }))
        : (status.reason || t("sim_no_answer"));
    } catch (_error) {
      if (!poll.current()) return;
      indicator.classList.remove("online", "paused");
      indicator.classList.add("offline");
      $("sim-status-text").textContent = t("server_stopped");
    }

  } finally {
    poll.finish();
  }
}

async function shutdownApplication() {
  const button = $("shutdown");
  const label = button.querySelector(".toolbar-label");
  button.disabled = true;
  label.textContent = t("stopping");
  try {
    const response = await fetch("/api/shutdown", { method: "POST" });
    if (!response.ok) throw new Error(t("err_shutdown_refused"));
    clearInterval(simulatorTimer);
    document.body.innerHTML = "";
    const stopped = el("main", "empty");
    stopped.append(el("h2", null, t("stopped_title")), el("p", null, t("stopped_body")));
    document.body.append(stopped);
  } catch (error) {
    button.disabled = false;
    label.textContent = t("quit");
    showBanner("error", t("err_shutdown"), [String(error)]);
  }
}

async function openSimBriefPlanner() {
  const button = $("simbrief-create");
  button.disabled = true;
  try {
    const response = await fetch("/api/simbrief/new", {
      method: "POST",
      headers: { "X-NaviXav-External": "simbrief" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("simbrief_open_failed"));
    showBanner("info", t("simbrief_opened"), [
      t("simbrief_open_step"),
      t("simbrief_return_step"),
    ]);
  } catch (error) {
    showBanner("error", t("simbrief_open_failed"), [String(error)]);
  } finally {
    button.disabled = false;
  }
}

async function openMsfsPlanFile() {
  const button = $("msfs-plan-open");
  button.disabled = true;
  try {
    const response = await fetch("/api/plan/select-file", {
      method: "POST",
      headers: { "X-NaviXav-Plan": "browse" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("msfs_plan_open_failed"));
    if (payload.cancelled) return;
    showBanner("info", t("msfs_plan_selected"), [
      `${payload.selected_file} · ${payload.origin} → ${payload.destination}`,
    ]);
    await buildPlan();
  } catch (error) {
    showBanner("error", t("msfs_plan_open_failed"), [String(error)]);
  } finally {
    button.disabled = false;
  }
}

async function openSupportPage(event) {
  const button = event?.currentTarget || $("support-open");
  button.disabled = true;
  try {
    const response = await fetch("/api/support/open", {
      method: "POST",
      headers: { "X-NaviXav-External": "support" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("support_open_failed"));
  } catch (error) {
    showBanner("error", t("support_open_failed"), [String(error)]);
  } finally {
    button.disabled = false;
  }
}

async function openFsltlDownload() {
  const button = $("settings-fsltl-download");
  button.disabled = true;
  try {
    const response = await fetch("/api/fsltl/download", {
      method: "POST",
      headers: { "X-NaviXav-External": "fsltl" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("fsltl_download_failed"));
  } catch (error) {
    showBanner("error", t("fsltl_download_failed"), [String(error)]);
  } finally {
    button.disabled = false;
  }
}

/**
 * Installe ou retire le paquet du panneau MSFS, jamais sans un geste.
 *
 * Le dossier Community appartient au pilote : NaviXav n'y écrit que sur
 * demande explicite, et n'en retire que le paquet qu'il y a lui-même posé.
 */
let msfsPanelActionPending = false;

async function setMsfsPanel(action) {
  const button = $(
    action === "install" ? "settings-msfs-panel-install" : "settings-msfs-panel-remove"
  );
  if (action === "uninstall" && !confirm(t("msfs_panel_confirm_remove"))) return;
  if (msfsPanelActionPending) return;

  const buttons = [
    $("settings-msfs-panel-install"),
    $("settings-msfs-panel-remove"),
  ];
  const statusLine = $("settings-msfs-panel-status");
  const previousStatus = statusLine?.textContent || "";
  const pendingKey = action === "install"
    ? "msfs_panel_installing"
    : "msfs_panel_removing";

  msfsPanelActionPending = true;
  buttons.forEach((candidate) => { candidate.disabled = true; });
  button.classList.add("is-busy");
  button.setAttribute("aria-busy", "true");
  button.textContent = t(pendingKey);
  if (statusLine) {
    statusLine.textContent = t(pendingKey);
    statusLine.setAttribute("aria-busy", "true");
  }
  try {
    const response = await fetch(`/api/msfs-panel/${action}`, {
      method: "POST",
      headers: { "X-NaviXav-External": "msfs-panel" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("msfs_panel_failed"));
    renderMsfsPanelStatus(payload);
  } catch (error) {
    if (statusLine) statusLine.textContent = previousStatus;
    showBanner("error", t("msfs_panel_failed"), [String(error)]);
  } finally {
    msfsPanelActionPending = false;
    button.classList.remove("is-busy");
    button.removeAttribute("aria-busy");
    $("settings-msfs-panel-install").textContent = t("settings_msfs_panel_install");
    $("settings-msfs-panel-remove").textContent = t("settings_msfs_panel_remove");
    buttons.forEach((candidate) => { candidate.disabled = false; });
    if (statusLine) statusLine.removeAttribute("aria-busy");
  }
}

function renderMsfsPanelStatus(status) {
  const line = $("settings-msfs-panel-status");
  if (!line) return;
  if (!status || !status.available || !status.complete) {
    line.textContent = t("msfs_panel_unavailable");
    show($("settings-msfs-panel-install"), false);
    show($("settings-msfs-panel-remove"), false);
    return;
  }
  // Le paquet installé garde le contenu de la version qui l'a écrit : un
  // panneau plus ancien que celui livré ici n'a pas ses derniers boutons, et
  // le bouton d'installation doit rester offert pour le remplacer.
  const outdated = Boolean(
    status.installed && status.version && status.installed_version !== status.version
  );
  if (outdated) {
    line.textContent = tf("msfs_panel_outdated", {
      installed: status.installed_version || "?",
      version: status.version,
    });
  } else {
    line.textContent = status.installed
      ? tf("msfs_panel_installed", { version: status.installed_version || "?" })
      : t("msfs_panel_not_installed");
  }
  show($("settings-msfs-panel-install"), !status.installed || outdated);
  show($("settings-msfs-panel-remove"), Boolean(status.installed));
}

async function loadMsfsPanelStatus() {
  try {
    const response = await fetch("/api/msfs-panel/status");
    renderMsfsPanelStatus(await response.json());
  } catch {
    renderMsfsPanelStatus(null);
  }
}

async function openAigDownload() {
  const button = $("settings-aig-download");
  button.disabled = true;
  try {
    const response = await fetch("/api/aig/download", {
      method: "POST",
      headers: { "X-NaviXav-External": "aig" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("aig_download_failed"));
  } catch (error) {
    showBanner("error", t("aig_download_failed"), [String(error)]);
  } finally {
    button.disabled = false;
  }
}

/**
 * Aligne le champ couleur et son aperçu sur une teinte valide.
 *
 * Le champ natif refuse toute valeur hors « #rrggbb » et retombe alors sur du
 * noir : la teinte est normalisée avant d'être appliquée, et la ligne d'aperçu
 * reçoit la couleur exacte utilisée pour la trace sur la carte.
 */
function setTrailColorField(value) {
  const colour = /^#[0-9a-f]{6}$/i.test(String(value || ""))
    ? String(value)
    : DEFAULT_TRAIL_COLOR;
  const input = $("settings-trail-color");
  input.value = colour;
  input.closest(".color-field").style.setProperty("--trail-preview", colour);
  $("settings-trail-value").textContent = colour.toUpperCase();
  return colour;
}

function renderAircraftSurvey(report) {
  const covered = report.covered || [];
  const missing = report.missing || [];
  const community = $("settings-aircraft-community").value.trim();
  const photoRevision = Date.now();
  $("aircraft-covered-count").textContent = covered.length;
  $("aircraft-missing-count").textContent = missing.length;
  const renderList = (targetId, items, missingAircraft) => {
    const target = $(targetId);
    target.replaceChildren();
    if (!items.length) {
      target.append(el("p", "aircraft-survey-empty", t("aircraft_none")));
      return;
    }
    for (const aircraft of items) {
      const row = el("div", "aircraft-survey-item");
      const visual = aircraftVisual({
        aircraft: aircraft.icao || "",
        aircraft_name: aircraft.label || "",
      }, null, community, photoRevision, { lazy: true });
      visual.classList.add("aircraft-survey-photo");
      const copy = el("span");
      copy.append(el("strong", "", aircraft.label));
      const detail = missingAircraft
        ? [aircraft.icao, aircraft.has_checklist ? t("aircraft_checklist") : t("aircraft_no_checklist")].filter(Boolean).join(" · ")
        : [aircraft.icao, aircraft.aircraft, t(`aircraft_maturity_${aircraft.maturity}`)].filter(Boolean).join(" · ");
      copy.append(el("small", "", detail));
      row.append(visual, copy);
      if (missingAircraft) {
        const button = el("button", "icon-btn", t("aircraft_scaffold"));
        button.type = "button";
        button.addEventListener("click", () => scaffoldAircraft(aircraft, button));
        row.append(button);
      }
      target.append(row);
    }
  };
  renderList("aircraft-covered-list", covered, false);
  renderList("aircraft-missing-list", missing, true);
  const folders = report.folders || [];
  $("aircraft-survey-status").textContent = folders.length
    ? tf("aircraft_found", { count: report.total || 0 })
    : t("aircraft_folder_not_found");
  $("aircraft-survey-status").className = "aircraft-survey-status";
}

async function loadAircraftSurvey() {
  const status = $("aircraft-survey-status");
  status.textContent = t("aircraft_scanning");
  status.className = "aircraft-survey-status";
  const community = $("settings-aircraft-community").value.trim();
  try {
    const query = community ? `?community=${encodeURIComponent(community)}` : "";
    const response = await fetch(`/api/aircraft/survey${query}`);
    const report = await response.json();
    if (!response.ok) throw new Error(report.detail || t("aircraft_scan_failed"));
    if (!community && report.folders?.length) {
      $("settings-aircraft-community").placeholder = report.folders.join(" · ");
    }
    renderAircraftSurvey(report);
  } catch (error) {
    status.textContent = String(error);
    status.className = "aircraft-survey-status error";
  }
}

async function browseAircraftFolder() {
  const button = $("aircraft-folder-browse");
  button.disabled = true;
  try {
    const response = await fetch("/api/aircraft/select-folder", {
      method: "POST",
      headers: { "X-NaviXav-Aircraft": "browse" },
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.detail || t("aircraft_browse_failed"));
    if (report.cancelled) return;
    $("settings-aircraft-community").value = report.selected_path || "";
    renderAircraftSurvey(report);
  } catch (error) {
    const status = $("aircraft-survey-status");
    status.textContent = String(error);
    status.className = "aircraft-survey-status error";
  } finally {
    button.disabled = false;
  }
}

async function scaffoldAircraft(aircraft, button) {
  button.disabled = true;
  button.textContent = t("aircraft_scaffolding");
  try {
    const response = await fetch("/api/aircraft/scaffold", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-NaviXav-Aircraft": "scaffold",
      },
      body: JSON.stringify({
        label: aircraft.label,
        package: aircraft.package,
        community_path: $("settings-aircraft-community").value.trim(),
      }),
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.detail || t("aircraft_scaffold_failed"));
    renderAircraftSurvey(report);
    $("aircraft-survey-status").textContent = tf("aircraft_scaffolded", {
      label: report.created?.label || aircraft.label,
    });
  } catch (error) {
    const status = $("aircraft-survey-status");
    status.textContent = String(error);
    status.className = "aircraft-survey-status error";
    button.disabled = false;
    button.textContent = t("aircraft_scaffold");
  }
}

async function openSettings() {
  // Le clic d'ouverture sert aussi à préparer l'essai ATC. Le modèle naturel
  // se charge pendant que les réglages s'affichent, pas après « Écouter ».
  prepareTowerTest();
  const message = $("settings-message");
  message.textContent = "";
  message.className = "settings-message";
  try {
    const response = await fetch("/api/settings");
    if (!response.ok) throw new Error(t("err_settings_unavailable"));
    const values = await response.json();
    $("settings-plan-source").value = values.plan_source || "simbrief";
    applyPlanSourceFields($("settings-plan-source").value);
    $("settings-pilot-id").value = values.simbrief_pilot_id || "";
    $("settings-username").value = values.simbrief_username || "";
    $("settings-metar").value = values.metar_source || "simbrief";
    $("settings-approaches").value = (values.approach_preference || []).join(", ");
    $("settings-tailwind").value = values.max_tailwind_kt;
    $("settings-crosswind").value = values.max_crosswind_kt;
    $("settings-runway-length").value = values.min_runway_length_ft;
    $("settings-rnp").checked = Boolean(values.aircraft_rnp_capable);
    $("settings-basemap").value = values.map_basemap || "osm";
    setTrailColorField(values.map_trail_color);
    $("settings-taxi-speed").value = values.taxi_speed_limit_kt;
    $("settings-taxi-turn-speed").value = values.taxi_turn_speed_limit_kt;
    $("settings-taxi-alarm").checked = values.taxi_speed_alarm_sound !== false;
    $("settings-vatsim").checked = Boolean(values.vatsim_enabled);
    $("settings-traffic-source").value = values.traffic_source || "vatsim";
    $("settings-traffic-radius").value = values.traffic_radius_nm ?? 40;
    $("settings-traffic-max-aircraft").value = values.traffic_max_aircraft ?? 10;
    syncTrafficSourceSettings();
    $("settings-aircraft-models").value = values.aircraft_models || "fsltl";
    $("settings-fsltl-path").value = values.fsltl_path || "";
    $("settings-aig-path").value = values.aig_path || "";
    // Les deux jeux sont relevés quel que soit le choix : savoir ce qui est
    // installé aide à choisir, et cacher le jeu non retenu laisserait croire
    // qu'il est absent.
    const sets = latestStatus?.models?.sets || {};
    const fsltl = sets.fsltl || {};
    $("settings-fsltl-status").textContent = fsltl.detected
      ? `FSLTL Base Models ✓ ${tf("fsltl_detected", {
          version: fsltl.version || "?", models: fsltl.models || 0,
        })}`
      : `FSLTL Base Models ✕ ${t("fsltl_not_detected")}`;
    show($("settings-fsltl-download"), !fsltl.detected);
    show($("settings-fsltl-download-help"), !fsltl.detected);
    const aig = sets.aig || {};
    const companions = Array.isArray(aig.companions) ? aig.companions : [];
    $("settings-aig-status").textContent = aig.detected
      ? [
          `AIG AI Traffic ✓ ${tf("aig_detected", {
            version: aig.version || "?", models: aig.models || 0,
          })}`,
          companions.length
            ? tf("aig_companions_missing", { packages: companions.join(", ") })
            : "",
        ].filter(Boolean).join(" · ")
      : `AIG AI Traffic ✕ ${t("aig_not_detected")}`;
    show($("settings-aig-download"), !aig.detected);
    show($("settings-aig-download-help"), !aig.detected);
    $("settings-lan-enabled").checked = Boolean(values.lan_enabled);
    $("settings-aircraft-community").value = values.aircraft_community_path || "";
    show($("settings-lan-access"), Boolean(values.lan_enabled));
    $("settings-lan-url").value = latestStatus?.lan_url || "";
    $("settings-language").value = window.I18N.getLanguage();
    $("settings-theme").value = window.THEME.getPreference();
    $("settings-interface").value = interfaceMode;
    if (!turbulencePendingPatch) {
      turbulenceSettings = {
        enabled: Boolean(values.turbulence_enabled),
        intensity: Number(values.turbulence_intensity_pct) || 100,
      };
    }
    renderTurbulenceControls();
    setTurbulencePopover(false);
    $("settings-dialog").showModal();
    loadMsfsPanelStatus();
    loadAircraftSurvey();
    loadChartFoxStatus();
  } catch (error) {
    showBanner("error", t("err_settings_open"), [String(error)]);
  }
}

function syncTrafficSourceSettings() {
  // La note du trafic réel ne prévient plus d'un refus : elle dit d'où vient
  // ce qui sera injecté, et l'attribution due à OpenSky l'accompagne.
  const source = $("settings-traffic-source").value;
  show($("settings-real-traffic-note"), source === "opensky");
  show($("settings-static-traffic-note"), source === "static");
}

async function saveSettings(event) {
  event.preventDefault();
  const submit = $("settings-submit");
  if (submit.disabled) return;
  submit.disabled = true;
  submit.classList.add("is-busy");
  submit.setAttribute("aria-busy", "true");
  submit.textContent = t("saving");
  const message = $("settings-message");
  message.textContent = t("saving");
  message.className = "settings-message";
  try {
    const payload = {
      plan_source: $("settings-plan-source").value,
      simbrief_pilot_id: $("settings-pilot-id").value.trim(),
      simbrief_username: $("settings-username").value.trim(),
      // Vide : la base NaviXav garde son emplacement par défaut.
      navdata_store: "",
      metar_source: $("settings-metar").value,
      approach_preference: $("settings-approaches").value
        .split(",").map((item) => item.trim()).filter(Boolean),
      max_tailwind_kt: Number($("settings-tailwind").value),
      max_crosswind_kt: Number($("settings-crosswind").value),
      min_runway_length_ft: Number($("settings-runway-length").value),
      aircraft_rnp_capable: $("settings-rnp").checked,
      map_basemap: $("settings-basemap").value,
      map_trail_color: $("settings-trail-color").value,
      taxi_speed_limit_kt: Number($("settings-taxi-speed").value),
      taxi_turn_speed_limit_kt: Number($("settings-taxi-turn-speed").value),
      taxi_speed_alarm_sound: $("settings-taxi-alarm").checked,
      vatsim_enabled: $("settings-vatsim").checked,
      // Le trafic se commande depuis la barre de la carte, et ce seul
      // interrupteur commande aussi l'injection. Sa valeur doit tout de même
      // partir avec les autres, sinon enregistrer les paramètres l'éteindrait
      // sans que personne l'ait demandé.
      traffic_enabled: Boolean(latestStatus?.traffic_enabled),
      traffic_source: $("settings-traffic-source").value,
      traffic_radius_nm: Number($("settings-traffic-radius").value) || 40,
      traffic_max_aircraft: Number($("settings-traffic-max-aircraft").value) || 10,
      aircraft_models: $("settings-aircraft-models").value,
      fsltl_path: $("settings-fsltl-path").value.trim(),
      aig_path: $("settings-aig-path").value.trim(),
      aircraft_community_path: $("settings-aircraft-community").value.trim(),
      lan_enabled: $("settings-lan-enabled").checked,
      // Déjà enregistrés au fil des réglages ; renvoyés pour ne pas les perdre.
      turbulence_enabled: turbulenceSettings.enabled,
      turbulence_intensity_pct: turbulenceSettings.intensity,
    };
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || t("err_save_refused"));
    applyInterfaceMode($("settings-interface").value);
    applyMapPreferences(result);
    applyTaxiSpeedPreferences(result);
    message.textContent = result.lan_restart_required
      ? t("lan_restart_required")
      : t("saved");
    const status = await loadStatus();
    // L'enregistrement est terminé à ce stade. Le recalcul du plan peut
    // prendre plusieurs dizaines de secondes (SimBrief, navdata, météo) :
    // il continue en arrière-plan sans retenir la boîte de dialogue ni donner
    // l'impression que le bouton Enregistrer n'a rien fait.
    setTimeout(() => $("settings-dialog").close(), 500);
    if (status.plan_configured) void buildPlan();
  } catch (error) {
    message.textContent = String(error);
    message.className = "settings-message error";
  } finally {
    submit.disabled = false;
    submit.classList.remove("is-busy");
    submit.setAttribute("aria-busy", "false");
    submit.textContent = t("save");
  }
}

/* ------------------------------------------------- premier lancement */

/**
 * Le premier lancement impose le choix de la langue et la saisie du compte
 * SimBrief. Un client distant (téléphone, tablette) parle à un poste déjà
 * configuré : seule la langue lui est demandée.
 */
function needsOnboarding(status) {
  if (status.remote_client) return !window.I18N.hasLanguage();
  if (localStorage.getItem(ONBOARDING_KEY)) return false;
  return !window.I18N.hasLanguage() || !status.plan_configured;
}

/** Les champs SimBrief ne servent qu'à un plan SimBrief. */
function applyPlanSourceFields(source) {
  const msfs = source === "msfs";
  for (const node of document.querySelectorAll(".settings-simbrief-only")) {
    show(node, !msfs);
  }
  for (const node of document.querySelectorAll(".settings-msfs-only")) {
    show(node, msfs);
  }
}

function welcomeNeedsSimbrief() {
  return welcomeAsksPlanSource() && $("welcome-plan-source").value !== "msfs";
}

function welcomeAsksPlanSource() {
  return !$("welcome-plan-source").closest("label").classList.contains("hidden");
}

function welcomeIdentifiers() {
  return {
    plan_source: $("welcome-plan-source").value,
    simbrief_pilot_id: $("welcome-pilot-id").value.trim(),
    simbrief_username: $("welcome-username").value.trim(),
  };
}

function refreshWelcomeSubmit() {
  const { simbrief_pilot_id, simbrief_username } = welcomeIdentifiers();
  const needsSimbrief = welcomeNeedsSimbrief();
  show($("welcome-simbrief"), needsSimbrief);
  show($("welcome-msfs"), welcomeAsksPlanSource() && !needsSimbrief);
  $("welcome-submit").disabled =
    needsSimbrief && !simbrief_pilot_id && !simbrief_username;
}

function openWelcome(status) {
  const asksPlan = !status.plan_configured && !status.remote_client;
  show($("welcome-plan-source").closest("label"), asksPlan);
  $("welcome-plan-source").value = status.plan_source || "simbrief";
  if (!window.I18N.hasLanguage()) {
    $("welcome-language").value = window.I18N.suggestedLanguage();
  }
  const message = $("welcome-message");
  message.textContent = "";
  message.className = "settings-message";
  refreshWelcomeSubmit();
  $("welcome-dialog").showModal();
  $("welcome-language").focus();
}

function closeWelcome() {
  localStorage.setItem(ONBOARDING_KEY, "1");
  window.I18N.setLanguage($("welcome-language").value);
  $("welcome-dialog").close();
}

async function submitWelcome(event) {
  event.preventDefault();
  const message = $("welcome-message");
  const identifiers = welcomeIdentifiers();
  if (
    welcomeNeedsSimbrief()
    && !identifiers.simbrief_pilot_id
    && !identifiers.simbrief_username
  ) {
    message.textContent = t("welcome_need_id");
    message.className = "settings-message error";
    return;
  }
  if (!welcomeAsksPlanSource()) {
    closeWelcome();
    return;
  }

  const button = $("welcome-submit");
  button.disabled = true;
  message.textContent = t("saving");
  message.className = "settings-message";
  try {
    // L'enregistrement remplace la totalité du fichier utilisateur : les
    // autres réglages sont relus puis renvoyés inchangés.
    const current = await fetch("/api/settings").then((r) => r.json());
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...current, ...identifiers, navdata_store: "" }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || t("err_save_refused"));
    applyMapPreferences(result);
    applyTaxiSpeedPreferences(result);
    closeWelcome();
    await initialiseApplication();
  } catch (error) {
    message.textContent = String(error);
    message.className = "settings-message error";
    button.disabled = false;
  }
}

/* ------------------------------------------------------------------- plan */

async function buildPlan(nextOverride = null) {
  if (latestStatus?.remote_client) {
    await loadCurrentPlan();
    return;
  }

  if (nextOverride) {
    plannerOverrides = { ...plannerOverrides, ...nextOverride };
  } else {
    plannerOverrides = {};
  }

  const button = $("refresh");
  button.disabled = true;
  button.querySelector("span").textContent = t(
    latestStatus?.plan_source === "msfs" ? "loading_plan_msfs" : "loading_plan"
  );
  showBanner("info", t("cache_title"), [t("cache_body")], { busy: true });

  try {
    const response = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...plannerOverrides,
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      showBanner("error", t("err_plan_fetch"), [payload.detail]);
      return;
    }
    currentPlan = payload;
    renderPlan(payload);
  } catch (error) {
    showBanner("error", t("err_network"), [String(error)]);
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = t("complete");
  }
}

async function loadCurrentPlan() {
  const button = $("refresh");
  button.disabled = true;
  button.querySelector("span").textContent = t("loading_current_flight");

  try {
    const response = await fetch("/api/plan/current");
    const payload = await response.json();
    if (!response.ok) {
      if (response.status === 404) {
        showBanner("info", t("mobile_wait_title"), [t("mobile_wait_body")]);
      } else {
        showBanner("error", t("mobile_load_failed"), [payload.detail]);
      }
      return;
    }
    currentPlan = payload;
    renderPlan(payload);
  } catch (error) {
    showBanner("error", t("err_network"), [String(error)]);
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = t("refresh_current_flight");
  }
}

/** Piste d'attente : un avion qui la parcourt, et sa traînée derrière lui. */
function bannerProgress() {
  const track = el("span", "banner-progress");
  track.setAttribute("aria-hidden", "true");
  const plane = el("span", "banner-plane");
  plane.append(planeMark());
  track.append(plane);
  return track;
}

/**
 * Bandeau d'information, et son attente quand il en annonce une.
 *
 * `busy` ajoute une piste animée : la préparation du cache MSFS dure plusieurs
 * dizaines de secondes, et un texte immobile pendant tout ce temps laisse
 * croire que l'application a lâché. La progression reste **indéterminée** — le
 * service ne sait pas combien d'aérodromes il lui reste à lire, et afficher un
 * pourcentage inventé serait pire que ne rien afficher.
 */
function showBanner(kind, title, lines, { busy = false } = {}) {
  const banner = $("banner");
  banner.className = `banner ${kind}${busy ? " is-busy" : ""}`;
  banner.innerHTML = "";
  banner.setAttribute("aria-busy", String(busy));
  const body = el("div", "banner-body");
  body.append(el("strong", null, title));
  const list = el("ul");
  for (const line of lines.filter(Boolean)) list.append(el("li", null, line));
  if (list.childElementCount) body.append(list);
  banner.append(body);
  const dismiss = el("button", "banner-close", "×");
  dismiss.type = "button";
  dismiss.title = t("close");
  dismiss.setAttribute("aria-label", t("close"));
  dismiss.addEventListener("click", hideBanner);
  banner.append(dismiss);
  if (busy) banner.append(bannerProgress());
  show(banner, true);
}

function hideBanner() {
  show($("banner"), false);
}

/* --------------------------------------------------------------- rendering */

function procedureIdentity(data = currentProcedures) {
  const aircraft = data?.aircraft;
  if (!aircraft) return "";
  return `${aircraft.id}:${aircraft.variant || "default"}`;
}

function procedureProgressKey(data = currentProcedures) {
  const flight = currentPlan ? flightSummaryPlanKey(currentPlan) : "no-plan";
  return `${PROCEDURE_PROGRESS_PREFIX}:${flight}:${procedureIdentity(data)}`;
}

function procedureManualProgress(data = currentProcedures) {
  try {
    return JSON.parse(sessionStorage.getItem(procedureProgressKey(data)) || "{}") || {};
  } catch (_error) {
    return {};
  }
}

function saveProcedureManualProgress(progress, data = currentProcedures) {
  sessionStorage.setItem(procedureProgressKey(data), JSON.stringify(progress));
}

function procedureStepKey(phase, step) {
  return `${phase.id}:${step.id}`;
}

/**
 * Retient la phase la plus avancée que le vol ait atteinte.
 *
 * Au parking, frein serré et moteurs coupés satisfont déjà des points de
 * l'après-atterrissage ou de l'arrêt : le panneau annonçait des confirmations
 * pour des phases qui n'avaient pas commencé. La marque avance avec le vol et
 * ne recule jamais ; seule la réinitialisation la ramène au départ.
 */
function markProcedurePhasesReached(data, aircraft) {
  const phases = data?.phases || [];
  if (!phases.length) return;
  const progress = procedureManualProgress(data);
  const stored = Number(progress[PROCEDURE_REACHED_KEY]);
  const previous = Number.isFinite(stored) ? stored : 0;
  const inferred = inferredProcedurePhase(aircraft);
  const detected = inferred
    ? phases.findIndex((phase) => phase.phase === inferred)
    : -1;
  const reached = Math.max(previous, detected);
  if (reached !== previous) {
    progress[PROCEDURE_REACHED_KEY] = reached;
    saveProcedureManualProgress(progress, data);
  }
  // La liste d'une phase se prépare pendant la précédente : celle d'avant
  // décollage se déroule en roulage, la suivante reste donc ouverte.
  phases.forEach((phase, index) => {
    phase.reached = index <= reached + 1;
  });
}

/**
 * Ce que le simulateur dit d'un point, une fois la phase située dans le vol.
 *
 * Une phase que le vol n'a pas atteinte ne confirme rien : sa coche
 * attendrait le moment venu plutôt que l'état du parking.
 */
function procedureStepStatus(phase, step) {
  if (step.mode === "auto" && step.status === "complete" && phase.reached === false) {
    return "pending";
  }
  return step.status;
}

/**
 * Retient les confirmations que SimConnect vient d'accorder.
 *
 * `status` décrit ce que le simulateur voit à l'instant, pas ce qui a été
 * fait : la balise éteinte après l'arrêt, les volets rentrés après le
 * décollage ou le frein de parking relâché faisaient reculer le compteur d'une
 * phase depuis longtemps terminée, et le panneau ramenait le pilote en
 * arrière. Une case obtenue le reste donc jusqu'à la réinitialisation du vol,
 * exactement comme une case cochée à la main.
 */
function latchProcedureProgress(data) {
  const phases = data?.phases || [];
  if (!phases.length) return;
  const progress = procedureManualProgress(data);
  let changed = false;
  for (const phase of phases) {
    for (const step of phase.steps || []) {
      if (step.mode !== "auto" || procedureStepStatus(phase, step) !== "complete") continue;
      const key = procedureStepKey(phase, step);
      if (progress[key] === true) continue;
      progress[key] = true;
      changed = true;
    }
  }
  if (changed) saveProcedureManualProgress(progress, data);
}

function procedureStepComplete(phase, step, progress) {
  // Un rappel n'est pas une confirmation. Le cocher d'office affichait
  // « atterrissage terminé » avant même la mise en route.
  if (step.mode === "info") return false;
  // Une confirmation acquise ne se reprend pas : seule la réinitialisation du
  // vol efface la progression.
  if (progress[procedureStepKey(phase, step)] === true) return true;
  return step.mode === "auto" && procedureStepStatus(phase, step) === "complete";
}

function procedurePhaseStats(phase, progress) {
  const required = phase.steps.filter((step) => step.mode !== "info");
  const complete = required.filter((step) => procedureStepComplete(phase, step, progress));
  // Une phase qui ne contient que des rappels n'a rien a confirmer : elle
  // n'est jamais « terminee », sinon elle s'afficherait acquise des l'ouverture.
  return {
    complete: complete.length,
    total: required.length,
    informational: required.length === 0,
    done: required.length > 0 && complete.length === required.length,
  };
}

function inferredProcedurePhase(aircraft) {
  if (!aircraft) return null;
  const speed = Number(aircraft.ground_speed_kt || 0);
  const agl = finiteOr(aircraft.height_above_ground_ft);
  const key = detectFlightPhaseKey(aircraft, projectAircraftOnFlightPath(aircraft));
  if (key === "phase_takeoff") return "takeoff";
  if (key === "phase_taxi_in") return "after_landing";
  if (key === "phase_landing") return "landing";
  if (key === "phase_approach") return "approach";
  if (key === "phase_descent") return "descent";
  if (key === "phase_cruise") return "cruise";
  if (key === "phase_climb") return agl !== null && agl < 1500 ? "after_takeoff" : "climb";
  if (aircraft.on_ground && speed >= 5) return "taxi";
  return null;
}

function procedureNote(note) {
  if (!note || typeof note !== "object") return "";
  const language = window.I18N.getLanguage();
  return note[language] || note.en || note.fr || "";
}

function procedureSourceText(value) {
  const source = String(value || "");
  const family = source.match(
    /^Procédures normales de la famille (.+?), représentation normalisée\. Aucune SOP compagnie, aucun extrait de FCOM\.$/
  );
  if (family) return tf("procedure_source_family", { family: family[1] });
  const manual = source.match(
    /^(.+?), section 4 — procédures normales, représentation normalisée\.$/
  );
  if (manual) return tf("procedure_source_manual", { manual: manual[1] });
  return source;
}

const PROCEDURE_PHASE_ICON_PATHS = {
  before_start: "M12 2v7m-4.7-4.4A8 8 0 1 0 16.7 4.6",
  start: "M12 4a8 8 0 1 0 7.4 5M18 3v6h-6M12 8v4l3 2",
  after_start: "M4 12l5 5L20 6M4 4h7M4 20h16",
  taxi: "M3 19h3c4 0 4-14 9-14h6M17 2l4 3-4 3M10 19h11",
  before_takeoff: "M4 3v18M8 3v18M13 5h8M13 9h8M13 13h8M13 17h8",
  takeoff: "M3 20h18M5 17 19 5M10 13l-5-1M15 9l1 5",
  after_takeoff: "M4 18 18 4M12 4h6v6M4 21h16",
  climb: "M4 18l6-6 4 3 6-8M15 7h5v5",
  cruise: "M3 12h18M8 8l-4 4 4 4M16 8l4 4-4 4",
  descent: "M4 6l6 6 4-3 6 8M15 17h5v-5",
  approach: "M3 4l7 16M21 4l-7 16M7 12h10M5 17h14",
  landing: "M3 20h18M5 5l14 12M10 10l-5 1M15 14l1-5",
  after_landing: "M3 4v7c0 5 4 9 9 9h9M17 17l4 3-4 3M8 4v7",
  shutdown: "M12 2v9M7 5.5a8 8 0 1 0 10 0",
};

function procedurePhaseMark(phase) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PROCEDURE_PHASE_ICON_PATHS[phase] || PROCEDURE_PHASE_ICON_PATHS.cruise);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.7");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

function renderProcedurePanel(data = currentProcedures, aircraft = latestAircraft) {
  const panel = $("panel-procedures");
  panel.replaceChildren();
  if (!data?.available) {
    const empty = el("div", "procedure-empty");
    empty.append(el("div", "procedure-empty-icon", "✓"));
    empty.append(el("h2", null, t("procedure_unavailable_title")));
    empty.append(el("p", null, t(
      data?.reason === "procedures_unavailable"
        ? "procedure_unavailable_body"
        : "procedure_aircraft_uncovered"
    )));
    panel.append(empty);
    return;
  }

  const identity = procedureIdentity(data);
  if (identity !== procedureAircraftKey) {
    procedureAircraftKey = identity;
    selectedProcedurePhase = null;
  }
  const progress = procedureManualProgress(data);
  const phases = data.phases || [];
  if (!selectedProcedurePhase || !phases.some((phase) => phase.id === selectedProcedurePhase)) {
    selectedProcedurePhase = (
      phases.find((phase) => !procedurePhaseStats(phase, progress).done) || phases[0]
    )?.id || null;
  }
  const inferred = inferredProcedurePhase(aircraft);
  const header = el("header", "procedure-header");
  const heading = el("div", "procedure-aircraft");
  const aircraftMark = el("span", "procedure-aircraft-mark");
  aircraftMark.append(planeMark());
  const aircraftCopy = el("div", "procedure-aircraft-copy");
  aircraftCopy.append(el("div", "card-kicker", t("procedure_kicker")));
  aircraftCopy.append(el("h2", null, data.aircraft.model || data.aircraft.family));
  const variant = [data.aircraft.manufacturer, data.aircraft.variant_label].filter(Boolean).join(" · ");
  if (variant) aircraftCopy.append(el("p", null, variant));
  heading.append(aircraftMark, aircraftCopy);
  header.append(heading);
  const badges = el("div", "procedure-badges");
  badges.append(el(
    "span",
    `procedure-badge maturity-${data.aircraft.maturity}`,
    t(`procedure_maturity_${data.aircraft.maturity}`)
  ));
  badges.append(el(
    "span",
    `procedure-badge ${aircraft ? "is-live" : ""}`,
    aircraft ? t("procedure_live") : t("procedure_offline")
  ));
  header.append(badges);
  panel.append(header);

  const flow = el("nav", "procedure-flow");
  flow.setAttribute("aria-label", t("procedure_phase_flow"));
  phases.forEach((phase, index) => {
    const stats = procedurePhaseStats(phase, progress);
    const button = el("button", "procedure-phase");
    button.type = "button";
    button.title = t(`procedure_phase_${phase.phase}`);
    button.classList.toggle("active", phase.id === selectedProcedurePhase);
    button.classList.toggle("done", stats.done);
    button.classList.toggle("detected", phase.phase === inferred);
    button.setAttribute(
      "aria-current",
      phase.id === selectedProcedurePhase ? "step" : "false"
    );
    if (phase.phase === inferred) button.dataset.liveLabel = t("live");
    const phaseMark = el("span", "procedure-phase-mark");
    phaseMark.append(procedurePhaseMark(phase.phase));
    const phaseCopy = el("span", "procedure-phase-copy");
    phaseCopy.append(el("strong", null, t(`procedure_phase_${phase.phase}`)));
    phaseCopy.append(el(
      "small",
      null,
      stats.informational ? t("procedure_info_only") : `${stats.complete}/${stats.total}`
    ));
    button.append(phaseMark, phaseCopy);
    button.append(el("span", "procedure-phase-index", stats.done ? "✓" : String(index + 1)));
    button.addEventListener("click", () => {
      selectedProcedurePhase = phase.id;
      renderProcedurePanel(currentProcedures, latestAircraft);
    });
    flow.append(button);
  });
  panel.append(flow);

  const phase = phases.find((item) => item.id === selectedProcedurePhase) || phases[0];
  if (!phase) return;
  const stats = procedurePhaseStats(phase, progress);
  const workspace = el("section", "procedure-workspace");
  const phaseHead = el("div", "procedure-workspace-head");
  const phaseTitle = el("div", "procedure-workspace-title");
  const workspaceMark = el("span", "procedure-workspace-mark");
  workspaceMark.append(procedurePhaseMark(phase.phase));
  const phaseTitleCopy = el("div");
  phaseTitleCopy.append(el("div", "card-kicker", t(`procedure_phase_${phase.phase}`)));
  phaseTitleCopy.append(el("h3", null, phase.title));
  phaseTitle.append(workspaceMark, phaseTitleCopy);
  phaseHead.append(phaseTitle);
  const phaseProgress = el("div", "procedure-progress-copy");
  phaseProgress.append(el(
    "strong",
    null,
    stats.informational ? t("procedure_nothing_to_confirm") : tf("procedure_progress", stats)
  ));
  const meter = el("span", "procedure-progress-meter");
  const fill = el("i");
  fill.style.width = `${stats.total ? (stats.complete / stats.total) * 100 : 0}%`;
  meter.append(fill);
  phaseProgress.append(meter);
  phaseHead.append(phaseProgress);
  workspace.append(phaseHead);

  const list = el("div", "procedure-checklist");
  let previousGroup = "";
  for (const step of phase.steps) {
    const group = String(step.group || "");
    if (group && group !== previousGroup) {
      list.append(el("div", "procedure-group", group.replaceAll("_", " ").toUpperCase()));
    }
    previousGroup = group;
    const key = procedureStepKey(phase, step);
    const complete = procedureStepComplete(phase, step, progress);
    const status = procedureStepStatus(phase, step);
    const canConfirm = step.mode === "manual" || status === "unknown";
    const row = el("button", `procedure-step mode-${step.mode}`);
    row.type = "button";
    row.classList.toggle("complete", complete);
    row.classList.toggle("unknown", status === "unknown" && !complete);
    row.classList.toggle("pending", status === "pending" && !complete);
    row.disabled = !canConfirm;
    row.setAttribute("aria-pressed", String(complete));
    row.append(el("span", "procedure-check", complete ? "✓" : step.mode === "info" ? "i" : ""));
    const text = el("span", "procedure-step-copy");
    text.append(el("strong", "procedure-challenge", step.title));
    text.append(el("span", "procedure-leader"));
    text.append(el("span", "procedure-expected", step.expected || ""));
    const note = procedureNote(step.note);
    if (note) text.append(el("small", "procedure-note", note));
    row.append(text);
    // Annoncer « Confirmé · SimConnect » sur un point que le simulateur ne
    // voit plus serait un mensonge : la case tient, l'étiquette dit d'où elle
    // vient.
    const state = step.mode === "auto"
      ? status === "complete" ? "procedure_confirmed_auto"
        : complete ? "procedure_confirmed_earlier"
          : status === "unknown" ? "procedure_confirm_manual"
            : "procedure_waiting_sim"
      : `procedure_mode_${step.mode}`;
    row.append(el("span", "procedure-step-mode", t(state)));
    if (canConfirm) {
      row.addEventListener("click", () => {
        progress[key] = !complete;
        saveProcedureManualProgress(progress);
        renderProcedurePanel(currentProcedures, latestAircraft);
      });
    }
    list.append(row);
  }
  workspace.append(list);

  const actions = el("footer", "procedure-actions");
  const reset = el("button", "icon-btn", t("procedure_reset"));
  reset.type = "button";
  reset.addEventListener("click", () => {
    sessionStorage.removeItem(procedureProgressKey());
    selectedProcedurePhase = phases[0]?.id || null;
    renderProcedurePanel(currentProcedures, latestAircraft);
  });
  actions.append(reset);
  const nextIndex = phases.indexOf(phase) + 1;
  if (nextIndex < phases.length) {
    const next = el("button", "btn-primary", `${t("procedure_next")} →`);
    next.type = "button";
    next.addEventListener("click", () => {
      selectedProcedurePhase = phases[nextIndex].id;
      renderProcedurePanel(currentProcedures, latestAircraft);
    });
    actions.append(next);
  }
  workspace.append(actions);
  panel.append(workspace);
  if (data.source) {
    panel.append(el(
      "p",
      "procedure-source",
      `${t("procedure_source")} · ${procedureSourceText(data.source)}`
    ));
  }
}

function updateProcedures(data, aircraft = latestAircraft) {
  currentProcedures = data || { available: false, reason: "aircraft_not_covered", phases: [] };
  // Avant l'affichage : c'est l'arrivée d'un état frais qui fait foi, et lui
  // seul peut ajouter une confirmation.
  markProcedurePhasesReached(currentProcedures, aircraft);
  latchProcedureProgress(currentProcedures);
  renderProcedurePanel(currentProcedures, aircraft);
}

async function loadProceduresForPlan(plan = currentPlan) {
  const title = plan?.aircraft_name || plan?.aircraft || "";
  try {
    const response = await fetch(`/api/aircraft/procedures?title=${encodeURIComponent(title)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || t("procedure_load_failed"));
    updateProcedures(data, latestAircraft);
  } catch (_error) {
    updateProcedures({ available: false, reason: "procedures_unavailable", phases: [] });
  }
}

function renderPlan(plan) {
  siaOverlayCandidates.clear();
  clearSiaMapOverlay();
  hideBanner();
  show($("empty"), false);
  for (const id of ["tabs", "module-menu-toggle"]) show($(id), true);
  syncRouteStripVisibility();

  // La progression du bandeau doit utiliser la route opérationnelle complète,
  // y compris les points de SID, STAR et d'approche.
  flightGeometry = buildFlightGeometry(plan);
  flightRouteTotalNm = routeLengthNm(flightGeometry);
  // Un changement de langue ou un rechargement du même OFP ne doit pas faire
  // oublier le TOC figé : l'état de montée n'est remis à zéro qu'avec un
  // nouveau plan.
  const climbPlanKey = flightSummaryPlanKey(plan);
  if (climbGuidanceState.planKey !== climbPlanKey) {
    climbGuidanceState = {
      planKey: climbPlanKey,
      gradientFtPerNm: 450,
      topOfClimbDistanceNm: null,
      levelSinceMs: null,
      levelStartNm: null,
      latchedAltitudeFt: null,
      climbSeen: false,
      recoveredToc: recoverTopOfClimbFromStoredLog(plan),
    };
  }
  renderStrip(plan);
  renderTerminal(plan);
  renderConstraints(plan);
  renderFlightPanel(plan);
  renderDispatch(plan);
  renderAircraft(plan, latestAircraft);
  loadProceduresForPlan(plan);
  renderOfficialCharts(plan);
  renderMcdu(plan);
  renderWeather(plan);
  syncWeatherStations(plan);
  renderMapBar(plan);
  startLiveLoop();
  startWeatherLoop();
  startSigmetLoop();
  startTurbulenceLoop();
  startRadarLoop();
  startVatsimLoop();
  startTrafficLoop();

  if (plan.warnings?.length) {
    showBanner("warn", t("warnings"), plan.warnings.map(warningText));
  }
  selectTab(document.querySelector(".tabs button.active")?.dataset.tab || "constraints");
  updateGuidedContext(latestAircraft);
}

function renderStrip(plan) {
  const strip = $("strip");
  strip.innerHTML = "";
  strip.setAttribute("aria-label", t("route_title"));
  activeRoutePointIndex = null;

  const chip = (label, value, kind, routeIndex = null, routeStage = null) => {
    const fragment = document.createDocumentFragment();
    if (strip.childElementCount) fragment.append(el("span", "strip-sep"));
    const node = el("span", `chip ${kind}`);
    if (routeIndex !== null && routeIndex !== undefined) {
      node.dataset.routeIndex = String(routeIndex);
    }
    if (routeStage) node.dataset.routeStage = routeStage;
    if (label) node.append(el("small", null, label));
    node.append(document.createTextNode(value));
    fragment.append(node);
    return fragment;
  };

  const dep = plan.departure;
  const arr = plan.arrival;
  const geometryIndex = (ident, startAt = 0, fromEnd = false) => {
    if (!ident) return -1;
    if (fromEnd) {
      return flightGeometry.findLastIndex((point) => point.ident === ident);
    }
    return flightGeometry.findIndex(
      (point, index) => index >= startAt && point.ident === ident
    );
  };
  let geometryCursor = 1;
  const displayedFixes = new Set();
  const appendProcedureFixes = (points, excluded = []) => {
    const excludedFixes = new Set(excluded.filter(Boolean));
    for (const point of points || []) {
      const ident = point?.ident;
      if (!ident || displayedFixes.has(ident) || excludedFixes.has(ident)) continue;
      const index = geometryIndex(ident, geometryCursor);
      if (index < 0) continue;
      geometryCursor = index + 1;
      displayedFixes.add(ident);
      strip.append(chip(null, ident, "wpt", index));
    }
  };

  if (dep) {
    const originIndex = geometryIndex(dep.icao);
    strip.append(chip(null, dep.icao, "apt", originIndex));
    displayedFixes.add(dep.icao);
    if (dep.runway?.value) strip.append(chip("rwy", dep.runway.value, "proc"));
    if (dep.sid.value) strip.append(chip("sid", dep.sid.value, "proc", null, "sid"));
    appendProcedureFixes(
      dep.sid_path,
      [dep.icao, dep.sid_transition.value]
    );
    if (dep.sid_transition.value) {
      const index = geometryIndex(dep.sid_transition.value, geometryCursor);
      if (index >= 0) geometryCursor = index + 1;
      strip.append(chip(
        "trans",
        dep.sid_transition.value,
        "wpt",
        index >= 0 ? index : null
      ));
      displayedFixes.add(dep.sid_transition.value);
    }
  }
  for (const fix of plan.enroute.waypoints || []) {
    const index = geometryIndex(fix, geometryCursor);
    if (index >= 0) geometryCursor = index + 1;
    strip.append(chip(null, fix, "wpt", index >= 0 ? index : null));
    displayedFixes.add(fix);
  }
  if (arr) {
    if (arr.star_transition.value) {
      const index = geometryIndex(arr.star_transition.value, geometryCursor);
      if (index >= 0) geometryCursor = index + 1;
      strip.append(chip(
        "trans",
        arr.star_transition.value,
        "wpt",
        index >= 0 ? index : null
      ));
      displayedFixes.add(arr.star_transition.value);
    }
    if (arr.star.value) strip.append(chip("star", arr.star.value, "proc", null, "star"));
    appendProcedureFixes(
      arr.star_path,
      [arr.star_transition.value, arr.approach_transition.value, arr.icao]
    );
    if (arr.approach_transition.value) {
      const index = geometryIndex(arr.approach_transition.value, geometryCursor);
      if (index >= 0) geometryCursor = index + 1;
      strip.append(chip(
        "via",
        arr.approach_transition.value,
        "wpt",
        index >= 0 ? index : null
      ));
      displayedFixes.add(arr.approach_transition.value);
    }
    if (arr.approach.value) {
      strip.append(chip("appr", arr.approach.value, "proc", null, "approach"));
    }
    appendProcedureFixes(
      arr.approach_path,
      [arr.approach_transition.value, arr.icao]
    );
    if (arr.runway?.value) strip.append(chip("rwy", arr.runway.value, "proc"));
    const destinationIndex = geometryIndex(arr.icao, 0, true);
    strip.append(chip(
      null,
      arr.icao,
      "apt",
      destinationIndex >= 0 ? destinationIndex : null
    ));
  }
  window.requestAnimationFrame(updateStripOverflowState);
}

function updateStripOverflowState() {
  const strip = $("strip");
  const maximum = Math.max(0, strip.scrollWidth - strip.clientWidth);
  strip.classList.toggle("can-scroll", maximum > 2);
  strip.classList.toggle("at-start", strip.scrollLeft <= 2);
  strip.classList.toggle("at-end", strip.scrollLeft >= maximum - 2);
}

function initialiseStripScrolling() {
  const strip = $("strip");
  let pointerId = null;
  let pointerX = 0;
  let scrollStart = 0;

  strip.addEventListener("scroll", updateStripOverflowState, { passive: true });
  strip.addEventListener("wheel", (event) => {
    if (!strip.classList.contains("can-scroll")) return;
    const movement = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.deltaY;
    if (!movement) return;
    const before = strip.scrollLeft;
    const maximum = strip.scrollWidth - strip.clientWidth;
    strip.scrollLeft = Math.max(0, Math.min(maximum, before + movement));
    if (strip.scrollLeft === before) return;
    event.preventDefault();
  }, { passive: false });
  strip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !strip.classList.contains("can-scroll")) return;
    pointerId = event.pointerId;
    pointerX = event.clientX;
    scrollStart = strip.scrollLeft;
    strip.classList.add("is-dragging");
    strip.setPointerCapture(pointerId);
  });
  strip.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointerId) return;
    strip.scrollLeft = scrollStart - (event.clientX - pointerX);
  });
  const finishDrag = (event) => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    strip.classList.remove("is-dragging");
  };
  strip.addEventListener("pointerup", finishDrag);
  strip.addEventListener("pointercancel", finishDrag);
  strip.addEventListener("keydown", (event) => {
    if (!strip.classList.contains("can-scroll")) return;
    const distance = Math.max(160, strip.clientWidth * 0.45);
    if (event.key === "ArrowLeft") strip.scrollBy({ left: -distance, behavior: "smooth" });
    else if (event.key === "ArrowRight") strip.scrollBy({ left: distance, behavior: "smooth" });
    else if (event.key === "Home") strip.scrollTo({ left: 0, behavior: "smooth" });
    else if (event.key === "End") strip.scrollTo({ left: strip.scrollWidth, behavior: "smooth" });
    else return;
    event.preventDefault();
  });
  new ResizeObserver(updateStripOverflowState).observe(strip);
}

function routePointForAircraft(aircraft) {
  const route = flightGeometry;
  if (!aircraft || !route.length) return null;

  const latitude = Number(aircraft.latitude);
  const longitude = Number(aircraft.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const scaleX = EARTH_RADIUS_M * Math.cos(latitude * Math.PI / 180);
  const scaleY = EARTH_RADIUS_M;
  const relative = (point) => ({
    x: (Number(point.lon) - longitude) * Math.PI / 180 * scaleX,
    y: (Number(point.lat) - latitude) * Math.PI / 180 * scaleY,
  });

  let nearestPoint = { index: 0, distanceSquared: Infinity };
  route.forEach((point, index) => {
    const projected = relative(point);
    const distanceSquared = projected.x ** 2 + projected.y ** 2;
    if (distanceSquared < nearestPoint.distanceSquared) {
      nearestPoint = { index, distanceSquared };
    }
  });
  if (aircraft.on_ground && nearestPoint.distanceSquared <= 10_000 ** 2) {
    return nearestPoint.index;
  }
  if (route.length === 1) return 0;

  let nearestSegment = { index: 0, distanceSquared: Infinity };
  for (let index = 0; index < route.length - 1; index += 1) {
    const start = relative(route[index]);
    const end = relative(route[index + 1]);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx ** 2 + dy ** 2;
    const progress = lengthSquared
      ? Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared))
      : 0;
    const x = start.x + progress * dx;
    const y = start.y + progress * dy;
    const distanceSquared = x ** 2 + y ** 2;
    if (distanceSquared < nearestSegment.distanceSquared) {
      nearestSegment = { index, distanceSquared };
    }
  }
  if (nearestSegment.distanceSquared > (50 * 1852) ** 2) return null;
  return Math.min(nearestSegment.index + 1, route.length - 1);
}

function updateRouteStripProgress(aircraft) {
  let activeIndex = routePointForAircraft(aircraft);
  if (activeIndex !== null && activeRoutePointIndex !== null) {
    // Un croisement de route ou deux segments proches ne doivent jamais faire
    // reculer la progression ni sauter toute une procédure en une seconde.
    activeIndex = Math.max(
      activeRoutePointIndex,
      Math.min(activeIndex, activeRoutePointIndex + 1)
    );
  }
  const strip = $("strip");
  for (const node of strip.querySelectorAll(".chip[data-route-index]")) {
    const index = Number(node.dataset.routeIndex);
    node.classList.toggle("route-passed", activeIndex !== null && index < activeIndex);
    node.classList.toggle("route-active", activeIndex !== null && index === activeIndex);
    node.classList.toggle("route-upcoming", activeIndex !== null && index > activeIndex);
    if (index === activeIndex) node.title = "Position actuelle de l’avion sur la route";
    else node.removeAttribute("title");
  }
  for (const node of strip.querySelectorAll(".chip[data-route-stage]")) {
    const stage = node.dataset.routeStage;
    const indexes = flightGeometry
      .map((point, index) => point.stage === stage ? index : -1)
      .filter((index) => index >= 0);
    if (!indexes.length || activeIndex === null) {
      node.classList.remove("route-passed", "route-active", "route-upcoming");
      continue;
    }
    const first = indexes[0];
    const last = indexes.at(-1);
    node.classList.toggle("route-passed", activeIndex > last);
    node.classList.toggle(
      "route-active",
      activeIndex >= first && activeIndex <= last
    );
    node.classList.toggle("route-upcoming", activeIndex < first);
  }

  if (activeIndex === null || activeRoutePointIndex === activeIndex) {
    activeRoutePointIndex = activeIndex;
    return;
  }
  activeRoutePointIndex = activeIndex;
  const active = strip.querySelector(`.chip[data-route-index="${activeIndex}"]`);
  if (active) {
    strip.scrollTo({
      left: Math.max(0, active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2),
      behavior: "smooth",
    });
  }
}

/* --------------------------------------------------------- suivi du vol */

function haversineNm(first, second) {
  const lat1 = Number(first.lat ?? first.latitude) * Math.PI / 180;
  const lat2 = Number(second.lat ?? second.latitude) * Math.PI / 180;
  const deltaLat = lat2 - lat1;
  const deltaLon = (
    Number(second.lon ?? second.longitude)
    - Number(first.lon ?? first.longitude)
  ) * Math.PI / 180;
  const value = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(value)))) / 1852;
}

function samePosition(first, second) {
  return Boolean(first) && Boolean(second)
    && first.lat === second.lat && first.lon === second.lon;
}

function flightStagePaths(plan) {
  // Le moteur ancre déjà les deux extrémités de la route sur les seuils des
  // pistes retenues : le tracé part donc de la piste de départ et s'arrête sur
  // celle d'arrivée, sans redoubler un point déjà fourni par la procédure.
  const route = plan.enroute?.route_path || [];
  const origin = route[0];
  const destination = route.at(-1);
  const cruise = route.slice(1, -1);
  const sid = [...(plan.departure?.sid_path || [])];
  const star = [...(plan.arrival?.star_path || [])];
  const approach = [...(plan.arrival?.approach_path || [])];

  if (origin && sid.length && !samePosition(origin, sid[0])) sid.unshift(origin);
  const departureEnd = sid.at(-1) || origin;
  const arrivalStart = star[0] || approach[0] || destination;
  // Sans point de croisière résolu, relier les deux aéroports inventerait une
  // route directe. On préfère ne rien tracer entre les procédures.
  const enroute = cruise.length
    ? [departureEnd, ...cruise, arrivalStart]
      .filter(Boolean).filter((point, index, points) => (
        index === 0
        || point.ident !== points[index - 1].ident
        || point.lat !== points[index - 1].lat
        || point.lon !== points[index - 1].lon
      ))
    : [];
  if (star.length && approach.length) approach.unshift(star.at(-1));

  if (destination) {
    if (approach.length) {
      if (!samePosition(destination, approach.at(-1))) approach.push(destination);
    } else if (star.length && !samePosition(destination, star.at(-1))) {
      star.push(destination);
    }
  }
  return [
    { stage: "sid", points: sid },
    { stage: "enroute", points: enroute },
    { stage: "star", points: star },
    { stage: "approach", points: approach },
  ].filter((segment) => segment.points.length);
}

function buildFlightGeometry(plan) {
  const geometry = [];
  for (const segment of flightStagePaths(plan)) {
    for (const point of segment.points) {
      if (!Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) continue;
      const entry = {
        ident: point.ident || segment.stage,
        lat: Number(point.lat),
        lon: Number(point.lon),
        stage: segment.stage,
      };
      const previous = geometry[geometry.length - 1];
      if (
        previous
        && previous.ident === entry.ident
        && previous.lat === entry.lat
        && previous.lon === entry.lon
      ) {
        previous.stage = segment.stage;
        continue;
      }
      geometry.push(entry);
    }
  }
  return geometry;
}

function projectPointOnFlightPath(point) {
  if (!point || flightGeometry.length < 2) return null;
  const latitude = Number(point.latitude ?? point.lat);
  const longitude = Number(point.longitude ?? point.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const scaleX = EARTH_RADIUS_M * Math.cos(latitude * Math.PI / 180);
  const scaleY = EARTH_RADIUS_M;
  const relative = (point) => ({
    x: (point.lon - longitude) * Math.PI / 180 * scaleX,
    y: (point.lat - latitude) * Math.PI / 180 * scaleY,
  });
  let best = null;
  for (let index = 0; index < flightGeometry.length - 1; index += 1) {
    const start = relative(flightGeometry[index]);
    const end = relative(flightGeometry[index + 1]);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx ** 2 + dy ** 2;
    const progress = lengthSquared
      ? Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared))
      : 0;
    const x = start.x + progress * dx;
    const y = start.y + progress * dy;
    const distanceSquared = x ** 2 + y ** 2;
    if (!best || distanceSquared < best.distanceSquared) {
      best = { index, progress, distanceSquared };
    }
  }
  if (!best) return null;

  const segmentLength = haversineNm(
    flightGeometry[best.index],
    flightGeometry[best.index + 1]
  );
  let remainingNm = segmentLength * (1 - best.progress);
  for (let index = best.index + 1; index < flightGeometry.length - 1; index += 1) {
    remainingNm += haversineNm(flightGeometry[index], flightGeometry[index + 1]);
  }
  return {
    segmentIndex: best.index,
    segmentProgress: best.progress,
    activeIndex: best.index + 1,
    activePoint: flightGeometry[best.index + 1],
    crossTrackNm: Math.sqrt(best.distanceSquared) / 1852,
    distanceToActiveNm: segmentLength * (1 - best.progress),
    remainingNm,
  };
}

function projectAircraftOnFlightPath(aircraft) {
  return projectPointOnFlightPath(aircraft);
}

/** Longueur totale de la route opérationnelle, calculée une fois par plan. */
function routeLengthNm(geometry) {
  let total = 0;
  for (let index = 0; index < geometry.length - 1; index += 1) {
    total += haversineNm(geometry[index], geometry[index + 1]);
  }
  return total;
}

function renderChartFoxStatus(payload = {}) {
  const connected = Boolean(payload.connected);
  const status = $("chartfox-settings-status");
  latestStatus = { ...(latestStatus || {}), chartfox_connected: connected };
  status.textContent = connected
    ? (payload.user_name
      ? tf("chartfox_connected_as", { name: payload.user_name })
      : t("chartfox_connected"))
    : t("chartfox_disconnected");
  status.className = `badge${connected ? " ok" : ""}`;
  show($("chartfox-connect"), !connected);
  show($("chartfox-disconnect"), connected);
}

async function loadChartFoxStatus() {
  try {
    const response = await fetch("/api/chartfox/status");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("chartfox_status_failed"));
    renderChartFoxStatus(payload);
    return payload;
  } catch (error) {
    const status = $("chartfox-settings-status");
    status.textContent = t("chartfox_status_failed");
    status.className = "badge warn";
    return { connected: false, error: String(error) };
  }
}

/*
 * Contrat PMDG (§ 1.t) : tout logiciel utilisant le SDK PMDG doit afficher
 * le contrat de l'éditeur et le faire accepter manuellement. Le texte est lu
 * dans l'installation de l'avion ; le serveur ne lit pas le CDU PMDG tant
 * que l'empreinte de ce texte n'a pas été acceptée.
 */
const PMDG_DECLINED_KEY = "navixav-pmdg-licence-declined";
let pmdgLicenceDigest = "";

function renderPmdgLicenceStatus(payload = {}) {
  show($("pmdg-settings"), Boolean(payload.available));
  const status = $("pmdg-settings-status");
  status.textContent = t(payload.accepted ? "pmdg_licence_accepted" : "pmdg_licence_pending");
  status.className = `badge${payload.accepted ? " ok" : ""}`;
  show($("pmdg-licence-revoke"), Boolean(payload.accepted));
}

async function loadPmdgLicence() {
  try {
    const response = await fetch("/api/pmdg/licence", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || response.statusText);
    renderPmdgLicenceStatus(payload);
    return payload;
  } catch (error) {
    show($("pmdg-settings"), false);
    return { available: false };
  }
}

async function openPmdgLicence() {
  const dialog = $("pmdg-licence-dialog");
  const text = $("pmdg-licence-text");
  text.textContent = t("pmdg_licence_loading");
  $("pmdg-licence-accept").disabled = true;
  if (!dialog.open) dialog.showModal();
  try {
    const response = await fetch("/api/pmdg/licence?text=true", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || !payload.text) throw new Error(payload.detail || "");
    pmdgLicenceDigest = payload.sha256;
    text.textContent = payload.text;
    text.scrollTop = 0;
    $("pmdg-licence-accept").disabled = Boolean(payload.accepted);
  } catch (error) {
    text.textContent = t("pmdg_licence_failed");
  }
}

async function acceptPmdgLicence() {
  $("pmdg-licence-accept").disabled = true;
  try {
    const response = await fetch("/api/pmdg/licence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sha256: pmdgLicenceDigest }),
    });
    if (!response.ok) {
      // Le texte a changé entre l'affichage et le clic : il faut le relire.
      await openPmdgLicence();
      return;
    }
    localStorage.removeItem(PMDG_DECLINED_KEY);
    $("pmdg-licence-dialog").close();
  } finally {
    await loadPmdgLicence();
  }
}

function declinePmdgLicence() {
  if (pmdgLicenceDigest) localStorage.setItem(PMDG_DECLINED_KEY, pmdgLicenceDigest);
  $("pmdg-licence-dialog").close();
}

async function revokePmdgLicence() {
  await fetch("/api/pmdg/licence", { method: "DELETE" }).catch(() => null);
  await loadPmdgLicence();
}

/** Propose le contrat une fois par texte, sans recouvrir une autre fenêtre. */
async function promptPmdgLicence() {
  const payload = await loadPmdgLicence();
  if (!payload.available || payload.accepted) return;
  if (localStorage.getItem(PMDG_DECLINED_KEY) === payload.sha256) return;
  const busy = document.querySelector("dialog[open]");
  if (busy) {
    busy.addEventListener("close", () => { void promptPmdgLicence(); }, { once: true });
    return;
  }
  await openPmdgLicence();
}

async function connectChartFox() {
  const button = $("chartfox-connect");
  button.disabled = true;
  button.textContent = t("chartfox_waiting");
  try {
    const response = await fetch("/api/chartfox/connect", {
      method: "POST",
      headers: { "X-NaviXav-ChartFox": "connect" },
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("chartfox_connect_failed"));
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      const status = await loadChartFoxStatus();
      if (status.connected) {
        officialAirportRequests.clear();
        if (currentPlan) renderOfficialCharts(currentPlan);
        return;
      }
    }
    throw new Error(t("chartfox_connect_timeout"));
  } catch (error) {
    const status = $("chartfox-settings-status");
    status.textContent = String(error.message || error);
    status.className = "badge warn";
  } finally {
    button.disabled = false;
    button.textContent = t("chartfox_connect");
  }
}

async function disconnectChartFox() {
  const response = await fetch("/api/chartfox/disconnect", {
    method: "POST",
    headers: { "X-NaviXav-ChartFox": "disconnect" },
  });
  if (!response.ok) return;
  officialAirportRequests.clear();
  renderChartFoxStatus({ connected: false });
  if (currentPlan) renderOfficialCharts(currentPlan);
}

/** Position sur la route à une distance donnée de son origine. */
function routePositionAtDistance(distanceNm) {
  if (flightGeometry.length < 2 || !Number.isFinite(distanceNm)) return null;
  let remaining = Math.max(0, Math.min(flightRouteTotalNm, distanceNm));
  for (let index = 0; index < flightGeometry.length - 1; index += 1) {
    const start = flightGeometry[index];
    const end = flightGeometry[index + 1];
    const segmentNm = haversineNm(start, end);
    if (remaining > segmentNm && index < flightGeometry.length - 2) {
      remaining -= segmentNm;
      continue;
    }
    const ratio = segmentNm > 0 ? Math.max(0, Math.min(1, remaining / segmentNm)) : 0;
    // Le plus court écart de longitude garde l'interpolation correcte autour
    // de l'antiméridien.
    const longitudeDelta = ((end.lon - start.lon + 540) % 360) - 180;
    const longitude = ((start.lon + longitudeDelta * ratio + 540) % 360) - 180;
    return {
      lat: start.lat + (end.lat - start.lat) * ratio,
      lon: longitude,
    };
  }
  return { ...flightGeometry.at(-1) };
}

function distanceFromProjectionToIndex(projection, targetIndex) {
  if (!projection || targetIndex <= projection.segmentIndex) return 0;
  let distance = haversineNm(
    flightGeometry[projection.segmentIndex],
    flightGeometry[projection.segmentIndex + 1]
  ) * (1 - projection.segmentProgress);
  for (let index = projection.segmentIndex + 1; index < targetIndex; index += 1) {
    distance += haversineNm(flightGeometry[index], flightGeometry[index + 1]);
  }
  return distance;
}

function constraintAltitudeFt(text, currentAltitude) {
  const values = String(text || "").match(/\d[\d ]*/g)
    ?.map((value) => Number(value.replaceAll(" ", "")))
    .filter(Number.isFinite) || [];
  if (!values.length) return null;
  if (String(text).startsWith("entre") && values.length >= 2) {
    const low = Math.min(...values);
    const high = Math.max(...values);
    if (currentAltitude < low) return low;
    if (currentAltitude > high) return high;
    return Math.round(currentAltitude);
  }
  return values[0];
}

function nextFlightConstraint(plan, projection, aircraft) {
  if (!projection) return null;
  const groups = [
    ["sid", plan.departure?.sid_constraints || []],
    ["star", plan.arrival?.star_constraints || []],
    ["approach", plan.arrival?.approach_constraints || []],
  ];
  const candidates = [];
  for (const [stage, rows] of groups) {
    let cursor = 0;
    for (const row of rows) {
      if (!row.is_fix) continue;
      const index = flightGeometry.findIndex(
        (point, pointIndex) => (
          pointIndex >= cursor
          && point.stage === stage
          && point.ident === row.label
        )
      );
      if (index < 0) continue;
      cursor = index + 1;
      if (index < projection.activeIndex || (!row.altitude && !row.speed)) continue;
      candidates.push({
        ...row,
        stage,
        pathIndex: index,
        distanceNm: distanceFromProjectionToIndex(projection, index),
        altitudeFt: constraintAltitudeFt(row.altitude, finiteOr(publishedAltitude(aircraft), 0)),
      });
    }
  }
  candidates.sort((first, second) => first.pathIndex - second.pathIndex);
  return candidates[0] || null;
}

/*
 * La phase est déterminée sous forme de clé de traduction, jamais de libellé.
 * La chronologie du vol la conserve telle quelle : un vol enregistré en
 * français se relit en anglais sans réécrire l'historique.
 */
function detectFlightPhaseKey(aircraft, projection) {
  if (!aircraft) return "phase_offline";
  const speed = Number(aircraft.ground_speed_kt || 0);
  const verticalSpeed = Number(aircraft.vertical_speed_fpm || 0);
  if (aircraft.on_ground) {
    if (projection?.remainingNm < 5) return speed > 35 ? "phase_landing" : "phase_taxi_in";
    return speed > 45 ? "phase_takeoff" : "phase_taxi_out";
  }
  // En vol, la phase du FMGC de l'avion, quand il la publie, vaut mieux que
  // toute déduction du vario : elle sait qu'un palier reste une descente.
  const fmgcPhase = fmgcPhaseKey();
  if (fmgcPhase) return fmgcPhase;
  if (projection?.activePoint?.stage === "approach" || projection?.remainingNm < 25) {
    return "phase_approach";
  }
  if (verticalSpeed > 300) return "phase_climb";
  if (verticalSpeed < -300) return "phase_descent";
  // Le niveau de croisière du plan est un niveau de vol : le comparer à
  // l'altitude vraie faisait perdre la croisière dès que l'air s'écartait de
  // l'atmosphère standard.
  const cruise = Number(currentPlan?.enroute?.cruise_altitude_ft || 0);
  if (cruise && Math.abs(finiteOr(standardAltitude(aircraft), 0) - cruise) < 1200) {
    return "phase_cruise";
  }
  return "phase_enroute";
}

function detectFlightPhase(aircraft, projection) {
  return t(detectFlightPhaseKey(aircraft, projection));
}

/* La phase FMGC ramenée aux phases de NaviXav ; null si elle ne dit rien d'utile en vol. */
function fmgcPhaseKey() {
  const phase = String(latestFms?.available ? latestFms.phase || "" : "").toLowerCase().replace(/[\s_-]/g, "");
  if (!phase) return null;
  if (phase.includes("approach")) return "phase_approach";
  if (phase.includes("descent")) return "phase_descent";
  if (phase.includes("cruise")) return "phase_cruise";
  if (phase.includes("climb") || phase.includes("goaround")) return "phase_climb";
  return null;
}

function contextStage(phaseKey) {
  if (["phase_taxi_out", "phase_takeoff", "phase_climb"].includes(phaseKey)) {
    return "departure";
  }
  if (["phase_descent"].includes(phaseKey)) return "arrival";
  if (["phase_approach", "phase_landing", "phase_taxi_in"].includes(phaseKey)) {
    return "approach";
  }
  return "enroute";
}

function contextPrimaryTab(phaseKey) {
  return {
    phase_taxi_out: "ground",
    phase_takeoff: "procedures",
    phase_climb: "constraints",
    phase_cruise: "flight",
    phase_enroute: "flight",
    phase_descent: "constraints",
    phase_approach: "sia",
    phase_landing: "ground",
    phase_taxi_in: "ground",
  }[phaseKey] || "terminal";
}

function contextOperation(phaseKey) {
  if (!currentPlan) return "\u2014";
  const arrival = ["arrival", "approach"].includes(contextStage(phaseKey));
  const airport = arrival ? currentPlan.arrival : currentPlan.departure;
  const parts = [];
  if (airport?.runway?.value) parts.push(`RWY ${airport.runway.value}`);
  const procedure = arrival
    ? airport?.approach?.value || airport?.star?.value
    : airport?.sid?.value;
  if (procedure) parts.push(procedure);
  return parts.join(" \u00b7 ") || "\u2014";
}

function contextNextAction(phaseKey, constraint, aircraft) {
  const alert = currentActiveAlerts.find((item) => item.severity === "danger")
    || currentActiveAlerts.find((item) => item.severity === "warning");
  if (alert) return alert.detail ? `${alert.action} · ${alert.detail}` : alert.action;
  const guidance = currentTaxiGuidance;
  if (
    phaseKey === "phase_taxi_in"
    && Number(aircraft?.ground_speed_kt || 0) < 2
    && flightLog.length >= 2
  ) {
    return t("context_debrief_ready");
  }
  if (["phase_taxi_out", "phase_taxi_in", "phase_landing"].includes(phaseKey)) {
    if (guidance?.hold_short) {
      return tf("context_hold_short", { runway: guidance.hold_short });
    }
    if (guidance?.next_name) {
      return tf("context_next_taxiway", { taxiway: guidance.next_name });
    }
    return t("context_prepare_taxi");
  }
  if (constraint) {
    const values = [constraint.altitude, constraint.speed].filter(Boolean).join(" \u00b7 ");
    return `${constraint.label}${values ? ` \u00b7 ${values}` : ""}`;
  }
  if (phaseKey === "phase_approach") return t("context_open_approach");
  if (phaseKey === "phase_descent") return t("context_review_arrival");
  if (["phase_cruise", "phase_enroute"].includes(phaseKey)) return t("context_monitor_flight");
  if (phaseKey === "phase_offline") return t("context_connect_sim");
  return t("context_review_plan");
}

/** Temps restant sur la route, mesuré en vol et prévu avant le décollage. */
function remainingFlightSeconds(aircraft, projection) {
  const plannedEteSeconds = Number(currentPlan?.dispatch?.time_enroute_s || 0);
  const groundSpeedKt = Number(aircraft?.ground_speed_kt || 0);
  const arrived = projection ? projection.remainingNm <= 5 : false;
  if (projection && groundSpeedKt >= 40) {
    return (projection.remainingNm / groundSpeedKt) * 3600;
  }
  if (plannedEteSeconds && !arrived && (!aircraft || aircraft.on_ground)) {
    return plannedEteSeconds;
  }
  return null;
}

/** Met au premier plan l'information utile sans changer de module de force. */
function updateGuidedContext(
  aircraft = latestAircraft,
  phaseKey = null,
  projection = null,
  constraint = null
) {
  const bar = $("flight-context");
  if (!bar) return;
  const visible = interfaceMode === "guided" && Boolean(currentPlan);
  show(bar, visible);
  window.requestAnimationFrame(syncStickyLayoutOffsets);
  if (!visible) {
    document.querySelectorAll(".tabs button.recommended")
      .forEach((button) => button.classList.remove("recommended"));
    return;
  }

  const resolvedProjection = projection || projectAircraftOnFlightPath(aircraft);
  const resolvedPhase = phaseKey || detectFlightPhaseKey(aircraft, resolvedProjection);
  const resolvedConstraint = constraint
    || nextFlightConstraint(currentPlan, resolvedProjection, aircraft || {});
  let primaryTab = contextPrimaryTab(resolvedPhase);
  if (
    resolvedPhase === "phase_taxi_in"
    && Number(aircraft?.ground_speed_kt || 0) < 2
    && flightLog.length >= 2
  ) {
    primaryTab = "flight";
  }
  // Au poste avec GSX, avant le repoussage, c'est l'escale qui compte.
  if (TURNAROUND.relevant(aircraft)) primaryTab = "turnaround";
  const departure = currentPlan.departure?.icao || "----";
  const arrival = currentPlan.arrival?.icao || "----";

  $("context-route-value").textContent = `${departure} \u2192 ${arrival}`;
  $("context-phase-value").textContent = t(resolvedPhase);
  $("context-operation-value").textContent = contextOperation(resolvedPhase);
  $("context-time-value").textContent = hhmm(
    remainingFlightSeconds(aircraft, resolvedProjection)
  ) || "—";
  $("context-next-value").textContent = contextNextAction(
    resolvedPhase,
    resolvedConstraint,
    aircraft
  );
  $("context-primary").dataset.contextTab = primaryTab;
  $("context-primary").textContent = t(primaryTab === "sia" ? "tab_charts" : `tab_${primaryTab}`);

  document.querySelectorAll(".tabs button[data-tab]").forEach((button) => {
    button.classList.toggle("recommended", button.dataset.tab === primaryTab);
  });
  updateChartPinboardPhase(resolvedPhase);
}

/*
 * Plafonds publiés de la STAR et de l'approche, rapportés à leur distance de
 * la destination.
 *
 * Seules les contraintes qui poussent vers le bas comptent pour une descente :
 * « ≤ 8 000 ft », « 4 000 ft », ou la borne haute d'un « entre ». Un plancher
 * « ≥ 3 000 ft » ne fait jamais descendre plus tôt et serait un contresens ici.
 */
function descentCeilings(plan) {
  if (flightGeometry.length < 2) return [];
  const suffix = new Array(flightGeometry.length).fill(0);
  for (let index = flightGeometry.length - 2; index >= 0; index -= 1) {
    suffix[index] = suffix[index + 1]
      + haversineNm(flightGeometry[index], flightGeometry[index + 1]);
  }

  const ceilings = [];
  for (const [stage, rows] of [
    ["star", plan.arrival?.star_constraints || []],
    ["approach", plan.arrival?.approach_constraints || []],
  ]) {
    let cursor = 0;
    for (const row of rows) {
      if (!row.is_fix || !row.altitude) continue;
      const index = flightGeometry.findIndex(
        (point, pointIndex) => (
          pointIndex >= cursor && point.stage === stage && point.ident === row.label
        )
      );
      if (index < 0) continue;
      cursor = index + 1;
      if (String(row.altitude).trim().startsWith("≥")) continue;
      // Le plafond se lit depuis la croisière : pour un « entre »,
      // `constraintAltitudeFt` renvoie alors la borne haute, la seule à tenir.
      const altitudeFt = constraintAltitudeFt(row.altitude, Infinity);
      if (!Number.isFinite(altitudeFt)) continue;
      ceilings.push({ altitudeFt, distanceNm: suffix[index] });
    }
  }
  return ceilings;
}

/*
 * Le TOD de l'OFP inclut le profil de l'avion, la masse, le Cost Index et les
 * vents prévus. Il n'est retenu que si ses coordonnées se projettent encore
 * sur la route opérationnelle : une STAR changée ou un ancien OFP ne doit pas
 * déplacer le repère vers un segment sans rapport avec le vol courant.
 */
function simbriefTodFromDestination(plan) {
  const point = plan.enroute?.simbrief_tod;
  const projection = projectPointOnFlightPath(point);
  if (!projection || projection.crossTrackNm > 5) return null;
  const stages = new Set([
    flightGeometry[projection.segmentIndex]?.stage,
    flightGeometry[projection.activeIndex]?.stage,
  ]);
  if (!stages.has("enroute") && !stages.has("star")) return null;
  return projection.remainingNm;
}

/*
 * Retrouve la fin de montée dans le journal de vol conservé pour ce plan.
 *
 * Le simulateur ne garde aucun passé ; NaviXav, lui, a enregistré le vol tant
 * qu'il tournait. Relancé en croisière, il relit ces relevés avant que le
 * premier nouveau point ne les remplace, et repère le dernier relevé en
 * montée : le TOC est juste après. Si NaviXav a été fermé alors que l'avion
 * montait encore, la fin de montée est prolongée au gradient nominal jusqu'à
 * l'altitude retrouvée au redémarrage.
 */
const RECOVERED_TOC_MAX_AGE_MS = 6 * 3_600_000;

function recoverTopOfClimbFromStoredLog(plan) {
  if (!plan || flightGeometry.length < 2) return null;
  const points = loadFlightLog(plan);
  const last = points[points.length - 1];
  const lastAt = Date.parse(last?.recorded_at || "");
  if (!Number.isFinite(lastAt) || Date.now() - lastAt > RECOVERED_TOC_MAX_AGE_MS) return null;

  let climbIndex = -1;
  let takeoffSeen = false;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (point?.on_ground) {
      takeoffSeen = true;
      climbIndex = -1;
      continue;
    }
    if (
      finiteOr(point?.vertical_speed_fpm, 0) >= 300
      && finiteOr(point?.ground_speed_kt, 0) >= 80
    ) {
      climbIndex = index;
    }
  }
  if (!takeoffSeen || climbIndex < 0) return null;
  const stillClimbing = climbIndex === points.length - 1;
  const point = points[stillClimbing ? climbIndex : climbIndex + 1];
  const projection = projectPointOnFlightPath(point);
  if (!projection || projection.crossTrackNm > 5) return null;
  return {
    distanceNm: Math.max(0, flightRouteTotalNm - projection.remainingNm),
    altitudeFt: finiteOr(standardAltitude(point)),
    stillClimbing,
  };
}

/* Distance parcourue au TOC du profil SimBrief, s'il tombe sur la route. */
function simbriefTocDistanceNm(plan) {
  const point = plan.enroute?.simbrief_toc;
  const projection = projectPointOnFlightPath(point);
  if (!projection || projection.crossTrackNm > 5) return null;
  const stages = new Set([
    flightGeometry[projection.segmentIndex]?.stage,
    flightGeometry[projection.activeIndex]?.stage,
  ]);
  if (!stages.has("enroute") && !stages.has("sid")) return null;
  return Math.max(0, flightRouteTotalNm - projection.remainingNm);
}

/*
 * Le TOD est un point de la route, pas un écart recalculé à chaque image.
 *
 * L'ancienne formule retranchait de la distance restante la descente qui reste
 * à faire, déduite de l'altitude courante. Les deux termes décroissant
 * ensemble, un profil suivi à 3° figeait l'affichage ; pire, une descente
 * entamée trop tôt le faisait grandir, puisqu'un avion déjà bas n'a plus rien
 * à perdre. À 4 000 ft encore à 82 NM du terrain, le panneau annonçait « TOD
 * dans 71 NM » — soit la distance restante rhabillée — alors que le point
 * était dépassé depuis une trentaine de milles.
 *
 * Le repère est donc ancré sur le niveau de croisière du plan, seule altitude
 * qui ne dépende pas de la trajectoire réellement suivie. Il devient fixe : la
 * valeur décroît, passe par zéro, puis se dit « dépassé » quand elle l'est.
 */
function descentGuidance(plan, aircraft, projection) {
  if (!aircraft || !projection) return null;
  // Le niveau de vol se lit dans l'atmosphère standard. L'altitude vraie
  // dépasse la pression de plus de mille pieds par air chaud, soit trois
  // milles de TOD ; `standardAltitude` ne retombe sur elle qu'à défaut.
  const currentAltitude = finiteOr(standardAltitude(aircraft), 0);
  const interceptText = plan.arrival?.glide_intercept_altitude;
  const targetAltitude = constraintAltitudeFt(interceptText, currentAltitude) || 3000;
  const finalDistance = Number(plan.arrival?.final_approach_distance_nm || 8);
  const distanceToIntercept = Math.max(0, projection.remainingNm - finalDistance);
  const cruiseAltitude = finiteOr(plan.enroute?.cruise_altitude_ft);

  // Sans niveau de croisière au plan le repère ne peut pas être ancré :
  // l'altitude courante reste alors la seule origine disponible.
  const anchorAltitude = cruiseAltitude === null ? currentAltitude : cruiseAltitude;

  /*
   * Le MCDU descend plus tôt que la seule géométrie du glide ne l'impose,
   * parce qu'il doit aussi tenir les plafonds de la STAR et de l'approche.
   * Chacun ouvre son propre profil à 3° ; le TOD est le plus amont d'entre
   * eux, et l'altitude attendue au point courant le plus bas.
   */
  const geometricAnchor = finalDistance
    + Math.max(0, anchorAltitude - targetAltitude) / 318;
  const simbriefAnchor = simbriefTodFromDestination(plan);
  let anchorFromDestination = simbriefAnchor ?? geometricAnchor;
  const plannedDescentNm = anchorFromDestination - finalDistance;
  const plannedAltitudeLoss = Math.max(0, anchorAltitude - targetAltitude);
  const profileGradientFtPerNm = (
    simbriefAnchor !== null && plannedDescentNm > 1
      ? Math.max(180, Math.min(450, plannedAltitudeLoss / plannedDescentNm))
      : 318
  );
  let expectedAltitude = Math.min(
    cruiseAltitude === null ? Infinity : cruiseAltitude,
    targetAltitude + distanceToIntercept * profileGradientFtPerNm
  );
  for (const ceiling of descentCeilings(plan)) {
    anchorFromDestination = Math.max(
      anchorFromDestination,
      ceiling.distanceNm + Math.max(0, anchorAltitude - ceiling.altitudeFt) / 318
    );
    if (projection.remainingNm > ceiling.distanceNm) {
      expectedAltitude = Math.min(
        expectedAltitude,
        ceiling.altitudeFt + (projection.remainingNm - ceiling.distanceNm) * 318
      );
    }
  }
  let todInNm = projection.remainingNm - anchorFromDestination;
  let source = simbriefAnchor !== null && anchorFromDestination === simbriefAnchor ? "simbrief" : "calculated";
  // Le T/D du FMGC, quand l'avion le publie, prime sur toute estimation : c'est
  // le point que l'avion suivra réellement.
  const fmsTod = fmsPointDistanceNm(aircraft, latestFms?.tod);
  if (fmsTod !== null) {
    todInNm = fmsTod;
    anchorFromDestination = projection.remainingNm - todInNm;
    source = "fms";
  }

  const groundSpeed = Math.max(120, Number(aircraft.ground_speed_kt || 0));
  const requiredVsFpm = -Math.round(
    (groundSpeed * profileGradientFtPerNm) / 60 / 50
  ) * 50;

  // Quitter la croisière ne se déduit pas de la seule altitude : en montée
  // aussi l'avion est sous son niveau. Le TOD franchi ou une perte d'altitude
  // depuis le plafond du vol distinguent les deux, et le panneau s'en sert
  // pour juger le profil même pendant un palier.
  const reachedAltitude = finiteOr(activeFlightSummary?.max_altitude_ft, currentAltitude);
  const leftCruise = (
    cruiseAltitude !== null
    && currentAltitude < cruiseAltitude - 1000
    && (todInNm <= 2 || currentAltitude < reachedAltitude - 1500)
  );

  return {
    anchorFromDestination,
    source,
    targetAltitude,
    todInNm,
    requiredVsFpm,
    expectedAltitude,
    leftCruise,
    profileDeltaFt: Math.round(currentAltitude - expectedAltitude),
  };
}

/*
 * Estimation du TOC propre à NaviXav. Le gradient initial donne un repère dès
 * le départ ; en montée, le couple vario/vitesse sol l'affine progressivement.
 *
 * Le repère est figé sur la route dès que la montée s'arrête : au niveau de
 * croisière du plan, ou à toute mise en palier tenue quelques dizaines de
 * secondes, car le contrôle donne souvent un niveau différent de celui prévu.
 * Sans cela le TOC restait accroché devant l'avion, à distance constante,
 * pendant tout un palier. Une montée qui reprend franchement (step climb)
 * libère le repère : le nouveau TOC est estimé, puis figé au palier suivant.
 *
 * NaviXav relancé en croisière n'a rien observé de la montée : le point où
 * l'avion se trouve alors n'est pas un TOC. Le repère est retrouvé dans le
 * journal de vol de ce plan, à défaut pris au TOC du profil SimBrief s'il
 * tombe sur la route, sinon il n'est pas affiché.
 */
const TOC_LEVEL_LATCH_MS = 45000;
const TOC_STEP_CLIMB_FT = 1000;

function climbGuidance(plan, aircraft, projection, phaseKey) {
  if (!aircraft || !projection) return null;
  // Le T/C du FMGC, quand l'avion le publie, remplace l'estimation. Une fois
  // franchi il disparaît du plan actif ; l'estimation figée reprend alors.
  const fmsToc = fmsPointDistanceNm(aircraft, latestFms?.toc);
  if (fmsToc !== null) {
    const travelled = Math.max(0, flightRouteTotalNm - projection.remainingNm);
    return { tocInNm: fmsToc, topOfClimbDistanceNm: travelled + fmsToc, source: "fms" };
  }
  const cruiseAltitude = finiteOr(plan.enroute?.cruise_altitude_ft);
  const currentAltitude = finiteOr(standardAltitude(aircraft));
  if (cruiseAltitude === null || currentAltitude === null) return null;

  const travelledNm = Math.max(0, flightRouteTotalNm - projection.remainingNm);
  const verticalSpeed = finiteOr(aircraft.vertical_speed_fpm, 0);
  const groundSpeed = finiteOr(aircraft.ground_speed_kt, 0);
  const airborne = !aircraft.on_ground && groundSpeed >= 80;
  if (
    climbGuidanceState.topOfClimbDistanceNm === null
    && (phaseKey === "phase_descent" || phaseKey === "phase_approach")
  ) {
    return null;
  }
  if (aircraft.on_ground) climbGuidanceState.climbSeen = true;
  if (airborne && verticalSpeed >= 300) {
    climbGuidanceState.climbSeen = true;
    const observedGradient = Math.max(180, Math.min(900, verticalSpeed * 60 / groundSpeed));
    climbGuidanceState.gradientFtPerNm = (
      climbGuidanceState.gradientFtPerNm * 0.88 + observedGradient * 0.12
    );
  }
  if (climbGuidanceState.topOfClimbDistanceNm === null && !climbGuidanceState.climbSeen) {
    if (!airborne) return null;
    const recovered = climbGuidanceState.recoveredToc;
    let knownToc = recovered ? recovered.distanceNm : null;
    if (recovered?.stillClimbing) {
      const altitudeGained = Math.max(0, currentAltitude - finiteOr(recovered.altitudeFt, currentAltitude));
      knownToc = Math.min(
        travelledNm,
        recovered.distanceNm + altitudeGained / climbGuidanceState.gradientFtPerNm
      );
    }
    if (knownToc === null) knownToc = simbriefTocDistanceNm(plan);
    if (knownToc === null) return null;
    climbGuidanceState.topOfClimbDistanceNm = knownToc;
    climbGuidanceState.latchedAltitudeFt = currentAltitude;
  }

  const now = Date.now();
  const level = airborne && Math.abs(verticalSpeed) < 300;
  if (!level) {
    climbGuidanceState.levelSinceMs = null;
    climbGuidanceState.levelStartNm = null;
  } else if (climbGuidanceState.levelSinceMs === null) {
    climbGuidanceState.levelSinceMs = now;
    climbGuidanceState.levelStartNm = travelledNm;
  }
  const heldLevel = level && now - climbGuidanceState.levelSinceMs >= TOC_LEVEL_LATCH_MS;

  if (
    climbGuidanceState.topOfClimbDistanceNm !== null
    && climbGuidanceState.latchedAltitudeFt !== null
    && airborne
    && verticalSpeed >= 300
    && currentAltitude >= climbGuidanceState.latchedAltitudeFt + TOC_STEP_CLIMB_FT
  ) {
    climbGuidanceState.topOfClimbDistanceNm = null;
    climbGuidanceState.latchedAltitudeFt = null;
  }

  let topOfClimbDistanceNm = climbGuidanceState.topOfClimbDistanceNm;
  if (topOfClimbDistanceNm === null) {
    const altitudeRemaining = Math.max(0, cruiseAltitude - currentAltitude);
    topOfClimbDistanceNm = Math.min(
      flightRouteTotalNm,
      travelledNm + altitudeRemaining / climbGuidanceState.gradientFtPerNm
    );
    if (airborne && (currentAltitude >= cruiseAltitude - 500 || heldLevel)) {
      // Le palier a commencé quelques dizaines de secondes plus tôt : le
      // repère se pose là où la montée s'est réellement arrêtée.
      if (heldLevel) {
        topOfClimbDistanceNm = Math.min(flightRouteTotalNm, climbGuidanceState.levelStartNm);
      }
      climbGuidanceState.topOfClimbDistanceNm = topOfClimbDistanceNm;
      climbGuidanceState.latchedAltitudeFt = currentAltitude;
    }
  }

  return {
    tocInNm: topOfClimbDistanceNm - travelledNm,
    topOfClimbDistanceNm,
  };
}

function updateCalculatedMapPoints(climb, descent) {
  const points = [];
  const add = (ident, distanceNm, kind) => {
    const position = routePositionAtDistance(distanceNm);
    if (!position) return;
    const projected = projectToChart(position.lat, position.lon);
    points.push({ ...projected, ident, kind });
  };
  // Un point lu dans le FMS se pose à sa position exacte, pas sur la route
  // NaviXav : après une modification au MCDU les deux peuvent différer.
  const addFms = (ident, point, kind) => {
    points.push({ ...projectToChart(point.lat, point.lon), ident, kind });
  };
  if (climb?.source === "fms") addFms("TOC", latestFms.toc, "toc");
  else if (climb) add("TOC", climb.topOfClimbDistanceNm, "toc");
  if (descent?.source === "fms") addFms("TOD", latestFms.tod, "tod");
  else if (descent) {
    add("TOD", flightRouteTotalNm - descent.anchorFromDestination, "tod");
  }
  MAP.setCalculatedPoints(points);
}

/* ------------------------------------------------------------ FMS de l'avion */

/*
 * Distance de l'avion à un pseudo-point du plan actif du FMS, le long des
 * segments : de l'avion au point actif (distance tenue par le FMGC, sinon à
 * vol d'oiseau), puis les distances de segment en segment.
 */
function fmsPointDistanceNm(aircraft, point) {
  const active = latestFms?.active;
  if (!aircraft || !point || !active || !latestFms?.available) return null;
  if (!Number.isFinite(aircraft.latitude) || !Number.isFinite(aircraft.longitude)) return null;
  // `finiteOr` lirait null comme 0 : une distance absente est bien absente.
  const toActive = typeof point.to_distance_nm === "number"
    ? point.to_distance_nm
    : haversineNm(aircraft, active);
  return toActive + (typeof point.distance_from_active_nm === "number" ? point.distance_from_active_nm : 0);
}

/* Distance au point actif du FMS : celle du FMGC, sinon la directe. */
function fmsActiveDistanceNm(aircraft, active) {
  if (!aircraft || !Number.isFinite(aircraft.latitude)) return null;
  return typeof active.distance_nm === "number" ? active.distance_nm : haversineNm(aircraft, active);
}

function fmsRouteIdents(plan) {
  return new Set(
    flightStagePaths(plan).flatMap((segment) => segment.points.map((point) => point.ident))
  );
}

/*
 * La route restante du FMS sur la carte — seulement là où elle s'écarte de la
 * route NaviXav. Là où les deux coïncident, le tracé principal suffit ; un
 * segment est jugé divergent si l'un de ses bouts est à plus d'un mille de la
 * route, ou si le FMS saute un repère que NaviXav attend (DIRECT TO). Les
 * pseudo-points du profil ((LIM), (DECEL)…) sont toujours posés : NaviXav ne
 * les connaît pas.
 */
const FMS_ON_ROUTE_NM = 1;

function fmsRouteDivergence(points) {
  const geometryRemaining = [];
  let remaining = 0;
  for (let index = flightGeometry.length - 1; index > 0; index -= 1) {
    remaining += haversineNm(flightGeometry[index - 1], flightGeometry[index]);
    geometryRemaining.push(remaining);
  }
  const place = (point) => {
    const projection = projectPointOnFlightPath(point);
    if (!projection) return { onRoute: false, remainingNm: null };
    return {
      onRoute: projection.crossTrackNm <= FMS_ON_ROUTE_NM,
      remainingNm: projection.remainingNm,
    };
  };
  const skips = (from, to) => (
    from.onRoute && to.onRoute
    && geometryRemaining.some((value) => (
      value < from.remainingNm - 0.5 && value > to.remainingNm + 0.5
    ))
  );
  let previous = place(points[0]);
  const flags = [false];
  for (let index = 1; index < points.length; index += 1) {
    const current = place(points[index]);
    flags.push(
      points[index].discontinuity
        ? false
        : !previous.onRoute || !current.onRoute || skips(previous, current)
    );
    previous = current;
  }
  return flags;
}

function syncFmsRoute() {
  if (!currentChart) return;
  if (!latestFms?.available) {
    MAP.setFmsRoute([]);
    show($("legend-fms"), false);
    return;
  }
  const known = currentPlan ? fmsRouteIdents(currentPlan) : new Set();
  // La première ligne est le point FROM, derrière l'avion : le tracé part de
  // l'avion vers le point actif.
  const legs = latestFms.legs.slice(1).filter((leg) => leg.lat !== null && leg.lon !== null);
  const aircraft = latestAircraft && Number.isFinite(latestAircraft.latitude)
    ? { lat: latestAircraft.latitude, lon: latestAircraft.longitude, aircraft: true }
    : null;
  const chain = aircraft ? [aircraft, ...legs] : legs;
  const divergent = chain.length ? fmsRouteDivergence(chain) : [];
  const points = [];
  chain.forEach((entry, index) => {
    if (entry.aircraft) {
      points.push({ ...projectToChart(entry.lat, entry.lon), ident: "", aircraft: true, divergent: false });
      return;
    }
    points.push({
      ...projectToChart(entry.lat, entry.lon),
      ident: entry.ident,
      pseudo: entry.pseudo,
      discontinuity: entry.after_discontinuity,
      divergent: divergent[index],
      labelled: entry.pseudo || !known.has(entry.ident),
    });
  });
  const visible = points.some((point, index) => (
    point.divergent || point.pseudo || points[index + 1]?.divergent
  ));
  MAP.setFmsRoute(visible ? points : []);
  show($("legend-fms"), visible);
}

function updateFmsPanel(aircraft, projection) {
  const node = $("flight-fms-active");
  if (!node) return;
  const active = latestFms?.available ? latestFms.active : null;
  if (!active) {
    liveValue("flight-fms-active", "—");
    node.title = "";
    return;
  }
  const activeDistance = fmsActiveDistanceNm(aircraft, active);
  const distance = activeDistance !== null ? ` · ${activeDistance.toFixed(1)} NM` : "";
  const phase = latestFms.phase ? ` · ${latestFms.phase}` : "";
  const expected = projection?.activePoint?.ident;
  const differs = Boolean(expected) && !active.pseudo && active.ident !== expected;
  liveValue("flight-fms-active", `${active.ident}${distance}${phase}`, differs ? "warning" : "good");
  node.title = differs ? tf("fms_active_differs", { expected }) : "";
}

/* « 1000 » du FMGC → « 10:00 Z ». */
function fmgcTimeLabel(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 4) return "";
  return `${digits.slice(0, 2)}:${digits.slice(2)} Z`;
}

function utcLabelFromNow(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return "";
  const date = new Date(Date.now() + seconds * 1000);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} Z`;
}

function updateFmsEta(aircraft, projection) {
  const node = $("flight-fms-eta");
  if (!node) return;
  const eta = latestFms?.available ? fmgcTimeLabel(latestFms.destination_eta) : "";
  if (!eta) {
    liveValue("flight-fms-eta", "—");
    node.title = "";
    return;
  }
  const own = utcLabelFromNow(remainingFlightSeconds(aircraft, projection));
  const destination = latestFms.destination || currentPlan?.arrival?.icao || "";
  liveValue("flight-fms-eta", `${destination} ${eta}`.trim(), "good");
  node.title = own ? tf("fms_eta_navixav", { time: own }) : "";
  if (activeFlightSummary) activeFlightSummary.fmgc_eta = eta;
}

/* Un nombre du FMS, ou null : `finiteOr` lirait null comme 0, ce qui ferait
   d'une V1 absente une V1 à zéro. */
function fmsNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/* ZFW du plan opérationnel en kilogrammes, quelle que soit l'unité de l'OFP. */
function plannedZfwKg(plan) {
  const dispatch = plan?.dispatch || {};
  const zfw = finiteOr(dispatch.zfw);
  if (zfw === null) return null;
  return String(dispatch.units || "").toLowerCase().startsWith("lb") ? zfw * LBS_TO_KG : zfw;
}

function formatKg(value) {
  return `${Math.round(value).toLocaleString(displayLocale())} kg`;
}

function updateFmsWeights() {
  const node = $("flight-fms-weights");
  if (!node) return;
  const weights = latestFms?.available ? latestFms.weights : null;
  const zfw = fmsNumber(weights?.zfw_kg);
  if (zfw === null) {
    liveValue("flight-fms-weights", "—");
    node.title = "";
    return;
  }
  const parts = [`ZFW ${formatKg(zfw)}`];
  const fuel = fmsNumber(weights.fuel_kg);
  if (fuel !== null) parts.push(`FOB ${formatKg(fuel)}`);
  const planned = plannedZfwKg(currentPlan);
  const differs = planned !== null && Math.abs(planned - zfw) > 300;
  liveValue("flight-fms-weights", parts.join(" · "), differs ? "warning" : "good");
  node.title = planned !== null ? tf("fms_zfw_ofp", { weight: formatKg(planned) }) : "";
}

async function pollFms() {
  const poll = beginPoll("pollFms");
  if (!poll) return;
  try {
    const data = await poll.json("/api/fms");
    latestAircraftPayload = data.payload || null;
    const changed = JSON.stringify(data.legs || null) !== JSON.stringify(latestFms?.legs || null)
      || Boolean(data.available) !== Boolean(latestFms?.available);
    latestFms = data.available ? data : null;
    // Le tracé part de l'avion : il suit chaque relevé, pas seulement un
    // changement de plan.
    if (changed || latestFms) syncFmsRoute();
    if (changed) syncFmsAlternate();
    renderFmsCheck();
    renderFmsMirror();
  } catch (_error) {
    if (latestFms) {
      latestFms = null;
      syncFmsRoute();
      syncFmsAlternate();
      renderFmsCheck();
      renderFmsMirror();
    }
  } finally {
    poll.finish();
  }
}

/* Le plan de dégagement du FMGC, en gris, sur demande. */
let fmsAlternateVisible = localStorage.getItem("navixav-fms-alternate") === "1";

function syncFmsAlternate() {
  const button = $("map-fms-alternate");
  const legs = latestFms?.available
    ? latestFms.alternate_legs.filter((leg) => leg.lat !== null && leg.lon !== null)
    : [];
  if (button) {
    show(button, legs.length > 1);
    button.classList.toggle("active", fmsAlternateVisible);
    button.setAttribute("aria-pressed", String(fmsAlternateVisible));
  }
  const drawn = fmsAlternateVisible && legs.length > 1 && currentChart;
  MAP.setFmsAlternate(drawn ? legs.map((leg) => ({
    ...projectToChart(leg.lat, leg.lon),
    ident: leg.ident,
    discontinuity: leg.after_discontinuity,
  })) : []);
  show($("legend-fms-alternate"), Boolean(drawn));
}

function toggleFmsAlternate() {
  fmsAlternateVisible = !fmsAlternateVisible;
  try {
    localStorage.setItem("navixav-fms-alternate", fmsAlternateVisible ? "1" : "0");
  } catch (_error) {
    // Le choix vaut pour la session si le stockage local est indisponible.
  }
  syncFmsAlternate();
}

/* ---------------------------------------------- vérification et miroir MCDU */

const STAGE_RANK = { sid: 0, enroute: 1, star: 2, approach: 3 };

/*
 * Compare, ligne à ligne, ce que NaviXav prévoit et ce que le FMGC contient.
 * Les procédures se reconnaissent à leurs points : une STAR saisie au MCDU
 * met ses repères dans le plan actif. Seuls les points encore devant l'avion
 * comptent, un repère franchi n'a plus à figurer au FMGC.
 */
function fmsChecks() {
  const plan = currentPlan;
  const fms = latestFms;
  // Sans plan actif (FMGC vide, ou connecteur qui ne donne que l'écran), il
  // n'y a rien à comparer.
  if (!plan || !fms?.available || !fms.legs?.length) return [];
  const fmsIdents = new Set(fms.legs.map((leg) => leg.ident));
  const projection = latestAircraft ? projectAircraftOnFlightPath(latestAircraft) : null;
  const aheadFrom = projection && !latestAircraft.on_ground ? projection.activeIndex : 0;
  const ahead = new Set(flightGeometry.slice(aheadFrom).map((point) => point.ident));

  const same = (left, right) => String(left || "").toUpperCase() === String(right || "").toUpperCase();
  const line = (key, expected, actual, status, detail = "") => ({ key, expected, actual, status, detail });
  const compare = (key, expected, actual) => {
    if (!expected && !actual) return null;
    if (!actual) return line(key, expected, "—", "missing");
    return line(key, expected || "—", actual, !expected || same(expected, actual) ? "ok" : "differs");
  };
  const stage = (key, name) => {
    const points = flightStagePaths(plan)
      .filter((segment) => segment.stage === name)
      .flatMap((segment) => segment.points.map((point) => point.ident))
      .filter((ident) => ident && ahead.has(ident));
    if (!points.length) return null;
    const missing = points.filter((ident) => !fmsIdents.has(ident));
    if (!missing.length) return line(key, `${points.length} pts`, `${points.length} pts`, "ok");
    if (missing.length === points.length) return line(key, `${points.length} pts`, "—", "missing");
    return line(
      key, `${points.length} pts`, `${points.length - missing.length} pts`, "differs",
      missing.join(" ")
    );
  };

  const rows = [
    compare("fms_check_from_to",
      `${plan.departure?.icao || "----"}/${plan.arrival?.icao || "----"}`,
      fms.origin || fms.destination ? `${fms.origin || "----"}/${fms.destination || "----"}` : ""),
    compare("fms_check_altn", plan.alternate_icao, fms.alternate),
    compare("fms_check_flight_number", plan.callsign, fms.flight_number),
    compare("fms_check_cruise",
      plan.enroute?.cruise_altitude_ft ? `FL${Math.round(plan.enroute.cruise_altitude_ft / 100)}` : "",
      fms.cruise_level_ft ? `FL${Math.round(fms.cruise_level_ft / 100)}` : ""),
    compare("fms_check_dep_runway", plan.departure?.runway?.value, fms.origin_runway),
    stage("fms_check_sid", "sid"),
    stage("fms_check_route", "enroute"),
    stage("fms_check_star", "star"),
    stage("fms_check_approach", "approach"),
    compare("fms_check_arr_runway", plan.arrival?.runway?.value, fms.destination_runway),
  ];
  const zfw = fmsNumber(fms.weights?.zfw_kg);
  const plannedZfw = plannedZfwKg(plan);
  if (plannedZfw !== null || zfw !== null) {
    rows.push(line(
      "fms_check_zfw",
      plannedZfw !== null ? formatKg(plannedZfw) : "—",
      zfw !== null ? formatKg(zfw) : "—",
      zfw === null ? "missing" : plannedZfw === null || Math.abs(plannedZfw - zfw) <= 300 ? "ok" : "differs"
    ));
  }
  const perf = fms.perf_takeoff || {};
  const speeds = [perf.v1, perf.vr, perf.v2].map((value) => fmsNumber(value));
  rows.push(line(
    "fms_check_vspeeds", "V1/VR/V2",
    speeds.every((value) => value !== null) ? speeds.map((value) => Math.round(value)).join("/") : "—",
    speeds.every((value) => value !== null) ? "ok" : "missing"
  ));
  return rows.filter(Boolean);
}

function renderFmsCheck() {
  const host = $("fms-check");
  if (!host) return;
  host.innerHTML = "";
  const rows = fmsChecks();
  if (!rows.length) {
    host.classList.add("hidden");
    return;
  }
  host.classList.remove("hidden");
  host.append(
    el("div", "card-kicker", t("fms_check_title")),
    el("p", "fms-check-note", t("fms_check_note"))
  );
  const table = el("div", "fms-check-rows");
  const header = el("div", "fms-check-row fms-check-header");
  header.append(el("span", null, ""), el("span", null, "NaviXav"), el("span", null, "FMGC"), el("span", null, ""));
  table.append(header);
  for (const row of rows) {
    const node = el("div", `fms-check-row fms-check-${row.status}`);
    node.append(
      el("span", "fms-check-label", t(row.key)),
      el("span", "fms-check-expected", row.expected),
      el("span", "fms-check-actual", row.actual + (row.detail ? ` · ${row.detail}` : "")),
      el("span", "fms-check-status", t(`fms_check_${row.status}`))
    );
    table.append(node);
  }
  host.append(table);
}

let fmsMirrorUnit = "1";
// Noms de produits : pas de traduction.
const FMS_SOURCE_LABELS = { fenix: "Fenix EFB", fbw: "FlyByWire SimBridge", pmdg: "PMDG SDK" };

function renderFmsMirror() {
  const host = $("fms-mirror");
  if (!host) return;
  const displays = latestFms?.available ? latestFms.mcdu || {} : {};
  const units = Object.keys(displays);
  if (!units.length) {
    host.classList.add("hidden");
    host.innerHTML = "";
    return;
  }
  host.classList.remove("hidden");
  if (!displays[fmsMirrorUnit]) fmsMirrorUnit = units[0];
  // La structure est bâtie une fois ; seul l'écran est réécrit à chaque relevé,
  // pour que le choix MCDU 1 / 2 ne saute pas sous la souris.
  if (!host.querySelector(".mcdu-mirror")) {
    host.innerHTML = "";
    const head = el("div", "fms-mirror-head");
    const kicker = el("div", "card-kicker", t("fms_mirror_title"));
    kicker.id = "fms-mirror-kicker";
    head.append(kicker);
    const switcher = el("div", "fms-mirror-switch");
    for (const unit of ["1", "2"]) {
      const button = el("button", "icon-btn", `MCDU ${unit}`);
      button.type = "button";
      button.dataset.unit = unit;
      button.addEventListener("click", () => {
        fmsMirrorUnit = unit;
        renderFmsMirror();
      });
      switcher.append(button);
    }
    head.append(switcher);
    host.append(head, el("pre", "mcdu-mirror"), el("p", "fms-check-note", t("fms_mirror_note")));
  }
  for (const button of host.querySelectorAll(".fms-mirror-switch button")) {
    const available = Boolean(displays[button.dataset.unit]);
    button.disabled = !available;
    button.classList.toggle("active", button.dataset.unit === fmsMirrorUnit);
  }
  const sourceLabel = FMS_SOURCE_LABELS[latestFms.source] || "";
  const kicker = host.querySelector("#fms-mirror-kicker");
  if (kicker) kicker.textContent = sourceLabel ? `${t("fms_mirror_title")} · ${sourceLabel}` : t("fms_mirror_title");
  const screen = host.querySelector(".mcdu-mirror");
  screen.innerHTML = "";
  const display = displays[fmsMirrorUnit];
  const row = (segments, className) => {
    const node = el("div", className);
    for (const segment of segments) {
      node.append(el("span", `mcdu-${segment.color} mcdu-${segment.size}`, segment.text));
    }
    return node;
  };
  screen.append(row(display.title, "mcdu-mirror-title"));
  for (const segments of display.lines) screen.append(row(segments, "mcdu-mirror-line"));
  screen.append(row(display.scratchpad, "mcdu-mirror-scratchpad"));
}

/* --------------------------------------------- configuration avion et alarmes */

/*
 * Deux garde-fous rendent ces alarmes utilisables en vol.
 *
 * Les capacités de la cellule d'abord : une règle qui dépend du train
 * rentrant, des volets ou des aérofreins n'est évaluée que si le simulateur a
 * confirmé que l'avion en possède. Sans cette information, la règle se taît
 * plutôt que de crier sur un train fixe.
 *
 * L'anti-rebond ensuite : une condition doit tenir quelques secondes avant de
 * lever une alarme, et disparaître un moment avant de l'éteindre. Sans cela,
 * chaque franchissement de seuil — 10 000 ft, 2 000 ft AGL — ferait clignoter
 * le bandeau.
 */

const ALERTS_STORAGE_KEY = "navixav-alerts-enabled";
const ALERT_RAISE_MS = 3000;
const ALERT_CORRECTION_MS = 750;
const ALERT_BANNER_MAX = 3;
const STD_PRESSURE_HPA = 1013.25;
const LBS_TO_KG = 0.45359237;
const SEVERITY_RANK = { danger: 0, warning: 1, info: 2 };

const LIGHT_LABELS = [
  ["landing", "LDG"],
  ["taxi", "TAXI"],
  ["strobe", "STRB"],
  ["nav", "NAV"],
  ["beacon", "BCN"],
  ["logo", "LOGO"],
  ["wing", "WING"],
];

let alertsEnabled = localStorage.getItem(ALERTS_STORAGE_KEY) !== "0";
let alertPhaseMemory = null;
let currentActiveAlerts = [];
const alertStates = new Map();

function finiteOr(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Réserve finale de l'OFP ramenée en kilogrammes, l'unité de SimConnect. */
function reserveFuelKg(plan) {
  const dispatch = plan?.dispatch || {};
  const reserve = finiteOr(dispatch.reserve_fuel, 0);
  if (!reserve) return null;
  return String(dispatch.units || "").toLowerCase().startsWith("lb")
    ? reserve * LBS_TO_KG
    : reserve;
}

/**
 * Carburant à bord mesuré, ou null s'il est inconnu. `finiteOr` lit null comme
 * 0 : un avion qui ne publie pas sa quantité passerait pour un réservoir vide.
 */
function measuredFuelKg(configuration) {
  const value = configuration?.fuel_total_kg;
  return value === null || value === undefined || value === "" ? null : finiteOr(value);
}

/** Quantité de carburant de l'OFP ramenée en kilogrammes, ou null. */
function ofpFuelKg(plan, value) {
  const amount = finiteOr(value);
  if (amount === null) return null;
  return String(plan?.dispatch?.units || "").toLowerCase().startsWith("lb")
    ? amount * LBS_TO_KG
    : amount;
}

// Au-delà de cet écart latéral, l'avion n'est plus sur la route de l'OFP
// (déroutement, guidage radar prolongé) et la comparaison ne vaut plus rien.
const FUEL_MONITOR_MAX_OFF_ROUTE_NM = 30;

/**
 * Carburant que l'OFP prévoyait à bord à `remainingNm` de la destination.
 *
 * Le profil du navlog SimBrief est indexé sur la longueur de sa propre route ;
 * celle que suit NaviXav peut différer quand la SID ou la STAR ont été
 * remplacées, d'où la mise à l'échelle sur la distance totale. Sans profil, la
 * consommation d'étape est répartie uniformément : moins juste en montée, mais
 * toujours mieux qu'aucune estimation.
 */
function plannedFuelOnboardKg(plan, remainingNm, routeTotalNm) {
  const dispatch = plan?.dispatch || {};
  const remaining = finiteOr(remainingNm);
  const total = finiteOr(routeTotalNm);
  if (remaining === null || !total || total <= 0) return null;

  const profile = (Array.isArray(dispatch.fuel_profile) ? dispatch.fuel_profile : [])
    .map(([distance, fuel]) => [finiteOr(distance), ofpFuelKg(plan, fuel)])
    .filter(([distance, fuel]) => distance !== null && fuel !== null)
    .sort((first, second) => second[0] - first[0]);
  if (profile.length >= 2) {
    const profileTotal = finiteOr(dispatch.route_distance_nm, profile[0][0]);
    const scaled = Math.max(0, remaining * (profileTotal / total));
    const [firstDistance, firstFuel] = profile[0];
    if (scaled >= firstDistance) {
      // Avant le premier point du navlog : la pente de la première branche.
      const [nextDistance, nextFuel] = profile[1];
      const slope = firstDistance > nextDistance
        ? (firstFuel - nextFuel) / (firstDistance - nextDistance)
        : 0;
      return firstFuel + (Math.min(scaled, profileTotal) - firstDistance) * slope;
    }
    for (let index = 1; index < profile.length; index += 1) {
      const [distance, fuel] = profile[index];
      if (scaled < distance) continue;
      const [previousDistance, previousFuel] = profile[index - 1];
      const span = previousDistance - distance;
      const ratio = span > 0 ? (scaled - distance) / span : 0;
      return fuel + (previousFuel - fuel) * ratio;
    }
    return profile[profile.length - 1][1];
  }

  const landing = ofpFuelKg(plan, dispatch.landing_fuel);
  const trip = ofpFuelKg(plan, dispatch.trip_fuel);
  if (landing === null || trip === null || trip <= 0) return null;
  return landing + Math.min(remaining, total) * (trip / total);
}

/**
 * Suivi du carburant en vol : écart au plan et carburant estimé à destination.
 *
 * L'estimation suppose que la suite du vol consommera ce que l'OFP prévoyait :
 * l'écart constaté ici se retrouve donc tel quel à l'arrivée. Le minimum de
 * déroutement est la réserve finale augmentée du carburant de dégagement.
 */
function fuelMonitor(plan, aircraft, projection) {
  if (!plan || !aircraft || !projection || aircraft.on_ground) return null;
  if (finiteOr(projection.crossTrackNm, 0) > FUEL_MONITOR_MAX_OFF_ROUTE_NM) return null;
  const onboard = measuredFuelKg(aircraft.configuration);
  const landing = ofpFuelKg(plan, plan.dispatch?.landing_fuel);
  if (onboard === null || landing === null) return null;
  const planned = plannedFuelOnboardKg(plan, projection.remainingNm, flightRouteTotalNm);
  if (planned === null) return null;

  const deviation = onboard - planned;
  const destination = landing + deviation;
  const reserve = reserveFuelKg(plan);
  const alternate = ofpFuelKg(plan, plan.dispatch?.alternate_fuel) || 0;
  const minimum = reserve === null ? null : reserve + alternate;
  const contingency = ofpFuelKg(plan, plan.dispatch?.contingency_fuel);
  let status = "good";
  if (reserve !== null && destination < reserve) status = "danger";
  else if (minimum !== null && destination < minimum) status = "warning";
  // Le carburant de route est fait pour absorber les écarts : on ne s'en
  // inquiète qu'une fois cette marge consommée.
  const deviationStatus = contingency && deviation < -contingency ? "warning" : "good";
  return { planned, deviation, destination, minimum, status, deviationStatus };
}

/*
 * Approche stabilisée : sous le portail — 1 000 ft en IMC, 500 ft en VMC —
 * l'avion doit être configuré pour l'atterrissage, à vitesse tenue, sans
 * descendre à plus de 1 000 ft/min et, sur ILS, à moins d'un point du
 * localizer et du glide. Les mêmes critères que l'analyse après atterrissage,
 * jugés cette fois pendant l'approche, quand il est encore temps de remettre
 * les gaz. Une donnée absente n'est pas une faute : le critère est ignoré.
 */
const STABLE_GATE_IMC_FT = 1000;
const STABLE_GATE_VMC_FT = 500;
const STABLE_FLOOR_FT = 50;
const STABLE_WATCH_FT = 2500;
const STABLE_MAX_SINK_FPM = 1000;
const STABLE_SPEED_WINDOW_MS = 10000;
const STABLE_SPEED_MIN_SPAN_MS = 5000;
const STABLE_SPEED_BAND_KT = 10;
// Échelle des écrans de pilotage : deux points de part et d'autre, l'aiguille
// SimConnect en butée (127 pour le localizer, 119 pour le glide) valant deux.
const STABLE_MAX_DOTS = 1;
const ILS_FULL_SCALE_DOTS = 2;
const CDI_FULL_SCALE = 127;
const GSI_FULL_SCALE = 119;

const stabilityMemory = { imc: false, speeds: [], gateCalled: false };

function resetStabilityMemory() {
  stabilityMemory.imc = false;
  stabilityMemory.speeds = [];
  stabilityMemory.gateCalled = false;
}

/** Hauteur du portail : 1 000 ft si l'arrivée est IFR ou si l'avion a traversé des nuages. */
function stabilityGateFt(plan, imcSeen) {
  const category = String(plan?.weather?.arrival?.flight_category || "").toUpperCase();
  return imcSeen || category === "IFR" || category === "LIFR"
    ? STABLE_GATE_IMC_FT : STABLE_GATE_VMC_FT;
}

/** Écart d'une aiguille ILS en points, ou null quand elle ne dit rien. */
function ilsDots(value, fullScale) {
  const raw = finiteOr(value);
  return raw === null ? null : (Math.abs(raw) / fullScale) * ILS_FULL_SCALE_DOTS;
}

/**
 * Critères en défaut à cet instant, en notation de poste de pilotage.
 * `speeds` : relevés [instant ms, vitesse indiquée kt] des dernières secondes.
 */
function stabilityFaults({ configuration, capabilities, verticalSpeed, speeds }) {
  const faults = [];
  const config = configuration || {};
  const gear = finiteOr(config.gear_extended_pct);
  if (capabilities?.retractable_gear && gear !== null && gear < 95) faults.push("GEAR");
  if (capabilities?.flaps && config.flaps_handle_index === 0) faults.push("FLAPS");
  if (Number.isFinite(verticalSpeed) && verticalSpeed < -STABLE_MAX_SINK_FPM) {
    faults.push(`V/S ${Math.round(verticalSpeed)}`);
  }
  const samples = (speeds || []).filter(([, speed]) => Number.isFinite(speed) && speed > 0);
  if (samples.length >= 2 && samples.at(-1)[0] - samples[0][0] >= STABLE_SPEED_MIN_SPAN_MS) {
    const values = samples.map(([, speed]) => speed);
    const spread = Math.max(...values) - Math.min(...values);
    if (spread > STABLE_SPEED_BAND_KT) faults.push(`IAS Δ${Math.round(spread)} kt`);
  }
  // Les aiguilles génériques ne décrivent que le récepteur NAV1 : un avion qui
  // guide l'ILS sur un autre récepteur ne peut pas être jugé sur elles.
  const nav1 = [null, undefined, 1].includes(config.ils_receiver_index);
  if (nav1 && config.nav1_has_localizer) {
    const dots = ilsDots(config.nav1_cdi, CDI_FULL_SCALE);
    if (dots !== null && dots > STABLE_MAX_DOTS) faults.push(`LOC ${dots.toFixed(1)} DOT`);
  }
  if (nav1 && config.nav1_has_glide_slope) {
    const dots = ilsDots(config.nav1_gsi, GSI_FULL_SCALE);
    if (dots !== null && dots > STABLE_MAX_DOTS) faults.push(`G/S ${dots.toFixed(1)} DOT`);
  }
  return faults;
}

/**
 * État de stabilisation de l'approche en cours, ou null hors finale.
 * `below` : l'avion est entre le portail et 50 ft, là où les critères comptent.
 */
function stabilityState(context, now = Date.now()) {
  const inFinal = !context.onGround
    && (context.phase === t("phase_approach") || context.phase === t("phase_landing"))
    && context.aglFt !== null && context.aglFt < STABLE_WATCH_FT;
  if (!inFinal) {
    resetStabilityMemory();
    return null;
  }
  if (context.configuration?.in_cloud === true) stabilityMemory.imc = true;
  stabilityMemory.speeds.push([now, context.airspeed]);
  stabilityMemory.speeds = stabilityMemory.speeds.filter(
    ([stamp]) => now - stamp <= STABLE_SPEED_WINDOW_MS
  );
  const gate = stabilityGateFt(context.plan, stabilityMemory.imc);
  const below = context.aglFt <= gate && context.aglFt >= STABLE_FLOOR_FT;
  return {
    gate,
    below,
    faults: below ? stabilityFaults({ ...context, speeds: stabilityMemory.speeds }) : [],
  };
}

/** « Stabilized » au passage du portail ; une approche instable a son alarme. */
function announceStabilized(stability) {
  if (!stability?.below || stabilityMemory.gateCalled) return;
  stabilityMemory.gateCalled = true;
  if (!stability.faults.length) VOICE.announce([{ key: "voice_stabilized" }]);
}

function updateStabilityDisplay(stability) {
  if (!stability) {
    liveValue("flight-stability", "—");
    return;
  }
  if (!stability.below) {
    liveValue("flight-stability", tf("flight_stability_gate", { height: stability.gate }));
    return;
  }
  liveValue(
    "flight-stability",
    stability.faults.length ? stability.faults.join(" · ") : t("flight_stability_stable"),
    stability.faults.length ? "danger" : "good"
  );
}

function flightContext(aircraft, projection, phase, constraint, descent = null) {
  const configuration = aircraft?.configuration || null;
  const context = {
    aircraft,
    configuration,
    capabilities: configuration?.capabilities || null,
    plan: currentPlan,
    projection,
    phase,
    constraint,
    descent,
    fuel: fuelMonitor(currentPlan, aircraft, projection),
    // Pseudo-points du FMGC, en NM devant l'avion ; null sans plan lisible.
    fmsSpeedLimitNm: fmsPointDistanceNm(aircraft, latestFms?.speed_limit),
    fmsDecelNm: fmsPointDistanceNm(aircraft, latestFms?.decel),
    onGround: Boolean(aircraft?.on_ground),
    groundSpeed: finiteOr(aircraft?.ground_speed_kt, 0),
    verticalSpeed: finiteOr(aircraft?.vertical_speed_fpm, 0),
    airspeed: finiteOr(aircraft?.indicated_airspeed_kt, 0),
    aglFt: finiteOr(aircraft?.height_above_ground_ft),
    // L'altitude indiquée est la seule comparable aux contraintes publiées.
    altitudeFt: finiteOr(
      configuration?.indicated_altitude_ft,
      finiteOr(aircraft?.altitude_ft)
    ),
  };
  context.stability = stabilityState(context);
  context.sigmet = sigmetAhead(aircraft);
  context.turbulence = turbulenceAhead(aircraft, projection);
  return context;
}

const ALERT_RULES = [
  {
    id: "tod_prepare",
    severity: "info",
    armed: (c) => (
      !c.onGround
      && c.descent && !c.descent.leftCruise
      && c.descent.todInNm <= 50 && c.descent.todInNm > 10
    ),
    when: () => true,
    detail: (c) => `${Math.round(c.descent.todInNm)} NM`,
  },
  {
    id: "tod_imminent",
    severity: "warning",
    armed: (c) => (
      !c.onGround
      && c.descent && !c.descent.leftCruise
      && c.descent.todInNm <= 10
    ),
    when: () => true,
    detail: (c) => (
      c.descent.todInNm > 2 ? `${Math.round(c.descent.todInNm)} NM` : t("tod_now")
    ),
  },
  {
    id: "fms_speed_limit",
    severity: "warning",
    armed: (c) => (
      !c.onGround && c.fmsSpeedLimitNm !== null
      && c.fmsSpeedLimitNm <= 5 && c.fmsSpeedLimitNm > -1
    ),
    when: (c) => c.airspeed > 255,
    detail: (c) => `${Math.max(0, Math.round(c.fmsSpeedLimitNm))} NM`,
  },
  {
    id: "fms_decel",
    severity: "info",
    armed: (c) => (
      !c.onGround && c.fmsDecelNm !== null && c.fmsDecelNm <= 3 && c.fmsDecelNm > -1
    ),
    when: () => true,
    detail: (c) => `${Math.max(0, Math.round(c.fmsDecelNm))} NM`,
  },
  {
    id: "parking_brake",
    severity: "danger",
    armed: (c) => !c.onGround || c.groundSpeed > 5,
    when: (c) => c.configuration.parking_brake === true,
  },
  {
    id: "gear_not_down",
    severity: "danger",
    needs: "retractable_gear",
    armed: (c) => (
      !c.onGround
      && c.aglFt !== null && c.aglFt < 2000
      && c.verticalSpeed < -300
      && (c.phase === t("phase_approach") || c.phase === t("phase_landing"))
    ),
    when: (c) => finiteOr(c.configuration.gear_extended_pct, 100) < 95,
  },
  {
    id: "gear_not_up",
    severity: "warning",
    needs: "retractable_gear",
    armed: (c) => !c.onGround && c.aglFt !== null && c.aglFt > 1000 && c.verticalSpeed > 300,
    when: (c) => finiteOr(c.configuration.gear_extended_pct, 0) > 5,
  },
  {
    id: "flaps_not_set",
    severity: "warning",
    needs: "flaps",
    armed: (c) => !c.onGround && c.aglFt !== null && c.aglFt < 3000 && c.phase === t("phase_approach"),
    when: (c) => c.configuration.flaps_handle_index === 0,
  },
  {
    id: "flaps_still_out",
    severity: "warning",
    needs: "flaps",
    armed: (c) => !c.onGround && c.aglFt !== null && c.aglFt > 3000 && c.phase === t("phase_climb"),
    when: (c) => finiteOr(c.configuration.flaps_handle_index, 0) > 0,
  },
  {
    id: "flaps_takeoff",
    severity: "warning",
    needs: "flaps",
    armed: (c) => c.onGround && c.phase === t("phase_takeoff"),
    when: (c) => c.configuration.flaps_handle_index === 0,
  },
  {
    id: "spoilers_not_armed",
    severity: "warning",
    needs: "spoilers",
    armed: (c) => !c.onGround && c.aglFt !== null && c.aglFt < 2000 && c.phase === t("phase_approach"),
    when: (c) => c.configuration.spoilers_armed === false,
  },
  {
    id: "spoilers_out",
    severity: "warning",
    needs: "spoilers",
    armed: (c) => c.phase === t("phase_climb"),
    when: (c) => finiteOr(c.configuration.spoilers_handle_pct, 0) > 5,
  },
  {
    id: "strobe_off",
    severity: "warning",
    armed: (c) => !c.onGround || c.phase === t("phase_takeoff"),
    when: (c) => c.configuration.lights?.strobe === false,
  },
  {
    id: "beacon_off",
    severity: "warning",
    armed: (c) => c.onGround,
    when: (c) => c.configuration.lights?.beacon === false,
  },
  {
    id: "nav_lights_off",
    severity: "info",
    armed: () => true,
    when: (c) => c.configuration.lights?.nav === false,
  },
  {
    id: "taxi_light_off",
    severity: "info",
    armed: (c) => c.onGround && c.groundSpeed > 3,
    when: (c) => c.configuration.lights?.taxi === false,
  },
  {
    id: "landing_lights_off",
    severity: "warning",
    armed: (c) => (
      !c.onGround
      && c.altitudeFt !== null && c.altitudeFt < 10000
      && (c.phase === t("phase_descent") || c.phase === t("phase_approach"))
    ),
    when: (c) => c.configuration.lights?.landing === false,
  },
  {
    id: "landing_lights_on",
    severity: "info",
    armed: (c) => c.phase === t("phase_cruise") && c.altitudeFt !== null && c.altitudeFt > 10000,
    when: (c) => c.configuration.lights?.landing === true,
  },
  {
    id: "std_not_set",
    severity: "warning",
    armed: (c) => {
      const transition = finiteOr(c.plan?.departure?.transition_altitude_ft);
      return (
        !c.onGround && c.phase === t("phase_climb")
        && transition !== null && c.altitudeFt !== null
        && c.altitudeFt > transition
      );
    },
    when: (c) => {
      if (c.configuration.altimeter_std !== null
          && c.configuration.altimeter_std !== undefined) {
        return c.configuration.altimeter_std === false;
      }
      const setting = finiteOr(c.configuration.altimeter_hpa);
      return setting !== null && Math.abs(setting - STD_PRESSURE_HPA) > 0.5;
    },
  },
  {
    id: "qnh_not_set",
    severity: "warning",
    armed: (c) => {
      const level = finiteOr(c.plan?.arrival?.transition_level_ft);
      return (
        !c.onGround
        && (c.phase === t("phase_descent") || c.phase === t("phase_approach"))
        && level !== null && c.altitudeFt !== null
        && c.altitudeFt < level
      );
    },
    when: (c) => {
      if (c.configuration.altimeter_std !== null
          && c.configuration.altimeter_std !== undefined) {
        return c.configuration.altimeter_std === true;
      }
      const setting = finiteOr(c.configuration.altimeter_hpa);
      return setting !== null && Math.abs(setting - STD_PRESSURE_HPA) <= 0.5;
    },
  },
  {
    id: "selected_altitude_above",
    severity: "danger",
    // Une altitude sélectionnée nulle signifie « non exposée par cet avion » :
    // c'est elle qui conditionne la règle, pas le maître du pilote automatique.
    armed: (c) => (
      Boolean(c.constraint?.altitudeFt)
      && c.constraint.distanceNm < 15
      && finiteOr(c.configuration.selected_altitude_ft, 0) > 0
    ),
    when: (c) => (
      finiteOr(c.configuration.selected_altitude_ft, 0) > c.constraint.altitudeFt + 100
    ),
    detail: (c) => `${Math.round(c.configuration.selected_altitude_ft)} ft / ${c.constraint.altitudeFt} ft`,
  },
  {
    id: "ils_mismatch",
    severity: "warning",
    armed: (c) => (
      Boolean(finiteOr(c.plan?.arrival?.ils_frequency_mhz))
      && finiteOr(c.configuration.ils_frequency_mhz) !== null
      && (c.phase === t("phase_descent") || c.phase === t("phase_approach"))
      && finiteOr(c.projection?.remainingNm, Infinity) < 25
    ),
    when: (c) => {
      const expected = finiteOr(c.plan.arrival.ils_frequency_mhz);
      const tuned = finiteOr(c.configuration.ils_frequency_mhz);
      return tuned !== null && Math.abs(tuned - expected) > 0.005;
    },
    detail: (c) => (
      `NAV${c.configuration.ils_receiver_index || "?"} · ${finiteOr(c.configuration.ils_frequency_mhz, 0).toFixed(2)}`
      + ` / ${finiteOr(c.plan.arrival.ils_frequency_mhz).toFixed(2)}`
    ),
  },
  {
    id: "flap_overspeed",
    severity: "danger",
    armed: () => true,
    when: (c) => c.configuration.flap_speed_exceeded === true,
  },
  {
    id: "overspeed",
    severity: "danger",
    armed: () => true,
    when: (c) => c.configuration.overspeed_warning === true,
  },
  {
    id: "stall",
    severity: "danger",
    armed: (c) => !c.onGround,
    when: (c) => c.configuration.stall_warning === true,
  },
  {
    id: "anti_ice",
    severity: "warning",
    armed: (c) => {
      const temperature = finiteOr(c.configuration.total_air_temperature_c);
      return (
        !c.onGround && temperature !== null && temperature < 10
        && c.configuration.in_cloud === true
      );
    },
    when: (c) => c.configuration.engine_anti_ice === false,
  },
  {
    id: "fuel_below_reserve",
    severity: "danger",
    armed: (c) => !c.onGround && reserveFuelKg(c.plan) !== null,
    when: (c) => {
      const onboard = measuredFuelKg(c.configuration);
      return onboard !== null && onboard < reserveFuelKg(c.plan);
    },
    detail: (c) => `${Math.round(c.configuration.fuel_total_kg)} kg`,
  },
  {
    id: "fuel_destination_low",
    severity: "warning",
    armed: (c) => !c.onGround && c.fuel?.minimum !== null && c.fuel?.minimum !== undefined,
    when: (c) => c.fuel.destination < c.fuel.minimum,
    detail: (c) => `EFOB ${Math.round(c.fuel.destination)} kg · MIN ${Math.round(c.fuel.minimum)} kg`,
  },
  {
    id: "unstable_approach",
    severity: "danger",
    armed: (c) => Boolean(c.stability?.below),
    when: (c) => c.stability.faults.length > 0,
    detail: (c) => c.stability.faults.join(" · "),
  },
  {
    id: "sigmet_ahead",
    severity: "warning",
    armed: (c) => !c.onGround && Boolean(c.sigmet),
    when: () => true,
    detail: (c) => [
      sigmetSummary(c.sigmet.sigmet),
      c.sigmet.sigmet.fir,
      c.sigmet.distanceNm ? `${c.sigmet.distanceNm} NM` : t("sigmet_inside"),
    ].filter(Boolean).join(" · "),
  },
  {
    // Information, pas une alarme : prévenir la cabine, attacher les
    // passagers, envisager un autre niveau.
    id: "turbulence_ahead",
    severity: "info",
    armed: (c) => !c.onGround && Boolean(c.turbulence),
    when: () => true,
    detail: (c) => turbulenceDetail(c.turbulence),
  },
];

/** Motif d'inhibition globale, ou null si les alarmes doivent être évaluées. */
function alertsInhibition(context) {
  if (!alertsEnabled) return { key: "alerts_off" };
  if (replayActive) return { key: "alerts_replay" };
  if (!context.aircraft || !context.configuration) return { key: "alerts_no_data" };
  const rate = finiteOr(context.configuration.simulation_rate);
  if (rate !== null && Math.abs(rate - 1) > 0.05) {
    return { key: "alerts_rate", detail: `×${rate}` };
  }
  return null;
}

/** Règles en faute à cet instant, avant anti-rebond. */
function evaluateAlerts(context) {
  const hits = new Map();
  for (const rule of ALERT_RULES) {
    // Une capacité inconnue vaut absente : mieux vaut se taire que mentir.
    if (rule.needs && !context.capabilities?.[rule.needs]) continue;
    if (!rule.armed(context)) continue;
    if (!rule.when(context)) continue;
    let detail = "";
    try {
      detail = rule.detail ? rule.detail(context) : "";
    } catch (_error) {
      detail = "";
    }
    hits.set(rule.id, detail);
  }
  return hits;
}

/**
 * Applique l'anti-rebond et l'acquittement, et renvoie les alarmes à afficher.
 * Un changement de phase lève les acquittements : la situation a changé.
 */
function commitAlerts(hits, phase, now) {
  if (phase !== alertPhaseMemory) {
    alertPhaseMemory = phase;
    for (const state of alertStates.values()) state.acknowledged = false;
  }

  const active = [];
  for (const rule of ALERT_RULES) {
    let state = alertStates.get(rule.id);
    if (!state) {
      state = {
        firstSeen: 0,
        correctedAt: 0,
        active: false,
        acknowledged: false,
        detail: "",
      };
      alertStates.set(rule.id, state);
    }

    if (hits.has(rule.id)) {
      state.detail = hits.get(rule.id);
      state.correctedAt = 0;
      if (!state.firstSeen) state.firstSeen = now;
      if (!state.active && now - state.firstSeen >= ALERT_RAISE_MS) state.active = true;
    } else if (state.firstSeen) {
      if (!state.correctedAt) state.correctedAt = now;
      if (now - state.correctedAt >= ALERT_CORRECTION_MS) {
        // Une correction stable acquitte automatiquement l'alarme et la
        // réarme immédiatement pour une éventuelle nouvelle anomalie.
        state.firstSeen = 0;
        state.correctedAt = 0;
        state.active = false;
        state.acknowledged = false;
        state.detail = "";
      }
    }

    if (state.active && !state.acknowledged) {
      active.push({
        id: rule.id,
        severity: rule.severity,
        detail: state.detail,
        label: t(`alert_${rule.id}`),
        action: t(`alert_${rule.id}_action`),
      });
    }
  }

  active.sort((first, second) => SEVERITY_RANK[first.severity] - SEVERITY_RANK[second.severity]);
  return active;
}

function acknowledgeAlert(id) {
  const state = alertStates.get(id);
  if (state) state.acknowledged = true;
}

function resetAlertStates() {
  alertStates.clear();
  alertPhaseMemory = null;
}

/*
 * Annonces vocales. Chaque annonce n'est dite qu'au moment où sa condition
 * apparaît : une alarme qui reste levée, un TOD qui se rapproche ou une
 * consigne de roulage inchangée ne se répètent pas.
 */
const voiceMemory = { alerts: new Set(), todRank: 0, taxi: "" };
let voicePlanKey = null;
const TOD_VOICE_RANK = { prepare: 1, imminent: 2, now: 3 };

function resetVoiceMemory() {
  voiceMemory.alerts = new Set();
  voiceMemory.todRank = 0;
  voiceMemory.taxi = "";
}

function announceAlerts(active) {
  const current = new Set(active.map((alert) => alert.id));
  for (const alert of active) {
    if (voiceMemory.alerts.has(alert.id)) continue;
    // Une information se dit seule : la faire précéder de MASTER CAUTION
    // l'élèverait au rang d'une alarme qu'elle n'est pas.
    const parts = alert.severity === "info"
      ? [{ key: `alert_${alert.id}` }]
      : [
        { key: alert.severity === "danger" ? "master_warning" : "master_caution" },
        { key: `alert_${alert.id}` },
      ];
    VOICE.announce(parts, { priority: alert.severity === "danger" });
  }
  voiceMemory.alerts = current;
}

/** Étape vocale du TOD, ou null quand il n'y a rien à annoncer. */
function todVoiceStage(descent, phaseKey) {
  if (!descent || descent.leftCruise) return null;
  if (!["phase_climb", "phase_cruise", "phase_enroute"].includes(phaseKey)) return null;
  const distance = descent.todInNm;
  if (distance > 50) return null;
  if (distance > 10) return "prepare";
  if (distance > 2) return "imminent";
  return distance >= -2 ? "now" : null;
}

function announceTod(descent, phaseKey) {
  const stage = todVoiceStage(descent, phaseKey);
  if (!stage || TOD_VOICE_RANK[stage] <= voiceMemory.todRank) return;
  voiceMemory.todRank = TOD_VOICE_RANK[stage];
  const distance = Math.round(descent.todInNm);
  VOICE.announce([
    stage === "now" ? { key: "voice_tod_now" } : { key: `voice_tod_${stage}`, values: { distance } },
  ]);
}

/** Consigne de roulage, {key, values} ou null, dite quand elle change. */
function announceTaxi(call) {
  const fingerprint = call ? JSON.stringify(call) : "";
  if (fingerprint === voiceMemory.taxi) return;
  voiceMemory.taxi = fingerprint;
  if (call) VOICE.announce([call]);
}

/*
 * Ce qui identifie un vol d'une session à l'autre : la date de génération de
 * l'OFP SimBrief, ou l'empreinte du contenu d'un plan MSFS — MSFS réécrit son
 * CustomFlight.PLN à chaque chargement, sa date ne vaut donc rien. Sans l'un ni
 * l'autre, le vol n'existe que pour cette session.
 */
function planIdentity(plan) {
  return (
    plan.source?.plan_fingerprint
    || plan.source?.simbrief_generated_at
    || APP_SESSION_ID
  );
}

function flightLogStorageKey(plan) {
  return [
    "navixav-flight-log",
    plan.departure?.icao || "----",
    plan.arrival?.icao || "----",
    plan.callsign || "flight",
    planIdentity(plan),
  ].join(":");
}

function loadStoredFlightLog(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_error) {
    return [];
  }
}

function loadFlightLog(plan) {
  return loadStoredFlightLog(flightLogStorageKey(plan));
}

function saveFlightArchive(entries) {
  try {
    localStorage.setItem(FLIGHT_LOG_INDEX_KEY, JSON.stringify(entries));
  } catch (_error) {
    // Le vol reste enregistré même si son petit index ne peut pas être mis à jour.
  }
}

function flightArchiveEntry(plan, key, points) {
  return {
    key,
    departure: plan.departure?.icao || "----",
    arrival: plan.arrival?.icao || "----",
    callsign: plan.callsign || "",
    started_at: points[0]?.recorded_at || "",
    ended_at: points[points.length - 1]?.recorded_at || "",
    points: points.length,
    route_segments: flightStagePaths(plan).map((segment) => ({
      stage: segment.stage,
      points: segment.points.map((point) => ({
        ident: point.ident || segment.stage,
        lat: Number(point.lat),
        lon: Number(point.lon),
      })),
    })),
  };
}

function loadFlightArchive() {
  let entries = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(FLIGHT_LOG_INDEX_KEY) || "[]");
    if (Array.isArray(parsed)) entries = parsed;
  } catch (_error) {
    entries = [];
  }
  entries = entries.filter(
    (entry) => entry && typeof entry.key === "string"
  );

  // Migration des journaux créés avant l'ajout du catalogue.
  const known = new Set(entries.map((entry) => entry.key));
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index) || "";
    if (!key.startsWith("navixav-flight-log:") || known.has(key)) continue;
    const points = loadStoredFlightLog(key);
    if (points.length < 2) continue;
    const parts = key.split(":");
    entries.push({
      key,
      departure: parts[1] || "----",
      arrival: parts[2] || "----",
      callsign: parts[3] || "",
      started_at: points[0]?.recorded_at || "",
      ended_at: points[points.length - 1]?.recorded_at || "",
      points: points.length,
    });
  }

  entries = entries
    .filter((entry) => entry?.key && localStorage.getItem(entry.key) !== null)
    .sort((first, second) => String(second.ended_at).localeCompare(String(first.ended_at)));
  saveFlightArchive(entries);
  return entries;
}

function updateFlightArchive(plan, key, points) {
  const entries = loadFlightArchive().filter((entry) => entry.key !== key);
  if (points.length >= 2) entries.push(flightArchiveEntry(plan, key, points));
  entries.sort(
    (first, second) => String(second.ended_at).localeCompare(String(first.ended_at))
  );
  saveFlightArchive(entries);
  renderFlightArchive();
}

function saveFlightLog() {
  if (!currentPlan) return;
  const key = flightLogStorageKey(currentPlan);
  if (!flightLog.length) {
    localStorage.removeItem(key);
    updateFlightArchive(currentPlan, key, flightLog);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(flightLog));
    updateFlightArchive(currentPlan, key, flightLog);
  } catch (_error) {
    // Conserver tout le trajet en espaçant les anciens relevés plutôt qu'en
    // supprimant le départ du vol.
    flightLog = flightLog.filter(
      (_point, index) => index % 2 === 0 || index === flightLog.length - 1
    );
    try {
      localStorage.setItem(key, JSON.stringify(flightLog));
      updateFlightArchive(currentPlan, key, flightLog);
    } catch (_secondError) {
      // Le suivi en direct continue même si le stockage local est indisponible.
    }
  }
}

function compactFlightLog() {
  if (flightLog.length <= FLIGHT_LOG_MAX_POINTS) return;
  flightLog = flightLog.filter(
    (_point, index) => index % 2 === 0 || index === flightLog.length - 1
  );
}

function flightTrailPoints(points) {
  const trail = [];
  let previous = null;
  for (const point of points) {
    const latitude = Number(point?.latitude);
    const longitude = Number(point?.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    if (previous) {
      const plausibleDistanceNm = plausibleLegNm(previous, point);
      if (haversineNm(previous, point) > plausibleDistanceNm) {
        trail.push(null);
      }
    }

    trail.push(projectToChart(latitude, longitude));
    previous = point;
  }
  return trail;
}

/**
 * Distance maximale crédible entre deux relevés, au-delà de laquelle le
 * segment vient d'une téléportation (rechargement, slew) et non d'un vol.
 *
 */
function plausibleLegNm(previous, point) {
  const elapsedMs = (
    Date.parse(point.recorded_at || "") - Date.parse(previous.recorded_at || "")
  );
  const elapsedHours = Number.isFinite(elapsedMs) && elapsedMs > 0
    ? elapsedMs / 3_600_000
    : 0;
  const speed = Math.max(
    50,
    finiteOr(previous.ground_speed_kt, 0),
    finiteOr(point.ground_speed_kt, 0)
  );
  return elapsedHours ? Math.max(0.15, speed * elapsedHours * 4) : 2;
}

function syncMapTrail() {
  if (!currentChart) return;
  MAP.setTrail(flightTrailPoints(currentFlightTrail));
}

/**
 * Conserve uniquement en mémoire la trace du vol affiché.
 *
 * Cette liste n'est jamais écrite dans localStorage : elle disparaît à la
 * fermeture de NaviXav et ne constitue ni un historique ni un rejeu.
 */
function recordCurrentFlightTrail(aircraft) {
  if (!aircraft || !currentPlan) return;
  const planKey = flightSummaryPlanKey(currentPlan);
  if (planKey !== currentFlightTrailPlanKey) {
    currentFlightTrail = [];
    currentFlightTrailPlanKey = planKey;
    lastCurrentFlightTrailAt = 0;
  }

  const now = Date.now();
  if (now - lastCurrentFlightTrailAt < CURRENT_FLIGHT_TRAIL_INTERVAL_MS) return;
  lastCurrentFlightTrailAt = now;
  currentFlightTrail.push({
    latitude: aircraft.latitude,
    longitude: aircraft.longitude,
    ground_speed_kt: aircraft.ground_speed_kt,
    source: aircraft.source,
    recorded_at: new Date(now).toISOString(),
  });
  if (currentFlightTrail.length > CURRENT_FLIGHT_TRAIL_MAX_POINTS) {
    currentFlightTrail = currentFlightTrail.filter(
      (_point, index) => index % 2 === 0 || index === currentFlightTrail.length - 1
    );
  }
  syncMapTrail();
}

function recordFlightPoint(aircraft) {
  if (!flightRecording || replayActive || !aircraft) return;
  const now = Date.now();
  if (now - lastFlightLogAt < FLIGHT_LOG_INTERVAL_MS) return;
  lastFlightLogAt = now;
  flightLog.push({
    ...aircraft,
    recorded_at: new Date(now).toISOString(),
  });
  compactFlightLog();
  saveFlightLog();
  syncMapTrail();
  updateRecorderStatus();
}

function updateRecorderStatus() {
  const status = $("flight-recorder-status");
  if (!status) return;
  const speed = String(replaySpeed).replace(".", ",");
  const mode = replayActive
    ? `${t("recorder_replay")} ×${speed}${replaySourceLabel ? ` · ${replaySourceLabel}` : ""}`
    : flightRecording ? t("recorder_active") : t("recorder_paused");
  status.textContent = `${mode} · ${flightLog.length} ${t("points")}`;
  const toggle = $("flight-record-toggle");
  if (toggle) toggle.textContent = flightRecording ? t("pause") : t("resume");
}

function stopFlightReplay() {
  if (replayTimer) clearInterval(replayTimer);
  replayTimer = null;
  replayActive = false;
  replaySourceLabel = "";
  syncMapTrail();
  updateRecorderStatus();
}

function startFlightReplay(points = flightLog, sourceLabel = "") {
  if (points.length < 2) return;
  stopFlightReplay();
  replayActive = true;
  replaySourceLabel = sourceLabel;
  if (currentChart) {
    MAP.setTrail(flightTrailPoints(points));
  }
  let index = 0;
  replayTimer = setInterval(() => {
    if (index >= points.length) {
      stopFlightReplay();
      return;
    }
    applyAircraftState(points[index], false);
    index += 1;
  }, Math.max(50, FLIGHT_REPLAY_BASE_MS / replaySpeed));
  updateRecorderStatus();
}

function currentDebriefRouteSegments() {
  return currentPlan
    ? flightStagePaths(currentPlan).map((segment) => ({
      stage: segment.stage,
      points: segment.points.map((point) => ({
        ident: point.ident || segment.stage,
        lat: Number(point.lat),
        lon: Number(point.lon),
      })),
    }))
    : null;
}

function projectAircraftOnDebriefPath(aircraft, routeSegments) {
  if (!Array.isArray(routeSegments) || !routeSegments.length) return null;
  const latitude = Number(aircraft?.latitude);
  const longitude = Number(aircraft?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const scaleX = EARTH_RADIUS_M * Math.cos(latitude * Math.PI / 180);
  const scaleY = EARTH_RADIUS_M;
  const relative = (point) => ({
    x: (Number(point.lon) - longitude) * Math.PI / 180 * scaleX,
    y: (Number(point.lat) - latitude) * Math.PI / 180 * scaleY,
  });
  let best = null;
  for (const segment of routeSegments) {
    const points = (segment.points || []).filter((point) => (
      Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lon))
    ));
    for (let index = 0; index < points.length - 1; index += 1) {
      const start = relative(points[index]);
      const end = relative(points[index + 1]);
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lengthSquared = dx ** 2 + dy ** 2;
      const progress = lengthSquared
        ? Math.max(0, Math.min(1, -(start.x * dx + start.y * dy) / lengthSquared))
        : 0;
      const x = start.x + progress * dx;
      const y = start.y + progress * dy;
      const distanceSquared = x ** 2 + y ** 2;
      if (!best || distanceSquared < best.distanceSquared) {
        best = {
          distanceSquared,
          stage: segment.stage,
          activePoint: { ...points[index + 1], stage: segment.stage },
        };
      }
    }
  }
  return best
    ? {
      activePoint: best.activePoint,
      crossTrackNm: Math.sqrt(best.distanceSquared) / 1852,
    }
    : null;
}

function flightDebrief(points, routeSegments = currentDebriefRouteSegments()) {
  const samples = points.filter((point) => (
    Number.isFinite(Number(point?.latitude))
    && Number.isFinite(Number(point?.longitude))
  ));
  if (samples.length < 2) return null;

  let distanceNm = 0;
  let offRouteSeconds = 0;
  let maxDeviationNm = 0;
  let maxAltitudeFt = 0;
  const projections = [];

  for (let index = 0; index < samples.length; index += 1) {
    const point = samples[index];
    const projection = projectAircraftOnDebriefPath(point, routeSegments);
    projections.push(projection);
    maxAltitudeFt = Math.max(maxAltitudeFt, finiteOr(point.altitude_ft, 0));
    if (projection && !point.on_ground) {
      maxDeviationNm = Math.max(maxDeviationNm, projection.crossTrackNm);
      if (index && projection.crossTrackNm > 2) {
        const elapsed = (
          Date.parse(point.recorded_at || "")
          - Date.parse(samples[index - 1].recorded_at || "")
        ) / 1000;
        if (Number.isFinite(elapsed) && elapsed > 0 && elapsed < 60) {
          offRouteSeconds += elapsed;
        }
      }
    }
    if (!index) continue;
    const previous = samples[index - 1];
    const leg = haversineNm(previous, point);
    if (leg <= plausibleLegNm(previous, point)) distanceNm += leg;
  }

  const events = [];
  const seen = new Set();
  const addEvent = (id, index, label, detail, severity = "info") => {
    if (seen.has(id) || index < 0) return;
    seen.add(id);
    events.push({ id, index, label, detail, severity });
  };

  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const point = samples[index];
    const projection = projections[index];
    if (previous.on_ground && !point.on_ground) {
      addEvent("takeoff", index, t("event_takeoff"), `${Math.round(point.ground_speed_kt || 0)} kt`);
    }
    if (
      !seen.has("descent")
      && !point.on_ground
      && finiteOr(point.vertical_speed_fpm, 0) < -500
      && finiteOr(point.altitude_ft, 0) < maxAltitudeFt - 1000
    ) {
      addEvent(
        "descent",
        index,
        t("event_descent"),
        `${Math.round(point.altitude_ft || 0)} ft`
      );
    }
    if (
      !seen.has("approach")
      && !point.on_ground
      && projection?.activePoint?.stage === "approach"
    ) {
      addEvent(
        "approach",
        index,
        t("event_approach"),
        projection?.activePoint?.ident || ""
      );
    }
    if (!previous.on_ground && point.on_ground) {
      addEvent("landing", index, t("event_touchdown"), `${Math.round(point.ground_speed_kt || 0)} kt`);
    }

    const configuration = point.configuration || {};
    if (configuration.overspeed_warning === true) {
      addEvent("overspeed", index, t("event_overspeed"), t("simulator_alert"), "danger");
    }
    if (configuration.stall_warning === true) {
      addEvent("stall", index, t("event_stall"), t("simulator_alert"), "danger");
    }
    if (configuration.flap_speed_exceeded === true) {
      addEvent(
        "flap_overspeed",
        index,
        t("event_flap_overspeed"),
        t("simulator_alert"),
        "danger"
      );
    }

    const onFinal = !point.on_ground
      && projection?.activePoint?.stage === "approach";
    const height = finiteOr(point.height_above_ground_ft);
    if (onFinal && height !== null && height <= 1000) {
      const gear = finiteOr(configuration.gear_extended_pct);
      if (gear !== null && gear < 95) {
        addEvent(
          "gear_below_1000",
          index,
          t("event_gear_1000"),
          `${Math.round(gear)} %`,
          "warning"
        );
      }
      const verticalSpeed = finiteOr(point.vertical_speed_fpm, 0);
      if (verticalSpeed < -1200) {
        addEvent(
          "vertical_speed_below_1000",
          index,
          t("event_descent_rate_1000"),
          `${Math.round(verticalSpeed)} ft/min`,
          "warning"
        );
      }
      const airspeed = finiteOr(point.indicated_airspeed_kt);
      if (airspeed !== null && airspeed > 180) {
        addEvent(
          "speed_below_1000",
          index,
          t("event_speed_1000"),
          `${Math.round(airspeed)} kt`,
          "warning"
        );
      }
    }
  }

  const started = Date.parse(samples[0].recorded_at || "");
  const ended = Date.parse(samples.at(-1).recorded_at || "");
  return {
    samples,
    durationSeconds: Number.isFinite(started) && Number.isFinite(ended)
      ? Math.max(0, (ended - started) / 1000)
      : 0,
    distanceNm,
    offRouteSeconds,
    maxDeviationNm,
    maxAltitudeFt,
    routeAvailable: Array.isArray(routeSegments) && routeSegments.length > 0,
    events: events.sort((first, second) => first.index - second.index),
  };
}

function formatDebriefDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  return hours
    ? `${hours} h ${String(minutes).padStart(2, "0")} min`
    : `${minutes} min ${String(remaining).padStart(2, "0")} s`;
}

function renderFlightDebrief(
  points = flightLog,
  sourceLabel = t("current_flight"),
  routeSegments = currentDebriefRouteSegments()
) {
  const container = $("flight-debrief-content");
  if (!container) return;
  container.innerHTML = "";
  const debrief = flightDebrief(points, routeSegments);
  if (!debrief) {
    container.append(el(
      "p",
      "flight-archive-empty",
      t("debrief_waiting")
    ));
    return;
  }

  const heading = el("div", "flight-debrief-heading");
  heading.append(
    el("strong", null, sourceLabel),
    el(
      "span",
      null,
      t("debrief_thresholds")
    )
  );
  container.append(heading);

  const stats = el("div", "flight-debrief-stats");
  for (const [label, value] of [
    [t("duration"), formatDebriefDuration(debrief.durationSeconds)],
    [t("actual_distance"), `${debrief.distanceNm.toFixed(1)} NM`],
    [
      t("max_deviation"),
      debrief.routeAvailable ? `${debrief.maxDeviationNm.toFixed(1)} NM` : "—",
    ],
    [
      t("off_route_time"),
      debrief.routeAvailable ? formatDebriefDuration(debrief.offRouteSeconds) : "—",
    ],
    [t("maximum_altitude"), `${Math.round(debrief.maxAltitudeFt)} ft`],
  ]) {
    const card = el("article", "flight-live-stat");
    card.append(el("div", "stat-label", label), el("div", "stat-value", value));
    stats.append(card);
  }
  container.append(stats);

  const timeline = el("div", "flight-debrief-timeline");
  if (!debrief.events.length) {
    timeline.append(el("p", "flight-archive-empty", t("no_notable_event")));
  }
  for (const event of debrief.events) {
    const row = el("button", "flight-debrief-event");
    row.type = "button";
    row.dataset.severity = event.severity;
    const time = debrief.samples[event.index]?.recorded_at;
    const description = el("span", "flight-debrief-event-body");
    description.append(
      el("strong", null, event.label),
      el(
        "span",
        null,
        [time ? new Date(time).toLocaleTimeString(displayLocale()) : "", event.detail]
          .filter(Boolean)
          .join(" · ")
      )
    );
    row.append(el("span", "flight-debrief-event-mark", "▶"), description);
    row.title = t("replay_sequence");
    row.addEventListener("click", () => {
      const start = Math.max(0, event.index - 6);
      const end = Math.min(debrief.samples.length, event.index + 13);
      startFlightReplay(
        debrief.samples.slice(start, end),
        `${sourceLabel} · ${event.label}`
      );
    });
    timeline.append(row);
  }
  container.append(timeline);
}

function renderFlightArchive() {
  const container = $("flight-archive-list");
  if (!container) return;
  container.innerHTML = "";
  const entries = loadFlightArchive();
  if (!entries.length) {
    container.append(el("p", "flight-archive-empty", t("no_archived_flight")));
    return;
  }

  for (const entry of entries) {
    const row = el("article", "flight-archive-row");
    const description = el("div", "flight-archive-description");
    description.append(
      el("strong", null, `${entry.departure} → ${entry.arrival}`),
      el(
        "span",
        null,
        [
          entry.callsign,
          entry.ended_at ? new Date(entry.ended_at).toLocaleString(displayLocale()) : "",
          `${entry.points} points`,
        ].filter(Boolean).join(" · ")
      )
    );
    const actions = el("div", "flight-archive-actions");
    const analyse = el("button", "icon-btn", t("debrief"));
    analyse.type = "button";
    analyse.addEventListener("click", () => {
      const sameRoute = (
        entry.departure === currentPlan?.departure?.icao
        && entry.arrival === currentPlan?.arrival?.icao
      );
      renderFlightDebrief(
        loadStoredFlightLog(entry.key),
        `${entry.departure} → ${entry.arrival}`,
        entry.route_segments || (sameRoute ? currentDebriefRouteSegments() : null)
      );
      $("flight-debrief")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const replay = el("button", "icon-btn", t("replay"));
    replay.type = "button";
    replay.addEventListener("click", () => {
      startFlightReplay(
        loadStoredFlightLog(entry.key),
        `${entry.departure} → ${entry.arrival}`
      );
    });
    actions.append(analyse, replay);
    row.append(description, actions);
    container.append(row);
  }
}

function flightSummaryPlanKey(plan) {
  return [
    plan.departure?.icao || "----",
    plan.arrival?.icao || "----",
    plan.callsign || "flight",
    planIdentity(plan),
  ].join(":");
}

/*
 * Le carnet est tenu par le service, dans logbook.json : il survit à une
 * réinstallation et la tablette lit le même. Seule la fenêtre du PC l'écrit ;
 * l'interface en garde une copie en mémoire pour l'afficher sans attendre.
 */
let flightSummaries = [];
let flightSummariesLoaded = false;
let logbookStats = null;
let logbookWrite = Promise.resolve();
let logbookRefreshTimer = null;

function loadFlightSummaries() {
  return flightSummaries.slice();
}

function adoptLogbook(payload) {
  if (!Array.isArray(payload?.entries)) return;
  flightSummaries = payload.entries;
  logbookStats = payload.stats || null;
  flightSummariesLoaded = true;
  renderFlightSummaries();
}

function saveFlightSummaries(entries) {
  if (latestStatus?.remote_client) {
    // La tablette ne fait que lire : le PC aura écrit le même vol, relu ici.
    scheduleLogbookRefresh();
    return;
  }
  flightSummaries = entries.slice(0, FLIGHT_SUMMARY_MAX_ENTRIES);
  // Avant la première lecture, le service ne connaît pas encore ce carnet :
  // le remplacer effacerait les vols déjà enregistrés. initLogbook les fusionne.
  if (!flightSummariesLoaded) return;
  const snapshot = flightSummaries.slice();
  logbookWrite = logbookWrite
    .then(() => fetch("/api/logbook", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries: snapshot }),
    }))
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      if (payload?.stats) logbookStats = payload.stats;
      renderLogbookStats();
    })
    .catch(() => {
      // Le vol reste affiché ; la prochaine écriture enverra le carnet entier.
    });
}

function scheduleLogbookRefresh(delayMs = 5000) {
  if (logbookRefreshTimer) return;
  logbookRefreshTimer = setTimeout(async () => {
    logbookRefreshTimer = null;
    try {
      adoptLogbook(await fetch("/api/logbook", { cache: "no-store" }).then((r) => r.json()));
    } catch (_error) {
      // La tablette garde le carnet qu'elle a déjà.
    }
  }, delayMs);
}

/** Vols que l'ancien stockage du WebView conservait, à reprendre une fois. */
function legacyFlightSummaries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FLIGHT_SUMMARY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_error) {
    return [];
  }
}

async function initLogbook() {
  try {
    let payload = await fetch("/api/logbook", { cache: "no-store" }).then((r) => r.json());
    const pending = [...legacyFlightSummaries(), ...flightSummaries];
    if (pending.length && !latestStatus?.remote_client) {
      const response = await fetch("/api/logbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: pending }),
      });
      if (response.ok) {
        payload = await response.json();
        try {
          localStorage.removeItem(FLIGHT_SUMMARY_KEY);
        } catch (_error) {
          // La reprise est idempotente : un vol déjà connu n'est pas dupliqué.
        }
      }
    }
    adoptLogbook(payload);
  } catch (_error) {
    // Sans service, le carnet affiché reste vide plutôt que faux.
  }
}

function summaryDistance(points) {
  let distanceNm = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if (haversineNm(previous, point) <= plausibleLegNm(previous, point)) {
      distanceNm += haversineNm(previous, point);
    }
  }
  return distanceNm;
}

/** Très anciens journaux détaillés : ramenés à un résumé, puis repris par initLogbook. */
function migrateDetailedFlightLogs() {
  const summaries = legacyFlightSummaries();
  const existing = new Set(summaries.map((entry) => entry.id));
  let archive = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(FLIGHT_LOG_INDEX_KEY) || "[]");
    if (Array.isArray(parsed)) archive = parsed;
  } catch (_error) {
    archive = [];
  }
  const archiveByKey = new Map(archive.map((entry) => [entry?.key, entry]));
  const legacyKeys = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index) || "";
    if (key.startsWith("navixav-flight-log:")) legacyKeys.push(key);
  }
  if (!legacyKeys.length) return;

  for (const key of legacyKeys) {
    const points = loadStoredFlightLog(key);
    const metadata = archiveByKey.get(key) || {};
    if (points.length >= 2 && !existing.has(`legacy:${key}`)) {
      const parts = key.split(":");
      const startedAt = metadata.started_at || points[0]?.recorded_at || "";
      const endedAt = metadata.ended_at || points.at(-1)?.recorded_at || "";
      summaries.push({
        id: `legacy:${key}`,
        departure: metadata.departure || parts[1] || "----",
        arrival: metadata.arrival || parts[2] || "----",
        callsign: metadata.callsign || parts[3] || "",
        started_at: startedAt,
        ended_at: endedAt,
        duration_seconds: Math.max(
          0,
          (Date.parse(endedAt) - Date.parse(startedAt)) / 1000 || 0
        ),
        distance_nm: summaryDistance(points),
        max_altitude_ft: points.reduce(
          (maximum, point) => Math.max(maximum, finiteOr(point.altitude_ft, 0)),
          0
        ),
      });
    }
    localStorage.removeItem(key);
  }
  localStorage.removeItem(FLIGHT_LOG_INDEX_KEY);
  try {
    localStorage.setItem(FLIGHT_SUMMARY_KEY, JSON.stringify(summaries));
  } catch (_error) {
    // Les journaux détaillés sont déjà résumés : rien d'autre à préserver.
  }
}

async function purgeFlightHistory() {
  const legacyKeys = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index) || "";
    if (key.startsWith("navixav-flight-log:")) legacyKeys.push(key);
  }
  for (const key of legacyKeys) localStorage.removeItem(key);
  localStorage.removeItem(FLIGHT_LOG_INDEX_KEY);
  localStorage.removeItem(FLIGHT_SUMMARY_KEY);
  try {
    const response = await fetch("/api/logbook", { method: "DELETE" });
    if (response.ok) {
      adoptLogbook(await response.json());
      return;
    }
  } catch (_error) {
    // L'affichage suit ce que le service a réellement effacé.
  }
  renderFlightSummaries();
}

async function exportLogbook() {
  if (latestStatus?.remote_client) {
    const link = document.createElement("a");
    link.href = "/api/logbook.csv";
    link.download = "NaviXav-logbook.csv";
    link.click();
    return;
  }
  try {
    const response = await fetch("/api/logbook/export", {
      method: "POST",
      headers: { "X-NaviXav-Logbook": "export" },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || response.statusText);
    if (!payload.cancelled) showBanner("info", t("logbook_exported"), [payload.file || ""]);
  } catch (error) {
    showBanner("error", t("logbook_export_failed"), [String(error.message || error)]);
  }
}

function storeCompletedFlightSummary(summary) {
  const entries = loadFlightSummaries().filter((entry) => entry.id !== summary.id);
  entries.unshift(summary);
  saveFlightSummaries(entries);
  renderFlightSummaries();
}

function updateFlightSummary(aircraft) {
  if (!aircraft || !currentPlan) return;
  const now = Date.now();
  const previous = previousFlightSummarySample;
  const tookOff = previous?.on_ground === true && aircraft.on_ground === false;
  const landed = previous?.on_ground === false && aircraft.on_ground === true;

  if (!activeFlightSummary && (tookOff || aircraft.on_ground === false)) {
    const startedAt = new Date(now).toISOString();
    activeFlightSummary = {
      id: `${flightSummaryPlanKey(currentPlan)}:${now}`,
      plan_key: flightSummaryPlanKey(currentPlan),
      departure: currentPlan.departure?.icao || "----",
      arrival: currentPlan.arrival?.icao || "----",
      callsign: currentPlan.callsign || "",
      // L'appareil réellement chargé, à défaut celui du plan : c'est lui que
      // comptent les statistiques par avion.
      aircraft: aircraft.title || currentPlan.aircraft_name || currentPlan.aircraft || "",
      flight_number: latestFms?.available ? latestFms.flight_number || "" : "",
      started_at: startedAt,
      ended_at: startedAt,
      duration_seconds: 0,
      distance_nm: 0,
      max_altitude_ft: Math.max(0, finiteOr(aircraft.altitude_ft, 0)),
      last_position: aircraft,
      last_sampled_at: startedAt,
    };
    lastFlightSummaryAt = 0;
  }

  const due = now - lastFlightSummaryAt >= FLIGHT_SUMMARY_INTERVAL_MS;
  if (activeFlightSummary && (due || landed)) {
    const sampledAt = new Date(now).toISOString();
    const previousPoint = {
      ...activeFlightSummary.last_position,
      recorded_at: activeFlightSummary.last_sampled_at,
    };
    const currentPoint = { ...aircraft, recorded_at: sampledAt };
    activeFlightSummary.distance_nm += summaryDistance([previousPoint, currentPoint]);
    activeFlightSummary.max_altitude_ft = Math.max(
      activeFlightSummary.max_altitude_ft,
      finiteOr(aircraft.altitude_ft, 0)
    );
    activeFlightSummary.ended_at = sampledAt;
    activeFlightSummary.duration_seconds = Math.max(
      0,
      (Date.parse(sampledAt) - Date.parse(activeFlightSummary.started_at)) / 1000
    );
    activeFlightSummary.last_position = aircraft;
    activeFlightSummary.last_sampled_at = sampledAt;
    lastFlightSummaryAt = now;
  }

  if (activeFlightSummary && landed) {
    const { plan_key, last_position, last_sampled_at, ...completed } = activeFlightSummary;
    // La chronologie commence au roulage, avant que le résumé n'existe : elle
    // est rattachée entière au vol terminé, pas seulement depuis le décollage.
    completed.events = storedFlightEvents();
    // Temps d'escale au départ, s'il a été suivi avec GSX.
    const turnaround = TURNAROUND.report();
    if (turnaround) completed.turnaround = turnaround;
    storeCompletedFlightSummary(completed);
    activeFlightSummary = null;
    lastFlightSummaryAt = 0;
  }
  previousFlightSummarySample = aircraft;
}

function formatFlightSummaryDuration(seconds) {
  const totalMinutes = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${minutes} min`;
}

function formatLogbookHours(seconds) {
  const minutes = Math.max(0, Math.round(finiteOr(seconds, 0) / 60));
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** Totaux, atterrissages et habitudes, calculés par le service sur tout le carnet. */
function renderLogbookStats() {
  const container = $("logbook-stats");
  if (!container) return;
  container.innerHTML = "";
  const stats = logbookStats;
  show(container, Boolean(stats?.flights));
  const exportButton = $("flight-summary-export");
  if (exportButton) exportButton.disabled = !stats?.flights;
  if (!stats?.flights) return;

  const tiles = el("div", "flight-summary-metrics logbook-totals");
  const landings = stats.landings || {};
  const best = landings.best;
  for (const [label, value] of [
    [t("logbook_flights"), String(stats.flights)],
    [t("logbook_hours"), formatLogbookHours(stats.total_duration_seconds)],
    [t("distance"), `${Math.round(finiteOr(stats.total_distance_nm, 0)).toLocaleString(displayLocale())} NM`],
    ...(landings.count ? [
      [t("logbook_average_touchdown"), `${landings.average_rate_fpm} ft/min`],
      [t("logbook_average_score"), `${landings.average_score ?? "—"}/100`],
    ] : []),
    ...(best ? [[
      t("logbook_best_landing"),
      [`${best.rate_fpm} ft/min`, `${best.score}/100`, [best.airport, best.runway].filter(Boolean).join(" ")]
        .filter(Boolean).join(" · "),
    ]] : []),
  ]) {
    const tile = el("span");
    tile.append(el("small", null, label), el("b", null, value));
    tiles.append(tile);
  }
  container.append(tiles);

  const lists = el("div", "logbook-lists");
  if (stats.aircraft?.length) {
    const block = el("div");
    block.append(el("h3", null, t("logbook_top_aircraft")));
    const list = el("ol");
    for (const row of stats.aircraft) {
      list.append(el(
        "li",
        null,
        `${row.name} — ${tf("logbook_flight_count", { count: row.flights })} · ${formatLogbookHours(row.duration_seconds)}`
      ));
    }
    block.append(list);
    lists.append(block);
  }
  if (stats.airports?.length) {
    const block = el("div");
    block.append(el("h3", null, t("logbook_top_airports")));
    const list = el("ol");
    for (const row of stats.airports) {
      list.append(el("li", null, `${row.icao} — ${tf("logbook_visit_count", { count: row.visits })}`));
    }
    block.append(list);
    lists.append(block);
  }
  if (lists.childElementCount) container.append(lists);
}

function renderFlightSummaries() {
  renderLogbookStats();
  const container = $("flight-summary-list");
  if (!container) return;
  container.innerHTML = "";
  const entries = loadFlightSummaries();
  const purge = $("flight-summary-purge");
  if (purge) purge.disabled = entries.length === 0;
  if (!entries.length) {
    container.append(el("p", "flight-summary-empty", t("no_completed_flights")));
    return;
  }

  for (const entry of entries) {
    const row = el("article", "flight-summary-row");
    const heading = el("div", "flight-summary-heading");
    heading.append(
      el("strong", null, `${entry.departure} → ${entry.arrival}`),
      el(
        "span",
        null,
        [
          entry.callsign,
          entry.flight_number && entry.flight_number !== entry.callsign
            ? `FMGC ${entry.flight_number}` : "",
          entry.ended_at ? new Date(entry.ended_at).toLocaleString(displayLocale()) : "",
        ]
          .filter(Boolean)
          .join(" · ")
      )
    );
    const metrics = el("div", "flight-summary-metrics");
    for (const [label, value] of [
      [t("duration"), formatFlightSummaryDuration(entry.duration_seconds || 0)],
      [t("distance"), `${finiteOr(entry.distance_nm, 0).toFixed(1)} NM`],
      [t("max_altitude"), `${Math.round(finiteOr(entry.max_altitude_ft, 0))} ft`],
      ...(entry.fmgc_eta ? [[t("eta_fmgc"), entry.fmgc_eta]] : []),
      ...(entry.landing ? [[
        t("landing_touchdown"),
        `${entry.landing.rate_fpm} ft/min · ${entry.landing.score}/100`,
      ]] : []),
    ]) {
      const metric = el("span");
      metric.append(el("small", null, label), el("b", null, value));
      metrics.append(metric);
    }
    row.append(heading, metrics);

    if (entry.landing) {
      const analyse = el("button", "icon-btn", t("landing_open"));
      analyse.type = "button";
      analyse.addEventListener("click", () => openLandingDialog(entry.landing, {
        departure: entry.departure,
        arrival: entry.arrival,
        callsign: entry.callsign,
        aircraft: "",
      }));
      heading.append(analyse);
    }

    // Les vols enregistrés avant cette version n'ont pas de chronologie : le
    // bouton n'apparaît que lorsqu'il y a quelque chose à rejouer.
    const events = Array.isArray(entry.events) ? entry.events : [];
    if (events.length) {
      const timeline = el("div", "flight-summary-events hidden");
      const toggle = el("button", "icon-btn", t("events_replay"));
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        const opened = timeline.classList.contains("hidden");
        if (opened && !timeline.childElementCount) {
          const endedAt = Date.parse(entry.ended_at) || Date.now();
          timeline.append(flightEventGroups(flightEventSegments(events, endedAt)));
        }
        show(timeline, opened);
        toggle.setAttribute("aria-expanded", opened ? "true" : "false");
      });
      heading.append(toggle);
      row.append(timeline);
    }
    container.append(row);
  }
}

/* ---------------------------------------------------- analyse d'atterrissage */

/*
 * Le service calcule l'analyse au toucher, à partir des valeurs que MSFS fige
 * au contact du sol. L'interface l'affiche une fois, la rattache au vol que le
 * carnet vient de clore et dessine à la demande l'image à partager. Rien ne
 * quitte la machine sans un geste du pilote.
 */
const LANDING_SEEN_KEY = "navixav-landing-seen";
const LANDING_SUMMARY_MATCH_MS = 3 * 60 * 1000;
const LANDING_CARD_SIZE = { width: 1200, height: 630 };
const LANDING_TDZ_M = [150, 600, 900];
let lastLandingSignature = "";
let displayedLanding = null;

function landingContext(plan) {
  return {
    departure: plan?.departure?.icao || "----",
    arrival: plan?.arrival?.icao || "----",
    callsign: plan?.callsign || "",
    aircraft: plan?.aircraft_name || plan?.aircraft || "",
  };
}

function handleLandingReport(report) {
  if (!report?.touched_down_at) return;
  const signature = `${report.touched_down_at}:${report.bounces}:${report.final}`;
  if (signature === lastLandingSignature) return;
  lastLandingSignature = signature;
  const context = landingContext(currentPlan);
  attachLandingToSummary(report);

  let seen = "";
  try {
    seen = localStorage.getItem(LANDING_SEEN_KEY) || "";
  } catch (_error) {
    seen = "";
  }
  if (seen !== report.touched_down_at) {
    try {
      localStorage.setItem(LANDING_SEEN_KEY, report.touched_down_at);
    } catch (_error) {
      // L'analyse s'affiche quand même ; elle pourrait seulement réapparaître.
    }
    openLandingDialog(report, context);
  } else if (
    $("landing-dialog").open
    && displayedLanding?.report.touched_down_at === report.touched_down_at
  ) {
    // Un rebond ou la fin de la fenêtre de rebond complète l'analyse ouverte.
    openLandingDialog(report, displayedLanding.context);
  }
}

/** Rattache l'analyse au vol que le carnet a clos au même moment. */
function attachLandingToSummary(report) {
  const touchedAt = Date.parse(report.touched_down_at);
  if (!Number.isFinite(touchedAt)) return;
  const entries = loadFlightSummaries();
  const entry = entries.find((candidate) => (
    Math.abs(Date.parse(candidate.ended_at) - touchedAt) <= LANDING_SUMMARY_MATCH_MS
  ));
  if (!entry) return;
  entry.landing = report;
  saveFlightSummaries(entries);
  renderFlightSummaries();
}

function landingGradeTone(grade) {
  if (grade === "soft" || grade === "smooth") return "good";
  if (grade === "firm") return "warning";
  return "danger";
}

function formatLandingNumber(value, digits = 0) {
  return Number(value).toLocaleString(displayLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Lignes de mesure, dans l'ordre où un instructeur les lirait. */
function landingMetrics(report) {
  const rows = [];
  if (report.runway) {
    rows.push([t("landing_runway"), `${report.airport} ${report.runway}`]);
  }
  if (Number.isFinite(report.distance_from_threshold_m)) {
    const zone = report.in_touchdown_zone ? t("landing_in_tdz") : t("landing_outside_tdz");
    rows.push([
      t("landing_threshold_distance"),
      `${formatLandingNumber(report.distance_from_threshold_m)} m · ${zone}`,
    ]);
  }
  if (Number.isFinite(report.centerline_offset_m)) {
    const offset = Math.abs(report.centerline_offset_m);
    const side = offset < 0.5
      ? ""
      : ` ${report.centerline_offset_m > 0 ? t("landing_right") : t("landing_left")}`;
    rows.push([t("landing_centerline"), `${formatLandingNumber(offset, 1)} m${side}`]);
  }
  if (Number.isFinite(report.pitch_deg)) {
    rows.push([t("landing_pitch"), `${formatLandingNumber(report.pitch_deg, 1)}°`]);
  }
  if (Number.isFinite(report.bank_deg)) {
    rows.push([t("landing_bank"), `${formatLandingNumber(Math.abs(report.bank_deg), 1)}°`]);
  }
  const speeds = [
    Number.isFinite(report.indicated_airspeed_kt) ? `IAS ${report.indicated_airspeed_kt} kt` : "",
    Number.isFinite(report.ground_speed_kt) ? `GS ${report.ground_speed_kt} kt` : "",
  ].filter(Boolean);
  if (speeds.length) rows.push([t("landing_speeds"), speeds.join(" · ")]);
  if (Number.isFinite(report.headwind_kt) && Number.isFinite(report.crosswind_kt)) {
    const along = report.headwind_kt >= 0 ? t("landing_headwind") : t("landing_tailwind");
    rows.push([
      t("landing_wind"),
      `${along} ${Math.abs(report.headwind_kt)} kt · ${t("landing_crosswind")} ${Math.abs(report.crosswind_kt)} kt`,
    ]);
  }
  rows.push([t("landing_bounces"), String(report.bounces || 0)]);
  return rows;
}

/** Piste vue de dessus : zone de toucher et point de contact, à l'échelle. */
function landingRunwayStrip(report) {
  const svgNs = "http://www.w3.org/2000/svg";
  const length = finiteOr(report.runway_length_m);
  const distance = finiteOr(report.distance_from_threshold_m);
  if (!length || distance === null) return null;
  const width = 600, height = 70, margin = 10;
  const scale = (width - margin * 2) / length;
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("class", "landing-strip");
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `${t("landing_threshold_distance")} ${formatLandingNumber(distance)} m`
  );
  const add = (tag, attributes) => {
    const node = document.createElementNS(svgNs, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    svg.append(node);
    return node;
  };
  add("rect", { x: margin, y: 20, width: width - margin * 2, height: 30, rx: 3, class: "landing-strip-runway" });
  add("rect", {
    x: margin + LANDING_TDZ_M[0] * scale, y: 20,
    width: (LANDING_TDZ_M[1] - LANDING_TDZ_M[0]) * scale, height: 30,
    class: "landing-strip-tdz",
  });
  add("line", { x1: margin, y1: 35, x2: width - margin, y2: 35, class: "landing-strip-axis" });
  const halfWidth = 22.5;
  const offset = Math.max(-1, Math.min(1, finiteOr(report.centerline_offset_m, 0) / halfWidth));
  add("circle", {
    cx: margin + Math.max(0, Math.min(length, distance)) * scale,
    cy: 35 + offset * 15,
    r: 6,
    class: `landing-strip-point is-${landingGradeTone(report.grade)}`,
  });
  return svg;
}

function openLandingDialog(report, context) {
  displayedLanding = { report, context };
  const dialog = $("landing-dialog");
  $("landing-subtitle").textContent = [
    `${context.departure} → ${context.arrival}`,
    context.callsign,
    report.aircraft || context.aircraft,
  ].filter(Boolean).join(" · ");
  $("landing-message").textContent = "";

  const body = $("landing-body");
  body.innerHTML = "";
  const tone = landingGradeTone(report.grade);
  const hero = el("div", "landing-hero");
  const rate = el("div", "landing-rate");
  rate.append(
    el("small", null, t("landing_rate")),
    el("strong", null, `${formatLandingNumber(report.rate_fpm)} ft/min`)
  );
  const grade = el("span", `landing-grade is-${tone}`, t(`landing_grade_${report.grade}`));
  const score = el("div", "landing-score");
  score.append(el("small", null, t("landing_score")), el("strong", null, `${report.score}/100`));
  hero.append(rate, grade, score);
  body.append(hero);
  if (report.rate_source === "sampled") {
    body.append(el("p", "landing-note", t("landing_rate_sampled")));
  }

  const strip = landingRunwayStrip(report);
  if (strip) body.append(strip);

  const metrics = el("div", "flight-summary-metrics landing-metrics");
  for (const [label, value] of landingMetrics(report)) {
    const metric = el("span");
    metric.append(el("small", null, label), el("b", null, value));
    metrics.append(metric);
  }
  body.append(metrics);

  const stability = el("ul", "landing-stability");
  for (const [key, value] of Object.entries(report.stability || {})) {
    const state = value === true ? "good" : value === false ? "danger" : "unknown";
    const item = el("li", `is-${state}`);
    item.append(
      el("span", "landing-stability-mark", value === true ? "✓" : value === false ? "✗" : "—"),
      el("span", null, t(`landing_stab_${key}`))
    );
    stability.append(item);
  }
  body.append(el("h3", "landing-section", t("landing_stability")), stability);

  if (!dialog.open) dialog.showModal();
}

/* Image de partage : 1200 × 630, le format que Discord, Reddit et les réseaux
   affichent sans recadrer. */
function landingCardColors(tone) {
  return { good: "#34d399", warning: "#fbbf24", danger: "#fb7185" }[tone];
}

function drawLandingCard(report, context) {
  const { width, height } = LANDING_CARD_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const tone = landingCardColors(landingGradeTone(report.grade));

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#070b14");
  background.addColorStop(1, "#12306b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const text = (value, x, y, size, color, weight = 400, align = "left") => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };

  text("NaviXav", 60, 78, 30, "#38bdf8", 700);
  text(t("landing_title"), 60, 112, 22, "#92a2c4");
  text(`${context.departure} → ${context.arrival}`, width - 60, 78, 34, "#e8eefc", 700, "right");
  text(
    [context.callsign, report.aircraft || context.aircraft].filter(Boolean).join(" · ").slice(0, 60),
    width - 60, 112, 20, "#92a2c4", 400, "right"
  );

  text(t("landing_rate"), 60, 190, 22, "#92a2c4");
  text(formatLandingNumber(report.rate_fpm), 60, 290, 110, "#e8eefc", 700);
  ctx.font = `700 110px ${font}`;
  const rateWidth = ctx.measureText(formatLandingNumber(report.rate_fpm)).width;
  text("ft/min", 60 + rateWidth + 16, 290, 32, "#92a2c4");
  text(t(`landing_grade_${report.grade}`), 60, 340, 34, tone, 700);

  // Note sur 100, dans un anneau proportionnel.
  const cx = width - 170, cy = 255, radius = 90;
  ctx.lineWidth = 16;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = tone;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * report.score / 100);
  ctx.stroke();
  text(String(report.score), cx, cy + 18, 56, "#e8eefc", 700, "center");
  text(t("landing_score"), cx, cy + radius + 46, 20, "#92a2c4", 400, "center");

  const metrics = landingMetrics(report).slice(0, 6);
  const columnWidth = (width - 120) / 3;
  metrics.forEach(([label, value], index) => {
    const x = 60 + (index % 3) * columnWidth;
    const y = 400 + Math.floor(index / 3) * 64;
    text(label, x, y, 18, "#92a2c4");
    text(String(value).slice(0, 34), x, y + 28, 23, "#e8eefc", 600);
  });

  const length = finiteOr(report.runway_length_m);
  const distance = finiteOr(report.distance_from_threshold_m);
  if (length && distance !== null) {
    const left = 60, right = width - 60, top = 545, stripHeight = 34;
    const scale = (right - left) / length;
    ctx.fillStyle = "#5d6b85";
    ctx.fillRect(left, top, right - left, stripHeight);
    ctx.fillStyle = "rgba(52, 211, 153, 0.28)";
    ctx.fillRect(left + LANDING_TDZ_M[0] * scale, top, (LANDING_TDZ_M[1] - LANDING_TDZ_M[0]) * scale, stripHeight);
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, top + stripHeight / 2);
    ctx.lineTo(right, top + stripHeight / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const offset = Math.max(-1, Math.min(1, finiteOr(report.centerline_offset_m, 0) / 22.5));
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(
      left + Math.max(0, Math.min(length, distance)) * scale,
      top + stripHeight / 2 + offset * (stripHeight / 2 - 4),
      9, 0, Math.PI * 2
    );
    ctx.fill();
  }

  const date = new Date(report.touched_down_at);
  text(
    Number.isNaN(date.getTime()) ? "" : date.toLocaleString(displayLocale()),
    60, height - 18, 16, "#64748b"
  );
  text(t("landing_card_footer"), width - 60, height - 18, 16, "#64748b", 400, "right");
  return canvas;
}

function landingCardBlob() {
  if (!displayedLanding) return Promise.resolve(null);
  const canvas = drawLandingCard(displayedLanding.report, displayedLanding.context);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

function landingCardName() {
  const { report, context } = displayedLanding;
  const stamp = String(report.touched_down_at || "").replace(/[^0-9]/g, "").slice(0, 12);
  return `NaviXav-${context.departure}-${context.arrival}-${stamp}.png`;
}

async function copyLandingCard() {
  const message = $("landing-message");
  try {
    const blob = await landingCardBlob();
    if (!blob || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      throw new Error("clipboard");
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    message.textContent = t("landing_copied");
  } catch (_error) {
    message.textContent = t("landing_copy_failed");
  }
}

async function saveLandingCard() {
  const message = $("landing-message");
  const button = $("landing-save");
  button.disabled = true;
  try {
    const blob = await landingCardBlob();
    if (!blob) throw new Error("canvas");
    if (latestStatus?.remote_client) {
      // Sur tablette, le navigateur enregistre lui-même le fichier.
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = landingCardName();
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      message.textContent = t("landing_saved");
      return;
    }
    const response = await fetch(
      `/api/landing/card?${new URLSearchParams({ name: landingCardName() })}`,
      {
        method: "POST",
        headers: { "Content-Type": "image/png", "X-NaviXav-Landing": "save" },
        body: blob,
      }
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || response.statusText);
    if (!payload.cancelled) message.textContent = t("landing_saved");
  } catch (_error) {
    message.textContent = t("landing_save_failed");
  } finally {
    button.disabled = false;
  }
}

function liveValue(id, value, status = "") {
  const node = $(id);
  if (!node) return;
  node.textContent = value;
  node.closest(".flight-live-stat")?.setAttribute("data-status", status);
}

/**
 * Affiche la fréquence attendue, ou efface la pastille.
 *
 * `tuned` note simplement l'accord entre ce qui est attendu et ce qui est
 * composé. Aucun état d'alerte : rester sur la clairance en début de roulage
 * est normal, et une pastille qui crierait au désaccord finirait ignorée.
 */
function updateExpectedFrequency(aircraft, phaseKey) {
  const pill = $("flight-radio-expected");
  if (!pill) return;
  const expected = expectedFrequency(currentPlan, phaseKey, aircraft);
  show(pill, Boolean(expected));
  if (!expected) return;
  pill.textContent = `${expected.code} ${expected.mhz.toFixed(3)}`;
  const dialled = aircraft?.configuration?.com1_frequency_mhz;
  pill.dataset.tuned = Number.isFinite(dialled)
    && Math.abs(dialled - expected.mhz) <= RADIO_MATCH_MHZ ? "yes" : "no";
}

/* ------------------------------------------------- rendu de la configuration */

function describeGear(configuration, capabilities) {
  if (capabilities && !capabilities.retractable_gear) {
    return { text: t("cfg_gear_fixed"), status: "" };
  }
  const extended = finiteOr(configuration.gear_extended_pct);
  if (extended === null) return { text: "—", status: "" };
  if (extended >= 99) return { text: t("cfg_gear_down"), status: "good" };
  if (extended <= 1) return { text: t("cfg_gear_up"), status: "" };
  return { text: t("cfg_gear_transit"), status: "warning" };
}

function flapDetentLabels(aircraft, plan, positions) {
  const identity = [
    aircraft?.title,
    plan?.aircraft,
    plan?.aircraft_name,
  ].filter(Boolean).join(" ").toUpperCase();

  // SimConnect expose un index et un nombre de positions, mais pas le nom
  // inscrit à côté de chaque cran. Les profils connus ne sont appliqués que
  // lorsque le nombre de positions déclaré par l'avion correspond.
  const isAirbus = (
    identity.includes("AIRBUS")
    || /\bA(?:19|20|21|30|31|32|33|34|35|38)[A-Z0-9]*\b/.test(identity)
  );
  // Deux familles d'Airbus coexistent, et c'est le nombre de positions
  // déclarées qui les sépare. Certains exposent deux états SimConnect pour le
  // même cran physique 1 — configuration 1 en vol, 1+F au sol — et annoncent
  // donc six positions ; l'interface affiche alors la position de la manette,
  // pas le sous-état aérodynamique. Les autres s'en tiennent aux cinq crans
  // réels. Appliquer la table à six entrées à ces derniers décalait tout
  // au-dessus du cran 1 : la manette sur 2 s'affichait « 1 ».
  if (isAirbus && positions >= 6) {
    return ["0", "1", "1", "2", "3", "FULL"];
  }
  if (isAirbus && positions === 5) {
    return ["0", "1", "2", "3", "FULL"];
  }

  const isBoeing737 = (
    identity.includes("BOEING 737")
    || /\b(?:B73[3-9]|B3[789]M)\b/.test(identity)
  );
  if (isBoeing737 && positions === 9) {
    return ["UP", "1", "2", "5", "10", "15", "25", "30", "40"];
  }

  const isBoeing747 = (
    identity.includes("BOEING 747")
    || /\bB74[1-8]\b/.test(identity)
  );
  if (isBoeing747 && positions === 7) {
    return ["UP", "1", "5", "10", "20", "25", "30"];
  }

  const isOtherBoeingWidebody = (
    identity.includes("BOEING 757")
    || identity.includes("BOEING 767")
    || identity.includes("BOEING 777")
    || identity.includes("BOEING 787")
    || /\bB(?:75[2-3]|76[2-4]|77[A-Z0-9]|78[A-Z0-9])\b/.test(identity)
  );
  if (isOtherBoeingWidebody && positions === 7) {
    return ["UP", "1", "5", "15", "20", "25", "30"];
  }

  return null;
}

function describeFlaps(configuration, capabilities, aircraft, plan) {
  if (capabilities && !capabilities.flaps) {
    return { text: t("cfg_none"), status: "" };
  }
  const index = finiteOr(configuration.flaps_handle_index);
  if (index === null) return { text: "—", status: "" };
  const positions = finiteOr(capabilities?.flap_positions, 0);
  // MSFS compte la position lisse : quatre crans utiles sur cinq positions.
  const steps = positions > 1 ? positions - 1 : 0;
  const detents = flapDetentLabels(aircraft, plan, positions);
  if (index === 0) {
    // Le premier cran porte le marquage du constructeur : « 0 » chez Airbus.
    // Là où il vaut UP, c'est le libellé traduit qui reste affiché.
    const retracted = detents?.[0];
    return {
      text: retracted && retracted !== "UP" ? retracted : t("cfg_flaps_up"),
      status: "",
    };
  }
  const extended = finiteOr(configuration.flaps_extended_pct);
  // Le marquage suit toujours l'index résolu par la source temps réel. Utiliser
  // une ancienne extension physique à 100 % maintenait abusivement FULL
  // pendant toute la rentrée des volets.
  const detent = detents?.[Math.round(index)];
  if (detent) return { text: detent, status: "good" };

  // Avion sans profil connu — et il y en aura toujours. Le rang de la manette
  // reste lisible sur n'importe quelle aile, et l'angle mesuré dit ce que ce
  // cran vaut : c'est d'ailleurs le marquage même de la plupart des leviers
  // hors Airbus. Le pourcentage ne sert que si l'angle manque.
  const angle = finiteOr(configuration.flaps_angle_deg);
  const position = steps ? `${index} / ${steps}` : String(index);
  const measured = angle !== null && angle >= 1
    ? `${Math.round(angle)}°`
    : (extended !== null ? `${Math.round(extended)} %` : null);
  return {
    text: [position, measured].filter(Boolean).join(" · "),
    status: "good",
  };
}

function describeSpoilers(configuration, capabilities) {
  const handle = finiteOr(configuration.spoilers_handle_pct);
  if (configuration.spoilers_armed === true) {
    return { text: t("cfg_spoilers_armed"), status: "good" };
  }
  if (handle !== null && handle > 5) {
    return { text: `${Math.round(handle)} %`, status: "warning" };
  }
  if (capabilities && !capabilities.spoilers) {
    return { text: t("cfg_none"), status: "" };
  }
  if (handle === null) return { text: "—", status: "" };
  return { text: t("cfg_spoilers_retracted"), status: "" };
}

function describeParkingBrake(configuration) {
  if (configuration.parking_brake === null || configuration.parking_brake === undefined) {
    return { text: "—", status: "" };
  }
  return configuration.parking_brake
    ? { text: t("cfg_brake_set"), status: "warning" }
    : { text: t("cfg_brake_released"), status: "good" };
}

function describeAltimeter(configuration) {
  const setting = finiteOr(configuration.altimeter_hpa);
  const explicitStd = configuration.altimeter_std;
  if (setting === null && explicitStd !== true) return { text: "—", status: "" };
  const standard = explicitStd === true || (
    explicitStd !== false && setting !== null
    && Math.abs(setting - STD_PRESSURE_HPA) <= 0.5
  );
  const qnh = setting !== null ? ` · QNH ${Math.round(setting)} hPa` : "";
  return {
    text: standard ? `STD${qnh}` : `QNH ${Math.round(setting)} hPa`,
    status: "",
  };
}

/*
 * Tous les avions ne câblent pas « AUTOPILOT MASTER » : un A320 modifié
 * annonce NAV tenu alors que le maître reste à faux. Les modes sont donc lus
 * un par un, sans exiger le maître au préalable.
 */
function describeAutopilot(configuration) {
  const modes = [];
  if (configuration.autopilot_master) modes.push("AP");
  if (configuration.autothrottle_active) modes.push("A/THR");
  if (configuration.autopilot_nav_lock) modes.push("NAV");
  if (configuration.autopilot_approach_hold) modes.push("APPR");
  if (configuration.autopilot_glideslope_hold) modes.push("G/S");
  if (!modes.length) return { text: t("cfg_ap_off"), status: "" };
  return { text: modes.join(" · "), status: "good" };
}

function describeSelectedAltitude(configuration) {
  const selected = finiteOr(configuration.selected_altitude_ft);
  if (selected === null || selected <= 0) return { text: "—", status: "" };
  return { text: `${Math.round(selected)} ft`, status: "" };
}

function describeFuel(configuration, plan) {
  const onboard = measuredFuelKg(configuration);
  if (onboard === null) return { text: "—", status: "" };
  const reserve = reserveFuelKg(plan);
  if (reserve === null) return { text: `${Math.round(onboard)} kg`, status: "" };
  const margin = onboard - reserve;
  return {
    text: `${Math.round(onboard)} kg`,
    status: margin < 0 ? "danger" : margin < reserve * 0.25 ? "warning" : "good",
  };
}

function describeWind(configuration) {
  const direction = finiteOr(configuration.wind_direction_deg);
  const speed = finiteOr(configuration.wind_speed_kt);
  if (direction === null || speed === null) return { text: "—", status: "" };
  return {
    text: `${String(Math.round(direction)).padStart(3, "0")}° / ${Math.round(speed)} kt`,
    status: "",
  };
}

function updateLights(configuration) {
  const container = $("flight-lights");
  if (!container) return;
  container.innerHTML = "";
  const lights = configuration?.lights || {};
  let activeCount = 0;
  let knownCount = 0;
  for (const [key, label] of LIGHT_LABELS) {
    const state = lights[key];
    if (state === true) activeCount += 1;
    if (state === true || state === false) knownCount += 1;
    const chip = el("span", "light-chip", label);
    // L'état ne repose pas sur la seule couleur : le texte reste lisible et
    // l'attribut est exposé aux lecteurs d'écran.
    chip.dataset.state = state === true ? "on" : state === false ? "off" : "unknown";
    chip.setAttribute(
      "aria-label",
      `${label} · ${t(state === true ? "cfg_light_on" : state === false ? "cfg_light_off" : "cfg_unknown")}`
    );
    container.append(chip);
  }
  const summary = $("flight-lights-summary");
  if (summary) {
    summary.textContent = `${activeCount} / ${knownCount || LIGHT_LABELS.length}`;
    summary.title = `${activeCount} ${t("cfg_light_on")}`;
  }
}

function updateConfigurationBlock(aircraft) {
  const section = $("flight-config");
  if (!section) return;
  const configuration = aircraft?.configuration || null;
  const capabilities = configuration?.capabilities || null;

  const unavailable = $("flight-config-unavailable");
  show(unavailable, !configuration);
  show($("flight-config-body"), Boolean(configuration));
  if (!configuration) return;

  const entries = [
    ["flight-cfg-gear", describeGear(configuration, capabilities)],
    [
      "flight-cfg-flaps",
      describeFlaps(configuration, capabilities, aircraft, currentPlan),
    ],
    ["flight-cfg-spoilers", describeSpoilers(configuration, capabilities)],
    ["flight-cfg-brake", describeParkingBrake(configuration)],
    ["flight-cfg-altimeter", describeAltimeter(configuration)],
    ["flight-cfg-autopilot", describeAutopilot(configuration)],
    ["flight-cfg-selected", describeSelectedAltitude(configuration)],
    ["flight-cfg-fuel", describeFuel(configuration, currentPlan)],
    ["flight-cfg-wind", describeWind(configuration)],
  ];
  for (const [id, description] of entries) {
    liveValue(id, description.text, description.status);
  }
  updateLights(configuration);
}

/* ---------------------------------------------------- services d'escale GSX */

/*
 * Le détail de l'escale vit dans le module Escale. Le Suivi du vol n'en garde
 * qu'une ligne — le service en cours et son avancement — et un accès au
 * module ; elle n'apparaît qu'au sol, quand GSX tourne.
 */
const GSX_SUMMARY_ORDER = ["deboarding", "boarding", "refueling", "catering", "departure"];

function gsxSummaryText(services) {
  const running = GSX_SUMMARY_ORDER.find(
    (key) => services[key] === "active" || services[key] === "requested"
  );
  const parts = [];
  if (running) {
    parts.push(`${t(`gsx_${running}`)} · ${t(`gsx_state_${services[running]}`)}`);
    const planned = finiteOr(services.passengers_planned);
    if (running === "boarding" && planned) {
      parts.push(`${Math.round(finiteOr(services.passengers_boarded, 0))}/${planned} pax`);
      const cargo = finiteOr(services.cargo_boarded_pct);
      if (cargo !== null) parts.push(t("gsx_cargo").replace("{value}", Math.round(cargo)));
    }
    if (running === "deboarding" && planned) {
      parts.push(`${Math.round(finiteOr(services.passengers_deboarded, 0))}/${planned} pax`);
    }
    if (running === "refueling" && services.fuel_hose_connected === true) parts.push(t("gsx_hose"));
  } else if (services.boarding === "completed") {
    parts.push(`${t("gsx_boarding")} · ${t("gsx_state_completed")}`);
  } else {
    parts.push(t("ta_gsx_idle"));
  }
  return parts.join(" · ");
}

function updateGroundServicesBlock(aircraft) {
  const section = $("flight-gsx");
  if (!section) return;
  const services = aircraft?.ground_services || null;
  show(section, Boolean(services));
  if (!services) return;
  const summary = $("flight-gsx-summary");
  if (summary) summary.textContent = gsxSummaryText(services);
}

/* ------------------------------------------------------ chronologie du vol */

/*
 * La chronologie n'observe rien de plus que le bloc de configuration : elle
 * compare deux états successifs et retient ce qui a changé. Trois règles la
 * rendent lisible en vol.
 *
 * L'anti-rebond d'abord : un cran de volets traverse plusieurs positions
 * pendant sa course, et un levier relâché oscille. Un changement n'entre au
 * journal qu'après être resté stable, comme pour les alarmes.
 *
 * Le premier échantillon ensuite : la configuration trouvée à l'ouverture du
 * plan n'est pas un changement. Seule la phase ouvre la chronologie, pour lui
 * donner une origine ; le reste est mémorisé en silence.
 *
 * Les clés enfin : un événement conserve la clé de traduction et ses valeurs
 * brutes, jamais un libellé. Un vol enregistré en français se relit en
 * anglais, et les marquages constructeur — UP, FULL, FL350 — ne bougent pas.
 */

const FLIGHT_EVENT_LIGHT_KEYS = {
  landing: "evt_light_landing",
  taxi: "evt_light_taxi",
  strobe: "evt_light_strobe",
  nav: "evt_light_nav",
  beacon: "evt_light_beacon",
  logo: "evt_light_logo",
  wing: "evt_light_wing",
};

/** Marquage inscrit sur le levier de volets, à défaut le rang de la manette. */
function flapMarking(aircraft, index) {
  const rank = Math.round(finiteOr(index, 0));
  const capabilities = aircraft?.configuration?.capabilities || null;
  const detents = flapDetentLabels(
    aircraft,
    currentPlan,
    finiteOr(capabilities?.flap_positions, 0)
  );
  return detents?.[rank] || (rank === 0 ? "UP" : String(rank));
}

/** Piste retenue pour le décollage ou l'atterrissage, sans invention. */
function flightEventRunway(landed) {
  const planned = landed
    ? currentPlan?.arrival?.runway?.value
    : currentPlan?.departure?.runway?.value;
  return String(planned || currentChart?.highlight_runway || "").trim();
}

function flightEventWind(aircraft) {
  const direction = finiteOr(aircraft?.configuration?.wind_direction_deg);
  const speed = finiteOr(aircraft?.configuration?.wind_speed_kt);
  if (direction === null || speed === null) return "";
  return `${String(Math.round(direction)).padStart(3, "0")}°/${Math.round(speed)} kt`;
}

function flightEventAltitude(aircraft) {
  const altitude = standardAltitude(aircraft);
  if (altitude === null) return "";
  const transition = finiteOr(
    currentPlan?.departure?.transition_altitude_ft,
    finiteOr(currentPlan?.arrival?.transition_level_ft, 5000)
  );
  return altitude >= transition
    ? `FL${String(Math.round(altitude / 100)).padStart(3, "0")}`
    : `${Math.round(altitude)} ft`;
}

/* Une phase se lit avec la grandeur qui la définit : le taux en montée et en
   descente, la vitesse au sol et au décollage, le niveau partout ailleurs. */
function flightEventPhaseValue(phaseKey, aircraft) {
  if (phaseKey === "phase_climb" || phaseKey === "phase_descent") {
    const rate = finiteOr(aircraft?.vertical_speed_fpm);
    if (rate !== null) {
      const rounded = Math.round(rate / 50) * 50;
      return `${rounded > 0 ? "+" : ""}${rounded} ft/min`;
    }
  }
  if (["phase_takeoff", "phase_landing", "phase_taxi_out", "phase_taxi_in"].includes(phaseKey)) {
    const speed = finiteOr(
      aircraft?.indicated_airspeed_kt,
      finiteOr(aircraft?.ground_speed_kt)
    );
    if (speed !== null) return `${Math.round(speed)} kt`;
  }
  return flightEventAltitude(aircraft);
}

/*
 * Un observateur lit une valeur discrète et stable — jamais un pourcentage qui
 * bouge en continu — puis décrit la transition. `read` rend `null` quand le
 * simulateur ne publie pas la donnée : rien n'est alors observé, et surtout
 * rien n'est inventé sur un avion à train fixe ou sans aérofreins.
 */
const FLIGHT_EVENT_WATCHERS = [
  {
    key: "phase",
    kind: "phase",
    read: (_aircraft, phaseKey) => phaseKey || null,
    describe: (_previous, value, aircraft) => ({
      key: "evt_phase",
      value: flightEventPhaseValue(value, aircraft),
    }),
  },
  {
    key: "ground",
    kind: "runway",
    read: (aircraft) => (
      aircraft?.on_ground === true || aircraft?.on_ground === false
        ? Boolean(aircraft.on_ground)
        : null
    ),
    describe: (_previous, landed, aircraft) => {
      const runway = flightEventRunway(landed);
      const base = landed ? "evt_landing" : "evt_takeoff";
      return {
        key: runway ? `${base}_runway` : base,
        params: { runway },
        value: flightEventWind(aircraft),
      };
    },
  },
  {
    key: "gear",
    kind: "config",
    read: (aircraft) => {
      const configuration = aircraft?.configuration;
      if (!configuration) return null;
      if (configuration.capabilities && !configuration.capabilities.retractable_gear) {
        return null;
      }
      const extended = finiteOr(configuration.gear_extended_pct);
      if (extended === null) return null;
      if (extended >= 99) return "down";
      if (extended <= 1) return "up";
      return "transit";
    },
    describe: (_previous, value) => ({
      key: `evt_gear_${value}`,
      value: value === "down" ? "DOWN" : value === "up" ? "UP" : "",
    }),
  },
  {
    key: "flaps",
    kind: "config",
    read: (aircraft) => {
      const configuration = aircraft?.configuration;
      if (!configuration) return null;
      if (configuration.capabilities && !configuration.capabilities.flaps) return null;
      const index = finiteOr(configuration.flaps_handle_index);
      return index === null ? null : Math.round(index);
    },
    describe: (previous, value, aircraft) => {
      const angle = finiteOr(aircraft?.configuration?.flaps_angle_deg);
      const marking = flapMarking(aircraft, value);
      const measured = angle !== null && angle >= 1 ? `${Math.round(angle)}°` : marking;
      if (value === 0) return { key: "evt_flaps_up", value: marking };
      return {
        key: "evt_flaps_set",
        params: { from: flapMarking(aircraft, previous ?? 0), to: marking },
        value: measured,
      };
    },
  },
  {
    key: "spoilers",
    kind: "config",
    read: (aircraft) => {
      const configuration = aircraft?.configuration;
      if (!configuration) return null;
      if (configuration.spoilers_armed === true) return "armed";
      if (configuration.capabilities && !configuration.capabilities.spoilers) return null;
      const handle = finiteOr(configuration.spoilers_handle_pct);
      if (handle === null) return null;
      return handle > 5 ? "extended" : "retracted";
    },
    describe: (_previous, value, aircraft) => ({
      key: `evt_spoilers_${value}`,
      value: value === "extended"
        ? `${Math.round(finiteOr(aircraft?.configuration?.spoilers_handle_pct, 0))} %`
        : "",
    }),
  },
  {
    key: "brake",
    kind: "config",
    read: (aircraft) => {
      const parking = aircraft?.configuration?.parking_brake;
      return parking === true || parking === false ? parking : null;
    },
    describe: (_previous, value) => ({
      key: value ? "evt_brake_set" : "evt_brake_released",
    }),
  },
  {
    key: "autopilot",
    kind: "auto",
    read: (aircraft) => {
      if (!aircraft?.configuration) return null;
      // Les modes sont des sigles de cockpit : ils ne se traduisent pas et
      // font donc une valeur stable, comparable d'un échantillon au suivant.
      const description = describeAutopilot(aircraft.configuration);
      return description.status === "good" ? description.text : "";
    },
    // Les modes tiennent dans la colonne de droite : les répéter dans le
    // libellé écrivait deux fois la même chose sur la même ligne.
    describe: (_previous, value) => (
      value ? { key: "evt_ap_modes", value } : { key: "evt_ap_off" }
    ),
  },
  ...Object.entries(FLIGHT_EVENT_LIGHT_KEYS).map(([light, labelKey]) => ({
    key: `light:${light}`,
    kind: "lights",
    read: (aircraft) => {
      const state = aircraft?.configuration?.lights?.[light];
      return state === true || state === false ? state : null;
    },
    describe: (_previous, value) => ({
      key: value ? "evt_light_on" : "evt_light_off",
      params: { light: labelKey },
    }),
  })),
];

function resetFlightEvents() {
  flightEvents = [];
  flightEventSequence = 0;
  flightEventStates.clear();
  collapsedFlightEventGroups.clear();
  flightEventsRenderKey = "";
}

function appendFlightEvent(watcher, previous, value, aircraft, occurredAt) {
  const description = watcher.describe(previous, value, aircraft);
  if (!description) return;
  flightEventSequence += 1;
  flightEvents.push({
    id: flightEventSequence,
    at: new Date(occurredAt).toISOString(),
    phase: flightEventStates.get("phase")?.value || "phase_offline",
    kind: watcher.kind,
    key: description.key,
    params: description.params || {},
    value: description.value || "",
  });
  if (flightEvents.length > FLIGHT_EVENT_MAX) {
    flightEvents.splice(0, flightEvents.length - FLIGHT_EVENT_MAX);
  }
}

function updateFlightEvents(aircraft, phaseKey) {
  if (!aircraft || !currentPlan) return;
  const now = Date.now();
  for (const watcher of FLIGHT_EVENT_WATCHERS) {
    const value = watcher.read(aircraft, phaseKey);
    if (value === null || value === undefined) continue;
    const state = flightEventStates.get(watcher.key);
    if (!state) {
      flightEventStates.set(watcher.key, { value, pending: value, since: now });
      if (watcher.kind === "phase") appendFlightEvent(watcher, null, value, aircraft, now);
      continue;
    }
    if (value === state.value || value !== state.pending) {
      state.pending = value;
      state.since = now;
      continue;
    }
    if (now - state.since < FLIGHT_EVENT_CONFIRM_MS) continue;
    const previous = state.value;
    // L'heure retenue est celle du premier échantillon qui portait la nouvelle
    // valeur, pas celle de sa confirmation : la chronologie doit coïncider avec
    // le vol, pas avec le délai que s'accorde l'anti-rebond.
    const observedAt = state.since;
    state.value = value;
    state.since = now;
    appendFlightEvent(watcher, previous, value, aircraft, observedAt);
  }
}

/* Le journal conservé avec le résumé garde d'abord les jalons — phases,
   décollage, atterrissage — puis complète avec la configuration la plus
   récente. Un vol de trois heures tient ainsi dans quelques kilo-octets. */
function storedFlightEvents() {
  if (flightEvents.length <= FLIGHT_EVENT_STORED_MAX) return flightEvents.slice();
  const isMilestone = (event) => event.kind === "phase" || event.kind === "runway";
  const milestones = flightEvents.filter(isMilestone);
  const room = Math.max(0, FLIGHT_EVENT_STORED_MAX - milestones.length);
  const kept = new Set(
    flightEvents.filter((event) => !isMilestone(event)).slice(-room).map((event) => event.id)
  );
  return flightEvents
    .filter((event) => isMilestone(event) || kept.has(event.id))
    .slice(-FLIGHT_EVENT_STORED_MAX);
}

function flightEventLabel(event) {
  if (event.kind === "phase") return tf("evt_phase", { phase: t(event.phase) });
  const params = { ...(event.params || {}) };
  if (params.light) params.light = t(params.light);
  return tf(event.key, params);
}

function formatFlightEventClock(milliseconds) {
  // L'heure d'un vol se lit sur vingt-quatre heures dans toutes les langues :
  // un « 08:36:54 AM » ne se compare à aucune horloge de cockpit.
  return new Date(milliseconds).toLocaleTimeString(displayLocale(), {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatFlightEventDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  return total < 60 ? `${total} s` : formatFlightSummaryDuration(total);
}

/** Découpe la chronologie en segments de phase, du plus ancien au plus récent. */
function flightEventSegments(events, endedAt) {
  const segments = [];
  for (const event of events) {
    const last = segments.at(-1);
    if (last && last.phase === event.phase) {
      last.events.push(event);
      continue;
    }
    segments.push({ phase: event.phase, from: Date.parse(event.at), events: [event] });
  }
  for (const [index, segment] of segments.entries()) {
    segment.to = Math.max(segment.from, segments[index + 1]?.from ?? endedAt);
  }
  return segments;
}

/*
 * Le ruban donne au vol sa forme d'ensemble : chaque phase occupe la largeur
 * du temps qu'elle a duré, et chaque événement y laisse une marque à sa place.
 * C'est ce que la liste seule ne montre jamais — une montée deux fois plus
 * longue que prévu se voit avant d'être lue.
 */
function renderFlightEventRibbon(node, segments) {
  node.innerHTML = "";
  if (!segments.length) {
    node.append(el("p", "flight-events-ribbon-empty", t("events_waiting")));
    return;
  }
  for (const [index, segment] of segments.entries()) {
    const span = Math.max(1, segment.to - segment.from);
    const cell = el("div", "flight-events-phase");
    // L'échelle est compressée en racine carrée. Proportionnelle au temps, une
    // croisière d'une heure réduisait le décollage à quelques pixels et son
    // nom à une lettre ; la racine garde l'ordre des durées lisible tout en
    // laissant une phase brève occuper une place où elle se lit encore.
    cell.style.flexGrow = String(Math.sqrt(span / 1000));
    if (index === segments.length - 1) cell.dataset.current = "true";
    cell.title = `${t(segment.phase)} · ${formatFlightEventDuration(span / 1000)}`;
    cell.append(el("span", "flight-events-phase-name", t(segment.phase)));
    const track = el("span", "flight-events-phase-track");
    for (const event of segment.events) {
      const tick = el("span", "flight-events-tick");
      tick.dataset.kind = event.kind;
      const ratio = (Date.parse(event.at) - segment.from) / span;
      tick.style.left = `${Math.min(100, Math.max(0, ratio * 100))}%`;
      tick.title = `${formatFlightEventClock(Date.parse(event.at))} · ${flightEventLabel(event)}`;
      track.append(tick);
    }
    cell.append(track);
    node.append(cell);
  }
}

/** Journal groupé par phase, du plus récent au plus ancien. */
function flightEventGroups(segments) {
  const fragment = document.createDocumentFragment();
  for (const segment of [...segments].reverse()) {
    const group = el("div", "flight-events-group");
    const groupId = `${segment.phase}:${segment.from}`;
    const collapsed = collapsedFlightEventGroups.has(groupId);
    if (collapsed) group.classList.add("is-collapsed");

    const head = el("button", "flight-events-group-head");
    head.type = "button";
    head.setAttribute("aria-expanded", collapsed ? "false" : "true");
    head.append(el("span", "flight-events-group-name", t(segment.phase)));
    head.append(el(
      "span",
      "flight-events-group-meta",
      `${formatFlightEventClock(segment.from)} · ${formatFlightEventDuration((segment.to - segment.from) / 1000)}`
    ));
    head.addEventListener("click", () => {
      const hidden = group.classList.toggle("is-collapsed");
      head.setAttribute("aria-expanded", hidden ? "false" : "true");
      if (hidden) collapsedFlightEventGroups.add(groupId);
      else collapsedFlightEventGroups.delete(groupId);
    });
    group.append(head);

    const body = el("div", "flight-events-group-body");
    for (const event of [...segment.events].reverse()) {
      const row = el("div", "flight-events-row");
      row.dataset.kind = event.kind;
      const occurredAt = Date.parse(event.at);
      const time = el("time", "flight-events-time", formatFlightEventClock(occurredAt));
      time.dateTime = event.at;
      // La marque ne porte pas d'information seule : le libellé dit toujours
      // ce qui a changé, la forme ne fait que trier l'œil.
      const mark = el("span", "flight-events-mark");
      mark.setAttribute("aria-hidden", "true");
      row.append(time, mark, el("span", "flight-events-label", flightEventLabel(event)));
      if (event.value) row.append(el("span", "flight-events-value", event.value));
      body.append(row);
    }
    group.append(body);
    fragment.append(group);
  }
  return fragment;
}

function renderFlightEvents() {
  const ribbon = $("flight-events-ribbon");
  const list = $("flight-events-list");
  if (!ribbon || !list) return;
  const segments = flightEventSegments(flightEvents, Date.now());
  renderFlightEventRibbon(ribbon, segments);

  const count = $("flight-events-count");
  if (count) count.textContent = String(flightEvents.length);

  // La liste ne se reconstruit qu'à l'arrivée d'un événement ou au changement
  // de langue : sans cela, chaque seconde effacerait le défilement en cours.
  const renderKey = `${displayLocale()}:${flightEvents.length}:${flightEvents.at(-1)?.id || 0}`;
  if (renderKey === flightEventsRenderKey) return;
  flightEventsRenderKey = renderKey;
  list.innerHTML = "";
  if (!flightEvents.length) {
    list.append(el("p", "flight-events-empty", t("events_empty")));
    return;
  }
  list.append(flightEventGroups(segments));
}

function buildFlightEventsSection() {
  const section = el("section", "flight-events");
  const head = el("div", "flight-events-head");
  const heading = el("div");
  heading.append(el("div", "card-kicker", t("events_kicker")));
  heading.append(el("h2", null, t("events_title")));
  head.append(heading);
  const count = el("span", "flight-events-count", "0");
  count.id = "flight-events-count";
  count.title = t("events_count_title");
  head.append(count);
  section.append(head);

  const ribbon = el("div", "flight-events-ribbon");
  ribbon.id = "flight-events-ribbon";
  ribbon.setAttribute("aria-label", t("events_ribbon_label"));
  section.append(ribbon);

  const list = el("div", "flight-events-list");
  list.id = "flight-events-list";
  list.setAttribute("role", "log");
  list.setAttribute("aria-live", "polite");
  section.append(list);
  return section;
}

/* -------------------------------------------------------- rendu des alarmes */

function updateGlobalFlightAlert(active) {
  const warning = $("global-flight-alert");
  if (!warning) return;
  warning.innerHTML = "";
  if (!active.length) {
    show(warning, false);
    return;
  }

  const first = active[0];
  const master = t(first.severity === "danger" ? "master_warning" : "master_caution");
  const remaining = active.length > 1 ? ` · +${active.length - 1}` : "";
  warning.dataset.severity = first.severity;
  warning.append(el("span", "global-flight-alert-mark", "!"));
  const body = el("span", "global-flight-alert-body");
  body.append(el("strong", null, master));
  body.append(el("span", null, `${first.label}${remaining}`));
  warning.append(body);
  warning.setAttribute(
    "aria-label",
    `${master}. ${first.label}. ${t("tab_flight")}`
  );
  show(warning, true);
}

function updateAlertsDisplay(context) {
  const banner = $("flight-alerts");
  const master = $("flight-alert-master");
  if (!banner || !master) return;

  banner.innerHTML = "";
  const inhibition = alertsInhibition(context);
  if (inhibition) {
    resetAlertStates();
    currentActiveAlerts = [];
    announceAlerts([]);
    updateGlobalFlightAlert([]);
    master.dataset.severity = "none";
    master.textContent = inhibition.detail
      ? `${t(inhibition.key)} ${inhibition.detail}`
      : t(inhibition.key);
    return;
  }

  const active = commitAlerts(
    evaluateAlerts(context),
    context.phase,
    performance.now()
  );
  currentActiveAlerts = active;
  announceAlerts(active);

  if (!active.length) {
    updateGlobalFlightAlert([]);
    master.dataset.severity = "ok";
    master.textContent = t("alerts_none");
    return;
  }

  master.dataset.severity = active[0].severity;
  master.textContent = `${t(
    active[0].severity === "danger" ? "master_warning" : "master_caution"
  )} · ${active.length}`;
  updateGlobalFlightAlert(active);

  for (const alert of active.slice(0, ALERT_BANNER_MAX)) {
    const row = el("button", "flight-alert");
    row.type = "button";
    row.dataset.severity = alert.severity;
    row.title = t("alerts_ack_hint");
    row.append(el("span", "flight-alert-mark", alert.severity === "info" ? "i" : "!"));
    const body = el("span", "flight-alert-body");
    body.append(el("span", "flight-alert-label", alert.label));
    const action = alert.detail ? `${alert.action} · ${alert.detail}` : alert.action;
    body.append(el("span", "flight-alert-action", action));
    row.append(body);
    row.addEventListener("click", () => {
      acknowledgeAlert(alert.id);
      updateAlertsDisplay(context);
    });
    banner.append(row);
  }

  if (active.length > ALERT_BANNER_MAX) {
    banner.append(
      el("div", "flight-alert-more", `+${active.length - ALERT_BANNER_MAX}`)
    );
  }
}

/* ------------------------------------------- progression graphique du vol */

const SVG_NS = "http://www.w3.org/2000/svg";

/** Silhouette d'avion vue de dessus, nez vers le haut puis pivotée en CSS. */
function planeMark() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    "M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"
  );
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

function progressTime(id, label, extraClass = "") {
  const node = el("div", `flight-progress-time${extraClass ? ` ${extraClass}` : ""}`);
  node.append(el("span", "flight-progress-time-label", label));
  const value = el("span", "flight-progress-time-value", "—");
  value.id = id;
  node.append(value);
  return node;
}

function progressAirport(block, role, extraClass) {
  const airport = el("div", `flight-progress-airport${extraClass ? ` ${extraClass}` : ""}`);
  airport.append(el("div", "flight-progress-role", role));
  airport.append(el("div", "flight-progress-icao", block?.icao || "----"));
  if (block?.name) airport.append(el("div", "flight-progress-name", block.name));
  return airport;
}

/**
 * Bandeau « départ → arrivée » : l'avion avance sur la ligne au rythme de la
 * distance parcourue, avec le temps écoulé, prévu et restant sous la ligne.
 */
function buildFlightProgressSection(plan) {
  const section = el("section", "flight-progress");
  section.append(progressAirport(plan.departure, t("progress_departure"), ""));

  const middle = el("div", "flight-progress-middle");

  const track = el("div", "flight-progress-track");
  track.id = "flight-progress-track";
  track.setAttribute("role", "img");
  track.append(el("span", "flight-progress-dot"));
  const done = el("span", "flight-progress-done");
  track.append(done);
  const plane = el("span", "flight-progress-plane");
  const altitude = el("span", "flight-progress-altitude", "—");
  altitude.id = "flight-progress-altitude";
  plane.append(altitude);
  plane.append(planeMark());
  track.append(plane);
  track.append(el("span", "flight-progress-dot is-end"));
  middle.append(track);

  const caption = el("div", "flight-progress-caption", "—");
  caption.id = "flight-progress-caption";
  middle.append(caption);

  const times = el("div", "flight-progress-times");
  times.append(progressTime("flight-progress-elapsed", t("time_elapsed")));
  times.append(progressTime("flight-progress-total", t("total_ete"), "is-center"));
  times.append(progressTime("flight-progress-remaining", t("time_remaining"), "is-right"));
  middle.append(times);

  section.append(middle);
  section.append(progressAirport(plan.arrival, t("progress_arrival"), "is-right"));
  return section;
}

/**
 * Altitude courante affichée au-dessus de l'avion, en niveau de vol au-dessus
 * de l'altitude de transition et en pieds en dessous, avec la tendance
 * verticale. La transition retenue suit la phase : celle du départ tant que
 * l'avion n'a pas dépassé la mi-route, celle de l'arrivée ensuite.
 */
/**
 * Altitude dont se déduit le niveau de vol : celle de l'atmosphère standard.
 *
 * SimConnect publie aussi l'altitude vraie, mais elle ne fait niveau de vol
 * qu'en atmosphère standard : par air chaud elle dépasse la pression de plus
 * de mille pieds, et FL330 s'affichait FL342. Le simulateur peut refuser le
 * bloc de configuration ; l'altitude vraie reste alors le seul repli.
 */
function standardAltitude(aircraft) {
  return finiteOr(
    aircraft?.configuration?.pressure_altitude_ft,
    finiteOr(aircraft?.altitude_ft)
  );
}

/*
 * L'altitude indiquée est la seule comparable aux contraintes publiées : une
 * contrainte à 4 000 ft se tient au calage courant, pas à l'altitude vraie que
 * publie SimConnect. Même repli que `standardAltitude` si le simulateur ne
 * donne pas le bloc de configuration.
 */
function publishedAltitude(aircraft) {
  return finiteOr(
    aircraft?.configuration?.indicated_altitude_ft,
    finiteOr(aircraft?.altitude_ft)
  );
}

function progressAltitudeLabel(aircraft, ratio) {
  const altitude = standardAltitude(aircraft);
  if (altitude === null) return "—";
  const transition = finiteOr(
    ratio !== null && ratio >= 0.5
      ? currentPlan?.arrival?.transition_level_ft
      : currentPlan?.departure?.transition_altitude_ft,
    5000
  );
  const text = altitude >= transition
    ? `FL${String(Math.round(altitude / 100)).padStart(3, "0")}`
    : `${Math.round(altitude).toLocaleString(displayLocale())} ft`;
  const verticalSpeed = finiteOr(aircraft?.vertical_speed_fpm, 0);
  const trend = verticalSpeed > 300 ? " ↑" : verticalSpeed < -300 ? " ↓" : "";
  return `${text}${trend}`;
}

function updateFlightProgress(aircraft, projection, remainingSeconds, plannedEteSeconds) {
  const track = $("flight-progress-track");
  if (!track) return;

  const elapsedSeconds = activeFlightSummary
    ? Math.max(0, (Date.now() - Date.parse(activeFlightSummary.started_at)) / 1000)
    : 0;

  // La distance parcourue reste la référence ; sans projection utilisable on
  // retombe sur le rapport entre le temps écoulé et la prévision SimBrief.
  let ratio = null;
  if (projection && flightRouteTotalNm > 0) {
    ratio = (flightRouteTotalNm - projection.remainingNm) / flightRouteTotalNm;
  } else if (elapsedSeconds && plannedEteSeconds) {
    ratio = elapsedSeconds / plannedEteSeconds;
  }

  const percent = ratio === null ? 0 : Math.min(100, Math.max(0, ratio * 100));
  track.style.setProperty("--flight-progress", `${percent.toFixed(2)}%`);
  track.dataset.state = !aircraft ? "offline" : ratio === null ? "unknown" : "live";
  track.setAttribute(
    "aria-label",
    `${t("progress_departure")} ${currentPlan?.departure?.icao || "----"} → `
      + `${t("progress_arrival")} ${currentPlan?.arrival?.icao || "----"} · `
      + `${Math.round(percent)} %`
  );

  liveValue("flight-progress-altitude", progressAltitudeLabel(aircraft, ratio));
  const caption = projection
    ? `${projection.remainingNm.toFixed(0)} NM ${t("progress_before_arrival")}`
    : plannedEteSeconds
      ? `${hhmm(plannedEteSeconds)} ${t("progress_planned_suffix")}`
      : "—";
  liveValue(
    "flight-progress-caption",
    ratio === null ? caption : `${caption} · ${Math.round(percent)} %`
  );
  liveValue("flight-progress-elapsed", hhmm(elapsedSeconds) || "—");
  liveValue("flight-progress-total", hhmm(plannedEteSeconds) || "—");
  liveValue("flight-progress-remaining", hhmm(remainingSeconds) || "—");
}

function signedKg(value) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded)} kg`;
}

function updateFuelMonitorDisplay(fuel) {
  if (!fuel) {
    liveValue("flight-fuel-deviation", "—");
    liveValue("flight-fuel-destination", "—");
    return;
  }
  liveValue("flight-fuel-deviation", signedKg(fuel.deviation), fuel.deviationStatus);
  liveValue(
    "flight-fuel-destination",
    fuel.minimum !== null
      ? `${Math.round(fuel.destination)} kg · MIN ${Math.round(fuel.minimum)} kg`
      : `${Math.round(fuel.destination)} kg`,
    fuel.status
  );
}

function updateTodDisplay(descent, phaseKey) {
  // Phase comes from telemetry, not a reading of the FMS mode.
  // Keep descent active through intermediate level segments.
  const inDescent = phaseKey === "phase_descent"
    || (descent?.leftCruise && phaseKey === "phase_enroute");
  const inApproach = phaseKey === "phase_approach";
  if (inDescent || inApproach) {
    const text = t(inApproach ? "phase_approach" : "tod_descent_active");
    liveValue("flight-tod", text, "good");
    $("flight-tod").title = text;
    return;
  }
  if (!descent || ["phase_offline", "phase_taxi_out", "phase_takeoff", "phase_landing", "phase_taxi_in"].includes(phaseKey)) {
    liveValue("flight-tod", "\u2014");
    $("flight-tod").title = "";
    return;
  }
  const todText = descent.todInNm > 50
    ? tf("tod_in", { distance: descent.todInNm.toFixed(0) })
    : descent.todInNm > 10
      ? tf("tod_prepare", { distance: descent.todInNm.toFixed(0) })
      : descent.todInNm > 2
        ? tf("tod_imminent", { distance: descent.todInNm.toFixed(0) })
    : descent.todInNm >= -2
      ? t("tod_now")
      : tf("tod_passed", { distance: Math.abs(descent.todInNm).toFixed(0) });
  // Franchir le TOD n'a rien d'anormal une fois la descente entamée : c'est
  // rester en croisière au-delà du point qui doit alerter.
  liveValue(
    "flight-tod",
    `${todText} · ${t(
      descent.source === "fms" ? "tod_source_fms"
        : descent.source === "simbrief" ? "tod_source_simbrief" : "tod_source_estimated"
    )}`,
    descent.leftCruise
      ? "good"
      : descent.todInNm > 50
        ? ""
        : descent.todInNm > 10
          ? "tod-ready"
          : descent.todInNm > 2
            ? "tod-imminent"
            : "warning"
  );
  $("flight-tod").title = t(
    descent.source === "fms" ? "flight_fms_active_note" : "tod_fms_difference"
  );
}

function updateFlightPanel(aircraft) {
  const projection = projectAircraftOnFlightPath(aircraft);
  const phaseKey = detectFlightPhaseKey(aircraft, projection);
  const phase = t(phaseKey);
  const constraint = nextFlightConstraint(currentPlan, projection, aircraft || {});
  const climb = climbGuidance(currentPlan, aircraft, projection, phaseKey);
  const descent = descentGuidance(currentPlan, aircraft, projection);
  updateCalculatedMapPoints(climb, descent);

  updateConfigurationBlock(aircraft);
  updateGroundServicesBlock(aircraft);
  updateFlightEvents(aircraft, phaseKey);
  renderFlightEvents();
  const context = flightContext(aircraft, projection, phase, constraint, descent);
  updateAlertsDisplay(context);
  updateFuelMonitorDisplay(context.fuel);
  updateStabilityDisplay(context.stability);
  announceStabilized(context.stability);
  updateGuidedContext(aircraft, phaseKey, projection, constraint);

  liveValue("flight-phase", phase);
  updateFmsPanel(aircraft, projection);
  updateFmsEta(aircraft, projection);
  updateFmsWeights();
  liveValue("flight-radio", tunedRadioLabel(currentPlan, aircraft));
  updateExpectedFrequency(aircraft, phaseKey);
  liveValue(
    "flight-next-fix",
    projection?.activePoint?.ident || "—",
    projection ? "good" : ""
  );
  liveValue(
    "flight-next-distance",
    projection ? `${projection.distanceToActiveNm.toFixed(1)} NM` : "—"
  );
  const deviation = projection?.crossTrackNm;
  liveValue(
    "flight-deviation",
    deviation !== undefined ? `${deviation.toFixed(1)} NM` : "—",
    deviation > 5 ? "danger" : deviation > 2 ? "warning" : "good"
  );
  liveValue(
    "flight-remaining",
    projection ? `${projection.remainingNm.toFixed(0)} NM` : "—"
  );

  // Temps de vol prévu par SimBrief, puis temps restant estimé sur la vitesse
  // sol réelle. Sous 40 kt la division devient instable : avant le décollage on
  // retombe sur la prévision SimBrief, et après l'arrivée on n'affiche plus rien.
  const plannedEteSeconds = Number(currentPlan?.dispatch?.time_enroute_s || 0);
  const remainingSeconds = remainingFlightSeconds(aircraft, projection);
  updateFlightProgress(aircraft, projection, remainingSeconds, plannedEteSeconds);

  liveValue(
    "flight-ground-speed",
    aircraft?.ground_speed_kt !== null && aircraft?.ground_speed_kt !== undefined
      ? `${Math.round(aircraft.ground_speed_kt)} kt`
      : "—"
  );
  liveValue(
    "flight-air-speed",
    aircraft?.indicated_airspeed_kt !== null
      && aircraft?.indicated_airspeed_kt !== undefined
      ? `${Math.round(aircraft.indicated_airspeed_kt)} kt`
      : "—"
  );
  liveValue(
    "flight-next-constraint",
    constraint
      ? `${constraint.label} · ${[constraint.altitude, constraint.speed].filter(Boolean).join(" · ")}`
      : t("none")
  );
  liveValue(
    "flight-constraint-distance",
    constraint ? `${constraint.distanceNm.toFixed(1)} NM` : "—"
  );

  let requiredVs = null;
  if (constraint?.altitudeFt && constraint.distanceNm > 0.2 && aircraft) {
    const minutes = constraint.distanceNm / Math.max(60, Number(aircraft.ground_speed_kt || 0)) * 60;
    requiredVs = Math.round(
      (constraint.altitudeFt - finiteOr(publishedAltitude(aircraft), 0)) / minutes / 50
    ) * 50;
  }
  liveValue(
    "flight-required-vs",
    requiredVs !== null ? `${requiredVs > 0 ? "+" : ""}${requiredVs} ft/min` : "—"
  );

  if (climb) {
    const tocText = climb.tocInNm > 2
      ? tf("toc_in", { distance: climb.tocInNm.toFixed(0) })
      : climb.tocInNm >= -2
        ? t("toc_now")
        : tf("toc_passed", { distance: Math.abs(climb.tocInNm).toFixed(0) });
    liveValue("flight-toc", tocText, climb.tocInNm > -2 ? "good" : "");
  } else {
    liveValue("flight-toc", "—");
  }

  updateTodDisplay(descent, phaseKey);
  announceTod(descent, phaseKey);
  CHATTER.update(phaseKey, aircraft, { replay: replayActive });
  if (descent) {
    liveValue("flight-descent-vs", `${descent.requiredVsFpm} ft/min`);
    const verticalSpeed = Number(aircraft?.vertical_speed_fpm || 0);
    // `leftCruise` d'abord : sans lui, stabiliser à 4 000 ft bien avant le
    // terrain suffisait à faire taire l'écart au profil, la vitesse verticale
    // étant nulle et la phase encore « en route ». L'alerte disparaissait
    // exactement quand elle devenait utile.
    const profileActive = (
      descent.leftCruise
      || phase === t("phase_descent")
      || phase === t("phase_approach")
      || verticalSpeed < -300
      || descent.todInNm <= 2
    );
    if (!profileActive) {
      const waiting = descent.todInNm > 2
        ? tf("profile_waiting", { distance: descent.todInNm.toFixed(0) })
        : t("profile_available_descent");
      liveValue("flight-vertical-profile", waiting);
    } else {
      const delta = descent.profileDeltaFt;
      // Une marge de 500 ft évite une alerte instable due à l'arrondi du
      // profil 3°, au QNH et aux points de procédure rapprochés.
      liveValue(
        "flight-vertical-profile",
        Math.abs(delta) <= 500
          ? t("profile_correct")
          : delta > 0
            ? tf("profile_high", { distance: Math.abs(delta) })
            : tf("profile_low", { distance: Math.abs(delta) }),
        Math.abs(delta) <= 500 ? "good" : Math.abs(delta) <= 1200 ? "warning" : "danger"
      );
    }
  } else {
    for (const id of ["flight-descent-vs", "flight-vertical-profile"]) {
      liveValue(id, "—");
    }
  }
  publishPanelFlight(aircraft);
}

/** Alarmes actives pour le panneau MSFS : gravité et texte déjà traduit. */
function panelAlerts(active) {
  return (active || []).slice(0, 6).map((alert) => ({
    severity: alert.severity,
    text: [alert.label, alert.detail].filter(Boolean).join(" · ").slice(0, 240),
  }));
}

function publishPanelFlight(aircraft) {
  if (latestStatus?.remote_client || performance.now() - panelFlightPublishedAt < 2000) return;
  const poll = beginPoll("panelFlight");
  if (!poll) return;
  panelFlightPublishedAt = performance.now();
  const values = {};
  for (const id of ["flight-next-fix", "flight-next-distance", "flight-progress-remaining", "flight-next-constraint", "flight-constraint-distance", "flight-tod", "flight-stability"]) {
    values[id] = $(id)?.textContent || "—";
  }
  const labels = {};
  for (const key of ["panel_my_flight", "panel_flight_unavailable", "panel_confirmed", "panel_remaining", "flight_next_fix", "flight_next_constraint", "traffic_state_loading", "traffic_state_active", "traffic_state_empty", "traffic_state_error", "traffic_state_opensky_quota", "traffic_state_opensky_quota_detail", "traffic_state_stale", "traffic_state_detail", "flight_stability", "master_warning", "master_caution"]) labels[key] = t(key);
  void poll.json("/api/panel/flight", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revision: currentPlan?.panel_revision || 0,
      connected: Boolean(aircraft && currentPlan),
      route: currentPlan ? `${currentPlan.departure?.icao || "----"} → ${currentPlan.arrival?.icao || "----"}` : "",
      values, labels, alerts: panelAlerts(currentActiveAlerts) }),
  }).catch(() => {}).finally(() => poll.finish());
}

function buildFlightAlertsToggle() {
  const switchLabel = el("label", "switch");
  const input = el("input");
  input.type = "checkbox";
  input.id = "flight-alerts-toggle";
  input.checked = alertsEnabled;
  input.addEventListener("change", () => {
    alertsEnabled = input.checked;
    localStorage.setItem(ALERTS_STORAGE_KEY, alertsEnabled ? "1" : "0");
    resetAlertStates();
    if (latestAircraft) updateFlightPanel(latestAircraft);
  });
  switchLabel.append(input);
  // La case elle-même est masquée : le rail et le curseur portent le rendu.
  const track = el("span", "switch-track");
  track.append(el("span", "switch-thumb"));
  switchLabel.append(track);
  switchLabel.append(el("span", "switch-label", t("alerts_toggle")));
  switchLabel.title = t("alerts_toggle_title");
  return switchLabel;
}

/** Interrupteur des annonces vocales, à côté de celui des alarmes. */
function buildFlightVoiceToggle() {
  const switchLabel = el("label", "switch");
  const input = el("input");
  input.type = "checkbox";
  input.id = "flight-voice-toggle";
  input.checked = VOICE.enabled();
  input.disabled = !VOICE.available();
  input.addEventListener("change", () => VOICE.setEnabled(input.checked));
  switchLabel.append(input);
  const track = el("span", "switch-track");
  track.append(el("span", "switch-thumb"));
  switchLabel.append(track);
  switchLabel.append(el("span", "switch-label", t("voice_toggle")));
  switchLabel.title = t(VOICE.available() ? "voice_toggle_title" : "voice_unavailable");
  return switchLabel;
}

/** Interrupteur rapide de l'ATC hors ligne, lié au même choix que les Paramètres. */
function buildFlightAtcToggle() {
  const switchLabel = el("label", "switch flight-atc-toggle");
  const input = el("input");
  input.type = "checkbox";
  input.id = "flight-atc-toggle";
  input.checked = TOWER.enabled();
  input.addEventListener("change", () => TOWER.setEnabled(input.checked));
  switchLabel.append(input);
  const track = el("span", "switch-track");
  track.append(el("span", "switch-thumb"));
  switchLabel.append(track);
  switchLabel.append(el("span", "switch-label", t("atc_quick_toggle")));
  switchLabel.title = t("atc_quick_toggle_title");
  return switchLabel;
}

function syncTowerSettings() {
  const enabled = TOWER.enabled();
  const settingsToggle = $("settings-tower");
  const flightToggle = $("flight-atc-toggle");
  if (settingsToggle) settingsToggle.checked = enabled;
  if (flightToggle) flightToggle.checked = enabled;
}

/** Remplit le choix de voix et aligne les interrupteurs sur la préférence. */
function syncVoiceSettings() {
  const toggle = $("settings-voice");
  const select = $("settings-voice-name");
  const test = $("settings-voice-test");
  const flightToggle = $("flight-voice-toggle");
  if (flightToggle) flightToggle.checked = VOICE.enabled();
  if (!toggle || !select || !test) return;
  const available = VOICE.available();
  // Seules les voix NaviXav livrées pour la langue affichée sont proposées.
  const voices = VOICE.banks();
  toggle.checked = VOICE.enabled();
  toggle.disabled = !available;
  test.disabled = !available || !VOICE.bank();
  select.disabled = !available || voices.length < 2;
  select.innerHTML = "";
  for (const voice of voices.length ? voices : [{ value: "", label: "NaviXav" }]) {
    const option = el("option", null, voice.label);
    option.value = voice.value;
    select.append(option);
  }
  const preferred = VOICE.preferredName();
  select.value = voices.some((voice) => voice.value === preferred) ? preferred : "";
  $("settings-voice-help").textContent = t(available ? "voice_navixav_help" : "voice_unavailable");
}

/** Ambiance radio ATC : préférence de l'appareil, appliquée sans attendre l'enregistrement. */
function initChatterSettings() {
  const toggle = $("settings-chatter");
  const slider = $("settings-chatter-volume");
  toggle.checked = CHATTER.enabled();
  slider.value = String(Math.round(CHATTER.volume() * 100));
  slider.disabled = !toggle.checked;
  toggle.addEventListener("change", () => {
    CHATTER.setEnabled(toggle.checked);
    slider.disabled = !toggle.checked;
  });
  slider.addEventListener("input", () => CHATTER.setVolume(Number(slider.value) / 100));
}

/*
 * Voix naturelle de la tour : le moteur vocal facultatif. L'installateur le
 * propose ; qui a déjà NaviXav le télécharge ici, car une mise à jour reprend
 * les choix d'origine et ne l'ajouterait jamais.
 */
let towerEnginePoll = null;

async function syncTowerEngine() {
  const note = $("settings-tower-engine");
  const button = $("settings-tower-engine-install");
  if (!note || !button) return;
  let state;
  try {
    state = await fetch("/api/voice-engine", { cache: "no-store" }).then((r) => r.json());
  } catch (_error) {
    return;
  }
  if (state.installed) {
    if (latestStatus) latestStatus.voice_engine = true;
    note.textContent = t("tower_engine_installed");
    note.dataset.state = "installed";
    show(button, false);
  } else if (state.state === "downloading") {
    const percent = state.size ? Math.round((state.received / state.size) * 100) : 0;
    note.textContent = tf("tower_engine_downloading", { percent });
    note.dataset.state = "busy";
    show(button, false);
  } else if (state.state === "installing") {
    note.textContent = t("tower_engine_installing");
    note.dataset.state = "busy";
    show(button, false);
  } else {
    note.textContent = state.state === "error"
      ? tf("tower_engine_error", { error: state.error || "?" })
      : t("tower_engine_recorded");
    note.dataset.state = state.state === "error" ? "error" : "recorded";
    // Une tablette connectée en réseau local ne peut pas installer sur le PC.
    show(button, !latestStatus?.remote_client);
  }
  const working = state.state === "downloading" || state.state === "installing";
  if (working && !towerEnginePoll) {
    towerEnginePoll = window.setInterval(syncTowerEngine, 1000);
  } else if (!working && towerEnginePoll) {
    window.clearInterval(towerEnginePoll);
    towerEnginePoll = null;
  }
}

/** Fait savoir une fois, après la mise à jour, que la voix naturelle existe. */
function announceTowerEngineOnce(status) {
  const key = "navixav-voice-engine-notice";
  try {
    if (status?.voice_engine || status?.remote_client || localStorage.getItem(key)) return;
  } catch (_error) {
    return;
  }
  // Au démarrage, le chargement du plan occupe le bandeau : l'annonce attend
  // qu'il soit libre, et n'est marquée vue qu'une fois réellement affichée.
  window.setTimeout(() => {
    if (!$("banner").classList.contains("hidden")) return;
    try {
      localStorage.setItem(key, "1");
    } catch (_error) {
      // Préférence non retenue : l'annonce reviendra au prochain lancement.
    }
    // Le chemin reprend les libellés réels de l'interface, dans sa langue.
    const path = [t("settings"), t("settings_audio_title"), t("tower_toggle"), t("tower_engine_download")]
      .join(" > ");
    showBanner("info", t("tower_engine_notice_title"), [tf("tower_engine_notice_body", { path })]);
  }, 8000);
}

/** Tour hors ligne : préférence de l'appareil, comme l'ambiance radio. */
function initTowerSettings() {
  $("settings-tower-engine-install")?.addEventListener("click", async () => {
    try {
      await fetch("/api/voice-engine/install", { method: "POST" });
    } finally {
      syncTowerEngine();
    }
  });
  window.addEventListener("navixav:languagechange", syncTowerEngine);
  syncTowerEngine();
  const toggle = $("settings-tower");
  if (!toggle) return;
  toggle.addEventListener("change", () => TOWER.setEnabled(toggle.checked));
  TOWER.onChange(syncTowerSettings);
  syncTowerSettings();
  // L'essai prend le vol chargé s'il y en a un, sinon un vol d'exemple.
  $("settings-tower-test").addEventListener("click", () => {
    TOWER.test(towerTestContext()).catch(() => {});
  });
}

function towerTestContext() {
  const context = latestAircraft ? towerContext(latestAircraft) : {};
  return {
    callsign: context.callsign || "AFR6142",
    runway: context.runway || "32R",
    departureIcao: context.departureIcao || (currentPlan?.departure?.icao ?? "LFBO"),
    windDirection: context.windDirection ?? 320,
    windSpeed: context.windSpeed ?? 8,
    magVar: context.magVar ?? 0,
    engine: Boolean(latestStatus?.voice_engine),
  };
}

function prepareTowerTest() {
  TOWER.prepareTest(towerTestContext());
}

function initVoiceSettings() {
  $("settings-voice").addEventListener("change", (event) => {
    VOICE.setEnabled(event.target.checked);
  });
  $("settings-voice-name").addEventListener("change", (event) => {
    VOICE.setPreferredName(event.target.value);
  });
  $("settings-voice-test").addEventListener("click", () => VOICE.test());
  // Le curseur règle aussi le bip de survitesse au roulage : il reste actif
  // même annonces coupées. Relâché, il fait entendre le niveau choisi.
  const volume = $("settings-voice-volume");
  volume.value = String(Math.round(VOICE.volume() * 100));
  volume.addEventListener("input", () => VOICE.setVolume(Number(volume.value) / 100));
  volume.addEventListener("change", () => VOICE.test());
  VOICE.onChange(syncVoiceSettings);
  window.addEventListener("navixav:languagechange", syncVoiceSettings);
  syncVoiceSettings();
}

/** Ouvre une seule fois l'historique après le premier démarrage d'une version.
 *
 * La version vue couvre aussi une mise à jour lancée avec l'installateur
 * manuel. Le marqueur pending couvre la mise à jour intégrée, même si la
 * WebView n'avait pas encore enregistré de version de référence.
 */
async function openVersionHistoryAfterUpdate(status) {
  if (!status?.version || status.remote_client) return;
  const seenKey = "navixav-version-history-seen";
  const pendingKey = "navixav-version-history-pending";
  const current = String(status.version);
  const seen = localStorage.getItem(seenKey);
  const pending = localStorage.getItem(pendingKey);
  const previousInstallation = Boolean(localStorage.getItem(ONBOARDING_KEY));
  localStorage.setItem(seenKey, current);
  if (seen === current && pending !== current) return;
  if (!seen && pending !== current && !previousInstallation) return;
  await openChangelog();
  localStorage.removeItem(pendingKey);
}

function buildConfigurationSection() {
  const section = el("section", "flight-config");
  section.id = "flight-config";

  const head = el("div", "flight-config-head");
  const heading = el("div");
  heading.className = "flight-config-heading";
  const headingMark = el("span", "flight-config-heading-mark", "✈");
  headingMark.setAttribute("aria-hidden", "true");
  heading.append(headingMark);
  const headingCopy = el("div");
  headingCopy.append(el("div", "card-kicker", t("cfg_kicker")));
  headingCopy.append(el("h2", null, t("cfg_title")));
  heading.append(headingCopy);
  head.append(heading);
  section.append(head);

  const unavailable = el("p", "flight-config-empty", t("alerts_no_data"));
  unavailable.id = "flight-config-unavailable";
  section.append(unavailable);

  const body = el("div");
  body.id = "flight-config-body";
  const grid = el("div", "flight-live-grid");
  const item = (label, id, note = "", icon = "·", size = "compact") => {
    const node = el("article", "flight-live-stat");
    node.dataset.configSize = size;
    const mark = el("span", "flight-config-icon", icon);
    mark.setAttribute("aria-hidden", "true");
    const copy = el("div", "flight-config-copy");
    copy.append(el("div", "stat-label", label));
    const value = el("div", "stat-value", "—");
    value.id = id;
    copy.append(value);
    if (note) copy.append(el("div", "stat-note", note));
    node.append(mark, copy);
    grid.append(node);
  };
  item(t("cfg_gear"), "flight-cfg-gear", "", "◉");
  item(t("cfg_flaps"), "flight-cfg-flaps", "", "⌁");
  item(t("cfg_spoilers"), "flight-cfg-spoilers", "", "⌃");
  item(t("cfg_brake"), "flight-cfg-brake", "", "P");
  item(t("cfg_altimeter"), "flight-cfg-altimeter", "", "Q", "instrument");
  item(t("cfg_autopilot"), "flight-cfg-autopilot", "", "A", "instrument");
  item(
    t("cfg_selected_altitude"),
    "flight-cfg-selected",
    t("cfg_selected_note"),
    "↟",
    "instrument"
  );
  item(t("cfg_fuel"), "flight-cfg-fuel", t("cfg_fuel_note"), "◒", "wide");
  item(t("cfg_wind"), "flight-cfg-wind", t("cfg_wind_note"), "≋", "wide");
  body.append(grid);

  const lightsBlock = el("div", "flight-lights-block");
  const lightsHead = el("div", "flight-lights-head");
  lightsHead.append(el("div", "stat-label", t("cfg_lights")));
  const lightsSummary = el("span", "flight-lights-summary", "0 / 0");
  lightsSummary.id = "flight-lights-summary";
  lightsHead.append(lightsSummary);
  lightsBlock.append(lightsHead);
  const lights = el("div", "flight-lights");
  lights.id = "flight-lights";
  lightsBlock.append(lights);
  body.append(lightsBlock);

  section.append(body);
  return section;
}

function buildGroundServicesSection() {
  // Une ligne et un accès : le détail de l'escale est dans le module Escale.
  const section = el("section", "flight-gsx-summary-row hidden");
  section.id = "flight-gsx";
  const mark = el("span", "flight-config-heading-mark", "◎");
  mark.setAttribute("aria-hidden", "true");
  const copy = el("div", "flight-gsx-summary-copy");
  copy.append(el("div", "card-kicker", t("gsx_kicker")));
  const summary = el("div", "flight-gsx-summary-text", "—");
  summary.id = "flight-gsx-summary";
  copy.append(summary);
  const open = el("button", "icon-btn", t("ta_open_module"));
  open.type = "button";
  open.addEventListener("click", () => selectTab("turnaround", true));
  section.append(mark, copy, open);
  return section;
}

function renderFlightPanel(plan) {
  if (activeFlightSummary?.plan_key !== flightSummaryPlanKey(plan)) {
    activeFlightSummary = null;
    previousFlightSummarySample = null;
    lastFlightSummaryAt = 0;
  }
  // La chronologie ne suit que le plan : un changement de langue reconstruit
  // le panneau sans effacer ce que le vol en cours a déjà enregistré.
  if (flightEventsPlanKey !== flightSummaryPlanKey(plan)) {
    resetFlightEvents();
    flightEventsPlanKey = flightSummaryPlanKey(plan);
  }
  flightEventsRenderKey = "";
  resetAlertStates();
  // Un changement de langue reconstruit le panneau sans rouvrir les annonces
  // déjà faites ; seul un nouveau plan les réarme.
  if (voicePlanKey !== flightSummaryPlanKey(plan)) {
    resetVoiceMemory();
    resetStabilityMemory();
    voicePlanKey = flightSummaryPlanKey(plan);
  }
  const panel = $("panel-flight");
  panel.innerHTML = "";
  const header = el("div", "flight-panel-head");
  const title = el("div");
  title.append(el("div", "card-kicker", t("flight_guidance")));
  title.append(el("h2", null, t("flight_tracking_title")));
  header.append(title);
  const pills = el("div", "flight-panel-pills");
  pills.append(buildFlightAlertsToggle());
  pills.append(buildFlightVoiceToggle());
  pills.append(buildFlightAtcToggle());
  const master = el("span", "flight-alert-pill", t("alerts_none"));
  master.id = "flight-alert-master";
  master.dataset.severity = "none";
  pills.append(master);
  const phase = el("span", "flight-phase-pill", t("phase_offline"));
  phase.id = "flight-phase";
  pills.append(phase);
  const radio = el("span", "flight-radio-pill", "COM1 —");
  radio.id = "flight-radio";
  radio.title = t("flight_radio_title");
  pills.append(radio);
  const expected = el("span", "flight-radio-expected hidden");
  expected.id = "flight-radio-expected";
  expected.title = t("flight_radio_expected_title");
  pills.append(expected);
  header.append(pills);
  panel.append(header);

  const alerts = el("div", "flight-alerts");
  alerts.id = "flight-alerts";
  alerts.setAttribute("role", "status");
  alerts.setAttribute("aria-live", "polite");
  panel.append(alerts);

  panel.append(buildFlightProgressSection(plan));

  const grid = el("div", "flight-live-grid");
  const item = (label, id, note = "") => {
    const node = el("article", "flight-live-stat");
    node.append(el("div", "stat-label", label));
    const value = el("div", "stat-value", "—");
    value.id = id;
    node.append(value);
    if (note) node.append(el("div", "stat-note", note));
    grid.append(node);
  };
  item(t("flight_next_fix"), "flight-next-fix");
  item(t("flight_fix_distance"), "flight-next-distance");
  item(t("flight_fms_active"), "flight-fms-active", t("flight_fms_active_note"));
  item(t("flight_fms_eta"), "flight-fms-eta", t("flight_fms_eta_note"));
  item(t("flight_fms_weights"), "flight-fms-weights", t("flight_fms_weights_note"));
  item(t("flight_lateral_deviation"), "flight-deviation", t("flight_lateral_deviation_note"));
  item(t("flight_remaining_distance"), "flight-remaining");
  item(t("flight_fuel_deviation"), "flight-fuel-deviation", t("flight_fuel_deviation_note"));
  item(t("flight_fuel_destination"), "flight-fuel-destination", t("flight_fuel_destination_note"));
  item(t("ground_speed"), "flight-ground-speed", t("ground_speed_note"));
  item(t("air_speed"), "flight-air-speed", t("air_speed_note"));
  item(t("flight_next_constraint"), "flight-next-constraint");
  item(t("flight_constraint_distance"), "flight-constraint-distance");
  item(t("flight_required_rate"), "flight-required-vs", t("flight_required_rate_note"));
  item(t("flight_top_of_climb"), "flight-toc", t("flight_calculated_point_note"));
  item(t("flight_top_of_descent"), "flight-tod", t("flight_tod_source_note"));
  item(t("flight_vertical_profile"), "flight-vertical-profile", t("flight_vertical_profile_note"));
  item(t("flight_descent_rate"), "flight-descent-vs", t("flight_descent_rate_note"));
  item(t("flight_stability"), "flight-stability", t("flight_stability_note"));
  panel.append(grid);

  panel.append(buildConfigurationSection());
  panel.append(buildGroundServicesSection());
  panel.append(buildFlightEventsSection());

  const journal = el("section", "flight-summary");
  const journalHead = el("div", "flight-summary-head");
  const journalTitle = el("div");
  journalTitle.append(el("div", "card-kicker", t("local_journal")));
  journalTitle.append(el("h2", null, t("flight_summaries")));
  const purge = el("button", "icon-btn", t("purge_history"));
  purge.id = "flight-summary-purge";
  purge.type = "button";
  purge.addEventListener("click", () => {
    if (!window.confirm(t("purge_history_confirm"))) return;
    purgeFlightHistory();
  });
  const exportButton = el("button", "icon-btn", t("logbook_export"));
  exportButton.id = "flight-summary-export";
  exportButton.type = "button";
  exportButton.addEventListener("click", exportLogbook);
  const journalActions = el("div", "flight-summary-actions");
  journalActions.append(exportButton);
  // Effacer le carnet reste un geste du PC : la tablette ne fait que le lire.
  if (!latestStatus?.remote_client) journalActions.append(purge);
  journalHead.append(journalTitle, journalActions);
  journal.append(journalHead);
  journal.append(el(
    "p",
    "flight-summary-note",
    t("flight_summary_note")
  ));
  const stats = el("div", "logbook-stats");
  stats.id = "logbook-stats";
  journal.append(stats);
  const summaryList = el("div", "flight-summary-list");
  summaryList.id = "flight-summary-list";
  journal.append(summaryList);
  panel.append(journal);
  renderFlightSummaries();
  updateFlightPanel(latestAircraft);
}

const PLANNER_OVERRIDE_DEPENDENCIES = {
  departure_runway: ["sid", "sid_transition"],
  sid: ["sid_transition"],
  arrival_runway: ["star", "star_transition", "approach", "approach_transition"],
  star: ["star_transition", "approach", "approach_transition"],
  approach: ["approach_transition"],
};

// Sentinelle du choix « automatique » : elle ne peut pas être vide, sinon le
// menu la confondrait avec son intitulé d'invite, ni ressembler à un identifiant
// de procédure. Elle repasse la main au moteur en effaçant la surcharge.
const PLANNER_OVERRIDE_AUTO = "__auto__";

// Le bouton doit désigner sa liste par `aria-controls` : chaque ligne a donc
// besoin d'un identifiant qui lui est propre, y compris après un nouveau rendu.
let choiceSelectSequence = 0;

/** Crayon discret : un choix se corrige, il ne se réclame pas. */
function pencilMark() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 "
    + "0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"
  );
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

async function applyPlannerOverride(field, value) {
  for (const dependent of PLANNER_OVERRIDE_DEPENDENCIES[field] || []) {
    delete plannerOverrides[dependent];
  }
  if (value === null) {
    delete plannerOverrides[field];
    await buildPlan({ ...plannerOverrides });
    return;
  }
  await buildPlan({ [field]: value });
}

function alternativeLabel(alternative) {
  const details = [];
  if (Number.isFinite(alternative.headwind_kt)) {
    const sign = alternative.headwind_kt >= 0 ? "+" : "";
    details.push(tf("headwind_short", { wind: `${sign}${Math.round(alternative.headwind_kt)}` }));
  }
  if (Number.isFinite(alternative.crosswind_kt)) {
    details.push(tf("crosswind_short", { wind: Math.round(alternative.crosswind_kt) }));
  }
  return [alternative.value, ...details].join(" · ");
}

function choiceRow(label, choice, note, overrideField = null) {
  const sourceKey = SOURCE_LABEL[choice.source];
  const source = sourceKey && sourceKey !== "SimBrief" ? t(sourceKey) : (sourceKey || choice.source);
  const reason = [source, plannerText(choice.reason)]
    .filter(Boolean)
    .join(" · ");
  const parts = [note, reason].filter(Boolean).join(" — ");
  const confidence = t(`confidence_${confidenceClass(choice)}`);
  const confidenceDescription = [confidence, parts].filter(Boolean).join(" — ");

  // Un choix vide n'a pas de valeur à cadrer : un tiret sur une ligne et son
  // explication sur la suivante occupent la hauteur d'une procédure réelle pour
  // dire qu'il n'y en a pas. L'explication tient donc lieu de valeur, sur une
  // seule ligne resserrée.
  const empty = !choice.value;
  const row = el("div", `row${empty ? " row-empty" : ""}`);
  row.append(el("span", "row-label", label));
  row.append(el(
    "span",
    `row-value${empty ? " empty" : ""}`,
    empty ? (parts || "—") : choice.value
  ));

  const dot = el("span", `dot ${confidenceClass(choice)}`);
  dot.setAttribute("role", "img");
  dot.setAttribute("aria-label", confidenceDescription);
  dot.title = confidenceDescription;
  const actions = el("span", "row-actions");
  actions.append(dot);
  row.append(actions);
  if (parts && !empty) row.append(el("span", "row-reason", parts));

  const alternatives = (choice.alternatives || []).filter(
    (alternative) => alternative?.value && !alternative.disqualified
  );
  // Le sélecteur n'est pas réservé aux rattrapages : le moteur propose, le
  // pilote dispose. Il s'ouvre dès qu'une autre procédure publiée existe, y
  // compris sur un choix sûr, et aussi quand le moteur n'a rien retenu — une
  // STAR publiée pour une autre piste n'est plus enchaînée d'office, mais elle
  // reste imposable par qui sait pourquoi il la veut.
  if (overrideField && alternatives.length && !latestStatus?.remote_client) {
    const overridden = Boolean(plannerOverrides[overrideField]);
    const select = el("select", "choice-select hidden");
    select.id = `choice-select-${++choiceSelectSequence}`;
    select.setAttribute("aria-label", tf("change_choice", { label }));
    select.title = tf("change_choice", { label });
    const prompt = el("option", null, t("change_choice_action"));
    prompt.value = "";
    prompt.selected = true;
    select.append(prompt);
    for (const alternative of alternatives) {
      const option = el("option", null, alternativeLabel(alternative));
      option.value = alternative.value;
      select.append(option);
    }
    // Une surcharge doit rester réversible : sans cette entrée, un choix imposé
    // ne peut plus être rendu au moteur sans refaire le plan complet.
    if (overridden) {
      const auto = el("option", null, t("reset_choice_action"));
      auto.value = PLANNER_OVERRIDE_AUTO;
      select.append(auto);
    }
    select.addEventListener("change", async () => {
      if (!select.value) return;
      const next = select.value === PLANNER_OVERRIDE_AUTO ? null : select.value;
      select.disabled = true;
      try {
        await applyPlannerOverride(overrideField, next);
      } finally {
        select.disabled = false;
      }
    });

    // Un panneau de vol se lit d'abord, il ne se règle qu'ensuite : le crayon
    // reste en retrait tant qu'on ne survole pas la ligne, et n'ouvre la liste
    // que si on le demande. Un choix déjà imposé le garde allumé, sinon rien
    // ne distinguerait une valeur calculée d'une valeur forcée.
    const toggle = el("button", `choice-edit${overridden ? " overridden" : ""}`);
    toggle.type = "button";
    toggle.setAttribute("aria-controls", select.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", tf("change_choice", { label }));
    toggle.title = tf("change_choice", { label });
    toggle.append(pencilMark());
    toggle.addEventListener("click", () => {
      const opened = select.classList.contains("hidden");
      show(select, opened);
      toggle.setAttribute("aria-expanded", String(opened));
      toggle.classList.toggle("active", opened);
      if (opened) select.focus();
    });
    actions.append(toggle);
    row.append(select);
  }
  return row;
}

function terminalCard(block, kicker, runwayOverrideField, extraRows) {
  const card = document.createDocumentFragment();

  const head = el("div", "card-head");
  const left = el("div");
  left.append(el("div", "card-kicker", kicker));
  left.append(el("div", "card-icao", block.icao));
  left.append(el("div", "card-name", block.name || ""));
  head.append(left);

  const right = el("div", "card-weather");
  right.append(
    el("div", "card-wind", windLabel(block.wind)),
    el("div", "card-qnh", qnhLabel(block.wind))
  );
  head.append(right);
  card.append(head);

  if (block.wind?.raw_metar) {
    card.append(el("div", "card-metar", block.wind.raw_metar));
  }

  const rows = el("div", "rows");
  if (block.runway) {
    rows.append(choiceRow(t("runway"), block.runway, runwayNote(block.runway), runwayOverrideField));
  }
  for (const [label, choice, note, overrideField] of extraRows) {
    rows.append(choiceRow(label, choice, note, overrideField));
  }
  card.append(rows);
  return card;
}

function windLabel(wind) {
  if (!wind) return "";
  if (wind.variable) return `VRB ${wind.speed_kt ?? 0} kt`;
  if (wind.direction_deg === null || wind.direction_deg === undefined) {
    return wind.speed_kt === 0 ? t("wind_calm") : t("wind_unknown");
  }
  const gust = wind.gust_kt ? `G${wind.gust_kt}` : "";
  return `${String(wind.direction_deg).padStart(3, "0")}°/${wind.speed_kt}${gust} kt`;
}

function qnhLabel(wind) {
  if (wind?.qnh_hpa !== null && wind?.qnh_hpa !== undefined) {
    return `QNH ${Math.round(wind.qnh_hpa)} hPa`;
  }
  return "QNH —";
}

function runwayNote(runway) {
  const bits = [];
  if (runway.headwind_kt !== null && runway.headwind_kt !== undefined) {
    const sign = runway.headwind_kt >= 0 ? "+" : "";
    bits.push(tf("headwind_short", { wind: `${sign}${Math.round(runway.headwind_kt)}` }));
  }
  if (runway.crosswind_kt !== null && runway.crosswind_kt !== undefined) {
    bits.push(tf("crosswind_short", { wind: Math.round(runway.crosswind_kt) }));
  }
  if (runway.length_ft) bits.push(`${Math.round(runway.length_ft).toLocaleString(displayLocale())} ft`);
  if (runway.ils_ident) bits.push(`ILS ${runway.ils_ident}`);
  // Une intensité inconnue reste tue : l'annoncer éteinte serait une affirmation
  // que la base ne porte pas.
  const lightLevel = (value) =>
    value === null || value === undefined ? null : ["OFF", "LOW", "MED", "HIGH"][Number(value)] || null;
  const edgeLights = lightLevel(runway.edge_lights);
  const centerLights = lightLevel(runway.center_lights);
  if (edgeLights) bits.push(`EDGE ${edgeLights}`);
  if (centerLights) bits.push(`CL ${centerLights}`);
  return bits.join(" · ");
}

/** Ligne de transition, tue si la procédure dont elle dépend n'existe pas.
 *
 * Sans SID il n'y a pas de sortie de SID, sans STAR il n'y a pas d'entrée de
 * STAR : la ligne ne dirait rien de plus que celle du dessus, sur un panneau où
 * la place se compte.
 */
function transitionRows(procedure, transition, label, note, overrideField) {
  if (!procedure.value) return [];
  return [[label, transition, note, overrideField]];
}

/**
 * Rangée des fréquences du terrain, dans l'ordre où le pilote s'en sert.
 *
 * Les sigles — ATIS, DEL, GND, TWR, APP, DEP — sont des abréviations
 * aéronautiques : ils restent identiques dans toutes les langues, comme la
 * notation METAR. Seul le libellé de la rangée suit la langue d'interface.
 *
 * Un grand terrain aligne plusieurs fréquences pour un même poste — quatre
 * tours à Roissy — sans que le simulateur dise laquelle dessert quelle piste.
 * Le badge montre donc la première et **annonce combien il y en a** : « +3 »
 * dit au pilote qu'il y a un choix, là où une fréquence seule lui laisserait
 * croire qu'il n'y en a qu'une. Le détail complet est au survol.
 */
function frequencyRow(frequencies, icao) {
  if (!frequencies?.length) return null;
  const row = el("div", "freq-row");
  row.append(el("span", "freq-label", t("frequencies")));
  for (const frequency of frequencies) {
    const stations = frequency.stations || [];
    if (!stations.length) continue;
    const badge = el("span", "badge freq-badge");
    badge.dataset.freqCode = frequency.code;
    badge.dataset.freqIcao = icao || "";
    badge.append(el("b", "freq-code", frequency.code));
    badge.append(el("span", "freq-mhz", stations[0].mhz.toFixed(3)));
    if (stations.length > 1) {
      badge.append(el("span", "freq-more", `+${stations.length - 1}`));
    }
    badge.dataset.freqTitle = frequencyTitle(frequency);
    badge.title = badge.dataset.freqTitle;
    row.append(badge);
  }
  if (row.childElementCount <= 1) return null;
  markVatsimPositions(row);
  return row;
}

/**
 * Infobulle d'un rôle : chaque poste nommé, avec ses fréquences.
 *
 * Les postes secondaires y figurent sous leur propre nom. « DE GAULLE APRON »
 * n'est pas un contrôle sol de remplacement, et les confondre sur une même
 * ligne enverrait le pilote appeler une aire de stationnement.
 */
function frequencyTitle(frequency) {
  const lines = [];
  const push = (name, stations) => {
    if (!stations.length) return;
    const list = stations.map((station) => station.mhz.toFixed(3)).join(" · ");
    lines.push(name ? `${name} : ${list}` : list);
  };
  push(frequency.name, frequency.stations || []);
  const others = new Map();
  for (const station of frequency.alternates || []) {
    if (!others.has(station.name)) others.set(station.name, []);
    others.get(station.name).push(station);
  }
  for (const [name, stations] of others) push(name, stations);
  return lines.join("\n");
}

/*
 * Écart toléré entre la fréquence composée et celle que publie le terrain.
 *
 * Le simulateur rend des MHz convertis, jamais parfaitement ronds, et la base
 * arrondit au kilohertz. Deux millièmes de mégahertz absorbent cet écart tout
 * en restant sous les cinq kilohertz qui séparent deux canaux 8,33 : 121.905
 * et 121.910 ne peuvent pas se confondre.
 */
const RADIO_MATCH_MHZ = 0.002;

/**
 * Nomme le poste sur lequel l'avion est réglé, ou null s'il est inconnu.
 *
 * NaviXav ne dit pas quoi composer, il dit ce qui est composé : la recherche
 * part donc de la fréquence de l'avion et non de la phase de vol. Elle couvre
 * les deux terrains du plan, poste principal et postes secondaires — l'aire de
 * stationnement compte autant que le contrôle sol.
 *
 * Une fréquence hors du plan — un centre de contrôle, un terrain de
 * dégagement — ne renvoie rien plutôt qu'une approximation : mieux vaut la
 * fréquence nue qu'un nom emprunté au mauvais aérodrome.
 */
function tunedStation(plan, mhz) {
  if (!Number.isFinite(mhz)) return null;
  for (const block of [plan?.departure, plan?.arrival]) {
    for (const frequency of block?.frequencies || []) {
      const stations = [
        ...(frequency.stations || []),
        ...(frequency.alternates || []),
      ];
      for (const station of stations) {
        if (Math.abs(station.mhz - mhz) <= RADIO_MATCH_MHZ) {
          return { code: frequency.code, icao: block.icao, name: station.name };
        }
      }
    }
  }
  return null;
}

/** Contenu de la pastille radio : ce qui est composé, et sur quoi. */
function tunedRadioLabel(plan, aircraft) {
  const mhz = aircraft?.configuration?.com1_frequency_mhz;
  if (!Number.isFinite(mhz) || mhz <= 0) return "COM1 —";
  const station = tunedStation(plan, mhz);
  const dialled = `COM1 ${mhz.toFixed(3)}`;
  if (!station) return dialled;
  return `${dialled} · ${station.name || `${station.icao} ${station.code}`}`;
}

/*
 * Fréquence attendue à chaque phase, et le terrain qui la publie.
 *
 * La croisière et le trajet en route n'y sont pas : la seule fréquence
 * disponible serait le centre de contrôle publié par l'aérodrome, qui ne vaut
 * que dans son secteur. Se taire est plus juste que d'envoyer le pilote sur un
 * secteur qu'il a quitté.
 */
const PHASE_FREQUENCIES = {
  phase_taxi_out: ["departure", "GND"],
  phase_takeoff: ["departure", "TWR"],
  phase_climb: ["departure", "DEP"],
  phase_descent: ["arrival", "ATIS"],
  phase_approach: ["arrival", "APP"],
  phase_landing: ["arrival", "TWR"],
  phase_taxi_in: ["arrival", "GND"],
};

/**
 * La fréquence que la phase appelle, ou null si elle ne se déduit pas.
 *
 * Elle n'est rendue que lorsque le rôle ne compte **qu'une seule** fréquence.
 * Les Facilities MSFS ne disent pas laquelle des quatre tours de Roissy tient
 * la piste en service : trancher au hasard donnerait une consigne fausse, et
 * une consigne fausse est pire que pas de consigne. La pastille se tait alors,
 * et la rangée des cartes garde seule le rôle de montrer ce qui existe.
 */
function expectedFrequency(plan, phaseKey, aircraft) {
  // Immobile au parking, ce n'est pas le sol qu'on appelle mais la clairance.
  const stationary = phaseKey === "phase_taxi_out"
    && Number(aircraft?.ground_speed_kt || 0) < 1;
  const target = stationary ? ["departure", "DEL"] : PHASE_FREQUENCIES[phaseKey];
  if (!target) return null;
  const [side, code] = target;
  const row = (plan?.[side]?.frequencies || []).find((entry) => entry.code === code);
  if (row?.stations?.length !== 1) return null;
  return { code, mhz: row.stations[0].mhz, name: row.stations[0].name };
}

/**
 * Marque les fréquences dont le poste est tenu en ligne sur VATSIM.
 *
 * La rangée reste celle du simulateur : le réseau ne remplace pas les
 * fréquences publiées, il dit lesquels de ces postes sont tenus. Le
 * rapprochement se fait donc par rôle et non par fréquence — le contrôleur
 * n'est pas toujours sur celle que le terrain publie, EGLL_S_TWR tient
 * 118.505 quand MSFS annonce 118.500. C'est pourquoi l'infobulle donne son
 * indicatif *et* sa fréquence : sur le réseau, c'est la sienne qu'on compose,
 * et mêler les deux chiffres dans un même badge sèmerait le doute sur
 * l'origine de chacun.
 *
 * `scope` limite la mise à jour à une rangée pendant sa construction ; sans
 * argument, toute l'interface est reprise après un rafraîchissement.
 */
function markVatsimPositions(scope) {
  const root = scope || document;
  for (const badge of root.querySelectorAll("[data-freq-code]")) {
    const online = (vatsimPositions[badge.dataset.freqIcao] || [])
      .filter((position) => position.code === badge.dataset.freqCode);
    badge.classList.toggle("freq-online", online.length > 0);

    let dot = badge.querySelector(".freq-online-dot");
    if (!online.length) {
      dot?.remove();
      badge.title = badge.dataset.freqTitle || "";
      continue;
    }
    if (!dot) {
      dot = el("span", "freq-online-dot");
      dot.setAttribute("aria-hidden", "true");
      badge.prepend(dot);
    }
    const held = online
      .map((position) => `${position.callsign} ${position.frequency_mhz.toFixed(3)}`)
      .join(" · ");
    badge.title = [badge.dataset.freqTitle, tf("vatsim_online", { list: held })]
      .filter(Boolean)
      .join("\n");
  }
}

/** Interroge le serveur pour les deux terrains du plan, puis remarque. */
async function refreshVatsim() {
  const chart = currentChart, plan = currentPlan;
  const context = () => chart === currentChart && plan === currentPlan;
  const poll = beginPoll("refreshVatsim", context);
  if (!poll) return;
  try {
    const icaos = [currentPlan?.departure?.icao, currentPlan?.arrival?.icao]
      .filter(Boolean);
    if (!icaos.length) return;
    try {
      const params = new URLSearchParams({ icao: icaos.join(",") });
      const data = await poll.json(`/api/vatsim?${params}`);
      if (!poll.current()) return;
      // Réseau indisponible : aucun poste marqué, plutôt qu'un marquage figé
      // qui survivrait à la déconnexion du contrôleur.
      vatsimPositions = data?.available ? (data.positions || {}) : {};
    } catch {
      if (!poll.current()) return;
      vatsimPositions = {};
    }
    markVatsimPositions();

  } finally {
    poll.finish();
  }
}

function startVatsimLoop() {
  if (vatsimTimer) clearInterval(vatsimTimer);
  vatsimTimer = null;
  vatsimPositions = {};
  if (!latestStatus?.vatsim_enabled) {
    markVatsimPositions();
    return;
  }
  void refreshVatsim();
  vatsimTimer = setInterval(refreshVatsim, VATSIM_REFRESH_INTERVAL_MS);
}

/* --------------------------------------------------------- trafic */

/**
 * Le trafic en route, relevé par le réseau VATSIM.
 *
 * Le relevé arrive entier et la carte écarte ce qui sort du cadre : un
 * découpage côté service laisserait la carte vide dès qu'on regarde ailleurs
 * que son propre avion.
 */
async function refreshTraffic() {
  if (!trafficViewVisible("map")) return;
  const generation = trafficGeneration;
  const context = () => generation === trafficGeneration && trafficViewVisible("map");
  const poll = beginPoll("refreshTraffic", context);
  if (!poll) return;
  try {
    try {
      const data = await poll.json("/api/traffic");
      if (!poll.current()) return;
      // Réseau indisponible : la carte est vidée plutôt que laissée sur un
      // relevé figé, qui montrerait des appareils là où ils ne sont plus.
      MAP.setTraffic(data?.available ? (data.traffic || []) : []);
    } catch {
      if (!poll.current()) return;
      MAP.setTraffic([]);
    }

  } finally {
    poll.finish();
  }
}

/* ------------------------------------------------- fiche d'un appareil */

/**
 * Fiche d'un appareil du réseau, ouverte au clic sur sa silhouette.
 *
 * Ce que le relevé porte déjà — indicatif, type, route, vitesse, altitude —
 * s'affiche immédiatement ; le nom du pilote, la fréquence et les noms de
 * terrain arrivent ensuite. Attendre le service pour tout montrer ferait
 * hésiter la carte à chaque clic, alors que l'essentiel est là.
 */
async function showTrafficCard(entry, x, y) {
  if (!entry) {
    hideTrafficCard();
    return;
  }
  trafficCardCallsign = entry.callsign;
  renderTrafficCard(entry);
  placeTrafficCard(x, y);

  try {
    const response = await fetch(
      `/api/traffic/aircraft/${encodeURIComponent(entry.callsign)}`
    );
    if (!response.ok) return;
    const detail = await response.json();
    // Un autre appareil a pu être ouvert pendant la réponse.
    if (trafficCardCallsign !== entry.callsign) return;
    renderTrafficCard({ ...entry, ...detail });
  } catch {
    // Le relevé a quinze secondes : l'appareil a pu quitter le réseau entre
    // le dessin et le clic. La fiche garde alors ce qu'elle montrait.
  }
}

function hideTrafficCard() {
  trafficCardCallsign = "";
  const card = $("map-traffic-card");
  if (card) show(card, false);
  MAP.clearTrafficSelection();
}

/** Un terrain de la fiche : code OACI, et son nom quand la base le connaît. */
function trafficCardAirport(icao, name, role) {
  const block = el("div", `traffic-card-airport ${role}`);
  block.append(el("b", null, icao || "----"));
  if (name) block.append(el("small", null, name));
  return block;
}

function trafficCardFigure(label, value) {
  const block = el("div", "traffic-card-figure");
  block.append(el("small", null, label));
  block.append(el("b", null, value));
  return block;
}

function renderTrafficCard(data) {
  const card = $("map-traffic-card");
  if (!card) return;
  card.innerHTML = "";

  const head = el("div", "traffic-card-head");
  head.append(el("span", "traffic-card-callsign", data.callsign));
  if (data.aircraft) head.append(el("span", "traffic-card-type", data.aircraft));
  if (Number.isFinite(data.frequency_mhz)) {
    head.append(el("span", "traffic-card-freq", data.frequency_mhz.toFixed(3)));
  }
  card.append(head);

  if (data.pilot) card.append(el("div", "traffic-card-pilot", data.pilot));

  const route = el("div", "traffic-card-route");
  route.append(trafficCardAirport(data.departure, data.departure_name, "departure"));
  route.append(trafficCardAirport(data.arrival, data.arrival_name, "arrival"));
  card.append(route);

  const figures = el("div", "traffic-card-figures");
  figures.append(trafficCardFigure(
    t("ground_speed"), `${Math.round(data.ground_speed_kt || 0)} kt`
  ));
  figures.append(trafficCardFigure(
    t("traffic_altitude"), `${Math.round(data.altitude_ft || 0)} ft`
  ));
  card.append(figures);

  show(card, true);
}

/**
 * Pose la fiche à côté de la silhouette, sans sortir de la scène.
 *
 * Un appareil cliqué près du bord droit verrait sa fiche coupée : elle bascule
 * alors de l'autre côté plutôt que de déborder.
 */
function placeTrafficCard(x, y) {
  const card = $("map-traffic-card");
  const stage = card?.parentElement;
  if (!card || !stage) return;
  const width = card.offsetWidth || 260;
  const height = card.offsetHeight || 150;
  const left = Math.min(
    Math.max(8, x + 16), Math.max(8, stage.clientWidth - width - 8)
  );
  const top = Math.min(
    Math.max(8, y - 14), Math.max(8, stage.clientHeight - height - 8)
  );
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

/**
 * Le trafic au sol, lu dans le simulateur.
 *
 * C'est la seule source utilisable sur un plan de roulage : les clients
 * réseau injectent leurs appareils dans le simulateur, qui les rend à leur
 * position courante, là où le relevé du réseau a quinze secondes de retard —
 * cent cinquante mètres au roulage, plus qu'une largeur de voie.
 */
async function refreshGroundTraffic() {
  if (!trafficViewVisible("ground")) return;
  const generation = trafficGeneration;
  const context = () => generation === trafficGeneration && trafficViewVisible("ground");
  const poll = beginPoll("refreshGroundTraffic", context);
  if (!poll) return;
  try {
    try {
      const data = await poll.json("/api/live/traffic");
      if (!poll.current()) return;
      if (typeof data?.enabled !== "boolean" || !Array.isArray(data.traffic)) {
        throw new Error("Invalid traffic response");
      }
      clearTimeout(groundTrafficExpiry);
      groundTrafficExpiry = null;
      groundTrafficStale = false;
      GROUND.setTraffic(data.enabled ? data.traffic : []);
      groundTrafficHeld = data.enabled && data.traffic.length > 0;
      renderGroundTrafficFreshness();
      if (data.enabled) {
        groundTrafficExpiry = setTimeout(() => {
          groundTrafficHeld = false;
          groundTrafficStale = true;
          GROUND.clearTraffic();
          renderGroundTrafficFreshness();
        }, 10000);
      }
    } catch {
      if (!poll.current()) return;
      groundTrafficStale = true;
      renderGroundTrafficFreshness();
    }

  } finally {
    poll.finish();
  }
}

/**
 * Un seul réglage commande les deux relevés : pour le pilote, c'est une même
 * question — qui d'autre est là ? — et c'est la vue qui décide de la source
 * capable d'y répondre sans mentir.
 */
function startTrafficLoop() {
  trafficGeneration += 1;
  resetGroundTraffic();
  syncTrafficButtons();
  // L'injection démarre côté service : son état ne se déduit pas d'ici.
  void refreshTrafficInjectionState();
  if (trafficTimer) clearInterval(trafficTimer);
  if (groundTrafficTimer) clearInterval(groundTrafficTimer);
  trafficTimer = null;
  groundTrafficTimer = null;
  MAP.clearTraffic();
  GROUND.clearTraffic();
  hideTrafficCard();
  if (!latestStatus?.traffic_enabled) return;

  void refreshTraffic();
  trafficTimer = setInterval(refreshTraffic, TRAFFIC_REFRESH_INTERVAL_MS);
  void refreshGroundTraffic();
  groundTrafficTimer = setInterval(
    refreshGroundTraffic, GROUND_TRAFFIC_INTERVAL_MS
  );
}

/**
 * Le trafic depuis la barre de la carte ou du roulage.
 *
 * Le bouton commande le réglage lui-même, et non un simple masque : un
 * affichage qu'on croirait éteint alors que les relevés continuent de partir
 * mentirait sur ce que fait l'application. C'est le seul interrupteur du
 * trafic — le mettre aussi dans les paramètres aurait obligé le pilote à
 * chercher lequel des deux commande vraiment.
 *
 * Un client distant n'a pas la main sur les réglages du poste : il suit ce
 * que celui-ci a décidé, et ses boutons restent cachés.
 */
async function toggleTraffic() {
  if (!latestStatus || latestStatus.remote_client || trafficChangePending) return;
  const previous = latestStatus.traffic_enabled;
  trafficChangePending = true;
  latestStatus.traffic_enabled = !previous;
  renderTrafficInjectionState();
  const saved = await persistSetting({ traffic_enabled: !previous });
  trafficChangePending = false;
  latestStatus.traffic_enabled = saved ? saved.traffic_enabled : previous;
  if (!saved) showBanner("error", t("traffic_source_switch_failed"));
  startTrafficLoop();
}

function trafficSourceName(source = latestStatus?.traffic_source) {
  if (source === "ivao") return "IVAO";
  if (source === "opensky") return "OpenSky";
  if (source === "static") return "Static";
  return "VATSIM";
}

async function switchTrafficSource(event) {
  if (!latestStatus || latestStatus.remote_client || trafficChangePending) return;
  const requested = event.currentTarget.value;
  if (!["vatsim", "ivao", "opensky", "static"].includes(requested)) return;
  const previous = latestStatus.traffic_source || "vatsim";
  if (requested === previous) return;
  const selectors = [$("map-traffic-source"), $("ground-traffic-source")];
  selectors.forEach((select) => { select.disabled = true; select.value = requested; });
  trafficChangePending = true;
  renderTrafficInjectionState();
  try {
    const saved = await persistSetting({ traffic_source: requested });
    if (!saved) throw new Error(t("err_save_refused"));
    latestStatus.traffic_source = saved.traffic_source || requested;
    $("settings-traffic-source").value = latestStatus.traffic_source;
    syncTrafficSourceSettings();
    startTrafficLoop();
  } catch (error) {
    latestStatus.traffic_source = previous;
    selectors.forEach((select) => { select.value = previous; });
    syncTrafficButtons();
    showBanner("error", t("traffic_source_switch_failed"), [String(error)]);
  } finally {
    trafficChangePending = false;
    selectors.forEach((select) => { select.disabled = false; });
    void refreshTrafficInjectionState();
  }
}

/**
 * Nomme la source réelle par ce qu'elle est, dans la langue de l'interface.
 *
 * « OpenSky » désigne un fournisseur, pas une nature de trafic : le pilote qui
 * ouvre la liste choisit entre des réseaux de simulation et des avions
 * réellement en vol, et c'est cette différence-là qui doit se lire. Le nom du
 * fournisseur reste en second, l'attribution lui étant due.
 */
function applyTrafficSourceLabels() {
  for (const id of [
    "map-traffic-source", "ground-traffic-source", "settings-traffic-source",
  ]) {
    const option = $(id)?.querySelector('option[value="opensky"]');
    if (option) option.textContent = t("traffic_source_real");
  }
}

function syncTrafficButtons() {
  applyTrafficSourceLabels();
  const enabled = Boolean(latestStatus?.traffic_enabled);
  const remote = Boolean(latestStatus?.remote_client);
  for (const id of ["map-traffic", "ground-traffic"]) {
    const button = $(id);
    if (!button) continue;
    show(button, !remote);
    button.classList.toggle("active", enabled);
    button.setAttribute("aria-pressed", String(enabled));
  }
  const mapButton = $("map-traffic");
  if (mapButton) {
    const source = trafficSourceName();
    mapButton.textContent = tf("map_traffic_source", { source });
    mapButton.title = tf("map_traffic_source_title", { source });
  }
  for (const id of ["map-traffic-source", "ground-traffic-source"]) {
    const select = $(id);
    if (!select) continue;
    select.value = latestStatus?.traffic_source || "vatsim";
    show(select, !remote);
  }
  show(
    $("map-traffic-source-credit"),
    !remote && latestStatus?.traffic_source === "opensky"
  );
  renderTrafficInjectionState();
}

/**
 * Repère du calque affiché sans que le simulateur reçoive rien.
 *
 * Voir un appareil sur la carte et le chercher en vain dans MSFS est la
 * confusion la plus coûteuse du trafic : les deux sont vrais en même temps.
 * Le badge nomme l'écart et sa cause, plutôt que de laisser croire que la
 * carte décrit le simulateur.
 */
function renderTrafficInjectionState() {
  renderGroundTrafficFreshness();
  for (const id of ["map-traffic-injection", "ground-traffic-injection"]) {
    renderTrafficInjectionBadge($(id));
  }
}

function renderTrafficInjectionBadge(badge) {
  if (!badge) return;
  const status = latestStatus || {};
  const visible = (Boolean(status.traffic_enabled) || trafficChangePending)
    && !status.remote_client;
  show(badge, visible);
  if (!visible) return;
  const injection = status.traffic_injection || {};
  const state = trafficChangePending ? "loading" : injection.state;
  badge.dataset.state = state || "unavailable";
  if (["loading", "active", "empty", "error", "stale"].includes(state)) {
    if (state === "error" && injection.error_code === "opensky_daily_quota") {
      badge.textContent = t("traffic_state_opensky_quota");
      badge.title = t("traffic_state_opensky_quota_detail");
      return;
    }
    const key = state === "empty" && status.traffic_source === "static" && injection.stands === 0
      ? "traffic_state_no_stands" : `traffic_state_${state}`;
    badge.textContent = tf(key, { count: injection.confirmed || 0 });
    badge.title = tf("traffic_state_detail", {
      count: injection.confirmed || 0, selected: injection.selected || 0,
      skipped: injection.skipped || 0,
    });
    if (state === "error" && injection.reason) {
      badge.title = `${badge.title} · ${injection.reason}`;
    }
    return;
  }
  badge.textContent = t("traffic_map_only");
  // Un injecteur concurrent explique l'inaction mieux que tout le reste :
  // l'injection n'a pas échoué, elle a cédé la place.
  const conflict = Array.isArray(status.traffic_conflict) ? status.traffic_conflict : [];
  if (conflict.length) {
    badge.title = tf("traffic_map_only_conflict", { program: conflict.join(", ") });
  } else {
    badge.title = status.models?.detected
      ? t("traffic_map_only_off")
      : t("traffic_map_only_models");
  }
}

/**
 * Relit l'état réel de l'injection après un changement de trafic.
 *
 * Allumer le calque ne dit pas encore que le service a pu démarrer : FSLTL
 * peut manquer, la source peut être réelle. Seul le service le sait.
 */
async function refreshTrafficInjectionState() {
  if (!latestStatus || latestStatus.remote_client) return;
  try {
    const status = await fetch("/api/status").then((r) => r.json());
    latestStatus.traffic_injection_active = status.traffic_injection_active;
    latestStatus.traffic_injection = status.traffic_injection;
    latestStatus.models = status.models;
    latestStatus.traffic_conflict = status.traffic_conflict;
  } catch {
    return;
  }
  renderTrafficInjectionState();
}

/**
 * Suit le trafic tel que le service le connaît, pas tel qu'on l'a laissé.
 *
 * Le panneau de la barre d'outils MSFS commande le même réglage : sans ce
 * relevé, la fenêtre annonçait VATSIM pendant que le simulateur injectait
 * OpenSky. Une seule injection ne peut pas avoir deux sources, et c'est le
 * service qui tranche — la fenêtre le suit, elle ne le contredit pas.
 */
async function adoptTrafficSettings() {
  if (!latestStatus || latestStatus.remote_client || trafficChangePending) return;
  let status;
  try {
    status = await fetch("/api/status").then((r) => r.json());
  } catch {
    return;
  }
  latestStatus.traffic_injection_active = status.traffic_injection_active;
  latestStatus.traffic_injection = status.traffic_injection;
  latestStatus.models = status.models;
  latestStatus.traffic_conflict = status.traffic_conflict;

  const source = status.traffic_source || latestStatus.traffic_source;
  const sourceChanged = source !== latestStatus.traffic_source;
  const enabledChanged =
    Boolean(status.traffic_enabled) !== Boolean(latestStatus.traffic_enabled);
  if (sourceChanged) {
    latestStatus.traffic_source = source;
    for (const id of [
      "map-traffic-source", "ground-traffic-source", "settings-traffic-source",
    ]) {
      const select = $(id);
      // Un changement pendant qu'une bascule est en cours ici attendra le
      // relevé suivant : le sélecteur désactivé est celui qu'on manipule.
      if (select && !select.disabled) select.value = source;
    }
    syncTrafficSourceSettings();
  }
  if (enabledChanged) {
    latestStatus.traffic_enabled = Boolean(status.traffic_enabled);
  }
  if (sourceChanged || enabledChanged) startTrafficLoop();
  else renderTrafficInjectionState();
}

function renderTerminal(plan) {
  const departure = $("card-departure");
  departure.innerHTML = "";
  if (plan.departure) {
    departure.append(
      terminalCard(plan.departure, t("departure_title"), "departure_runway", [
        ["SID", plan.departure.sid, "", "sid"],
        ...transitionRows(
          plan.departure.sid, plan.departure.sid_transition,
          t("transition"), t("sid_exit_note"), "sid_transition",
        ),
      ])
    );
    if (plan.departure.transition_altitude_ft) {
      departure.append(
        el("span", "badge", tf("transition_altitude", { altitude: plan.departure.transition_altitude_ft }))
      );
    }
    const frequencies = frequencyRow(plan.departure.frequencies, plan.departure.icao);
    if (frequencies) departure.append(frequencies);
  }

  const route = $("card-route");
  route.innerHTML = "";
  route.append(el("div", "card-kicker", t("route_title")));
  route.append(el("div", "route-text", plan.atc_route || "—"));
  const meta = el("div", "route-meta");
  if (plan.enroute.cruise_altitude_ft) {
    meta.append(el("span", "badge", `FL${Math.round(plan.enroute.cruise_altitude_ft / 100)}`));
  }
  if (plan.aircraft) meta.append(el("span", "badge", plan.aircraft));
  if (plan.callsign) meta.append(el("span", "badge", plan.callsign));
  if (plan.alternate_icao) meta.append(el("span", "badge", `ALTN ${plan.alternate_icao}`));
  if (plan.dispatch?.route_distance_nm) {
    meta.append(el("span", "badge", `${plan.dispatch.route_distance_nm} NM`));
  }
  route.append(meta);

  const arrival = $("card-arrival");
  arrival.innerHTML = "";
  if (plan.arrival) {
    arrival.append(
      terminalCard(plan.arrival, t("arrival_title"), "arrival_runway", [
        ["STAR", plan.arrival.star, "", "star"],
        ...transitionRows(
          plan.arrival.star, plan.arrival.star_transition,
          t("transition"), t("star_entry_note"), "star_transition",
        ),
        [t("approach"), plan.arrival.approach, "", "approach"],
        ...transitionRows(
          plan.arrival.approach, plan.arrival.approach_transition,
          t("approach_transition_short"), t("approach_transition_note"),
          "approach_transition",
        ),
      ])
    );
    const badges = el("div", "route-meta");
    if (plan.arrival.ils_frequency_mhz) {
      badges.append(el("span", "badge", `ILS ${plan.arrival.ils_frequency_mhz.toFixed(2)} MHz`));
    }
    if (plan.arrival.missed_approach_altitude_ft) {
      badges.append(el("span", "badge", tf("missed_approach", { altitude: plan.arrival.missed_approach_altitude_ft })));
    }
    if (plan.arrival.transition_level_ft) {
      badges.append(el("span", "badge", tf("transition_level", { altitude: plan.arrival.transition_level_ft })));
    }
    if (badges.childElementCount) arrival.append(badges);
    const frequencies = frequencyRow(plan.arrival.frequencies, plan.arrival.icao);
    if (frequencies) arrival.append(frequencies);
  }
}

/* ----------------------------------------------------------- constraints */

function constraintTable(title, rows) {
  const wrapper = el("div");
  wrapper.append(el("div", "section-title", title));
  if (!rows?.length) {
    wrapper.append(el("p", "stat-note", t("cst_empty")));
    return wrapper;
  }
  const table = el("table");
  const head = el("thead");
  const headRow = el("tr");
  for (const key of ["cst_fix", "cst_altitude", "cst_speed"]) headRow.append(el("th", null, t(key)));
  head.append(headRow);
  table.append(head);

  const body = el("tbody");
  for (const row of rows) {
    const line = el("tr");
    line.append(el("td", `fix${row.is_fix ? "" : " segment"}`, row.label));
    line.append(el("td", "constraint", constraintText(row.altitude) || "—"));
    line.append(el("td", "constraint", constraintText(row.speed) || "—"));
    body.append(line);
  }
  table.append(body);
  wrapper.append(table);
  return wrapper;
}

function altitudeInstruction(altitude) {
  if (!altitude) return "";
  if (altitude.startsWith("≥ ")) {
    return tf("cst_not_below", { altitude: altitude.slice(2) });
  }
  if (altitude.startsWith("≤ ")) {
    return tf("cst_at_or_below", { altitude: altitude.slice(2) });
  }
  if (altitude.startsWith("entre ")) {
    return tf("cst_stay", { altitude: constraintText(altitude) });
  }
  return tf("cst_maintain", { altitude });
}

function approachProfile(arrival) {
  const wrapper = el("div", "approach-profile");
  const head = el("div", "approach-profile-head");
  const title = el("div");
  title.append(el("div", "card-kicker", t("vprof_kicker")));
  title.append(el(
    "h2",
    null,
    `${arrival.approach?.value || t("vprof_approach")}${arrival.runway?.value ? ` · RWY ${arrival.runway.value}` : ""}`
  ));
  head.append(title);
  if (arrival.ils_frequency_mhz) {
    head.append(el("span", "badge", `ILS ${arrival.ils_frequency_mhz.toFixed(2)} MHz`));
  }
  wrapper.append(head);

  if (arrival.ils_ident || arrival.glide_intercept_altitude) {
    const briefing = el("div", "final-briefing");
    const items = [
      ["ILS", [
        arrival.ils_ident,
        arrival.ils_frequency_mhz ? `${arrival.ils_frequency_mhz.toFixed(2)} MHz` : null,
      ].filter(Boolean).join(" · ")],
      [t("vprof_loc"), arrival.ils_course_deg !== null && arrival.ils_course_deg !== undefined
        ? `${String(Math.round(arrival.ils_course_deg)).padStart(3, "0")}°`
        : null],
      [t("vprof_slope"), arrival.glide_slope_deg
        ? `${Number(arrival.glide_slope_deg).toFixed(2)}°`
        : null],
      [t("vprof_intercept"), constraintText(arrival.glide_intercept_altitude), true],
      [t("vprof_point"), arrival.glide_intercept_fix],
      [t("vprof_final"), arrival.final_approach_distance_nm
        ? `${arrival.final_approach_distance_nm.toFixed(1)} NM`
        : null],
    ];
    for (const [label, value, primary] of items) {
      if (!value) continue;
      const item = el("div", primary ? "final-item primary" : "final-item");
      item.append(el("span", null, label));
      item.append(el("strong", null, value));
      briefing.append(item);
    }
    wrapper.append(briefing);

    if (arrival.glide_intercept_altitude) {
      wrapper.append(el(
        "p",
        "intercept-explanation",
        tf("vprof_intercept_note", {
          instruction: altitudeInstruction(arrival.glide_intercept_altitude),
          fix: arrival.glide_intercept_fix || t("vprof_intercept_fallback"),
        })
      ));
    }
  }

  const rows = (arrival.approach_constraints || []).filter((row) => row.altitude);
  if (rows.length) {
    const flow = el("div", "altitude-flow");
    rows.forEach((row, index) => {
      if (index) flow.append(el("span", "altitude-arrow", "→"));
      const step = el("div", "altitude-step");
      step.append(el("span", "altitude-fix", row.label));
      step.append(el("strong", null, constraintText(row.altitude)));
      step.append(el("small", null, altitudeInstruction(row.altitude)));
      if (row.speed) step.append(el("small", "altitude-speed", constraintText(row.speed)));
      flow.append(step);
    });
    wrapper.append(flow);
  } else {
    wrapper.append(el("p", "stat-note", t("vprof_empty")));
  }

  if (arrival.missed_approach_altitude_ft) {
    const missed = el("div", "missed-altitude");
    missed.append(el("span", null, t("vprof_missed")));
    missed.append(el("strong", null, `${arrival.missed_approach_altitude_ft} ft`));
    wrapper.append(missed);
  }
  wrapper.append(el("p", "approach-caution", t("vprof_caution")));
  return wrapper;
}

function renderConstraints(plan) {
  const panel = $("panel-constraints");
  panel.innerHTML = "";
  if (plan.arrival) panel.append(approachProfile(plan.arrival));
  if (plan.departure) {
    panel.append(
      constraintTable(
        tf("cst_sid", { procedure: plan.departure.sid.value || "" }).trim(),
        plan.departure.sid_constraints
      )
    );
  }
  if (plan.arrival) {
    panel.append(
      constraintTable(
        tf("cst_star", { procedure: plan.arrival.star.value || "" }).trim(),
        plan.arrival.star_constraints
      )
    );
    panel.append(
      constraintTable(
        tf("cst_approach", { procedure: plan.arrival.approach.value || "" }).trim(),
        plan.arrival.approach_constraints
      )
    );
  }
}

/* -------------------------------------------------------------- dispatch */

/**
 * Tuile de dispatch.
 *
 * `live` ajoute une seconde ligne alimentée par SimConnect : la tuile survit
 * alors à l'absence de valeur OFP, puisque le relevé réel garde un sens même
 * quand SimBrief n'a pas fourni la prévision correspondante.
 */
function stat(label, value, note, fill, live) {
  const missing = value === null || value === undefined || value === "";
  if (missing && !live) return null;
  const node = el("div", "stat");
  node.append(el("div", "stat-label", label));
  node.append(el("div", "stat-value", missing ? "—" : value));
  if (note) node.append(el("div", "stat-note", note));
  if (fill !== undefined && fill !== null) {
    const meter = el("div", `meter${fill > 1 ? " over" : ""}`);
    const bar = el("span");
    bar.style.width = `${Math.min(100, Math.round(fill * 100))}%`;
    meter.append(bar);
    node.append(meter);
  }
  if (live) node.append(dispatchLiveRow(live.id, live.label));
  return node;
}

/** Ligne « réel » d'une tuile de dispatch, remplie par `updateDispatchLive`. */
function dispatchLiveRow(id, label) {
  const row = el("div", "stat-live");
  row.id = id;
  row.append(el("span", "stat-live-label", label));
  row.append(el("span", "stat-live-value", "—"));
  row.append(el("span", "stat-live-delta", ""));
  return row;
}

/** Tuile sans équivalent OFP : la valeur principale vient du simulateur. */
function liveOnlyStat(label, id, note) {
  const node = el("div", "stat");
  node.append(el("div", "stat-label", label));
  const value = el("div", "stat-value", "—");
  value.id = id;
  node.append(value);
  if (note) node.append(el("div", "stat-note", note));
  return node;
}

function kg(value, unit) {
  if (value === null || value === undefined) return null;
  return `${value.toLocaleString(displayLocale())} ${unit}`;
}

function percentage(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  return `${Number(value).toLocaleString(displayLocale(), { maximumFractionDigits: 2 })}%`;
}

function hhmm(seconds) {
  if (!seconds) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${minutes} min`;
}

function group(title, nodes) {
  const present = nodes.filter(Boolean);
  if (!present.length) return null;
  const wrapper = el("div");
  wrapper.append(el("div", "section-title", title));
  const grid = el("div", "stat-grid");
  for (const node of present) grid.append(node);
  wrapper.append(grid);
  return wrapper;
}

/* ------------------------------------------------- suivi dispatch en direct */

/*
 * Le dispatch de l'OFP est une prévision figée au moment de la génération.
 * Ce suivi lui superpose ce que le simulateur mesure réellement : carburant
 * embarqué, consommation, masses et temps écoulés. Rien n'est renvoyé au
 * serveur, tout est calculé à partir de `/api/live`.
 *
 * Le temps est compté en secondes simulées — horloge murale multipliée par le
 * taux de simulation — sans quoi un vol accéléré donnerait une consommation
 * horaire plusieurs fois trop élevée.
 */

function emptyDispatchLive(planKey) {
  return {
    plan_key: planKey,
    block_fuel_kg: null,
    off_block_sim_s: null,
    takeoff_sim_s: null,
    takeoff_weight_kg: null,
    landing_sim_s: null,
    landing_fuel_kg: null,
    landing_weight_kg: null,
    flow_kg_per_h: null,
    sim_seconds: 0,
    sampled_at: null,
    samples: [],
    seen_on_ground: false,
    airborne: false,
  };
}

function loadDispatchLive(planKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(DISPATCH_LIVE_KEY) || "null");
    if (parsed && parsed.plan_key === planKey) {
      return { ...emptyDispatchLive(planKey), ...parsed, sampled_at: null };
    }
  } catch (_error) {
    // Un suivi illisible n'empêche pas d'en démarrer un neuf.
  }
  return emptyDispatchLive(planKey);
}

function saveDispatchLive() {
  try {
    localStorage.setItem(DISPATCH_LIVE_KEY, JSON.stringify(dispatchLive));
  } catch (_error) {
    // Le suivi reste utilisable en mémoire même si le stockage est plein.
  }
}

/** Consommation horaire moyenne sur la fenêtre glissante, en kg/h. */
function dispatchFuelFlow(samples) {
  if (samples.length < 2) return null;
  const first = samples[0];
  const last = samples.at(-1);
  const seconds = last.sim_s - first.sim_s;
  const burned = first.fuel_kg - last.fuel_kg;
  if (seconds < 60 || burned <= 0) return null;
  return (burned / seconds) * 3600;
}

/** Intègre un état SimConnect dans le suivi : jalons, fenêtre de consommation. */
function ingestDispatchSample(aircraft) {
  if (!currentPlan || !aircraft) return;
  const planKey = flightSummaryPlanKey(currentPlan);
  if (!dispatchLive || dispatchLive.plan_key !== planKey) {
    dispatchLive = loadDispatchLive(planKey);
  }
  const state = dispatchLive;

  const now = Date.now();
  const rate = finiteOr(aircraft.configuration?.simulation_rate, 1) || 1;
  const elapsedMs = state.sampled_at ? now - state.sampled_at : 0;
  // Fenêtre masquée, simulateur en pause, reconnexion : au-delà de quelques
  // secondes de trou l'échantillonnage n'est plus exploitable.
  if (elapsedMs > DISPATCH_GAP_MS) state.samples = [];
  else if (elapsedMs > 0) state.sim_seconds += (elapsedMs / 1000) * rate;
  state.sampled_at = now;

  const fuelKg = finiteOr(aircraft.configuration?.fuel_total_kg);
  const weightKg = finiteOr(aircraft.configuration?.total_weight_kg);
  const onGround = aircraft.on_ground === true;
  const groundSpeedKt = finiteOr(aircraft.ground_speed_kt, 0);

  if (onGround) {
    state.seen_on_ground = true;
    // Avitaillement : au sol, le plein le plus élevé devient le carburant bloc.
    if (fuelKg !== null && (state.block_fuel_kg === null || fuelKg > state.block_fuel_kg + 1)) {
      state.block_fuel_kg = fuelKg;
      state.samples = [];
    }
    // Le repoussage GSX ou MSFS marque la sortie du poste dès son début :
    // un tracteur pousse à moins de 3 kt.
    if (state.off_block_sim_s === null && (groundSpeedKt > 3 || TURNAROUND.pushbackActive(aircraft))) {
      state.off_block_sim_s = state.sim_seconds;
    }
  }

  // Les jalons ne sont pris que si le vol a été suivi depuis le sol : démarrer
  // NaviXav en croisière ne doit pas inventer une heure de décollage.
  if (!onGround && !state.airborne) {
    state.airborne = true;
    // Remise en l'air après un poser : les valeurs d'arrivée capturées ne
    // décrivent plus la fin du vol, les projections reprennent la main.
    state.landing_sim_s = null;
    state.landing_fuel_kg = null;
    state.landing_weight_kg = null;
    if (state.takeoff_sim_s === null && state.seen_on_ground) {
      state.takeoff_sim_s = state.sim_seconds;
      state.takeoff_weight_kg = weightKg;
    }
  } else if (onGround && state.airborne) {
    state.airborne = false;
    state.landing_sim_s = state.sim_seconds;
    state.landing_fuel_kg = fuelKg;
    state.landing_weight_kg = weightKg;
  }

  const last = state.samples.at(-1);
  if (fuelKg !== null && (!last || state.sim_seconds - last.sim_s >= DISPATCH_SAMPLE_INTERVAL_S)) {
    // Une remontée de niveau en vol signale un changement d'appareil ou un
    // repositionnement : la moyenne repart de zéro plutôt que de mentir.
    if (last && fuelKg > last.fuel_kg + 1) state.samples = [];
    state.samples.push({ sim_s: state.sim_seconds, fuel_kg: fuelKg });
    while (
      state.samples.length > 2
      && state.sim_seconds - state.samples[0].sim_s > DISPATCH_FLOW_WINDOW_S
    ) {
      state.samples.shift();
    }
    state.flow_kg_per_h = dispatchFuelFlow(state.samples);
    saveDispatchLive();
  }
}

function setDispatchLiveCell(id, value, delta = "", status = "") {
  const node = $(id);
  if (!node) return;
  const valueNode = node.querySelector(".stat-live-value") || node;
  valueNode.textContent = value === null || value === undefined || value === "" ? "—" : value;
  const deltaNode = node.querySelector(".stat-live-delta");
  if (deltaNode) deltaNode.textContent = delta || "";
  node.closest(".stat")?.setAttribute("data-live-status", status);
}

function dispatchDelta(actual, planned, unit) {
  if (actual === null || actual === undefined) return "";
  const reference = finiteOr(planned);
  if (reference === null) return "";
  const delta = Math.round(actual - reference);
  if (!delta) return `= ${t("dispatch_as_planned")}`;
  return `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString(displayLocale())} ${unit}`;
}

/**
 * Recalcule les valeurs réelles et les projections du panneau Dispatch.
 *
 * `aircraft` vaut null quand le simulateur est absent : les relevés instantanés
 * et les projections repassent à « — », les jalons déjà capturés restent.
 */
function renderDispatchLiveCells(aircraft) {
  const d = currentPlan?.dispatch || {};
  const unit = { KGS: "kg", LBS: "lb", kgs: "kg", lbs: "lb" }[d.units] || d.units || "";
  const pounds = String(d.units || "").toLowerCase().startsWith("lb");
  const toUnit = (valueKg) => (valueKg === null || valueKg === undefined
    ? null
    : Math.round(pounds ? valueKg / LBS_TO_KG : valueKg));
  const state = dispatchLive;

  const configuration = aircraft?.configuration || {};
  const fuelKg = finiteOr(configuration.fuel_total_kg);
  const weightKg = finiteOr(configuration.total_weight_kg);
  const projection = aircraft ? projectAircraftOnFlightPath(aircraft) : null;
  const groundSpeedKt = finiteOr(aircraft?.ground_speed_kt, 0);
  const landed = Boolean(state?.landing_sim_s !== null && state?.landing_sim_s !== undefined);

  const badge = $("dispatch-live-state");
  if (badge) {
    let key = "dispatch_live_waiting";
    if (aircraft && landed && aircraft.on_ground) key = "dispatch_live_arrived";
    else if (aircraft && !aircraft.on_ground) key = "dispatch_live_airborne";
    else if (aircraft) key = "dispatch_live_ground";
    badge.textContent = t(key);
  }

  // Temps restant estimé sur la vitesse sol réelle, comme l'onglet Suivi du vol.
  const remainingSeconds = projection && groundSpeedKt >= 40
    ? (projection.remainingNm / groundSpeedKt) * 3600
    : null;

  const flowKgPerH = finiteOr(state?.flow_kg_per_h);
  let landingFuelKg = landed ? finiteOr(state?.landing_fuel_kg) : null;
  if (landingFuelKg === null && fuelKg !== null && remainingSeconds !== null && flowKgPerH !== null) {
    landingFuelKg = Math.max(0, fuelKg - flowKgPerH * (remainingSeconds / 3600));
  }

  const blockFuel = toUnit(state?.block_fuel_kg);
  const onboard = toUnit(fuelKg);
  const burned = state?.block_fuel_kg !== null && state?.block_fuel_kg !== undefined && fuelKg !== null
    ? toUnit(Math.max(0, state.block_fuel_kg - fuelKg))
    : null;
  const flow = toUnit(flowKgPerH);
  const landingFuel = toUnit(landingFuelKg);

  setDispatchLiveCell("dispatch-live-block", kg(blockFuel, unit), dispatchDelta(blockFuel, d.block_fuel, unit));
  setDispatchLiveCell("dispatch-live-onboard", kg(onboard, unit));
  setDispatchLiveCell("dispatch-live-burn", kg(burned, unit));
  setDispatchLiveCell("dispatch-live-flow", kg(flow, `${unit}/h`), dispatchDelta(flow, d.average_fuel_flow, `${unit}/h`));

  // Le carburant projeté à l'arrivée est le chiffre qui décide d'un déroutement :
  // sous la réserve finale il est rouge, sous réserve + dégagement il alerte.
  const reserve = finiteOr(d.reserve_fuel);
  const alternate = finiteOr(d.alternate_fuel, 0);
  let landingFuelStatus = "";
  if (landingFuel !== null && reserve !== null) {
    if (landingFuel < reserve) landingFuelStatus = "danger";
    else if (landingFuel < reserve + alternate) landingFuelStatus = "warning";
    else landingFuelStatus = "good";
  }
  setDispatchLiveCell(
    "dispatch-live-landing-fuel",
    kg(landingFuel, unit),
    dispatchDelta(landingFuel, d.landing_fuel, unit),
    landingFuelStatus
  );

  const takeoffWeight = toUnit(state?.takeoff_weight_kg);
  setDispatchLiveCell(
    "dispatch-live-tow",
    kg(takeoffWeight, unit),
    dispatchDelta(takeoffWeight, d.takeoff_weight, unit),
    takeoffWeight !== null && d.max_takeoff_weight && takeoffWeight > d.max_takeoff_weight ? "danger" : ""
  );

  let landingWeightKg = landed ? finiteOr(state?.landing_weight_kg) : null;
  if (landingWeightKg === null && weightKg !== null && fuelKg !== null && landingFuelKg !== null) {
    landingWeightKg = weightKg - (fuelKg - landingFuelKg);
  }
  const landingWeight = toUnit(landingWeightKg);
  const maxLanding = finiteOr(d.max_landing_weight);
  let landingWeightStatus = "";
  if (landingWeight !== null && maxLanding) {
    if (landingWeight > maxLanding) landingWeightStatus = "danger";
    else if (landingWeight > maxLanding * 0.98) landingWeightStatus = "warning";
    else landingWeightStatus = "good";
  }
  setDispatchLiveCell(
    "dispatch-live-ldw",
    kg(landingWeight, unit),
    dispatchDelta(landingWeight, d.landing_weight, unit),
    landingWeightStatus
  );

  const simNow = finiteOr(state?.sim_seconds, 0);
  const endSim = landed ? state.landing_sim_s : simNow;
  const airborneSeconds = state?.takeoff_sim_s === null || state?.takeoff_sim_s === undefined
    ? null
    : Math.max(0, endSim - state.takeoff_sim_s);
  const blockSeconds = state?.off_block_sim_s === null || state?.off_block_sim_s === undefined
    ? null
    : Math.max(0, endSim - state.off_block_sim_s);

  // Temps de vol total estimé : ce qui est déjà volé plus ce qui reste.
  let eteDelta = "";
  if (airborneSeconds !== null && remainingSeconds !== null && d.time_enroute_s) {
    const minutes = Math.round((airborneSeconds + remainingSeconds - d.time_enroute_s) / 60);
    eteDelta = minutes ? `${minutes > 0 ? "+" : "−"}${Math.abs(minutes)} min` : `= ${t("dispatch_as_planned")}`;
  }
  setDispatchLiveCell("dispatch-live-ete", airborneSeconds === null ? null : hhmm(airborneSeconds), eteDelta);
  setDispatchLiveCell("dispatch-live-block-time", blockSeconds === null ? null : hhmm(blockSeconds));

  const remainingNm = projection ? Math.round(projection.remainingNm) : null;
  const flownNm = remainingNm !== null && d.route_distance_nm
    ? Math.max(0, d.route_distance_nm - remainingNm)
    : null;
  setDispatchLiveCell(
    "dispatch-live-distance",
    remainingNm === null ? null : `${remainingNm.toLocaleString(displayLocale())} NM`,
    flownNm === null ? "" : `${t("dispatch_flown")} ${flownNm.toLocaleString(displayLocale())} NM`
  );
}

/**
 * Point d'entrée appelé à chaque relevé live.
 *
 * L'échantillonnage suit la boucle à 1 Hz — une moyenne de consommation a
 * besoin de points réguliers — mais le panneau n'est repeint que toutes les
 * deux secondes, largement assez pour lire des masses et un carburant.
 */
function updateDispatchLive(aircraft) {
  if (!$("dispatch-live-state")) return;
  ingestDispatchSample(aircraft);
  const now = Date.now();
  if (now - dispatchLiveRenderedAt < DISPATCH_LIVE_INTERVAL_MS) return;
  dispatchLiveRenderedAt = now;
  renderDispatchLiveCells(aircraft);
}

function renderDispatch(plan) {
  const panel = $("panel-dispatch");
  panel.innerHTML = "";
  const d = plan.dispatch || {};
  const unit = { KGS: "kg", LBS: "lb", kgs: "kg", lbs: "lb" }[d.units] || d.units || "";

  if (!Object.keys(d).length) {
    panel.append(el("p", "stat-note", t("dsp_empty")));
    return;
  }

  const head = el("div", "dispatch-live-head");
  const heading = el("div");
  heading.append(el("div", "section-title", t("dispatch_live_title")));
  heading.append(el("div", "stat-note", t("dispatch_live_hint")));
  const badge = el("span", "badge", t("dispatch_live_waiting"));
  badge.id = "dispatch-live-state";
  head.append(heading, badge);
  panel.append(head);

  const ratioOf = (value, max) => (value && max ? value / max : null);
  const maxNote = (value) => (value ? t("dsp_max").replace("{value}", kg(value, unit)) : null);

  const blocks = [
    group(t("dsp_group_weights"), [
      stat(t("dsp_passengers"), d.passengers, d.bags ? t("dsp_bags").replace("{value}", d.bags) : null),
      stat(t("dsp_payload"), kg(d.payload, unit), d.cargo ? t("dsp_cargo_note").replace("{value}", kg(d.cargo, unit)) : null),
      stat("ZFW", kg(d.zfw, unit), maxNote(d.max_zfw), ratioOf(d.zfw, d.max_zfw)),
      stat("ZFWCG", percentage(d.zfwcg)),
      stat(t("dsp_takeoff"), kg(d.takeoff_weight, unit), maxNote(d.max_takeoff_weight), ratioOf(d.takeoff_weight, d.max_takeoff_weight), { id: "dispatch-live-tow", label: t("dispatch_actual") }),
      stat(t("dsp_landing"), kg(d.landing_weight, unit), maxNote(d.max_landing_weight), ratioOf(d.landing_weight, d.max_landing_weight), { id: "dispatch-live-ldw", label: t("dispatch_projected") }),
    ]),
    group(t("dsp_group_fuel"), [
      stat(t("dsp_block"), kg(d.block_fuel, unit), d.max_tanks ? t("dsp_capacity_note").replace("{value}", kg(d.max_tanks, unit)) : null, ratioOf(d.block_fuel, d.max_tanks), { id: "dispatch-live-block", label: t("dispatch_loaded") }),
      liveOnlyStat(t("dsp_onboard"), "dispatch-live-onboard", t("dispatch_onboard_note")),
      stat(t("dsp_trip"), kg(d.trip_fuel, unit), null, null, { id: "dispatch-live-burn", label: t("dispatch_burned") }),
      stat(t("dsp_taxi"), kg(d.taxi_fuel, unit)),
      stat(t("dsp_contingency"), kg(d.contingency_fuel, unit)),
      stat(t("dsp_alternate_fuel"), kg(d.alternate_fuel, unit)),
      stat(t("dsp_reserve"), kg(d.reserve_fuel, unit)),
      stat(t("dsp_landing_fuel"), kg(d.landing_fuel, unit), null, null, { id: "dispatch-live-landing-fuel", label: t("dispatch_projected") }),
      stat(t("dsp_fuel_flow"), kg(d.average_fuel_flow, `${unit}/h`), null, null, { id: "dispatch-live-flow", label: t("dispatch_measured") }),
    ]),
    group(t("dsp_group_profile"), [
      // « Cost index » se lit tel quel dans toutes les langues du cockpit.
      stat("Cost index", d.cost_index),
      stat(t("dsp_cruise"), d.cruise_profile),
      stat(
        t("dsp_average_wind"),
        d.average_wind_direction && d.average_wind_speed
          ? `${d.average_wind_direction}°/${d.average_wind_speed} kt`
          : null,
        d.average_wind_component
          ? t("dsp_wind_component").replace("{value}", d.average_wind_component)
          : null
      ),
      stat(t("dsp_isa_deviation"), d.average_temperature_dev ? `${d.average_temperature_dev} °C` : null),
      stat(t("wx_tropopause"), d.tropopause_ft ? `FL${Math.round(d.tropopause_ft / 100)}` : null),
    ]),
    group(t("dsp_group_distances"), [
      stat(t("dsp_route_distance"), d.route_distance_nm ? `${d.route_distance_nm} NM` : null, null, null, { id: "dispatch-live-distance", label: t("dispatch_remaining") }),
      stat(t("dsp_air_distance"), d.air_distance_nm ? `${d.air_distance_nm} NM` : null),
      stat(t("dsp_great_circle"), d.great_circle_distance_nm ? `${d.great_circle_distance_nm} NM` : null),
      stat(t("dsp_time_enroute"), hhmm(d.time_enroute_s), null, null, { id: "dispatch-live-ete", label: t("dispatch_elapsed") }),
      stat(t("dsp_block_time"), hhmm(d.block_time_s), null, null, { id: "dispatch-live-block-time", label: t("dispatch_elapsed") }),
    ]),
    group(t("dsp_group_alternate"), [
      stat(t("dsp_alternate_airport"), plan.alternate_icao),
      stat(t("dsp_distance"), d.alternate_distance_nm ? `${d.alternate_distance_nm} NM` : null),
      stat(t("dsp_time"), hhmm(d.alternate_time_s)),
      stat(t("dsp_fuel"), kg(d.alternate_burn, unit)),
      stat(t("dsp_level"), d.alternate_altitude_ft ? `FL${Math.round(d.alternate_altitude_ft / 100)}` : null),
    ]),
    group(t("dsp_group_aircraft"), [
      stat(t("dsp_registration"), d.registration),
      stat("SELCAL", d.selcal),
      stat(t("dsp_equipment"), d.equipment),
    ]),
  ].filter(Boolean);

  for (const block of blocks) panel.append(block);

  if (d.alternate_metar) {
    const wrapper = el("div");
    wrapper.append(el("div", "section-title", t("dsp_alternate_metar")));
    wrapper.append(el("div", "card-metar", d.alternate_metar));
    panel.append(wrapper);
  }
  if (d.atc_flightplan_text) {
    const wrapper = el("div");
    wrapper.append(el("div", "section-title", t("dsp_atc_flightplan")));
    wrapper.append(el("pre", null, d.atc_flightplan_text));
    panel.append(wrapper);
  }

  // Le panneau vient d'être reconstruit : le prochain relevé le remplit sans
  // attendre la fenêtre de deux secondes.
  dispatchLiveRenderedAt = 0;
  renderDispatchLiveCells(latestAircraft);
}

/* --------------------------------------------------------------- aircraft */

const AIRCRAFT_PHOTO_RULES = [
  { asset: "airbus-a319", codes: ["A319", "A19N"], names: ["A319"] },
  { asset: "airbus-a321", codes: ["A321", "A21N"], names: ["A321"] },
  { asset: "airbus-a320", codes: ["A318", "A320", "A20N"], names: ["A318", "A320", "A32NX"] },
  { asset: "airbus-a330", codes: ["A332", "A333", "A337", "A338", "A339"], names: ["A330"] },
  { asset: "airbus-a340", codes: ["A342", "A343", "A345", "A346"], names: ["A340"] },
  { asset: "airbus-a350", codes: ["A359", "A35K"], names: ["A350"] },
  { asset: "airbus-a380", codes: ["A388"], names: ["A380"] },
  { asset: "piper-aerostar", codes: ["AEST"], names: ["AEROSTAR"] },
  { asset: "boeing-b737", codes: ["B736", "B737", "B738", "B739", "B37M", "B38M", "B39M", "B3XM"], names: ["737"] },
  { asset: "boeing-b777", codes: ["B772", "B773", "B77L", "B77W", "B778", "B779"], names: ["777"] },
  { asset: "beech-king-air", codes: ["BE20", "B350"], names: ["KING AIR", "B350"] },
  { asset: "beech-sierra", codes: ["BE24"], names: ["SIERRA", "C24R"] },
  { asset: "beech-bonanza", codes: ["BE36"], names: ["BONANZA"] },
  { asset: "beech-baron", codes: ["BE58"], names: ["BARON"] },
  { asset: "beech-duke", codes: ["BE60"], names: ["DUKE"] },
  { asset: "britten-norman-bn2", codes: ["BN2A", "BN2P"], names: ["BN-2", "ISLANDER"] },
  { asset: "cessna-c172", codes: ["C172"], names: ["C172", "SKYHAWK"] },
  { asset: "cessna-cj4", codes: ["C25C"], names: ["CJ4", "525C"] },
  { asset: "cessna-c414", codes: ["C414"], names: ["C414", "CHANCELLOR"] },
  { asset: "diamond-da42", codes: ["DA42"], names: ["DA42"] },
  { asset: "diamond-da62", codes: ["DA62"], names: ["DA62"] },
  { asset: "fokker-f28", codes: ["F28"], names: ["F28", "FELLOWSHIP"] },
  { asset: "focke-wulf-fw190", codes: ["FW19"], names: ["FW190", "FW 190"] },
  { asset: "bombardier-learjet35", codes: ["LJ35"], names: ["LEARJET 35", "LEAR 35"] },
  { asset: "north-american-p51", codes: ["P51"], names: ["P-51", "MUSTANG"] },
  { asset: "piper-pa24", codes: ["PA24"], names: ["PA-24", "COMANCHE"] },
  { asset: "pilatus-pc12", codes: ["PC12"], names: ["PC-12", "PC12"] },
  { asset: "pilatus-pc6", codes: ["PC6T"], names: ["PC-6", "PORTER"] },
  { asset: "bae-avro-rj", codes: ["B461", "B462", "B463", "RJ70", "RJ85", "RJ1H"], names: ["AVRO RJ", "BAE 146"] },
  { asset: "cirrus-sf50", codes: ["SF50"], names: ["VISION JET", "SF50"] },
  { asset: "daher-tbm930", codes: ["TBM9"], names: ["TBM 930", "TBM930", "TBM 900"] },
];

function aircraftPhotoAsset(plan, aircraft = latestAircraft) {
  const loadedTitle = String(aircraft?.title || "").trim();
  const liveCode = loadedTitle.toUpperCase().split(/\s+/).find(token => (
    /^[A-Z0-9]{4}$/.test(token) && /\d/.test(token)
  )) || "";
  const code = liveCode || String(plan.aircraft || "").trim().toUpperCase();
  const name = (loadedTitle || String(plan.aircraft_name || "")).toUpperCase();
  return AIRCRAFT_PHOTO_RULES.find(rule => (
    rule.codes.includes(code) || rule.names.some(token => name.includes(token))
  ))?.asset || "";
}

let aircraftPhotoReturnFocus = null;

function openAircraftPhoto(photo, label, returnFocus) {
  const dialog = $("aircraft-photo-dialog");
  const large = $("aircraft-photo-large");
  large.src = photo.currentSrc || photo.src;
  large.alt = label;
  $("aircraft-photo-caption").textContent = label;
  aircraftPhotoReturnFocus = returnFocus;
  dialog.showModal();
  $("aircraft-photo-close").focus();
}

function aircraftVisual(
  plan,
  aircraft = latestAircraft,
  communityPath = "",
  photoRevision = "",
  { lazy = false } = {},
) {
  const loadedTitle = String(aircraft?.title || "").trim();
  const loadedCode = loadedTitle.toUpperCase().split(/\s+/).find(token => (
    /^[A-Z0-9]{4}$/.test(token) && /\d/.test(token)
  )) || "";
  const visual = el("div", "aircraft-photo");
  const mark = el("div", "aircraft-mark", loadedCode || plan.aircraft || "—");
  const photo = document.createElement("img");
  photo.alt = "";
  // Une liste d'inventaire peut compter une centaine d'appareils : chargées
  // d'un coup, leurs vignettes occupaient les six connexions que le
  // navigateur ouvre vers NaviXav et retenaient tout le reste, jusqu'à
  // l'enregistrement des paramètres. Elles ne sont demandées qu'à l'écran.
  photo.loading = lazy ? "lazy" : "eager";
  photo.decoding = "async";
  photo.classList.add("hidden");
  visual.append(mark, photo);

  const community = `/api/aircraft/photo?icao=${encodeURIComponent(loadedTitle ? "" : plan.aircraft || "")}`
    + `&name=${encodeURIComponent(loadedTitle || plan.aircraft_name || "")}`
    + `&community=${encodeURIComponent(communityPath)}`
    + `&v=${encodeURIComponent(photoRevision)}`;
  const asset = aircraftPhotoAsset(plan, aircraft);
  const sources = [asset ? `/static/aircraft/${asset}.jpg` : "", community].filter(Boolean);
  const loadNext = () => {
    const source = sources.shift();
    if (!source) return;
    photo.src = source;
  };
  photo.addEventListener("load", () => {
    photo.classList.remove("hidden");
    mark.classList.add("hidden");
    const label = loadedTitle || plan.aircraft_name || plan.aircraft || t("acf_unknown_type");
    visual.classList.add("has-photo");
    visual.tabIndex = 0;
    visual.setAttribute("role", "button");
    visual.setAttribute("aria-label", `${t("zoom_in")} · ${label}`);
    const enlarge = () => openAircraftPhoto(photo, label, visual);
    visual.addEventListener("click", enlarge);
    visual.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      enlarge();
    });
  });
  photo.addEventListener("error", loadNext);
  loadNext();
  return visual;
}

function renderAircraft(plan, aircraft = latestAircraft) {
  const panel = $("panel-aircraft");
  const d = plan.dispatch || {};
  const unit = { KGS: "kg", LBS: "lb", kgs: "kg", lbs: "lb" }[d.units] || d.units || "";
  const loadedTitle = String(aircraft?.title || "").trim();
  const plannedTitle = plan.aircraft_name || plan.aircraft || "";
  renderedAircraftTitle = loadedTitle;
  if (window.AircraftDocuments.keepOpen(panel, { title: plannedTitle, icao: plan.aircraft || "" })) return;
  panel.innerHTML = "";

  const identity = el("div", "aircraft-identity");
  const title = el("div");
  title.append(el("div", "card-kicker", t(loadedTitle ? "acf_loaded_msfs" : "acf_kicker")));
  title.append(el("h2", null, loadedTitle || plannedTitle || t("acf_unknown_type")));
  const badges = el("div", "route-meta");
  if (plan.callsign) badges.append(el("span", "badge", t("acf_flight").replace("{value}", plan.callsign)));
  if (d.registration) badges.append(el("span", "badge", d.registration));
  if (loadedTitle && plannedTitle) {
    badges.append(el("span", "badge", `${t("acf_planned_simbrief")} · ${plannedTitle}`));
  }
  title.append(badges);
  identity.append(aircraftVisual(plan, aircraft), title);
  panel.append(identity);

  const documentation = el("button", "icon-btn", t("acf_docs_title"));
  documentation.type = "button";
  window.AircraftDocuments.bindButton(documentation, {
    panel,
    title: plannedTitle,
    icao: plan.aircraft || "",
    onClose: () => renderAircraft(currentPlan || plan, latestAircraft),
  });
  panel.append(documentation);

  const blocks = [
    group(t("acf_group_identification"), [
      stat(t("acf_loaded_msfs"), loadedTitle || "—"),
      stat(t("acf_planned_simbrief"), plannedTitle || "—"),
      stat(t("acf_icao_type"), plan.aircraft),
      stat(t("dsp_registration"), d.registration),
      stat(t("acf_callsign"), plan.callsign),
      stat("SELCAL", d.selcal),
    ]),
    group(t("acf_group_equipment"), [
      stat(t("acf_icao_equipment"), d.equipment, t("acf_equipment_note")),
      stat(t("acf_climb_profile"), d.climb_profile),
      stat(t("acf_cruise_profile"), d.cruise_profile),
      stat(t("acf_descent_profile"), d.descent_profile),
      stat("Cost index", d.cost_index),
    ]),
    group(t("acf_group_weights"), [
      stat(t("acf_oew"), kg(d.oew, unit)),
      stat("MZFW", kg(d.max_zfw, unit)),
      stat("MTOW", kg(d.max_takeoff_weight, unit)),
      stat("MLW", kg(d.max_landing_weight, unit)),
      stat(t("acf_fuel_capacity"), kg(d.max_tanks, unit)),
      stat(t("acf_planned_passengers"), d.passengers),
    ]),
  ].filter(Boolean);

  for (const block of blocks) panel.append(block);
}

/* ------------------------------------------------------------------ mcdu */

function mcduLine(label, value, note, warn) {
  const line = el("div", "mcdu-line");
  line.append(el("span", "mcdu-label", label));
  const right = el("span");
  right.append(el("span", warn ? "mcdu-warn" : "mcdu-value", value + (warn ? "  ⚠" : "")));
  if (note) right.append(el("span", "mcdu-note", `   ${note}`));
  line.append(right);
  return line;
}

function mcduPage(title, lines) {
  const present = lines.filter(Boolean);
  if (!present.length) return null;
  const page = document.createDocumentFragment();
  page.append(el("div", "mcdu-title", title));
  for (const line of present) page.append(line);
  page.append(el("div", null, " "));
  return page;
}

function minimaStorageKey(plan) {
  const arrival = plan.arrival || {};
  return [
    "navixav-minima",
    arrival.icao || "",
    arrival.runway?.value || "",
    arrival.approach?.value || "",
  ].join(":");
}

function loadMinima(plan) {
  try {
    return JSON.parse(localStorage.getItem(minimaStorageKey(plan)) || "{}");
  } catch (_error) {
    return {};
  }
}

function siaRequestKey(plan) {
  const arrival = plan.arrival || {};
  return [
    arrival.icao || "",
    arrival.runway?.value || "",
    arrival.approach?.value || "",
  ].join(":");
}

function fetchSiaApproach(plan) {
  const key = siaRequestKey(plan);
  if (siaRequests.has(key)) return siaRequests.get(key);
  const arrival = plan.arrival || {};
  const params = new URLSearchParams({
    icao: arrival.icao || "",
    runway: arrival.runway?.value || "",
    approach: arrival.approach?.value || "",
  });
  const request = fetch(`/api/charts/approach?${params}`).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "Carte officielle indisponible.");
    return payload;
  });
  siaRequests.set(key, request);
  request.catch(() => siaRequests.delete(key));
  return request;
}

function clearSiaMapOverlay(key) {
  if (key && siaOverlayKey === key) return;
  siaOverlayKey = null;
  $("map-sia").classList.add("hidden");
  $("map-sia").classList.remove("active");
  $("map-sia").setAttribute("aria-pressed", "false");
  $("sia-map-overlay").classList.add("hidden");
  $("sia-map-frame").removeAttribute("src");
}

function officialProviderName(data) {
  if (data?.provider === "sia") return "SIA";
  if (data?.provider === "faa") return "FAA";
  if (data?.provider === "enaire") return "ENAIRE";
  if (data?.provider === "lvnl") return "LVNL";
  if (data?.provider === "chartfox") return "ChartFox";
  return String(data?.provider || "AIS").toUpperCase();
}

function syncSiaMapOverlay() {
  const candidate = siaOverlayCandidates.get(currentMapRole);
  if (!candidate?.chart?.georeferenced) {
    clearSiaMapOverlay();
    return;
  }
  const key = `${currentMapRole}:${currentIcao}:${candidate.chart.filename}`;
  if (siaOverlayKey !== key) {
    toggleSiaMapOverlay(false);
    siaOverlayKey = key;
    $("sia-map-frame").src = candidate.pdf_url;
  }
  const provider = officialProviderName(candidate);
  $("map-sia").textContent = tf("chart_overlay", { provider });
  $("map-sia").title = tf("chart_overlay_title", { provider });
  $("sia-overlay-title").textContent = tf("chart_overlay", { provider });
  $("map-sia").classList.remove("hidden");
}

function setSiaMapCandidate(role, icao, data) {
  const key = String(role || "").toLowerCase();
  const airport = String(icao || "").toUpperCase();
  if (!key || !airport) return;
  if (data?.chart?.georeferenced) siaOverlayCandidates.set(key, data);
  else siaOverlayCandidates.delete(key);
  if (currentMapRole === key && currentIcao === airport) syncSiaMapOverlay();
}

function toggleSiaMapOverlay(forceVisible) {
  if (!siaOverlayKey) return;
  const overlay = $("sia-map-overlay");
  const visible = forceVisible ?? overlay.classList.contains("hidden");
  overlay.classList.toggle("hidden", !visible);
  $("map-sia").classList.toggle("active", visible);
  $("map-sia").setAttribute("aria-pressed", String(visible));
}

function siaApproachCard(plan) {
  const wrapper = el("section", "sia-card");
  const head = el("div", "sia-card-head");
  const title = el("div");
  title.append(el("div", "card-kicker", t("sia_kicker")));
  title.append(el("h2", null, t("sia_title")));
  head.append(title);
  const status = el("span", "badge", t("sia_searching_badge"));
  head.append(status);
  wrapper.append(head);
  const content = el("div", "sia-card-content");
  content.append(el("p", "stat-note", t("sia_searching")));
  wrapper.append(content);

  const arrival = plan.arrival;
  if (!arrival?.icao || !arrival?.runway?.value || !arrival?.approach?.value) {
    status.textContent = t("sia_incomplete");
    content.innerHTML = "";
    content.append(el("p", "stat-note", t("sia_no_approach")));
    return wrapper;
  }

  fetchSiaApproach(plan).then((data) => {
    if (currentPlan !== plan) return;
    setSiaMapCandidate("arrival", arrival.icao, data);
    status.textContent = `${officialProviderName(data)} · AIRAC ${data.chart.effective_date}`;
    content.innerHTML = "";
    content.append(el("p", "sia-chart-title", data.chart.title.replaceAll("_", " ")));

    if (data.minima) {
      const values = el("div", "sia-minima-values");
      values.append(
        stat(t("min_category"), data.minima.category),
        stat("RADIO / DH", `${data.minima.dh_ft} ft`),
        stat("BARO / DA", `${data.minima.altitude_ft} ft`),
        stat("RVR", `${data.minima.rvr_m} m`)
      );
      content.append(values);

      const use = el("button", "btn-primary", t("sia_use_values"));
      use.type = "button";
      use.addEventListener("click", () => {
        localStorage.setItem(minimaStorageKey(plan), JSON.stringify({
          ...data.minima,
          source: data.source,
          chart_title: data.chart.title,
          effective_date: data.chart.effective_date,
        }));
        renderMcdu(plan);
      });
      content.append(use);
    } else {
      content.append(el("p", "approach-caution", t("sia_minima_unreadable")));
    }

    const details = el("details", "sia-chart-preview");
    details.append(el("summary", null, t("sia_show_chart")));
    const frame = el("iframe");
    frame.src = data.pdf_url;
    frame.title = tf("chart_frame_title", {
      provider: officialProviderName(data),
      title: data.chart.title,
    });
    frame.loading = "lazy";
    details.append(frame);
    content.append(details);
    content.append(el("p", "approach-caution", t("sia_extraction_caution")));
  }).catch((error) => {
    status.textContent = t("chart_unavailable");
    content.innerHTML = "";
    content.append(el("p", "stat-note", String(error.message || error)));
  });
  return wrapper;
}

function fetchOfficialAirport(icao, source = "auto") {
  const airport = String(icao || "").toUpperCase();
  const key = `${airport}:${source}`;
  if (officialAirportRequests.has(key)) return officialAirportRequests.get(key);
  const request = fetch(
    `/api/charts/airport/${encodeURIComponent(airport)}?source=${encodeURIComponent(source)}`
  ).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("chart_catalogue_unavailable"));
    return payload;
  });
  officialAirportRequests.set(key, request);
  request.catch(() => officialAirportRequests.delete(key));
  return request;
}

function normaliseChartText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
}

/*
 * `role` vaut « departure » ou « arrival » : le classement se fait sur les
 * rubriques que le service publie, jamais sur le libellé affiché, qui change
 * avec la langue.
 */
function preferredOfficialChartIndex(charts, role, airport) {
  const runway = normaliseChartText(airport?.runway?.value);
  const sid = normaliseChartText(airport?.sid?.value);
  const star = normaliseChartText(airport?.star?.value);
  const approach = String(airport?.approach?.value || "").toUpperCase();
  const approachType = ["ILS", "RNP", "RNAV", "LOC", "VOR", "NDB"]
    .find((kind) => approach.includes(kind));
  const approachVariant = approach.match(/\b(?:ILS|RNP|RNAV|LOC|VOR|NDB)\s+([XYZ])\b/)?.[1];

  const scores = charts.map((chart) => {
    const title = normaliseChartText(
      `${chart.title} ${chart.filename} ${chart.procedure_ident || ""}`
    );
    let score = 0;
    if (role === "departure") {
      if (chart.category === "Départs SID") score += 120;
      if (chart.category === "Aérodrome et roulage") score += 30;
      if (sid && title.includes(sid)) score += 220;
    } else {
      if (chart.category === "Approches IAC") score += 150;
      if (chart.category === "Arrivées STAR") score += 70;
      if (chart.category === "Aérodrome et roulage") score += 20;
      if (star && title.includes(star)) score += 120;
      if (approachType && title.includes(approachType)) score += 90;
      if (approachVariant && title.includes(`${approachType}${approachVariant}`)) score += 45;
    }
    if (runway && (
      title.includes(`RWY${runway}`)
      || title.includes(`R${runway}`)
      || title.includes(`I${runway}`)
    )) score += 100;
    return score;
  });
  return scores.reduce(
    (best, score, index) => score > scores[best] ? index : best,
    0
  );
}

function officialAirportLibrary(icao, role, airport, plan, source = "auto") {
  const roleLabel = t(role === "departure" ? "departure" : "arrival");
  const card = el("article", "sia-airport-library");
  card.dataset.chartRole = role;
  const head = el("div", "sia-library-head");
  const heading = el("div");
  heading.append(el("div", "card-kicker", roleLabel), el("h2", null, icao));
  const status = el("span", "badge", t("chart_loading"));
  const sourceField = el("label", "field chart-source-field");
  sourceField.append(el("span", null, t("chart_source")));
  const sourceSelect = el("select");
  for (const [value, label] of [
    ["auto", t("chartfox_source_auto")],
    ["official", t("chartfox_source_official")],
    ["chartfox", t("chartfox_source_chartfox")],
  ]) {
    const option = el("option", null, label);
    option.value = value;
    option.disabled = value === "chartfox" && !latestStatus?.chartfox_connected;
    sourceSelect.append(option);
  }
  sourceSelect.value = source;
  sourceSelect.addEventListener("change", () => {
    card.replaceWith(officialAirportLibrary(
      icao, role, airport, plan, sourceSelect.value
    ));
  });
  sourceField.append(sourceSelect);
  head.append(heading, sourceField, status);
  card.append(head, el("p", "stat-note", t("chart_searching")));

  fetchOfficialAirport(icao, source).then((data) => {
    if (currentPlan !== plan) return;
    card.replaceChildren(head);
    status.textContent = data.effective_date
      ? `${officialProviderName(data)} · AIRAC ${data.effective_date}`
      : officialProviderName(data);
    if (data.provider === "chartfox") {
      card.append(el("p", "chartfox-credit", t("chartfox_credit")));
    }
    if (!data.charts.length) {
      card.append(el("p", "stat-note", t("chart_none")));
      return;
    }

    const controls = el("div", "sia-document-controls");
    const field = el("label", "field");
    field.append(el("span", null, t("chart_document")));
    const select = el("select");
    const groups = new Map();
    data.charts.forEach((chart, index) => {
      if (!groups.has(chart.category)) {
        const group = document.createElement("optgroup");
        group.label = chartCategory(chart.category);
        groups.set(chart.category, group);
        select.append(group);
      }
      const option = el("option", null, chart.title.replaceAll("_", " "));
      option.value = String(index);
      groups.get(chart.category).append(option);
    });
    select.value = String(preferredOfficialChartIndex(data.charts, role, airport));
    field.append(select);

    const actions = el("div", "sia-document-actions");
    const officialFallback = el("button", "btn-primary hidden", t("chartfox_use_official"));
    officialFallback.type = "button";
    const display = el("button", "btn-primary", t("chart_show_pdf"));
    display.type = "button";
    const external = el("a", "icon-btn", t("chart_open_tab"));
    external.target = "_blank";
    external.rel = "noopener";
    actions.append(officialFallback, display, external);
    controls.append(field, actions);

    const availability = el("p", "stat-note");
    const frame = el("iframe", "sia-document-frame hidden");
    frame.loading = "lazy";
    // Une carte ChartFox est souvent une image : la visionneuse du navigateur
    // l'afficherait à sa taille naturelle, sans paramètre d'ouverture.
    const imageFrame = el("div", "sia-document-image-frame hidden");
    const image = el("img", "sia-document-image");
    image.loading = "lazy";
    imageFrame.append(image);
    const zoomControls = el("div", "sia-pdf-zoom hidden");
    const zoomOut = el("button", "icon-btn sia-pdf-zoom-button", "−");
    zoomOut.type = "button";
    zoomOut.title = t("chart_zoom_out");
    zoomOut.setAttribute("aria-label", t("chart_zoom_out"));
    const zoomLevel = el("span", "sia-pdf-zoom-level", t("chart_zoom_fit"));
    zoomLevel.setAttribute("aria-live", "polite");
    const zoomIn = el("button", "icon-btn sia-pdf-zoom-button", "+");
    zoomIn.type = "button";
    zoomIn.title = t("chart_zoom_in");
    zoomIn.setAttribute("aria-label", t("chart_zoom_in"));
    const zoomFit = el("button", "icon-btn sia-pdf-fit", t("chart_zoom_fit"));
    zoomFit.type = "button";
    zoomFit.title = t("chart_zoom_fit_title");
    zoomControls.append(zoomOut, zoomLevel, zoomIn, zoomFit);
    let accessGeneration = 0;
    let frameObjectUrl = "";
    let frameBaseUrl = "";
    let frameIsImage = false;
    let zoomPercent = 100;
    let zoomIsFit = true;

    const applyChartZoom = () => {
      if (!frameBaseUrl) return;
      if (frameIsImage) {
        // Une image n'a pas de paramètres d'ouverture : le zoom est appliqué
        // ici, en largeur relative au cadre, qui défile au-delà de 100 %.
        image.style.width = zoomIsFit ? "100%" : `${zoomPercent}%`;
      } else {
        // La visionneuse PDF ne lit ses paramètres d'ouverture qu'au
        // chargement : un changement limité au fragment ne recharge rien et
        // laisserait le zoom sans effet.
        const parameters = zoomIsFit ? "view=FitH" : `zoom=${zoomPercent}`;
        const target = `${frameBaseUrl.split("#", 1)[0]}#${parameters}`;
        frame.src = "about:blank";
        requestAnimationFrame(() => {
          if (frameBaseUrl) frame.src = target;
        });
      }
      zoomLevel.textContent = zoomIsFit
        ? t("chart_zoom_fit")
        : tf("chart_zoom_level", { level: zoomPercent });
      zoomOut.disabled = !zoomIsFit && zoomPercent <= 50;
      zoomIn.disabled = !zoomIsFit && zoomPercent >= 200;
    };

    const setNumericZoom = (change) => {
      zoomPercent = Math.min(200, Math.max(50, zoomPercent + change));
      zoomIsFit = false;
      applyChartZoom();
    };

    zoomOut.addEventListener("click", () => setNumericZoom(-25));
    zoomIn.addEventListener("click", () => setNumericZoom(25));
    zoomFit.addEventListener("click", () => {
      zoomPercent = 100;
      zoomIsFit = true;
      applyChartZoom();
    });

    const closeFrame = () => {
      frame.classList.add("hidden");
      imageFrame.classList.add("hidden");
      zoomControls.classList.add("hidden");
      frame.removeAttribute("src");
      image.removeAttribute("src");
      frameBaseUrl = "";
      frameIsImage = false;
      card.classList.remove("pdf-open");
      if (frameObjectUrl) URL.revokeObjectURL(frameObjectUrl);
      frameObjectUrl = "";
    };

    const updateSelection = async () => {
      const generation = ++accessGeneration;
      const chart = data.charts[Number(select.value)];
      external.href = chart.external_url || chart.pdf_url;
      external.textContent = t("chart_open_tab");
      external.className = "icon-btn";
      show(officialFallback, false);
      show(display, true);
      display.disabled = false;
      closeFrame();
      setSiaMapCandidate(role, icao, {
        provider: data.provider,
        source: data.source,
        chart,
        pdf_url: chart.pdf_url,
      });
      availability.textContent = chart.georeferenced
        ? tf("chart_overlay_available", { role: roleLabel.toLowerCase(), icao })
        : tf("chart_overlay_missing", { provider: officialProviderName(data) });

      if (data.provider !== "chartfox") return;
      display.disabled = true;
      availability.textContent = t("chartfox_checking_access");
      try {
        const query = new URLSearchParams({
          provider: "chartfox",
          icao,
          chart: chart.id,
        });
        const response = await fetch(`/api/charts/access?${query}`);
        const access = await response.json();
        if (!response.ok) {
          throw new Error(access.detail || t("chartfox_access_unavailable"));
        }
        if (generation !== accessGeneration) return;
        if (!access.can_embed) {
          show(display, false);
          external.textContent = t("chartfox_open_external");
          if (data.official_available) {
            officialFallback.textContent = tf("chartfox_use_official_provider", {
              provider: officialProviderName({ provider: data.official_provider }),
            });
            show(officialFallback, true);
            availability.textContent = access.requires_preauth
              ? t("chartfox_preauth_official_available")
              : t("chartfox_iframe_official_available");
          } else {
            external.className = "btn-primary";
            availability.textContent = access.requires_preauth
              ? t("chartfox_preauth_required")
              : t("chartfox_iframe_blocked");
          }
          return;
        }
        availability.textContent = chart.georeferenced
          ? tf("chart_overlay_available", { role: roleLabel.toLowerCase(), icao })
          : tf("chart_overlay_missing", { provider: officialProviderName(data) });
      } catch (error) {
        if (generation !== accessGeneration) return;
        show(display, false);
        external.textContent = t("chartfox_open_external");
        external.className = "btn-primary";
        availability.textContent = String(error.message || error);
      } finally {
        if (generation === accessGeneration) display.disabled = false;
      }
    };
    officialFallback.addEventListener("click", () => {
      card.replaceWith(officialAirportLibrary(icao, role, airport, plan, "official"));
    });
    select.addEventListener("change", updateSelection);
    display.addEventListener("click", async () => {
      const chart = data.charts[Number(select.value)];
      display.disabled = true;
      display.textContent = t("chart_loading");
      if (data.provider === "chartfox") {
        try {
          const response = await fetch(chart.pdf_url);
          if (!response.ok) {
            let message = t("chart_unavailable");
            try {
              const payload = await response.json();
              message = payload.detail || message;
            } catch (_error) {
              // Une réponse non JSON garde le message générique localisé.
            }
            throw new Error(message);
          }
          const document_ = await response.blob();
          if (frameObjectUrl) URL.revokeObjectURL(frameObjectUrl);
          frameObjectUrl = URL.createObjectURL(document_);
          frameBaseUrl = frameObjectUrl;
          frameIsImage = String(document_.type || "").startsWith("image/");
        } catch (error) {
          closeFrame();
          availability.textContent = String(error.message || error);
          external.textContent = t("chartfox_open_external");
          return;
        } finally {
          display.disabled = false;
          display.textContent = t("chart_show_pdf");
        }
      } else {
        frameBaseUrl = chart.pdf_url;
        frameIsImage = false;
        display.disabled = false;
        display.textContent = t("chart_show_pdf");
      }
      zoomPercent = 100;
      zoomIsFit = true;
      applyChartZoom();
      card.classList.add("pdf-open");
      const documentTitle = tf("chart_frame_title", {
        provider: officialProviderName(data),
        title: chart.title,
      });
      frame.title = documentTitle;
      image.alt = documentTitle;
      zoomControls.classList.remove("hidden");
      if (frameIsImage) {
        image.src = frameBaseUrl;
        imageFrame.classList.remove("hidden");
      } else {
        frame.classList.remove("hidden");
      }
    });
    card.append(controls, availability, zoomControls, frame, imageFrame);
    updateSelection();
  }).catch((error) => {
    status.textContent = t("chart_unavailable");
    card.append(el("p", "stat-note", String(error.message || error)));
  });
  return card;
}

function updateChartPinboardPhase(phaseKey) {
  const active = contextStage(phaseKey);
  document.querySelectorAll(".chart-pin[data-stage]").forEach((button) => {
    button.classList.toggle("active", button.dataset.stage === active);
    button.setAttribute("aria-current", button.dataset.stage === active ? "step" : "false");
  });
}

function chartPinboard(plan) {
  const pinboard = el("div", "chart-pinboard");
  pinboard.setAttribute("aria-label", t("chart_pinboard"));
  pinboard.append(el("span", "chart-pinboard-label", t("chart_pinboard")));

  const add = (stage, role, title, detail) => {
    if (!title) return;
    const button = el("button", "chart-pin");
    button.type = "button";
    button.dataset.stage = stage;
    button.dataset.chartRole = role;
    button.append(el("small", null, t(`context_stage_${stage}`)), el("strong", null, title));
    if (detail) button.append(el("span", null, detail));
    button.addEventListener("click", () => {
      selectTab("sia");
      window.requestAnimationFrame(() => {
        document.querySelector(`.sia-airport-library[data-chart-role="${role}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    pinboard.append(button);
  };

  const departure = plan.departure || {};
  const arrival = plan.arrival || {};
  add(
    "departure",
    "departure",
    departure.icao,
    departure.sid?.value || (departure.runway?.value ? `RWY ${departure.runway.value}` : "")
  );
  add("arrival", "arrival", arrival.icao, arrival.star?.value || "");
  add(
    "approach",
    "arrival",
    arrival.approach?.value || arrival.icao,
    arrival.runway?.value ? `RWY ${arrival.runway.value}` : ""
  );
  return pinboard;
}

function renderOfficialCharts(plan) {
  const panel = $("panel-sia");
  panel.innerHTML = "";
  const intro = el("div", "section-head");
  const title = el("div");
  title.append(
    el("div", "card-kicker", t("chart_kicker")),
    el("h2", null, t("chart_title"))
  );
  intro.append(title);
  const chartfoxAccountNote = el("p", "stat-note chartfox-account-note");
  const chartfoxSettingsLink = el("button", "chartfox-settings-link", t("settings"));
  chartfoxSettingsLink.type = "button";
  chartfoxSettingsLink.addEventListener("click", openSettings);
  chartfoxAccountNote.append(
    document.createTextNode(`${t("chartfox_account_required")} `),
    chartfoxSettingsLink
  );
  panel.append(
    intro,
    el("p", "stat-note", t("chart_intro")),
    chartfoxAccountNote,
    chartPinboard(plan)
  );
  const grid = el("div", "sia-library-grid");
  for (const [role, airport] of [
    ["departure", plan.departure],
    ["arrival", plan.arrival],
  ]) {
    const icao = airport?.icao;
    if (!icao) continue;
    grid.append(officialAirportLibrary(icao, role, airport, plan));
  }
  if (!grid.childElementCount) {
    grid.append(el("p", "stat-note", t("chart_need_plan")));
  }
  panel.append(grid);
  updateChartPinboardPhase(detectFlightPhaseKey(
    latestAircraft,
    projectAircraftOnFlightPath(latestAircraft)
  ));
}

function minimaEditor(plan, minima) {
  const wrapper = el("form", "minima-editor");
  const header = el("div", "minima-editor-head");
  const title = el("div");
  title.append(el("div", "card-kicker", t("min_kicker")));
  title.append(el("h2", null, t("min_title")));
  header.append(title);
  if (minima.source) header.append(el("span", "badge", t("min_confirmed")));
  wrapper.append(header);

  const fields = el("div", "minima-fields");
  const field = (label, id, type = "number", placeholder = "") => {
    const node = el("label", "field");
    node.append(el("span", null, label));
    const input = el("input");
    input.id = id;
    input.type = type;
    input.placeholder = placeholder;
    if (type === "number") input.min = "0";
    node.append(input);
    fields.append(node);
    return input;
  };

  const category = field(
    t("min_category"), "minima-category", "text", t("min_category_placeholder")
  );
  const modeLabel = el("label", "field");
  modeLabel.append(el("span", null, t("min_field")));
  const mode = el("select");
  mode.id = "minima-mode";
  for (const [value, label] of [["RADIO", "RADIO (DH)"], ["BARO", "BARO (DA/MDA)"]]) {
    const option = el("option", null, label);
    option.value = value;
    mode.append(option);
  }
  modeLabel.append(mode);
  fields.append(modeLabel);
  const dh = field(t("min_dh"), "minima-dh", "number", "ex. 100");
  const altitude = field(t("min_altitude"), "minima-altitude", "number", "ex. 588");
  const rvr = field(t("min_rvr"), "minima-rvr", "number", "ex. 300");

  category.value = minima.category || "";
  mode.value = minima.mode || (plan.arrival?.approach?.value?.includes("ILS") ? "RADIO" : "BARO");
  dh.value = minima.dh_ft || "";
  altitude.value = minima.altitude_ft || "";
  rvr.value = minima.rvr_m || "";
  wrapper.append(fields);

  const actions = el("div", "minima-actions");
  actions.append(el("p", "approach-caution", t("min_note")));
  const save = el("button", "btn-primary", t("min_save"));
  save.type = "submit";
  actions.append(save);
  wrapper.append(actions);

  wrapper.addEventListener("submit", (event) => {
    event.preventDefault();
    localStorage.setItem(minimaStorageKey(plan), JSON.stringify({
      category: category.value.trim(),
      mode: mode.value,
      dh_ft: Number(dh.value) || null,
      altitude_ft: Number(altitude.value) || null,
      rvr_m: Number(rvr.value) || null,
    }));
    renderMcdu(plan);
  });
  return wrapper;
}

/*
 * Constructeur de l'avion chargé dans MSFS, d'après son titre. L'avion du
 * simulateur fait foi : un OFP préparé pour un A320 ne doit pas présenter un
 * MCDU Airbus quand c'est un Boeing qui est au parking.
 */
function loadedAircraftMaker(title) {
  const text = String(title || "").trim();
  if (!text) return null;
  // PMDG n'édite pas que des Boeing : son DC-6 n'a pas de CDU.
  if (/\bDC-?\d/i.test(text)) return "other";
  if (/airbus|fenix|fly ?by ?wire|A3[0-8][0-9]|A2[01]N|A220|BCS[13]/i.test(text)) return "airbus";
  if (/boeing|pmdg|ifly|B7[0-8][0-9]|(?:^|[^0-9])7[0-8]7(?:[^0-9]|$)|737 ?MAX/i.test(text)) return "boeing";
  return "other";
}

function aircraftFmsProfile(plan, loadedTitle = latestAircraft?.title) {
  const code = String(plan.aircraft || "").trim().toUpperCase();
  const name = String(plan.aircraft_name || "").trim();
  const loaded = loadedAircraftMaker(loadedTitle);
  const plannedAirbus = /^(?:A30[06B]|A31[089]|A32[01]|A20N|A21N|A33[23789]|A34[2356]|A35[9K]|A388|BCS[13])$/.test(code)
    || /airbus/i.test(name);
  const plannedBoeing = /^B(?:7[0-9A-Z]{2}|3[7-9X][0-9A-Z])$/.test(code) || /boeing/i.test(name);
  if (loaded ? loaded === "airbus" : plannedAirbus) {
    return {
      kind: "airbus",
      label: "MCDU",
      init: "INIT A",
      weights: "INIT B",
      route: "F-PLN › EN ROUTE · VIA / TO",
      departure: "F-PLN › DEPARTURE",
      arrival: "F-PLN › ARRIVAL",
      radio: "RAD NAV",
      flightNumber: "FLT NBR",
      approachTransition: "VIA",
      starTransition: "TRANS",
    };
  }
  if (loaded ? loaded === "boeing" : plannedBoeing) {
    return {
      kind: "boeing",
      label: "CDU",
      init: "RTE 1",
      weights: "PERF INIT",
      route: "RTE · VIA / TO",
      departure: "DEP/ARR › DEPARTURE",
      arrival: "DEP/ARR › ARRIVAL",
      radio: "NAV RADIO",
      flightNumber: "FLT NO",
      approachTransition: "APPR TRANS",
      starTransition: "STAR TRANS",
    };
  }
  return {
    kind: "generic",
    label: "FMS",
    init: "FLIGHT PLAN",
    weights: "FLIGHT DATA",
    route: "ROUTE · VIA / TO",
    departure: "PROCEDURES › DEPARTURE",
    arrival: "PROCEDURES › ARRIVAL",
    radio: "RADIO NAV",
    flightNumber: "FLIGHT",
    approachTransition: "APPR TRANS",
    starTransition: "STAR TRANS",
  };
}

function renderMcdu(plan) {
  const panel = $("panel-mcdu");
  panel.innerHTML = "";
  const minima = loadMinima(plan);
  const loadedTitle = String(latestAircraft?.title || "").trim();
  const plannedTitle = plan.aircraft_name || plan.aircraft || "";
  const profile = aircraftFmsProfile(plan, loadedTitle);
  // Ce que l'avion contient, avant ce qu'il faudrait y saisir : la
  // vérification FMGC puis le miroir de son écran ouvrent la fiche.
  const fmsCheckCard = el("section", "card fms-check hidden");
  fmsCheckCard.id = "fms-check";
  const mirror = el("section", "card fms-mirror hidden");
  mirror.id = "fms-mirror";
  panel.append(fmsCheckCard, mirror);
  panel.append(siaApproachCard(plan));
  panel.append(minimaEditor(plan, minima));
  const profileHeader = el("div", "mcdu-profile");
  profileHeader.append(
    el("div", "card-kicker", tf("mcdu_kicker", { system: profile.label })),
    el("h2", null, loadedTitle || plannedTitle || t("mcdu_unknown_aircraft")),
    el(
      "p",
      null,
      profile.kind === "generic"
        ? t("mcdu_generic_note")
        : tf("mcdu_profile_note", { system: profile.label })
    )
  );
  if (loadedTitle && plannedTitle) {
    const badges = el("div", "route-meta");
    badges.append(el("span", "badge", `${t("acf_planned_simbrief")} · ${plannedTitle}`));
    profileHeader.append(badges);
  }
  panel.append(profileHeader);
  const screen = el("div", "mcdu");
  const d = plan.dispatch || {};
  const unit = { KGS: "kg", LBS: "lb" }[d.units] || d.units || "";
  const dep = plan.departure;
  const arr = plan.arrival;

  const pages = [
    mcduPage(profile.init, [
      mcduLine("FROM/TO", `${dep?.icao || "----"}/${arr?.icao || "----"}`),
      plan.alternate_icao && mcduLine("ALTN", plan.alternate_icao),
      plan.callsign && mcduLine(profile.flightNumber, plan.callsign),
      d.cost_index && mcduLine("COST INDEX", d.cost_index),
      plan.enroute.cruise_altitude_ft &&
        mcduLine("CRZ FL", `FL${Math.round(plan.enroute.cruise_altitude_ft / 100)}`),
    ]),
    mcduPage(profile.weights, [
      d.passengers !== null && d.passengers !== undefined && mcduLine("PAX", String(d.passengers)),
      d.zfw && mcduLine("ZFW", kg(d.zfw, unit)),
      d.zfwcg !== null && d.zfwcg !== undefined && mcduLine("ZFWCG", percentage(d.zfwcg)),
      d.block_fuel && mcduLine("BLOCK", kg(d.block_fuel, unit)),
      d.taxi_fuel && mcduLine("TAXI", kg(d.taxi_fuel, unit)),
      d.trip_fuel && mcduLine("TRIP", kg(d.trip_fuel, unit)),
      d.reserve_fuel && mcduLine("RSV", kg(d.reserve_fuel, unit)),
      d.alternate_fuel && mcduLine("ALTN", kg(d.alternate_fuel, unit)),
    ]),
    dep &&
      mcduPage(profile.departure, [
        dep.runway && mcduLine("RWY", dep.runway.value || "—", null, needsCheck(dep.runway)),
        mcduLine("SID", dep.sid.value || "—", null, needsCheck(dep.sid)),
        mcduLine("TRANS", dep.sid_transition.value || "—", t("mcdu_sid_exit"), needsCheck(dep.sid_transition)),
        dep.transition_altitude_ft && mcduLine("TRANS ALT", String(dep.transition_altitude_ft)),
      ]),
    plan.enroute.route_legs?.length &&
      mcduPage(profile.route, [
        ...plan.enroute.route_legs.map((leg) =>
          mcduLine(leg.via || "DCT", leg.to, leg.stage || null)
        ),
      ]),
    arr &&
      mcduPage(profile.arrival, [
        arr.runway && mcduLine("RWY", arr.runway.value || "—", null, needsCheck(arr.runway)),
        mcduLine("APPR", arr.approach.value || "—", null, needsCheck(arr.approach)),
        mcduLine(profile.approachTransition, arr.approach_transition.value || "—", t("mcdu_approach_transition"), needsCheck(arr.approach_transition)),
        mcduLine("STAR", arr.star.value || "—", null, needsCheck(arr.star)),
        mcduLine(profile.starTransition, arr.star_transition.value || "—", t("mcdu_star_entry"), needsCheck(arr.star_transition)),
        arr.transition_level_ft && mcduLine("TRANS LVL", String(arr.transition_level_ft)),
        arr.missed_approach_altitude_ft &&
          mcduLine("GA ALT", `${arr.missed_approach_altitude_ft} ft`, t("mcdu_missed")),
      ]),
    arr?.ils_frequency_mhz &&
      mcduPage(profile.radio, [
        mcduLine("ILS", `${arr.ils_frequency_mhz.toFixed(2)} / ${arr.ils_ident || ""}`),
        arr.ils_course_deg !== null && arr.ils_course_deg !== undefined &&
          mcduLine("CRS", `${String(Math.round(arr.ils_course_deg)).padStart(3, "0")}°`),
      ]),
    arr &&
      mcduPage("PERF APPR", [
        arr.wind && mcduLine("WIND", windLabel(arr.wind)),
        arr.wind?.qnh_hpa && mcduLine("QNH", `${Math.round(arr.wind.qnh_hpa)} hPa`),
        minima.category && mcduLine("CAT", minima.category),
        minima.mode === "RADIO" && minima.dh_ft &&
          mcduLine("RADIO", `${minima.dh_ft} ft`, t("mcdu_chart_dh")),
        minima.mode === "BARO" && minima.altitude_ft &&
          mcduLine("BARO", `${minima.altitude_ft} ft`, t("mcdu_chart_da")),
        minima.rvr_m && mcduLine("RVR", `${minima.rvr_m} m`),
        arr.missed_approach_altitude_ft &&
          mcduLine("GA ALT", `${arr.missed_approach_altitude_ft} ft`),
      ]),
  ].filter(Boolean);

  for (const page of pages) screen.append(page);

  const toConfirm = [];
  const check = (label, choice) => { if (needsCheck(choice)) toConfirm.push(label); };
  if (dep) {
    check(t("mcdu_departure_runway"), dep.runway);
    check("SID", dep.sid);
    check(t("mcdu_departure_transition"), dep.sid_transition);
  }
  if (arr) {
    check(t("mcdu_arrival_runway"), arr.runway);
    check("APPR", arr.approach);
    check("VIA", arr.approach_transition);
    check("STAR", arr.star);
    check(t("mcdu_arrival_transition"), arr.star_transition);
  }
  if (toConfirm.length) {
    screen.append(el("div", "mcdu-warn", tf("mcdu_confirm", { items: toConfirm.join(", ") })));
  }

  panel.append(screen);
  renderFmsCheck();
  renderFmsMirror();
}

/* ------------------------------------------------------------------ carte */

function renderMapBar(plan) {
  // La carte et le plan de roulage montrent le même terrain : les deux barres
  // portent les mêmes boutons, et changer d'aérodrome depuis l'une suit dans
  // l'autre.
  const bars = [$("map-airports"), $("ground-airports")].filter(Boolean);
  for (const bar of bars) bar.innerHTML = "";

  const entries = [];
  if (plan.departure) {
    entries.push({
      icao: plan.departure.icao,
      runway: plan.departure.runway?.value || null,
      role: t("departure"),
      mapRole: "departure",
    });
  }
  if (plan.arrival) {
    entries.push({
      icao: plan.arrival.icao,
      runway: plan.arrival.runway?.value || null,
      role: t("arrival"),
      mapRole: "arrival",
    });
  }

  for (const bar of bars) {
    for (const entry of entries) {
      const button = el("button", "airport-btn");
      button.dataset.mapRole = entry.mapRole;
      button.textContent = entry.icao;
      button.append(el("small", null, entry.runway ? `${entry.role} · ${entry.runway}` : entry.role));
      button.addEventListener("click", () => loadChart(entry.icao, entry.runway, entry.mapRole));
      bar.append(button);
    }
  }

  if (entries.length) loadChart(entries[0].icao, entries[0].runway, entries[0].mapRole);
}

async function loadChart(icao, runway, mapRole) {
  cancelPendingTaxiRoute();
  for (const button of document.querySelectorAll(".airport-btn")) {
    button.classList.toggle(
      "active",
      button.textContent.startsWith(icao) && button.dataset.mapRole === mapRole
    );
  }

  const params = new URLSearchParams();
  if (runway) params.set("runway", runway);

  try {
    const response = await fetch(`/api/chart/${icao}?${params}`);
    if (!response.ok) {
      // Le service dit pourquoi — terrain absent de la base, simulateur muet.
      // Annoncer « erreur réseau » enverrait chercher la panne du mauvais côté.
      const payload = await response.json().catch(() => null);
      showBanner("error", tf("ground_chart_unavailable", { icao }), [
        serviceError(payload?.detail) || t("ground_chart_unavailable_body"),
      ]);
      return;
    }
    currentChart = await response.json();
    currentIcao = icao;
    currentMapRole = mapRole;
    currentTaxiPlan = null;
    currentTaxiGuidance = null;
    automaticTaxiRouteKey = null;
    syncSiaMapOverlay();
    MAP.setChart(currentChart);
    // Le plan de roulage reçoit le terrain brut, en mètres locaux : il n'a ni
    // tuiles ni route de vol avec lesquelles s'aligner.
    GROUND.setChart(currentChart);
    GROUND.onParkingSelect(requestTaxiRoute);
    updateGroundHud();
    maybeRequestAutomaticTaxiRoute(latestAircraft);
    const routeSegments = flightStagePaths(currentPlan).map((segment) => ({
      stage: segment.stage,
      points: segment.points.map((point) => {
        const projected = projectToChart(point.lat, point.lon);
        return {
          ...projected,
          ident: point.ident,
          via: point.via,
          // Contraintes publiées : la carte les affiche sous le nom du repère.
          altitude: point.altitude,
          speed: point.speed,
        };
      }),
    }));
    MAP.setRouteSegments(routeSegments);
    syncMapTrail();
    syncFmsRoute();
    MAP.resize();
    updateHud(null);

    if (currentChart.geometry_source) {
      showBanner("warn", t("borrowed_geometry"), [
        tf("borrowed_geometry_body", { source: currentChart.geometry_source }),
      ]);
    }
  } catch (error) {
    showBanner("error", t("network_error"), [String(error)]);
  }
}

function cancelPendingTaxiRoute() {
  taxiRouteRevision += 1;
  taxiRouteRequestController?.abort();
  taxiRouteRequestController = null;
}

/**
 * Projette une position géographique dans le repère monde de la carte.
 *
 * La conversion appartient à `map.js` : route, trace, avion et fond de carte
 * doivent partager exactement la même, sous peine de dériver entre eux.
 */
function projectToChart(latitude, longitude) {
  return MAP.project(latitude, longitude);
}

/**
 * Itinéraire de roulage vers le poste cliqué sur le plan.
 *
 * Le sens découle du rôle du terrain affiché : au départ on va du poste à la
 * piste, à l'arrivée on en revient. La piste est celle que le plan a retenue,
 * déjà mise en évidence — l'utilisateur n'a donc rien à saisir.
 */
async function requestTaxiRoute(parking) {
  const runway = currentChart?.highlight_runway;
  if (!currentIcao || !runway) {
    showBanner("warn", t("taxi_no_runway"), [t("taxi_no_runway_body")]);
    return;
  }

  const params = new URLSearchParams({
    parking,
    runway,
    direction: currentMapRole === "arrival" ? "arrival" : "departure",
    via: currentTaxiClearance,
  });
  if (
    currentMapRole === "arrival" && latestAircraft?.on_ground
    && Number.isFinite(Number(latestAircraft.latitude))
    && Number.isFinite(Number(latestAircraft.longitude))
  ) {
    params.set("latitude", latestAircraft.latitude);
    params.set("longitude", latestAircraft.longitude);
  }
  taxiRouteRequestController?.abort();
  const controller = new AbortController();
  taxiRouteRequestController = controller;
  const revision = ++taxiRouteRevision;
  currentTaxiGuidance = null;
  try {
    const response = await fetch(`/api/ground/${currentIcao}/route?${params}`, {
      signal: controller.signal,
    });
    const payload = await response.json();
    if (revision !== taxiRouteRevision) return;
    if (!response.ok) {
      // Une clairance refusée garde le tracé précédent et dit pourquoi : le
      // message du service nomme la voie fautive, et se rabattre en silence sur
      // l'itinéraire calculé ferait rouler hors clairance sans le dire.
      if (currentTaxiClearance) {
        showBanner("warn", t("taxi_clearance_refused"), [
          serviceError(payload?.detail) || t("taxi_unavailable_body"),
        ]);
        return;
      }
      clearTaxiPlan();
      showBanner("warn", t("taxi_unavailable"), [t("taxi_unavailable_body")]);
      return;
    }
    currentTaxiPlan = payload;
    currentTaxiGuidance = null;
    GROUND.setPlan(payload);
    // Cadrage automatique : calculer un itinéraire n'est pas demander à
    // lâcher son appareil, contrairement au bouton Itinéraire.
    GROUND.fitPlan(true);
    updateGroundHud();
  } catch (error) {
    if (error?.name === "AbortError") return;
    showBanner("error", t("network_error"), [String(error)]);
  } finally {
    if (taxiRouteRequestController === controller) {
      taxiRouteRequestController = null;
    }
  }
}

/**
 * Propose le roulage depuis le poste où se trouve réellement l'avion.
 *
 * La proposition automatique ne concerne que le départ : à l'arrivée, la
 * position sur la piste ne permet pas de deviner le poste souhaité. Au-delà
 * de 180 m d'un parking, aucune supposition n'est faite.
 */
function maybeRequestAutomaticTaxiRoute(aircraft) {
  if (
    currentTaxiPlan || automaticTaxiRoutePending
    || currentMapRole !== "departure" || !aircraft?.on_ground
  ) return;
  // Une clairance saisie, même refusée, interdit la proposition automatique :
  // elle substituerait en silence un itinéraire calculé à celui qu'on a dicté.
  if (currentTaxiClearance) return;
  const nearest = GROUND.nearestParking(aircraft);
  if (!nearest || nearest.distance_m > 180) return;
  const key = `${currentIcao}:${currentChart?.highlight_runway}:${nearest.label}`;
  if (automaticTaxiRouteKey === key) return;

  automaticTaxiRouteKey = key;
  automaticTaxiRoutePending = true;
  requestTaxiRoute(nearest.label).finally(() => {
    automaticTaxiRoutePending = false;
  });
}

function clearTaxiPlan() {
  cancelPendingTaxiRoute();
  currentTaxiPlan = null;
  currentTaxiGuidance = null;
  currentTaxiClearance = "";
  const field = $("ground-clearance");
  if (field) {
    field.value = "";
    field.classList.remove("refused");
  }
  GROUND.setPlan(null);
  updateGroundHud();
}

/**
 * Applique la clairance saisie et recalcule le roulage.
 *
 * Le poste ne se redemande pas : c'est celui de l'itinéraire en cours, ou à
 * défaut celui où l'avion se trouve. Une saisie vide rend la main à
 * l'itinéraire calculé par NaviXav.
 */
async function applyTaxiClearance(text) {
  const clearance = String(text || "").trim();
  const parking = currentTaxiPlan?.parking?.label
    || (latestAircraft ? GROUND.nearestParking(latestAircraft)?.label : null);
  const field = $("ground-clearance");
  if (!parking) {
    showBanner("warn", t("taxi_no_parking"), [t("taxi_no_parking_body")]);
    return;
  }

  currentTaxiClearance = clearance;
  await requestTaxiRoute(parking);
  if (field) {
    field.classList.toggle(
      "refused",
      Boolean(clearance) && !currentTaxiPlan?.dictated
    );
  }
}

/**
 * Suit le roulage au fil des positions et reprend l'itinéraire si besoin.
 *
 * L'itinéraire est recalculé côté service à chaque interrogation, sans état de
 * session : le réseau y étant en cache, le calcul complet coûte quelques
 * millisecondes, bien moins que la seconde qui sépare deux positions.
 *
 * Une erreur reste muette. Le guidage au sol est un confort : le signaler
 * chaque seconde couvrirait l'écran de bandeaux pour une information que le
 * pilote lit déjà sur le tracé.
 */
async function pollTaxiGuidance(aircraft) {
  if (!currentTaxiPlan || !currentIcao || taxiRouteRequestController) return;
  // En vol, il n'y a plus rien à guider au sol.
  if (!aircraft?.on_ground) {
    if (currentTaxiGuidance) {
      currentTaxiGuidance = null;
      updateGroundHud();
    }
    return;
  }

  const requestedPlan = currentTaxiPlan;
  const revision = taxiRouteRevision;
  const params = new URLSearchParams({
    parking: requestedPlan.parking.label,
    runway: requestedPlan.runway,
    direction: requestedPlan.direction,
    latitude: aircraft.latitude,
    longitude: aircraft.longitude,
    // La clairance repart avec la position : c'est ce qui la fait survivre au
    // guidage sans que le service ait à la mémoriser.
    via: (requestedPlan.via || []).join(" "),
  });
  try {
    const response = await fetch(`/api/ground/${currentIcao}/guidance?${params}`);
    if (!response.ok) return;
    const data = await response.json();
    if (
      revision !== taxiRouteRevision || currentTaxiPlan !== requestedPlan
      || taxiRouteRequestController
    ) return;
    currentTaxiGuidance = data.guidance;
    // Le tracé n'est remplacé que s'il a changé : le redéposer à chaque
    // seconde ramènerait la progression à zéro.
    if (data.recomputed) {
      currentTaxiPlan = data.plan;
      GROUND.setPlan(data.plan);
    }
    GROUND.setProgress(data.guidance?.fix?.travelled_m ?? 0);
    updateGroundHud();
  } catch (error) {
    currentTaxiGuidance = null;
  }
}

/**
 * Bandeau du plan de roulage : la consigne du moment, puis le chemin.
 *
 * Il est distinct de celui de la carte, qui affiche cap, vitesse et altitude.
 * Au sol, aucune de ces valeurs n'aide à trouver sa piste.
 */
function updateGroundHud() {
  const hud = $("ground-hud");
  if (!hud) return;
  hud.innerHTML = "";
  hud.append(el(
    "div", "ground-title",
    currentChart ? `${currentChart.icao} · ${currentChart.name}` : "—"
  ));

  if (!currentChart) {
    hud.append(el("div", "ground-hint", t("ground_load_plan")));
    return;
  }
  if (!currentTaxiPlan) {
    const line = el("div");
    line.append(document.createTextNode(`${t("runway_selected")} `));
    line.append(el("b", null, currentChart.highlight_runway || "—"));
    hud.append(line);
    hud.append(el(
      "div", "ground-hint",
      t("ground_click_parking")
    ));
    return;
  }

  const guidance = currentTaxiGuidance;
  if (guidance) {
    const kind = guidance.arrived
      ? "done"
      : (!guidance.on_route && "lost") || (guidance.hold_short && "hold") || "go";
    // La consigne est une clé et ses valeurs : l'écran l'affiche, la voix la
    // compose à partir de sa banque de phrases.
    let call = null;
    if (guidance.arrived) call = { key: "taxi_arrived" };
    else if (!guidance.on_route) call = { key: "taxi_off_route" };
    else if (guidance.hold_short && guidance.distance_to_hold_m <= 250) {
      call = { key: "taxi_hold_short", values: { runway: guidance.hold_short } };
    } else if (guidance.next_name && guidance.distance_to_next_m <= 250) {
      const key = guidance.next_turn === "left"
        ? "taxi_turn_left"
        : guidance.next_turn === "right" ? "taxi_turn_right" : "taxi_continue";
      call = { key, values: { taxiway: guidance.next_name } };
    }
    if (call) hud.append(el("div", `ground-call is-${kind}`, tf(call.key, call.values)));
    // Aligné sur la piste au départ, le roulage est fini : la voix se tait pour
    // laisser la place au décollage. La consigne reste écrite à l'écran.
    const onDepartureRunway = currentMapRole === "departure"
      && Boolean(latestAircraft?.on_ground) && GROUND.onRunway(latestAircraft);
    announceTaxi(onDepartureRunway ? null : call);
  }

  // Le repoussage est la première consigne du départ, et la seule que le
  // pilote ne donne pas lui-même : il la lit avant de demander le tracteur, et
  // elle disparaît dès que l'avion a quitté la ligne de guidage.
  const pushback = currentTaxiPlan.pushback;
  const travelled = guidance?.fix?.travelled_m;
  if (pushback && !(travelled >= pushback.distance_m)) {
    const parts = [tf("taxi_pushback", {
      distance: Math.round(pushback.distance_m),
    })];
    if (pushback.heading !== null && pushback.heading !== undefined) {
      parts.push(tf("taxi_pushback_heading", {
        heading: String(pushback.heading).padStart(3, "0"),
      }));
    }
    hud.append(el("div", "ground-call is-push", parts.join(" · ")));
  }

  const heading = el("div");
  heading.append(document.createTextNode(
    `${currentTaxiPlan.direction === "arrival" ? t("ground_to") : t("ground_from")} `
  ));
  heading.append(el("b", null, groundLabel(currentTaxiPlan.parking?.label) || "—"));
  heading.append(document.createTextNode(
    currentTaxiPlan.direction === "arrival" ? "" : ` · ${t("runway")} ${currentTaxiPlan.runway}`
  ));
  hud.append(heading);

  hud.append(el(
    "div",
    "ground-steps",
    currentTaxiPlan.summary.map(groundLabel).join(" › ")
  ));
  // Le tracé montre déjà en pointillé ce qui dépasse la clairance ; le bandeau
  // le dit en toutes lettres, parce qu'on ne roule pas les yeux sur la carte.
  if (currentTaxiPlan.completed) {
    hud.append(el("div", "ground-hint", t("taxi_clearance_completed")));
  } else if (currentTaxiPlan.dictated) {
    hud.append(el("div", "ground-hint", t("taxi_clearance_followed")));
  }
  // Une fois le roulage commencé, c'est la distance restante qui compte.
  hud.append(el("div", null, guidance
    ? tf("metres_remaining", { distance: Math.round(guidance.remaining_m) })
    : `${Math.round(currentTaxiPlan.distance_m)} m`));
}

/* ------------------------------------------------ vitesse au roulage */

/*
 * La vitesse sol du plan de roulage, et l'alarme qui va avec.
 *
 * Aucun règlement ne fixe une vitesse de roulage universelle : les consignes
 * d'exploitation tournent autour de 25 kt en ligne droite et de 10 kt dès
 * qu'il faut tourner, s'arrêter avant une piste ou approcher un poste. Les
 * deux valeurs sont donc des réglages, pas une limite publiée, et le bandeau
 * affiche toujours celle qu'il applique — une alarme dont on ignore le seuil
 * n'apprend rien.
 *
 * Deux garde-fous évitent de crier pour rien. La piste d'abord : le décollage
 * et l'atterrissage s'y font à des vitesses qui n'ont aucun rapport avec le
 * roulage, et c'est la géométrie du terrain qui le dit, jamais la vitesse
 * elle-même — la déduire de la vitesse ferait taire l'alarme exactement quand
 * elle se justifie le plus. Le maintien ensuite : le dépassement doit tenir une
 * seconde avant le premier bip, sans quoi une bosse de piste le déclencherait.
 */

// Sous la limite, la bande où l'on prévient avant d'alarmer.
const TAXI_CAUTION_RATIO = 0.9;
// Distance à partir de laquelle la limite de virage s'applique déjà.
const TAXI_TURN_ZONE_M = 150;
// En deçà, l'avion manœuvre au pas : rien à signaler.
const TAXI_SPEED_FLOOR_KT = 2;
const TAXI_ALARM_HOLD_MS = 1000;
const TAXI_ALARM_REPEAT_MS = { caution: 3000, over: 1000 };

const taxiSpeedLimits = { straight: 25, turn: 10, sound: true };
let taxiAlarmContext = null;
let taxiAlarmLevel = null;
let taxiAlarmSince = 0;
let taxiAlarmLastBeep = 0;

function applyTaxiSpeedPreferences(values) {
  taxiSpeedLimits.straight = finiteOr(values?.taxi_speed_limit_kt, 25);
  taxiSpeedLimits.turn = Math.min(
    taxiSpeedLimits.straight,
    finiteOr(values?.taxi_turn_speed_limit_kt, 10)
  );
  taxiSpeedLimits.sound = values?.taxi_speed_alarm_sound !== false;
  syncTaxiAlarmButton();
}

/** Limite applicable ici : celle des virages dès qu'il faut ralentir. */
function taxiSpeedLimitKt(guidance) {
  const straight = taxiSpeedLimits.straight;
  const turn = Math.min(taxiSpeedLimits.turn, straight);
  if (!guidance) return straight;
  if (guidance.arrived) return turn;
  const toHold = finiteOr(guidance.distance_to_hold_m);
  if (guidance.hold_short && toHold !== null && toHold <= TAXI_TURN_ZONE_M) return turn;
  const toNext = finiteOr(guidance.distance_to_next_m);
  const turning = guidance.next_turn === "left" || guidance.next_turn === "right";
  if (turning && toNext !== null && toNext <= TAXI_TURN_ZONE_M) return turn;
  return straight;
}

/**
 * État de la vitesse au sol, ou null s'il n'y a rien à afficher.
 *
 * Le niveau « runway » affiche la vitesse sans limite ni alarme : sur la
 * piste, la vitesse de roulage ne s'applique plus.
 */
function taxiSpeedState(aircraft, guidance) {
  if (!aircraft?.on_ground || aircraft.paused) return null;
  const speed = finiteOr(aircraft.ground_speed_kt);
  if (speed === null) return null;
  if (GROUND.onRunway(aircraft)) return { speed, limit: null, level: "runway" };

  const limit = taxiSpeedLimitKt(guidance);
  let level = "ok";
  if (speed >= TAXI_SPEED_FLOOR_KT) {
    if (speed > limit) level = "over";
    else if (speed >= limit * TAXI_CAUTION_RATIO) level = "caution";
  }
  return { speed, limit, level };
}

/**
 * Bip d'alarme, synthétisé plutôt que chargé.
 *
 * Un fichier son ajouterait un actif au paquet, une latence au premier
 * déclenchement et un chemin à corriger dans l'installateur, pour deux notes.
 */
function taxiAlarmBeep(level) {
  if (!taxiSpeedLimits.sound) return;
  // Même réglage que les annonces : un seul curseur pour tout ce qui alerte.
  const peakGain = 0.09 * VOICE.volume();
  if (peakGain < 0.0002) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    taxiAlarmContext = taxiAlarmContext || new Audio();
    if (taxiAlarmContext.state === "suspended") taxiAlarmContext.resume();
    const start = taxiAlarmContext.currentTime;
    const oscillator = taxiAlarmContext.createOscillator();
    const gain = taxiAlarmContext.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = level === "over" ? 880 : 587;
    // Attaque et extinction douces : un créneau brut claque dans le casque.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
    oscillator.connect(gain).connect(taxiAlarmContext.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.2);
  } catch (_error) {
    // Sans sortie audio utilisable, l'alarme reste visuelle.
  }
}

function driveTaxiSpeedAlarm(level, now = Date.now()) {
  if (level !== taxiAlarmLevel) {
    taxiAlarmLevel = level;
    taxiAlarmSince = level === "caution" || level === "over" ? now : 0;
    taxiAlarmLastBeep = 0;
  }
  if (!taxiAlarmSince || now - taxiAlarmSince < TAXI_ALARM_HOLD_MS) return;
  if (taxiAlarmLastBeep && now - taxiAlarmLastBeep < TAXI_ALARM_REPEAT_MS[level]) return;
  taxiAlarmLastBeep = now;
  taxiAlarmBeep(level);
}

/**
 * Bandeau de vitesse du plan de roulage.
 *
 * Il vit hors du bandeau de guidage, réécrit à chaque position : reconstruire
 * ses nœuds une fois par seconde relancerait le clignotement du dépassement à
 * chaque fois, et il ne clignoterait jamais.
 */
function renderTaxiSpeed(aircraft) {
  const node = $("ground-speed");
  if (!node) return;
  const state = taxiSpeedState(aircraft, currentTaxiGuidance);
  if (!state) {
    show(node, false);
    driveTaxiSpeedAlarm("ok");
    return;
  }
  if (!node.childElementCount) {
    const readout = el("div", "ground-speed-readout");
    readout.append(
      el("span", "ground-speed-label", t("ground_short")),
      el("b", "ground-speed-value"),
      el("span", "ground-speed-unit", "kt")
    );
    node.append(readout, el("div", "ground-speed-limit"));
  }
  node.querySelector(".ground-speed-label").textContent = t("ground_short");
  node.querySelector(".ground-speed-value").textContent = String(Math.round(state.speed));
  // Le dépassement est dit en toutes lettres : une couleur seule laisserait un
  // pilote daltonien devant un chiffre qui n'a l'air de rien.
  const key = state.level === "over" ? "taxi_speed_over" : "taxi_speed_limit";
  node.querySelector(".ground-speed-limit").textContent = state.limit === null
    ? t("taxi_speed_runway")
    : tf(key, { limit: state.limit });
  node.className = `ground-speed is-${state.level}`;
  show(node, true);
  driveTaxiSpeedAlarm(state.level);
}

function syncTaxiAlarmButton() {
  const button = $("ground-alarm");
  if (!button) return;
  button.classList.toggle("active", taxiSpeedLimits.sound);
  button.setAttribute("aria-pressed", String(taxiSpeedLimits.sound));
}

/**
 * Coupe ou rétablit le bip depuis la barre du plan de roulage.
 *
 * Le réglage est le même que celui des paramètres : deux interrupteurs pour
 * une seule alarme laisseraient croire qu'on peut la couper à moitié.
 */
async function toggleTaxiAlarmSound() {
  taxiSpeedLimits.sound = !taxiSpeedLimits.sound;
  syncTaxiAlarmButton();
  if (latestStatus?.remote_client) return;
  try {
    const response = await fetch("/api/settings");
    if (!response.ok) return;
    const values = await response.json();
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, taxi_speed_alarm_sound: taxiSpeedLimits.sound }),
    });
  } catch (error) {
    // Le choix reste appliqué à l'écran même si l'enregistrement échoue.
  }
}

function applyMapPreferences(values) {
  MAP.configure({
    basemap: values?.map_basemap || "osm",
    trailColor: values?.map_trail_color || "#22d3ee",
    radarVisible: values?.map_weather_radar !== false,
    weatherStationsVisible: values?.map_weather_stations !== false,
  });
  syncWeatherMapUi();
}

/**
 * Mémorise le fond choisi depuis la barre carte.
 *
 * Le PUT attend l'ensemble des réglages : on relit donc les valeurs courantes
 * avant de n'y remplacer que le fond. Un client distant n'écrit rien.
 */
/**
 * Enregistre un réglage changé depuis une barre d'outils.
 *
 * Les valeurs courantes sont relues avant d'être renvoyées : le service attend
 * l'ensemble, et n'en poster qu'une remettrait toutes les autres à leur valeur
 * par défaut. Un client distant ne touche pas aux réglages du poste, mais son
 * affichage suit quand même le choix fait à l'écran.
 */
/*
 * Turbulence ressentie. Le service écrit dans MSFS à chaque image ; ici, on
 * règle l'effet depuis la barre ou les paramètres, sans bouton Enregistrer,
 * et l'on relève son état quatre fois par seconde pendant qu'il est actif :
 * c'est ce relevé qui cale les sons de cabine sur les secousses.
 */
const TURBULENCE_POLL_MS = 250;
const TURBULENCE_SAVE_DELAY_MS = 300;
let turbulenceSettings = { enabled: false, intensity: 100 };
let feltTurbulenceTimer = null;
let feltTurbulenceBusy = false;
let turbulenceSaveTimer = null;
let turbulencePendingPatch = null;

function turbulenceStatusText(status) {
  if (!status?.enabled) return t("turbulence_status_off");
  if (status.state === "refused") return t("turbulence_status_refused");
  if (status.state !== "active") return t("turbulence_status_waiting");
  if (!status.level) return t("turbulence_status_calm");
  const text = tf("turbulence_status_active", {
    level: t(`turbulence_level_${status.level}`),
    source: status.dominant ? t(`turbulence_source_${status.dominant}`) : "",
  });
  // Ce que l'avion fait vraiment dans MSFS : la preuve que l'effet passe.
  if (!Number.isFinite(status.felt_pitch_deg_s)) return text;
  return `${text} · ${tf("turbulence_felt", {
    pitch: status.felt_pitch_deg_s.toFixed(1),
    roll: (status.felt_roll_deg_s ?? 0).toFixed(1),
  })}`;
}

/** Les deux jeux de commandes (barre et paramètres) montrent les mêmes valeurs. */
function renderTurbulenceControls() {
  const { enabled, intensity } = turbulenceSettings;
  for (const prefix of ["settings", "quick"]) {
    const toggle = $(`${prefix}-turbulence`);
    if (toggle) toggle.checked = enabled;
    const slider = $(`${prefix}-turbulence-intensity`);
    if (slider && document.activeElement !== slider) slider.value = String(intensity);
    const output = $(`${prefix}-turbulence-intensity-value`);
    if (output) output.textContent = `${intensity} %`;
    const sound = $(`${prefix}-cabin-sound`);
    if (sound) sound.checked = CABIN_SOUND.enabled();
    const volume = $(`${prefix}-cabin-volume`);
    if (volume) {
      if (document.activeElement !== volume) volume.value = String(Math.round(CABIN_SOUND.volume() * 100));
      volume.disabled = !CABIN_SOUND.enabled();
    }
  }
  const button = $("turbulence-open");
  button?.classList.toggle("is-on", enabled);
  const badge = $("turbulence-open-value");
  if (badge) badge.textContent = enabled ? `${intensity} %` : "—";
}

function applyTurbulenceStatus(status) {
  const text = turbulenceStatusText(status);
  for (const id of ["settings-turbulence-status", "quick-turbulence-status"]) {
    const target = $(id);
    if (target) target.textContent = text;
  }
  $("turbulence-open")?.classList.toggle(
    "is-shaking", Boolean(status?.enabled && status.state === "active" && status.level)
  );
  CABIN_SOUND.update(status);
}

async function pollTurbulence() {
  if (feltTurbulenceBusy) return;
  feltTurbulenceBusy = true;
  try {
    const response = await fetch("/api/turbulence/status", { cache: "no-store" });
    if (response.ok) applyTurbulenceStatus(await response.json());
  } catch (_error) {
    // Relevé manqué : le suivant arrive dans un quart de seconde.
  } finally {
    feltTurbulenceBusy = false;
  }
}

function scheduleTurbulencePoll() {
  if (feltTurbulenceTimer) clearInterval(feltTurbulenceTimer);
  feltTurbulenceTimer = null;
  if (!turbulenceSettings.enabled) {
    applyTurbulenceStatus({ enabled: false });
    return;
  }
  void pollTurbulence();
  feltTurbulenceTimer = setInterval(pollTurbulence, TURBULENCE_POLL_MS);
}

/** Valeurs relues du service, sauf pendant qu'un réglage local part s'enregistrer. */
function syncTurbulenceFromStatus(status) {
  show($("turbulence-open"), !status?.remote_client);
  if (status?.remote_client || turbulencePendingPatch) return;
  const next = {
    enabled: Boolean(status?.turbulence_enabled),
    intensity: Number(status?.turbulence_intensity_pct) || 100,
  };
  const changed = next.enabled !== turbulenceSettings.enabled
    || next.intensity !== turbulenceSettings.intensity;
  turbulenceSettings = next;
  renderTurbulenceControls();
  if (changed || (next.enabled && !feltTurbulenceTimer)) scheduleTurbulencePoll();
}

/** Applique tout de suite à l'écran, enregistre un instant plus tard. */
function commitTurbulence(patch) {
  if ("turbulence_enabled" in patch) turbulenceSettings.enabled = patch.turbulence_enabled;
  if ("turbulence_intensity_pct" in patch) turbulenceSettings.intensity = patch.turbulence_intensity_pct;
  renderTurbulenceControls();
  turbulencePendingPatch = { ...(turbulencePendingPatch || {}), ...patch };
  if (turbulenceSaveTimer) clearTimeout(turbulenceSaveTimer);
  turbulenceSaveTimer = setTimeout(async () => {
    const pending = turbulencePendingPatch;
    turbulenceSaveTimer = null;
    const saved = await persistSetting(pending);
    if (turbulencePendingPatch === pending) turbulencePendingPatch = null;
    if (saved && latestStatus) {
      latestStatus.turbulence_enabled = saved.turbulence_enabled;
      latestStatus.turbulence_intensity_pct = saved.turbulence_intensity_pct;
    }
    scheduleTurbulencePoll();
  }, TURBULENCE_SAVE_DELAY_MS);
  if ("turbulence_enabled" in patch) scheduleTurbulencePoll();
}

function positionTurbulencePopover() {
  const button = $("turbulence-open");
  const popover = $("turbulence-popover");
  if (!button || !popover) return;
  const rect = button.getBoundingClientRect();
  const width = popover.offsetWidth || 300;
  const left = Math.min(Math.max(16, rect.right - width), window.innerWidth - width - 16);
  popover.style.top = `${Math.round(rect.bottom + 8)}px`;
  popover.style.left = `${Math.round(left)}px`;
}

function setTurbulencePopover(open) {
  const popover = $("turbulence-popover");
  const button = $("turbulence-open");
  if (!popover || !button) return;
  show(popover, open);
  button.setAttribute("aria-expanded", String(open));
  if (open) {
    renderTurbulenceControls();
    positionTurbulencePopover();
    $("quick-turbulence")?.focus();
  }
}

function initTurbulenceControls() {
  for (const prefix of ["settings", "quick"]) {
    $(`${prefix}-turbulence`)?.addEventListener("change", (event) => {
      commitTurbulence({ turbulence_enabled: event.target.checked });
    });
    const slider = $(`${prefix}-turbulence-intensity`);
    slider?.addEventListener("input", () => {
      commitTurbulence({ turbulence_intensity_pct: Number(slider.value) || 100 });
    });
    $(`${prefix}-cabin-sound`)?.addEventListener("change", (event) => {
      CABIN_SOUND.setEnabled(event.target.checked);
      renderTurbulenceControls();
    });
    const volume = $(`${prefix}-cabin-volume`);
    volume?.addEventListener("input", () => {
      CABIN_SOUND.setVolume(Number(volume.value) / 100);
      renderTurbulenceControls();
    });
  }
  $("turbulence-open")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setTurbulencePopover($("turbulence-popover").classList.contains("hidden"));
  });
  document.addEventListener("pointerdown", (event) => {
    const popover = $("turbulence-popover");
    if (!popover || popover.classList.contains("hidden")) return;
    if (popover.contains(event.target) || $("turbulence-open")?.contains(event.target)) return;
    setTurbulencePopover(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || $("turbulence-popover")?.classList.contains("hidden")) return;
    setTurbulencePopover(false);
    $("turbulence-open")?.focus();
  });
  window.addEventListener("resize", positionTurbulencePopover);
  renderTurbulenceControls();
}

/*
 * Caméra cinématique. Le service pilote la caméra de MSFS image par image ;
 * ici, la régie : confier la caméra au réalisateur ou fixer un plan, régler
 * le rythme, couper tout de suite. L'état est relevé chaque seconde tant
 * qu'elle filme, et le temps avant la coupe défile en continu entre deux
 * relevés. Rien n'est enregistré : une tablette du réseau local peut aussi
 * tenir la régie.
 */
const CAMERA_POLL_MS = 1000;
const CAMERA_ATTENTION_STATES = new Set(["waiting", "taken", "blocked", "refused", "unsupported", "unavailable"]);
const CAMERA_PREFS_KEY = "navixav-camera-prefs";
const CAMERA_SHOTS = ["orbit", "chase", "wingman", "flyby", "spotter", "tower"];
let cameraStatus = { mode: "off", state: "off", pace: "normal", transition: "cut", held: false, playlist: CAMERA_SHOTS };
let cameraTimer = null;
let cameraBusy = false;
let cameraShownShot = null;
let cameraCut = null; // { deadline, holdMs } en millisecondes de performance.now()
let cameraFrame = null;
const CAMERA_FRAMING_DEFAULT = { distance: 1, height: 0, angle: 0 };
const CAMERA_ADJUSTABLE = {
  orbit: ["distance", "height"], chase: ["distance", "height", "angle"], wingman: ["distance", "height", "angle"],
  flyby: ["distance", "height"], spotter: ["distance"], tower: ["distance"],
};
let cameraFramingShot = "orbit";
let cameraFramingTimer = null;
let cameraFramingPending = {};

/** Réglages de montage propres à chaque appareil (rythme, enchaînement, sélection). */
function loadCameraPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(CAMERA_PREFS_KEY) || "{}");
    const playlist = Array.isArray(prefs.playlist) ? prefs.playlist.filter((name) => CAMERA_SHOTS.includes(name)) : [];
    const framing = {};
    for (const shot of CAMERA_SHOTS) {
      const saved = prefs.framing?.[shot] || {};
      framing[shot] = {
        distance: Number.isFinite(saved.distance) ? saved.distance : 1,
        height: Number.isFinite(saved.height) ? saved.height : 0,
        angle: Number.isFinite(saved.angle) ? saved.angle : 0,
      };
    }
    return {
      pace: ["calm", "normal", "dynamic"].includes(prefs.pace) ? prefs.pace : "normal",
      transition: ["cut", "glide"].includes(prefs.transition) ? prefs.transition : "cut",
      playlist: playlist.length ? playlist : CAMERA_SHOTS,
      framing,
    };
  } catch (_error) {
    return { pace: "normal", transition: "cut", playlist: CAMERA_SHOTS, framing: {} };
  }
}

function saveCameraPrefs() {
  try {
    const { pace, transition, playlist, framing } = cameraStatus;
    localStorage.setItem(CAMERA_PREFS_KEY, JSON.stringify({ pace, transition, playlist, framing }));
  } catch (_error) {
    // Stockage indisponible : les réglages valent pour cette session.
  }
}

function cameraFramingOf(shot) {
  return { ...CAMERA_FRAMING_DEFAULT, ...(cameraStatus.framing?.[shot] || {}) };
}

function isDefaultFraming(framing) {
  return framing.distance === 1 && framing.height === 0 && framing.angle === 0;
}

/** Curseurs du plan réglé : seuls ceux qui ont un sens pour ce plan. */
function renderCameraFraming() {
  const select = $("camera-framing-shot");
  if (!select) return;
  if (document.activeElement !== select) select.value = cameraFramingShot;
  const framing = cameraFramingOf(cameraFramingShot);
  const adjustable = CAMERA_ADJUSTABLE[cameraFramingShot] || [];
  const signed = (value, unit) => `${value > 0 ? "+" : ""}${value}${unit}`;
  const display = {
    distance: [Math.round(framing.distance * 100), `${Math.round(framing.distance * 100)} %`],
    height: [Math.round(framing.height * 100), signed(Math.round(framing.height * 100), " %")],
    angle: [Math.round(framing.angle), signed(Math.round(framing.angle), "°")],
  };
  for (const key of ["distance", "height", "angle"]) {
    const row = document.querySelector(`.camera-slider[data-framing="${key}"]`);
    if (!row) continue;
    show(row, adjustable.includes(key));
    const input = $(`camera-framing-${key}`);
    if (input && document.activeElement !== input) input.value = String(display[key][0]);
    const output = $(`camera-framing-${key}-value`);
    if (output) output.textContent = display[key][1];
    row.classList.toggle("is-changed", framing[key] !== CAMERA_FRAMING_DEFAULT[key]);
  }
  const distanceLabel = $("camera-framing-distance-label");
  if (distanceLabel) {
    distanceLabel.textContent = t(cameraFramingShot === "tower" ? "camera_framing_zoom" : "camera_framing_distance");
  }
  const note = $("camera-framing-note");
  if (note) note.textContent = ["flyby", "spotter"].includes(cameraFramingShot) ? t("camera_framing_fixed_note") : "";
  const reset = $("camera-framing-reset");
  if (reset) reset.disabled = isDefaultFraming(framing);
  const resetAll = $("camera-framing-reset-all");
  if (resetAll) resetAll.disabled = CAMERA_SHOTS.every((shot) => isDefaultFraming(cameraFramingOf(shot)));
}

/** Applique un curseur tout de suite à l'écran, l'envoie au service un instant plus tard. */
function adjustCameraFraming(key, value) {
  const shot = cameraFramingShot;
  const framing = { ...cameraFramingOf(shot), [key]: value };
  cameraStatus.framing = { ...(cameraStatus.framing || {}), [shot]: framing };
  cameraFramingPending[shot] = { ...(cameraFramingPending[shot] || {}), shot, [key]: value };
  renderCameraFraming();
  saveCameraPrefs();
  if (cameraFramingTimer) clearTimeout(cameraFramingTimer);
  cameraFramingTimer = setTimeout(() => {
    const framingList = Object.values(cameraFramingPending);
    cameraFramingPending = {};
    cameraFramingTimer = null;
    void commandCamera({ framing: framingList });
  }, 120);
}

function resetCameraFraming(target) {
  const framing = { ...(cameraStatus.framing || {}) };
  for (const shot of target === "all" ? CAMERA_SHOTS : [target]) framing[shot] = { ...CAMERA_FRAMING_DEFAULT };
  cameraStatus.framing = framing;
  renderCameraFraming();
  saveCameraPrefs();
  void commandCamera({ reset_framing: target });
}

function cameraHint(status) {
  const state = status?.state || "off";
  if (state === "unavailable") return t(`camera_unavailable_${status.shot || "flyby"}`);
  if (CAMERA_ATTENTION_STATES.has(state) || state === "off") return t(`camera_status_${state}`);
  if (status.mode === "auto" && status.held) return t("camera_hint_held");
  if (status.mode !== "auto") return t(`camera_hint_${status.shot || status.mode}`);
  if (!cameraCut) return t("camera_hint_auto");
  const seconds = Math.max(0, Math.ceil((cameraCut.deadline - performance.now()) / 1000));
  return tf("camera_next_cut", { seconds });
}

function tickCameraProgress() {
  cameraFrame = null;
  const bar = $("camera-progress-bar");
  const hint = $("camera-live-hint");
  if (!cameraCut || cameraStatus.state !== "active") {
    if (bar) bar.style.width = "0";
    return;
  }
  const remaining = Math.max(0, cameraCut.deadline - performance.now());
  if (bar) bar.style.width = `${Math.min(100, (1 - remaining / cameraCut.holdMs) * 100)}%`;
  if (hint) hint.textContent = cameraHint(cameraStatus);
  if (!$("camera-popover")?.classList.contains("hidden")) {
    cameraFrame = requestAnimationFrame(tickCameraProgress);
  }
}

function renderCamera(status) {
  // Un curseur en cours de réglage garde sa valeur jusqu'à son envoi.
  const incoming = cameraFramingTimer && status?.framing ? { ...status, framing: cameraStatus.framing } : status;
  cameraStatus = { ...cameraStatus, ...(incoming || {}) };
  const { mode = "off", state = "off", shot = null, phase = null } = cameraStatus;
  const active = state === "active";
  cameraCut = active && mode === "auto" && cameraStatus.next_cut_s != null && cameraStatus.hold_s
    ? { deadline: performance.now() + cameraStatus.next_cut_s * 1000, holdMs: cameraStatus.hold_s * 1000 }
    : null;

  $("camera-open")?.classList.toggle("is-on", mode !== "off");
  const badge = $("camera-open-value");
  if (badge) {
    badge.textContent = active && shot ? t(`camera_shot_${shot}`) : "";
    show(badge, active && Boolean(shot));
  }
  const chip = $("camera-chip");
  if (chip) {
    const chipState = mode === "off" && state === "off" ? "off" : state;
    chip.dataset.state = chipState;
    chip.textContent = t(`camera_chip_${chipState}`);
  }
  const live = $("camera-live");
  if (live) live.dataset.state = state;
  const shotLabel = $("camera-live-shot");
  if (shotLabel) {
    const name = active && shot ? t(`camera_shot_${shot}`) : mode === "off" ? "—" : t("camera_shot_standby");
    if (name !== shotLabel.textContent) {
      shotLabel.textContent = name;
      if (active && shot && shot !== cameraShownShot) {
        shotLabel.classList.remove("is-cut");
        void shotLabel.offsetWidth; // relance l'animation de coupe
        shotLabel.classList.add("is-cut");
      }
    }
  }
  if (active && shot && shot !== cameraShownShot) cameraFramingShot = shot;
  cameraShownShot = active ? shot : null;
  const phaseLabel = $("camera-live-phase");
  if (phaseLabel) phaseLabel.textContent = active && mode === "auto" && phase ? t(`camera_phase_${phase}`) : "";
  const hint = $("camera-live-hint");
  if (hint) hint.textContent = cameraHint(cameraStatus);

  for (const button of document.querySelectorAll("[data-camera-mode]")) {
    const own = button.dataset.cameraMode;
    button.setAttribute("aria-pressed", String(own === mode));
    button.classList.toggle("is-live", mode === "auto" && active && own === shot);
  }
  // Chaque choix s'explique : la ligne sous les boutons décrit l'option
  // retenue, l'infobulle de chaque bouton décrit la sienne.
  const pace = cameraStatus.pace || "normal";
  for (const button of document.querySelectorAll("[data-camera-pace]")) {
    button.setAttribute("aria-pressed", String(button.dataset.cameraPace === pace));
    button.title = t(`camera_pace_${button.dataset.cameraPace}_hint`);
  }
  const paceHint = $("camera-pace-hint");
  if (paceHint) paceHint.textContent = t(`camera_pace_${pace}_hint`);
  const transition = cameraStatus.transition || "cut";
  for (const button of document.querySelectorAll("[data-camera-transition]")) {
    button.setAttribute("aria-pressed", String(button.dataset.cameraTransition === transition));
    button.title = t(`camera_transition_${button.dataset.cameraTransition}_hint`);
  }
  const transitionHint = $("camera-transition-hint");
  if (transitionHint) transitionHint.textContent = t(`camera_transition_${transition}_hint`);
  const playlist = cameraStatus.playlist || CAMERA_SHOTS;
  for (const button of document.querySelectorAll("[data-camera-playlist]")) {
    button.setAttribute("aria-pressed", String(playlist.includes(button.dataset.cameraPlaylist)));
  }
  const towerTile = document.querySelector('[data-camera-mode="tower"]');
  if (towerTile) {
    const towers = cameraStatus.towers || [];
    towerTile.title = towers.length ? tf("camera_tower_known", { airports: towers.join(" · ") }) : t("camera_tower_unknown");
  }
  const hold = $("camera-hold");
  if (hold) {
    hold.disabled = !(active && mode === "auto");
    hold.setAttribute("aria-pressed", String(Boolean(cameraStatus.held)));
  }
  const next = $("camera-next");
  if (next) next.disabled = !active;
  const release = $("camera-release");
  if (release) release.disabled = mode === "off";

  renderCameraFraming();
  if (cameraFrame) cancelAnimationFrame(cameraFrame);
  cameraFrame = requestAnimationFrame(tickCameraProgress);
}

async function pollCamera() {
  if (cameraBusy) return;
  cameraBusy = true;
  try {
    const response = await fetch("/api/camera/status", { cache: "no-store" });
    if (response.ok) renderCamera(await response.json());
  } catch (_error) {
    // Relevé manqué : le suivant arrive dans une seconde.
  } finally {
    cameraBusy = false;
  }
  scheduleCameraPoll();
}

function scheduleCameraPoll() {
  const filming = (cameraStatus.mode || "off") !== "off";
  if (filming && !cameraTimer) cameraTimer = setInterval(pollCamera, CAMERA_POLL_MS);
  if (!filming && cameraTimer) {
    clearInterval(cameraTimer);
    cameraTimer = null;
  }
}

/** Envoie une commande ; l'écran réagit tout de suite, le service confirme. */
async function commandCamera(command) {
  if ("mode" in command) {
    renderCamera({
      mode: command.mode,
      state: command.mode === "off" ? "off" : "waiting",
      shot: null, phase: null, next_cut_s: null, hold_s: null,
    });
  } else {
    const local = {};
    for (const key of ["pace", "transition", "playlist", "held"]) if (key in command) local[key] = command[key];
    renderCamera(local);
    if (["pace", "transition", "playlist"].some((key) => key in command)) saveCameraPrefs();
  }
  try {
    const response = await fetch("/api/camera", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    if (response.ok) renderCamera(await response.json());
  } catch (_error) {
    // Le relevé suivant remettra l'affichage d'accord avec le service.
  }
  scheduleCameraPoll();
}

function positionCameraPopover() {
  const button = $("camera-open");
  const popover = $("camera-popover");
  if (!button || !popover) return;
  const rect = button.getBoundingClientRect();
  const width = popover.offsetWidth || 360;
  const left = Math.min(Math.max(16, rect.right - width), window.innerWidth - width - 16);
  popover.style.top = `${Math.round(rect.bottom + 8)}px`;
  popover.style.left = `${Math.round(left)}px`;
}

function setCameraPopover(open) {
  const popover = $("camera-popover");
  const button = $("camera-open");
  if (!popover || !button) return;
  show(popover, open);
  button.setAttribute("aria-expanded", String(open));
  if (open) {
    setTurbulencePopover(false);
    renderCamera(cameraStatus);
    positionCameraPopover();
    void pollCamera();
    $("camera-mode-auto")?.focus();
  }
}

function initCameraControls() {
  for (const button of document.querySelectorAll("[data-camera-mode]")) {
    button.addEventListener("click", () => {
      const mode = button.dataset.cameraMode;
      // Un second appui sur le plan fixé le replace (nouvel angle, nouveau point de passage).
      void commandCamera(mode === cameraStatus.mode ? { next: true } : { mode });
    });
  }
  for (const button of document.querySelectorAll("[data-camera-pace]")) {
    button.addEventListener("click", () => void commandCamera({ pace: button.dataset.cameraPace }));
  }
  for (const button of document.querySelectorAll("[data-camera-transition]")) {
    button.addEventListener("click", () => void commandCamera({ transition: button.dataset.cameraTransition }));
  }
  for (const button of document.querySelectorAll("[data-camera-playlist]")) {
    button.addEventListener("click", () => {
      const current = new Set(cameraStatus.playlist || CAMERA_SHOTS);
      const name = button.dataset.cameraPlaylist;
      if (current.has(name)) current.delete(name);
      else current.add(name);
      // Le réalisateur garde toujours au moins un plan.
      if (!current.size) return;
      void commandCamera({ playlist: CAMERA_SHOTS.filter((shot) => current.has(shot)) });
    });
  }
  $("camera-hold")?.addEventListener("click", () => void commandCamera({ held: !cameraStatus.held }));
  $("camera-framing-shot")?.addEventListener("change", (event) => {
    cameraFramingShot = event.target.value;
    renderCameraFraming();
  });
  const framingScale = { distance: 100, height: 100, angle: 1 };
  for (const key of ["distance", "height", "angle"]) {
    $(`camera-framing-${key}`)?.addEventListener("input", (event) => {
      adjustCameraFraming(key, Number(event.target.value) / framingScale[key]);
    });
  }
  $("camera-framing-reset")?.addEventListener("click", () => resetCameraFraming(cameraFramingShot));
  $("camera-framing-reset-all")?.addEventListener("click", () => resetCameraFraming("all"));
  $("camera-next")?.addEventListener("click", () => void commandCamera({ next: true }));
  $("camera-release")?.addEventListener("click", () => void commandCamera({ mode: "off" }));
  $("camera-open")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setCameraPopover($("camera-popover").classList.contains("hidden"));
  });
  $("turbulence-open")?.addEventListener("click", () => setCameraPopover(false));
  document.addEventListener("pointerdown", (event) => {
    const popover = $("camera-popover");
    if (!popover || popover.classList.contains("hidden")) return;
    if (popover.contains(event.target) || $("camera-open")?.contains(event.target)) return;
    setCameraPopover(false);
  });
  document.addEventListener("keydown", (event) => {
    const popover = $("camera-popover");
    if (!popover || popover.classList.contains("hidden")) return;
    if (event.key === "Escape") {
      setCameraPopover(false);
      $("camera-open")?.focus();
      return;
    }
    // Raccourcis de régie, panneau ouvert : A réalisateur, 1 à 6 les plans,
    // G garder le plan, espace plan suivant, Échap fermer.
    if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "a" || event.key === "A") void commandCamera({ mode: "auto" });
    else if (/^[1-6]$/.test(event.key)) void commandCamera({ mode: CAMERA_SHOTS[Number(event.key) - 1] });
    else if ((event.key === "g" || event.key === "G") && cameraStatus.mode === "auto") {
      void commandCamera({ held: !cameraStatus.held });
    }
    else if (event.key === " " && cameraStatus.state === "active") void commandCamera({ next: true });
    else return;
    event.preventDefault();
  });
  window.addEventListener("resize", positionCameraPopover);
  window.addEventListener("navixav:languagechange", () => renderCamera(cameraStatus));
  // Chaque appareil retrouve ses réglages de montage et les confie au service.
  const prefs = loadCameraPrefs();
  renderCamera(prefs);
  const framing = CAMERA_SHOTS.filter((shot) => prefs.framing?.[shot] && !isDefaultFraming(prefs.framing[shot]))
    .map((shot) => ({ shot, ...prefs.framing[shot] }));
  const { pace, transition, playlist } = prefs;
  void commandCamera({ pace, transition, playlist, ...(framing.length ? { framing } : {}) }).then(() => pollCamera());
}

async function persistSetting(patch) {
  if (latestStatus?.remote_client) return;
  try {
    const response = await fetch("/api/settings");
    if (!response.ok) return;
    const values = await response.json();
    const saved = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, ...patch }),
    });
    if (!saved.ok) return null;
    return await saved.json();
  } catch (error) {
    // Le choix reste appliqué à l'écran même si l'enregistrement échoue.
    return null;
  }
}

async function loadMapPreferences(status = latestStatus) {
  if (status?.remote_client) {
    applyMapPreferences(status);
    applyTaxiSpeedPreferences(status);
    return;
  }
  const response = await fetch("/api/settings");
  if (!response.ok) return;
  const values = await response.json();
  applyMapPreferences(values);
  applyTaxiSpeedPreferences(values);
}

function setLiveState(online, text, paused = false) {
  // Les deux vues portent le même état : passer de l'une à l'autre ne doit pas
  // laisser croire que le simulateur a été perdu.
  for (const [pill, label] of [
    [$("live-pill"), $("live-text")],
    [$("ground-live-pill"), $("ground-live-text")],
  ]) {
    if (!pill) continue;
    pill.classList.toggle("online", online && !paused);
    pill.classList.toggle("paused", online && paused);
    if (label) label.textContent = text;
  }
}

function updateHud(aircraft) {
  const hud = $("map-hud");
  hud.innerHTML = "";
  hud.append(el("div", "hud-title", currentChart ? `${currentChart.icao} · ${currentChart.name}` : "—"));

  if (!aircraft) {
    hud.append(el("div", null, t("aircraft_not_located")));
    if (currentChart?.highlight_runway) {
      const line = el("div");
      line.append(document.createTextNode(`${t("runway_selected")} `));
      line.append(el("b", null, currentChart.highlight_runway));
      hud.append(line);
    }
    return;
  }

  const heading = finiteOr(aircraft.heading_true_deg);
  const groundSpeed = finiteOr(aircraft.ground_speed_kt);
  const verticalSpeed = finiteOr(aircraft.vertical_speed_fpm);
  const airspeed = finiteOr(aircraft.indicated_airspeed_kt);
  const temperature = finiteOr(aircraft.configuration?.total_air_temperature_c);
  const rows = [
    [t("heading_short"), heading !== null ? `${String(Math.round(heading)).padStart(3, "0")}°` : "—"],
    [t("ground_short"), groundSpeed !== null ? `${Math.round(groundSpeed)} kt` : "—"],
    ["IAS", airspeed !== null ? `${Math.round(airspeed)} kt` : "—"],
    [t("altitude_short"), progressAltitudeLabel(aircraft, null)],
  ];
  // Le variomètre n'a de sens qu'en vol, et le bruit au sol le rendrait
  // illisible : il n'apparaît que si la trajectoire monte ou descend.
  if (!aircraft.on_ground && verticalSpeed !== null && Math.abs(verticalSpeed) >= 50) {
    const rounded = Math.round(verticalSpeed / 50) * 50;
    rows.push(["Vz", `${rounded > 0 ? "+" : ""}${rounded} ft/min`]);
  }
  if (temperature !== null) rows.push([t("temperature_short"), `${Math.round(temperature)} °C`]);
  rows.push([t("phase"), detectFlightPhase(aircraft, projectAircraftOnFlightPath(aircraft))]);

  for (const [label, value] of rows) {
    const line = el("div");
    line.append(document.createTextNode(`${label} `));
    line.append(el("b", null, value));
    hud.append(line);
  }
  if (currentChart?.highlight_runway) {
    const line = el("div");
    line.append(document.createTextNode(`${t("runway")} `));
    line.append(el("b", null, currentChart.highlight_runway));
    hud.append(line);
  }
}

/** Ce que le module Escale doit savoir du plan, ramené en kilogrammes. */
function turnaroundContext(aircraft) {
  const dispatch = currentPlan?.dispatch || {};
  const weight = (value) => ofpFuelKg(currentPlan, value);
  return {
    aircraft,
    fms: latestFms,
    // Chargement réel publié par l'avion (EFB du Fenix), même sans plan FMGC.
    payload: latestAircraftPayload,
    planKey: currentPlan ? flightSummaryPlanKey(currentPlan) : null,
    ofp: {
      pax: finiteOr(dispatch.passengers),
      zfwKg: plannedZfwKg(currentPlan),
      towKg: weight(dispatch.takeoff_weight),
      blockFuelKg: weight(dispatch.block_fuel),
      taxiFuelKg: weight(dispatch.taxi_fuel),
      zfwcg: finiteOr(dispatch.zfwcg),
      offBlock: dispatch.off_block || null,
      callsign: currentPlan?.callsign || "",
      departure: currentPlan?.departure?.icao || "",
      arrival: currentPlan?.arrival?.icao || "",
      type: currentPlan?.aircraft || "",
      registration: dispatch.registration || "",
    },
    targetStand: currentTaxiPlan?.parking?.label || null,
    arrival: Boolean(aircraft) && (
      currentMapRole === "arrival"
      || detectFlightPhaseKey(aircraft, projectAircraftOnFlightPath(aircraft)) === "phase_taxi_in"
    ),
    groundVdgs: $("ground-vdgs"),
    openTab: (tab) => selectTab(tab, true),
  };
}

function updateTurnaround(aircraft) {
  syncTurnaroundAvailability(aircraft);
  try {
    TURNAROUND.update(turnaroundContext(aircraft));
  } catch (error) {
    // L'escale est un confort : une erreur de rendu ne coupe jamais le suivi.
    console.error("Module Escale", error);
  }
}

/* Jalons d'escale annoncés à la voix, si la banque sait les dire. */
const TURNAROUND_VOICE_KEYS = {
  boarding_completed: "voice_gsx_boarding_done",
  deboarding_completed: "voice_gsx_deboarding_done",
  refueling_completed: "voice_gsx_refuel_done",
  cargo_completed: "voice_gsx_cargo_done",
  pushback_completed: "voice_gsx_pushback_done",
};

TURNAROUND.onEvent((event) => {
  const key = TURNAROUND_VOICE_KEYS[event.type];
  if (key) VOICE.announce([{ key }]);
  // Les mêmes jalons, dits par l'équipage et le sol à la radio ou à
  // l'interphone. Un repoussage GSX a déjà la voix de son équipage.
  const gsxPushback = Boolean(event.aircraft?.ground_services);
  TOWER.notify(event.type, { gsxPushback });
});

/** Fréquence de départ publiée par MSFS, si elle est unique ; sinon l'approche. */
function towerDepartureMhz() {
  const rows = currentPlan?.departure?.frequencies || [];
  for (const code of ["DEP", "APP"]) {
    const row = rows.find((entry) => entry.code === code);
    if (row?.stations?.length === 1) return row.stations[0].mhz;
  }
  return null;
}

/*
 * Nom de la destination dit dans la clairance : la ville de l'aérodrome, lue
 * une fois dans la base de navigation, à défaut son nom.
 */
const towerPlaceNames = new Map();

function towerDestination(icao) {
  const code = String(icao || "").toUpperCase();
  if (!code) return "";
  if (!towerPlaceNames.has(code)) {
    towerPlaceNames.set(code, "");
    fetch(`/api/airport/${encodeURIComponent(code)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((airport) => {
        const place = String(airport?.city || airport?.name || "").trim();
        // Les noms MSFS sont en capitales : la voix les lit mieux en casse normale.
        towerPlaceNames.set(code, place.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu, (m) => m.toUpperCase()));
      })
      .catch(() => {});
  }
  return towerPlaceNames.get(code);
}

/** Ce que la tour hors ligne sait du vol chargé. */
function towerContext(aircraft) {
  const trueHeading = finiteOr(aircraft?.heading_true_deg);
  const magneticHeading = finiteOr(aircraft?.heading_magnetic_deg);
  // Déclinaison est positive, tirée de l'avion lui-même : cap vrai moins cap
  // magnétique. Aucune convention de signe d'une autre source à deviner.
  const magVar = trueHeading !== null && magneticHeading !== null
    ? ((trueHeading - magneticHeading + 540) % 360) - 180
    : 0;
  const source = latestStatus?.traffic_source;
  return {
    aircraft,
    guidance: currentTaxiGuidance,
    role: currentMapRole,
    onRunway: Boolean(aircraft?.on_ground) && GROUND.onRunway(aircraft),
    planKey: currentPlan ? flightSummaryPlanKey(currentPlan) : null,
    callsign: currentPlan?.callsign || (latestFms?.available ? latestFms.flight_number : ""),
    runway: currentPlan?.departure?.runway?.value || "",
    departureIcao: currentPlan?.departure?.icao || "",
    windDirection: aircraft?.configuration?.wind_direction_deg,
    windSpeed: aircraft?.configuration?.wind_speed_kt,
    magVar,
    departureMhz: towerDepartureMhz(),
    // Moteur vocal facultatif installé : phrases entières, préparées à l'avance.
    engine: Boolean(latestStatus?.voice_engine),
    destination: towerDestination(currentPlan?.arrival?.icao),
    sid: currentPlan?.departure?.sid?.value || "",
    passengers: finiteOr(aircraft?.ground_services?.passengers_boarded),
    pushbackHeading: finiteOr(currentTaxiPlan?.pushback?.heading),
    taxiways: currentTaxiPlan?.via || [],
    stand: currentMapRole === "arrival" ? currentTaxiPlan?.parking?.label || "" : "",
    standDistance: aircraft?.on_ground ? GROUND.nearestParking(aircraft)?.distance_m ?? null : null,
    gsxDeparture: aircraft?.ground_services?.departure || null,
    pushbackActive: TURNAROUND.pushbackActive(aircraft),
    docked: TURNAROUND.docked(),
    // Un vrai contrôleur est sur la fréquence : la tour fictive se tait.
    online: Boolean(latestStatus?.traffic_enabled) && (source === "vatsim" || source === "ivao"),
  };
}

function applyAircraftState(aircraft) {
  latestAircraft = aircraft;
  if (currentPlan && String(aircraft?.title || "").trim() !== renderedAircraftTitle) {
    renderAircraft(currentPlan, aircraft);
    // Changement d'appareil : la fiche MCDU/CDU suit l'avion chargé.
    renderMcdu(currentPlan);
  }
  if (currentChart) {
    const point = projectToChart(aircraft.latitude, aircraft.longitude);
    MAP.setAircraft({
      x: point.x,
      y: point.y,
      heading: aircraft.heading_true_deg,
    });
    // Le plan de roulage reçoit la position telle quelle : il la projette
    // lui-même dans le repère local du terrain.
    GROUND.setAircraft(aircraft);
    maybeRequestAutomaticTaxiRoute(aircraft);
  }
  updateHud(aircraft);
  // La vitesse au sol suit chaque position, avec ou sans itinéraire chargé.
  renderTaxiSpeed(aircraft);
  updateRouteStripProgress(aircraft);
  updateFlightPanel(aircraft);
  updateTurnaround(aircraft);
  if (!replayActive) TOWER.update(towerContext(aircraft)).catch(() => {});
  updateDispatchLive(aircraft);
  recordCurrentFlightTrail(aircraft);
  updateFlightSummary(aircraft);
}

async function pollLive() {
  const chart = currentChart, plan = currentPlan;
  const context = () => chart === currentChart && plan === currentPlan;
  const poll = beginPoll("pollLive", context);
  if (!poll) return;
  try {
    if (!currentChart) return;

    const params = new URLSearchParams({
      aircraft: currentPlan?.aircraft_name || currentPlan?.aircraft || "",
    });
    if (currentChart.highlight_runway) params.set("runway", currentChart.highlight_runway);

    try {
      const data = await poll.json(`/api/live?${params}`);
      if (!poll.current()) return;
      if (!data.connected) {
        setLiveState(false, t("sim_disconnected"));
        MAP.clearAircraft();
        GROUND.clearAircraft();
        // Le simulateur parti, son trafic n'existe plus. Celui du réseau, lui,
        // reste vrai : la carte le garde.
        trafficGeneration += 1;
        resetGroundTraffic();
        updateHud(null);
        renderTaxiSpeed(null);
        updateGroundHud();
        updateRouteStripProgress(null);
        latestAircraft = null;
        if (currentPlan && renderedAircraftTitle) {
          renderAircraft(currentPlan, null);
          renderMcdu(currentPlan);
        }
        updateFlightPanel(null);
        updateTurnaround(null);
        updateDispatchLive(null);
        renderProcedurePanel(currentProcedures, null);
        return;
      }
      const aircraft = data.aircraft;
      setLiveState(
        true,
        aircraft.paused ? t("sim_paused") : `${aircraft.source} · ${t("live")}`,
        Boolean(aircraft.paused),
      );
      applyAircraftState(aircraft);
      handleLandingReport(data.landing);
      updateProcedures(data.procedures, aircraft);
      pollTaxiGuidance(aircraft);
    } catch (error) {
      if (!poll.current()) return;
      setLiveState(false, t("connection_error"));
      updateRouteStripProgress(null);
      updateFlightPanel(null);
      updateDispatchLive(null);
      renderProcedurePanel(currentProcedures, null);
    }

  } finally {
    poll.finish();
  }
}

function startLiveLoop() {
  if (liveTimer) return;
  pollLive();
  liveTimer = setInterval(pollLive, LIVE_INTERVAL_MS);
  if (!fmsTimer) {
    pollFms();
    fmsTimer = setInterval(pollFms, FMS_INTERVAL_MS);
  }
}

/* ---------------------------------------------------------------- weather */

/* Les catégories de vol restent en notation OACI/FAA : elles ne se traduisent
   pas, un pilote les lit telles quelles sur toutes les cartes. */
const FLIGHT_CATEGORY_CLASS = {
  VFR: "cat-vfr",
  MVFR: "cat-mvfr",
  IFR: "cat-ifr",
  LIFR: "cat-lifr",
};

function metres(value) {
  if (value === null || value === undefined) return null;
  if (value >= 9999) return "≥ 10 km";
  if (value >= 1000) return `${(value / 1000).toLocaleString(displayLocale(), {
    maximumFractionDigits: 1,
  })} km`;
  return `${value} m`;
}

function feet(value) {
  if (value === null || value === undefined) return null;
  return `${value.toLocaleString(displayLocale())} ft`;
}

function celsius(value) {
  if (value === null || value === undefined) return null;
  return `${value} °C`;
}

function windText(wind) {
  if (!wind) return null;
  if (wind.variable) return `VRB ${wind.speed_kt ?? 0} kt`;
  if (wind.direction_deg === null || wind.direction_deg === undefined) {
    return wind.speed_kt === 0 ? t("wind_calm") : null;
  }
  const gust = wind.gust_kt ? ` G${wind.gust_kt}` : "";
  return `${String(wind.direction_deg).padStart(3, "0")}° / ${wind.speed_kt}${gust} kt`;
}

function cloudsText(clouds) {
  if (!clouds?.length) return null;
  return clouds
    .map((layer) => {
      const convective = layer.convective ? ` ${layer.convective}` : "";
      return `${layer.cover}${convective} ${layer.height_ft.toLocaleString(displayLocale())} ft`;
    })
    .join(" · ");
}

/* Un âge de 10 000 min ne se lit pas : au-delà de l'heure, on change d'unité. */
function observedAgo(minutes) {
  if (minutes < 60) return t("observed_ago_minutes").replace("{value}", minutes);
  if (minutes < 48 * 60) {
    return t("observed_ago_hours").replace("{value}", Math.round(minutes / 60));
  }
  return t("observed_ago_days").replace("{value}", Math.floor(minutes / (24 * 60)));
}

function categoryBadge(category) {
  if (!category) return null;
  return el("span", `wx-cat ${FLIGHT_CATEGORY_CLASS[category] || ""}`.trim(), category);
}

/** Bloc repliable qui garde le brut accessible sans encombrer le briefing. */
function rawToggle(label, text) {
  if (!text) return null;
  const details = el("details", "wx-raw");
  details.append(el("summary", null, label));
  details.append(el("pre", null, text));
  return details;
}

function weatherCondition(report) {
  const phenomena = (report.phenomena || []).map((item) => item.code).join(" ");
  if (/TS/.test(phenomena)) return { kind: "thunder", symbol: "ϟ", label: t("wx_condition_thunder") };
  if (/(SN|SG|PL|IC)/.test(phenomena)) return { kind: "snow", symbol: "❄", label: t("wx_condition_snow") };
  if (/(RA|DZ|SH)/.test(phenomena)) return { kind: "rain", symbol: "☂", label: t("wx_condition_rain") };
  if (/(FG|BR|HZ|FU)/.test(phenomena)) return { kind: "fog", symbol: "≋", label: t("wx_condition_fog") };
  if ((report.clouds || []).some((layer) => ["BKN", "OVC", "VV"].includes(layer.cover))) {
    return { kind: "cloud", symbol: "☁", label: t("wx_condition_cloudy") };
  }
  return { kind: "clear", symbol: "☀", label: t("wx_condition_clear") };
}

function weatherMeter(label, value, maximum, textValue, fullWhenMissing = false) {
  const item = el("div", "wx-meter");
  const head = el("div", "wx-meter-head");
  head.append(el("span", null, label), el("strong", null, textValue || "—"));
  const track = el("div", "wx-meter-track");
  const fill = el("span", "wx-meter-fill");
  const percent = value === null || value === undefined
    ? (fullWhenMissing ? 100 : 0)
    : Math.max(0, Math.min(100, (value / maximum) * 100));
  fill.style.width = `${percent}%`;
  track.append(fill);
  item.append(head, track);
  return item;
}

function weatherVisual(report) {
  const visual = el("div", "wx-visual");
  const condition = weatherCondition(report);
  const sky = el("div", `wx-sky wx-sky-${condition.kind}`);
  const symbol = el("span", "wx-sky-symbol", condition.symbol);
  symbol.setAttribute("aria-hidden", "true");
  sky.append(symbol, el("span", "wx-sky-label", condition.label));

  const dial = el("div", `wx-wind-dial${report.wind?.variable ? " variable" : ""}`);
  dial.title = windText(report.wind) || t("wx_wind_unknown");
  dial.setAttribute("aria-label", dial.title);
  dial.style.setProperty(
    "--wind-direction",
    `${report.wind?.direction_deg ?? 0}deg`
  );
  dial.append(el("span", "wx-wind-north", "N"));
  if (report.wind?.direction_deg !== null && report.wind?.direction_deg !== undefined) {
    dial.append(el("span", "wx-wind-arrow", "➤"));
  }
  const speed = el("strong", "wx-wind-speed", report.wind?.speed_kt ?? "—");
  speed.append(el("small", null, "kt"));
  dial.append(speed);

  const meters = el("div", "wx-visual-meters");
  meters.append(
    weatherMeter(
      t("wx_visibility"),
      report.visibility_m,
      10000,
      report.cavok ? "CAVOK" : metres(report.visibility_m),
      report.cavok
    ),
    weatherMeter(
      t("wx_ceiling"),
      report.ceiling_ft,
      3000,
      feet(report.ceiling_ft) || t("wx_no_ceiling"),
      report.ceiling_ft === null || report.ceiling_ft === undefined
    )
  );
  visual.append(sky, dial, meters);
  return visual;
}

function weatherAirport(report, kicker) {
  const card = el("article", "wx-card");

  const head = el("div", "wx-head");
  const identity = el("div");
  identity.append(el("div", "card-kicker", kicker));
  identity.append(el("div", "card-icao", report.icao));
  if (report.name) identity.append(el("div", "card-name", report.name));
  head.append(identity);

  const status = el("div", "wx-status");
  const badge = categoryBadge(report.flight_category);
  if (badge) status.append(badge);
  if (report.age_minutes !== null && report.age_minutes !== undefined) {
    status.append(
      el("div", `wx-age${report.stale ? " stale" : ""}`, observedAgo(report.age_minutes))
    );
  }
  if (report.source) {
    status.append(el("div", "wx-source", report.source === "awc" ? "aviationweather.gov" : "SimBrief"));
  }
  head.append(status);
  card.append(head);

  if (!report.raw_metar) {
    card.append(el("p", "stat-note", t("weather_unavailable")));
    return card;
  }

  card.append(weatherVisual(report));

  const grid = el("div", "stat-grid");
  for (const node of [
    stat(t("wx_wind"), windText(report.wind)),
    stat(t("wx_visibility"), report.cavok ? "CAVOK" : metres(report.visibility_m)),
    stat(t("wx_ceiling"), feet(report.ceiling_ft) || (report.clouds.length ? t("wx_no_ceiling") : null),
      cloudsText(report.clouds)),
    stat(
      t("wx_temperature"),
      celsius(report.temperature_c),
      report.dew_point_c !== null && report.dew_point_c !== undefined
        ? `${t("wx_dew_point")} ${report.dew_point_c} °C`
        : null
    ),
    stat(
      t("wx_qnh"),
      report.qnh_hpa ? `${report.qnh_hpa} hPa` : null,
      report.altimeter_inhg ? `${report.altimeter_inhg.toFixed(2)} inHg` : null
    ),
  ]) {
    if (node) grid.append(node);
  }
  card.append(grid);

  if (report.phenomena?.length) {
    const row = el("div", "wx-phenomena");
    for (const item of report.phenomena) {
      const chip = el("span", "wx-phenomenon");
      chip.append(el("strong", null, item.code));
      chip.append(document.createTextNode(` ${phenomenonLabel(item)}`));
      row.append(chip);
    }
    card.append(row);
  }

  if (report.notes?.length) {
    const list = el("ul", "wx-notes");
    for (const note of report.notes) list.append(el("li", null, weatherNote(note)));
    card.append(list);
  }

  if (report.taf_periods?.length) {
    const taf = el("div", "wx-taf");
    taf.append(el("div", "section-title", t("wx_taf")));
    for (const period of report.taf_periods) {
      const row = el("div", "wx-taf-row");
      const head = el("div", "wx-taf-head");
      head.append(el("span", "wx-taf-kind", period.kind === "base" ? t("wx_taf_base") : period.kind));
      const window = [period.from_time, period.to_time].filter(Boolean).join(" → ");
      if (window) head.append(el("span", "wx-taf-window", window));
      const periodBadge = categoryBadge(period.flight_category);
      if (periodBadge) head.append(periodBadge);
      row.append(head);
      row.append(el("div", "wx-taf-raw", period.raw));
      taf.append(row);
    }
    card.append(taf);
  }

  const raws = el("div", "wx-raws");
  for (const node of [
    rawToggle(t("wx_raw_metar"), report.raw_metar),
    rawToggle(t("wx_raw_taf"), report.raw_taf),
  ]) {
    if (node) raws.append(node);
  }
  if (raws.children.length) card.append(raws);
  return card;
}

function weatherEnroute(enroute) {
  const card = el("article", "wx-card");
  const head = el("div", "wx-head");
  const identity = el("div");
  identity.append(el("div", "card-kicker", t("wx_enroute")));
  identity.append(el("div", "card-icao", t("wx_cruise")));
  head.append(identity);
  if (enroute.cruise_altitude_ft) {
    const status = el("div", "wx-status");
    status.append(el("div", "wx-level", `FL${Math.round(enroute.cruise_altitude_ft / 100)}`));
    head.append(status);
  }
  card.append(head);

  const grid = el("div", "stat-grid");
  const component = enroute.wind_component_kt;
  for (const node of [
    stat(
      t("wx_wind"),
      enroute.wind_direction_deg !== null && enroute.wind_direction_deg !== undefined
        ? `${String(enroute.wind_direction_deg).padStart(3, "0")}° / ${enroute.wind_speed_kt} kt`
        : null,
      component !== null && component !== undefined
        ? `${component > 0 ? "+" : ""}${component} kt ${
            component < 0 ? t("wx_headwind") : t("wx_tailwind")
          }`
        : null
    ),
    stat(t("wx_oat"), celsius(enroute.outside_air_temperature_c),
      enroute.temperature_dev_c !== null && enroute.temperature_dev_c !== undefined
        ? `ISA ${enroute.temperature_dev_c > 0 ? "+" : ""}${enroute.temperature_dev_c}`
        : null),
    stat(t("wx_tropopause"), enroute.tropopause_ft
      ? `FL${Math.round(enroute.tropopause_ft / 100)}`
      : null),
  ]) {
    if (node) grid.append(node);
  }
  if (!grid.children.length) {
    card.append(el("p", "stat-note", t("wx_enroute_unavailable")));
    return card;
  }
  card.append(grid);

  if (enroute.notes?.length) {
    const list = el("ul", "wx-notes");
    for (const note of enroute.notes) list.append(el("li", null, weatherNote(note)));
    card.append(list);
  }
  return card;
}

function weatherUpdatedLabel(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return tf("wx_updated_at", {
    value: new Intl.DateTimeFormat(displayLocale(), {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(parsed),
  });
}

function renderWeatherToolbar(panel) {
  const toolbar = el("div", "wx-toolbar");
  const live = el("div", "wx-live");
  live.setAttribute("aria-live", "polite");
  live.append(el("span", `wx-live-dot ${weatherRefreshState}`));

  const labels = {
    loading: t("wx_refreshing"),
    error: t("wx_refresh_failed"),
    off: t("wx_live_off"),
    partial: t("wx_live_partial"),
    idle: t("wx_live_ready"),
  };
  const text = el("div");
  text.append(el("strong", null, labels[weatherRefreshState] || labels.idle));
  const updated = weatherUpdatedLabel(weatherLastUpdatedAt);
  if (updated) text.append(el("small", null, updated));
  live.append(text);

  const button = el("button", "icon-btn wx-refresh", t("wx_refresh"));
  button.type = "button";
  button.disabled = weatherRefreshInFlight || latestStatus?.metar_source !== "live";
  button.addEventListener("click", () => refreshWeather());
  toolbar.append(live, button);
  panel.append(toolbar);
}

async function refreshWeather({ silent = false } = {}) {
  if (!currentPlan || weatherRefreshInFlight) return;
  weatherRefreshInFlight = true;
  weatherRefreshState = "loading";
  renderWeather(currentPlan);
  try {
    const response = await fetch("/api/weather/current", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || t("wx_refresh_failed"));
    currentPlan.weather = payload.weather || currentPlan.weather;
    syncWeatherStations(currentPlan);
    weatherLastUpdatedAt = payload.refreshed_at;
    weatherRefreshState = !payload.enabled
      ? "off"
      : payload.live
        ? (payload.partial ? "partial" : "idle")
        : "error";
  } catch (error) {
    weatherRefreshState = "error";
    if (!silent) console.warn("Weather refresh failed", error);
  } finally {
    weatherRefreshInFlight = false;
    renderWeather(currentPlan);
  }
}

function startWeatherLoop() {
  if (weatherTimer) clearInterval(weatherTimer);
  weatherTimer = null;
  weatherLastUpdatedAt = null;
  if (latestStatus?.metar_source !== "live") {
    weatherRefreshState = "off";
    renderWeather(currentPlan);
    return;
  }
  weatherRefreshState = "idle";
  void refreshWeather({ silent: true });
  weatherTimer = setInterval(
    () => refreshWeather({ silent: true }),
    WEATHER_REFRESH_INTERVAL_MS
  );
}

function renderWeather(plan) {
  const panel = $("panel-weather");
  panel.innerHTML = "";
  renderWeatherToolbar(panel);

  const weather = plan.weather || {};
  const grid = el("div", "wx-grid");

  // L'ordre suit le vol : départ, croisière, arrivée, puis dégagement.
  if (weather.departure) grid.append(weatherAirport(weather.departure, t("wx_departure")));
  grid.append(weatherEnroute(weather.enroute || {}));
  if (weather.arrival) grid.append(weatherAirport(weather.arrival, t("wx_arrival")));
  if (weather.alternate) grid.append(weatherAirport(weather.alternate, t("wx_alternate")));

  if (!grid.children.length) {
    panel.append(el("p", "stat-note", t("weather_unavailable")));
    return;
  }
  panel.append(grid);
  const sigmetCard = weatherSigmets(currentSigmets);
  if (sigmetCard) panel.append(sigmetCard);
  panel.append(
    el("p", "wx-disclaimer", t("wx_disclaimer"))
  );
}

function sigmetLevel(feet, fallback) {
  return Number.isFinite(feet) ? `FL${String(Math.round(feet / 100)).padStart(3, "0")}` : fallback;
}

function sigmetSummary(sigmet) {
  const hazard = [sigmet.qualifier, sigmet.hazard].filter(Boolean).join(" ");
  return `${hazard} · ${sigmetLevel(sigmet.base_ft, "SFC")}–${sigmetLevel(sigmet.top_ft, "?")}`;
}

function sigmetValidUntil(sigmet) {
  const end = new Date(Number(sigmet.valid_to) * 1000);
  if (Number.isNaN(end.getTime())) return "";
  const hours = String(end.getUTCHours()).padStart(2, "0");
  const minutes = String(end.getUTCMinutes()).padStart(2, "0");
  return tf("wx_sigmet_until", { time: `${hours}${minutes}Z` });
}

/** SIGMET proches de la route : ceux qu'elle traverse en tête, texte brut à la demande. */
function weatherSigmets(sigmets) {
  if (!sigmets?.length) return null;
  const card = el("article", "wx-card wx-sigmets");
  const head = el("div", "wx-head");
  const identity = el("div");
  identity.append(el("div", "card-kicker", t("wx_sigmet_kicker")));
  identity.append(el("div", "card-icao", "SIGMET"));
  head.append(identity);
  const crossed = sigmets.filter((sigmet) => sigmet.on_route).length;
  const status = el("div", "wx-status");
  status.append(el(
    "span",
    `wx-sigmet-count ${crossed ? "warning" : ""}`,
    crossed ? tf("wx_sigmet_on_route", { count: crossed }) : t("wx_sigmet_near_only")
  ));
  head.append(status);
  card.append(head);
  const list = el("ul", "wx-sigmet-list");
  for (const sigmet of sigmets) {
    const item = el("li", sigmet.on_route ? "on-route" : "");
    item.dataset.hazard = sigmet.hazard;
    const details = el("details");
    const summary = el("summary");
    summary.append(el("strong", null, sigmetSummary(sigmet)));
    summary.append(el("span", null, [sigmet.fir, sigmetValidUntil(sigmet)].filter(Boolean).join(" · ")));
    details.append(summary);
    if (sigmet.raw) details.append(el("pre", "wx-sigmet-raw", sigmet.raw));
    item.append(details);
    list.append(item);
  }
  card.append(list);
  card.append(el("p", "stat-note", t("wx_sigmet_source")));
  return card;
}

async function refreshSigmets() {
  if (!currentPlan) return;
  const request = ++sigmetRequest;
  try {
    const response = await fetch("/api/weather/sigmets", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (request !== sigmetRequest) return;
    currentSigmets = Array.isArray(payload.sigmets) ? payload.sigmets : [];
  } catch (error) {
    // Les SIGMET du relevé précédent restent affichés : ils valent des heures.
    console.warn("SIGMET refresh failed", error);
    return;
  }
  MAP.setSigmets(currentSigmets);
  show($("legend-sigmet"), currentSigmets.length > 0);
  if (currentPlan) renderWeather(currentPlan);
}

function startSigmetLoop() {
  if (sigmetTimer) clearInterval(sigmetTimer);
  currentSigmets = [];
  MAP.setSigmets([]);
  show($("legend-sigmet"), false);
  void refreshSigmets();
  sigmetTimer = setInterval(() => refreshSigmets(), SIGMET_REFRESH_INTERVAL_MS);
}

/*
 * Turbulence : le risque prévu vient de l'OFP (cisaillement par point), les
 * comptes rendus de pilotes du service, relus toutes les cinq minutes.
 */
const TURBULENCE_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
let turbulenceTimer = null;
let turbulenceRequest = 0;
let currentTurbulenceReports = [];

function syncTurbulenceLayer() {
  const profile = currentPlan?.dispatch?.turbulence_profile || [];
  MAP.setTurbulence({ profile, reports: currentTurbulenceReports });
  const hasData = profile.some((point) => point.risk) || currentTurbulenceReports.length > 0;
  show($("legend-turbulence"), MAP.turbulenceShown && hasData);
}

async function refreshTurbulence() {
  if (!currentPlan) return;
  const request = ++turbulenceRequest;
  try {
    const response = await fetch("/api/weather/turbulence", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (request !== turbulenceRequest) return;
    currentTurbulenceReports = Array.isArray(payload.reports) ? payload.reports : [];
  } catch (error) {
    // Les comptes rendus précédents restent affichés ; ils valent des heures.
    console.warn("Turbulence refresh failed", error);
  }
  syncTurbulenceLayer();
}

function startTurbulenceLoop() {
  if (turbulenceTimer) clearInterval(turbulenceTimer);
  currentTurbulenceReports = [];
  syncTurbulenceLayer();
  void refreshTurbulence();
  turbulenceTimer = setInterval(() => refreshTurbulence(), TURBULENCE_REFRESH_INTERVAL_MS);
}

const TURBULENCE_LOOKAHEAD_NM = 60;
const TURBULENCE_REPORT_RADIUS_NM = 20;
const TURBULENCE_LEVEL_MARGIN_FT = 4000;
const TURBULENCE_REPORT_MAX_AGE_S = 2 * 3600;

function distanceNmBetween(lat1, lon1, lat2, lon2) {
  const radians = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * radians) / 2) ** 2
    + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(((lon2 - lon1) * radians) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Turbulence devant l'avion, à son niveau : un tronçon de risque modéré ou
 * fort prévu par l'OFP, ou un compte rendu de pilote récent, modéré ou plus,
 * près de la trajectoire. Rend la plus proche, ou null.
 */
function turbulenceAhead(aircraft, projection) {
  if (!aircraft || aircraft.on_ground) return null;
  const level = finiteOr(aircraft.configuration?.pressure_altitude_ft, finiteOr(aircraft.altitude_ft));
  if (level === null) return null;
  const found = [];

  const profile = currentPlan?.dispatch?.turbulence_profile || [];
  const remaining = finiteOr(projection?.remainingNm);
  if (profile.length && remaining !== null && flightRouteTotalNm) {
    // Le profil est indexé sur la longueur de la route SimBrief : mise à
    // l'échelle sur celle que suit NaviXav, comme pour le carburant.
    const profileTotal = finiteOr(currentPlan?.dispatch?.route_distance_nm, profile[0].remaining_nm);
    const scaled = remaining * (profileTotal / flightRouteTotalNm);
    for (const point of profile) {
      if (point.risk !== "MOD" && point.risk !== "SEV") continue;
      const ahead = scaled - point.remaining_nm;
      if (ahead < 0 || ahead > TURBULENCE_LOOKAHEAD_NM) continue;
      const altitude = finiteOr(point.altitude_ft);
      if (altitude !== null && Math.abs(altitude - level) > TURBULENCE_LEVEL_MARGIN_FT) continue;
      found.push({ source: "forecast", risk: point.risk, distanceNm: Math.round(ahead), shear: point.shear, ident: point.ident });
    }
  }

  const latitude = finiteOr(aircraft.latitude);
  const longitude = finiteOr(aircraft.longitude);
  const heading = finiteOr(aircraft.heading_true_deg);
  const now = Date.now() / 1000;
  if (latitude !== null && longitude !== null && heading !== null) {
    for (const report of currentTurbulenceReports) {
      if (report.rank < 2 || now - report.observed > TURBULENCE_REPORT_MAX_AGE_S) continue;
      const reportLevel = finiteOr(report.level_ft);
      const inBand = report.base_ft != null && report.top_ft != null
        ? level >= report.base_ft - TURBULENCE_LEVEL_MARGIN_FT && level <= report.top_ft + TURBULENCE_LEVEL_MARGIN_FT
        : reportLevel !== null && Math.abs(reportLevel - level) <= TURBULENCE_LEVEL_MARGIN_FT;
      if (!inBand) continue;
      for (let distance = 0; distance <= TURBULENCE_LOOKAHEAD_NM; distance += 5) {
        const [lat, lon] = distance ? pointAlong(latitude, longitude, heading, distance) : [latitude, longitude];
        if (distanceNmBetween(lat, lon, report.latitude, report.longitude) <= TURBULENCE_REPORT_RADIUS_NM) {
          found.push({
            source: "report",
            risk: report.rank >= 3 ? "SEV" : "MOD",
            // La distance du compte rendu lui-même, pas celle du premier
            // point de trajectoire qui entre dans son rayon.
            distanceNm: Math.round(distanceNmBetween(latitude, longitude, report.latitude, report.longitude)),
            level: reportLevel,
            ageMin: Math.round((now - report.observed) / 60),
            kind: report.kind,
          });
          break;
        }
      }
    }
  }
  if (!found.length) return null;
  return found.sort((a, b) => a.distanceNm - b.distanceNm || (b.risk === "SEV") - (a.risk === "SEV"))[0];
}

function turbulenceDetail(hit) {
  const intensity = t(hit.risk === "SEV" ? "turb_severe" : "turb_moderate");
  if (hit.source === "forecast") {
    return [intensity, tf("turb_forecast_detail", { shear: hit.shear, distance: hit.distanceNm })].join(" · ");
  }
  const level = hit.level ? `FL${String(Math.round(hit.level / 100)).padStart(3, "0")}` : "";
  return [intensity, tf("turb_report_detail", { kind: hit.kind, minutes: hit.ageMin, distance: hit.distanceNm }), level]
    .filter(Boolean).join(" · ");
}

function weatherStation(report, point) {
  if (!report || !point) return null;
  const latitude = Number(point.lat);
  const longitude = Number(point.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    icao: report.icao,
    latitude,
    longitude,
    wind: report.wind || {},
    flight_category: report.flight_category,
    stale: Boolean(report.stale),
    observed_at: report.observed_at,
  };
}

/** METAR de départ et d'arrivée, posés sur les extrémités de la route. */
function syncWeatherStations(plan = currentPlan) {
  const route = plan?.enroute?.route_path || [];
  const stations = [
    weatherStation(plan?.weather?.departure, route[0]),
    weatherStation(plan?.weather?.arrival, route.at(-1)),
  ].filter(Boolean).filter((station, index, items) => (
    items.findIndex((candidate) => candidate.icao === station.icao) === index
  ));
  MAP.setWeatherStations(stations);
  syncWeatherMapUi();
}

function radarTimeLabel(frame) {
  const parsed = new Date(Number(frame?.time) * 1000);
  if (Number.isNaN(parsed.getTime())) return "";
  return tf("map_radar_time", {
    time: new Intl.DateTimeFormat(displayLocale(), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(parsed),
  });
}

function syncWeatherMapUi() {
  const radarAvailable = Boolean(currentRadarFrame);
  const radarShown = radarAvailable && MAP.radarShown;
  show($("legend-radar"), radarShown);
  show($("legend-weather-stations"), MAP.weatherStationsShown && Boolean(currentPlan));
  const status = $("map-weather-status");
  status.textContent = radarShown ? radarTimeLabel(currentRadarFrame) : "";
  show(status, Boolean(status.textContent));
  show(
    $("map-weather-attribution"),
    radarShown || (MAP.weatherStationsShown && Boolean(currentPlan))
  );
}

async function refreshRadar() {
  if (!currentPlan || !MAP.radarShown) return;
  const request = ++radarRequest;
  try {
    const response = await fetch("/api/weather/radar", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (request !== radarRequest) return;
    currentRadarFrame = payload.frame?.tile_url ? payload.frame : null;
    MAP.setRadarFrame(currentRadarFrame);
    syncWeatherMapUi();
  } catch (error) {
    // Le dernier relevé reste affiché ; une panne ne doit pas vider la carte.
    console.warn("Radar refresh failed", error);
  }
}

function startRadarLoop() {
  if (radarTimer) clearInterval(radarTimer);
  radarTimer = null;
  if (MAP.radarShown) void refreshRadar();
  radarTimer = setInterval(() => refreshRadar(), RADAR_REFRESH_INTERVAL_MS);
}

/** Point à `distanceNm` sur la route vraie `bearingDeg` (sphère). */
function pointAlong(latitude, longitude, bearingDeg, distanceNm) {
  const radians = Math.PI / 180;
  const angular = distanceNm / 3440.065;
  const bearing = bearingDeg * radians;
  const phi = latitude * radians;
  const lambda = longitude * radians;
  const phi2 = Math.asin(
    Math.sin(phi) * Math.cos(angular) + Math.cos(phi) * Math.sin(angular) * Math.cos(bearing)
  );
  const lambda2 = lambda + Math.atan2(
    Math.sin(bearing) * Math.sin(angular) * Math.cos(phi),
    Math.cos(angular) - Math.sin(phi) * Math.sin(phi2)
  );
  return [phi2 / radians, ((lambda2 / radians + 540) % 360) - 180];
}

/** Point dans un anneau [lat, lon], longitudes recollées autour du point. */
function insideRing(ring, latitude, longitude) {
  const wrap = (value) => ((value - longitude + 540) % 360) - 180 + longitude;
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [latA, lonRawA] = ring[index];
    const [latB, lonRawB] = ring[previous];
    const lonA = wrap(lonRawA);
    const lonB = wrap(lonRawB);
    if ((latA > latitude) !== (latB > latitude)
        && longitude < lonA + ((latitude - latA) * (lonB - lonA)) / (latB - latA)) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Premier SIGMET que l'avion traversera à son niveau en gardant son cap, dans
 * les `SIGMET_LOOKAHEAD_NM` prochains nautiques ; null s'il n'y en a pas.
 */
function sigmetAhead(aircraft, sigmets = currentSigmets) {
  if (!sigmets?.length || !aircraft || aircraft.on_ground) return null;
  const latitude = finiteOr(aircraft.latitude);
  const longitude = finiteOr(aircraft.longitude);
  const heading = finiteOr(aircraft.heading_true_deg);
  // Les niveaux d'un SIGMET sont des niveaux de vol : l'altitude pression.
  const level = finiteOr(aircraft.configuration?.pressure_altitude_ft, finiteOr(aircraft.altitude_ft));
  if (latitude === null || longitude === null || heading === null || level === null) return null;
  const atLevel = sigmets.filter((sigmet) => (
    (!Number.isFinite(sigmet.base_ft) || level >= sigmet.base_ft - SIGMET_VERTICAL_MARGIN_FT)
    && (!Number.isFinite(sigmet.top_ft) || level <= sigmet.top_ft + SIGMET_VERTICAL_MARGIN_FT)
  ));
  if (!atLevel.length) return null;
  for (let distance = 0; distance <= SIGMET_LOOKAHEAD_NM; distance += SIGMET_LOOKAHEAD_STEP_NM) {
    const [lat, lon] = distance
      ? pointAlong(latitude, longitude, heading, distance) : [latitude, longitude];
    const hit = atLevel.find((sigmet) => (
      (sigmet.polygons || []).some((ring) => ring.length >= 3 && insideRing(ring, lat, lon))
    ));
    if (hit) return { sigmet: hit, distanceNm: distance };
  }
  return null;
}

/* ------------------------------------------------------------------ tabs */

const MOBILE_MODULE_MENU = window.matchMedia("(max-width: 760px)");

function setModuleMenuOpen(open, restoreFocus = false) {
  const tabs = $("tabs");
  const toggle = $("module-menu-toggle");
  const isOpen = Boolean(
    open && MOBILE_MODULE_MENU.matches && !tabs.classList.contains("hidden")
  );
  tabs.classList.toggle("mobile-open", isOpen);
  toggle.setAttribute("aria-expanded", String(isOpen));
  toggle.querySelector("span").textContent = t(
    isOpen ? "module_menu_close" : "module_menu"
  );
  show($("module-menu-backdrop"), isOpen);
  document.body.classList.toggle("module-menu-open", isOpen);
  if (isOpen) {
    window.requestAnimationFrame(() => {
      if (tabs.classList.contains("mobile-open")) {
        tabs.querySelector("button.active")?.focus({ preventScroll: true });
      }
    });
  } else if (restoreFocus) {
    toggle.focus({ preventScroll: true });
  }
}

function syncRouteStripVisibility(tabName = document.querySelector(".tabs button.active")?.dataset.tab) {
  show($("strip"), Boolean(currentPlan) && (interfaceMode === "classic" || tabName === "terminal"));
}

function selectTab(name, scrollToModule = false) {
  const restoreMenuFocus = $("module-menu-toggle").getAttribute("aria-expanded") === "true";
  for (const button of document.querySelectorAll(".tabs button")) {
    button.classList.toggle("active", button.dataset.tab === name);
  }
  syncRouteStripVisibility(name);
  show($("terminal"), name === "terminal");
  for (const key of ["turnaround", "map", "ground", "procedures", "flight", "constraints", "dispatch", "aircraft", "sia", "mcdu", "weather"]) {
    show($(`panel-${key}`), key === name);
  }
  // Le canvas doit être mesuré une fois visible, sinon il reste à zéro.
  if (name === "map" || name === "ground") window.requestAnimationFrame(refreshVisibleTraffic);
  setModuleMenuOpen(false, restoreMenuFocus);
  if (scrollToModule) {
    window.requestAnimationFrame(() => {
      syncStickyLayoutOffsets();
      const target = name === "terminal" ? $("strip") : $(`panel-${name}`);
      target?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  }
}

function openActiveAlerts() {
  selectTab("flight");
  window.requestAnimationFrame(() => {
    const target = document.querySelector("#flight-alerts .flight-alert")
      || $("flight-alert-master");
    target?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "center",
    });
    if (target?.matches("button")) target.focus({ preventScroll: true });
  });
}

/* ------------------------------------------------------------------- init */

document.addEventListener("visibilitychange", refreshVisibleTraffic);

document.querySelector(".tabs").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tab]");
  if (button) selectTab(button.dataset.tab, true);
});

/*
 * Menus Affichage et Trafic des barres de la carte et du roulage : un seul
 * ouvert à la fois, fermé d'un clic ailleurs ou par Échap. Leur bouton résume
 * l'état : nombre de calques allumés, voyant du trafic. Le résumé suit les
 * boutons eux-mêmes, quel que soit le code qui les bascule.
 */
function initMapMenus() {
  const menus = [...document.querySelectorAll("details.map-menu")];
  const summarize = (menu) => {
    const toggles = [...menu.querySelectorAll(".map-menu-panel [aria-pressed]")]
      .filter((button) => !button.classList.contains("hidden"));
    const on = toggles.filter((button) => button.getAttribute("aria-pressed") === "true").length;
    const count = menu.querySelector(".map-menu-count");
    if (count) count.textContent = toggles.length ? String(on) : "";
    menu.dataset.active = on > 0 ? "1" : "0";
  };
  for (const menu of menus) {
    menu.addEventListener("toggle", () => {
      if (menu.open) for (const other of menus) if (other !== menu) other.open = false;
    });
    new MutationObserver(() => summarize(menu)).observe(menu.querySelector(".map-menu-panel"), {
      attributes: true,
      attributeFilter: ["aria-pressed", "class"],
      subtree: true,
    });
    summarize(menu);
  }
  document.addEventListener("pointerdown", (event) => {
    for (const menu of menus) if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = menus.find((menu) => menu.open);
    if (!open) return;
    open.open = false;
    open.querySelector("summary")?.focus();
  });
}
initMapMenus();

$("module-menu-toggle").addEventListener("click", () => {
  setModuleMenuOpen($("module-menu-toggle").getAttribute("aria-expanded") !== "true");
});
$("module-menu-backdrop").addEventListener("click", () => setModuleMenuOpen(false, true));
document.addEventListener("keydown", (event) => {
  const menuOpen = $("module-menu-toggle").getAttribute("aria-expanded") === "true";
  if (event.key === "Escape" && menuOpen) {
    setModuleMenuOpen(false, true);
  } else if (event.key === "Tab" && menuOpen) {
    const focusable = [
      ...$("tabs").querySelectorAll("button[data-tab]"),
      $("module-menu-toggle"),
    ];
    const index = focusable.indexOf(document.activeElement);
    const next = event.shiftKey
      ? (index <= 0 ? focusable.length - 1 : index - 1)
      : (index < 0 || index === focusable.length - 1 ? 0 : index + 1);
    event.preventDefault();
    focusable[next].focus({ preventScroll: true });
  }
});
MOBILE_MODULE_MENU.addEventListener("change", () => setModuleMenuOpen(false));

$("refresh").addEventListener("click", () => buildPlan());
$("simbrief-create").addEventListener("click", openSimBriefPlanner);
$("support-open").addEventListener("click", openSupportPage);
$("support-open-toolbar").addEventListener("click", openSupportPage);

$("map-fit").addEventListener("click", () => MAP.fit());
$("map-zoom-in").addEventListener("click", () => MAP.zoomIn());
$("map-zoom-out").addEventListener("click", () => MAP.zoomOut());
$("map-follow").addEventListener("click", () => MAP.toggleFollow());
$("map-basemap").addEventListener("click", () => MAP.toggleBasemap());
$("map-constraints").addEventListener("click", () => MAP.toggleConstraints());
$("map-sigmet").addEventListener("click", () => MAP.toggleSigmets());
$("map-turbulence")?.addEventListener("click", () => {
  MAP.toggleTurbulence();
  syncTurbulenceLayer();
});
{
  // État initial de l'interrupteur, retenu sur cet appareil.
  const button = $("map-turbulence");
  button?.classList.toggle("active", MAP.turbulenceShown);
  button?.setAttribute("aria-pressed", String(MAP.turbulenceShown));
}
$("map-radar").addEventListener("click", () => {
  const visible = MAP.toggleRadar();
  persistSetting({ map_weather_radar: visible });
  if (visible) void refreshRadar();
  syncWeatherMapUi();
});
$("map-weather-stations").addEventListener("click", () => {
  const visible = MAP.toggleWeatherStations();
  persistSetting({ map_weather_stations: visible });
  syncWeatherMapUi();
});
$("map-fms-alternate").addEventListener("click", toggleFmsAlternate);
MAP.onTrafficSelect((entry, x, y) => { void showTrafficCard(entry, x, y); });
$("map-traffic").addEventListener("click", () => toggleTraffic());
$("ground-traffic").addEventListener("click", () => toggleTraffic());
$("map-traffic-source").addEventListener("change", switchTrafficSource);
$("ground-traffic-source").addEventListener("change", switchTrafficSource);
$("map-basemap-style").addEventListener("change", (event) => {
  const applied = MAP.setBasemap(event.target.value);
  $("settings-basemap").value = applied;
  persistSetting({ map_basemap: applied });
});
$("map-sia").addEventListener("click", () => toggleSiaMapOverlay());
$("sia-overlay-close").addEventListener("click", () => toggleSiaMapOverlay(false));
$("sia-opacity").addEventListener("input", (event) => {
  $("sia-map-frame").style.opacity = String(Number(event.target.value) / 100);
});
$("map-route").addEventListener("click", () => MAP.fitRoute());

$("ground-fit").addEventListener("click", () => GROUND.fit());
$("ground-plan").addEventListener("click", () => GROUND.fitPlan());
$("ground-clear").addEventListener("click", () => clearTaxiPlan());
$("ground-clearance").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  applyTaxiClearance(event.target.value);
});
$("ground-clearance-apply").addEventListener("click", () => {
  applyTaxiClearance($("ground-clearance").value);
});
$("ground-follow").addEventListener("click", () => GROUND.toggleFollow());
$("ground-secondary").addEventListener("click", () => GROUND.toggleSecondaryTaxiways());
$("ground-alarm").addEventListener("click", () => toggleTaxiAlarmSound());
$("ground-zoom-in").addEventListener("click", () => GROUND.zoomIn());
$("ground-zoom-out").addEventListener("click", () => GROUND.zoomOut());
$("settings-open").addEventListener("click", openSettings);
initVoiceSettings();
initChatterSettings();
initTurbulenceControls();
initCameraControls();
initTowerSettings();
$("chartfox-connect").addEventListener("click", connectChartFox);
$("chartfox-disconnect").addEventListener("click", disconnectChartFox);
$("pmdg-licence-open").addEventListener("click", openPmdgLicence);
$("pmdg-licence-revoke").addEventListener("click", revokePmdgLicence);
$("pmdg-licence-accept").addEventListener("click", acceptPmdgLicence);
$("pmdg-licence-decline").addEventListener("click", declinePmdgLicence);
$("pmdg-licence-close").addEventListener("click", () => $("pmdg-licence-dialog").close());
$("update-install").addEventListener("click", handleUpdateButton);
$("changelog-open").addEventListener("click", openChangelog);
$("guide-open").addEventListener("click", openGuide);
$("guide-close").addEventListener("click", () => $("guide-dialog").close());
window.addEventListener("navixav:languagechange", () => {
  if ($("guide-dialog").open) renderGuide();
});
window.addEventListener("navixav:languagechange", () => TURNAROUND.rebuild());
$("changelog-close").addEventListener("click", () => $("changelog-dialog").close());
$("landing-close").addEventListener("click", () => $("landing-dialog").close());
$("landing-copy").addEventListener("click", copyLandingCard);
$("landing-save").addEventListener("click", saveLandingCard);
$("aircraft-photo-close").addEventListener("click", () => $("aircraft-photo-dialog").close());
$("aircraft-photo-dialog").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
$("aircraft-photo-dialog").addEventListener("close", () => {
  aircraftPhotoReturnFocus?.focus();
  aircraftPhotoReturnFocus = null;
});
$("settings-close").addEventListener("click", () => $("settings-dialog").close());
$("settings-cancel").addEventListener("click", () => $("settings-dialog").close());
$("settings-form").addEventListener("submit", saveSettings);
$("settings-fsltl-download").addEventListener("click", openFsltlDownload);
$("settings-aig-download").addEventListener("click", openAigDownload);
$("settings-msfs-panel-install").addEventListener("click", () => setMsfsPanel("install"));
$("settings-msfs-panel-remove").addEventListener("click", () => setMsfsPanel("uninstall"));
$("settings-traffic-source").addEventListener("change", syncTrafficSourceSettings);
$("settings-language").addEventListener("change", (event) => {
  window.I18N.setLanguage(event.target.value);
});
$("settings-theme").addEventListener("change", (event) => {
  window.THEME.setPreference(event.target.value);
});
$("context-route").addEventListener("click", () => selectTab("terminal"));
$("context-primary").addEventListener("click", (event) => {
  selectTab(event.currentTarget.dataset.contextTab || "terminal", true);
});
$("context-charts").addEventListener("click", () => selectTab("sia", true));
// La langue ne vit que dans le navigateur : un client distant peut la changer
// sans toucher aux réglages du PC, qui lui restent fermés.
$("mobile-language").addEventListener("change", (event) => {
  window.I18N.setLanguage(event.target.value);
});
$("mobile-theme").addEventListener("change", (event) => {
  window.THEME.setPreference(event.target.value);
});
function syncThemeToggle(theme = document.documentElement.dataset.theme || "dark") {
  const button = $("theme-toggle");
  const target = theme === "light" ? "dark" : "light";
  const label = `${t("theme")} · ${t(`theme_${target}`)}`;
  button.dataset.targetTheme = target;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(theme === "dark"));
  const themeLabel = $("theme-toggle-label");
  if (themeLabel) themeLabel.textContent = label;
}
$("theme-toggle").addEventListener("click", () => {
  window.THEME.setPreference($("theme-toggle").dataset.targetTheme || "light");
});
window.addEventListener("navixav:themechange", (event) => {
  for (const id of ["settings-theme", "mobile-theme"]) {
    const select = $(id);
    if (select) select.value = event.detail.preference;
  }
  syncThemeToggle(event.detail.theme);
  // Les cartes lisent leurs couleurs dans les variables CSS au dessin.
  MAP.resize();
  GROUND.resize();
});
$("settings-trail-color").addEventListener("input", (event) => {
  setTrailColorField(event.target.value);
});
$("welcome-form").addEventListener("submit", submitWelcome);
// Le premier lancement ne se contourne ni par Échap ni par un clic extérieur.
$("welcome-dialog").addEventListener("cancel", (event) => event.preventDefault());
$("welcome-language").addEventListener("change", (event) => {
  window.I18N.setLanguage(event.target.value);
});
for (const id of ["welcome-pilot-id", "welcome-username"]) {
  $(id).addEventListener("input", refreshWelcomeSubmit);
}
$("welcome-plan-source").addEventListener("change", refreshWelcomeSubmit);
$("settings-plan-source").addEventListener("change", (event) => {
  applyPlanSourceFields(event.target.value);
});
$("msfs-plan-open").addEventListener("click", openMsfsPlanFile);
$("settings-lan-enabled").addEventListener("change", (event) => {
  show($("settings-lan-access"), event.target.checked);
});
$("aircraft-refresh").addEventListener("click", loadAircraftSurvey);
$("aircraft-folder-browse").addEventListener("click", browseAircraftFolder);
$("settings-lan-copy").addEventListener("click", async () => {
  const value = $("settings-lan-url").value;
  if (!value) return;
  await navigator.clipboard.writeText(value);
  $("settings-message").textContent = t("lan_url_copied");
});
$("shutdown").addEventListener("click", shutdownApplication);
$("update-ready")?.addEventListener("click", () => void installAvailableUpdate());

/* Menu « ⋯ » de la barre : thème, mise à jour, soutien et sortie. */
function setToolbarMenu(open) {
  const button = $("toolbar-more");
  const menu = $("toolbar-more-menu");
  if (!button || !menu) return;
  show(menu, open);
  button.setAttribute("aria-expanded", String(open));
  if (open) menu.querySelector(".toolbar-menu-item:not(:disabled)")?.focus();
}
$("toolbar-more")?.addEventListener("click", (event) => {
  event.stopPropagation();
  setToolbarMenu($("toolbar-more-menu").classList.contains("hidden"));
});
$("toolbar-more-menu")?.addEventListener("click", (event) => {
  // Le thème se bascule sans refermer le menu : on voit le résultat aussitôt.
  if (event.target.closest(".toolbar-menu-item") && !event.target.closest("#theme-toggle")) setToolbarMenu(false);
});
$("toolbar-more-menu")?.addEventListener("keydown", (event) => {
  const items = [...event.currentTarget.querySelectorAll(".toolbar-menu-item:not(:disabled)")];
  const index = items.indexOf(document.activeElement);
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".toolbar-menu")) setToolbarMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("toolbar-more-menu")?.classList.contains("hidden")) {
    setToolbarMenu(false);
    $("toolbar-more")?.focus();
  }
});
$("sim-status").addEventListener("click", pollSimulatorStatus);
$("global-flight-alert").addEventListener("click", openActiveAlerts);
initialiseStripScrolling();
initialiseStickyLayoutOffsets();
applyInterfaceMode(interfaceMode, false);
window.I18N.apply();
syncThemeToggle();

window.addEventListener("navixav:languagechange", () => {
  renderProcedurePanel(currentProcedures, latestAircraft);
  if (currentPlan) renderPlan(currentPlan);
  else {
    updateHud(latestAircraft);
    updateGroundHud();
  }
  loadStatus().catch(() => {});
  pollSimulatorStatus();
  refreshUpdateButtonText();
  syncTrafficButtons();
  syncThemeToggle();
  updateGuidedContext(latestAircraft);
});

pollSimulatorStatus();
simulatorTimer = setInterval(pollSimulatorStatus, 2500);
// Ce relevé-ci ne s'arrête jamais avec le trafic : c'est lui qui apprend à la
// fenêtre que le panneau MSFS vient de le rallumer.
trafficSettingsTimer = setInterval(adoptTrafficSettings, TRAFFIC_SETTINGS_INTERVAL_MS);

async function initialiseApplication() {
  try {
    const status = await loadStatus();
    // Le carnet ne dépend ni du plan ni de l'accueil : il est lu dès que l'on
    // sait si cette fenêtre est celle du PC, seule autorisée à l'écrire.
    migrateDetailedFlightLogs();
    void initLogbook();
    await loadMapPreferences(status);
    if (needsOnboarding(status)) {
      openWelcome(status);
      return;
    }
    if (status.remote_client) {
      await loadCurrentPlan();
    } else {
      checkForUpdates();
      if (status.plan_configured) await buildPlan();
      await openVersionHistoryAfterUpdate(status);
      void promptPmdgLicence();
    }
  } catch (error) {
    showBanner("error", "Initialisation impossible", [String(error)]);
  }
}

initialiseApplication();
