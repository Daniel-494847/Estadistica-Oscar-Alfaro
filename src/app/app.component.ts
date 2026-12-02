import { Component, ViewEncapsulation, computed, effect, signal } from '@angular/core';
import { AREAS_POR_DEFECTO, Area, CAMPOS_NOMBRES, GRADOS, PESOS_TRIMESTRE, REPROBADOS_KEY, TRIMESTRES, Col, Fila, Reprobado, Tipo, calcular, definir, gid, lineas, reprobadosDe, totales } from './config';
import { AuthService } from './auth.service';
import { ExportService } from './export.service';
import { COLECCION_DEFECTO, Colegio, FirebaseService, IDS_CUADRO, SLUG_DEFECTO, TipoExportacion } from './firebase.service';
import { IMG } from './imagenes';

type TipoGrafico = 'columna' | 'linea' | 'pastel' | 'barras' | 'area' | 'dispersion' | 'histograma' | 'combinado';
const TIPOS_GRAFICO: TipoGrafico[] = ['columna', 'linea', 'pastel', 'barras', 'area', 'dispersion', 'histograma', 'combinado'];

/** Valores ya calculados de una hoja de la vista previa (uno por trimestre). */
interface VistaHoja {
  trim: number;
  def: ReturnType<typeof definir>;
  sub: boolean;
  todas: Col[];
  filas: Fila[];
  tot: Fila;
  titulos: string[];
  titulosReprobados: string[];
  reprobadosPorGrado: { grado: string; filas: Reprobado[] }[];
  totalReprobados: number;
  valorCelda: (c: Col, g: string, i: number) => any;
}

@Component({
  selector: 'app-root',
  standalone: true,
  encapsulation: ViewEncapsulation.None, // para que @page y los estilos de impresión funcionen
  template: `
  <div class="container py-3 no-print" [class.app-panel]="vista() !== 'menu'" [class.form-full]="vista() === 'form'">
    <!-- Acceso administrador: botón pequeño siempre visible arriba a la izquierda -->
    <div class="d-flex justify-content-start align-items-center flex-wrap gap-2 mb-2 no-print">
      @if (admin()) {
        <button class="btn btn-sm btn-outline-success shadow-sm fw-bold" (click)="vista.set('admin')" title="Panel del administrador">
          <i class="bi bi-shield-check me-1"></i>Administrador
        </button>
        <button class="btn btn-sm btn-outline-secondary shadow-sm ms-2" (click)="salirAdmin()" title="Cerrar sesión">
          <i class="bi bi-box-arrow-right"></i>
        </button>
      } @else {
        <button class="btn btn-sm btn-outline-warning shadow-sm fw-bold" (click)="abrirAdmin()" title="Ingresar como administrador">
          <i class="bi bi-box-arrow-in-right me-1"></i>Ingresar administrador
        </button>
      }
      @if (admin()) {
        <select class="form-select form-select-sm w-auto shadow-sm" [value]="slugActual()" (change)="cambiarColegio($any($event.target).value)" title="Unidad educativa">
          @for (c of colegiosLista(); track c.slug) { <option [value]="c.slug">{{ c.nombre }}</option> }
        </select>
      } @else {
        <span class="badge text-bg-light border small shadow-sm">{{ nombreUE() }}</span>
      }
    </div>

    <!-- Ventana flotante de confirmación al guardar -->
    @if (modalGuardado()) {
      <div class="modal-guardado no-print" role="status" aria-live="polite">
        <div class="modal-guardado__card shadow-lg">
          <div class="modal-guardado__icon"><i class="bi bi-check-circle-fill"></i></div>
          <div class="fw-bold fs-5">¡Guardado!</div>
          <div class="small text-muted">Los datos fueron guardados exitosamente.</div>
          <button type="button" class="btn btn-success btn-sm mt-3 px-4" (click)="cerrarModalGuardado()">Aceptar</button>
        </div>
      </div>
    }

    <!-- Aviso flotante de guardado (1,5 s y desaparece) -->
    @if (toast()) {
      <div class="toast-guardado no-print" role="status" aria-live="polite"
           style="position:fixed; top:1rem; right:1rem; z-index:9999">
        <div class="alert alert-success shadow-lg px-4 py-3 mb-0 d-flex align-items-center gap-2">
          <i class="bi bi-check-circle-fill fs-5"></i>
          <span class="fw-bold">{{ toast() }}</span>
        </div>
      </div>
    }

    <!-- 1. MENÚ PRINCIPAL -->
    @if (vista() === 'menu') {
      <section class="menu-panel">
        <div class="menu-panel__intro">
          <span class="menu-panel__badge"><i class="bi bi-mortarboard-fill me-2"></i>U.E. "{{ nombreUE() }}" · GESTIÓN {{ gestion() }}</span>
          <h2 class="menu-panel__title">Menú Principal</h2>
          <p class="menu-panel__subtitle">Seleccione una opción para gestionar el registro estadístico</p>
        </div>
        <div class="row g-3 g-md-4 position-relative" style="z-index:1">
          @for (o of tipos; track o[0]) {
            <div class="col-md-6"><button class="btn menu-card w-100 p-4 text-start h-100" (click)="abrir(o[0])">
              <div class="fs-1 text-primary"><i class="bi {{ o[3] }}"></i></div><div class="fw-bold fs-5">{{ o[1] }}</div><div class="small">{{ o[2] }}</div>
            </button></div>
          }
          <div class="col-md-6"><button class="btn menu-card w-100 p-4 text-start h-100" (click)="abrirGraficos()">
            <div class="fs-1 text-info"><i class="bi bi-bar-chart-line"></i></div><div class="fw-bold fs-5">Gráficos Estadísticos</div><div class="small">Generales, retenidos y aprobados, temas y promedios de la Unidad Educativa.</div>
          </button></div>
          <div class="col-md-6"><div class="menu-card h-100 p-4">
            <div class="d-flex justify-content-between align-items-start">
              <div class="fs-1 text-danger"><i class="bi bi-file-earmark-pdf"></i></div>
              <span class="badge text-bg-danger rounded-pill">PDF</span>
            </div>
            <div class="fw-bold fs-5 mt-2">Descargar PDF formularios</div>
            <div class="small mb-3">Elige un trimestre o descarga los tres.</div>
            <div class="menu-panel__pdf-controls">
              <div class="row g-2">
                <div class="col-12 col-sm-6"><label class="form-label small fw-bold">Cuadro</label>
                  <select class="form-select form-select-sm" [value]="pdfTipo()" (change)="pdfTipo.set($any($event.target).value)">
                    @for (o of tipos; track o[0]) { <option [value]="o[0]">{{ o[1] }}</option> }
                  </select>
                </div>
                <div class="col-12 col-sm-6"><label class="form-label small fw-bold">Trimestre</label>
                  <select class="form-select form-select-sm" [value]="pdfTrim()" (change)="pdfTrim.set(+$any($event.target).value)">
                    <option value="0">Todos (3 archivos)</option>
                    @for (t of trimestres; track t) { <option [value]="t">{{ t }}º trimestre</option> }
                  </select>
                </div>
              </div>
              <button class="btn btn-danger w-100 mt-3 fw-bold" (click)="prepararPDF()" [disabled]="cargando()">
                <i class="bi bi-file-earmark-pdf me-2"></i>{{ cargando() ? 'Abriendo...' : 'Descargar PDF formularios' }}
              </button>
              <div class="small text-white-50 mt-2">Abre la vista previa. La descarga se realiza al presionar el botón de descarga.</div>
            </div>
          </div></div>
          <div class="col-md-6"><div class="menu-card h-100 p-4">
            <div class="d-flex justify-content-between align-items-start">
              <div class="fs-1 text-primary"><i class="bi bi-file-earmark-word"></i></div>
              <span class="badge text-bg-primary rounded-pill">WORD</span>
            </div>
            <div class="fw-bold fs-5 mt-2">Descargar informe</div>
            <div class="small mb-3">Informe estadístico del trimestre elegido, con cuadros y gráficos.</div>
            <div class="menu-panel__pdf-controls">
              <label for="informeTrimMenu" class="form-label small fw-bold">Trimestre</label>
              <select id="informeTrimMenu" class="form-select form-select-sm" [value]="informeTrim()" (change)="informeTrim.set(+$any($event.target).value)">
                @for (t of trimestres; track t) { <option [value]="t">{{ t }}º trimestre</option> }
              </select>
              <button class="btn btn-primary w-100 mt-3 fw-bold" (click)="descargarInformeDesdeMenu()" [disabled]="generandoInforme()">
                <i class="bi bi-download me-2"></i>{{ generandoInforme() ? 'Generando...' : 'Descargar informe Word' }}
              </button>
              <div class="small text-muted mt-2">{{ informeMsg() }}</div>
            </div>
          </div></div>
        </div>
      </section>
    }

    <!-- 1b. ADMINISTRADOR: acceso con Firebase Auth, control total -->
    @if (vista() === 'admin') {
      <section class="app-panel">
        <div class="row g-2 align-items-center mb-3">
          <div class="col-12 col-sm-auto">
            <button class="btn btn-danger btn-lg fw-bold shadow w-100" (click)="vista.set('menu')"><i class="bi bi-arrow-left-circle-fill me-2"></i>Volver al Menú</button>
          </div>
          <div class="col-12 col-sm"><h2 class="h4 mb-0 text-center text-sm-start">Apartado de Administrador</h2></div>
        </div>

        @if (!admin()) {
          <div class="card card-body mx-auto" style="max-width: 420px">
            <div class="text-center fs-1 text-warning mb-2"><i class="bi bi-shield-lock-fill"></i></div>
            <h3 class="h5 text-center mb-3">Iniciar sesión</h3>
            <label class="form-label small fw-bold">Correo electrónico</label>
            <input type="email" class="form-control mb-2" [value]="correo()" (input)="correo.set($any($event.target).value)" placeholder="admin@correo.com">
            <label class="form-label small fw-bold">Contraseña</label>
            <input type="password" class="form-control mb-3" [value]="clave()" (input)="clave.set($any($event.target).value)" (keyup.enter)="ingresar()" placeholder="Contraseña">
            @if (auth.error()) { <div class="alert alert-danger small py-2">{{ auth.error() }}</div> }
            <button class="btn btn-warning w-100 fw-bold" (click)="ingresar()" [disabled]="auth.cargando()">
              <i class="bi bi-box-arrow-in-right me-2"></i>{{ auth.cargando() ? 'Verificando...' : 'Entrar como administrador' }}
            </button>
          </div>
        } @else {
          <div class="card card-body mb-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div>
                <h3 class="h5 mb-1"><i class="bi bi-shield-check text-success me-2"></i>Control total activado</h3>
                <div class="small text-muted">Sesión: {{ auth.usuario()?.email }}</div>
              </div>
              <button class="btn btn-outline-danger btn-sm" (click)="salirAdmin()"><i class="bi bi-box-arrow-right me-1"></i>Cerrar sesión</button>
            </div>
            <div class="alert alert-info small py-2 mt-3 mb-0">
              Como administrador puede modificar todos los campos de los tres cuadros de <b>{{ nombreUE() }}</b>, incluido <b>T.PROG. ANUAL</b> en cualquier trimestre.
            </div>
          </div>
          <div class="card card-body mb-3">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div class="d-flex align-items-center gap-3">
                <img [src]="escudoUE()" alt="Escudo" style="height:56px;width:56px;object-fit:contain" class="border rounded bg-white p-1">
                <div>
                  <div class="small text-muted">Unidad educativa activa</div>
                  <div class="h5 mb-0 fw-bold text-uppercase">{{ nombreUE() }}</div>
                  <div class="small text-muted">{{ coleccion() }}</div>
                </div>
              </div>
              <div class="d-flex flex-wrap gap-2">
                <button class="btn btn-sm btn-outline-primary" (click)="copiarLink()"><i class="bi bi-link-45deg me-1"></i>Copiar enlace de esta U.E.</button>
                <button class="btn btn-sm btn-outline-success" (click)="descargarRespaldoActual()" [disabled]="respaldando()"
                        title="Descarga un respaldo .json de la base de datos de la unidad educativa seleccionada">
                  <i class="bi bi-download me-1"></i>{{ respaldando() ? 'Generando respaldo...' : 'Descargar respaldo (.json)' }}
                </button>
              </div>
            </div>
          </div>
          <ul class="nav nav-tabs mb-3">
            <li class="nav-item"><button class="nav-link" [class.active]="adminSeccion() === 'unidades'" (click)="adminSeccion.set('unidades')"><i class="bi bi-building me-1"></i>Unidades educativas</button></li>
            <li class="nav-item"><button class="nav-link" [class.active]="adminSeccion() === 'configuracion'" (click)="adminSeccion.set('configuracion')"><i class="bi bi-sliders me-1"></i>Configuración</button></li>
            <li class="nav-item"><button class="nav-link" [class.active]="adminSeccion() === 'areas'" (click)="adminSeccion.set('areas')"><i class="bi bi-journal-bookmark me-1"></i>Áreas</button></li>
            <li class="nav-item"><button class="nav-link" [class.active]="adminSeccion() === 'cuadros'" (click)="adminSeccion.set('cuadros')"><i class="bi bi-table me-1"></i>Cuadros</button></li>
          </ul>

          @if (adminSeccion() === 'unidades') {
          <div class="card card-body mb-3">
            <h3 class="h6 mb-3"><i class="bi bi-building me-2"></i>Unidades educativas</h3>
            <div class="small mb-2">
              @for (c of colegiosLista(); track c.slug) {
                <div class="d-flex align-items-center justify-content-between gap-2 border rounded px-2 py-1 mb-1">
                  <span class="fw-semibold">{{ c.nombre }} <small class="text-muted">({{ c.coleccion }})</small></span>
                  <span class="d-flex gap-2 align-items-center">
                    <button class="btn btn-sm btn-outline-primary" (click)="cambiarColegio(c.slug)">Usar</button>
                    <button class="btn btn-sm btn-outline-danger" (click)="confirmarEliminarColegio(c.slug)"
                            [disabled]="c.slug === slugDefecto"
                            [title]="c.slug === slugDefecto ? 'La unidad original no se puede eliminar' : 'Eliminar la unidad y sus datos (requiere respaldo previo)'"><i class="bi bi-trash3"></i></button>
                  </span>
                </div>
              }
            </div>
            <div class="row g-2 align-items-end">
              <div class="col-12 col-md-4">
                <label class="form-label small fw-bold">Nueva unidad educativa</label>
                <input class="form-control" [value]="nuevaUE()" (input)="nuevaUE.set($any($event.target).value)" placeholder="Ej. COLEGIO SAN FRANCISCO">
              </div>
              <div class="col-12 col-md-4">
                <label class="form-label small fw-bold">Escudo o imagen identificativa</label>
                <input class="form-control form-control-sm" type="file" accept="image/*" (change)="elegirEscudo($event)">
              </div>
              <div class="col-12 col-md-2">
                @if (escudoNuevo()) { <img [src]="escudoNuevo()" alt="Escudo" style="height:48px" class="border rounded"> }
              </div>
              <div class="col-12 col-md-2"><button class="btn btn-success w-100" (click)="crearColegio()">Crear</button></div>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-2 mt-3">
              <button class="btn btn-sm btn-outline-primary" (click)="copiarLink()"><i class="bi bi-link-45deg me-1"></i>Copiar enlace de esta U.E.</button>
              <label class="btn btn-sm btn-outline-secondary mb-0"><i class="bi bi-upload me-1"></i>Importar base de datos (.json)
                <input type="file" accept=".json,application/json" class="d-none" (change)="importarJson($event)">
              </label>
              <span class="small text-muted w-100">{{ colegiosMsg() || ('Enlace: ' + linkColegio()) }}</span>
              <span class="small text-muted w-100">{{ importMsg() }}</span>
            </div>
          </div>
          }

          @if (adminSeccion() === 'areas') {
          <div class="card card-body mb-3">
            <h3 class="h6 mb-3"><i class="bi bi-journal-bookmark me-2"></i>Áreas de aprendizaje de {{ nombreUE() }}</h3>
            <div class="d-flex flex-wrap gap-2 mb-3">
              @for (a of areasCfg(); track a.id) {
                <span class="badge text-bg-light border d-inline-flex align-items-center gap-1">
                  {{ a.nombre }} · {{ a.campo }}
                  <button class="btn btn-sm btn-link text-danger p-0" (click)="quitarArea(a.id)" title="Quitar área"><i class="bi bi-x-lg"></i></button>
                </span>
              }
            </div>
            <div class="row g-2 align-items-end">
              <div class="col-12 col-md-5"><label class="form-label small fw-bold">Nueva área</label>
                <input class="form-control" [value]="areaNombre()" (input)="areaNombre.set($any($event.target).value)" placeholder="Ej. INGLÉS"></div>
              <div class="col-12 col-md-5"><label class="form-label small fw-bold">Grupo</label>
                <select class="form-select" [value]="areaCampo()" (change)="areaCampo.set($any($event.target).value)">
                  @for (c of campos; track c) { <option [value]="c">{{ c }}</option> }
                </select></div>
              <div class="col-12 col-md-2"><button class="btn btn-success w-100" (click)="agregarArea()">Añadir</button></div>
            </div>
            <div class="small text-muted mt-2">{{ areasMsg() || 'Los cambios en esta sección afectan solo a ' + nombreUE() + ': tres cuadros, gráficos y Excel.' }}</div>
          </div>
          }

          @if (adminSeccion() === 'configuracion') {
          <div class="card card-body mb-3">
            <h3 class="h6 mb-3"><i class="bi bi-sliders me-2"></i>Configuración de {{ nombreUE() }}</h3>
            <div class="row g-2 align-items-center">
              <div class="col-12 col-sm-auto"><label for="trimPref" class="fw-bold mb-0"><i class="bi bi-calendar2-week me-2"></i>Trimestre preferido al abrir formularios</label></div>
              <div class="col-12 col-sm-4">
                <select id="trimPref" class="form-select form-select-sm" [value]="trimPreferido()" (change)="cambiarTrimPreferido(+$any($event.target).value)">
                  @for (t of trimestres; track t) { <option [value]="t">{{ t }}º trimestre</option> }
                </select>
              </div>
              <div class="col-12"><span class="small text-muted">{{ trimPrefMsg() || 'Se aplicará a los tres cuadros y a todos los usuarios.' }}</span></div>
            </div>
          </div>
          <div class="card card-body mb-3">
            <h3 class="h6 mb-3"><i class="bi bi-image me-2"></i>Escudo identificativo de {{ nombreUE() }}</h3>
            <div class="d-flex flex-wrap align-items-center gap-3">
              <img [src]="escudoEdicion() || escudoUE()" alt="Escudo" style="height:72px;width:72px;object-fit:contain" class="border rounded bg-white p-1">
              <div class="flex-grow-1" style="min-width: 220px">
                <input class="form-control form-control-sm mb-2" type="file" accept="image/*" (change)="elegirEscudoUE($event)">
                <div class="d-flex flex-wrap gap-2">
                  <button class="btn btn-sm btn-primary" (click)="guardarEscudoUE()"><i class="bi bi-check2-circle me-1"></i>Guardar escudo</button>
                  <button class="btn btn-sm btn-outline-danger" (click)="quitarEscudoUE()"><i class="bi bi-trash3 me-1"></i>Quitar escudo</button>
                </div>
                <div class="small text-muted mt-2">{{ escudoMsg() || 'La imagen se reduce a 240×240 y se usa en la vista previa, el PDF y el Excel de esta U.E.' }}</div>
              </div>
            </div>
          </div>
          <div class="card card-body mb-3">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <h3 class="h6 mb-0"><i class="bi bi-lock-fill me-2"></i>Bloquear edición por trimestre</h3>
              <div class="d-flex gap-2">
                <button class="btn btn-sm btn-outline-danger" (click)="bloquearTodo(true)">Bloquear todo</button>
                <button class="btn btn-sm btn-outline-success" (click)="bloquearTodo(false)">Desbloquear todo</button>
              </div>
            </div>
            <div class="row g-2 mt-2">
              @for (t of trimestres; track t) {
                <div class="col-12 col-sm-4">
                  <div class="form-check form-switch">
                    <input class="form-check-input" type="checkbox" id="bloq{{ t }}" [checked]="bloqueos()[t]" (change)="cambiarBloqueo(t, $any($event.target).checked)">
                    <label class="form-check-label small" for="bloq{{ t }}">{{ t }}º trimestre · {{ bloqueos()[t] ? 'bloqueado' : 'editable' }}</label>
                  </div>
                </div>
              }
            </div>
            <div class="small text-muted mt-2">{{ bloqueoMsg() || 'El bloqueo afecta a los usuarios anónimos de ' + nombreUE() + '. El administrador siempre puede editar.' }}</div>
          </div>
          }

          @if (adminSeccion() === 'cuadros') {
          <h3 class="h6 mb-3"><i class="bi bi-table me-2"></i>Cuadros de {{ nombreUE() }} · edición con control total</h3>
          <div class="row g-3">
            @for (o of tipos; track o[0]) {
              <div class="col-md-4"><button class="btn menu-card w-100 p-4 text-start h-100" (click)="abrir(o[0])">
                <div class="fs-1 text-primary"><i class="bi {{ o[3] }}"></i></div><div class="fw-bold fs-5">{{ o[1] }}</div><div class="small">Editar con control total.</div>
              </button></div>
            }
          </div>
          }
        }
      </section>
    }

    <!-- 2. FORMULARIO POR GRADO -->
    @if (vista() === 'form') {
      <div class="row g-2 align-items-center mb-3">
        <div class="col-12 col-sm-auto order-2 order-sm-1">
          <button class="btn btn-danger btn-lg fw-bold shadow w-100" (click)="salir()"><i class="bi bi-arrow-left-circle-fill me-2"></i>Volver al Menú</button>
        </div>
        <div class="col-12 col-sm order-1 order-sm-2">
          <h2 class="h4 mb-0 text-center fw-bold text-uppercase">{{ nombreTipo() }}
            @if (admin()) { <span class="badge text-bg-warning ms-2">Administrador</span> }
          </h2>
        </div>
      </div>
      <div class="card card-body mb-3"><div class="row g-2 g-md-3 align-items-end">
        <div class="col-12 col-md-4"><label class="form-label small fw-bold">Seleccione el trimestre</label>
          <select class="form-select" (change)="cambiarTrim($any($event.target).value)">
            @for (t of trimestres; track t) { <option [value]="t" [selected]="trim() === t">{{ etiqueta(t) }}</option> }
          </select></div>
        <div class="col-12 col-md-4"><label class="form-label small fw-bold">Grado / Paralelo</label>
          <select class="form-select" (change)="grado.set($any($event.target).value)">
            @for (g of grados; track g) { <option [value]="g" [selected]="grado() === g">{{ g }}</option> }
          </select>
          @if (!conDatos(datos(), grado())) { <div class="small text-warning mt-1">Sin datos registrados para este grado</div> }
        </div>
        <div class="col-12 col-md-4"><button class="btn btn-primary w-100" (click)="cargar()">⟳ Cargar Datos</button></div>
      </div></div>

      @if (tipo() === 'temas' && trim() !== 1) {
        <div class="alert alert-info small py-2 mb-3">
          El casillero <b>T.PROG. ANUAL</b> se registra en el <b>1º trimestre</b> y se copia automáticamente al 2º y al 3º. Para modificarlo, edítalo en el 1º trimestre.
        </div>
      }

      @if (tipo() === 'promret') {
        <div class="row g-2 g-md-3 mb-3">
          <div class="col-12 col-md-4"><div class="card card-body bg-primary text-white"><small class="fw-bold">ESTUDIANTES EFECTIVOS</small>
            <input type="number" class="form-control" [value]="cur()['efec'] ?? ''" [disabled]="trimBloqueado()" (input)="set('efec', $any($event.target).value)" (wheel)="bloquearScroll($event)"></div></div>
          <div class="col-12 col-md-4"><div class="card card-body"><small class="fw-bold text-secondary">TOTAL PROMOVIDOS</small>
            <input type="number" class="form-control" [class.is-invalid]="bad(totCol())" [value]="cur()['t_prom'] ?? ''" [disabled]="trimBloqueado()" (input)="set('t_prom', $any($event.target).value)" (wheel)="bloquearScroll($event)"></div></div>
          <div class="col-12 col-md-4"><div class="card card-body"><small class="fw-bold text-secondary">TOTAL RETENIDOS</small>
            <input type="number" class="form-control" [class.is-invalid]="bad(totRetCol())" [value]="cur()['t_ret'] ?? ''" [disabled]="trimBloqueado()" (input)="set('t_ret', $any($event.target).value)" (wheel)="bloquearScroll($event)">
          </div></div>
        </div>
      }

      <div class="table-responsive rounded border bg-white"><table class="table table-sm table-bordered align-middle text-center bg-white small mb-0">
        <thead class="table-light"><tr>
          <th class="text-start position-sticky start-0 bg-light z-1">Área de Conocimiento</th>
          @for (c of cabecera(); track c.key) { <th>{{ tipo() === 'promedio' ? 'Promedio' : c.titulo }}</th> }
        </tr></thead>
        <tbody>
          @for (a of areasVisibles(); track a[0]) {
            <tr><td class="text-start fw-semibold position-sticky start-0 bg-white z-1">{{ a[1] }}</td>
              @for (c of colsDe(a[0]); track c.key) {
                <td [class.fw-bold]="!c.entrada">
                  @if (c.entrada) {
                    <input type="number" class="form-control form-control-sm text-center" [class.is-invalid]="bad(c)" [value]="cur()[c.key] ?? ''" [disabled]="trimBloqueado()" (input)="set(c.key, $any($event.target).value)" (wheel)="bloquearScroll($event)">
                  } @else { {{ fila()[c.key] }} }
                </td>
              }
            </tr>
          }
        </tbody>
      </table></div>

      @if (tipo() === 'promret') {
        <div class="card mt-3">
          <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div class="fw-bold"><i class="bi bi-person-x-fill me-2"></i>Registro de estudiantes reprobados · {{ grado() }}</div>
            <span class="badge text-bg-secondary">{{ reprobados().length }} registro(s)</span>
          </div>
          <div class="card-body">
            <p class="small text-muted mb-2">
              Registre una fila por estudiante y escriba la nota solo en el área o áreas que reprobó;
              deje en blanco las áreas que aprobó.
            </p>
            <div class="table-responsive reprobados-responsive">
              <table class="table table-sm table-bordered align-middle mb-2 reprobados-table">
                <thead class="table-light">
                  <tr>
                    <th style="width:44px">N°</th>
                    <th class="nombre-col">Apellidos y nombres</th>
                    @for (a of areasVisibles(); track a[0]) { <th class="area-col" [title]="a[1]">{{ a[1] }}</th> }
                    <th style="width:44px"></th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of reprobados(); track r.id; let i = $index) {
                    <tr>
                      <td class="text-center">{{ i + 1 }}</td>
                      <td>
                        <input class="form-control form-control-sm" [value]="r.nombre" [disabled]="trimBloqueado()"
                               (input)="setReprobado(i, 'nombre', $any($event.target).value)"
                               placeholder="Ej. Pérez López, Juan Carlos">
                      </td>
                      @for (a of areasVisibles(); track a[0]) {
                        <td>
                          <input type="number" min="0" max="100" class="form-control form-control-sm text-center"
                                 [class.is-invalid]="notaInvalida(r.notas[a[0]])" [value]="r.notas[a[0]]"
                                 [disabled]="trimBloqueado()" (input)="setReprobado(i, a[0], $any($event.target).value)"
                                 (wheel)="bloquearScroll($event)" [title]="a[1]">
                        </td>
                      }
                      <td class="text-center">
                        <button type="button" class="btn btn-sm btn-outline-danger" [disabled]="trimBloqueado()"
                                (click)="quitarReprobado(i)" title="Quitar fila"><i class="bi bi-trash3"></i></button>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td [attr.colspan]="areasVisibles().length + 3" class="text-center text-muted py-3">No hay estudiantes reprobados registrados en este grado.</td></tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <button type="button" class="btn btn-sm btn-outline-primary" [disabled]="trimBloqueado()" (click)="agregarReprobado()">
                <i class="bi bi-plus-lg me-1"></i>Agregar estudiante
              </button>
              <span class="small text-muted">Los cambios se guardan con el botón «Guardar Registro».</span>
            </div>
          </div>
        </div>
      }

      @if (tipo() === 'promedio') {
        <div class="row g-2 g-md-3 mb-3">
          <div class="col-12 col-md-6"><div class="card card-body"><small class="fw-bold text-secondary">PROMEDIO DE GRADO (automático)</small><div class="fs-4 fw-bold">{{ fila()['prom'] }}</div></div></div>
          <div class="col-12 col-md-6"><label class="form-label small fw-bold">Criterio de evaluación</label>
            <input class="form-control" [value]="cur()['crit'] ?? ''" [disabled]="trimBloqueado()" (input)="set('crit', $any($event.target).value)"></div>
        </div>
      }

      <div class="d-grid gap-2 d-sm-flex flex-sm-wrap align-items-sm-center mt-3">
        <button class="btn btn-primary" (click)="prepararVistaForm()">🖨 Vista Previa e Imprimir</button>
        <button class="btn btn-success" (click)="guardar()" [disabled]="trimBloqueado()">💾 Guardar Registro</button>
        <span class="small text-muted text-center text-sm-start w-100">{{ cargando() ? 'Procesando...' : msg() }}</span>
      </div>

      @if (guardado()) {
        <div class="alert alert-success mt-3 text-center">
          <div class="d-grid gap-2 d-sm-flex justify-content-sm-center">
            <button class="btn btn-primary" (click)="otro()">+ Registrar Otro Curso</button>
            <button class="btn btn-danger btn-lg fw-bold shadow" (click)="guardado.set(false); vista.set('menu')"><i class="bi bi-arrow-left-circle-fill me-2"></i>Volver al Menú Principal</button>
          </div>
        </div>
      }
    }
  </div>

  <!-- 3. VISTA PREVIA / IMPRESIÓN: el cuadro completo con el formato del Excel -->
  @if (vista() === 'previa') {
    <div class="no-print container-fluid bg-light border-bottom py-2">
      <div class="d-flex gap-2 align-items-center flex-wrap">
        <button class="btn btn-outline-secondary btn-sm" (click)="salir()">← Volver al Menú</button>
        <button class="btn btn-danger btn-sm" (click)="descargarPDF()" [disabled]="cargando()">⬇ PDF</button>
        @if (pdfPreparado()) {
          <span class="badge text-bg-danger">Vista previa · {{ nombreTipo() }} · {{ pdfTrim() === 0 ? '1º, 2º y 3º trimestre' : pdfTrim() + 'º trimestre' }}</span>
          @if (pdfTrim() === 0) {
            <button class="btn btn-danger btn-sm fw-bold" (click)="descargarPDFs()" [disabled]="cargando()">
              <i class="bi bi-download me-1"></i>Descargar los 3 PDF
            </button>
          }
        }
        <button class="btn btn-outline-primary btn-sm" (click)="window.print()">🖨 Imprimir</button>
      </div>
      <div class="d-flex gap-2 align-items-center flex-wrap mt-2">
        <label class="small mb-0">Gestión <input class="form-control form-control-sm d-inline-block w-auto" size="4" [value]="gestion()" (input)="gestion.set($any($event.target).value)"></label>
        <span class="small text-muted">{{ cargando() ? 'Generando...' : msg() }}</span>
      </div>
    </div>
    <!-- Una hoja por cada trimestre seleccionado (1, 2 y 3, o solo el elegido) -->
    @for (v of vistasPrevia(); track v.trim) {
    <div class="hoja" [attr.data-trim]="v.trim">
      <div class="cab">
        <img [src]="escudoUE()" alt="Escudo de la unidad educativa">
        <div>@for (l of v.titulos; track $index) { <div [class.b]="$index === 0">{{ l }}</div> }</div>
        <img [src]="img.retrato" alt="">
      </div>
      <table [class]="'cuadro ' + tipo()">
        <thead>
          <tr>
            <th class="grado" [attr.rowspan]="v.sub ? 3 : 2">GRADOS</th>
            @for (c of v.def.campos; track c.nombre) { <th class="campo" [attr.colspan]="c.areas.length * v.def.nArea">{{ c.nombre }}</th> }
            @if (v.sub) { <th class="campo" [attr.colspan]="v.def.total.length" rowspan="2">{{ tipo() === 'promret' ? 'TOTALES:' : 'TOTALES' }}</th> }
            @else { @for (c of v.def.total; track c.key) { <th class="rot" rowspan="2"><span>{{ c.titulo }}</span></th> } }
          </tr>
          <tr>
            @for (c of v.def.campos; track c.nombre) { @for (a of c.areas; track a.id) {
              <th [attr.colspan]="v.def.nArea" [class.rot]="!v.sub">@if (v.sub) { {{ a.nombre }} } @else { <span>{{ a.nombre }}</span> }</th>
            } }
          </tr>
          @if (v.sub) { <tr>@for (c of v.todas; track c.key) { <th class="rot"><span>{{ c.titulo }}</span></th> }</tr> }
        </thead>
        <tbody>
          @for (g of grados; track g; let i = $index) {
            <tr><th class="grado">{{ g }}</th>
              @for (c of v.todas; track c.key) { <td [class.pc]="c.titulo === '%'">{{ v.valorCelda(c, g, i) }}</td> }
            </tr>
          }
          <tr class="tot"><th class="grado">TOTALES</th>@for (c of v.todas; track c.key) { <td>{{ v.tot[c.key] }}</td> }</tr>
        </tbody>
      </table>
      <div class="pie">
        @switch (tipo()) {
          @case ('temas') { <div>PORCENTAJE DE TEMAS AVANZADOS: <b class="caja">{{ v.tot['t_pct'] }}</b></div> }
          @case ('promret') {
            <div>PORCENTAJE DE PROMOVIDOS: <b class="caja">{{ v.tot['t_pp'] }}</b></div>
            <div>PORCENTAJE DE RETENIDOS: <b class="caja">{{ v.tot['t_pr'] }}</b></div> }
          @case ('promedio') { <div>PROMEDIO <b class="caja">{{ v.tot['prom'] }}</b></div> }
        }
        <input class="lugar" [value]="lugar()" (input)="lugar.set($any($event.target).value)">
      </div>
    </div>

    <!-- Segunda hoja: registro nominal de reprobados, agrupado por grado -->
    @if (tipo() === 'promret') {
      <div class="hoja hoja-reprobados" [attr.data-trim]="v.trim">
        <div class="cab">
          <img [src]="escudoUE()" alt="Escudo de la unidad educativa">
          <div>
            @for (l of v.titulosReprobados; track $index) { <div [class.b]="$index === 0">{{ l }}</div> }
          </div>
          <img [src]="img.retrato" alt="">
        </div>
        <table class="cuadro reprobados">
          <thead>
            <tr>
              <th>N°</th><th class="nombre">APELLIDOS Y NOMBRES</th>
              @for (a of areasVisibles(); track a[0]) { <th class="rot-area">{{ a[1] }}</th> }
            </tr>
          </thead>
          <tbody>
            @for (g of v.reprobadosPorGrado; track g.grado) {
              <tr class="grado-fila"><th [attr.colspan]="areasVisibles().length + 2">GRADO {{ g.grado }}</th></tr>
              @for (r of g.filas; track r.id; let i = $index) {
                <tr>
                  <td>{{ i + 1 }}</td>
                  <td class="nombre">{{ r.nombre }}</td>
                  @for (a of areasVisibles(); track a[0]) { <td>{{ r.notas[a[0]] }}</td> }
                </tr>
              }
            } @empty {
              <tr><td [attr.colspan]="areasVisibles().length + 2">Sin estudiantes reprobados registrados en este trimestre.</td></tr>
            }
          </tbody>
        </table>
        <div class="pie">
          <div>Total de registros: <b class="caja">{{ v.totalReprobados }}</b></div>
          <input class="lugar" [value]="lugar()" (input)="lugar.set($any($event.target).value)">
        </div>
      </div>
    }
    }
  }

  <!-- 4. GRÁFICOS ESTADÍSTICOS DE LA UNIDAD EDUCATIVA -->
  @if (vista() === 'graficos') {
    <div class="container-fluid no-print">
      <div class="row g-2 align-items-center mb-3">
        <div class="col-12 col-sm-auto">
          <button class="btn btn-danger btn-lg fw-bold shadow w-100" (click)="salir()"><i class="bi bi-arrow-left-circle-fill me-2"></i>Volver al Menú</button>
        </div>
        <div class="col-12 col-sm">
          <h2 class="h5 mb-0 text-center text-sm-start">Gráficos Estadísticos · Unidad Educativa "{{ nombreUE() }}"</h2>
        </div>
        <div class="col-12 col-sm-auto">
          <label for="tipoGrafico" class="small text-muted me-2">Tipo de gráfico</label>
          <select id="tipoGrafico" class="form-select form-select-sm w-auto d-inline-block"
                  [value]="tipoGrafico()" [disabled]="cargando()"
                  (change)="cambiarTipoGrafico($any($event.target).value)">
            <option value="columna">Columna</option>
            <option value="linea">Línea</option>
            <option value="pastel">Pastel</option>
            <option value="barras">Barras horizontales</option>
            <option value="area">Área</option>
            <option value="dispersion">Dispersión XY</option>
            <option value="histograma">Histograma</option>
            <option value="combinado">Combinado</option>
          </select>
        </div>
        <div class="col-12 col-sm-auto">
          <label for="columnasGraficos" class="small text-muted me-2">Columnas</label>
          <select id="columnasGraficos" class="form-select form-select-sm w-auto d-inline-block"
                  [value]="columnasGraficos()" [disabled]="cargando()"
                  (change)="cambiarColumnas(+$any($event.target).value)">
            <option [value]="1">1 columna</option>
            <option [value]="2">2 columnas</option>
          </select>
        </div>
        @if (tipoGrafico() === 'pastel') {
          <div class="col-12 col-sm-auto">
            <label for="trimPastel" class="small text-muted me-2">Periodo</label>
            <select id="trimPastel" class="form-select form-select-sm w-auto d-inline-block" [value]="trimPastel()" [disabled]="cargando()"
                    (change)="cambiarTrimPastel(+$any($event.target).value)">
              <option [value]="0">1º trimestre</option>
              <option [value]="1">2º trimestre</option>
              <option [value]="2">3º trimestre</option>
              <option [value]="3">Anual</option>
            </select>
          </div>
        }
        <div class="col-12 col-sm-auto text-center">
          <span class="small text-muted">{{ cargando() ? 'Cargando datos...' : msg() }}</span>
        </div>
      </div>

      @if (tipoGrafico() === 'histograma') {
        <div class="row g-4"><div class="col-12"><div class="card h-100">
          <div class="card-header fw-bold"><i class="bi bi-bar-chart-fill me-2"></i>Distribución de frecuencias del promedio por grado</div>
          <div class="card-body py-2">
            <div style="height:320px"><canvas id="grafHistograma"></canvas></div>
            <div class="small text-secondary mt-2" style="white-space: pre-line; line-height:1.25">{{ resumenHistograma() }}</div>
          </div>
        </div></div></div>
      } @else {
        <div class="row g-4">
          <div [class]="columnasGraficos() === 1 ? 'col-12' : 'col-12 col-lg-6'"><div class="card h-100">
            <div class="card-header fw-bold">Generales por trimestre</div>
            <div class="card-body py-2"><div [style.height.px]="columnasGraficos() === 1 ? 380 : 320"><canvas id="grafGeneral"></canvas></div></div>
          </div></div>
          <div [class]="columnasGraficos() === 1 ? 'col-12' : 'col-12 col-lg-6'"><div class="card h-100">
            <div class="card-header fw-bold">Retenidos y aprobados</div>
            <div class="card-body py-2"><div [style.height.px]="columnasGraficos() === 1 ? 380 : 320"><canvas id="grafPromRet"></canvas></div></div>
          </div></div>
          <div [class]="columnasGraficos() === 1 ? 'col-12' : 'col-12 col-lg-6'"><div class="card h-100">
            <div class="card-header fw-bold">Temas programados y avanzados</div>
            <div class="card-body py-2"><div [style.height.px]="columnasGraficos() === 1 ? 380 : 320"><canvas id="grafTemas"></canvas></div></div>
          </div></div>
          <div [class]="columnasGraficos() === 1 ? 'col-12' : 'col-12 col-lg-6'"><div class="card h-100">
            <div class="card-header fw-bold">Promedios</div>
            <div class="card-body py-2"><div [style.height.px]="columnasGraficos() === 1 ? 380 : 320"><canvas id="grafPromedios"></canvas></div></div>
          </div></div>
        </div>
      }
      <div class="card mt-4">
        <div class="card-body">
          <div class="row g-2 align-items-center">
            <div class="col-12 col-md-auto"><label for="informeTrim" class="fw-bold mb-0">Descargar informe por trimestre:</label></div>
            <div class="col-12 col-sm-6 col-md-3">
              <select id="informeTrim" class="form-select" [value]="informeTrim()" (change)="informeTrim.set(+$any($event.target).value)">
                @for (t of trimestres; track t) { <option [value]="t">{{ t }}º trimestre</option> }
              </select>
            </div>
            <div class="col-12 col-sm-6 col-md-3">
              <button class="btn btn-primary w-100" (click)="descargarInformeWord()" [disabled]="generandoInforme()">
                {{ generandoInforme() ? 'Generando...' : '⬇ Descargar informe Word' }}
              </button>
            </div>
            <div class="col-12"><span class="small text-muted">{{ informeMsg() }}</span></div>
          </div>
        </div>
      </div>
    </div>
  }

  <!-- Eliminar U.E.: advertencia + respaldo obligatorio antes de borrar de Firestore y del panel -->
  @if (ueEliminar(); as ue) {
    <div class="modal d-block no-print" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="eliminarUETitulo" style="z-index:1060">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content shadow-lg">
          <div class="modal-header bg-warning-subtle border-warning">
            <h5 class="modal-title fw-bold" id="eliminarUETitulo">
              <i class="bi bi-exclamation-triangle-fill text-danger me-2"></i>Eliminar unidad educativa
            </h5>
            <button type="button" class="btn-close" aria-label="Cerrar" (click)="cancelarEliminarColegio()" [disabled]="eliminando()"></button>
          </div>
          <div class="modal-body">
            <p class="mb-2">Estás por eliminar la unidad educativa <strong>{{ ue.nombre }}</strong> <small class="text-muted">({{ ue.coleccion }})</small>.</p>
            <div class="alert alert-danger small">
              <i class="bi bi-exclamation-octagon-fill me-1"></i>
              Esta acción es <strong>irreversible</strong>: se borrarán todos sus cuadros y su configuración de la base de datos, y la unidad desaparecerá del panel del administrador.
            </div>
            <p class="fw-semibold mb-2">Paso 1 · Descarga el respaldo de su base de datos.</p>
            <button type="button" class="btn btn-outline-primary w-100" (click)="descargarRespaldoUE()" [disabled]="eliminando()">
              <i class="bi bi-download me-1"></i>{{ respaldoDescargado() ? 'Volver a descargar respaldo' : 'Descargar respaldo (.json)' }}
            </button>
            @if (respaldoDescargado()) {
              <div class="alert alert-success small mt-3 mb-0">
                <i class="bi bi-check-circle-fill me-1"></i>Respaldo descargado. Ahora puedes confirmar la eliminación.
              </div>
            } @else {
              <div class="form-text mt-2">Debes descargar el respaldo antes de poder eliminar la unidad.</div>
            }
            @if (respaldoMsg()) { <div class="small text-danger mt-2">{{ respaldoMsg() }}</div> }
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" (click)="cancelarEliminarColegio()" [disabled]="eliminando()">Cancelar</button>
            <button type="button" class="btn btn-danger fw-bold" (click)="eliminarColegio()"
                    [disabled]="!respaldoDescargado() || eliminando()">
              {{ eliminando() ? 'Eliminando...' : 'Sí, descargué el respaldo y deseo eliminar' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="modal-backdrop fade show no-print" style="z-index:1050"></div>
  }`,
  styles: [`
    /* Sin flechas de incremento/decremento en los campos numéricos */
    input[type='number'] { -moz-appearance: textfield; appearance: textfield; }
    input[type='number']::-webkit-outer-spin-button,
    input[type='number']::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    @keyframes toast-in { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
    .toast-guardado { animation: toast-in .2s ease-out; }
    .modal-guardado { position: fixed; inset: 0; z-index: 9998; display: flex; align-items: center; justify-content: center;
      background: rgba(2,12,27,.38); backdrop-filter: blur(2px); padding: 1rem; }
    .modal-guardado__card { background: #fff; border-radius: 18px; padding: 1.5rem 2rem; min-width: 270px; text-align: center;
      border: 1px solid rgba(255,255,255,.7); animation: toast-in .2s ease-out; }
    .modal-guardado__icon { font-size: 2.75rem; line-height: 1; color: #198754; margin-bottom: .5rem; }
    /* Encabezados de área en el registro de reprobados: texto pequeño y partido en líneas */
    .area-col { min-width: 74px; max-width: 92px; padding: .35rem .25rem !important;
      font-size: .66rem !important; line-height: 1.05; font-weight: 600; text-align: center;
      vertical-align: bottom; white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
    /* Formulario a todo el ancho y tabla ajustada para ver todas las columnas */
    .form-full { max-width: none !important; }
    .reprobados-table { table-layout: fixed; width: 100%; font-size: .8rem; }
    .reprobados-table th, .reprobados-table td { padding: .25rem .2rem !important; vertical-align: middle; }
    .reprobados-table .area-col { min-width: 0; max-width: none; font-size: .6rem !important; }
    .reprobados-table .nombre-col { width: 190px; }
    .reprobados-table input.form-control { padding: .2rem .3rem; font-size: .75rem; }
    @media (max-width: 768px) {
      .reprobados-table { min-width: 900px; }
      .reprobados-table .area-col { min-width: 74px; }
      .reprobados-table .nombre-col { min-width: 190px; }
    }
    .hoja { max-width: 1250px; margin: 12px auto; padding: 8px; background: #fff; font-family: Cambria, serif; }
    .cab { display: flex; align-items: center; justify-content: space-between; text-align: center; margin-bottom: 8px; }
    .cab img { height: 68px; flex-shrink: 0; } .cab > div { min-width: 0; overflow-wrap: anywhere; } .cab .b { font-weight: bold; font-size: 13pt; }
    .cuadro { width: 100%; table-layout: fixed; border-collapse: collapse; border: 3px double #000; text-align: center; font-size: 9pt; }
    .cuadro th, .cuadro td { border: 1px solid #000; padding: 0; height: 24px; overflow: hidden; overflow-wrap: anywhere; word-break: break-word; vertical-align: middle; }
    .cuadro th { font-weight: bold; } .cuadro th.grado { width: 48px; font-size: 11pt; }
    .cuadro th.campo { font-size: 9.5pt; height: auto; line-height: 1.1; padding: 2px 3px; }
    /* Texto vertical con transformación: html2canvas lo captura sin desordenar las letras.
       El ancho del span equivale a la altura de la celda, así el texto se ajusta y no se sale. */
    .rot { position: relative; overflow: hidden; }
    .rot span { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-90deg); transform-origin: center center; white-space: normal; text-align: center; line-height: 1.05; font-size: 8pt; word-break: break-word; }
    .temas .rot, .promedio .rot { height: 116px; } .promret .rot { height: 152px; }
    .temas .rot span, .promedio .rot span { width: 110px; } .promret .rot span { width: 144px; }
    .cuadro td.pc, .cuadro tr.tot td { font-weight: bold; } .cuadro tr.tot th, .cuadro tr.tot td { border-top: 3px double #000; }
    .cuadro.promret td.pc { white-space: nowrap; overflow-wrap: normal; word-break: keep-all; font-size: 6pt; line-height: 1; }
    .pie { margin: 10px 0 0 40%; font-size: 11pt; } .caja { display: inline-block; min-width: 64px; text-align: center; border: 3px double #000; padding: 1px 6px; }
    .lugar { border: 0; background: transparent; font: inherit; font-weight: bold; width: 320px; margin-top: 6px; }
    /* Segunda hoja: lista nominal de reprobados por grado */
    .hoja + .hoja { margin-top: 24px; page-break-before: always; break-before: page; }
    .cuadro.reprobados { table-layout: auto; font-size: 11pt; }
    .cuadro.reprobados th, .cuadro.reprobados td { height: auto; padding: 3px 6px; }
    .cuadro.reprobados tr.grado-fila th { background: #fff2cc; text-align: left; }
    .cuadro.reprobados td.nombre, .cuadro.reprobados th.nombre { text-align: left; }
    .cuadro.reprobados th.rot-area { font-size: 7pt; line-height: 1.05; width: 62px; }
    /* Fondo elegante aplicado a TODO el proyecto */
    body { margin: 0; min-height: 100vh; color: #0f172a;
      background-color: #06152b;
      background-image:
        linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px),
        radial-gradient(circle at 12% 8%, rgba(56,189,248,.32), transparent 42%),
        radial-gradient(circle at 88% 92%, rgba(168,85,247,.28), transparent 45%),
        linear-gradient(135deg, #06152b 0%, #0b2a4a 45%, #073b4c 100%);
      background-size: 36px 36px, 36px 36px, auto, auto, auto;
      background-attachment: fixed; }
    .app-panel { margin-top: 1rem; padding: 1.5rem !important; border-radius: 24px;
      background: rgba(255,255,255,.94); border: 1px solid rgba(255,255,255,.6);
      box-shadow: 0 24px 60px rgba(2,12,27,.3); backdrop-filter: blur(10px); }
    .container-fluid.no-print h2 { color: #fff; }
    .container-fluid.no-print .text-muted { color: rgba(255,255,255,.75) !important; }
    /* Menú principal: panel de cristal sobre el fondo global */
    .menu-panel { position: relative; overflow: hidden; border-radius: 28px; padding: 2.5rem 2rem 2rem; color: #fff;
      background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.18);
      box-shadow: 0 24px 60px rgba(2,12,27,.35); backdrop-filter: blur(6px); }
    .menu-panel__intro { position: relative; z-index: 1; text-align: center; margin-bottom: 2rem; }
    .menu-panel__badge { display: inline-flex; align-items: center; border-radius: 999px; padding: .4rem 1rem;
      background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.25); backdrop-filter: blur(8px);
      font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    .menu-panel__title { font-size: 2.2rem; font-weight: 800; margin: .9rem 0 .3rem; letter-spacing: -.02em;
      background: linear-gradient(90deg, #fff, #9ee7ff); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .menu-panel__subtitle { color: rgba(255,255,255,.72); margin: 0; }
    .menu-card { background: rgba(255,255,255,.93); border: 1px solid rgba(255,255,255,.55) !important; border-radius: 18px;
      color: #0f172a; box-shadow: 0 12px 30px rgba(0,0,0,.18); backdrop-filter: blur(10px);
      transition: transform .2s ease, box-shadow .2s ease, background .2s ease; }
    .menu-card:hover { transform: translateY(-6px); box-shadow: 0 20px 40px rgba(0,0,0,.28); background: #fff; color: #0f172a; }
    .menu-card .small { color: #475569 !important; }
    .menu-panel__pdf-controls { background: rgba(255,255,255,.09); border: 1px solid rgba(255,255,255,.22); border-radius: 16px; padding: .9rem; }
    .menu-panel__pdf-controls .form-label { color: rgba(255,255,255,.85); font-size: .7rem; text-transform: uppercase; letter-spacing: .08em; }
    .menu-panel__pdf-controls .form-select { background: rgba(255,255,255,.96); }
    @media (max-width: 576px) { .menu-panel { padding: 1.75rem 1rem 1.25rem; border-radius: 20px; } .menu-panel__title { font-size: 1.7rem; } }
    @page { size: letter landscape; margin: 12mm; }
    @media print { body { background: #fff !important; } .no-print { display: none !important; } .hoja { margin: 0; padding: 0; max-width: none; break-inside: avoid; page-break-inside: avoid; } }
  `],
})
export class AppComponent {
  window = window; img = IMG; grados = GRADOS; trimestres = TRIMESTRES; gid = gid; campos = CAMPOS_NOMBRES;
  tipos: [Tipo, string, string, string][] = [
    ['temas', 'Temas Programados', 'Registro anual, programado y avanzado.', 'bi-journal-check'],
    ['promedio', 'Promedios', 'Gestión y registro de promedios por área.', 'bi-calculator'],
    ['promret', 'Promovidos y Retenidos', 'Control de promovidos, retenidos y registro nominal de reprobados.', 'bi-person-check-fill'],
  ];

  vista = signal<'menu' | 'form' | 'previa' | 'graficos' | 'admin'>('menu');
  charts: any[] = [];
  tipoGrafico = signal<TipoGrafico>('columna');
  columnasGraficos = signal<1 | 2>(2);
  trimPastel = signal(3); // 0..2 = trimestres, 3 = promedio anual
  resumenPastel = signal(''); resumenHistograma = signal('');
  tipo = signal<Tipo>('temas');
  trim = signal(1); // 1º, 2º y 3º trimestre disponibles
  grado = signal('1ºA');
  gestion = signal('2026');
  lugar = signal('Bermejo, 08 de mayo de 2026');
  datos = signal<Record<string, Fila | undefined>>({}); // todos los grados del cuadro abierto
  msg = signal(''); cargando = signal(false); guardado = signal(false);
  toast = signal(''); private toastTimer: any;
  modalGuardado = signal(false); private modalGuardadoTimer: any;
  informeTrim = signal(1); generandoInforme = signal(false); informeMsg = signal('');
  pdfTipo = signal<Tipo>('temas'); pdfTrim = signal(0); pdfPreparado = signal(false); // 0 = todos los trimestres
  pdfHojas = signal<number[]>([]); // trimestres mostrados en la vista previa del menú
  pdfDatos = signal<Record<number, Record<string, Fila | undefined>>>({}); // datos leídos por trimestre
  correo = signal(''); clave = signal(''); // formulario de acceso administrador
  admin = computed(() => this.auth.esAdmin);
  // Cada hoja se calcula con sus propios datos para poder mostrar varios trimestres a la vez.
  pdfVistas = computed(() => this.pdfHojas().map(t => this.construirVistaHoja(t, this.pdfDatos()[t] ?? {})));
  // La vista previa abierta desde un formulario muestra solo el cuadro abierto.
  vistasPrevia = computed(() => this.pdfVistas().length
    ? this.pdfVistas()
    : [this.construirVistaHoja(this.trim(), this.datos())]);
  bloqueos = signal<Record<number, boolean>>({}); // edición bloqueada por trimestre
  bloqueoMsg = signal('');
  trimPreferido = signal(1); // trimestre que se abre por defecto en los formularios
  trimPrefMsg = signal('');
  areasCfg = signal<Area[]>(AREAS_POR_DEFECTO); // áreas de aprendizaje de la U.E. actual
  areasMsg = signal(''); areaNombre = signal(''); areaCampo = signal(CAMPOS_NOMBRES[0]);
  areasVisibles = computed(() => this.areasCfg().map(a => [a.id, a.nombre] as [string, string]));
  slugDefecto = SLUG_DEFECTO; // disponible en la plantilla para no ofrecer la papelera de la U.E. original
  colegios = signal<Record<string, Colegio>>({ [SLUG_DEFECTO]: { nombre: 'OSCAR ALFARO', coleccion: COLECCION_DEFECTO } });
  colegiosLista = computed(() => Object.entries(this.colegios()).map(([slug, c]) => ({ slug, ...c })));
  // Confirmación de eliminación: primero se descarga el respaldo y luego se borra de Firestore y del panel
  eliminandoSlug = signal<string | null>(null);
  ueEliminar = computed(() => this.colegios()[this.eliminandoSlug() ?? ''] ?? null);
  respaldoDescargado = signal(false);
  respaldoMsg = signal('');
  respaldando = signal(false);
  eliminando = signal(false);
  slugActual = signal(SLUG_DEFECTO);
  coleccion = signal(COLECCION_DEFECTO);
  nombreUE = computed(() => this.colegios()[this.slugActual()]?.nombre ?? 'OSCAR ALFARO');
  linkColegio = computed(() => this.linkPara(this.slugActual()));
  adminSeccion = signal<'unidades' | 'configuracion' | 'areas' | 'cuadros'>('unidades');
  nuevaUE = signal(''); colegiosMsg = signal(''); escudoNuevo = signal(''); importMsg = signal('');
  escudoEdicion = signal(''); escudoMsg = signal('');
  escudoUE = computed(() => this.colegios()[this.slugActual()]?.escudo || IMG.escudo);
  trimBloqueado = computed(() => !this.admin() && !!this.bloqueos()[this.trim()]);
  resumenGeneral = signal(''); resumenPromRet = signal(''); resumenTemas = signal(''); resumenPromedio = signal('');
  agregados: any = null;
  private replicarTimers = new Map<string, any>();

  // Todo lo que se ve se calcula solo a partir de lo escrito
  def = computed(() => definir(this.tipo(), this.trim(), this.admin(), this.areasCfg()));
  sub = computed(() => this.def().nArea > 1);
  todas = computed(() => [...this.def().cols, ...this.def().total]);
  filas = computed(() => this.grados.map(g => calcular(this.todas(), this.datos()[gid(g)] ?? {})));
  tot = computed(() => totales(this.todas(), this.filas()));
  titulos = computed(() => lineas(this.tipo(), this.trim(), this.gestion(), this.nombreUE()));
  cur = computed(() => this.datos()[gid(this.grado())] ?? {});              // lo escrito del grado actual
  fila = computed(() => this.filas()[this.grados.indexOf(this.grado())]);   // lo calculado del grado actual
  cabecera = computed(() => this.def().cols.slice(0, this.def().nArea));
  totCol = computed(() => this.def().total.find(c => c.key === 't_prom') as Col);
  totRetCol = computed(() => this.def().total.find(c => c.key === 't_ret') as Col);

  // Registro nominal de reprobados del grado abierto y de todo el trimestre (para la segunda hoja)
  reprobados = computed(() => reprobadosDe(this.cur()));
  reprobadosPorGrado = computed(() => GRADOS
    .map(g => ({ grado: g, filas: reprobadosDe(this.datos()[gid(g)]) }))
    .filter(x => x.filas.length));
  totalReprobados = computed(() => this.reprobadosPorGrado().reduce((s, g) => s + g.filas.length, 0));
  titulosReprobados = computed(() => {
    const titulos = lineas('promret', this.trim(), this.gestion(), this.nombreUE());
    const ord = ['PRIMER', 'SEGUNDO', 'TERCER'][this.trim() - 1];
    return [`REGISTRO DE ESTUDIANTES REPROBADOS POR GRADO · ${ord} TRIMESTRE GESTIÓN ${this.gestion()}`, ...titulos.slice(1)];
  });
  notaInvalida = (v?: string | null) => {
    const s = v ?? '';
    return s !== '' && (!isFinite(+s) || +s < 0 || +s > 100);
  };

  nombreTipo = () => this.tipos.find(t => t[0] === this.tipo())![1];
  etiqueta = (t: number) => ({ temas: 'T. AVANZ', promedio: 'PROM', promret: 'PROM Y RET' }[this.tipo()]) + ` ${t}º TRIM`;

  /** Calcula todas las celdas de una hoja a partir de los datos de su trimestre. */
  private construirVistaHoja(t: number, datos: Record<string, Fila | undefined>): VistaHoja {
    const def = definir(this.tipo(), t, this.admin(), this.areasCfg());
    const todas = [...def.cols, ...def.total];
    const filas = this.grados.map(g => calcular(todas, datos[gid(g)] ?? {}));
    const titulos = lineas(this.tipo(), t, this.gestion(), this.nombreUE());
    const reprobadosPorGrado = GRADOS
      .map(g => ({ grado: g, filas: reprobadosDe(datos[gid(g)]) }))
      .filter(x => x.filas.length);
    return {
      trim: t,
      def,
      sub: def.nArea > 1,
      todas,
      filas,
      tot: totales(todas, filas),
      titulos,
      titulosReprobados: this.tipo() === 'promret'
        ? [`REGISTRO DE ESTUDIANTES REPROBADOS POR GRADO · ${['PRIMER', 'SEGUNDO', 'TERCER'][t - 1]} TRIMESTRE GESTIÓN ${this.gestion()}`, ...titulos.slice(1)]
        : [],
      reprobadosPorGrado,
      totalReprobados: reprobadosPorGrado.reduce((s, g) => s + g.filas.length, 0),
      valorCelda: (c, g, i) => c.entrada && c.key !== 't_ret'
        ? (datos[gid(g)]?.[c.key] ?? '')
        : filas[i][c.key],
    };
  }

  colsDe = (id: string) => this.def().cols.filter(c => c.key === id || c.key.startsWith(id + '_'));
  // t_ret se registra a mano, pero se muestra su valor efectivo (registrado o calculado)
  valorCelda = (c: Col, g: string, i: number) =>
    c.entrada && c.key !== 't_ret' ? (this.datos()[gid(g)]?.[c.key] ?? '') : this.filas()[i][c.key];
  bad = (c: Col) => !!c.ok && !c.ok(this.fila());

  constructor(private fb: FirebaseService, private exp: ExportService, public auth: AuthService) {
    this.restaurarUbicacion();
    this.cargarColegios();
    // Mantiene la ventana del formulario aunque se actualice la página (F5/Actualizar).
    effect(() => {
      const vista = this.vista(), tipo = this.tipo(), trim = this.trim(), grado = this.grado();
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.hash = vista === 'form' ? `/form/${tipo}/${trim}/${encodeURIComponent(grado)}` : '';
      window.history.replaceState(null, '', url.toString());
    });
  }

  /** Recupera el cuadro, trimestre y grado abiertos después de recargar la página. */
  private restaurarUbicacion() {
    if (typeof window === 'undefined') return;
    const m = /^#\/form\/(temas|promret|promedio)\/([123])\/([^/]+)$/.exec(window.location.hash);
    if (!m) return;
    const grado = decodeURIComponent(m[3]);
    if (!GRADOS.includes(grado)) return;
    this.tipo.set(m[1] as Tipo);
    this.trim.set(+m[2]);
    this.grado.set(grado);
    this.vista.set('form');
  }

  // Un grado tiene datos si alguna de sus celdas tiene valor (los grados sembrados están vacíos)
  conDatos(datos: Record<string, Fila | undefined>, g: string) {
    const f = datos[gid(g)];
    return !!f && Object.values(f).some(v => v !== '' && v != null);
  }

  async abrir(t: Tipo) {
    this.pdfPreparado.set(false);
    this.pdfHojas.set([]);
    this.pdfDatos.set({});
    this.tipo.set(t);
    this.guardado.set(false);
    this.vista.set('form');
    await this.cargarAcceso();
    this.trim.set(this.trimPreferido());
    await this.cargar(true);
  }

  /** Vista previa desde el formulario: solo el cuadro y trimestre abiertos. */
  prepararVistaForm() {
    this.pdfHojas.set([]); this.pdfDatos.set({}); this.pdfPreparado.set(false);
    this.vista.set('previa');
  }

  abrirAdmin() { this.correo.set(''); this.clave.set(''); this.auth.error.set(''); this.vista.set('admin'); }
  async ingresar() { await this.auth.ingresar(this.correo(), this.clave()); }
  async salirAdmin() { await this.auth.salir(); }

  async cargarColegios() {
    try {
      const reg = await this.fb.leerColegios();
      this.colegios.set(reg);
      const param = new URLSearchParams(window.location.search).get('colegio')?.toLowerCase();
      const guardado = typeof localStorage !== 'undefined' ? localStorage.getItem('cuadros_colegio')?.toLowerCase() : null;
      const slug = param && reg[param] ? param : (guardado && reg[guardado] ? guardado : SLUG_DEFECTO);
      await this.cambiarColegio(slug, false);
    } catch {
      await this.cargarAcceso();
    }
  }

  linkPara(slug: string) {
    const url = new URL(window.location.href);
    url.search = ''; url.hash = '';
    if (slug !== SLUG_DEFECTO) url.searchParams.set('colegio', slug);
    return url.toString();
  }

  async cambiarColegio(slug: string, avisar = true) {
    const c = this.colegios()[slug];
    if (!c) return;
    this.slugActual.set(slug);
    this.coleccion.set(c.coleccion);
    this.escudoEdicion.set(c.escudo || '');
    this.escudoMsg.set('');
    if (typeof localStorage !== 'undefined') localStorage.setItem('cuadros_colegio', slug);
    const url = new URL(window.location.href);
    if (slug === SLUG_DEFECTO) url.searchParams.delete('colegio');
    else url.searchParams.set('colegio', slug);
    window.history.replaceState({}, '', url.toString());
    await this.cargarAcceso();
    if (this.vista() === 'form') await this.cargar();
    if (this.vista() === 'graficos') await this.abrirGraficos();
    if (avisar) this.mostrarToast(`U.E. ${this.nombreUE()}`);
  }

  copiarLink() {
    navigator.clipboard.writeText(this.linkColegio())
      .then(() => this.mostrarToast('Enlace copiado'))
      .catch(() => this.colegiosMsg.set('No se pudo copiar. Copia el enlace manualmente.'));
  }

  async elegirEscudo(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try { this.escudoNuevo.set(await this.reducirImagen(file)); }
    catch { this.colegiosMsg.set('No se pudo leer la imagen del escudo.'); }
  }

  async elegirEscudoUE(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      this.escudoEdicion.set(await this.reducirImagen(file));
      this.escudoMsg.set('Vista previa lista. Pulsa «Guardar escudo» para aplicar el cambio.');
    } catch {
      this.escudoMsg.set('No se pudo leer la imagen del escudo.');
    }
  }

  async guardarEscudoUE() {
    const slug = this.slugActual();
    const c: any = { ...this.colegios()[slug] };
    const escudo = this.escudoEdicion();
    if (escudo) c.escudo = escudo;
    else delete c.escudo;
    try {
      await this.fb.guardarColegios({ ...this.colegios(), [slug]: c });
      this.escudoMsg.set('Escudo actualizado en ' + this.nombreUE() + '.');
      this.mostrarToast('Escudo guardado');
    } catch (e: any) {
      this.escudoMsg.set('No se pudo guardar el escudo: ' + (e?.message ?? String(e)));
    }
  }

  async quitarEscudoUE() {
    this.escudoEdicion.set('');
    await this.guardarEscudoUE();
  }

  private reducirImagen(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = 240, h = 240;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
        const s = Math.min(w / img.width, h / img.height);
        ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagen inválida')); };
      img.src = url;
    });
  }

  async crearColegio() {
    const nombre = this.nuevaUE().trim();
    if (!nombre) { this.colegiosMsg.set('Escribe el nombre de la unidad educativa.'); return; }
    const slug = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
    if (this.colegios()[slug] || Object.values(this.colegios()).some(c => c.nombre.toUpperCase() === nombre.toUpperCase())) {
      this.colegiosMsg.set('Ya existe una unidad educativa con ese nombre.'); return;
    }
    this.colegiosMsg.set('Creando...');
    try {
      const { slug, colegio } = await this.fb.crearColegio(nombre, this.escudoNuevo() || undefined);
      const reg = { ...this.colegios(), [slug]: colegio };
      await this.fb.guardarColegios(reg);
      this.colegios.set(reg);
      this.nuevaUE.set(''); this.escudoNuevo.set('');
      this.colegiosMsg.set(`Creada. Enlace: ${this.linkPara(slug)}`);
      await this.cambiarColegio(slug);
    } catch (e: any) {
      console.error(e);
      const detalle = e?.code === 'permission-denied' ? 'permisos de Firestore' : (e?.message ?? String(e));
      this.colegiosMsg.set(`No se pudo crear la unidad educativa: ${detalle}`);
    }
  }

  private descargarJson(obj: any, nombre: string) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /** Descarga el respaldo JSON de una unidad: nombre, escudo y todos sus documentos. */
  private async descargarRespaldo(slug: string): Promise<boolean> {
    const c = this.colegios()[slug];
    if (!c) return false;
    const datos = await this.fb.leerColeccion(c.coleccion);
    this.descargarJson({ unidad: c.nombre, escudo: c.escudo, datos }, `respaldo-${slug}.json`);
    return true;
  }

  /** Botón del panel: respalda la unidad educativa seleccionada sin eliminarla. */
  async descargarRespaldoActual() {
    const slug = this.slugActual();
    if (!this.colegios()[slug] || this.respaldando()) return;
    this.respaldando.set(true);
    this.colegiosMsg.set('Generando respaldo de la unidad educativa...');
    try {
      await this.descargarRespaldo(slug);
      this.colegiosMsg.set(`Respaldo de "${this.nombreUE()}" descargado correctamente.`);
      this.mostrarToast('Respaldo descargado');
    } catch (e) {
      console.error(e);
      this.colegiosMsg.set('No se pudo generar el respaldo. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      this.respaldando.set(false);
    }
  }

  /** Abre la advertencia: la eliminación solo se habilita después de descargar el respaldo. */
  confirmarEliminarColegio(slug: string) {
    if (slug === SLUG_DEFECTO || !this.colegios()[slug]) return;
    this.eliminandoSlug.set(slug);
    this.respaldoDescargado.set(false);
    this.respaldoMsg.set('');
  }

  cancelarEliminarColegio() {
    if (this.eliminando()) return;
    this.eliminandoSlug.set(null);
    this.respaldoDescargado.set(false);
    this.respaldoMsg.set('');
  }

  async descargarRespaldoUE() {
    const slug = this.eliminandoSlug();
    if (!slug) return;
    this.respaldoMsg.set('');
    try {
      this.respaldoDescargado.set(await this.descargarRespaldo(slug));
    } catch (e) {
      console.error(e);
      this.respaldoDescargado.set(false);
      this.respaldoMsg.set('No se pudo generar el respaldo. Revisa tu conexión e inténtalo de nuevo.');
    }
  }

  async eliminarColegio() {
    const slug = this.eliminandoSlug();
    const c = slug ? this.colegios()[slug] : null;
    if (!slug || !c || !this.respaldoDescargado() || this.eliminando()) return;
    this.eliminando.set(true);
    this.colegiosMsg.set('Eliminando unidad educativa...');
    try {
      // 1) se borran los documentos de su colección en la base de datos
      await this.fb.borrarColegio(c.coleccion);
      // 2) se quita del registro central: desaparece del panel del administrador
      const reg = { ...this.colegios() };
      delete reg[slug];
      await this.fb.guardarColegios(reg);
      this.colegios.set(reg);
      if (this.slugActual() === slug) await this.cambiarColegio(SLUG_DEFECTO, false);
      this.eliminandoSlug.set(null);
      this.respaldoDescargado.set(false);
      this.colegiosMsg.set(`Unidad educativa "${c.nombre}" eliminada del panel y de la base de datos.`);
      this.mostrarToast('Unidad educativa eliminada');
    } catch (e) {
      console.error(e);
      this.colegiosMsg.set('No se pudo eliminar la unidad educativa. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      this.eliminando.set(false);
    }
  }

  async importarJson(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.importMsg.set('Importando...');
    try {
      const obj = JSON.parse(await file.text());
      const datos = obj.datos ?? obj;
      const nombre = String(obj.unidad ?? '').trim();
      if (nombre) {
        const existente = Object.entries(this.colegios())
          .find(([, c]) => c.nombre.toUpperCase() === nombre.toUpperCase());
        if (existente) {
          await this.cambiarColegio(existente[0], false);
        } else {
          const { slug, colegio } = await this.fb.crearColegio(nombre, obj.escudo);
          const reg = { ...this.colegios(), [slug]: colegio };
          await this.fb.guardarColegios(reg);
          this.colegios.set(reg);
          await this.cambiarColegio(slug, false);
        }
      } else if (obj.escudo) {
        const reg = { ...this.colegios(), [this.slugActual()]: { ...this.colegios()[this.slugActual()], escudo: obj.escudo } };
        await this.fb.guardarColegios(reg);
        this.colegios.set(reg);
      }
      const limpio = Object.fromEntries(Object.entries(datos)
        .filter(([k]) => IDS_CUADRO.includes(k)));
      if (!Object.keys(limpio).length) throw new Error('El JSON no contiene cuadros válidos');
      await this.fb.importarDatos(limpio, this.coleccion());
      await this.cargarAcceso();
      if (this.vista() === 'form') await this.cargar();
      if (this.vista() === 'graficos') await this.abrirGraficos();
      this.importMsg.set('Base de datos importada correctamente.');
      this.mostrarToast('Base de datos importada');
    } catch (err) {
      console.error(err);
      this.importMsg.set('No se pudo importar el JSON. Revisa el formato del archivo.');
    }
    input.value = '';
  }

  async agregarArea() {
    const nombre = this.areaNombre().trim();
    if (!nombre) { this.areasMsg.set('Escribe el nombre del área.'); return; }
    const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 6) || 'area';
    let id = base, i = 2;
    while (this.areasCfg().some(a => a.id === id)) id = base + i++;
    await this.guardarAreasCfg([...this.areasCfg(), { id, nombre: nombre.toUpperCase(), campo: this.areaCampo() }]);
    this.areaNombre.set('');
  }

  async quitarArea(id: string) {
    await this.guardarAreasCfg(this.areasCfg().filter(a => a.id !== id));
  }

  private async guardarAreasCfg(areas: Area[]) {
    this.areasCfg.set(areas);
    this.areasMsg.set('Guardando...');
    try {
      await this.fb.guardarAreas(areas, this.coleccion());
      this.areasMsg.set('Áreas guardadas.');
    } catch {
      this.areasMsg.set('No se pudieron guardar las áreas.');
    }
  }

  async cargarAcceso() {
    try {
      const acceso = await this.fb.leerAcceso(this.coleccion());
      this.bloqueos.set(acceso.bloqueos);
      this.trimPreferido.set(acceso.trimPreferido);
      this.areasCfg.set(acceso.areas);
    } catch { /* sin conexión: se permite editar y se usan los valores por defecto */ }
  }
  async cambiarTrimPreferido(t: number) {
    this.trimPreferido.set(t);
    this.trimPrefMsg.set('Guardando...');
    try {
      await this.fb.guardarTrimPreferido(t, this.coleccion());
      this.trimPrefMsg.set('Trimestre preferido guardado.');
    } catch {
      this.trimPrefMsg.set('No se pudo guardar el trimestre preferido.');
    }
  }
  async cambiarBloqueo(t: number, v: boolean) {
    this.bloqueos.update(b => ({ ...b, [t]: v }));
    await this.guardarBloqueos();
  }
  async bloquearTodo(v: boolean) {
    const b: Record<number, boolean> = {};
    TRIMESTRES.forEach(t => { b[t] = v; });
    this.bloqueos.set(b);
    await this.guardarBloqueos();
  }
  private async guardarBloqueos() {
    this.bloqueoMsg.set('Guardando...');
    try {
      await this.fb.guardarBloqueos(this.bloqueos(), this.coleccion());
      this.bloqueoMsg.set('Estado de bloqueo guardado.');
    } catch {
      this.bloqueoMsg.set('No se pudo guardar el estado de bloqueo.');
    }
  }

  salir() { this.charts.forEach(c => c.destroy()); this.charts = []; this.pdfPreparado.set(false); this.pdfHojas.set([]); this.pdfDatos.set({}); this.vista.set('menu'); }

  // Agregados a nivel de Unidad Educativa (los 12 grados) para cada trimestre
  private async obtenerAgregados() {
    const docs: Record<string, any> = {};
    for (const tp of ['temas', 'promret', 'promedio'] as Tipo[]) {
      for (const t of TRIMESTRES) docs[`${tp}_${t}`] = await this.fb.leer(`${tp}_${t}`, this.coleccion()).catch(() => null);
    }
    const columnas = (tp: Tipo, t: number) => {
      const df = definir(tp, t, this.admin(), this.areasCfg());
      return [...df.cols, ...df.total];
    };
    const filasDe = (tp: Tipo, t: number) => GRADOS.map(g =>
      calcular(columnas(tp, t), docs[`${tp}_${t}`]?.['datos']?.[gid(g)] ?? {}));
    const total = (tp: Tipo, t: number) => totales(columnas(tp, t), filasDe(tp, t));
    const temas = TRIMESTRES.map(t => total('temas', t));
    const promret = TRIMESTRES.map(t => total('promret', t));
    // El cuadro guarda el promedio de cada grado redondeado; aquí se promedia sin redondear
    // para mostrar el promedio general de la Unidad Educativa con dos decimales.
    const promedio = TRIMESTRES.map(t => {
      const vals = filasDe('promedio', t).map(f => f['prom']).filter(v => v !== '' && v != null).map(Number);
      return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : 0;
    });
    const filas = TRIMESTRES.map((t, i) => ({
      temas: filasDe('temas', t), promret: filasDe('promret', t), promedio: filasDe('promedio', t),
    }));
    return { temas, promret, promedio, filas };
  }

  /** Separa el resumen "TÍTULO\nvalor\n...\n\nTÍTULO..." en bloques para mostrarlo en columnas. */
  columnasResumen(texto: string): { titulo: string; lineas: string[] }[] {
    return texto.split('\n\n').map(bloque => {
      const [titulo, ...lineas] = bloque.split('\n');
      return { titulo, lineas };
    });
  }

  /** Cambia el tipo de gráfico redibujando con los datos ya cargados. */
  cambiarTipoGrafico(tipo: string) {
    if (!TIPOS_GRAFICO.includes(tipo as TipoGrafico) || tipo === this.tipoGrafico() || this.cargando()) return;
    this.tipoGrafico.set(tipo as TipoGrafico);
    void this.abrirGraficos(false);
  }

  cambiarTrimPastel(trim: number) {
    if (![0, 1, 2, 3].includes(trim) || trim === this.trimPastel() || this.cargando()) return;
    this.trimPastel.set(trim);
    void this.abrirGraficos(false);
  }

  /** Cambia entre una y dos columnas de gráficos sin recargar los datos. */
  cambiarColumnas(n: number) {
    if (n !== 1 && n !== 2) return;
    this.columnasGraficos.set(n as 1 | 2);
    setTimeout(() => this.charts.forEach(c => c.resize()), 30);
  }

  async abrirGraficos(recargarDatos = true) {
    this.vista.set('graficos');
    this.cargando.set(true); this.msg.set('Cargando datos...');
    this.charts.forEach(c => c.destroy()); this.charts = [];
    await new Promise(r => setTimeout(r, recargarDatos ? 300 : 30));
    try {
      if (recargarDatos || !this.agregados) this.agregados = await this.obtenerAgregados();
      const { temas, promret, promedio }: { temas: Fila[]; promret: Fila[]; promedio: number[]; filas: any[] } = this.agregados;
      const num = (v: any) => +(String(v ?? '').replace('%', '')) || 0;
      // Temas: el valor anual es la SUMA de los tres trimestres (33 + 34 + 33 = 100),
      // no el promedio. El resto de series conservan su media anual.
      const media = (v: number[]) => v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : 0;
      const conMedia = (v: number[]) => [...v, media(v)];
      const suma = (v: number[]) => v.reduce((a, b) => a + b, 0);
      const conSuma = (v: number[]) => [...v, suma(v)];
      const tpctTrimestres = temas.map(x => num(x['t_pct']));
      const tpct = [...tpctTrimestres, suma(tpctTrimestres)];
      const tpctNoAvanz = [
        ...tpctTrimestres.map((avanzados, i) => Math.max(0, PESOS_TRIMESTRE[i] - avanzados)),
        Math.max(0, 100 - tpct[3]),
      ];
      const tprog = conSuma(temas.map(x => num(x['t_prog'])));
      const tavanz = conSuma(temas.map(x => num(x['t_avanz'])));
      const pp = conMedia(promret.map(x => num(x['t_pp'])));
      const pr = conMedia(promret.map(x => num(x['t_pr'])));
      const paprob = conMedia(promret.map(x => num(x['t_prom'])));
      const pret = conMedia(promret.map(x => num(x['t_ret'])));
      const pro = conMedia(promedio.map(x => Number(x)));
      const etiquetas = [...TRIMESTRES.map(t => `${t}º TRIM`), 'ANUAL'];
      const porTrim = (fn: (i: number) => string) => [
        ...TRIMESTRES.map((t, i) => `${t}º TRIMESTRE\n${fn(i)}`),
        `ANUAL\n${fn(3)}`,
      ].join('\n\n');
      this.resumenGeneral.set(porTrim(i => [
        `Temas Avanzados ${Math.round(tpct[i])}%`,
        `Promovidos ${Math.round(pp[i])}%`,
        `Retenidos ${Math.round(pr[i])}%`,
      ].join('\n')));
      this.resumenPromRet.set(porTrim(i => [
        `Aprobados ${Math.round(pp[i])}%`,
        `Retenidos ${Math.round(pr[i])}%`,
      ].join('\n')));
      this.resumenTemas.set(porTrim(i => [
        `Avanzados ${Math.round(tpct[i])}%`,
        `No avanzados ${Math.round(tpctNoAvanz[i])}%`,
      ].join('\n')));
      this.resumenPromedio.set(porTrim(i => `Promedio ${pro[i].toFixed(2)}`));

      const { Chart, registerables } = await import('chart.js');
      Chart.register(...registerables);
      const crear = (id: string, config: any) => {
        const el = document.getElementById(id) as HTMLCanvasElement | null;
        if (el) this.charts.push(new Chart(el, config));
      };
      const tipo = this.tipoGrafico();
      const unaColumna = this.columnasGraficos() === 1;
      Chart.defaults.font.size = unaColumna ? 11 : 10;
      const etiquetasChart = tipo === 'barras'
        ? ['1º TRIMESTRE', '2º TRIMESTRE', '3º TRIMESTRE', 'ANUAL']
        : ['1º TRIM', '2º TRIM', '3º TRIM', 'ANUAL'];
      const esBarra = tipo === 'columna' || tipo === 'barras';
      const esCombo = tipo === 'combinado';
      const esPunto = tipo === 'dispersion';
      const rgba = (hex: string, a = 1) =>
        `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
      // La dispersión usa el trimestre como eje X numérico; "ANUAL" no es un periodo, por eso se omite.
      const puntos = (v: number[]) => v.slice(0, 3).map((y, i) => ({ x: i + 1, y }));

      const opciones = (max?: number, conPorcentaje = false): any => {
        const base: any = {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom' as const } },
          // Espacio reservado para dibujar el resumen alineado con cada categoría.
          layout: tipo === 'barras'
            ? { padding: { left: 120, right: 8, top: 4, bottom: 4 } }
            : { padding: { bottom: unaColumna ? 100 : 82, top: 4 } },
        };
        if (esPunto) {
          base.scales = {
            x: { type: 'linear', min: 0.5, max: 3.5, ticks: { callback: (v: any) => `${v}º` } },
            y: { beginAtZero: true, ...(max ? { max } : {}) },
            ...(conPorcentaje ? { y1: { position: 'right' as const, beginAtZero: true, max: 100, grid: { drawOnChartArea: false } } } : {}),
          };
        } else if (tipo === 'barras') {
          base.indexAxis = 'y';
          base.scales = {
            x: { beginAtZero: true, ...(max ? { max } : {}) },
            y: { ticks: { display: false }, grid: { display: false } },
          };
        } else {
          base.scales = {
            y: { beginAtZero: true, ...(max ? { max } : {}) },
            ...(conPorcentaje ? { y1: { position: 'right' as const, beginAtZero: true, max: 100, grid: { drawOnChartArea: false } } } : {}),
          };
        }
        return base;
      };

      // Escribe el valor numérico sobre cada barra, línea o punto.
      const etiquetasValores = (formato: (v: number, ds: any, di: number, i: number) => string, horizontal = false) => ({
        id: 'etiquetasValores',
        afterDatasetsDraw(chart: any) {
          const ctx = chart.ctx;
          ctx.save();
          ctx.font = 'bold 9px Arial';
          ctx.fillStyle = '#212529';
          ctx.textAlign = horizontal ? 'right' : 'center';
          ctx.textBaseline = horizontal ? 'middle' : 'bottom';
          chart.data.datasets.forEach((ds: any, di: number) => {
            const meta = chart.getDatasetMeta(di);
            if (meta.hidden) return;
            meta.data.forEach((elem: any, i: number) => {
              const valor = horizontal ? Number(ds.data[i]) : Number(ds.data[i]?.y ?? ds.data[i]);
              const texto = isFinite(valor) ? formato(valor, ds, di, i) : '';
              if (!texto) return;
              if (horizontal) ctx.fillText(texto, elem.x - 6, elem.y);
              else ctx.fillText(texto, elem.x, Math.max(elem.y - 6 - di * 11, 11));
            });
          });
          ctx.restore();
        },
      });

      const etiquetasArco = (formato: (v: number) => string) => ({
        id: 'etiquetasArco',
        afterDatasetsDraw(chart: any) {
          const ctx = chart.ctx;
          ctx.save();
          ctx.font = 'bold 10px Arial';
          ctx.fillStyle = '#0f172a';
          ctx.shadowColor = 'rgba(255,255,255,.85)';
          ctx.shadowBlur = 3;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          chart.data.datasets.forEach((ds: any, di: number) => {
            const meta = chart.getDatasetMeta(di);
            if (meta.hidden) return;
            meta.data.forEach((elem: any, i: number) => {
              const valor = Number(ds.data[i]);
              if (!isFinite(valor) || !valor) return;
              const angulo = (elem.startAngle + elem.endAngle) / 2;
              const radio = (elem.outerRadius + elem.innerRadius) / 2;
              ctx.fillText(formato(valor), elem.x + Math.cos(angulo) * radio, elem.y + Math.sin(angulo) * radio);
            });
          });
          ctx.restore();
        },
      });

      // Dibuja cada bloque del resumen alineado con su categoría: debajo de la barra/punto
      // (o a la izquierda de la barra en el modo horizontales).
      const resumenCanvas = (texto: string) => {
        const bloques = this.columnasResumen(texto);
        return {
          id: 'resumenCanvas',
          afterDraw: (chart: any) => {
            const ctx = chart.ctx;
            // En una columna el canvas es más ancho: el texto crece, pero se limita en móviles.
            const factor = Math.min(1.3, Math.max(0.8, chart.width / (unaColumna ? 900 : 560)));
            const tamTitulo = Math.round((unaColumna ? 12 : 9) * factor);
            const tamLinea = Math.round((unaColumna ? 11 : 9) * factor);
            const salto = tamLinea + 4;
            const inferior = (chart.options.layout?.padding as any)?.bottom ?? 82;
            ctx.save();
            ctx.textBaseline = 'top';
            (esPunto ? bloques.slice(0, 3) : bloques).forEach((bloque, i) => {
              const x = tipo === 'barras'
                ? chart.chartArea.left - 10
                : tipo === 'pastel' ? chart.width * (i + 0.5) / 4
                : esPunto ? chart.scales.x.getPixelForValue(i + 1) : chart.scales.x.getPixelForValue(i);
              const y = tipo === 'barras'
                ? chart.scales.y.getPixelForValue(i) - (tamTitulo + 4)
                : chart.height - inferior + 2;
              ctx.textAlign = tipo === 'barras' ? 'right' : 'center';
              ctx.font = `bold ${tamTitulo}px Arial`; ctx.fillStyle = '#212529';
              ctx.fillText(bloque.titulo, x, y);
              ctx.font = `${tamLinea}px Arial`; ctx.fillStyle = '#6c757d';
              bloque.lineas.forEach((linea, j) => ctx.fillText(linea, x, y + tamTitulo + 3 + j * salto));
            });
            ctx.restore();
          },
        };
      };

      const barra = (label: string, data: number[], hex: string) => ({
        type: 'bar', label, data, backgroundColor: rgba(hex, 0.9), borderRadius: 3,
      });
      const linea = (label: string, data: number[], hex: string, extra: any = {}) => ({
        type: esPunto ? 'scatter' : 'line',
        label,
        data: esPunto ? puntos(data) : data,
        ...(esPunto
          ? { backgroundColor: hex, borderColor: hex, pointRadius: 5 }
          : { borderColor: hex, backgroundColor: rgba(hex, tipo === 'area' ? 0.3 : 1), tension: 0.3, pointRadius: 3, fill: tipo === 'area' }),
        ...extra,
      });
      const serie = (label: string, data: number[], hex: string, extra: any = {}) =>
        (esBarra || esCombo) ? barra(label, data, hex) : linea(label, data, hex, extra);
      const rootType = esPunto ? 'scatter' : (esBarra || esCombo ? 'bar' : 'line');

      if (tipo === 'pastel') {
        // Los cuatro gráficos se muestran como pastel del periodo elegido, con partes que suman 100%.
        const i = this.trimPastel();
        const crearPastel = (id: string, etiquetasPie: string[], valores: number[], colores: string[], resumen: string) =>
          crear(id, {
            type: 'pie',
            plugins: [etiquetasArco(v => `${Math.round(v)}%`), resumenCanvas(resumen)],
            data: { labels: etiquetasPie, datasets: [{
              data: valores, backgroundColor: colores, borderColor: '#fff', borderWidth: 2,
            }] },
            options: {
              responsive: true, maintainAspectRatio: false,
              layout: { padding: { bottom: unaColumna ? 100 : 82, top: 4 } },
              plugins: { legend: { position: 'bottom' as const } },
            },
          });
        const totalEst = paprob[i] + pret[i];
        const promPie = totalEst > 0 ? +(paprob[i] / totalEst * 100).toFixed(2) : 0;
        const retPie = totalEst > 0 ? +(pret[i] / totalEst * 100).toFixed(2) : 0;
        const avanz = tpct[i];
        const promedioPie = pro[i];

        crearPastel('grafGeneral', ['Avanzados', 'No avanzados'], [avanz, tpctNoAvanz[i]],
          ['#0d6efd', '#cfe2ff'], this.resumenGeneral());
        crearPastel('grafPromRet', ['Promovidos', 'Retenidos'], [promPie, retPie],
          ['#198754', '#dc3545'], this.resumenPromRet());
        crearPastel('grafTemas', ['Avanzados', 'No avanzados'], [avanz, tpctNoAvanz[i]],
          ['#6610f2', '#e5dcfb'], this.resumenTemas());
        crearPastel('grafPromedios', ['Promedio', 'Complemento'], [promedioPie, +(100 - promedioPie).toFixed(2)],
          ['#fd7e14', '#ffe5cc'], this.resumenPromedio());
      } else if (tipo === 'histograma') {
        // Frecuencias de los promedios por grado, agrupados en rangos de 10 puntos.
        const notas: number[] = (this.agregados.filas ?? []).flatMap((f: any) =>
          (f.promedio ?? []).map((r: any) => Number(r['prom'])).filter((v: number) => isFinite(v) && v > 0));
        const bins = Array(10).fill(0) as number[];
        notas.forEach(v => { bins[Math.min(9, Math.max(0, Math.floor(v / 10)))]++; });
        this.resumenHistograma.set(notas.length
          ? `Se analizaron ${notas.length} promedios (12 grados × 3 trimestres). Cada barra agrupa un rango de 10 puntos.`
          : 'No hay promedios registrados para construir el histograma.');
        crear('grafHistograma', {
          type: 'bar',
          data: {
            labels: bins.map((_, i) => i === 9 ? '90-100' : `${i * 10}-${i * 10 + 9}`),
            datasets: [{ label: 'Cantidad de grados', data: bins, backgroundColor: '#0d6efd', barPercentage: 1, categoryPercentage: 1 }],
          },
          options: {
            responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
            scales: { x: { title: { display: true, text: 'Rango de promedio' } }, y: { beginAtZero: true, ticks: { precision: 0 } } },
          },
        });
      } else {
        const dsGenerales = esBarra
          ? [barra('% Temas avanzados', tpct, '#0d6efd'), barra('% Promovidos', pp, '#198754'), barra('% Retenidos', pr, '#dc3545')]
          : esCombo
            ? [barra('% Temas avanzados', tpct, '#0d6efd'), barra('% Promovidos', pp, '#198754'), barra('% Retenidos', pr, '#dc3545'),
               linea('Promedio general', pro, '#fd7e14', { yAxisID: 'y1', borderDash: [6, 4] })]
            : [serie('% Temas avanzados', tpct, '#0d6efd'), serie('% Promovidos', pp, '#198754'), serie('% Retenidos', pr, '#dc3545')];
        const dsPromRet = [
          serie('Aprobados', paprob, '#198754'),
          serie('Retenidos', pret, '#dc3545'),
          ...(esBarra ? [] : [
            linea('% Aprobados', pp, '#146c43', { yAxisID: 'y1', borderDash: [5, 4] }),
            linea('% Retenidos', pr, '#b02a37', { yAxisID: 'y1', borderDash: [5, 4] }),
          ]),
        ];
        const dsTemas = [
          serie('Programados', tprog, '#0d6efd'),
          serie('Avanzados', tavanz, '#6610f2'),
          ...(esBarra ? [] : [
            linea('% Avanzados', tpct, '#3a0ca3', { yAxisID: 'y1', borderDash: [5, 4] }),
            linea('% No avanzados', tpctNoAvanz, '#495057', { yAxisID: 'y1', borderDash: [2, 4] }),
          ]),
        ];
        const dsPromedios = esCombo
          ? [barra('Promedio general', pro, '#fd7e14'), linea('% Temas avanzados', tpct, '#6610f2', { yAxisID: 'y1', borderDash: [5, 4] })]
          : [serie('Promedio general', pro, '#fd7e14')];
        const etiquetasFinal = esPunto ? undefined : etiquetasChart;

        crear('grafGeneral', {
          type: rootType,
          plugins: [etiquetasValores(v => `${Math.round(v)}%`, tipo === 'barras'), resumenCanvas(this.resumenGeneral())],
          data: { labels: etiquetasFinal, datasets: dsGenerales }, options: opciones(100, esCombo),
        });
        crear('grafPromRet', {
          type: rootType,
          plugins: [etiquetasValores((v, ds) => ds.yAxisID === 'y1' ? '' : String(Math.round(v)), tipo === 'barras'), resumenCanvas(this.resumenPromRet())],
          data: { labels: etiquetasFinal, datasets: dsPromRet }, options: opciones(undefined, !esBarra),
        });
        crear('grafTemas', {
          type: rootType,
          plugins: [etiquetasValores((v, ds) => ds.yAxisID === 'y1' ? '' : String(Math.round(v)), tipo === 'barras'), resumenCanvas(this.resumenTemas())],
          data: { labels: etiquetasFinal, datasets: dsTemas }, options: opciones(undefined, !esBarra),
        });
        crear('grafPromedios', {
          type: rootType,
          plugins: [etiquetasValores(v => v.toFixed(2), tipo === 'barras'), resumenCanvas(this.resumenPromedio())],
          data: { labels: etiquetasFinal, datasets: dsPromedios }, options: opciones(100, esCombo),
        });
      }
      this.msg.set('');
    } catch (e) { console.error(e); this.msg.set('No se pudieron cargar los gráficos'); }
    this.cargando.set(false);
  }

  /** Captura los gráficos con tamaño de escritorio para insertarlos igual en el Word del celular. */
  private async capturarGraficosEscritorio(ids: string[]) {
    const { Chart } = await import('chart.js');
    const cont = document.createElement('div');
    cont.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;height:380px;visibility:hidden;pointer-events:none;';
    document.body.appendChild(cont);
    const capturas: { data: Uint8Array; alto: number }[] = [];
    const altoBase = this.columnasGraficos() === 1 ? 380 : 320;
    try {
      for (const id of ids) {
        const original = this.charts.find(c => c?.canvas?.id === id);
        if (!original) continue;
        const canvas = document.createElement('canvas');
        canvas.width = 1100;
        canvas.height = id === 'grafHistograma' ? 320 : altoBase;
        cont.appendChild(canvas);
        const cfg = original.config as any;
        const copia = new Chart(canvas, {
          type: cfg.type,
          data: JSON.parse(JSON.stringify(cfg.data)),
          options: { ...cfg.options, responsive: false, maintainAspectRatio: false, animation: false },
          plugins: cfg.plugins,
        });
        copia.update('none');
        await new Promise(r => requestAnimationFrame(r));
        const base64 = canvas.toDataURL('image/png').split(',')[1] ?? '';
        capturas.push({
          data: Uint8Array.from(atob(base64), ch => ch.charCodeAt(0)),
          alto: canvas.height,
        });
        copia.destroy();
        canvas.remove();
      }
    } finally {
      cont.remove();
    }
    return capturas;
  }

  /** Genera el informe desde el menú: prepara los gráficos y vuelve al menú al terminar. */
  async descargarInformeDesdeMenu() {
    this.generandoInforme.set(true);
    const vistaAnterior = this.vista();
    try {
      // El Word incluye los gráficos; si se descarga desde el menú aún no están montados.
      if (!this.charts.length) {
        this.informeMsg.set('Preparando gráficos del informe...');
        await this.abrirGraficos();
      }
      await this.descargarInformeWord();
    } catch (e) {
      console.error(e);
      this.informeMsg.set('No se pudo generar el informe');
    } finally {
      if (this.vista() !== vistaAnterior) {
        this.charts.forEach(c => c.destroy()); this.charts = [];
        this.vista.set(vistaAnterior);
      }
      this.generandoInforme.set(false);
    }
  }

  async descargarInformeWord() {
    this.generandoInforme.set(true); this.informeMsg.set('Generando informe...');
    try {
      const agg = this.agregados ?? (this.agregados = await this.obtenerAgregados());
      const t = this.informeTrim();
      const i = t - 1;
      const tem = agg.temas[i] as Fila;
      const pr = agg.promret[i] as Fila;
      const filas = agg.filas[i] as { temas: Fila[]; promret: Fila[]; promedio: Fila[] };
      const conPromedio = filas.promedio.some(f => f['prom'] !== '' && f['prom'] != null);
      const proTxt = conPromedio ? Number(agg.promedio[i]).toFixed(2) : '-';

      const {
        Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
        HeadingLevel, AlignmentType, WidthType, ImageRun, PageOrientation,
        TableLayoutType, VerticalAlign,
      } = await import('docx');
      const d = (v: any, dec = 0) => {
        if (v === '' || v == null) return '-';
        const n = Number(String(v).replace('%', ''));
        return isFinite(n) ? n.toFixed(dec) : String(v);
      };
      const celda = (texto: string, op: any = {}) => new TableCell({
        children: [new Paragraph({
          children: [new TextRun({ text: texto, bold: !!op.bold, size: 20 })],
          alignment: op.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
          spacing: { before: 20, after: 20, line: 240 },
        })],
        ...(op.ancho ? { width: { size: op.ancho, type: WidthType.PERCENTAGE } } : {}),
        margins: { top: 60, bottom: 60, left: 90, right: 90 },
        verticalAlign: VerticalAlign.CENTER,
      });
      const tabla = (cabeceras: string[], filas: string[][], anchos?: number[]) => new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({ tableHeader: true, children: cabeceras.map((h, j) => celda(h, { bold: true, center: true, ancho: anchos?.[j] })) }),
          ...filas.map(f => new TableRow({ children: f.map((v, j) => celda(v, { center: j > 0, ancho: anchos?.[j] })) })),
        ],
      });
      const titulo = (texto: string) => new Paragraph({ text: texto, heading: HeadingLevel.HEADING_1, spacing: { before: 200, after: 120 } });
      const centro = (texto: string, size: number, after = 80) => new Paragraph({
        children: [new TextRun({ text: texto, bold: true, size })], alignment: AlignmentType.CENTER, spacing: { after },
      });

      const imagen = (cap: { data: Uint8Array; alto: number }) => {
        const ancho = 620;
        return new Paragraph({
          children: [new ImageRun({
            data: cap.data, type: 'png',
            transformation: { width: ancho, height: Math.round(ancho * cap.alto / 1100) },
          })],
          alignment: AlignmentType.CENTER, spacing: { after: 160 },
        });
      };

      const children: any[] = [
        centro('INFORME ESTADÍSTICO', 32),
        centro(`UNIDAD EDUCATIVA "${this.nombreUE()}" · GESTIÓN ${this.gestion()}`, 24),
        centro(`${t}º TRIMESTRE`, 24, 240),
        titulo('1. Resumen general a nivel de Unidad Educativa'),
        tabla(['INDICADOR', 'VALOR'], [
          ['Temas programados', d(tem['t_prog'])],
          ['Temas avanzados', d(tem['t_avanz'])],
          ['% de temas avanzados', d(tem['t_pct'], 2) + '%'],
          ['Estudiantes efectivos', d(pr['t_efec'])],
          ['Aprobados (promovidos)', d(pr['t_prom'])],
          ['Retenidos', d(pr['t_ret'])],
          ['% de aprobados', d(pr['t_pp'], 2) + '%'],
          ['% de retenidos', d(pr['t_pr'], 2) + '%'],
          ['Promedio general de la Unidad Educativa', proTxt],
        ], [70, 30]),
        titulo('2. Detalle por grado · Temas programados y avanzados'),
        tabla(['GRADO', 'PROGRAMADOS', 'AVANZADOS', '% AVANZADOS'],
          GRADOS.map((g, k) => [g, d(filas.temas[k]['t_prog']), d(filas.temas[k]['t_avanz']), d(filas.temas[k]['t_pct'], 2) + '%']),
          [20, 25, 25, 30]),
        titulo('3. Detalle por grado · Promovidos y retenidos'),
        tabla(['GRADO', 'EFECTIVOS', 'PROMOVIDOS', 'RETENIDOS', '% PROMOVIDOS', '% RETENIDOS'],
          GRADOS.map((g, k) => [g, d(filas.promret[k]['t_efec']), d(filas.promret[k]['t_prom']), d(filas.promret[k]['t_ret']), d(filas.promret[k]['t_pp'], 2) + '%', d(filas.promret[k]['t_pr'], 2) + '%']),
          [14, 16, 16, 16, 19, 19]),
        titulo('4. Detalle por grado · Promedios'),
        tabla(['GRADO', 'PROMEDIO'],
          GRADOS.map((g, k) => [g, d(filas.promedio[k]['prom'], 2)]), [50, 50]),
        titulo('5. Gráficos comparativos de los tres trimestres'),
      ];
      const idsGraficos = this.tipoGrafico() === 'histograma'
        ? ['grafHistograma']
        : ['grafGeneral', 'grafPromRet', 'grafTemas', 'grafPromedios'];
      const capturas = await this.capturarGraficosEscritorio(idsGraficos);
      for (const cap of capturas) children.push(imagen(cap));
      children.push(new Paragraph({
        children: [new TextRun({ text: 'Los porcentajes y el promedio general se presentan con dos decimales. Los gráficos comparan 1º, 2º y 3º trimestre.', size: 20 })],
        spacing: { before: 120 },
      }));

      const doc = new Document({
        sections: [{
          properties: { page: {
            // docx invierte ancho/alto cuando se indica orientación apaisada
            size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          } },
          children,
        }],
      });
      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `informe-estadistico-${t}trim.docx`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      this.registrarDescarga('word', `informe-estadistico-${t}trim.docx`, { trimestre: t });
      this.informeMsg.set('Informe descargado');
    } catch (e) { console.error(e); this.informeMsg.set('No se pudo generar el informe'); }
    this.generandoInforme.set(false);
  }

  cambiarTrim(t: string) { this.trim.set(+t); this.cargar(true); }
  set(key: string, v: string) {
    if (this.trimBloqueado()) return;
    // El T.PROG. ANUAL es de solo lectura en 2º y 3º para usuarios anónimos;
    // el administrador puede editarlo en cualquier trimestre.
    if (!this.admin() && this.tipo() === 'temas' && this.trim() !== 1 && key.endsWith('_anual')) return;
    const g = gid(this.grado());
    this.datos.update(d => ({ ...d, [g]: { ...d[g], [key]: v } }));
    this.guardado.set(false);
    // T.PROG. ANUAL: se edita en 1º (o en cualquier trimestre si es administrador)
    // y se copia automáticamente a los otros dos. ESTUDIANTES EFECTIVOS se replica
    // desde 1º, pero se puede modificar en 2º y 3º.
    if (this.tipo() === 'temas' && key.endsWith('_anual') && (this.trim() === 1 || this.admin())) {
      const k = `temas_anual_${g}`;
      clearTimeout(this.replicarTimers.get(k));
      this.replicarTimers.set(k, setTimeout(() => {
        void this.replicarAnual(g).then(() => this.msg.set('T.PROG. ANUAL replicado en los tres trimestres'))
          .catch(e => { console.error(e); this.msg.set('No se pudo replicar T.PROG. ANUAL'); });
      }, 400));
    }
    if (this.tipo() === 'promret' && key === 'efec' && this.trim() === 1) this.replicarEfec(g, v);
  }

  private replicarEfec(g: string, v: string) {
    const k = `promret_${g}_efec`;
    clearTimeout(this.replicarTimers.get(k));
    this.replicarTimers.set(k, setTimeout(async () => {
      try {
        for (const t of TRIMESTRES) {
          const id = `promret_${t}`;
          const doc = await this.fb.leer(id, this.coleccion());
          const grado = doc?.['datos']?.[g];
          if (v === '') {
            if (grado) await this.fb.borrarCampoGrado(id, g, 'efec', this.coleccion());
          } else {
            await this.fb.guardarGrado(id, g, { ...(grado ?? {}), efec: v }, {}, this.coleccion());
          }
        }
        this.msg.set('ESTUDIANTES EFECTIVOS replicado en los tres trimestres');
      } catch (e) { console.error(e); this.msg.set('No se pudo replicar ESTUDIANTES EFECTIVOS'); }
    }, 400));
  }

  /** Copia todos los T.PROG. ANUAL del trimestre actual a los otros dos. */
  private async replicarAnual(g: string, idOrigen = this.id()) {
    const origen = await this.fb.leer(idOrigen, this.coleccion()).catch(() => null);
    const fila = origen?.['datos']?.[g];
    if (!fila) return;
    const anuales: Record<string, any> = {};
    for (const [k, v] of Object.entries(fila)) {
      if (k.endsWith('_anual')) anuales[k] = v ?? '';
    }
    if (!Object.keys(anuales).length) return;
    for (const t of TRIMESTRES) {
      const id = `temas_${t}`;
      if (id === idOrigen) continue;
      const doc = await this.fb.leer(id, this.coleccion()).catch(() => null);
      await this.fb.guardarGrado(id, g, { ...(doc?.['datos']?.[g] ?? {}), ...anuales }, {}, this.coleccion());
    }
  }
  // Evita que la rueda del ratón cambie el valor de los campos numéricos
  bloquearScroll(e: Event) {
    e.preventDefault();
    (e.target as HTMLElement).blur();
  }

  private actualizarReprobados(fn: (actual: Reprobado[]) => Reprobado[]) {
    if (this.trimBloqueado()) return;
    const g = gid(this.grado());
    this.datos.update(d => {
      const fila = { ...(d[g] ?? {}) };
      fila[REPROBADOS_KEY] = fn(reprobadosDe(fila));
      return { ...d, [g]: fila };
    });
    this.guardado.set(false);
  }

  agregarReprobado() {
    this.actualizarReprobados(rs => [...rs, {
      id: `r${Date.now()}${Math.random().toString(36).slice(2, 7)}`,
      nombre: '', notas: {},
    }]);
  }

  quitarReprobado(i: number) {
    this.actualizarReprobados(rs => rs.filter((_, k) => k !== i));
  }

  /** `clave` es 'nombre' o el id del área cuya nota se está escribiendo. */
  setReprobado(i: number, clave: string, v: string) {
    this.actualizarReprobados(rs => rs.map((r, k) => {
      if (k !== i) return r;
      return clave === 'nombre'
        ? { ...r, nombre: v }
        : { ...r, notas: { ...r.notas, [clave]: v } };
    }));
  }

  otro() { this.guardado.set(false); this.grado.set(this.grados[(this.grados.indexOf(this.grado()) + 1) % 12]); }

  private idDe = (tipo: Tipo, t: number) => `${tipo}_${t}`;
  private id = () => this.idDe(this.tipo(), this.trim());
  async cargar(autoGrado = false) {
    this.msg.set(''); this.cargando.set(true);
    try {
      const d = await this.fb.leer(this.id(), this.coleccion());
      const datos: Record<string, Fila | undefined> = d?.['datos'] ?? {};
      this.datos.set(datos);
      if (d?.['gestion']) this.gestion.set(d['gestion']);
      if (d?.['lugar']) this.lugar.set(d['lugar']);
      // Si el grado actual no tiene datos, mostrar el primero que sí los tenga
      if (autoGrado && !this.conDatos(datos, this.grado())) {
        const anterior = this.grado();
        const nuevo = this.grados.find(g => this.conDatos(datos, g));
        if (nuevo) {
          this.grado.set(nuevo);
          this.msg.set(`${anterior} no tiene datos: se mostró ${nuevo}`);
        }
      }
    } catch { this.datos.set({}); }
    this.cargando.set(false);
  }
  private mostrarToast(mensaje: string) {
    clearTimeout(this.toastTimer);
    this.toast.set(mensaje);
    this.toastTimer = setTimeout(() => this.toast.set(''), 1500);
  }

  private mostrarModalGuardado() {
    clearTimeout(this.modalGuardadoTimer);
    this.modalGuardado.set(true);
    this.modalGuardadoTimer = setTimeout(() => this.modalGuardado.set(false), 3000);
  }

  cerrarModalGuardado() {
    clearTimeout(this.modalGuardadoTimer);
    this.modalGuardado.set(false);
  }

  async guardar() {
    if (this.trimBloqueado()) { this.msg.set('La edición de este trimestre está bloqueada por el administrador'); return; }
    if (this.tipo() === 'promret' && this.reprobados().some(r =>
      !r.nombre.trim() ||
      !Object.values(r.notas).some(v => v !== '') ||
      Object.values(r.notas).some(v => this.notaInvalida(v)))) {
      this.msg.set('Complete apellidos y nombres y al menos una nota válida (0-100) por estudiante reprobado.');
      return;
    }
    this.cargando.set(true);
    try {
      // En 2º y 3º no se guarda el anual: la fuente de verdad es el 1º trimestre
      // y escribirlo aquí podría sobrescribir el valor replicado con uno desactualizado.
      const fila = !this.admin() && this.tipo() === 'temas' && this.trim() !== 1
        ? Object.fromEntries(Object.entries(this.cur()).filter(([k]) => !k.endsWith('_anual')))
        : this.cur();
      await this.fb.guardarGrado(this.id(), gid(this.grado()), fila, { gestion: this.gestion(), lugar: this.lugar() }, this.coleccion());
      this.guardado.set(true);
      this.mostrarModalGuardado();
      // Asegura que el anual digitado en 1º (o por el administrador) exista en los tres trimestres,
      // incluso si el temporizador de la escritura no llegó a ejecutarse.
      if (this.tipo() === 'temas' && (this.trim() === 1 || this.admin())) {
        void this.replicarAnual(gid(this.grado())).catch(() => undefined);
      }
      // El consolidado, las estadísticas y las series se recalculan en segundo plano.
      void this.fb.actualizarDerivados(this.coleccion()).catch(() => undefined);
    } catch (e: any) {
      console.error(e);
      const detalle = e?.code === 'permission-denied' ? 'permisos de Firestore' : (e?.message ?? String(e));
      this.msg.set('No se pudo guardar: ' + detalle);
    }
    this.cargando.set(false);
  }

  private nombreArchivo(ext: string) {
    return `cuadros-${this.tipo()}-${this.trim()}trim.${ext}`;
  }

  /** Registra cada archivo generado en exportaciones/<pdf|excel|word>. */
  private registrarDescarga(tipo: TipoExportacion, nombre: string, extra: Record<string, any> = {}) {
    void this.fb.registrarExportacion(tipo, {
      nombre,
      cuadro: this.tipo(),
      trimestre: this.trim(),
      ...extra,
    }, this.coleccion()).catch(() => undefined);
  }

  // Excel con una hoja por cuadro y trimestre (1º, 2º y 3º), con el mismo formato de la vista previa
  async exportar() {
    this.cargando.set(true); this.msg.set('Generando Excel...');
    try {
      await this.exp.exportarExcelTodo(id => this.fb.leer(id, this.coleccion()), this.areasCfg(), this.nombreUE(), this.escudoUE(), this.img.retrato);
      this.registrarDescarga('excel', 'registro-estadistico.xlsx');
      this.msg.set('Excel descargado');
    } catch (e) { console.error(e); this.msg.set('No se pudo generar el Excel'); }
    this.cargando.set(false);
  }

  // PDF con el mismo formato horizontal que en una computadora, incluso desde el celular.
  private async cargarLibsPDF() {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'), import('jspdf'),
    ]);
    return { html2canvas, jsPDF };
  }

  /** Hojas de un trimestre concreto (incluye la segunda hoja de reprobados). */
  private hojasDe(t: number) {
    return [...document.querySelectorAll<HTMLElement>(`.hoja[data-trim="${t}"]`)];
  }

  private async generarPDF(libs: Awaited<ReturnType<AppComponent['cargarLibsPDF']>>, nombreArchivo: string, seleccionadas?: HTMLElement[]) {
    const hojas = seleccionadas?.length ? seleccionadas : [...document.querySelectorAll<HTMLElement>('.hoja')];
    if (!hojas.length) throw new Error('No se encontró la vista previa');

    const opciones = { orientation: 'landscape', unit: 'mm', format: 'letter', compress: true } as const;
    const medidas = new libs.jsPDF(opciones);
    const margen = 8;
    const ancho = medidas.internal.pageSize.getWidth() - margen * 2;
    const altoPagina = medidas.internal.pageSize.getHeight() - margen * 2;
    const paginas: { canvas: HTMLCanvasElement; anchoMM: number; altoMM: number }[] = [];

    for (const hoja of hojas) {
      // Se captura una copia con el ancho de escritorio para que en el celular
      // el PDF conserve la misma proporción horizontal y no se divida en varias páginas.
      const anchoEscritorio = 1250;
      const copia = hoja.cloneNode(true) as HTMLElement;
      copia.style.cssText = `position:fixed;left:-10000px;top:0;width:${anchoEscritorio}px;max-width:none;margin:0;padding:8px;background:#fff;z-index:-1;`;
      const orig = hoja.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input,textarea,select');
      const dest = copia.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input,textarea,select');
      orig.forEach((el, i) => { if (dest[i]) dest[i].value = el.value; });
      document.body.appendChild(copia);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await Promise.all([...copia.querySelectorAll('img')].map(img => img.complete
        ? Promise.resolve()
        : new Promise(res => { img.onload = img.onerror = () => res(null); })));
      let canvas: HTMLCanvasElement;
      try {
        // Se captura a 3x y se reduce a 2x con suavizado de alta calidad: el
        // supermuestreo deja las letras y bordes mucho más nítidos sin aumentar
        // el tamaño final del PDF.
        canvas = await libs.html2canvas(copia, {
          scale: 3, backgroundColor: '#ffffff', useCORS: true,
          windowWidth: anchoEscritorio, windowHeight: Math.max(copia.scrollHeight, 800),
        });
      } finally {
        copia.remove();
      }
      const anchoNitido = anchoEscritorio * 2;
      const reducido = document.createElement('canvas');
      reducido.width = anchoNitido;
      reducido.height = Math.round(canvas.height * anchoNitido / canvas.width);
      const ctxNitido = reducido.getContext('2d')!;
      ctxNitido.imageSmoothingEnabled = true;
      ctxNitido.imageSmoothingQuality = 'high';
      ctxNitido.drawImage(canvas, 0, 0, reducido.width, reducido.height);
      canvas = reducido;

      // Un trimestre = una sola página. Se escala la hoja completa para que quepa
      // en el área imprimible (sin recortarla ni repartirla entre varias páginas).
      const escala = Math.min(ancho / canvas.width, altoPagina / canvas.height);
      paginas.push({
        canvas,
        anchoMM: canvas.width * escala,
        altoMM: canvas.height * escala,
      });
    }

    // JPEG a alta calidad mantiene nítidas las letras y los gráficos; PNG inflaba
    // cada página varios cientos de KB. Se elige la mejor combinación que quede
    // por debajo del objetivo, sin reducir resolución si no hace falta.
    const tamanoDataUrl = (url: string) => Math.ceil((url.length - url.indexOf(',') - 1) * 3 / 4);
    const reducir = (canvas: HTMLCanvasElement, factor: number) => {
      const salida = document.createElement('canvas');
      salida.width = Math.max(1, Math.round(canvas.width * factor));
      salida.height = Math.max(1, Math.round(canvas.height * factor));
      const ctx = salida.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, salida.width, salida.height);
      return salida;
    };
    const calidades = [0.96, 0.94, 0.92, 0.9, 0.86, 0.82, 0.78];
    const escalas = [1, 0.9, 0.8, 0.7];
    const OBJETIVO = 950_000; // deja margen para la estructura del PDF (< 1 MB)

    let elegida: { urls: string[] } | null = null;
    let mejor: { size: number; urls: string[] } | null = null;

    for (const escala of escalas) {
      for (const calidad of calidades) {
        const urls: string[] = [];
        let size = 0;
        for (const p of paginas) {
          const url = (escala === 1 ? p.canvas : reducir(p.canvas, escala)).toDataURL('image/jpeg', calidad);
          urls.push(url);
          size += tamanoDataUrl(url);
          if (size > OBJETIVO) break;
        }
        if (size <= OBJETIVO) { elegida = { urls }; break; }
        if (urls.length === paginas.length && (!mejor || size < mejor.size)) mejor = { size, urls };
      }
      if (elegida) break;
    }

    const urls = (elegida ?? mejor ?? {
      urls: paginas.map(p => reducir(p.canvas, 0.7).toDataURL('image/jpeg', 0.6)),
    }).urls;

    const construir = (imagenes: string[]) => {
      const doc = new libs.jsPDF(opciones);
      imagenes.forEach((url, i) => {
        if (i) doc.addPage();
        const hoja = paginas[i];
        const x = margen + (ancho - hoja.anchoMM) / 2;
        const y = margen + (altoPagina - hoja.altoMM) / 2;
        doc.addImage(url, 'JPEG', x, y, hoja.anchoMM, hoja.altoMM, undefined, 'FAST');
      });
      return doc;
    };

    let blob = construir(urls).output('blob');
    if (blob.size > 1_000_000) {
      // Último recurso: solo si aun así supera el límite, baja un poco más la resolución.
      blob = construir(paginas.map(p => reducir(p.canvas, 0.65).toDataURL('image/jpeg', 0.6))).output('blob');
    }

    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url; enlace.download = nombreArchivo;
    document.body.appendChild(enlace); enlace.click(); enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // PDF de exactamente lo que muestra la vista previa: un trimestre o los tres
  async descargarPDF() {
    if (this.pdfPreparado() && this.pdfTrim() === 0) { await this.descargarPDFs(); return; }
    this.cargando.set(true); this.msg.set('Generando PDF...');
    try {
      const libs = await this.cargarLibsPDF();
      const nombre = this.nombreArchivo('pdf');
      await this.generarPDF(libs, nombre, this.hojasDe(this.trim()));
      this.registrarDescarga('pdf', nombre);
      this.msg.set('PDF descargado');
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudo generar el PDF');
    }
    this.cargando.set(false);
  }

  // El menú solo prepara la vista previa; la descarga siempre la inicia el usuario
  async prepararPDF() {
    this.cargando.set(true); this.msg.set('Abriendo vista previa...');
    const trims = this.pdfTrim() === 0 ? [...TRIMESTRES] : [this.pdfTrim()];
    try {
      this.tipo.set(this.pdfTipo());
      const porTrimestre: Record<number, Record<string, Fila | undefined>> = {};
      for (const t of trims) {
        const d = await this.fb.leer(this.idDe(this.pdfTipo(), t), this.coleccion());
        porTrimestre[t] = d?.['datos'] ?? {};
        // Gestión y lugar son comunes a los tres trimestres del cuadro.
        if (t === trims[0]) {
          if (d?.['gestion']) this.gestion.set(d['gestion']);
          if (d?.['lugar']) this.lugar.set(d['lugar']);
        }
      }
      this.pdfDatos.set(porTrimestre);
      this.pdfHojas.set(trims);
      this.trim.set(trims[0]);
      this.datos.set(porTrimestre[trims[0]]);
      this.pdfPreparado.set(true);
      this.vista.set('previa');
      this.msg.set(trims.length > 1
        ? `Vista previa de los ${trims.length} trimestres lista. Presione «⬇ PDF» para descargarlos.`
        : `Vista previa lista. Presione «⬇ PDF» para descargar el ${trims[0]}º trimestre.`);
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudo abrir la vista previa');
    } finally {
      this.cargando.set(false);
    }
  }

  // Botón explícito de la vista previa: un PDF por cada trimestre mostrado
  async descargarPDFs() {
    this.cargando.set(true); this.msg.set('Preparando PDF...');
    const trims = this.pdfHojas().length ? this.pdfHojas() : [this.trim()];
    try {
      const libs = await this.cargarLibsPDF();
      for (const t of trims) {
        this.msg.set(`Generando PDF ${t}º trimestre...`);
        const nombre = `cuadros-${this.tipo()}-${t}trim.pdf`;
        await this.generarPDF(libs, nombre, this.hojasDe(t));
        this.registrarDescarga('pdf', nombre, { trimestre: t, cuadro: this.tipo() });
        await new Promise(r => setTimeout(r, 350)); // espacio entre descargas
      }
      this.msg.set(`${trims.length} PDF descargados`);
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudieron generar los PDF');
    } finally {
      this.cargando.set(false);
    }
  }
}
