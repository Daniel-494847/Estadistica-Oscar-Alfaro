import { Component, ViewEncapsulation, computed, effect, signal } from '@angular/core';
import { AREAS_POR_DEFECTO, Area, CAMPOS_NOMBRES, DatosPorTrimestre, GRADOS, PESOS_TRIMESTRE, REPROBADOS_KEY, ResumenAnual, TRIMESTRES, Col, Fila, Reprobado, Tipo, calcular, calcularResumenAnual, definir, gid, lineas, reprobadosDe, totales } from './core/models/config';
import { AuthService } from './core/services/auth.service';
import { ExportService } from './core/services/export.service';
import { COLECCION_DEFECTO, Colegio, FirebaseService, IDS_CUADRO, SLUG_DEFECTO, TipoExportacion } from './core/services/firebase.service';
import { IMG } from './core/data/imagenes';
import { TIPOS_GRAFICO, TipoGrafico } from './core/models/graficos';
import { VistaHoja } from './core/models/vista-hoja';
import { InformeService } from './core/services/informe.service';
import { PdfService } from './core/services/pdf.service';
import { descargarJson, reducirImagen } from './core/utils/archivos';

@Component({
  selector: 'app-root',
  standalone: true,
  encapsulation: ViewEncapsulation.None, // para que @page y los estilos de impresión funcionen
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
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
  lugar = signal(this.lugarPorDefecto());
  datos = signal<Record<string, Fila | undefined>>({}); // todos los grados del cuadro abierto
  msg = signal(''); cargando = signal(false); guardado = signal(false);
  toast = signal(''); private toastTimer: any;
  modalGuardado = signal(false); private modalGuardadoTimer: any;
  informeTrim = signal(1); generandoInforme = signal(false); informeMsg = signal('');
  pdfTipo = signal<Tipo>('temas'); pdfTrim = signal(0); pdfPreparado = signal(false); // 0 = todos los trimestres
  pdfResumen = signal(false); // incluir la hoja de resumen anual en la vista previa/PDF
  resumenAnual = signal<ResumenAnual | null>(null);
  generandoResumen = signal(false); pdfResumenMsg = signal(''); // descarga independiente del resumen anual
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

  constructor(private fb: FirebaseService, private exp: ExportService, private pdf: PdfService, private informe: InformeService, public auth: AuthService) {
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
    this.resumenAnual.set(null);
    this.tipo.set(t);
    this.guardado.set(false);
    this.vista.set('form');
    await this.cargarAcceso();
    this.trim.set(this.trimPreferido());
    await this.cargar(true);
  }

  /** Vista previa desde el formulario: solo el cuadro y trimestre abiertos. */
  prepararVistaForm() {
    this.pdfHojas.set([]); this.pdfDatos.set({}); this.pdfPreparado.set(false); this.resumenAnual.set(null);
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
    try { this.escudoNuevo.set(await reducirImagen(file)); }
    catch { this.colegiosMsg.set('No se pudo leer la imagen del escudo.'); }
  }

  async elegirEscudoUE(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      this.escudoEdicion.set(await reducirImagen(file));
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

  /** Descarga el respaldo JSON de una unidad: nombre, escudo y todos sus documentos. */
  private async descargarRespaldo(slug: string): Promise<boolean> {
    const c = this.colegios()[slug];
    if (!c) return false;
    const datos = await this.fb.leerColeccion(c.coleccion);
    descargarJson({ unidad: c.nombre, escudo: c.escudo, datos }, `respaldo-${slug}.json`);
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

  abrirImportar() { document.getElementById('importJsonFile')?.click(); }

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

  salir() { this.charts.forEach(c => c.destroy()); this.charts = []; this.pdfPreparado.set(false); this.pdfHojas.set([]); this.pdfDatos.set({}); this.resumenAnual.set(null); this.vista.set('menu'); }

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

  /** Genera y descarga el informe Word del trimestre elegido. */
  async descargarInformeWord() {
    this.generandoInforme.set(true); this.informeMsg.set('Generando informe...');
    try {
      const agg = this.agregados ?? (this.agregados = await this.obtenerAgregados());
      const t = this.informeTrim();
      await this.informe.generarWord({
        nombreUE: this.nombreUE(),
        gestion: this.gestion(),
        trimestre: t,
        agg,
        charts: this.charts,
        tipoGrafico: this.tipoGrafico(),
        columnasGraficos: this.columnasGraficos(),
      });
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

  /** Fecha del sistema para el pie de los cuadros; el usuario puede editarla. */
  private lugarPorDefecto() {
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const hoy = new Date();
    const dia = String(hoy.getDate()).padStart(2, '0');
    return `Bermejo, ${dia} de ${meses[hoy.getMonth()]} de ${hoy.getFullYear()}`;
  }

  private idDe = (tipo: Tipo, t: number) => `${tipo}_${t}`;
  private id = () => this.idDe(this.tipo(), this.trim());
  async cargar(autoGrado = false) {
    this.msg.set(''); this.cargando.set(true);
    try {
      const d = await this.fb.leer(this.id(), this.coleccion());
      const datos: Record<string, Fila | undefined> = d?.['datos'] ?? {};
      this.datos.set(datos);
      if (d?.['gestion']) this.gestion.set(d['gestion']);
      // La fecha del pie siempre parte de la fecha actual; el usuario puede editarla.
      this.lugar.set(this.lugarPorDefecto());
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

  /** Hojas de un trimestre concreto (incluye la segunda hoja de reprobados). */
  private hojasDe(t: number) {
    return [...document.querySelectorAll<HTMLElement>(`.hoja[data-trim="${t}"]`)];
  }

  /** Hoja del resumen anual (se genera al marcar la opción en el menú de PDF). */
  private hojaResumenAnual() {
    return document.querySelector<HTMLElement>('.hoja[data-resumen="anual"]');
  }

  /** Lee los datos de un cuadro para los tres trimestres. */
  private async datosPorTrimestre(tipo: Tipo): Promise<DatosPorTrimestre> {
    const datos: DatosPorTrimestre = {};
    for (const t of TRIMESTRES) {
      const d = await this.fb.leer(this.idDe(tipo, t), this.coleccion()).catch(() => null);
      datos[t] = d?.['datos'] ?? {};
    }
    return datos;
  }

  /** Carga los tres trimestres de temas y promedios y calcula el resumen anual. */
  private async cargarResumenAnual(): Promise<ResumenAnual> {
    const [temas, promedio, primerTemas] = await Promise.all([
      this.datosPorTrimestre('temas'),
      this.datosPorTrimestre('promedio'),
      this.fb.leer(this.idDe('temas', TRIMESTRES[0]), this.coleccion()).catch(() => null),
    ]);
    if (primerTemas?.['gestion']) this.gestion.set(primerTemas['gestion']);
    this.lugar.set(this.lugarPorDefecto());
    return calcularResumenAnual(temas, promedio, this.areasCfg());
  }

  // PDF de exactamente lo que muestra la vista previa: un trimestre o los tres
  async descargarPDF() {
    if (this.pdfPreparado() && this.pdfTrim() === 0) { await this.descargarPDFs(); return; }
    this.cargando.set(true); this.msg.set('Generando PDF...');
    try {
      const conResumen = !!this.resumenAnual();
      const nombre = conResumen
        ? `cuadros-${this.tipo()}-${this.trim()}trim-resumen-anual.pdf`
        : this.nombreArchivo('pdf');
      const hojas = [...this.hojasDe(this.trim())];
      const resumen = this.hojaResumenAnual();
      if (resumen) hojas.push(resumen);
      await this.pdf.generar(nombre, hojas);
      this.registrarDescarga('pdf', nombre);
      this.msg.set(conResumen ? 'PDF con resumen anual descargado' : 'PDF descargado');
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudo generar el PDF');
    }
    this.cargando.set(false);
  }

  // Impresión con la misma configuración que el PDF: Carta apaisada, 8 mm de
  // margen y la misma escala/centrado, sin depender del navegador.
  async imprimirPDF() {
    this.cargando.set(true); this.msg.set('Preparando impresión...');
    try {
      const hojas = this.pdfPreparado() && this.pdfTrim() === 0
        ? [...document.querySelectorAll<HTMLElement>('.hoja')]
        : this.hojasDe(this.trim());
      const resumen = this.hojaResumenAnual();
      if (resumen && !hojas.includes(resumen)) hojas.push(resumen);
      await this.pdf.imprimir(hojas);
      this.msg.set('Abriendo diálogo de impresión...');
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudo imprimir');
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
          // La fecha del pie siempre parte de la fecha actual; el usuario puede editarla.
          this.lugar.set(this.lugarPorDefecto());
        }
      }
      this.pdfDatos.set(porTrimestre);
      this.pdfHojas.set(trims);
      this.trim.set(trims[0]);
      this.datos.set(porTrimestre[trims[0]]);
      // El resumen anual usa los tres trimestres, aunque se haya elegido uno solo.
      if (this.pdfResumen()) {
        this.msg.set('Calculando resumen anual...');
        this.resumenAnual.set(await this.cargarResumenAnual());
      } else {
        this.resumenAnual.set(null);
      }
      this.pdfPreparado.set(true);
      this.vista.set('previa');
      const conResumen = !!this.resumenAnual();
      this.msg.set(trims.length > 1
        ? `Vista previa de los ${trims.length} trimestres${conResumen ? ' y el resumen anual' : ''} lista. Presione «⬇ PDF» para descargar.`
        : `Vista previa${conResumen ? ' con resumen anual' : ''} lista. Presione «⬇ PDF» para descargar el ${trims[0]}º trimestre.`);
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
      for (const t of trims) {
        this.msg.set(`Generando PDF ${t}º trimestre...`);
        const nombre = `cuadros-${this.tipo()}-${t}trim.pdf`;
        await this.pdf.generar(nombre, this.hojasDe(t));
        this.registrarDescarga('pdf', nombre, { trimestre: t, cuadro: this.tipo() });
        await new Promise(r => setTimeout(r, 350)); // espacio entre descargas
      }
      // El resumen anual es común a los tres trimestres: se descarga aparte para
      // mantener nítidos los formularios (cada PDF conserva su límite de tamaño).
      const resumen = this.hojaResumenAnual();
      if (resumen) {
        this.msg.set('Generando resumen anual...');
        const nombre = `cuadros-${this.tipo()}-resumen-anual.pdf`;
        await this.pdf.generar(nombre, [resumen]);
        this.registrarDescarga('pdf', nombre, { trimestre: 0, cuadro: this.tipo(), resumenAnual: true });
        await new Promise(r => setTimeout(r, 350));
      }
      this.msg.set(resumen ? `${trims.length} PDF y resumen anual descargados` : `${trims.length} PDF descargados`);
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudieron generar los PDF');
    } finally {
      this.cargando.set(false);
    }
  }

  /** Botón independiente del menú: descarga únicamente el resumen anual. */
  async descargarResumenAnualSeparado() {
    if (this.generandoResumen()) return;
    this.generandoResumen.set(true); this.pdfResumenMsg.set('Generando resumen anual...');
    try {
      this.resumenAnual.set(await this.cargarResumenAnual());
      // Espera a que Angular dibuje la hoja (aunque esté fuera de pantalla).
      await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const resumen = this.hojaResumenAnual();
      if (!resumen) throw new Error('No se encontró la hoja del resumen anual');
      const nombre = 'cuadros-resumen-anual.pdf';
      await this.pdf.generar(nombre, [resumen]);
      this.registrarDescarga('pdf', nombre, { trimestre: 0, cuadro: this.tipo(), resumenAnual: true });
      this.pdfResumenMsg.set('Resumen anual descargado');
      this.mostrarToast('Resumen anual descargado');
    } catch (e) {
      console.error(e);
      this.pdfResumenMsg.set('No se pudo generar el resumen anual');
    } finally {
      if (this.vista() !== 'previa') this.resumenAnual.set(null);
      this.generandoResumen.set(false);
    }
  }

  /** Descarga solo la hoja de resumen anual. */
  async descargarSoloResumen() {
    const resumen = this.hojaResumenAnual();
    if (!resumen) return;
    this.cargando.set(true); this.msg.set('Generando resumen anual...');
    try {
      const nombre = `cuadros-${this.tipo()}-resumen-anual.pdf`;
      await this.pdf.generar(nombre, [resumen]);
      this.registrarDescarga('pdf', nombre, { trimestre: 0, cuadro: this.tipo(), resumenAnual: true });
      this.msg.set('Resumen anual descargado');
    } catch (e) {
      console.error(e);
      this.msg.set('No se pudo generar el resumen anual');
    }
    this.cargando.set(false);
  }

  /** Formatea los valores del resumen anual con dos decimales. */
  dosDecimales(v: number | '' | null | undefined) {
    return v === '' || v == null || !isFinite(Number(v)) ? '-' : Number(v).toFixed(2);
  }
}
