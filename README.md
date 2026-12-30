# VELTRIX AI — paquete inicial 1.0.0

Aplicación web progresiva (PWA) para análisis técnico de mercados y seguimiento verificable de predicciones de la siguiente vela. Diseñada para GitHub Pages, Android y PC.

## Contenido

- `index.html`: interfaz.
- `styles.css`: diseño adaptable.
- `src/indicators.js`: indicadores y motor de consenso técnico inicial.
- `src/storage.js`: persistencia local.
- `src/main.js`: datos Twelve Data, cola de análisis, radar, estadísticas y PWA.
- `manifest.webmanifest`, `sw.js`, `assets/icon.svg`: instalación y caché.
- `version.json`: versión publicada.

## Publicación en GitHub Pages

1. Descomprime el ZIP.
2. Sube **el contenido** de la carpeta `veltrix-ai` a la raíz del repositorio.
3. En GitHub, entra a Settings → Pages.
4. Selecciona Deploy from a branch, rama `main` y carpeta `/ (root)`.
5. Abre la URL de GitHub Pages en el navegador.

No abras `index.html` como archivo local: los módulos ES y el Service Worker requieren servir la app por HTTP/HTTPS.

## Twelve Data

1. Obtén una API Key desde Twelve Data.
2. Abre VELTRIX AI y baja a Conexión Twelve Data.
3. Introduce la clave y pulsa Guardar y probar.
4. La clave se almacena en `localStorage` de ese navegador.

**Seguridad:** una aplicación estática de GitHub Pages no puede ocultar una API Key usada desde el navegador. La clave puede verse en herramientas de desarrollo y en solicitudes de red. Para producción, utiliza un backend/proxy privado con control de acceso. No publiques la clave en el repositorio.

## Reglas de análisis implementadas

- Al pulsar análisis manual, la solicitud queda en espera hasta que el proveedor entregue una vela cuyo intervalo ya haya terminado.
- El modo automático espera el primer cierre posterior a su activación y luego vuelve a analizar en cada cierre nuevo detectado.
- La predicción queda guardada con el cierre de referencia y se compara con la vela objetivo cuando el proveedor la entrega como cerrada.
- El radar recorre una cesta inicial de seis pares Forex y se actualiza cada 60 segundos.
- Cambiar activo/temporalidad cambia el contexto visible; los registros guardados conservan activo y temporalidad originales.
- Reiniciar estadísticas elimina el historial evaluado, pero conserva predicciones pendientes.
- La API Key se puede reemplazar o eliminar.
- La sección de gestión permite instalar, comprobar versión y consultar instrucciones de desinstalación.

## Limitaciones importantes de esta versión inicial

1. **No garantiza predicciones.** El motor es una combinación técnica heurística; no es un modelo de IA entrenado ni una estrategia validada con rentabilidad demostrada. El índice de consenso no es una probabilidad calibrada.
2. **Disponibilidad de datos:** símbolos, intervalos, límites y retraso dependen de tu plan Twelve Data. El radar hace varias solicitudes por ciclo y puede agotar rápidamente límites gratuitos. Si ocurre, reduce la cesta o aumenta el intervalo.
3. **Velas en formación:** esta versión obtiene series por REST y deduce cierres usando el timestamp de apertura y la duración de la temporalidad. La disponibilidad de la vela más reciente y la latencia dependen del proveedor. Para sincronización de nivel de ejecución se requiere validar el feed y su zona horaria; no se debe asumir que REST entrega ticks en tiempo real.
4. **Mercado abierto/OTC:** Forex muestra un horario orientativo UTC. Para acciones/ETF se indica que debe verificarse con la bolsa. OTC se marca como no confirmado; Twelve Data no demuestra por sí solo la condición OTC de un bróker.
5. **Multi-temporalidad:** la primera versión usa el intervalo seleccionado y no descarga todas las temporalidades superiores en paralelo. Esto evita multiplicar llamadas API y mantiene la cuota controlada.
6. **Estadística:** acierto/fallo se compara por dirección del cierre de la vela objetivo respecto al cierre de referencia. Doji usa un umbral heurístico del 10% del rango de esa vela. Los resultados de `ESPERAR` se registran aparte y no entran en la tasa direccional.
7. **Persistencia:** el almacenamiento local es propio del navegador/dispositivo. Borrar datos del navegador puede eliminar la información. No existe sincronización entre dispositivos.
8. **Versión:** publicar una nueva versión requiere actualizar `version.json` y subir los archivos. El botón comprueba ese archivo y solicita recarga.

## Pruebas recomendadas

- Primero probar con una cuenta/demo y sin ejecutar operaciones.
- Verificar que el proveedor devuelve timestamps UTC y que la primera predicción se produce después de un cierre nuevo.
- Comprobar resultados con un conjunto amplio de datos y registrar fallos de red.
- No usar dinero real basándose en las señales.
