"use strict";

/**
 * Plan de terrain et route sur canvas.
 *
 * Le repère monde est celui des tuiles : Web Mercator, en mètres (EPSG:3857),
 * x vers l'est et y vers le nord. Le rendu n'applique donc qu'une échelle et un
 * centrage, avec l'axe y inversé à l'écran pour garder le nord en haut.
 *
 * Le plan de terrain, lui, arrive projeté en mètres locaux tangents à
 * l'aérodrome : il est reconverti une fois à la réception. Sans cela, l'échelle
 * de Mercator variant en 1/cos(latitude), le fond de carte et la route
 * dériveraient l'un par rapport à l'autre dès qu'on s'éloigne du terrain — près
 * de 14 NM au bout d'une route de 385 NM.
 */

const MAP = (() => {
  const canvas = document.getElementById("chart-canvas");
  const context = canvas.getContext("2d");

  const view = { scale: 0.2, centerX: 0, centerY: 0, follow: true };
  let chart = null;
  let aircraft = null;
  let traffic = [];
  let selectedTraffic = "";
  let trafficListener = null;
  let trail = [];
  let route = [];
  let routeSegments = [];
  let calculatedPoints = [];
  // Route restante du FMS de l'avion, quand il la publie : un tracé distinct
  // de la route NaviXav, pour voir d'un coup d'œil où les deux divergent.
  let fmsRoute = [];
  let fmsAlternate = [];
  // SIGMET en vigueur près de la route : polygones déjà projetés.
  let sigmets = [];
  let sigmetsVisible = true;
  // Précipitations quasi temps réel et observations METAR aux extrémités du vol.
  let radarFrame = null;
  let radarVisible = true;
  let weatherStations = [];
  // Turbulence : risque prévu le long de la route (cisaillement de l'OFP) et
  // comptes rendus de pilotes près de la route.
  let turbulenceProfile = [];
  let turbulenceReports = [];
  let turbulenceVisible = (() => {
    try {
      return localStorage.getItem("navixav-map-turbulence") !== "0";
    } catch (_error) {
      return true;
    }
  })();
  let weatherStationsVisible = true;
  let dragging = null;
  let basemapVisible = true;
  let constraintsVisible = true;
  let basemapKey = "osm";
  let trailColor = "#22d3ee";
  const tileCache = new Map();
  const radarTileCache = new Map();
  // Le fond est assemblé opaque à part, puis déposé en une seule fois. Appliquer
  // sa transparence tuile par tuile ferait ressortir chaque raccord.
  const basemapLayer = document.createElement("canvas");
  const basemapContext = basemapLayer.getContext("2d");
  const TILE_SIZE = 256;
  // Rayon des tuiles Web Mercator, identique à celui de la projection locale
  // du serveur : les deux repères se recouvrent donc exactement.
  const EARTH_RADIUS_M = 6378137;
  const MERCATOR_WORLD_M = 2 * Math.PI * EARTH_RADIUS_M;
  const MERCATOR_LIMIT_DEG = 85.051129;
  const MAX_TILE_CACHE = 320;
  const MAX_TILE_RADIUS = 8;
  // Le service public limite les appels : 9 × 9 tuiles au plus par vue et un
  // cache séparé par image radar suffisent jusqu'au zoom 7 qu'il publie.
  const MAX_RADAR_TILE_RADIUS = 4;
  const MAX_RADAR_TILE_CACHE = 120;
  // La silhouette du trafic est dessinée dans le repère du plan de roulage,
  // long de vingt-huit pixels. Réduite de moitié, elle reste reconnaissable
  // tout en laissant l'avion suivi dominer la carte.
  const TRAFFIC_SCALE = 0.5;
  // Entre deux relevés, chaque appareil avance sur son dernier vecteur. Un
  // relevé OpenSky anonyme peut avoir quatre minutes : sans cette estime, la
  // carte le montrait figé puis le faisait sauter de trente nautiques. Au sol
  // l'estime s'arrête vite — un roulage change de direction à chaque bretelle.
  const TRAFFIC_ANIMATION_MS = 500;
  const TRAFFIC_EXTRAPOLATION_S = 300;
  const TRAFFIC_GROUND_EXTRAPOLATION_S = 3;
  const TRAFFIC_STATIONARY_KT = 2;
  // Le relevé suivant ne téléporte pas l'appareil : l'écart avec la position
  // estimée se résorbe en quelques secondes. Au-delà d'un demi-degré, ce
  // n'est plus une dérive mais un autre appareil, et il est posé d'emblée.
  const TRAFFIC_BLEND_S = 3;
  const TRAFFIC_BLEND_MAX_DEG = 0.5;
  // Un virage mesuré entre deux relevés espacés ne dit pas s'il dure encore :
  // il est prolongé en s'amortissant, jamais en boucle. À 3 °/s, 45° au plus.
  const TRAFFIC_TURN_DECAY_S = 15;
  const TRAFFIC_TURN_PHASE_S = 5 * TRAFFIC_TURN_DECAY_S;
  const TRAFFIC_TURN_STEP_S = 2.5;
  // Au sol, l'appareil rejoint le dernier relevé en roulant pendant tout
  // l'intervalle de la source : le même modèle que l'injection dans MSFS.
  const TRAFFIC_GLIDE_MIN_MOVE_M = 10;
  const TRAFFIC_GLIDE_MIN_S = 5;
  const TRAFFIC_GLIDE_MAX_KT = 50;
  const TRAFFIC_GLIDE_FORWARD_M = 150;
  const TRAFFIC_HEADING_S = 2.5;
  // Sans interrogation pendant ce délai, la carte était masquée : l'attente
  // ne dit rien de la cadence de la source.
  const TRAFFIC_POLL_GAP_S = 60;
  // De près, deux images par seconde se voient ; de loin, elles suffisent.
  const TRAFFIC_CLOSE_ANIMATION_MS = 100;
  const TRAFFIC_CLOSE_SCALE = 0.25;
  const METRES_PER_DEGREE = 111120;
  let trafficAnimatedAt = 0;
  let trafficPolledAt = null;
  let trafficFeedAt = null;
  let trafficIntervals = [];
  let trafficTimer = null;
  let fitPending = false;
  // Les fonds CARTO Positron et Dark Matter ont été retirés : leur service
  // gratuit sans clé renvoie désormais des tuiles tatouées « API KEY
  // REQUIRED ». Le tatouage étant peint dans une image servie en HTTP 200,
  // aucune détection d'erreur ne pouvait le rattraper.
  const BASEMAPS = {
    osm: {
      url: (zoom, x, y) => `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`,
      maxZoom: 19,
      alpha: 0.78,
      attribution: "© OpenStreetMap contributors",
      attributionUrl: "https://www.openstreetmap.org/copyright",
    },
    opentopo: {
      url: (zoom, x, y) => `https://a.tile.opentopomap.org/${zoom}/${x}/${y}.png`,
      maxZoom: 17,
      alpha: 0.78,
      attribution: "© OpenStreetMap contributors · SRTM · OpenTopoMap",
      attributionUrl: "https://opentopomap.org/about",
    },
  };

  /* ------------------------------------------------------------ géométrie */

  function css(name) {
    return getComputedStyle(document.body).getPropertyValue(name).trim();
  }

  function trafficKey(entry) {
    return entry.uid || entry.callsign || "";
  }

  function wrapLongitude(value) {
    return ((value + 540) % 360) - 180;
  }

  function wrapHeading(value) {
    return ((value % 360) + 360) % 360;
  }

  /** VATSIM ne publie pas l'état sol : une vitesse faible le prouve assez. */
  function trafficGrounded(entry) {
    if (typeof entry.on_ground === "boolean") return entry.on_ground;
    return Number.isFinite(entry.ground_speed_kt)
      && entry.ground_speed_kt <= TRAFFIC_GLIDE_MAX_KT;
  }

  /** Écart en mètres (est, nord) dans le plan local du point de départ. */
  function localOffset(from, to) {
    const scale = METRES_PER_DEGREE * Math.cos((from.latitude * Math.PI) / 180);
    return {
      scale,
      east: wrapLongitude(to.longitude - from.longitude) * scale,
      north: (to.latitude - from.latitude) * METRES_PER_DEGREE,
    };
  }

  function trafficGlide(start, entry, now, intervalS) {
    const end = {
      latitude: entry.latitude, longitude: entry.longitude,
      heading: Number.isFinite(entry.heading_deg) ? entry.heading_deg : start.heading,
    };
    const { east, north } = localOffset(start, end);
    const fastest = Math.max(TRAFFIC_GLIDE_MAX_KT, Number(entry.ground_speed_kt) || 0);
    const duration = Math.max(
      TRAFFIC_GLIDE_MIN_S, intervalS, Math.hypot(east, north) / (fastest * 1852 / 3600)
    );
    return { start, end, startedAt: now, duration };
  }

  /** Position sur une courbe tangente aux caps publiés à ses deux bouts. */
  function glideTraffic(glide, now) {
    const { start, end, duration } = glide;
    const t = Math.min(1, Math.max(0, now - glide.startedAt) / 1000 / duration);
    if (t >= 1) return { ...end };
    const { scale, east, north } = localOffset(start, end);
    const tangent = (heading) => {
      // Un cap opposé au trajet (repoussage) ne peut pas le guider.
      const x = Math.sin((heading * Math.PI) / 180);
      const y = Math.cos((heading * Math.PI) / 180);
      const length = Math.max(0, x * east + y * north);
      return [x * length, y * length];
    };
    const [ax, ay] = tangent(start.heading);
    const [bx, by] = tangent(end.heading);
    const curve = (a, chord, b) => (
      (t ** 3 - 2 * t ** 2 + t) * a + (3 * t ** 2 - 2 * t ** 3) * chord
      + (t ** 3 - t ** 2) * b
    );
    const slope = (a, chord, b) => (
      (3 * t ** 2 - 4 * t + 1) * a + (6 * t - 6 * t ** 2) * chord
      + (3 * t ** 2 - 2 * t) * b
    );
    const dx = slope(ax, east, bx);
    const dy = slope(ay, north, by);
    const rolling = Math.hypot(dx, dy) / duration > TRAFFIC_STATIONARY_KT * 1852 / 3600;
    const turn = ((end.heading - start.heading + 540) % 360) - 180;
    return {
      latitude: start.latitude + curve(ay, north, by) / METRES_PER_DEGREE,
      longitude: wrapLongitude(start.longitude + curve(ax, east, bx) / scale),
      heading: Math.hypot(east, north) > TRAFFIC_GLIDE_FORWARD_M && rolling
        ? wrapHeading((Math.atan2(dx, dy) * 180) / Math.PI)
        : wrapHeading(start.heading + turn * t),
    };
  }

  /** Point atteint sur un grand cercle, en degrés. */
  function destination(latitude, longitude, bearingDeg, distanceNm) {
    if (!(distanceNm > 0)) return { latitude, longitude };
    const angular = distanceNm / 3440.065;
    const bearing = (bearingDeg * Math.PI) / 180;
    const phi = (latitude * Math.PI) / 180;
    const lambda = (longitude * Math.PI) / 180;
    const nextPhi = Math.asin(
      Math.sin(phi) * Math.cos(angular)
      + Math.cos(phi) * Math.sin(angular) * Math.cos(bearing)
    );
    const nextLambda = lambda + Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(phi),
      Math.cos(angular) - Math.sin(phi) * Math.sin(nextPhi)
    );
    return {
      latitude: (nextPhi * 180) / Math.PI,
      longitude: wrapLongitude((nextLambda * 180) / Math.PI),
    };
  }

  /** Cap après un virage au taux mesuré, amorti en TRAFFIC_TURN_DECAY_S. */
  function turnHeading(heading, rate, elapsed) {
    return wrapHeading(
      heading + rate * TRAFFIC_TURN_DECAY_S * (1 - Math.exp(-elapsed / TRAFFIC_TURN_DECAY_S))
    );
  }

  /**
   * Position et cap estimés d'un appareil, sans le fondu du dernier relevé.
   *
   * Arc de grand cercle, comme l'injection : sur cinq minutes à 480 kt, la
   * ligne droite en Mercator s'écarterait déjà de la route réelle. Un virage
   * mesuré entre deux relevés se poursuit en s'amortissant, puis l'appareil
   * repart en ligne droite sur le nouveau cap — le même modèle que dans le
   * simulateur, pour que la carte et la fenêtre montrent le même appareil.
   */
  function predictTraffic(entry, now) {
    const speed = Number(entry.ground_speed_kt);
    const heading = Number(entry.heading_deg);
    let elapsed = Math.max(0, (now - entry.observedAt) / 1000);
    if (trafficGrounded(entry)) {
      elapsed = speed > TRAFFIC_STATIONARY_KT
        ? Math.min(elapsed, TRAFFIC_GROUND_EXTRAPOLATION_S) : 0;
    } else {
      elapsed = Math.min(elapsed, TRAFFIC_EXTRAPOLATION_S);
    }
    let latitude = entry.baseLatitude;
    let longitude = entry.baseLongitude;
    if (!(elapsed > 0 && speed > 0 && Number.isFinite(heading))) {
      return { latitude, longitude, heading: Number.isFinite(heading) ? heading : 0 };
    }
    let course = heading;
    let straight = elapsed;
    const rate = Number(entry.turn_rate_dps);
    if (!trafficGrounded(entry) && Number.isFinite(rate) && rate !== 0) {
      const turning = Math.min(elapsed, TRAFFIC_TURN_PHASE_S);
      for (let done = 0; done < turning;) {
        const step = Math.min(TRAFFIC_TURN_STEP_S, turning - done);
        ({ latitude, longitude } = destination(
          latitude, longitude, turnHeading(heading, rate, done + step / 2),
          (speed * step) / 3600
        ));
        done += step;
      }
      course = turnHeading(heading, rate, turning);
      straight = elapsed - turning;
    }
    ({ latitude, longitude } = destination(
      latitude, longitude, course, (speed * straight) / 3600
    ));
    return { latitude, longitude, heading: course };
  }

  /** Place l'appareil à l'instant donné : estime plus reste du fondu. */
  function placeTraffic(entry, now) {
    if (entry.glide) {
      const target = glideTraffic(entry.glide, now);
      const elapsed = Math.max(0, now - (entry.placedAt ?? now)) / 1000;
      const from = entry.displayHeading ?? target.heading;
      const turn = ((target.heading - from + 540) % 360) - 180;
      entry.displayLatitude = target.latitude;
      entry.displayLongitude = target.longitude;
      entry.displayHeading = wrapHeading(
        from + turn * (1 - Math.exp(-elapsed / TRAFFIC_HEADING_S))
      );
      entry.placedAt = now;
      Object.assign(entry, project(entry.displayLatitude, entry.displayLongitude));
      return entry;
    }
    const predicted = predictTraffic(entry, now);
    const fade = Math.exp(-Math.max(0, now - entry.receivedAt) / 1000 / TRAFFIC_BLEND_S);
    entry.displayLatitude = predicted.latitude + entry.offsetLatitude * fade;
    entry.displayLongitude = wrapLongitude(
      predicted.longitude + entry.offsetLongitude * fade
    );
    entry.displayHeading = wrapHeading(predicted.heading + entry.offsetHeading * fade);
    Object.assign(entry, project(entry.displayLatitude, entry.displayLongitude));
    return entry;
  }

  function animateTraffic() {
    if (!traffic.length) {
      stopTrafficAnimation();
      return;
    }
    if (document.hidden || !canvas?.getClientRects().length) return;
    const now = performance.now();
    const close = view.scale >= TRAFFIC_CLOSE_SCALE && traffic.some((entry) => (
      entry.glide && now - entry.glide.startedAt < entry.glide.duration * 1000
    ));
    // Marge d'un demi-pas : une minuterie un peu en avance ne saute pas son tour.
    if (!close && now - trafficAnimatedAt
        < TRAFFIC_ANIMATION_MS - TRAFFIC_CLOSE_ANIMATION_MS / 2) return;
    trafficAnimatedAt = now;
    for (const entry of traffic) placeTraffic(entry, now);
    draw();
  }

  function startTrafficAnimation() {
    if (trafficTimer === null && traffic.length) {
      trafficTimer = setInterval(animateTraffic, TRAFFIC_CLOSE_ANIMATION_MS);
    }
  }

  function stopTrafficAnimation() {
    if (trafficTimer !== null) clearInterval(trafficTimer);
    trafficTimer = null;
  }

  /** Latitude/longitude vers le repère monde, en mètres Web Mercator. */
  function project(latitude, longitude) {
    const clamped = Math.max(
      -MERCATOR_LIMIT_DEG,
      Math.min(MERCATOR_LIMIT_DEG, Number(latitude))
    );
    const phi = (clamped * Math.PI) / 180;
    return {
      x: (EARTH_RADIUS_M * Number(longitude) * Math.PI) / 180,
      y: EARTH_RADIUS_M * Math.log(Math.tan(Math.PI / 4 + phi / 2)),
    };
  }

  /**
   * Mètres au sol représentés par un mètre Mercator à cette ordonnée, soit
   * cos(latitude). L'identité cos φ = sech(y / R) évite la trigonométrie
   * inverse.
   */
  function groundRatio(worldY) {
    return 1 / Math.cosh(worldY / EARTH_RADIUS_M);
  }

  /** Pixels écran par mètre au sol, au centre de la vue. */
  function pixelsPerGroundMetre() {
    return view.scale / groundRatio(view.centerY);
  }

  /** Inverse de la projection locale du plan de terrain. */
  function localToLatLon(origin, point) {
    return [
      origin.lat + ((point.y / EARTH_RADIUS_M) * 180) / Math.PI,
      origin.lon
        + ((point.x / (EARTH_RADIUS_M * Math.cos((origin.lat * Math.PI) / 180))) * 180)
          / Math.PI,
    ];
  }

  /**
   * Repasse le plan de terrain dans le repère monde. Seules les géométries
   * réellement dessinées et l'emprise sont converties ; le reste du plan est
   * transmis tel quel.
   */
  function prepareChart(data) {
    if (!data?.origin) return data;
    const toWorld = (point) => {
      const [latitude, longitude] = localToLatLon(data.origin, point);
      return { ...point, ...project(latitude, longitude) };
    };
    const runways = (data.runways || []).map((runway) => ({
      ...runway,
      start: toWorld(runway.start),
      end: toWorld(runway.end),
      ends: (runway.ends || []).map((end) => ({
        ...end,
        threshold: toWorld(end.threshold),
      })),
    }));
    // L'emprise du serveur couvre aussi les taxiways et les postes : on
    // convertit ses quatre coins plutôt que de la recalculer sur les pistes.
    const source = data.bounds;
    const corners = source
      ? [
        { x: source.min_x, y: source.min_y },
        { x: source.max_x, y: source.min_y },
        { x: source.min_x, y: source.max_y },
        { x: source.max_x, y: source.max_y },
      ].map(toWorld)
      : runways.flatMap((runway) => [runway.start, runway.end]);
    if (!corners.length) return { ...data, runways };
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    return {
      ...data,
      runways,
      bounds: {
        min_x: Math.min(...xs),
        max_x: Math.max(...xs),
        min_y: Math.min(...ys),
        max_y: Math.max(...ys),
      },
    };
  }

  /**
   * Ramène une abscisse dans le tour du monde le plus proche de la référence.
   *
   * Le repère Mercator se referme sur lui-même : 179° E et 179° O sont voisins
   * de 2° sur le globe, mais séparés par toute la largeur du monde dans le
   * repère. Sans ce recollement, une route transpacifique se dessinerait à
   * l'envers, en traversant la carte de part en part.
   */
  function nearestX(x, reference) {
    return x - Math.round((x - reference) / MERCATOR_WORLD_M) * MERCATOR_WORLD_M;
  }

  /**
   * Recolle une suite de points en une ligne continue, posée sur le tour du
   * monde qu'affiche la vue. Sans passage de l'antiméridien, c'est l'identité.
   */
  function continuous(points, reference) {
    if (!points.length) return points;
    let previous = null;
    const joined = points.map((point) => {
      const x = previous === null ? point.x : nearestX(point.x, previous);
      previous = x;
      return { ...point, x };
    });
    const shift = nearestX(joined[0].x, reference) - joined[0].x;
    return shift === 0 ? joined : joined.map((point) => ({ ...point, x: point.x + shift }));
  }

  function toScreen(x, y) {
    return [
      canvas.clientWidth / 2 + (x - view.centerX) * view.scale,
      canvas.clientHeight / 2 - (y - view.centerY) * view.scale,
    ];
  }

  function toWorld(px, py) {
    return [
      (px - canvas.clientWidth / 2) / view.scale + view.centerX,
      -(py - canvas.clientHeight / 2) / view.scale + view.centerY,
    ];
  }

  /**
   * Cadre la carte sur son contenu.
   *
   * `keepFollow` sépare les deux gestes que cette fonction sert : le cadrage
   * automatique d'une carte qu'on vient de recevoir, qui ne doit rien décider
   * à la place du pilote, et le bouton Cadrer, par lequel il demande
   * justement à voir l'ensemble plutôt que son appareil.
   */
  function fit(keepFollow = false) {
    if (!chart) return;
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) {
      fitPending = true;
      return;
    }
    const b = chart.bounds;
    const width = Math.max(1, b.max_x - b.min_x);
    const height = Math.max(1, b.max_y - b.min_y);
    view.centerX = (b.min_x + b.max_x) / 2;
    view.centerY = (b.min_y + b.max_y) / 2;
    view.scale = Math.min(
      canvas.clientWidth / width,
      canvas.clientHeight / height
    ) * 0.92;
    fitPending = false;
    if (!keepFollow) view.follow = false;
    syncFollowButton();
    draw();
  }

  /* --------------------------------------------------------------- rendu */

  function resize() {
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (chart && (fitPending || !Number.isFinite(view.scale) || view.scale <= 0)) {
      fit(true);
      return;
    }
    draw();
  }

  function draw() {
    if (document.hidden || !canvas?.getClientRects().length) return;
    context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    if (!chart) return;

    if (basemapVisible) drawBasemap();
    if (radarVisible) drawRadar();
    if (sigmetsVisible) drawSigmets();
    drawRunways();
    drawFmsAlternate();
    drawRoute();
    drawFmsRoute();
    // Au-dessus de la route et des pistes : les stations sont posées sur les
    // aérodromes, là où tout s'empile, et disparaissaient dessous.
    if (weatherStationsVisible) drawWeatherStations();
    if (turbulenceVisible) drawTurbulence();
    drawTrail();
    drawTraffic();
    drawAircraft();
    drawScaleBar();
    drawNorth();
  }

  /** Niveau de tuiles dont un pixel vaut à peu près un pixel écran. */
  function basemapZoom() {
    return Math.max(3, Math.min(BASEMAPS[basemapKey].maxZoom,
      Math.round(Math.log2((MERCATOR_WORLD_M * view.scale) / TILE_SIZE))
    ));
  }

  function getTile(zoom, x, y) {
    const key = `${basemapKey}/${zoom}/${x}/${y}`;
    let tile = tileCache.get(key);
    if (tile) return tile;

    const image = new Image();
    image.crossOrigin = "anonymous";
    tile = { image, loaded: false, failed: false };
    tileCache.set(key, tile);
    image.onload = () => {
      tile.loaded = true;
      draw();
    };
    image.onerror = () => {
      tile.failed = true;
    };
    image.src = BASEMAPS[basemapKey].url(zoom, x, y);

    if (tileCache.size > MAX_TILE_CACHE) {
      const oldest = tileCache.keys().next().value;
      tileCache.delete(oldest);
    }
    return tile;
  }

  function drawBasemap() {
    if (!Number.isFinite(view.scale) || view.scale <= 0) return;
    // Onglet masqué : un calque de taille nulle ferait échouer la composition.
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;
    const zoom = basemapZoom();
    const tileCount = 2 ** zoom;
    // Le repère monde étant celui des tuiles, l'indice se lit directement.
    const tileWorldM = MERCATOR_WORLD_M / tileCount;
    const screenPixelsPerTile = tileWorldM * view.scale;
    if (!Number.isFinite(screenPixelsPerTile) || screenPixelsPerTile <= 0) return;
    const halfWorld = MERCATOR_WORLD_M / 2;
    const centreTileX = (view.centerX + halfWorld) / tileWorldM;
    const centreTileY = (halfWorld - view.centerY) / tileWorldM;
    const radiusX = Math.min(
      MAX_TILE_RADIUS,
      Math.ceil(canvas.clientWidth / screenPixelsPerTile / 2) + 1
    );
    const radiusY = Math.min(
      MAX_TILE_RADIUS,
      Math.ceil(canvas.clientHeight / screenPixelsPerTile / 2) + 1
    );
    const firstX = Math.floor(centreTileX) - radiusX;
    const lastX = Math.floor(centreTileX) + radiusX;
    const firstY = Math.max(0, Math.floor(centreTileY) - radiusY);
    const lastY = Math.min(tileCount - 1, Math.floor(centreTileY) + radiusY);

    const ratio = window.devicePixelRatio || 1;
    const layerWidth = Math.round(canvas.clientWidth * ratio);
    const layerHeight = Math.round(canvas.clientHeight * ratio);
    if (basemapLayer.width !== layerWidth || basemapLayer.height !== layerHeight) {
      basemapLayer.width = layerWidth;
      basemapLayer.height = layerHeight;
    }
    // Redimensionner un canvas réinitialise sa transformation : on la repose.
    basemapContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    basemapContext.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);

    for (let tileY = firstY; tileY <= lastY; tileY += 1) {
      for (let tileX = firstX; tileX <= lastX; tileX += 1) {
        const wrappedX = ((tileX % tileCount) + tileCount) % tileCount;
        const tile = getTile(zoom, wrappedX, tileY);
        if (!tile.loaded || tile.failed) continue;
        const screenX =
          canvas.clientWidth / 2 + (tileX - centreTileX) * screenPixelsPerTile;
        const screenY =
          canvas.clientHeight / 2 + (tileY - centreTileY) * screenPixelsPerTile;
        // Chaque tuile s'arrête exactement là où commence la suivante : ni
        // chevauchement, ni couture due aux pixels fractionnaires.
        const left = Math.floor(screenX);
        const top = Math.floor(screenY);
        basemapContext.drawImage(
          tile.image,
          left,
          top,
          Math.max(1, Math.floor(screenX + screenPixelsPerTile) - left),
          Math.max(1, Math.floor(screenY + screenPixelsPerTile) - top)
        );
      }
    }

    context.save();
    context.globalAlpha = BASEMAPS[basemapKey].alpha ?? 0.78;
    context.drawImage(basemapLayer, 0, 0, canvas.clientWidth, canvas.clientHeight);
    context.restore();
  }

  function getRadarTile(zoom, x, y) {
    if (!radarFrame?.tile_url) return null;
    const key = `${radarFrame.time}/${zoom}/${x}/${y}`;
    let tile = radarTileCache.get(key);
    if (tile) return tile;

    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    tile = { image, loaded: false, failed: false };
    radarTileCache.set(key, tile);
    image.onload = () => {
      tile.loaded = true;
      draw();
    };
    image.onerror = () => {
      tile.failed = true;
    };
    image.src = radarFrame.tile_url
      .replace("{z}", String(zoom))
      .replace("{x}", String(x))
      .replace("{y}", String(y));

    if (radarTileCache.size > MAX_RADAR_TILE_CACHE) {
      radarTileCache.delete(radarTileCache.keys().next().value);
    }
    return tile;
  }

  /** Mosaïque radar transparente, dans le même repère Web Mercator que le fond. */
  function drawRadar() {
    if (!radarFrame?.tile_url || !Number.isFinite(view.scale) || view.scale <= 0) return;
    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;
    const zoom = Math.min(Number(radarFrame.max_zoom) || 7, basemapZoom());
    const tileCount = 2 ** zoom;
    const tileWorldM = MERCATOR_WORLD_M / tileCount;
    const screenPixelsPerTile = tileWorldM * view.scale;
    if (!Number.isFinite(screenPixelsPerTile) || screenPixelsPerTile <= 0) return;
    const halfWorld = MERCATOR_WORLD_M / 2;
    const centreTileX = (view.centerX + halfWorld) / tileWorldM;
    const centreTileY = (halfWorld - view.centerY) / tileWorldM;
    const radiusX = Math.min(
      MAX_RADAR_TILE_RADIUS,
      Math.ceil(canvas.clientWidth / screenPixelsPerTile / 2) + 1
    );
    const radiusY = Math.min(
      MAX_RADAR_TILE_RADIUS,
      Math.ceil(canvas.clientHeight / screenPixelsPerTile / 2) + 1
    );
    const firstX = Math.floor(centreTileX) - radiusX;
    const lastX = Math.floor(centreTileX) + radiusX;
    const firstY = Math.max(0, Math.floor(centreTileY) - radiusY);
    const lastY = Math.min(tileCount - 1, Math.floor(centreTileY) + radiusY);

    context.save();
    context.globalAlpha = 0.58;
    for (let tileY = firstY; tileY <= lastY; tileY += 1) {
      for (let tileX = firstX; tileX <= lastX; tileX += 1) {
        const wrappedX = ((tileX % tileCount) + tileCount) % tileCount;
        const tile = getRadarTile(zoom, wrappedX, tileY);
        if (!tile?.loaded || tile.failed) continue;
        const screenX = canvas.clientWidth / 2
          + (tileX - centreTileX) * screenPixelsPerTile;
        const screenY = canvas.clientHeight / 2
          + (tileY - centreTileY) * screenPixelsPerTile;
        const left = Math.floor(screenX);
        const top = Math.floor(screenY);
        context.drawImage(
          tile.image,
          left,
          top,
          Math.max(1, Math.floor(screenX + screenPixelsPerTile) - left),
          Math.max(1, Math.floor(screenY + screenPixelsPerTile) - top)
        );
      }
    }
    context.restore();
  }

  function drawRunways() {
    const highlight = (chart.highlight_runway || "").toUpperCase();
    const pixelsPerMetre = pixelsPerGroundMetre();

    for (const runway of chart.runways) {
      const isHighlighted = runway.ends.some(
        (end) => end.name.toUpperCase() === highlight
      );
      const [x1, y1] = toScreen(runway.start.x, runway.start.y);
      const [x2, y2] = toScreen(runway.end.x, runway.end.y);
      const width = Math.max(2.5, runway.width_m * pixelsPerMetre);

      context.strokeStyle = isHighlighted ? css("--rwy-active") : css("--rwy");
      context.lineWidth = width;
      context.lineCap = "butt";
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();

      if (isHighlighted) {
        context.save();
        context.strokeStyle = css("--rwy-active");
        context.globalAlpha = 0.28;
        context.lineWidth = width + 14;
        context.stroke();
        context.restore();
      }

      // Axe de piste en tirets, seulement quand il reste lisible.
      if (width > 6) {
        context.save();
        context.strokeStyle = css("--rwy-centreline");
        context.lineWidth = Math.max(1, width * 0.06);
        context.setLineDash([width * 0.9, width * 0.9]);
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
        context.restore();
      }

      for (const end of runway.ends) {
        drawRunwayLabel(end, isHighlighted && end.name.toUpperCase() === highlight);
      }
    }
  }

  function drawRunwayLabel(end, active) {
    const [x, y] = toScreen(end.threshold.x, end.threshold.y);
    if (x < -60 || y < -60 || x > canvas.clientWidth + 60 || y > canvas.clientHeight + 60) {
      return;
    }
    context.save();
    context.translate(x, y);
    context.font = "600 13px 'Inter', system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";

    const text = end.name;
    const padding = 6;
    const width = context.measureText(text).width + padding * 2;
    context.fillStyle = active ? css("--rwy-active") : css("--label-bg");
    context.strokeStyle = css("--label-border");
    context.lineWidth = 1;
    roundRect(-width / 2, -11, width, 22, 5);
    context.fill();
    context.stroke();

    context.fillStyle = active ? css("--label-on-active") : css("--label-text");
    context.fillText(text, 0, 1);
    context.restore();
  }

  /*
   * SIGMET : une zone teintée par phénomène, son contour et ses niveaux. Ceux
   * que la route traverse sont appuyés ; les autres restent en retrait, pour
   * situer la menace sans masquer la route.
   */
  const SIGMET_COLOURS = {
    TS: "#ef4444",
    TC: "#dc2626",
    TURB: "#f59e0b",
    MTW: "#f59e0b",
    ICE: "#38bdf8",
    VA: "#a855f7",
    DS: "#d97706",
    RDOACT: "#22c55e",
  };
  const SIGMET_LABEL_MIN_PX = 48;

  function sigmetLevel(feet, fallback) {
    if (!Number.isFinite(feet)) return fallback;
    return `FL${String(Math.round(feet / 100)).padStart(3, "0")}`;
  }

  function sigmetLabel(sigmet) {
    const hazard = [sigmet.qualifier, sigmet.hazard].filter(Boolean).join(" ");
    return `${hazard} · ${sigmetLevel(sigmet.base_ft, "SFC")}–${sigmetLevel(sigmet.top_ft, "?")}`;
  }

  function drawSigmets() {
    if (!sigmets.length) return;
    const boxes = [];
    context.save();
    // Les zones traversées en dernier : elles restent lisibles par-dessus.
    const ordered = [...sigmets].sort((a, b) => Number(a.on_route) - Number(b.on_route));
    for (const sigmet of ordered) {
      const colour = SIGMET_COLOURS[sigmet.hazard] || "#94a3b8";
      for (const ring of sigmet.rings) {
        const screen = continuous(ring, view.centerX).map((point) => toScreen(point.x, point.y));
        context.beginPath();
        screen.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
        context.closePath();
        context.fillStyle = colour;
        context.globalAlpha = sigmet.on_route ? 0.2 : 0.09;
        context.fill();
        context.globalAlpha = sigmet.on_route ? 0.95 : 0.55;
        context.strokeStyle = colour;
        context.lineWidth = sigmet.on_route ? 2 : 1.2;
        context.setLineDash(sigmet.on_route ? [] : [6, 4]);
        context.stroke();
        context.setLineDash([]);

        const xs = screen.map(([x]) => x);
        const ys = screen.map(([, y]) => y);
        const width = Math.max(...xs) - Math.min(...xs);
        const height = Math.max(...ys) - Math.min(...ys);
        if (Math.max(width, height) < SIGMET_LABEL_MIN_PX) continue;
        const cx = xs.reduce((sum, x) => sum + x, 0) / xs.length;
        const cy = ys.reduce((sum, y) => sum + y, 0) / ys.length;
        drawSigmetLabel(sigmetLabel(sigmet), cx, cy, colour, boxes);
      }
    }
    context.restore();
  }

  function drawSigmetLabel(text, x, y, colour, boxes) {
    context.font = "700 10.5px 'Inter', system-ui, sans-serif";
    const width = context.measureText(text).width + 10;
    const box = { x: x - width / 2, y: y - 9, width, height: 18 };
    if (overlaps(box, boxes)) return;
    boxes.push(box);
    context.globalAlpha = 0.9;
    context.fillStyle = css("--label-bg") || "#1e293b";
    roundRect(box.x, box.y, box.width, box.height, 4);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = colour;
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = colour;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, x, y + 0.5);
    context.textBaseline = "alphabetic";
  }

  const WEATHER_CATEGORY_COLOURS = {
    VFR: "#22c55e",
    MVFR: "#38bdf8",
    IFR: "#ef4444",
    LIFR: "#d946ef",
  };

  /** Trait de barbule doublé d'un liseré sombre : lisible sur tout fond. */
  function haloStroke(path) {
    context.strokeStyle = "rgba(2, 6, 23, 0.85)";
    context.lineWidth = 4;
    path();
    context.stroke();
    context.strokeStyle = "#f8fafc";
    context.lineWidth = 1.8;
    path();
    context.stroke();
  }

  function drawWindBarb(station, x, y) {
    const direction = Number(station.wind?.direction_deg);
    const speed = Number(station.wind?.speed_kt);
    if (!Number.isFinite(speed)) return;
    context.save();
    context.translate(x, y);
    context.lineCap = "round";
    if (speed < 3 || !Number.isFinite(direction)) {
      // Vent calme ou variable : un double cercle, comme sur une carte météo.
      haloStroke(() => {
        context.beginPath();
        context.arc(0, 0, 11, 0, Math.PI * 2);
      });
      context.restore();
      return;
    }
    context.rotate((direction * Math.PI) / 180);
    const segments = [[0, -8, 0, -34]];
    let remaining = Math.round(speed / 5) * 5;
    let offset = -34;
    while (remaining >= 50 && offset < -16) {
      segments.push([0, offset, 10, offset + 4, 0, offset + 8]);
      remaining -= 50;
      offset += 9;
    }
    while (remaining >= 10 && offset < -14) {
      segments.push([0, offset, 10, offset + 5]);
      remaining -= 10;
      offset += 5;
    }
    if (remaining >= 5) segments.push([0, offset, 6, offset + 3]);
    haloStroke(() => {
      context.beginPath();
      for (const points of segments) {
        context.moveTo(points[0], points[1]);
        for (let index = 2; index < points.length; index += 2) {
          context.lineTo(points[index], points[index + 1]);
        }
      }
    });
    context.restore();
  }

  function windText(wind) {
    const speed = Number(wind?.speed_kt);
    if (!Number.isFinite(speed)) return "";
    const gust = Number(wind?.gust_kt) ? `G${Math.round(wind.gust_kt)}` : "";
    if (speed < 3 && !gust) return "CALM";
    const direction = Number(wind?.direction_deg);
    const from = wind?.variable || !Number.isFinite(direction)
      ? "VRB"
      : `${String(Math.round(direction)).padStart(3, "0")}°`;
    return `${from}/${Math.round(speed)}${gust} kt`;
  }

  /**
   * Station METAR : pastille de catégorie de vol, barbule de vent et vent en
   * clair. Elle est décalée à côté de l'aérodrome, reliée par un trait : sur
   * le point même, la route, l'étiquette du terrain et l'avion la masquaient.
   */
  function drawWeatherStations() {
    if (!weatherStations.length) return;
    context.save();
    for (const station of weatherStations) {
      const [ax, ay] = toScreen(nearestX(station.x, view.centerX), station.y);
      const x = ax + 34;
      const y = ay - 30;
      if (x < -80 || y < -80 || x > canvas.clientWidth + 80 || y > canvas.clientHeight + 80) {
        continue;
      }
      const colour = WEATHER_CATEGORY_COLOURS[station.flight_category] || "#94a3b8";
      context.globalAlpha = station.stale ? 0.58 : 1;
      context.setLineDash([3, 3]);
      context.strokeStyle = "rgba(148, 163, 184, 0.8)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(ax, ay);
      context.lineTo(x, y);
      context.stroke();
      context.setLineDash([]);
      drawWindBarb(station, x, y);
      context.fillStyle = css("--label-bg") || "#0f172a";
      context.strokeStyle = colour;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(x, y, 7, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      const label = [station.icao, windText(station.wind)].filter(Boolean).join("  ");
      context.font = "700 10px 'Inter', system-ui, sans-serif";
      context.textAlign = "left";
      context.textBaseline = "middle";
      const width = context.measureText(label).width;
      context.fillStyle = "rgba(2, 6, 23, 0.78)";
      roundRect(x + 12, y + 8, width + 10, 16, 4);
      context.fill();
      context.fillStyle = colour;
      context.fillText(station.icao, x + 17, y + 16);
      context.fillStyle = "#f8fafc";
      context.fillText(label.slice(station.icao.length), x + 17 + context.measureText(station.icao).width, y + 16);
    }
    context.restore();
  }


  function turbulenceColour(risk) {
    const variables = {
      NEG: "--rwy",
      LGT: "--map-turbulence-light",
      MOD: "--map-turbulence-moderate",
      SEV: "--map-turbulence-severe",
    };
    return css(variables[risk] || variables.LGT);
  }
  const TURBULENCE_BY_RANK = ["NEG", "LGT", "MOD", "SEV", "SEV"];

  /**
   * Turbulence prévue et signalée. Le risque prévu est un ruban translucide
   * posé sous la route entre les points de l'OFP dont le cisaillement le
   * justifie ; chaque compte rendu de pilote est un triangle à la couleur de
   * son intensité, plus grand et cerclé quand il est proche du niveau de
   * croisière.
   */
  function drawTurbulence() {
    context.save();
    context.lineCap = "round";
    for (let index = 1; index < turbulenceProfile.length; index += 1) {
      const from = turbulenceProfile[index - 1];
      const to = turbulenceProfile[index];
      const risk = to.risk || from.risk;
      if (!risk) continue;
      const [x1, y1] = toScreen(nearestX(from.x, view.centerX), from.y);
      const [x2, y2] = toScreen(nearestX(to.x, view.centerX), to.y);
      context.strokeStyle = turbulenceColour(risk);
      context.globalAlpha = risk === "LGT" ? 0.32 : 0.48;
      context.lineWidth = risk === "LGT" ? 12 : 16;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    context.globalAlpha = 1;
    for (const report of turbulenceReports) {
      const [x, y] = toScreen(nearestX(report.x, view.centerX), report.y);
      if (x < -20 || y < -20 || x > canvas.clientWidth + 20 || y > canvas.clientHeight + 20) continue;
      const colour = turbulenceColour(TURBULENCE_BY_RANK[report.rank] || "LGT");
      const size = report.near_level ? 8 : 5.5;
      context.globalAlpha = report.near_level ? 1 : 0.7;
      context.beginPath();
      context.moveTo(x, y - size);
      context.lineTo(x + size * 0.9, y + size * 0.6);
      context.lineTo(x - size * 0.9, y + size * 0.6);
      context.closePath();
      context.fillStyle = colour;
      context.strokeStyle = "rgba(2, 6, 23, 0.85)";
      context.lineWidth = 1.5;
      context.fill();
      context.stroke();
      if (report.near_level && report.level_ft) {
        context.font = "700 9px 'Inter', system-ui, sans-serif";
        context.textAlign = "left";
        context.textBaseline = "middle";
        context.fillStyle = "#f8fafc";
        context.strokeStyle = "rgba(2, 6, 23, 0.85)";
        context.lineWidth = 3;
        const label = `FL${String(Math.round(report.level_ft / 100)).padStart(3, "0")}`;
        context.strokeText(label, x + size + 2, y);
        context.fillText(label, x + size + 2, y);
      }
    }
    context.restore();
  }

  function drawTrail() {    if (trail.filter(Boolean).length < 2) return;
    context.save();
    context.strokeStyle = trailColor;
    context.globalAlpha = 0.9;
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    let drawing = false;
    // Recollement au fil du parcours : la trace peut franchir l'antiméridien,
    // et une rupture ramène la référence sur la vue.
    let previousX = null;
    trail.forEach((point) => {
      if (!point) {
        drawing = false;
        previousX = null;
        return;
      }
      const [wx, wy] = point;
      const worldX = nearestX(wx, previousX === null ? view.centerX : previousX);
      previousX = worldX;
      const [x, y] = toScreen(worldX, wy);
      if (!drawing) context.moveTo(x, y);
      else context.lineTo(x, y);
      drawing = true;
    });
    context.stroke();
    context.restore();
  }

  /*
   * La route du FMS, seulement là où elle s'écarte de la route NaviXav : le
   * premier point est l'avion, chaque point suivant dit si le segment qui y
   * mène est divergent. Les pseudo-points du profil sont posés même sur la
   * route, avec leur nom.
   */
  function drawFmsRoute() {
    if (fmsRoute.length < 2) return;
    context.save();
    const colour = css("--route-fms");
    const joined = continuous(fmsRoute, view.centerX);
    context.strokeStyle = colour;
    context.lineWidth = 2.5;
    context.lineJoin = "round";
    context.setLineDash([9, 6]);
    context.beginPath();
    joined.forEach((point, index) => {
      if (index === 0 || !fmsRoute[index].divergent) return;
      const [fromX, fromY] = toScreen(joined[index - 1].x, joined[index - 1].y);
      const [x, y] = toScreen(point.x, point.y);
      context.moveTo(fromX, fromY);
      context.lineTo(x, y);
    });
    context.stroke();
    context.setLineDash([]);

    const palette = {
      background: css("--label-bg"),
      border: colour,
      text: css("--label-text"),
    };
    const boxes = [];
    joined.forEach((point, index) => {
      const source = fmsRoute[index];
      if (source.aircraft) return;
      const marked = source.pseudo || source.divergent || fmsRoute[index + 1]?.divergent;
      if (!marked) return;
      const [x, y] = toScreen(point.x, point.y);
      if (x < -60 || y < -40 || x > canvas.clientWidth + 60 || y > canvas.clientHeight + 40) {
        return;
      }
      context.fillStyle = css("--label-bg");
      context.strokeStyle = colour;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, source.pseudo ? 3 : 4, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      if (source.labelled) {
        drawRouteLabel({ x, y, point: source, colour, constraint: null }, boxes, palette);
      }
    });
    context.restore();
  }

  /* Le plan de dégagement du FMGC : un trait gris fin, rompu aux discontinuités. */
  function drawFmsAlternate() {
    if (fmsAlternate.length < 2) return;
    context.save();
    const colour = css("--route-fms-alternate");
    const joined = continuous(fmsAlternate, view.centerX);
    context.strokeStyle = colour;
    context.lineWidth = 2;
    context.setLineDash([4, 6]);
    context.beginPath();
    joined.forEach((point, index) => {
      const [x, y] = toScreen(point.x, point.y);
      if (index === 0 || fmsAlternate[index].discontinuity) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    context.setLineDash([]);
    const palette = { background: css("--label-bg"), border: colour, text: css("--label-text") };
    const boxes = [];
    joined.forEach((point, index) => {
      const [x, y] = toScreen(point.x, point.y);
      if (x < -60 || y < -40 || x > canvas.clientWidth + 60 || y > canvas.clientHeight + 40) return;
      context.fillStyle = colour;
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fill();
      drawRouteLabel({ x, y, point: fmsAlternate[index], colour, constraint: null }, boxes, palette);
    });
    context.restore();
  }

  function drawRoute() {
    if (!routeSegments.length && route.length < 2) return;
    context.save();
    const segments = routeSegments.length
      ? routeSegments
      : [{ stage: "enroute", points: route }];
    const colours = {
      sid: "--route-sid",
      enroute: "--route-enroute",
      star: "--route-star",
      approach: "--route-approach",
    };
    // La route se recolle d'un seul tenant, procédures comprises : chaque
    // segment reprend là où le précédent s'arrête, antiméridien inclus.
    const joined = continuous(segments.flatMap((entry) => entry.points), view.centerX);
    // Les étiquettes sont posées après tous les tracés : une route qui repasse
    // sur elle-même effacerait sinon le libellé déjà écrit.
    const labels = [];
    let consumed = 0;
    for (const source of segments) {
      const segment = {
        ...source,
        points: joined.slice(consumed, consumed + source.points.length),
      };
      consumed += source.points.length;
      if (segment.points.length < 2) continue;
      context.strokeStyle = css(colours[segment.stage] || "--accent");
      context.lineWidth = segment.stage === "approach" ? 4 : 3;
      context.lineJoin = "round";
      context.setLineDash([]);
      context.beginPath();
      segment.points.forEach((point, index) => {
        const [x, y] = toScreen(point.x, point.y);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
      context.setLineDash([]);

      const colour = css(colours[segment.stage] || "--accent");
      for (const point of segment.points) {
        const [x, y] = toScreen(point.x, point.y);
        if (x < -60 || y < -40 || x > canvas.clientWidth + 60 || y > canvas.clientHeight + 40) {
          continue;
        }
        context.fillStyle = colour;
        context.beginPath();
        context.arc(x, y, segment.stage === "approach" ? 5 : 4, 0, Math.PI * 2);
        context.fill();
        labels.push({ x, y, point, colour, constraint: constraintText(point) });
      }
    }

    // Les repères porteurs d'une contrainte passent en premier : à faible
    // échelle les étiquettes ne tiennent pas toutes, et celle qui annonce une
    // altitude ou une vitesse vaut mieux qu'un simple nom de repère.
    // Les couleurs sont relues une fois par tracé : `getComputedStyle` par
    // étiquette et par image se paierait pendant les déplacements à la souris.
    const palette = {
      background: css("--label-bg"),
      border: css("--label-border"),
      text: css("--label-text"),
    };
    const calculatedLabels = [];
    for (const point of calculatedPoints) {
      const [x, y] = toScreen(nearestX(point.x, view.centerX), point.y);
      if (x < -60 || y < -40 || x > canvas.clientWidth + 60 || y > canvas.clientHeight + 40) {
        continue;
      }
      const colour = css(point.kind === "tod" ? "--route-tod" : "--route-toc");
      context.fillStyle = css("--label-bg");
      context.strokeStyle = colour;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, y - 7);
      context.lineTo(x + 7, y);
      context.lineTo(x, y + 7);
      context.lineTo(x - 7, y);
      context.closePath();
      context.fill();
      context.stroke();
      calculatedLabels.push({ x, y, point, colour, constraint: null, calculated: true });
    }

    const boxes = [];
    // Les points calculés restent lisibles même lorsqu'ils tombent près d'un
    // waypoint : leurs étiquettes réservent leur place en premier.
    for (const label of calculatedLabels) drawRouteLabel(label, boxes, palette);
    for (const label of labels) if (label.constraint) drawRouteLabel(label, boxes, palette);
    for (const label of labels) if (!label.constraint) drawRouteLabel(label, boxes, palette);
    context.restore();
  }

  /** Contrainte publiée d'un repère, en une ligne, ou null s'il n'en porte pas. */
  function constraintText(point) {
    if (!constraintsVisible) return null;
    const parts = [point.altitude, point.speed].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  }

  /** Vrai si le cadre chevauche une étiquette déjà posée. */
  function overlaps(box, boxes) {
    return boxes.some((other) => (
      box.x < other.x + other.width
      && box.x + box.width > other.x
      && box.y < other.y + other.height
      && box.y + box.height > other.y
    ));
  }

  /**
   * Étiquette d'un repère : son nom, et sous lui la contrainte publiée. Le
   * cadre opaque n'est pas décoratif — sans lui le texte se perdrait dans le
   * fond de carte, qui est une photo de terrain et non un aplat.
   *
   * L'étiquette qui recouvrirait une voisine est abandonnée plutôt que
   * décalée : déplacer un libellé le détacherait de son repère, et une
   * altitude lue en face du mauvais point est pire qu'une altitude absente.
   */
  function drawRouteLabel(label, boxes, palette) {
    const { x, y, point, colour, constraint, calculated = false } = label;
    const identFont = "650 11px 'Inter', system-ui, sans-serif";
    const constraintFont = "700 11px 'Inter', system-ui, sans-serif";
    const padding = 5;
    const lineHeight = 13;

    context.font = identFont;
    let width = context.measureText(point.ident).width;
    if (constraint) {
      context.font = constraintFont;
      width = Math.max(width, context.measureText(constraint).width);
    }
    width += padding * 2;
    const height = (constraint ? lineHeight * 2 : lineHeight) + padding * 2 - 4;

    const box = { x: x - width / 2, y: y - 12 - height, width, height };
    if (overlaps(box, boxes)) return;
    boxes.push(box);

    context.fillStyle = palette.background;
    context.strokeStyle = calculated ? colour : palette.border;
    context.lineWidth = 1;
    context.globalAlpha = 0.92;
    roundRect(box.x, box.y, width, height, 5);
    context.fill();
    context.globalAlpha = 1;
    context.stroke();

    context.textAlign = "center";
    context.textBaseline = "top";
    context.font = identFont;
    context.fillStyle = calculated ? colour : palette.text;
    context.fillText(point.ident, x, box.y + padding - 2);
    if (constraint) {
      context.font = constraintFont;
      // La contrainte reprend la couleur de sa procédure : on voit du premier
      // coup d'œil si l'altitude annoncée est celle du SID ou celle de la STAR.
      context.fillStyle = colour;
      context.fillText(constraint, x, box.y + padding - 2 + lineHeight);
    }
    context.textBaseline = "alphabetic";
  }

  /**
   * Trafic du réseau, en chevrons orientés au cap.
   *
   * La silhouette pleine et son halo restent réservés à l'avion suivi : le
   * pilote doit reconnaître le sien sans le chercher. Les étiquettes
   * n'apparaissent qu'une fois la vue assez rapprochée pour qu'elles
   * désignent un appareil et non un paquet ; au-dessus d'une région entière
   * elles se recouvriraient au point de masquer la route.
   */
  function drawTraffic() {
    if (!traffic.length) return;
    const perNauticalMile = pixelsPerGroundMetre() * 1852;
    const labelled = perNauticalMile >= 8;
    const colour = css("--traffic");
    const highlight = css("--accent");
    const margin = 40;

    context.save();
    context.lineJoin = "round";
    for (const entry of traffic) {
      const [x, y] = toScreen(nearestX(entry.x, view.centerX), entry.y);
      if (
        x < -margin || y < -margin
        || x > canvas.clientWidth + margin || y > canvas.clientHeight + margin
      ) continue;

      const chosen = entry.callsign === selectedTraffic;
      context.save();
      context.translate(x, y);
      context.rotate(((entry.displayHeading ?? entry.heading_deg ?? 0) * Math.PI) / 180);
      context.scale(TRAFFIC_SCALE, TRAFFIC_SCALE);
      context.fillStyle = chosen ? highlight : colour;
      context.strokeStyle = css("--map-bg");
      context.lineWidth = 2.5;
      trafficPath();
      // Le contour d'abord : tracé après le remplissage, il mangerait la
      // moitié d'une silhouette déjà petite.
      context.stroke();
      context.fill();
      context.restore();

      // L'appareil ouvert garde son indicatif quelle que soit l'échelle :
      // c'est celui qu'on est en train de lire.
      if (labelled || chosen) drawTrafficLabel(entry, x, y, chosen);
    }
    context.restore();
  }

  /**
   * Silhouette du trafic : fuselage, ailes et empennage.
   *
   * La même que celle du plan de roulage, à l'échelle de la carte. Un chevron
   * de six pixels ne se distinguait pas d'un point de route ; une silhouette
   * se reconnaît d'emblée, et son cap se lit sans compter les pixels.
   */
  function trafficPath() {
    context.beginPath();
    context.moveTo(0, -13);
    context.lineTo(2.6, -4);
    context.lineTo(14, 3);
    context.lineTo(14, 6);
    context.lineTo(2.6, 3.5);
    context.lineTo(2.2, 10);
    context.lineTo(6, 13);
    context.lineTo(6, 15);
    context.lineTo(0, 13.5);
    context.lineTo(-6, 15);
    context.lineTo(-6, 13);
    context.lineTo(-2.2, 10);
    context.lineTo(-2.6, 3.5);
    context.lineTo(-14, 6);
    context.lineTo(-14, 3);
    context.lineTo(-2.6, -4);
    context.closePath();
  }

  /**
   * Indicatif sous la silhouette, cerclé de la couleur du fond.
   *
   * Sous l'appareil et non à côté : c'est là qu'un radar réseau le pose, et
   * l'étiquette suit ainsi la silhouette sans la masquer quand deux appareils
   * se croisent. Le halo remplace un cartouche — au-dessus d'un fond chargé,
   * un rectangle par appareil couvrirait la ville, alors que le contour suffit
   * à détacher le texte.
   *
   * Le niveau et le reste sont dans la fiche : les empiler ici rendrait
   * illisible un secteur chargé, pour une information qu'on ne lit que d'un
   * appareil à la fois.
   */
  function drawTrafficLabel(entry, x, y, selected) {
    if (!entry.callsign) return;
    context.save();
    context.font = "600 10px 'Inter', system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "top";
    context.lineWidth = 3;
    context.lineJoin = "round";
    context.strokeStyle = css("--map-bg");
    context.fillStyle = selected ? css("--accent") : css("--traffic-label");
    context.strokeText(entry.callsign, x, y + 9);
    context.fillText(entry.callsign, x, y + 9);
    context.restore();
  }

  /**
   * Appareil sous le pointeur, ou rien.
   *
   * La tolérance est celle du doigt plutôt que celle du pixel : une silhouette
   * fait quatorze pixels, et exiger le clic en plein dessus rendrait la fiche
   * inatteignable sur un écran tactile.
   */
  function trafficAt(px, py) {
    let best = null;
    for (const entry of traffic) {
      const [x, y] = toScreen(nearestX(entry.x, view.centerX), entry.y);
      const distance = Math.hypot(px - x, py - y);
      if (distance <= 16 && (!best || distance < best.distance)) {
        best = { entry, distance, x, y };
      }
    }
    return best;
  }

  function drawAircraft() {
    if (!aircraft) return;
    const [x, y] = toScreen(nearestX(aircraft.x, view.centerX), aircraft.y);
    AIRCRAFT_ICON.draw(context, x, y, aircraft.heading, {
      fill: css("--accent"),
      outline: css("--aircraft-outline"),
      // Halo, pour rester repérable même dézoomé.
      halo: true,
    });
  }

  function drawScaleBar() {
    // L'échelle annonce des mètres au sol : Mercator les dilate en 1/cos(φ).
    const pixelsPerMetre = pixelsPerGroundMetre();
    const candidates = [
      10, 25, 50, 100, 250, 500, 1000, 2000, 5000,
      10000, 25000, 50000, 100000, 250000, 500000,
    ];
    const target = 120;
    const metres =
      candidates.find((m) => m * pixelsPerMetre >= target) ||
      candidates[candidates.length - 1];
    const pixels = metres * pixelsPerMetre;
    const x = 18;
    const y = canvas.clientHeight - 22;

    context.save();
    context.strokeStyle = css("--text-dim");
    context.fillStyle = css("--text-dim");
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(x, y - 5);
    context.lineTo(x, y);
    context.lineTo(x + pixels, y);
    context.lineTo(x + pixels, y - 5);
    context.stroke();
    context.font = "500 11px 'Inter', system-ui, sans-serif";
    context.textAlign = "left";
    context.textBaseline = "bottom";
    const label = metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;
    context.fillText(label, x, y - 8);
    context.restore();
  }

  function drawNorth() {
    const x = canvas.clientWidth - 30;
    const y = 30;
    context.save();
    context.translate(x, y);
    context.fillStyle = css("--text-dim");
    context.beginPath();
    context.moveTo(0, -12);
    context.lineTo(5, 6);
    context.lineTo(0, 2);
    context.lineTo(-5, 6);
    context.closePath();
    context.fill();
    context.font = "600 10px 'Inter', system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText("N", 0, 20);
    context.restore();
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  /* ----------------------------------------------------------- interaction */

  function zoomAt(px, py, factor) {
    const [worldX, worldY] = toWorld(px, py);
    view.scale = Math.min(6, Math.max(0.000001, view.scale * factor));
    const [newX, newY] = toWorld(px, py);
    view.centerX += worldX - newX;
    view.centerY += worldY - newY;
    draw();
  }

  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomAt(
      event.clientX - rect.left,
      event.clientY - rect.top,
      event.deltaY < 0 ? 1.15 : 1 / 1.15
    );
  }, { passive: false });

  canvas.addEventListener("pointerdown", (event) => {
    dragging = {
      x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY,
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    view.centerX -= (event.clientX - dragging.x) / view.scale;
    view.centerY += (event.clientY - dragging.y) / view.scale;
    dragging = { x: event.clientX, y: event.clientY };
    if (view.follow) {
      view.follow = false;
      syncFollowButton();
    }
    draw();
  });

  const endDrag = (event) => {
    // Un clic est un appui qui n'a pas bougé : au-delà, c'était un déplacement
    // de la carte, et ouvrir une fiche au relâchement surprendrait.
    if (dragging && event && trafficListener) {
      const moved = Math.hypot(
        event.clientX - dragging.startX, event.clientY - dragging.startY
      );
      if (moved <= 4) {
        const rect = canvas.getBoundingClientRect();
        const hit = trafficAt(event.clientX - rect.left, event.clientY - rect.top);
        selectedTraffic = hit ? hit.entry.callsign : "";
        trafficListener(hit ? hit.entry : null, hit?.x ?? 0, hit?.y ?? 0);
        draw();
      }
    }
    dragging = null;
    canvas.style.cursor = "grab";
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  function syncFollowButton() {
    const button = document.getElementById("map-follow");
    if (button) button.classList.toggle("active", view.follow);
  }

  function syncBasemapAttribution() {
    const attribution = document.getElementById("map-attribution");
    if (!attribution) return;
    const source = BASEMAPS[basemapKey];
    attribution.textContent = source.attribution;
    attribution.href = source.attributionUrl;
  }

  /** Aligne le sélecteur de la barre carte sur le fond réellement affiché. */
  function syncBasemapSelect() {
    const select = document.getElementById("map-basemap-style");
    if (!select) return;
    if (select.value !== basemapKey) select.value = basemapKey;
    select.disabled = !basemapVisible;
  }

  /** Applique un fond connu ; renvoie la clé retenue (repli sur OSM). */
  function applyBasemap(key) {
    const nextBasemap = BASEMAPS[key] ? key : "osm";
    if (nextBasemap !== basemapKey) {
      basemapKey = nextBasemap;
      tileCache.clear();
    }
    syncBasemapAttribution();
    syncBasemapSelect();
    return basemapKey;
  }

  /* --------------------------------------------------------------- public */

  return {
    project,
    setChart(data) {
      chart = prepareChart(data);
      aircraft = null;
      routeSegments = [];
      calculatedPoints = [];
      fmsRoute = [];
      fmsAlternate = [];
      fitPending = true;
      fit(true);
    },
    setAircraft(position) {
      aircraft = position;
      if (position) {
        if (view.follow) {
          view.centerX = nearestX(position.x, view.centerX);
          view.centerY = position.y;
        }
      }
      draw();
    },
    /**
     * Trafic à afficher, en latitude/longitude.
     *
     * La projection est faite à la réception puis à chaque pas de l'estime,
     * jamais à chaque déplacement de la carte.
     *
     * Le service rend le même relevé tant que sa source n'en a pas publié
     * d'autre : un appareil revenu à l'identique garde donc son instant
     * d'observation, sinon chaque interrogation le ramènerait en arrière.
     */
    setTraffic(list) {
      const now = performance.now();
      const wall = Date.now() / 1000;
      const previous = new Map(traffic.map((entry) => [trafficKey(entry), entry]));
      if (trafficPolledAt === null || now - trafficPolledAt > TRAFFIC_POLL_GAP_S * 1000) {
        trafficIntervals = [];
        trafficFeedAt = now;
      } else if ((Array.isArray(list) ? list : []).some((entry) => {
        const known = previous.get(trafficKey(entry));
        return known && (known.baseLatitude !== entry.latitude
          || known.baseLongitude !== entry.longitude);
      })) {
        // La carte interroge toutes les quinze secondes une source qui a son
        // propre pas : le plus long des deux derniers écarts évite un arrêt.
        trafficIntervals = [...trafficIntervals.slice(-1), (now - trafficFeedAt) / 1000];
        trafficFeedAt = now;
      }
      trafficPolledAt = now;
      const intervalS = Math.min(TRAFFIC_EXTRAPOLATION_S, Math.max(0, ...trafficIntervals));
      traffic = (Array.isArray(list) ? list : [])
        .filter((entry) => (
          Number.isFinite(entry?.latitude) && Number.isFinite(entry?.longitude)
        ))
        .map((entry) => {
          const known = previous.get(trafficKey(entry));
          const same = known
            && known.baseLatitude === entry.latitude
            && known.baseLongitude === entry.longitude;
          const stamp = Number(entry.position_timestamp);
          const age = stamp > 0
            ? Math.min(Math.max(0, wall - stamp), TRAFFIC_EXTRAPOLATION_S) : 0;
          const item = {
            ...entry,
            baseLatitude: entry.latitude,
            baseLongitude: entry.longitude,
            observedAt: same ? known.observedAt : now - age * 1000,
            receivedAt: same ? known.receivedAt : now,
            offsetLatitude: same ? known.offsetLatitude : 0,
            offsetLongitude: same ? known.offsetLongitude : 0,
            offsetHeading: same ? known.offsetHeading : 0,
            glide: same && trafficGrounded(entry) ? known.glide : undefined,
            displayHeading: same ? known.displayHeading : undefined,
            placedAt: same ? known.placedAt : undefined,
          };
          if (known && !same && Number.isFinite(known.displayLatitude)) {
            const target = predictTraffic(item, now);
            const dLat = known.displayLatitude - target.latitude;
            const dLon = wrapLongitude(known.displayLongitude - target.longitude);
            const near = Math.abs(dLat) <= TRAFFIC_BLEND_MAX_DEG
              && Math.abs(dLon) <= TRAFFIC_BLEND_MAX_DEG;
            if (near && trafficGrounded(known) && trafficGrounded(item)) {
              const { east, north } = localOffset(
                { latitude: known.baseLatitude, longitude: known.baseLongitude }, entry
              );
              if (Math.hypot(east, north) >= TRAFFIC_GLIDE_MIN_MOVE_M) {
                item.glide = trafficGlide({
                  latitude: known.displayLatitude, longitude: known.displayLongitude,
                  heading: known.displayHeading ?? 0,
                }, entry, now, intervalS);
              } else {
                // Simple bruit de position : le roulage en cours se termine.
                item.glide = known.glide;
              }
            }
            if (item.glide) {
              item.displayHeading = known.displayHeading;
              item.placedAt = known.placedAt ?? now;
            } else if (Math.abs(dLat) <= TRAFFIC_BLEND_MAX_DEG
                && Math.abs(dLon) <= TRAFFIC_BLEND_MAX_DEG) {
              item.offsetLatitude = dLat;
              item.offsetLongitude = dLon;
              // Le cap aussi : sans cela la silhouette pivoterait d'un coup
              // pendant que sa position glisse vers le nouveau relevé.
              item.offsetHeading = Number.isFinite(known.displayHeading)
                ? ((known.displayHeading - target.heading + 540) % 360) - 180 : 0;
            }
          }
          return placeTraffic(item, now);
        });
      if (traffic.length) startTrafficAnimation();
      else stopTrafficAnimation();
      draw();
    },
    clearTraffic() {
      stopTrafficAnimation();
      trafficPolledAt = null;
      traffic = [];
      selectedTraffic = "";
      draw();
    },
    /** Prévenu du clic sur un appareil, ou sur le vide pour refermer. */
    onTrafficSelect(callback) {
      trafficListener = typeof callback === "function" ? callback : null;
    },
    /** Referme la sélection sans passer par le clic. */
    clearTrafficSelection() {
      if (!selectedTraffic) return;
      selectedTraffic = "";
      draw();
    },
    get selectedTraffic() { return selectedTraffic; },
    setTrail(points) {
      trail = Array.isArray(points)
        ? points.map((point) => (
          Number.isFinite(point?.x) && Number.isFinite(point?.y)
            ? [point.x, point.y]
            : null
        ))
        : [];
      draw();
    },
    configure(options = {}) {
      const nextColor = /^#[0-9a-f]{6}$/i.test(options.trailColor || "")
        ? options.trailColor
        : "#22d3ee";
      applyBasemap(options.basemap);
      trailColor = nextColor;
      radarVisible = options.radarVisible !== false;
      weatherStationsVisible = options.weatherStationsVisible !== false;
      for (const [id, visible] of [
        ["map-radar", radarVisible],
        ["map-weather-stations", weatherStationsVisible],
      ]) {
        const button = document.getElementById(id);
        button?.classList.toggle("active", visible);
        button?.setAttribute("aria-pressed", String(visible));
      }
      draw();
    },
    setRoute(points) {
      route = points || [];
      routeSegments = [];
      draw();
    },
    setRouteSegments(segments) {
      routeSegments = (segments || []).filter((segment) => segment.points?.length);
      route = routeSegments.flatMap((segment) => segment.points);
      draw();
    },
    setCalculatedPoints(points) {
      calculatedPoints = (points || []).filter((point) => (
        Number.isFinite(point?.x) && Number.isFinite(point?.y) && point.ident
      ));
      draw();
    },
    setFmsRoute(points) {
      fmsRoute = (points || []).filter((point) => (
        Number.isFinite(point?.x) && Number.isFinite(point?.y)
      ));
      draw();
    },
    setFmsAlternate(points) {
      fmsAlternate = (points || []).filter((point) => (
        Number.isFinite(point?.x) && Number.isFinite(point?.y)
      ));
      draw();
    },
    fitRoute() {
      const visiblePoints = continuous([
        ...route,
        ...trail.filter(Boolean).map(([x, y]) => ({ x, y })),
      ], view.centerX);
      if (visiblePoints.length < 2) return;
      const xs = visiblePoints.map((point) => point.x);
      const ys = visiblePoints.map((point) => point.y);
      const width = Math.max(1000, Math.max(...xs) - Math.min(...xs));
      const height = Math.max(1000, Math.max(...ys) - Math.min(...ys));
      view.centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
      view.centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
      view.scale = Math.min(
        canvas.clientWidth / width,
        canvas.clientHeight / height
      ) * 0.86;
      view.follow = false;
      syncFollowButton();
      draw();
    },
    clearAircraft() {
      aircraft = null;
      draw();
    },
    fit,
    zoomIn: () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.35),
    zoomOut: () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1 / 1.35),
    toggleFollow() {
      view.follow = !view.follow;
      syncFollowButton();
      if (view.follow && aircraft) {
        view.centerX = nearestX(aircraft.x, view.centerX);
        view.centerY = aircraft.y;
      }
      draw();
    },
    toggleBasemap() {
      basemapVisible = !basemapVisible;
      const button = document.getElementById("map-basemap");
      if (button) {
        button.classList.toggle("active", basemapVisible);
        button.setAttribute("aria-pressed", String(basemapVisible));
      }
      syncBasemapSelect();
      draw();
    },
    toggleConstraints() {
      constraintsVisible = !constraintsVisible;
      const button = document.getElementById("map-constraints");
      if (button) {
        button.classList.toggle("active", constraintsVisible);
        button.setAttribute("aria-pressed", String(constraintsVisible));
      }
      draw();
    },
    get constraintsShown() { return constraintsVisible; },
    /** SIGMET reçus du service, en latitude/longitude. */
    setSigmets(list) {
      sigmets = (Array.isArray(list) ? list : []).map((sigmet) => ({
        ...sigmet,
        rings: (sigmet.polygons || [])
          .map((ring) => ring
            .filter((point) => Number.isFinite(point?.[0]) && Number.isFinite(point?.[1]))
            .map(([latitude, longitude]) => project(latitude, longitude)))
          .filter((ring) => ring.length >= 3),
      })).filter((sigmet) => sigmet.rings.length);
      draw();
    },
    toggleSigmets() {
      sigmetsVisible = !sigmetsVisible;
      const button = document.getElementById("map-sigmet");
      if (button) {
        button.classList.toggle("active", sigmetsVisible);
        button.setAttribute("aria-pressed", String(sigmetsVisible));
      }
      draw();
    },
    get sigmetsShown() { return sigmetsVisible; },    /** Change le fond depuis la barre carte ; renvoie la clé appliquée. */
    setRadarFrame(frame) {
      const next = frame?.tile_url ? frame : null;
      if (next?.time !== radarFrame?.time) radarTileCache.clear();
      radarFrame = next;
      draw();
    },
    toggleRadar() {
      radarVisible = !radarVisible;
      const button = document.getElementById("map-radar");
      button?.classList.toggle("active", radarVisible);
      button?.setAttribute("aria-pressed", String(radarVisible));
      draw();
      return radarVisible;
    },
    get radarShown() { return radarVisible; },
    setTurbulence({ profile = [], reports = [] } = {}) {
      const place = (item, lat, lon) => ({ ...item, ...project(lat, lon) });
      turbulenceProfile = (Array.isArray(profile) ? profile : [])
        .filter((point) => Number.isFinite(point?.lat) && Number.isFinite(point?.lon))
        .map((point) => place(point, point.lat, point.lon));
      turbulenceReports = (Array.isArray(reports) ? reports : [])
        .filter((report) => Number.isFinite(report?.latitude) && Number.isFinite(report?.longitude))
        .map((report) => place(report, report.latitude, report.longitude));
      draw();
    },
    toggleTurbulence() {
      turbulenceVisible = !turbulenceVisible;
      try {
        localStorage.setItem("navixav-map-turbulence", turbulenceVisible ? "1" : "0");
      } catch (_error) {
        // Préférence non retenue : la session garde le choix.
      }
      const button = document.getElementById("map-turbulence");
      button?.classList.toggle("active", turbulenceVisible);
      button?.setAttribute("aria-pressed", String(turbulenceVisible));
      draw();
      return turbulenceVisible;
    },
    get turbulenceShown() { return turbulenceVisible; },
    setWeatherStations(list) {
      weatherStations = (Array.isArray(list) ? list : [])
        .filter((station) => (
          Number.isFinite(station?.latitude) && Number.isFinite(station?.longitude)
        ))
        .map((station) => ({
          ...station,
          ...project(station.latitude, station.longitude),
        }));
      draw();
    },
    toggleWeatherStations() {
      weatherStationsVisible = !weatherStationsVisible;
      const button = document.getElementById("map-weather-stations");
      button?.classList.toggle("active", weatherStationsVisible);
      button?.setAttribute("aria-pressed", String(weatherStationsVisible));
      draw();
      return weatherStationsVisible;
    },
    get weatherStationsShown() { return weatherStationsVisible; },
    /** Change le fond depuis la barre carte ; renvoie la clé appliquée. */
    setBasemap(key) {
      const applied = applyBasemap(key);
      draw();
      return applied;
    },
    get basemap() { return basemapKey; },
    get following() { return view.follow; },
    resize,
    hasChart: () => chart !== null,
  };
})();

window.addEventListener("resize", () => MAP.resize());
