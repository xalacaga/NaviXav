# NaviXav

**Sitio web oficial:** [navixav.fr](https://navixav.fr/en)

**Documentación:** [Français](README.fr.md) · [English](README.md) ·
[Deutsch](README.de.md) · Español · [Italiano](README.it.md) ·
[Português](README.pt.md) · [Nederlands](README.nl.md) ·
[Polski](README.pl.md)

NaviXav es una aplicación local de asistencia al vuelo IFR para Microsoft
Flight Simulator. Recupera el último plan de vuelo de SimBrief, completa la
información terminal con los datos del simulador y lo presenta todo en una
interfaz pensada para la preparación del vuelo y la introducción en el MCDU.

La aplicación tiene su propia ventana Windows, renderizada por Microsoft
WebView2 y conectada al servicio local en `127.0.0.1`. Ajustes, datos de
navegación y cachés quedan en el equipo. El navegador del sistema solo se abre
por petición explícita, por ejemplo para SimBrief, autenticación ChartFox,
descargas FSLTL/AIG o apoyo al proyecto.

La ventana es totalmente redimensionable. La interfaz reorganiza sus paneles,
controles, pestañas y la altura del mapa según el espacio disponible, hasta un
tamaño mínimo de 720 × 560 píxeles.

> NaviXav está destinado únicamente a la simulación de vuelo. La información
> mostrada debe contrastarse con las publicaciones oficiales y las
> instrucciones ATC aplicables.

## Funcionalidades

### Plan de vuelo SimBrief

- recuperación automática del último OFP al iniciar;
- compatibilidad con el Pilot ID o el nombre de usuario de SimBrief;
- visualización de la ruta completa, del origen al destino;
- resalte del siguiente punto de ruta según la posición real del avión, con
  atenuación de los puntos ya sobrevolados;
- masas, combustible, tiempo de vuelo, alternativo y datos de despacho;
- información de la aeronave, matrícula y equipamiento declarado.
El banner del vuelo activo muestra el tiempo restante según distancia restante y
velocidad respecto al suelo cuando son utilizables; antes del despegue usa como
recurso el ETE SimBrief. Tras guardar los ajustes, el plan se actualiza en
segundo plano sin mantener abierto el diálogo. Los mandos del panel MSFS
conservan los demás ajustes, incluidos los identificadores SimBrief.


### Plan de vuelo de MSFS (.PLN)

Para los pilotos que no usan SimBrief, NaviXav también lee el plan de vuelo
preparado en el planificador de MSFS. Elige **Plan de vuelo de MSFS (.PLN)**
como origen del plan de vuelo en **Ajustes**:

- el vuelo cargado en MSFS (`CustomFlight.PLN`) se lee automáticamente, al
  iniciar y en cada **Completar el plan**;
- el botón **Abrir un archivo .PLN** de la barra de herramientas permite
  elegir cualquier archivo `.PLN` guardado desde MSFS; se conserva durante la
  sesión;
- aeropuertos, altitud de crucero, puntos de la ruta y aerovías, nombres de
  SID y STAR y pistas previstas se usan exactamente como un OFP de SimBrief:
  mismos procedimientos, mismas cartas, mismo seguimiento;
- un `.PLN` no contiene pesos, combustible, alternativo ni meteorología: la
  sección de dispatch queda vacía y los METAR/TAF se obtienen en directo.

### Meteorología del vuelo

- METAR y TAF esenciales para salida, llegada y alternativo;
- viento y temperatura de crucero procedentes del OFP de SimBrief;
- en modo **METAR en directo**, actualización automática cada cinco minutos
  desde aviationweather.gov y botón de actualización inmediata;
- representación gráfica del tiempo, viento, visibilidad y techo sin cambiar
  automáticamente la pista ni los procedimientos del plan.

### Preparación IFR

NaviXav completa y presenta:

- la pista de salida y la pista de llegada;
- la SID y su transición;
- la STAR y su transición;
- la aproximación y su VIA;
- la frecuencia y el identificador ILS;
- las restricciones de altitud y velocidad;
- la altitud de transición y el nivel de transición;
- la altitud de interceptación de la aproximación;
- la altitud de aproximación frustrada;
- la justificación y el nivel de confianza de cada elección.

Los bloques **Salida · Ruta · Llegada** pueden plegarse para liberar espacio en
la interfaz.

Cada importación SimBrief y recálculo comprueba los enlaces SID–ruta–STAR–aproximación mediante los extremos realmente recorridos de los datos MSFS, aunque el nombre de la transición difiera del punto de enlace. Los enlaces ausentes requieren confirmación; no se elige una transición arbitraria. Las ramas de pista que duplican exactamente el inicio de la STAR ya no crean un regreso a su entrada; se conservan las restricciones distintas. La ruta mantiene los DCT y las aerovías del OFP. Las transiciones elegidas que no figuran en la base se indican como no verificadas.

### Seguimiento del vuelo

La pestaña **Seguimiento del vuelo** utiliza la posición MSFS en tiempo real
para mostrar:

- la fase de vuelo detectada automáticamente;
- la velocidad respecto al suelo (GS) y la velocidad indicada (IAS)
  proporcionadas por MSFS;
- el siguiente punto y su distancia;
- la desviación lateral respecto al segmento activo;
- la distancia restante;
- la siguiente restricción de altitud o velocidad;
- el régimen vertical necesario para alcanzar esa restricción;
- el Top of Descent del perfil de prestaciones del último OFP de SimBrief tras
  validarlo con la ruta activa, con una estimación de 3° como alternativa y
  manteniendo los límites máximos publicados de la STAR y la aproximación;
- la desviación respecto al perfil vertical previsto.

Tras el aterrizaje, el diario local guarda un resumen conciso y una cronología
limitada de eventos: fases del vuelo, pista de despegue y aterrizaje con el
viento observado, y cambios estables del tren, flaps, spoilers, freno de
estacionamiento, luces y modos del piloto automático. Los eventos se almacenan
como datos y se reproducen en el idioma seleccionado en ese momento. Todos los
resúmenes pueden purgarse desde la interfaz y no se envían datos de vuelo a
servicios externos.

En la interfaz guiada, estos valores se presentan como un sinóptico de cabina
con instrumentos equilibrados, estados explícitos e indicadores luminosos. La
interfaz clásica conserva las tarjetas compactas originales.
La página Aircraft usa como identidad principal el título comunicado en directo
por MSFS y se actualiza automáticamente al cargar otro avión. El avión de
SimBrief sigue apareciendo por separado, ya que los pesos y prestaciones del
dispatch pertenecen al OFP importado.
Si un avión de terceros deja `TITLE` vacío, NaviXav utiliza automáticamente su
valor oficial `ATC MODEL`.
Para las luces exteriores, NaviXav también compara las SimVars de cada
interruptor con la máscara oficial `LIGHT STATES` de MSFS. Así, los aviones
complejos que solo publican el estado global ya no dejan todos los indicadores
y alertas apagados por error.
A partir de 50 NM antes del TOD, el sistema normal de alertas pide preparar el
descenso; a 10 NM aparece una alerta TOD inminente independiente que permanece
activa hasta iniciar el descenso.

En **Aircraft**, **Documentación PDF** aparece solo si los manuales Community
corresponden a la aeronave del plan SimBrief, incluso sin conexión a MSFS. El nombre del
perfil puede indicar el proveedor, como Fenix; un perfil genérico ambiguo no selecciona
un proveedor al azar. Solo se muestran los PDF de esa aeronave. El lector sustituye la
información en la página Aircraft; **Volver a Aircraft** la restablece. La búsqueda
muestra extractos con acceso directo a la página. Los PDF escaneados sin texto se pueden
leer, pero no permiten esta búsqueda.

Para flaps, spoilers y freno de estacionamiento, NaviXav compara las SimVars
oficiales de palanca, posición efectiva, superficie e indicador de cabina. La
configuración del avión y los eventos de vuelo siguen actualizándose aunque un
avión de terceros deje congelado uno de los valores estándar de MSFS.
Un adaptador específico para los Fenix A319/A320/A321 lee directamente los tres
mandos de cabina, de modo que los cambios de flaps, aerofrenos y freno de
estacionamiento se notifican incluso con motores y sistemas hidráulicos apagados.

En los Fenix A319/A320/A321, NaviXav lee el modo STD del EFIS del comandante para la visualización y las alertas QNH/STD. Una SimVar genérica MSFS contradictoria ya no sustituye ese modo. Si la lectura Fenix no está disponible o es inválida, el ajuste permanece desconocido y estas alertas no se activan a partir de la presión genérica. Esta lectura no supervisa el lado del copiloto.

En estos Fenix también se leen directamente ambos mandos de antihielo de motor.
Si esa lectura no está disponible, el estado queda desconocido en lugar de
generar una falsa alarma con la SimVar estándar.

En los Fenix A319/A320/A321, la detección STD lee el estado real del barómetro del comandante (B_FCU_EFIS1_BARO_STD), en lugar de la entrada S_FCU_EFIS1_BARO_STD. Una entrada que vuelve a cero ya no provoca una falsa alarma con STD visible. Las lecturas ausentes o inválidas siguen indeterminadas.

La vigilancia ILS usa el receptor asignado por el avión cargado. Los Fenix A319/A320/A321 y FlyByWire A32NX usan NAV3 del comandante; los demás aviones usan el índice NAV1 a NAV4 seleccionado por MSFS. Si el índice o la frecuencia no está disponible, la alerta permanece silenciosa en vez de comparar otro receptor.

En el Fenix A320, NaviXav lee el plan de vuelo activo del FMGC a través de la pasarela local del EFB Fenix (solo lectura: nunca se escribe nada en el avión). En el mapa, la ruta del FMS se dibuja con línea discontinua amarilla solo donde se aparta de la ruta NaviXav — tras un DIRECT TO o una nueva STAR — con los pseudopuntos del perfil ((LIM), (DECEL)) y una entrada en la leyenda; un botón «Alternativo FMGC» muestra el plan alternativo en gris. El T/C y el T/D publicados por el FMGC sustituyen a las estimaciones en el mapa y en el seguimiento del vuelo, cuya fuente pasa a ser «FMGC del avión». En vuelo, la fase del FMGC (ascenso, crucero, descenso, aproximación) sustituye a la deducida de la telemetría. El seguimiento del vuelo gana un valor «Punto activo del FMGC» (punto TO, distancia, fase; naranja cuando el FMGC se dirige a un punto distinto de la ruta NaviXav), la hora de llegada del FMGC y las masas FMS (ZFW y combustible, naranja si el ZFW difiere del OFP), además de dos alertas: el punto de límite de velocidad 250 kt y el punto de deceleración. La ficha MCDU se abre con una «Verificación FMGC» que compara, línea a línea, lo que NaviXav prevé con lo que contiene el FMGC — FROM/TO, alternativo, número de vuelo, nivel de crucero, pistas, SID, ruta, STAR y aproximación reconocidas por sus puntos, ZFW, velocidades de despegue — y termina con un espejo de solo lectura de los MCDU 1 y 2. El libro de vuelo conserva el número de vuelo y la hora de llegada prevista por el FMGC. Sin el Fenix, o si la pasarela desaparece, todo esto simplemente no está y se aplican las estimaciones siguientes. Es una interfaz interna de Fenix, no documentada, que puede cambiar con una actualización.

Otros dos conectores alimentan la misma pantalla, con menos datos. En el **FlyByWire A32NX/A380X**, NaviXav lee las pantallas del MCDU a través de SimBridge, el servicio local opcional de FlyByWire (su canal Remote MCDU), y la fase del FMGC mediante la variable del avión; la ruta permanece en el avión. En el **PMDG 737/777**, NaviXav lee las pantallas del CDU que el SDK de PMDG difunde por SimConnect una vez fijado `EnableCDUBroadcast.0=1` (y `.1` para el copiloto) en el archivo de opciones del avión; no se decodifica nada más del SDK. El CDU PMDG solo aparece tras aceptar en NaviXav el contrato de licencia incluido con el avión; la aceptación puede retirarse en los ajustes. Ambos son de solo lectura: nunca se envía ninguna tecla. El espejo del MCDU indica su origen (Fenix EFB, FlyByWire SimBridge, PMDG SDK); la verificación FMGC y los puntos de perfil necesitan el plan completo y por tanto solo existen con el Fenix. `navixav probe-fms` indica cuál de los tres canales responde en el avión cargado.

El TOD mostrado es una estimación SimBrief o NaviXav, no una lectura del MCDU. El perfil FMS puede situarlo en otro punto con la misma ruta y nivel. Si las restricciones adelantan el punto SimBrief, la fuente pasa a ser una estimación calculada.

El seguimiento y el panel del simulador muestran «Descenso en curso» en lugar del TOD durante el descenso, y después «Aproximación». Los tramos nivelados conservan la indicación si la pérdida de altitud confirma el descenso. El estado procede de la telemetría, no del modo DES del FMS.

### Escala, radio y turbulencia

- **Módulo Escala con GSX Pro** (visible solo si GSX Pro está instalado):
  vista cenital en directo del avión en su puesto con las siluetas de
  plane-watch, la cabina que se llena durante el embarque, bodegas y depósitos
  que se cargan, y pasarela, escaleras, catering, cisterna, cintas de
  equipaje, GPU y tractor que llegan y se van. Cada servicio tiene su barra de
  progreso, la TOBT estimada se compara con la salida del OFP y una hoja de
  carga y centrado final señala cualquier LMC. Los asientos, bodegas y el
  centro de gravedad reales se leen del avión cuando los publica (EFB del
  Fenix, estaciones de carga de MSFS).
- **Radio e interfono sin conexión**: autorización en el puesto, fin del
  embarque anunciado por la cabina, hoja de carga lista, pushback aprobado,
  rodaje por la ruta calculada, alineación y despegue con el viento,
  transferencia a salidas, y a la llegada el puesto asignado y los calzos.
  Todo procede del vuelo cargado; se calla con el tráfico de VATSIM o IVAO.
  No es un servicio de control.
- **Turbulencia**: riesgo de turbulencia en aire claro previsto en la ruta a
  partir de la cizalladura del viento del OFP, y turbulencia notificada por los
  pilotos (PIREP, AIREP) cerca de la ruta, con un aviso informativo cuando está
  por delante a su nivel.
- **Turbulencia sentida**: turbulencia que se siente en MSFS, desactivada por
  defecto. Su intensidad procede de la cizalladura del OFP, de los informes de
  pilotos cercanos, de lo que muestra el simulador (nubes, precipitación,
  cizalladura, viento fuerte a baja altura) y del relieve a barlovento. Cada
  ráfaga eleva o hunde el avión, desde pequeños golpes hasta sacudidas severas,
  con niveles calibrados mediante una medición en vuelo. Un botón de la barra de
  herramientas la activa y la ajusta de 25 a 200 % en vuelo, con sonidos de
  cabina opcionales. Nunca actúa en tierra, aumenta progresivamente entre 200 y
  500 ft sobre el suelo, se detiene al instante si el avión adopta una actitud
  anormal y calla durante la pausa activa de MSFS; la ventana Turbulencia
  muestra el efecto realmente medido en el simulador.

### Cámara cinematográfica (MSFS 2024)

Un botón Cámara, a la izquierda de la barra de herramientas, abre una
realización compacta que filma su avión con la API de cámara de MSFS 2024. Un
realizador automático elige los planos según la fase del vuelo: órbita en el
estacionamiento, un espectador junto a la pista durante la carrera de despegue,
una cámara que espera en el punto de toma previsto en final corta, pasadas y
persecución cerca del suelo, vuelo en formación en ruta y la torre de control
real del aeropuerto de salida o de llegada, que se acerca con el zoom a medida
que el avión se aleja.

Puede fijar uno de los seis planos, pasar al siguiente, mantener el actual,
elegir un ritmo pausado, normal o dinámico, escoger los planos permitidos y
sustituir los cortes secos por travellings alrededor del avión. La sección
Encuadre ajusta en directo la distancia, la altura y el ángulo de cada plano,
con un restablecimiento para uno o para todos. La cámara conserva el campo de
visión de su propia vista de MSFS, de modo que la imagen nunca se deforma, y un
clic devuelve la vista al piloto. Una tableta de la red local también puede
manejar la cámara.

### Ficha MCDU

La pestaña **Ficha MCDU** adapta sus páginas al tipo de avión: MCDU de Airbus,
CDU de Boeing o FMS genérico para otros aparatos. No ofrece valores de
rendimiento de despegue que no puedan automatizarse:

- `FROM/TO`, número de vuelo y alternativo;
- Cost Index y nivel de crucero;
- ZFW, ZFWCG, número de pasajeros, combustible de bloque, rodaje, trayecto y reservas;
- pista, SID, transición y altitud de transición;
- ruta `VIA/TO`;
- STAR, transición, aproximación y VIA;
- QNH, temperatura, viento, frecuencia ILS y rumbo final;
- mínimos RADIO o BARO y RVR.

### Conexión directa con MSFS

NaviXav utiliza SimConnect para:

- detectar la presencia del simulador;
- mostrar un indicador verde o rojo en la barra superior;
- seguir la posición del avión en tiempo real;
- leer la altitud, la altura sobre el suelo, el rumbo, la velocidad respecto al
  suelo y la velocidad vertical;
- distinguir STD del QNH conservado en el altímetro;
- obtener aeropuertos, pistas y sus luces de borde y eje, procedimientos,
  puntos de notificación y radioayudas;
- construir progresivamente una base local en `data/navixav.sqlite`.

El botón **Tráfico** del Mapa o Rodaje controla la visualización y la inyección
en MSFS; está desactivado por defecto. Las fuentes son VATSIM, IVAO, OpenSky
(tráfico ADS-B real) y tráfico estático. Los selectores comparten el ajuste
local; la ventana lee también los cambios del panel MSFS cada tres segundos.

Cambiar un ajuste ajeno al tráfico ya no reinicia la inyección ni los aviones
presentes. Los cambios de fuente, modelos y parámetros del tráfico estático
activo siguen aplicándose. Los módulos comparten una lectura MSFS con marca
temporal durante un máximo de 250 ms; la inyección toma posición y altitud del
jugador del mismo estado. Una lectura caducada o conexión fallida no presenta
una posición antigua como actual.

Los ajustes ofrecen **FSLTL Base Models** o **AIG AI Traffic**, un conjunto cada
vez. Ambas instalaciones se detectan; las rutas FSLTL, AIG y Community pueden
introducirse manualmente. NaviXav lee `aircraft.cfg` y reglas VMR sin instalar
ni modificar las bibliotecas. El botón FSLTL abre la [descarga
FlyByWire](https://flybywiresim.com/downloads/) para instalar **FSLTL Traffic
Base Models**; AIG abre el [sitio oficial](https://www.alpha-india.net/). AI
Manager instala `aig-aitraffic-oci`; se indican los paquetes complementarios
ausentes.

OpenSky busca tráfico real en el radio configurado. El acceso anónimo se actualiza cada cuatro minutos para respetar la cuota pública diaria. Si OpenSky devuelve HTTP 429, NaviXav muestra explícitamente **Cuota diaria de OpenSky agotada** en ambas interfaces y respeta su plazo de reintento en vez de repetir solicitudes continuamente; la animación del tráfico existente continúa hasta que la fuente se recupere. La inyección depende de los modelos
disponibles: FSLTL puede usar uno genérico si el tipo es desconocido; AIG no
ofrece ese recurso. Un avión en el mapa no está necesariamente inyectado.
NaviXav bloquea o detiene su inyección si detecta FSLTL Traffic Injector o AIG
Traffic Controller. Tras cerrar ese inyector, desactivar y reactivar Tráfico; la
reanudación no es automática.

Los ajustes muestran siempre el radio y el número máximo de aviones para todas las fuentes. Los valores predeterminados son **40 NM** y **10 aviones**, ajustables de 1 a 100 NM y de 1 a 200 aviones. Se conservan primero los aviones más cercanos.

El **tráfico estático** solo usa puestos ya presentes en la caché de navegación
MSFS. Requiere un vuelo cargado y datos de estacionamiento; elegir la fuente no
descarga instalaciones ausentes. Se ocupan primero los puestos cercanos. Mapa e
inyección comparten la caché; un resultado vacío se
reintenta tras tres segundos. Los aviones estáticos permanecen aparcados: no
ruedan ni despegan.

Mapa y Rodaje distinguen carga, creaciones confirmadas por MSFS, ausencia de
tráfico inyectable, error y estado antiguo. La información emergente detalla
aviones seleccionados y omitidos. Se confirma la creación del objeto, no su
visibilidad ni una fluidez garantizada. Las creaciones se realizan por lotes; el
catálogo se reutiliza hasta un minuto durante cambios rápidos. Una conexión
SimConnect independiente anima con un objetivo de 30 actualizaciones por
segundo; las posiciones de Rodaje se interpolan. Los registros locales miden
frecuencia y pausas. Desactivar o cerrar libera conexiones y elimina solo
objetos creados por NaviXav.

El seguimiento utiliza marcas temporales individuales válidas de las posiciones OpenSky: recibir una lectura antigua no la convierte en reciente y se ignoran las posiciones recibidas fuera de orden. Sin una marca temporal individual utilizable, NaviXav conserva su estimación local prudente. Las vistas Mapa y Rodaje ocultas suspenden las consultas de tráfico y el dibujo; al mostrarlas se reanudan las consultas y el ajuste de tamaño. El seguimiento del vuelo y la inyección MSFS siguen activos.

Las consultas periódicas de posición, tráfico, controladores VATSIM y estado del simulador evitan solicitudes simultáneas de una misma consulta y descartan respuestas obsoletas tras un cambio de contexto. En Rodaje, un error temporal conserva las últimas posiciones durante un máximo de diez segundos desde la última lectura correcta, con un aviso. Una lectura vacía confirmada o desactivar el tráfico borra las posiciones inmediatamente.

En tierra, un informe de parada cancela la predicción y el suavizado converge hacia la posición de estacionamiento recibida sin conservar inercia. Sin un nuevo informe de movimiento, la predicción se ralentiza y su ventana se limita a cinco segundos; las transiciones siguen siendo graduales. Se filtran las pequeñas variaciones de posición de un avión ya estacionado. Estas reglas usan las posiciones de la fuente, sin detección de edificios.

El panel MSFS muestra ahora Mi vuelo: próximo punto y distancia, tiempo restante, próxima restricción y TOD, sincronizados con la ventana NaviXav y su idioma. Los valores se ocultan tras diez segundos sin actualizarse. El tráfico muestra aviones confirmados, seleccionados y descartados, carga, errores y estados antiguos; el punto verde exige creaciones confirmadas. El botón de retorno abre la ventana con los detalles. Reinstalar el panel 1.2.1 desde Ajustes y reiniciar MSFS para cargar los nuevos archivos.

El panel MSFS 1.2.1 se reconecta automáticamente a NaviXav tras una interrupción o un cambio de puerto. Una conexión no disponible ya no se presenta como una aplicación cerrada. Las solicitudes tienen un tiempo límite real y los errores de visualización no detienen la reconexión. Tras actualizar el panel desde los ajustes, reiniciar MSFS.

**Instalar el panel de MSFS** copia
solo ese paquete en Community; **Quitar** lo elimina. Si las versiones instalada
y suministrada difieren, los ajustes ofrecen reinstalarlo. Los botones
permanecen bloqueados y animados durante la operación. Reiniciar MSFS para
recargarlo si hace falta. El regreso a la ventana funciona en modo ventana o sin
bordes; la pantalla completa exclusiva puede conservar el foco.

El simulador debe estar iniciado con un vuelo cargado para obtener nuevos
datos. La información ya almacenada en caché permanece disponible sin conexión.

Cuando el registro de navegación detallado de SimBrief incluye coordenadas
validadas, NaviXav las usa de inmediato para dibujar la ruta y solo consulta
MSFS Facilities para las posiciones que faltan. Los enlaces de procedimientos
publicados también evitan consultas de posición innecesarias. Así se acelera la
primera carga del plan sin perder las comprobaciones del corredor ni la caché
local de MSFS como alternativa.

### Mapa

El mapa incluye:

- un fondo OpenStreetMap;
- radar de precipitación casi en tiempo real (RainViewer), SIGMET activos y
  barbas de viento METAR de salida y llegada (aviationweather.gov),
  superpuestos directamente en el mapa con controles de capa guardados
  localmente; estas observaciones no reproducen el campo meteorológico de MSFS;
- la ruta SimBrief dibujada con sus puntos;
- colores distintos para la SID, el tramo en ruta, la STAR y la aproximación;
- las pistas y la pista seleccionada;
- la posición y el rumbo del avión;
- una traza del desplazamiento;
- un modo de seguimiento automático;
- el zoom, el desplazamiento y el ajuste al aeródromo o a la ruta.

Las barras de Mapa y Rodaje agrupan los controles de vista, visualización y tráfico. Los botones tienen una altura de 40 píxeles, el zoom permanece agrupado y los controles se adaptan a ventanas compactas. La autorización de rodaje y las acciones de ruta permanecen juntas.

En ventanas amplias, los controles de Mapa y Rodaje permanecen bajo la franja de vuelo al desplazarse, según su altura real. Cambiar de módulo actualiza las medidas antes del desplazamiento. En ventanas compactas, franja y controles se desplazan normalmente.

La animación mantiene su cadencia tras un fotograma tardío sin añadir una espera completa. Los aviones cercanos tienen prioridad a 30 Hz; a más de 10 NM se usan 15 Hz y a más de 40 NM, 5 Hz. Los aviones estacionados y estables no se recalculan cada fotograma. Se suaviza la aceleración, los rumbos siguen el giro más corto y las paradas son inmediatas. Se conservan los límites de predicción en estacionamiento.

### Rodaje en tierra

La pestaña **Rodaje** ofrece un plano de aeródromo independiente del mapa de
vuelo y construido únicamente con las instalaciones nativas de MSFS:

- el lienzo ocupa toda la zona disponible, incluso en ventanas compactas;
- un fondo aeronáutico oscuro con cuadrícula métrica y flecha norte aporta
  escala y orientación sin el ruido de un mapa de carreteras;
- pistas, calles principales, puestos y avión tienen prioridad visual;
- las calles de rodaje con nombre permanecen visibles aunque MSFS las
  clasifique como segmentos genéricos `path`; solo los enlaces secundarios sin
  nombre y los accesos a puestos se ocultan por defecto, y el botón
  **Secundarias** los muestra bajo demanda;
- en salida, si el avión está en tierra a menos de 180 m de un puesto, NaviXav
  propone automáticamente la ruta hasta la pista seleccionada;
- la entrada de salida es la unión accesible para aeronaves más cercana al
  umbral seleccionado, aunque MSFS marque como punto de espera otra más alejada;
- al pulsar otro puesto se sustituye inmediatamente la propuesta; en llegada,
  el puesto de destino sigue siendo una elección manual;
- se muestran la parte recorrida y pendiente, los nombres útiles, puntos de
  espera, próxima maniobra y distancia restante;
- cada cruce de pista confirmado por la red MSFS divide la ruta en un punto de
  espera explícito; la ruta se rechaza si no se puede representar esa instrucción;
- tras una desviación, la ruta se recalcula desde la posición real del avión;
- la velocidad respecto al suelo aparece en directo en el plano, con un aviso
  al acercarse a la velocidad máxima de rodaje y una alarma parpadeante con un
  pitido al superarla; el límite se reduce en los giros, antes de una barra de
  espera y al llegar al puesto, y nunca se aplica en una pista.

Los caminos de estacionamiento de SimConnect solo vinculan los puestos con la
red y nunca pueden convertirse en atajos artificiales a través de las pistas.

### Cartas AIS nacionales oficiales

NaviXav consulta directamente las publicaciones de las autoridades nacionales,
sin pasar por EUROCONTROL/EAD:

- Francia: SIA eAIP (`LF`);
- España y Canarias: AIP de ENAIRE (`LE`, `GC`, `GE`);
- Países Bajos: LVNL eAIP (`EH`);
- Suecia: LFV eAIP (`ES`);
- Bélgica y Luxemburgo: skeyes eAIP (`EB`, `EL`);
- Austria: Austro Control eAIP (`LO`);
- Reino Unido: NATS eAIP (`EG`);
- Estados Unidos y territorios cubiertos: FAA d-TPP.

Para estos aeródromos, NaviXav puede:

- presentar en la pestaña **Cartas oficiales** todos los PDF de la salida y de
  la llegada, clasificados por tipo;
- abrir cada documento dentro de la interfaz o por separado;
- seleccionar por omisión la SID, la STAR o la aproximación correspondiente al
  vuelo actual;
- localizar automáticamente la carta de aproximación correspondiente a la pista
  y al tipo de aproximación elegidos;
- descargar bajo demanda únicamente los PDF consultados;
- conservar la publicación en la caché AIRAC local;
- mostrar la carta oficial en la ficha MCDU;
- extraer los mínimos ILS CAT I del SIA cuando se reconoce el formato;
- proponer la DA, la DH y la RVR antes de su validación.

Los valores extraídos nunca se aplican de forma silenciosa: deben validarse en
la interfaz. El botón **Capa oficial** solo se ofrece para un documento con
georreferenciación validada. Sigue la elección de carta: el PDF de la salida
solo puede superponerse sobre la salida, y el de la llegada sobre la llegada.
Esta regla es idéntica para todas las fuentes.

Un país solo se añade a la lista automática tras validar un acceso directo y
estable a sus PDF oficiales. Por tanto, una fuente ausente nunca se sustituye
en silencio por un agregador de terceros.

ChartFox está disponible como fuente opcional en la misma pestaña **Cartas**.
Vincula tu cuenta de ChartFox/VATSIM desde **Ajustes** y elige ChartFox para el
aeropuerto de salida o llegada. La identificación utiliza el navegador del
sistema y OAuth 2.0 con PKCE; NaviXav nunca solicita credenciales de VATSIM y
protege localmente el token del usuario mediante Windows DPAPI. Los documentos
se cargan bajo demanda, no se guardan en disco, son exclusivamente para
simulación y conservan la atribución «Chart data powered by ChartFox». Las capas
ChartFox permanecen desactivadas hasta que NaviXav obtenga el scope
`charts:geos`.
Cuando una fuente prohíbe la visualización integrada, NaviXav explica la
restricción y ofrece la página ChartFox de la carta en lugar de un visor vacío.
Si un conector nacional cubre el aeropuerto, NaviXav propone primero cambiar la
ficha al catálogo oficial y continuar dentro de la aplicación.

## Requisitos

- Windows 10 o Windows 11 de 64 bits;
- Microsoft WebView2 Runtime, instalado automáticamente por el instalador;
- Microsoft Flight Simulator para los datos y el seguimiento en tiempo real;
- una cuenta SimBrief con un OFP generado, o un plan de vuelo preparado en
  MSFS (`.PLN`);
- una conexión a Internet para SimBrief, el fondo cartográfico y las
  publicaciones AIS nacionales o de la FAA.

El instalador incluye Python, las bibliotecas, pywebview, el conector
SimConnect autónomo de NaviXav y el bootstrapper de Microsoft WebView2 firmado.
Ninguna de estas herramientas debe instalarse por separado. MSFS no es
obligatorio para consultar los datos ya guardados.

NaviXav nunca instala ni reinstala SimConnect en Windows. La aplicación
incorpora una copia privada de la DLL moderna en su propia carpeta. Si el
equipo ya dispone de SimConnect, su instalación, su versión y sus ajustes no se
sustituyen ni se modifican. Esta DLL privada dialoga con el servicio SimConnect
de MSFS: solo el simulador debe estar instalado e iniciado para recibir los
datos en directo.

### Idiomas de la interfaz

El idioma se elige en **Ajustes**, se aplica de inmediato y queda memorizado en
el ordenador. NaviXav ofrece las interfaces en francés, inglés, alemán,
español, italiano, portugués, neerlandés y polaco. Las abreviaturas
aeronáuticas, los identificadores de procedimientos, los METAR y los valores
MCDU se mantienen deliberadamente en su notación internacional.

## Instalación rápida en Windows

1. Descargar el archivo `NaviXav-Setup-<versión>.exe` de la última
   [Release de GitHub](https://github.com/xalacaga/NaviXav/releases/latest).
2. Ejecutar el instalador.
3. Revisar la página de comprobación de requisitos.
4. Mantener o cambiar la carpeta propuesta y hacer clic en **Instalar**.
5. Iniciar NaviXav desde el menú Inicio o el acceso directo opcional del
   escritorio.

El instalador comprueba Microsoft WebView2 y lo instala automáticamente si
falta. La instalación se realiza para el usuario actual y normalmente no
requiere derechos de administrador.

También está disponible un archivo portable: extraer
`NaviXav-<versión>-windows-x64-portable.zip` y ejecutar `NaviXav.exe`. En un
equipo sin WebView2, utilizar primero el instalador completo.

El instalador ofrece además, como opción, una **voz ATC natural** (unos
170 MB): un motor de síntesis de voz sin conexión (Kokoro, con eSpeak NG
distribuido como programa independiente bajo su licencia GPL) que dice los
mensajes de radio e interfono en frases enteras. Las instalaciones existentes
pueden descargarla desde **Ajustes > Audio de cabina**; la versión portátil usa
el archivo independiente `NaviXav-<version>-voice-engine.zip`, descomprimido
junto a `NaviXav.exe`. Sin ella, la torre usa frases grabadas.

### Desde el código fuente

```powershell
git clone https://github.com/xalacaga/NaviXav.git
cd NaviXav
.\NaviXav.bat
```

En el primer inicio, el script:

1. busca Python;
2. crea el entorno virtual `.venv`;
3. instala NaviXav y sus dependencias;
4. inicia el servicio local privado;
5. abre la interfaz en la ventana de NaviXav.

Los inicios siguientes reutilizan el entorno ya instalado.

### Construir una distribución

Desde PowerShell, en la carpeta del proyecto:

```powershell
.\scripts\build_windows.ps1
```

El script:

1. comprueba Windows de 64 bits, Python y el SDK de SimConnect de MSFS 2024;
2. instala las herramientas de construcción que falten;
3. descarga el bootstrapper oficial de WebView2 y verifica su firma de
   Microsoft;
4. ejecuta las pruebas excluyendo la integración MSFS en directo;
5. genera el instalador, el archivo portable y sus sumas SHA-256 en `release\`.

El SDK de SimConnect de MSFS 2024 mencionado en el paso 1 solo concierne al
equipo que construye NaviXav. Su DLL actual se incluye de forma privada con
NaviXav y no se instala ni registra en los equipos de los usuarios. Se rechaza
una DLL antigua de MSFS 2020.

### Archivos de distribución

Tras una construcción correcta:

| Archivo | Uso |
|---|---|
| `release\NaviXav-Setup-<versión>.exe` | instalador de Windows recomendado |
| `release\NaviXav-<versión>-windows-x64-portable.zip` | versión portable |
| `release\*.sha256` | huellas de control de los archivos distribuidos |

La carpeta `release\` está deliberadamente excluida de Git. Los ejecutables son
artefactos de construcción que deben publicarse en una Release de GitHub, no
fuentes que deban versionarse.

## Instalación manual

Desde PowerShell, en la carpeta del proyecto:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m navixav.desktop
```

Este comando abre la ventana de NaviXav. Para un diagnóstico del servicio local
sin ventana:

```powershell
.\.venv\Scripts\python.exe -m navixav.desktop --no-open
```

El servicio queda entonces accesible únicamente en `http://127.0.0.1:8765`.

## Configuración

La configuración habitual se realiza desde el botón **Ajustes** de la interfaz.

### Origen del plan de vuelo

**Origen del plan de vuelo** elige de dónde viene el plan:

- **SimBrief**: el último OFP de la cuenta indicada abajo (por defecto);
- **Plan de vuelo de MSFS (.PLN)**: el vuelo cargado en MSFS, o un archivo
  `.PLN` abierto desde la barra de herramientas. Los identificadores de
  SimBrief dejan de ser necesarios y la meteorología se toma siempre en
  directo.

### Cuenta SimBrief

Rellenar uno de los dos campos:

- **Pilot ID de SimBrief**: identificador numérico que aparece en los ajustes
  de la cuenta SimBrief;
- **Nombre de usuario de SimBrief**: alias de la cuenta.

Se recomienda el Pilot ID. Tras guardar, NaviXav recupera de inmediato el
último OFP disponible. En cada nuevo inicio, ese último plan se carga
automáticamente.

### Ajustes disponibles

Al guardar los ajustes, el botón muestra un indicador animado y «Guardando…». Permanece desactivado hasta finalizar para evitar envíos duplicados y vuelve a estar disponible incluso tras un error. La animación respeta la preferencia de movimiento reducido.

La interfaz permite configurar además:

- la fuente METAR;
- el orden de preferencia de las aproximaciones;
- la componente máxima de viento en cola;
- la componente máxima de viento cruzado;
- la longitud mínima de pista;
- la apariencia de la interfaz: automática, clara u oscura;
- la organización de la interfaz: guiada por el vuelo, con una franja contextual
  adaptada a la fase y cartas de salida/llegada/aproximación preparadas, o
  clásica para recuperar al instante la presentación anterior sin reiniciar;
- la carpeta Community de MSFS utilizada para inventariar los procedimientos por aeronave;
- la velocidad máxima de rodaje, el límite más bajo aplicado en los giros y la
  alarma sonora de velocidad de rodaje;
- la capacidad RNP de la aeronave.

En la versión instalada, los valores se conservan en
`%LOCALAPPDATA%\NaviXav\user_settings.json`.

### Procedimientos por aeronave

El módulo **Procedimientos** asocia la aeronave cargada en MSFS con la base local
de NaviXav. Presenta los procedimientos normales por fase de vuelo, su progreso
y los elementos confirmados automáticamente por SimConnect. La nota de la fuente
sigue el idioma elegido. La cobertura se consulta en la sección contraída
**Procedimientos por aeronave** de los ajustes.

## Primer uso

1. Generar un plan de vuelo en SimBrief.
2. Iniciar Microsoft Flight Simulator y cargar un vuelo.
3. Iniciar NaviXav desde el menú Inicio, o con `NaviXav.bat` en modo
   desarrollo.
4. Abrir **Ajustes** y guardar el Pilot ID de SimBrief.
5. Esperar la carga automática del último OFP.
6. Comprobar el indicador **MSFS conectado** arriba a la derecha.
7. Revisar las elecciones de pista, SID, STAR y aproximación.
8. Consultar las restricciones y la carta oficial.
9. Validar los mínimos antes de copiarlos en el MCDU.

El botón **Completar el plan** permite recuperar de nuevo el último OFP tras
generar o modificar un vuelo en SimBrief.

## Uso del mapa

- **Fondo del mapa**: muestra u oculta OpenStreetMap.
- **Rodaje**: abre el plano de suelo dedicado; **Secundarias** muestra u oculta
  los accesos y calles de menor prioridad.
- **Capa oficial**: aparece únicamente para la carta georreferenciada del
  aeródromo mostrado y ajusta su opacidad.
- **Ruta completa**: encuadra toda la ruta del vuelo.
- **Seguir**: mantiene el avión centrado.
- **Ajustar**: encuadra el aeropuerto seleccionado.
- **+ / −**: modifica el nivel de zoom.
- **Rueda**: amplía bajo el puntero.
- **Arrastrar**: desplaza el mapa.

Los botones de aeropuerto permiten pasar rápidamente del aeródromo de salida al
de llegada.

## Ventana y visualización adaptable

### Acceso desde teléfono y tableta en la red local

Activa **Acceso para teléfono y tableta** en **Ajustes**, guarda y reinicia
NaviXav. Abre la dirección protegida mostrada en el PC desde un dispositivo
conectado al mismo Wi-Fi. La interfaz móvil ofrece seguimiento en tiempo real,
mapa, restricciones, datos del MCDU, del avión y cartas oficiales, y, cuando el
avión publica su FMS, la verificación FMGC, el espejo del MCDU de solo lectura
(una segunda pantalla para el MCDU en una tableta), la ruta FMGC en el mapa y el
plan alternativo. Los ajustes, el cierre y las actualizaciones quedan reservados
al PC. Si Windows lo solicita,
autoriza NaviXav solo en redes privadas.

En pantallas remotas de menos de 760 px, el estado de conexión con MSFS se
reduce a su punto de color para que `MSFS connected` no desborde la barra de
herramientas. La etiqueta traducida sigue disponible para las tecnologías de
asistencia. La barra móvil también ofrece su propio selector de idioma sin
exponer los ajustes reservados al PC.

NaviXav adapta automáticamente su interfaz al redimensionar:

- por encima de 1100 px, la navegación entre módulos pasa a una barra flotante
  compacta en la parte superior izquierda, con un indicador activo claro; la entrada breve
  **Plan de vuelo** abre Salida, Ruta y Llegada como un módulo exclusivo normal,
  sin control para contraer, está seleccionada por defecto y cada opción lleva directamente a su contenido.
  El área principal usa todo el ancho restante y un PDF oficial abierto ocupa
  toda la cuadrícula. Las ventanas más estrechas conservan el selector
  horizontal y los móviles su panel lateral accesible. Cuando una alerta global
  añade una segunda fila al encabezado, la barra de escritorio baja
  automáticamente y vuelve a subir al desaparecer la alerta;
- por encima de 1100 px, las tarjetas Salida, Ruta y Llegada pueden mostrarse
  una junto a otra;
- por debajo de 1100 px, estas tarjetas pasan a una sola columna;
- por debajo de 980 px, la barra de herramientas y los controles del mapa
  ocupan todo el ancho disponible;
- por debajo de 760 px, las pestañas se vuelven desplazables, los botones se
  redistribuyen y las tablas siguen consultándose en horizontal;
- por debajo de 520 px, las estadísticas y los paneles complejos pasan a
  columna.

El mapa detecta cada cambio de tamaño de la ventana y recalcula su lienzo de
inmediato. El tamaño mínimo de la ventana nativa es de 720 × 560 píxeles.

## Cierre de la aplicación

Utilizar el botón **Salir** de la barra superior. NaviXav detiene el servidor
correctamente, cierra la ventana y la conexión SimConnect, y libera el puerto
`8765`. Cerrar directamente la ventana produce el mismo resultado.

En modo de diagnóstico `--no-open`, la combinación `Ctrl+C` en la consola
también realiza un cierre normal.

## Opciones de inicio

El lanzador de Windows acepta las siguientes opciones:

```powershell
.\NaviXav.bat --port 9000
.\NaviXav.bat --no-open
```

- `--port` cambia el puerto local;
- `--no-open` inicia únicamente el servicio local, para diagnóstico.

La dirección de escucha permanece deliberadamente fijada en `127.0.0.1`.

## Comandos complementarios

NaviXav también puede utilizarse desde PowerShell:

```powershell
# Mostrar el último plan de SimBrief
.\.venv\Scripts\navixav.exe plan

# Generar una ficha MCDU en texto
.\.venv\Scripts\navixav.exe plan --mcdu

# Producir una salida JSON
.\.venv\Scripts\navixav.exe plan --json

# Importar aeropuertos desde MSFS
.\.venv\Scripts\navixav.exe import LFBO LFPO

# Examinar la base local
.\.venv\Scripts\navixav.exe navdata

# Mostrar la información de un aeropuerto
.\.venv\Scripts\navixav.exe airport LFBO --runway 32R
```

## Datos locales

NaviXav utiliza las siguientes ubicaciones:

| Ubicación | Contenido |
|---|---|
| `%LOCALAPPDATA%\NaviXav\user_settings.json` | configuración de la versión instalada |
| `%LOCALAPPDATA%\NaviXav\navixav.sqlite` | base de navegación construida desde MSFS |
| `%LOCALAPPDATA%\NaviXav\cache\` | cartas AIS nacionales y de la FAA en caché |
| `%LOCALAPPDATA%\NaviXav\webview\` | almacenamiento local de la ventana WebView2 |
| `%LOCALAPPDATA%\NaviXav\logs\navixav.log` | registro de la versión instalada |
| `data\` y `.venv\` | datos y entorno del modo desarrollo |

Estos datos locales, los secretos y las cachés no están destinados a
versionarse.

El registro anota los inicios y cierres, los errores, las llamadas API lentas,
los tiempos de recuperación de SimBrief, los tiempos de completado MSFS y los
llenados de caché. No anota ni el Pilot ID, ni el nombre de usuario, ni la ruta
completa. Su tamaño está limitado a 2 MB, conservando cinco versiones
anteriores (`navixav.log.1` a `navixav.log.5`).

En el primer acceso a un aeródromo o a un procedimiento, la interfaz advierte
de que la caché MSFS se está llenando y de que la operación puede durar varias
decenas de segundos. Los accesos siguientes reutilizan los datos locales.

## Versionado con Git

El repositorio fuente está previsto para alojarse en:
`https://github.com/xalacaga/NaviXav.git`.

El archivo `.gitignore` excluye en particular:

- `.env`, los ajustes de usuario y las bases locales;
- `.claude/`, `CLAUDE.md`, `.codex/`, `AGENTS.md` y `CODEX.md`;
- los datos de Graphify y `graphify-out/`;
- los entornos Python, las cachés de pruebas y las salidas de construcción;
- `dist\`, `build\` y `release\`.

Las memorias de Claude/Codex pueden mantenerse localmente sin publicarse en el
repositorio Git.

### Actualizaciones automáticas

Al iniciarse, NaviXav consulta únicamente la última Release pública del
repositorio `xalacaga/NaviXav`. Si su versión es superior a la instalada,
aparece un botón **Actualización** en la barra superior. La instalación solo
comienza tras la confirmación del usuario.

El instalador se descarga en `%LOCALAPPDATA%\NaviXav\updates\` y después se
compara su huella SHA-256 con la publicada por GitHub. Si la huella falta o
difiere, el archivo se elimina y nunca se ejecuta. Una avería de GitHub o de
Internet no bloquea ni el inicio ni las funciones de vuelo.
Antes de la instalación, un asistente independiente de Windows espera al cierre
completo del proceso NaviXav. Después actualiza la carpeta realmente utilizada,
reinicia la aplicación y conserva un archivo `.install.log` junto al instalador
descargado.

En ese primer reinicio, el **Historial de versiones** se abre automáticamente
una sola vez para mostrar los cambios; después sigue accesible desde la
interfaz.

El repositorio es público en lectura. Un usuario puede consultar el código y
descargar las Releases sin cuenta de GitHub, pero solo los colaboradores
autorizados pueden escribir en el repositorio.

### Versión y notas de Release

La versión sigue el formato semántico `MAYOR.MENOR.CORRECCIÓN`. Los mensajes de
commit convencionales determinan automáticamente el siguiente nivel:

- `feat:` produce normalmente una versión menor;
- `fix:` produce una versión de corrección;
- `BREAKING CHANGE` o `!:` produce una versión mayor;
- los demás cambios producen una versión de corrección.

Preparar localmente la versión y sus notas:

```powershell
.\scripts\prepare_release.ps1 -Bump auto
```

Publicar el instalador, el archivo portable, sus huellas y las notas en una
Release de GitHub:

```powershell
.\scripts\publish_release.ps1 -Bump auto
```

El segundo script exige un repositorio limpio y GitHub CLI autenticado. Ejecuta
las pruebas, construye los entregables, crea el commit y la etiqueta de
versión, envía `main` y la etiqueta, y luego crea la Release de GitHub.
`CHANGELOG.md` conserva el historial y `RELEASE_NOTES.md` contiene las notas de
la versión actual.

## Resolución de problemas

### El puerto 8765 ya está en uso

Probablemente sigue abierta una instancia de NaviXav. Cerrar su ventana o hacer
clic en **Salir** en la interfaz. El ejecutable detecta una instancia
existente; si otra aplicación ocupa el 8765, elige automáticamente un puerto
libre entre 8766 y 8775.

Para identificar el proceso:

```powershell
Get-NetTCPConnection -LocalPort 8765 -State Listen
```

También es posible iniciar la aplicación en otro puerto:

```powershell
.\NaviXav.bat --port 9000
```

### La ventana de NaviXav no se abre

- volver a ejecutar el instalador completo para que compruebe WebView2;
- comprobar que Windows y Microsoft Edge WebView2 Runtime están actualizados;
- consultar `%LOCALAPPDATA%\NaviXav\logs\navixav.log`;
- comprobar que un antivirus no bloquea `NaviXav.exe` ni los procesos
  `msedgewebview2.exe`.

El archivo portable no puede instalar WebView2 por sí mismo. En un equipo que
no posea este componente, utilizar `NaviXav-Setup-<versión>.exe`.

### El indicador MSFS permanece rojo

- comprobar que el simulador está iniciado;
- cargar completamente un vuelo;
- esperar unos segundos y hacer clic en el indicador;
- volver a ejecutar el instalador si la copia privada de `SimConnect.dll`
  entregada con NaviXav ha sido eliminada o puesta en cuarentena por un
  antivirus.

### No se carga ningún plan de SimBrief

- comprobar el Pilot ID o el nombre de usuario en **Ajustes**;
- generar un OFP en SimBrief antes de reintentar la recuperación;
- comprobar la conexión a Internet.

### No se carga ningún plan de MSFS

- cargar un vuelo desde el planificador de MSFS, para que exista
  `CustomFlight.PLN`;
- o abrir un archivo `.PLN` guardado desde MSFS con el botón de la barra de
  herramientas;
- comprobar que el archivo nombra a la vez un aeropuerto de salida y uno de
  destino.

### Una carta oficial no está disponible

- comprobar que el prefijo OACI está cubierto por SIA, ENAIRE, LVNL, LFV,
  skeyes, Austro Control, NATS o FAA;
- comprobar la conexión a Internet;
- confirmar que se han determinado la pista y la aproximación;
- utilizar la introducción manual de los mínimos si la extracción no está
  disponible.

## Limitaciones actuales

- el procedimiento realmente autorizado puede diferir del plan según el ATIS,
  la meteorología y las instrucciones ATC;
- los mínimos dependen de la categoría del avión, de su equipamiento y de las
  condiciones operativas;
- la extracción automática de los mínimos se limita a los formatos SIA
  reconocidos;
- un PDF sin georreferenciación validada sigue siendo consultable, pero no
  puede utilizarse como capa;
- los nuevos datos MSFS requieren que el simulador esté accesible.

Confirmar siempre la información importante antes de introducirla en el
simulador.

## Arquitectura y confidencialidad

- `navixav/desktop.py` gestiona la ventana nativa y el ciclo de vida del
  proceso;
- `navixav/web/app.py` proporciona la API FastAPI vinculada únicamente a
  `127.0.0.1`;
- `navixav/web/static/` contiene la interfaz adaptable HTML/CSS/JavaScript;
- `navixav/planner/` completa el plan IFR;
- `navixav/navdata/` construye y consulta la base procedente de MSFS;
- `navixav/live/` asegura el seguimiento SimConnect;
- `navixav/sia.py`, `navixav/faa.py` y `navixav/national_aip.py` gestionan las
  publicaciones oficiales.

El servicio local nunca escucha en la red exterior. El Pilot ID de SimBrief,
las preferencias, los resúmenes de vuelo y los PDF en caché permanecen en el
equipo. Solo salen del ordenador las peticiones necesarias para SimBrief,
OpenStreetMap, la meteorología y las publicaciones AIS oficiales.

## Licencia

El código fuente actual de NaviXav se ofrece bajo la
[licencia PolyForm Noncommercial 1.0.0](LICENSE). Es una licencia
**source available**, no una licencia de código abierto.

Copyright 2026 Xavier BEGUE (xalacaga)

La licencia permite usar, modificar y redistribuir el código para los fines no
comerciales que define. Todo uso comercial requiere una licencia escrita
independiente del titular de los derechos. Esto incluye integrar todo o parte
del código actual en una aplicación de pago o que genere ingresos, vender una
versión modificada o redistribuirla comercialmente.

Consulta [Licencias comerciales](COMMERCIAL_LICENSE.md) para conocer el
alcance y los datos de contacto. Las contribuciones de código requieren un
acuerdo previo porque NaviXav combina licencias no comerciales y comerciales;
consulta [Contribuir](CONTRIBUTING.md).

Las versiones Git etiquetadas v1.4.12 y anteriores se publicaron por separado
bajo Apache 2.0; los derechos ya concedidos siguen vigentes. Los componentes de
terceros, datos de navegación, cartas oficiales y fondos cartográficos
conservan sus propias condiciones, detalladas en [NOTICE](NOTICE) y
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

## Pruebas

El perfil reproducible utilizado para construir la distribución es:

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not live_msfs"
```

Las pruebas marcadas `live_msfs` consultan un simulador realmente iniciado y
por tanto no forman parte del control automático del instalador.

## Agradecimientos

NaviXav crece con lo que comunica quien lo usa. Gracias a
[Cojarop](https://flightsim.to/profile/Cojarop) por proponer las
restricciones de altitud y velocidad en el mapa, así como el rodaje
dictado por el controlador.
