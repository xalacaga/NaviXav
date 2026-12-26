# NaviXav 2.6.0

Publicado el 2026-12-26.

## Novedades

- Contrato de licencia de PMDG: NaviXav muestra ahora el contrato incluido con su avión PMDG y solo muestra el CDU PMDG en la ficha MCDU tras su aceptación, que puede retirarse en los ajustes.

## Correcciones

- El módulo Escala muestra ahora el avión realmente cargado en MSFS, aunque el plan de vuelo de SimBrief se haya preparado para otro tipo.
- La ficha MCDU presenta ahora el sistema del avión realmente cargado en MSFS, CDU Boeing incluido, en lugar del tipo del plan de vuelo de SimBrief, y sigue un cambio de avión.
- La alerta «Reglaje estándar no seleccionado» ya no se activa en aviones como el PMDG 737 cuyo altímetro está en STD 1013 hPa sin comunicar el modo STD a MSFS.
- METAR en directo: con este ajuste, las pistas en servicio se eligen ahora según la observación actual y no según la del plan de vuelo SimBrief, más antigua.
- Cuando un METAR no indica el viento (/////KT), el viento de su tendencia TEMPO o BECMG ya no se toma por el viento actual.
- Seguridad: un sitio web abierto en su navegador ya no puede enviar órdenes a NaviXav ni leer sus ajustes.
- Un solo valor no válido en el archivo de ajustes ya no borra toda la configuración, cuenta SimBrief incluida; un archivo dañado se aparta en lugar de sobrescribirse.
- NaviXav ya no escribe en su base de navegación cada tres segundos mientras está en marcha.
- Acceso desde teléfono y tableta: los dispositivos de la red local solo pueden usar una lista precisa de funciones; todo lo demás queda reservado al PC.
- Tráfico inyectado: los aviones en rodaje avanzan ahora de forma continua entre dos informes de posición, en lugar de detenerse y luego dar un salto.
- Mapa: los aviones en rodaje avanzan ahora de forma continua entre dos informes de posición, en lugar de quedarse inmóviles y luego saltar, y los de VATSIM ya no derivan más allá de su posición publicada.
- Guía de uso: los ajustes de turbulencia, ausentes hasta ahora, ya están descritos.

El instalador se verifica con su suma de comprobación SHA-256 antes de cualquier actualización automática.
