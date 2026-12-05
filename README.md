# Cuadros estadísticos - U.E. "Oscar Alfaro"

Angular 19 + TypeScript + Bootstrap + Firebase (Firestore).

## Deploy en GitHub Pages

- **Repositorio:** https://github.com/Daniel-494847/Estadistica-Oscar-Alfaro
- **URL publicada:** https://daniel-494847.github.io/Estadistica-Oscar-Alfaro/
- **Fuente de Pages:** rama `gh-pages`, carpeta `/ (root)` (ya configurada).

Cada vez que haya cambios, publica así:

```powershell
# 1) Compilar con la ruta base del proyecto (importante)
npm ci
npm run build -- --base-href /Estadistica-Oscar-Alfaro/

# 2) Subir el código fuente a main
git add .
git commit -m "Actualiza la app"
git push 2026 main

# 3) Publicar el build en gh-pages
$dir = 'C:\Users\EQUIPO\AppData\Local\Temp\opencode\ghpages-estadistica'
if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
git worktree prune
git worktree add -B gh-pages $dir
Get-ChildItem $dir -Force | Where-Object { $_.Name -ne '.git' } | Remove-Item -Recurse -Force
Copy-Item 'dist\cuadros\browser\*' $dir -Recurse -Force
New-Item (Join-Path $dir '.nojekyll') -ItemType File -Force | Out-Null
Push-Location $dir
git add -A
git commit -m "Deploy Angular app a GitHub Pages"
git push 2026 gh-pages --force
Pop-Location
git worktree remove $dir --force
git worktree prune
```

Si alguna vez se pierde la configuración, en GitHub entra a **Settings → Pages → Build and deployment** y elige **Deploy from a branch → gh-pages / (root)**. Espera 1–2 minutos y abre la URL publicada.

La imagen que se muestra al compartir el enlace es `src/iconolink.png` (180×180), usada también como icono de pestaña y `apple-touch-icon`; `src/icono.webp` es la imagen del encabezado de los cuadros. Los metadatos `og:*` / `twitter:*` están en `src/index.html`.

## Estado

- Proyecto Firebase configurado: `estadisticas-3b3c2`.
- Reglas e índices de Firestore desplegados (`firebase.json`, `firestore.rules`, `firestore.indexes.json`).
- Toda la información vive bajo `reportes-academicos/<unidad>` (`cuadros` para la U.E. Oscar Alfaro o `cuadros_<slug>` para las nuevas):
  ```
  reportes-academicos/<unidad>/
  ├── cuadros-trimestrales/     temas_1..3
  ├── consolidado-anual/        gestion-<año>
  ├── promedios-por-area/       promedio_1..3
  ├── promovidos-retenidos/     promret_1..3
  ├── estadisticas/             resumen
  ├── graficos/                 series
  └── exportaciones/
      ├── pdf/
      ├── excel/
      └── word/
  ```
  Las preferencias (bloqueos, trimestre, áreas, nombre y escudo) son campos del documento `reportes-academicos/<unidad>`.
- Registro global de unidades y escudos en `reportes-academicos/_registro`.
- Las rutas antiguas (`cuadros/<id>`, `config/colegios`) se leen como respaldo y se copian perezosamente a la estructura nueva; no se escriben.
- Datos reales importados y verificados desde `scripts/datos-iniciales.json`
  (1º y 2º trimestre con datos; 3º trimestre con `T.PROG. ANUAL` replicado y pendiente de
  programación/avance).
- Los 12 grados están presentes en los 6 documentos con datos (incluido `1A` en `temas_1`).
- Al abrir un cuadro o cambiar de trimestre, la app selecciona automáticamente el primer grado
  con datos y avisa si el grado actual está vacío.
- En **Temas Programados**, el valor de **T.PROG. ANUAL** escrito en 1º trimestre se replica
  automáticamente en 2º y 3º trimestre para el mismo grado y área (se guarda en los 3 documentos).
  El 3º trimestre muestra el anual aunque todavía no tenga programación/avance cargado. Si los datos
  se importaron antes de esta mejora, `npm run backfill:anual` agrega los casilleros faltantes.
- En **Promovidos y Retenidos**, **ESTUDIANTES EFECTIVOS** escrito en 1º trimestre se replica en
  los tres trimestres para el mismo grado, pero **puede modificarse** libremente en 2º y 3º.
- En **Promovidos y Retenidos** hay un registro nominal de **estudiantes reprobados** por grado:
  **una fila por estudiante** y **una columna por cada área de aprendizaje**, con la nota (0-100)
  solo en las áreas que reprobó. Se guarda en `_reprobados` dentro de la fila de cada grado del
  documento `promret_<trimestre>` de `promovidos-retenidos`, con el mismo botón **Guardar Registro** y el mismo bloqueo por
  trimestre. Los registros antiguos de una fila por área se agrupan automáticamente al abrir el cuadro.
- Si se actualiza la página (F5 / botón **Actualizar**) mientras está abierto un formulario, la URL mantiene
  `#/form/<cuadro>/<trimestre>/<grado>` y la app vuelve a ese mismo cuadro, trimestre y grado. El botón
  **Cargar Datos** solo recarga los datos de Firestore sin regresar al menú.

> Firestore no requiere crear colecciones manualmente: se crean al escribir el primer documento. Para inicializar o verificar la estructura se usan los scripts de abajo.

## Apartado de administrador

- El acceso está en un botón pequeño **Ingresar administrador** en la parte superior izquierda, visible en todas las vistas. El acceso a los tres cuadros sigue siendo **anónimo** y no requiere iniciar sesión.
- El administrador entra con **Firebase Auth (correo y contraseña)** y tiene **control total**: puede modificar todos los campos de los tres cuadros, incluido **T.PROG. ANUAL** en 2º y 3º trimestre (para usuarios anónimos, ese casillero es de solo lectura fuera del 1º trimestre).
- Si el administrador cambia **T.PROG. ANUAL** en cualquier trimestre, el valor se replica automáticamente a los tres documentos.
- El panel tiene interruptores para **bloquear la edición por trimestre** (1º, 2º, 3º) y botones **Bloquear todo / Desbloquear todo**. El estado se guarda en `reportes-academicos/<unidad>` y afecta solo a usuarios anónimos: los campos se deshabilitan y el botón **Guardar Registro** deja de estar disponible. El administrador siempre puede editar.

### Alta del usuario (una sola vez, en Firebase Console)

1. Firebase Console → **Authentication** → **Sign-in method** → habilitar **Correo electrónico/Contraseña**.
2. **Authentication → Users → Add user** → registrar el correo del administrador y su contraseña.
3. Con esas credenciales ya se puede entrar desde la tarjeta **Administrador**. No existe registro público de usuarios.

> La contraseña **no está en el código**: el bundle de Angular es público y cualquier persona podría leerla. Las credenciales viven solo en Firebase Auth.

> `firestore.rules` actualmente permite lectura y escritura a todos (`if true`), por lo que la restricción de **T.PROG. ANUAL** se aplica en la interfaz. Para exigirla también en el servidor haría falta un *custom claim* de administrador y reglas por campo; dime si quieres que lo añada.

### Opciones adicionales del panel

- **Trimestre preferido**: el administrador elige qué trimestre se abre por defecto al entrar a cualquier cuadro. Se guarda en `reportes-academicos/<unidad>` y aplica a todos los usuarios.
- **Áreas de aprendizaje**: se pueden **añadir** (nombre + grupo) y **quitar** áreas. Los cambios afectan a los tres cuadros, los gráficos y el Excel de esa unidad educativa. El `id` del área es la clave usada en Firestore, por lo que quitar un área no borra sus datos históricos; solo deja de mostrarse y de contarse.
- **Unidades educativas**: solo el administrador ve la lista y el selector. Cada unidad es un documento bajo `reportes-academicos` (`cuadros` o `cuadros_<slug>`) con la estructura indicada arriba.
  - Al crearla se puede subir un **escudo** (se reduce a 240×240 y se guarda como imagen incrustada en el registro). El escudo aparece en la vista previa, en los PDF y en los Excel. El nombre de la U.E. aparece en los títulos de todos los archivos generados.
  - El panel muestra el **enlace privado de esa U.E.** (`...?colegio=<slug>`) y un botón para copiarlo. Los usuarios anónimos que abren ese enlace trabajan automáticamente en esa unidad; no pueden ver la lista de unidades.
  - El botón **Descargar respaldo (.json)** guarda en el equipo la base de datos de la **unidad educativa activa** (seleccionada en el desplegable de administrador), sin borrar ni modificar nada. El mismo respaldo se puede volver a cargar con **Importar base de datos (.json)**.
  - Al **eliminar** una unidad (botón de papelera) se abre una **advertencia** de que la acción es irreversible. El botón de eliminación permanece deshabilitado hasta que se **descarga el respaldo `.json`** con el nombre, el escudo y los 10 documentos. Solo entonces se borran los documentos de la base de datos y la unidad desaparece del panel del administrador. El respaldo se puede volver a cargar con **Importar base de datos (.json)**. La U.E. original (OSCAR ALFARO) no se puede eliminar.
  - El formato importado es `{ "unidad": "NOMBRE", "escudo": "data:image/...", "datos": { "temas_1": { "datos": {...} }, ... } }`. `unidad` y `escudo` son opcionales; si la unidad no existe, se crea.

## Pasos

1. `npm ci` (o `npm install`)
2. `npm start` y abre http://localhost:4200
3. Opcional: volver a desplegar reglas e índices con
   `firebase deploy --only firestore:rules,firestore:indexes --project estadisticas-3b3c2`

## Descargas

- **Interfaz con Bootstrap y responsividad**: toda la interfaz usa Bootstrap 5 (rejilla, tarjetas, botones, formularios, modales, avisos y utilidades) y Bootstrap JS se carga globalmente desde `angular.json`. El fondo azul profundo con cuadrícula y brillos laterales de la versión anterior se aplica a todas las vistas, incluidos formularios y administración. El menú principal usa una cabecera `bg-primary` y tarjetas Bootstrap. En celular, selectores, tarjetas y botones usan columnas de ancho completo (`col-12`) y las tablas anchas se desplazan dentro de `.table-responsive` con la primera columna fija; el cuerpo de la página nunca sale del ancho del dispositivo. Las hojas de los cuadros conservan su CSS propio para PDF, Excel e impresión.
- **Menú → Descargar Excel**: genera `registro-estadistico.xlsx` con 12 hojas (9 cuadros + 3 de reprobados), con el mismo formato de la vista previa: títulos, encabezados combinados, texto vertical, bordes dobles, tipografía Cambria y configuración de impresión en papel Carta apaisado. Las dos imágenes del encabezado (escudo de la U.E. e icono) se incrustan en cada hoja; el icono se convierte a PNG para que Excel y el PDF lo muestren siempre. Cada hoja trae listo el tamaño Carta (`paperSize=1`), `orientation="landscape"`, `fitToPage="1"`, `fitToWidth="1"`, **`fitToHeight="1"`** (una sola página) y centrado horizontal; no hay que configurarlos al imprimir.
- **Menú → Descargar PDF**: permite elegir el **cuadro** (Temas, Promedios o Promovidos/Retenidos) y el **trimestre**. El botón abre la vista previa; **no descarga nada automáticamente**. La vista previa muestra exactamente la selección: **una hoja por cada trimestre** cuando se elige *Todos (3 archivos)* o solo la hoja del trimestre elegido (por ejemplo, 2º). El botón **PDF** descarga lo mismo que se está viendo: el PDF del trimestre mostrado (con sus dos hojas si es *Promovidos y Retenidos*), o los tres PDF cuando se seleccionaron los tres. El botón **Descargar los 3 PDF** hace lo mismo en el caso de *Todos*. Se generan `cuadros-<cuadro>-1trim.pdf`, `-2trim.pdf` y `-3trim.pdf` en papel Carta apaisado: **cada trimestre se ajusta a una sola página** (escalando la hoja completa, sin dividirla), con sus dos páginas si es *Promovidos y Retenidos* (cuadro + reprobados). El botón independiente **Descargar solo resumen anual** genera `cuadros-resumen-anual.pdf` con dos hojas: **Temas programados y avanzados anuales** y **Promedios anuales por área**, sin incluir los formularios.
- **Menú → Descargar informe**: tarjeta **INFORME ESTADÍSTICO** con selector de periodo (1º, 2º, 3º trimestre o **Anual**) y botón **Descargar informe Word**. El informe trimestral genera `informe-estadistico-<t>trim.docx` con cuadros y gráficos; si se descarga desde el menú, los gráficos se preparan automáticamente y la app vuelve al menú al terminar. La opción **Anual** genera `informe-estadistico-anual.docx` con **Temas programados y avanzados anuales** y, al final del documento, **Promedios anuales por área**.
- **Vista previa**: botones para descargar el PDF **del cuadro abierto**, además de Imprimir. El Excel solo se descarga desde el menú principal (**Descargar Excel**, libro con los 9 cuadros). En *Promovidos y Retenidos* se agrega una **segunda hoja** con el registro de reprobados agrupado por grado; esa hoja también se incluye en el PDF y en la impresión de cada trimestre.
- **Excel**: en cada trimestre de *Promovidos y Retenidos*, inmediatamente después de la hoja del cuadro, se genera la hoja `REPROBADOS <t>º TRIM` con el listado separado por grados y una columna por área (la descarga general pasa a tener 12 hojas; la de un solo cuadro, 2).
- **Registro de derivados y descargas**: al guardar se recalculan `consolidado-anual`, `estadisticas` y `graficos`; cada PDF, Excel o Word generado deja un documento con fecha y nombre en `exportaciones/<pdf|excel|word>`.

El PDF se genera con `html2canvas` + `jspdf`: se captura a 3x y se reduce a 2x con suavizado de alta calidad (supermuestreo) para que las letras y los bordes queden más nítidos, y se incrusta como JPEG de alta calidad (se elige automáticamente la mejor combinación que mantiene el archivo por debajo de 1 MB). Cada `.hoja` se escala para caber en una única página Carta apaisado, conservando su proporción y centrándola en el área imprimible; la impresión del navegador también evita partir una hoja (`break-inside: avoid`). El Excel usa `xlsx-js-style` y `fflate` para aplicar la configuración de impresión a una sola página, con fuentes y filas ampliadas para facilitar la lectura; el informe Word usa tablas con texto de 10 pt. `xlsx-js-style` se importa con `modulo.default ?? modulo` porque en el bundle ESM la librería CommonJS queda expuesta solo en `default` (sin ese ajuste, el botón **Descargar Excel del menú** fallaba con `book_new`). Las librerías se cargan bajo demanda para no aumentar el bundle inicial.

## Gráficos estadísticos

- **Menú → Gráficos Estadísticos**: muestra, agregando los 12 grados a nivel de Unidad Educativa y comparando 1º, 2º y 3º trimestre. Los cuatro gráficos incluyen una cuarta categoría **ANUAL**; en *Temas* es la **suma** de los tres trimestres (33% + 34% + 33% = 100% cuando están completos) y en las demás series es la media, y los resúmenes de texto también la muestran:
  - **Generales de cada trimestre**: porcentajes de temas avanzados, promovidos y retenidos.
  - **Retenidos y aprobados**: cantidad de estudiantes en cada condición y línea de porcentaje de aprobados/retenidos (eje derecho).
  - **Temas programados y avanzados**: cantidades por trimestre y línea de porcentaje de temas avanzados (eje derecho).
  - **Promedios**: promedio general de la Unidad Educativa.

En la cabecera de la sección hay un selector **Tipo de gráfico** con ocho opciones, aplicadas según la naturaleza de cada dato, y un selector **Columnas** para mostrar los cuatro gráficos comparativos en **1 columna** (a todo el ancho, con gráficos más altos y texto más grande) o **2 columnas** (valor predeterminado). En pantallas estrechas el tamaño se reduce automáticamente para que las cuatro etiquetas no se pisen:

| Tipo | Uso en esta sección |
| --- | --- |
| **Columna** | Comparación de magnitudes discretas: barras verticales de porcentajes, conteos y promedios. |
| **Línea** | Tendencia de 1º a 3º trimestre, incluido el valor anual. |
| **Pastel** | Los cuatro gráficos se muestran como pastel del periodo elegido en `Periodo`, con partes que siempre suman 100%: avanzados/no avanzados, promovidos/retenidos (sobre cantidades de estudiantes), avanzados/pendientes y promedio/complemento. |
| **Barras horizontales** | Misma comparación que columnas, con etiquetas largas (`1º TRIMESTRE`, `ANUAL`) para evitar que el texto se amontone. |
| **Área** | Tendencia con el área inferior rellena, que resalta el volumen acumulado. |
| **Dispersión XY** | Correlación entre el trimestre (eje X numérico 1, 2, 3) y cada variable (eje Y). Se omite `ANUAL` porque no es un periodo. |
| **Histograma** | Distribución de frecuencias de los promedios por grado, agrupados en rangos de 10 puntos (0-9, 10-19, …, 90-100). |
| **Combinado** | Columnas de conteos o porcentajes junto con líneas de otra unidad en el eje derecho (por ejemplo, promedio general + % de temas avanzados). |

En el modo **Histograma** se muestra una tarjeta única a todo el ancho, porque sus datos tienen requisitos distintos a los de los cuatro gráficos comparativos. El informe Word incluye los gráficos visibles en el modo seleccionado.

Los reportes descargados desde el celular mantienen **el mismo formato horizontal que en una computadora**: el PDF captura la vista previa con ancho de escritorio (1250 px) y ajusta **cada trimestre a una sola página**; el Word inserta los gráficos renderizados a 1100 px; el Excel define `orientation="landscape"` y ajuste a **una sola página** (`fitToWidth="1"`, `fitToHeight="1"`) en todas sus hojas.

Los porcentajes se muestran como **números enteros** con signo `%` **debajo de cada gráfico**, en **cuatro columnas alineadas con su barra o punto** (1º, 2º y 3º trimestre, y **ANUAL**) y con un dato por línea, por ejemplo:

```text
1º TRIMESTRE
Temas Avanzados 30%
Promovidos 88%
Retenidos 12%
```

En la serie de **Temas**, el cuarto valor es la **suma** de los tres trimestres (33% + 34% + 33% = 100% cuando todos están completos), no un promedio; por eso la etiqueta dice **ANUAL**.

Las barras también llevan su porcentaje entero: en el gráfico general se lee `30%` sobre cada barra, y en los gráficos de conteos se lee `308 (88%)`, `482 (30%)`, etc. Las líneas de porcentaje se identifican en la leyenda y usan un eje derecho de 0 a 100, pero **no repiten el valor sobre cada punto** para no recargar el gráfico. El promedio general sigue con dos decimales debajo de su gráfico.

El trimestre del informe se puede elegir en la tarjeta **Descargar informe** del menú principal o en el selector ubicado debajo de los gráficos. El botón **⬇ Descargar informe Word** genera `informe-estadistico-<t>trim.docx` con:

- resumen de la Unidad Educativa del trimestre elegido;
- detalle por grado de temas, promovidos/retenidos y promedios (porcentajes y promedio con dos decimales);
- las cuatro imágenes de los gráficos comparativos de los tres trimestres.

El documento se genera con `docx`, cargado bajo demanda al descargar el informe.

Los gráficos se generan con `chart.js`, cargado bajo demanda al abrir la sección.

## Estructura del proyecto

El código de la aplicación está organizado por responsabilidad dentro de `src/app`:

```text
src/app/
├── app.component.ts        Componente raíz (estado, navegación y orquestación)
├── app.component.html      Plantilla de la interfaz
├── app.component.css       Estilos de la interfaz e impresión
└── core/
    ├── data/
    │   └── imagenes.ts     Escudo e icono incrustados (data URI)
    ├── models/
    │   ├── config.ts       Tipos, áreas, columnas y fórmulas de los cuadros
    │   ├── graficos.ts     Tipos de gráfico disponibles
    │   └── vista-hoja.ts   Modelo de una hoja de la vista previa
    ├── services/
    │   ├── auth.service.ts      Sesión del administrador (Firebase Auth)
    │   ├── firebase.service.ts  Lectura/escritura en Firestore
    │   ├── export.service.ts    Excel con formato de la vista previa
    │   ├── pdf.service.ts       Generación de PDF (html2canvas + jsPDF)
    │   └── informe.service.ts   Informe Word (docx)
    └── utils/
        └── archivos.ts     Descargas de archivos y reducción de imágenes
```

Los scripts de mantenimiento de Firestore se mantienen en `scripts/`.

## Scripts

| Comando | Descripción |
| --- | --- |
| `npm start` | Servidor de desarrollo |
| `npm run build` | Compilación de producción |
| `npm run init:firestore` | Crea los documentos faltantes en `reportes-academicos/cuadros` (no sobrescribe los existentes) |
| `npm run verify:firestore` | Comprueba que los 9 documentos existan (ruta nueva o respaldo antiguo) |
| `npm run migrate:firestore` | Copia las rutas antiguas a la estructura nueva sin sobrescribir lo existente |
| `npm run backfill:anual` | Copia `T.PROG. ANUAL` a 2º/3º trimestre donde falte, sin sobrescribir valores |
| `npm run import:data` | Importa `scripts/datos-iniciales.json` reemplazando los 9 documentos |
| `npm run verify:data` | Compara Firestore contra el JSON importado |
| `npm run firebase:deploy` | Despliega reglas e índices de Firestore |

## Archivos

- `src/app/app.component.ts`: estado, navegación y orquestación del menú, formulario por grado, vista previa/impresión, descargas y gráficos estadísticos.
- `src/app/app.component.html` / `app.component.css`: plantilla y estilos de la interfaz.
- `src/app/core/models/config.ts`: áreas, columnas y fórmulas de los 3 cuadros.
- `src/app/core/models/graficos.ts` / `vista-hoja.ts`: tipos de gráfico y modelo de hoja de la vista previa.
- `src/app/core/services/auth.service.ts`: sesión del administrador con Firebase Auth.
- `src/app/core/services/firebase.service.ts`: leer y guardar en Firestore.
- `src/app/core/services/export.service.ts`: generación del Excel con el formato de la vista previa y impresión en Carta.
- `src/app/core/services/pdf.service.ts`: generación de PDF de la vista previa.
- `src/app/core/services/informe.service.ts`: informe estadístico en Word.
- `src/app/core/data/imagenes.ts`: escudo de la U.E. e icono del encabezado.
- `src/app/core/utils/archivos.ts`: descargas de archivos y reducción de escudos.
- `scripts/firestore-structure.mjs`: rutas y subcolecciones compartidas por los scripts.
- `scripts/init-firestore.mjs` / `scripts/verify-firestore.mjs`: inicialización y verificación de la estructura.
- `scripts/datos-iniciales.json`: datos de los 9 documentos importados a Firestore.
- `scripts/import-data.mjs` / `scripts/verify-data.mjs`: importación y verificación de los datos.
- `scripts/backfill-anual.mjs`: copia `T.PROG. ANUAL` a los trimestres donde falte.

## Registro de adecuaciones

Cada cambio funcional o visual debe documentarse aquí con la fecha y la sección del README que actualiza. Esto evita que una mejora se pierda al volver a publicar o al retomar el proyecto.

| Fecha | Adecuación | Detalle |
| --- | --- | --- |
| 2026-12-04 | Resumen anual PDF | La tarjeta **Descargar PDF formularios** incluye el botón independiente **Descargar solo resumen anual**, que genera `cuadros-resumen-anual.pdf`. La hoja resume promedios anuales por área y porcentajes anuales de temas avanzados/no avanzados con los pesos 33% + 34% + 33%, sin incluir los formularios. |
| 2026-12-02 | Organización en carpetas | Se separaron la plantilla (`app.component.html`) y los estilos (`app.component.css`) del componente y se agrupó el código en `core/models`, `core/services`, `core/data` y `core/utils`. Se extrajeron `PdfService`, `InformeService` y utilidades de archivos. Sin cambios funcionales. |
| 2026-12-02 | Interfaz con Bootstrap | Se migraron el menú, las tarjetas, el modal de guardado y los avisos flotantes a componentes/utilidades de Bootstrap 5, y se cargó Bootstrap JS globalmente desde `angular.json`. El fondo azul cuadriculado de la versión anterior se aplica a todas las vistas, incluidos formularios y administración. El formato propio de las hojas para PDF, Excel e impresión se conserva. |
| 2026-11-30 | Excel solo desde el menú | Se eliminó el botón **⬇ Excel** de la vista previa y su método `exportarActual()`; queda únicamente **Descargar Excel** (libro con los 9 cuadros) en el menú principal. |
| 2026-11-30 | Informe desde el menú | Nueva tarjeta **Descargar informe** en el menú principal con selector de trimestre; al descargar se preparan los gráficos automáticamente y se regresa al menú. |
| 2026-11-30 | Un trimestre = una página | El PDF escala cada `.hoja` para que quepa completa en una sola página Carta apaisado (antes se podía partir en varias); la impresión del navegador también evita dividirla. |
| 2026-11-22 | Descarga del Excel general | Corregido el error `Cannot read properties of undefined (reading 'book_new')`: `xlsx-js-style` se importa con `modulo.default ?? modulo`. Verificado: 12 hojas, 452 KB. |
| 2026-11-22 | `T.PROG. ANUAL` en 3º trimestre | Se replica desde 1º (o desde cualquier trimestre si es administrador), también al hacer **Guardar**. Backfill de 108 casilleros con `npm run backfill:anual`. El 3º trimestre muestra el anual aunque no tenga avance cargado. |
| 2026-11-22 | Valor anual de Temas | En gráficas y resúmenes es la **suma** de los tres trimestres (`33 + 34 + 33 = 100`), no un promedio. La etiqueta pasó de `PROMEDIO ANUAL` a `ANUAL`. |
| 2026-11-22 | Excel con formato PDF | Carta apaisado, `fitToPage="1"`, `fitToWidth="1"` y **`fitToHeight="1"`**: cada hoja imprime en **una sola página**, con el mismo formato horizontal del PDF. |
| 2026-11-22 | Formulario al actualizar | La URL guarda `#/form/<cuadro>/<trimestre>/<grado>`; al recargar se reabre el formulario y **⟳ Cargar Datos** no regresa al menú. |
| 2026-11-22 | Reprobados | Registro nominal con una fila por estudiante, columna por área, nota solo en áreas reprobadas, confirmación flotante al guardar y segunda hoja en vista previa, PDF y Excel. |
| 2026-11-22 | Nitidez del PDF | Captura a 3x reducida a 2x con suavizado alto y JPEG adaptativo; tamaño final verificado por debajo de 1 MB sin degradar letras ni gráficos. |
| 2026-11-22 | Columnas compactas | Cuadros `11/9/22/13` y reprobados `8/46/14`; tabla y formulario a todo el ancho en escritorio. |
| 2026-11-22 | Imágenes de encabezado | Escudo e icono incrustados en Excel con relaciones y `Content_Types` válidos; `icono.webp` convertido a PNG data URI para `html2canvas` y Excel. |
| 2026-11-22 | Metadatos al compartir | `iconolink.png` (180×180) como favicon, `apple-touch-icon`, `og:image` y `twitter:image`; `og:description` conservado. |
| 2026-11-22 | Estructura Firestore | Migración a `reportes-academicos/**`, fallback a rutas antiguas con copia perezosa y migrate-on-read, reglas desplegadas y scripts de verificación. |
| 2026-11-22 | Derivados y exportaciones | `actualizarDerivados()` al guardar y `registrarExportacion()` en PDF/Excel/Word. |

## Seguridad

`firestore.rules` permite leer/escribir `reportes-academicos/**` (y las rutas antiguas de respaldo) sin exigir inicio de sesión: los tres cuadros son anónimos y el apartado de administrador usa Firebase Auth en la interfaz. El bloqueo de edición por trimestre, la restricción de `T.PROG. ANUAL` y el ocultamiento de la lista de unidades a usuarios anónimos se aplican en la aplicación, no en el servidor. Cualquier persona con el enlace `?colegio=<slug>` puede acceder a esa unidad.

Para exigirlo también en Firestore haría falta un *custom claim* de administrador y reglas por campo (además de mover la replicación del anual a un backend autorizado).
