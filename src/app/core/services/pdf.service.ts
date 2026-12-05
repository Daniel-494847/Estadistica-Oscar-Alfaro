import { Injectable } from '@angular/core';

type PdfLibs = {
  html2canvas: typeof import('html2canvas').default;
  jsPDF: typeof import('jspdf').jsPDF;
};

type PaginaPdf = { canvas: HTMLCanvasElement; anchoMM: number; altoMM: number };

type Preparacion = {
  libs: PdfLibs;
  paginas: PaginaPdf[];
  ancho: number; // área imprimible (mm)
  alto: number;
};

/**
 * Genera los PDF de la vista previa capturando cada `.hoja` con html2canvas.
 * Cada trimestre se ajusta a una sola página Carta apaisada y se mantiene por
 * debajo de 1 MB eligiendo la mejor combinación de resolución/calidad.
 *
 * La impresión usa exactamente la misma preparación de páginas (Carta
 * apaisada, márgenes de 8 mm y la misma escala/centrado) para que el resultado
 * en papel coincida con el PDF descargado, sin depender del tamaño de papel ni
 * del zoom configurados en el navegador.
 */
@Injectable({ providedIn: 'root' })
export class PdfService {
  private readonly opciones = { orientation: 'landscape', unit: 'mm', format: 'letter', compress: true } as const;
  private readonly margen = 8;

  private async cargarLibs(): Promise<PdfLibs> {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);
    return { html2canvas, jsPDF };
  }

  /** Captura las hojas y calcula su colocación dentro de la página Carta. */
  private async preparar(seleccionadas?: HTMLElement[]): Promise<Preparacion> {
    const libs = await this.cargarLibs();
    const hojas = seleccionadas?.length ? seleccionadas : [...document.querySelectorAll<HTMLElement>('.hoja')];
    if (!hojas.length) throw new Error('No se encontró la vista previa');

    const medidas = new libs.jsPDF(this.opciones);
    const ancho = medidas.internal.pageSize.getWidth() - this.margen * 2;
    const alto = medidas.internal.pageSize.getHeight() - this.margen * 2;
    const paginas: PaginaPdf[] = [];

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
      const escala = Math.min(ancho / canvas.width, alto / canvas.height);
      paginas.push({
        canvas,
        anchoMM: canvas.width * escala,
        altoMM: canvas.height * escala,
      });
    }

    return { libs, paginas, ancho, alto };
  }

  /** Construye el documento con las imágenes ya codificadas. */
  private construir(libs: PdfLibs, paginas: PaginaPdf[], imagenes: string[], ancho: number, alto: number) {
    const doc = new libs.jsPDF(this.opciones);
    imagenes.forEach((url, i) => {
      if (i) doc.addPage();
      const hoja = paginas[i];
      const x = this.margen + (ancho - hoja.anchoMM) / 2;
      // El contenido siempre se alinea al borde superior del área imprimible.
      const y = this.margen;
      doc.addImage(url, 'JPEG', x, y, hoja.anchoMM, hoja.altoMM, undefined, 'FAST');
    });
    return doc;
  }

  async generar(nombreArchivo: string, seleccionadas?: HTMLElement[]) {
    const { libs, paginas, ancho, alto } = await this.preparar(seleccionadas);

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

    let blob = this.construir(libs, paginas, urls, ancho, alto).output('blob');
    if (blob.size > 1_000_000) {
      // Último recurso: solo si aun así supera el límite, baja un poco más la resolución.
      blob = this.construir(
        libs, paginas,
        paginas.map(p => reducir(p.canvas, 0.65).toDataURL('image/jpeg', 0.6)),
        ancho, alto,
      ).output('blob');
    }

    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /**
   * Imprime las mismas páginas del PDF en un iframe oculto. Se fija el papel
   * Carta apaisada y un margen de 8 mm, y cada hoja conserva el ancho/alto en
   * milímetros con el que se dibujó en el PDF, de modo que la impresión sale
   * idéntica a la descarga.
   */
  async imprimir(seleccionadas?: HTMLElement[]) {
    const { paginas, ancho, alto } = await this.preparar(seleccionadas);
    this.imprimirPaginas(paginas, ancho, alto);
  }

  private imprimirPaginas(paginas: PaginaPdf[], ancho: number, alto: number) {
    const cuerpo = paginas.map(p => {
      // Alta calidad para papel; el PDF puede bajar la resolución para el límite
      // de 1 MB, pero la geometría (tamaño y posición) es la misma.
      const url = p.canvas.toDataURL('image/jpeg', 0.95);
      return `<div class="hoja"><img src="${url}" style="width:${p.anchoMM}mm;height:${p.altoMM}mm" alt=""></div>`;
    }).join('');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Vista previa</title>
<style>
  @page { size: letter landscape; margin: ${this.margen}mm; }
  html, body { margin: 0; padding: 0; background: #fff; }
  .hoja { width: ${ancho}mm; height: ${alto}mm; display: flex; align-items: flex-start; justify-content: center;
          overflow: hidden; page-break-after: always; break-after: page; }
  .hoja:last-child { page-break-after: auto; break-after: auto; }
  img { display: block; }
</style></head><body>${cuerpo}</body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0;';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    if (!win) { iframe.remove(); throw new Error('No se pudo preparar la impresión'); }

    const limpiar = () => setTimeout(() => iframe.remove(), 1000);
    win.addEventListener('afterprint', limpiar);

    iframe.onload = () => {
      // Pequeña espera para que el navegador decodifique las imágenes.
      setTimeout(() => {
        win.focus();
        win.print();
        // Respaldo por si el navegador no dispara `afterprint`.
        setTimeout(() => { if (iframe.isConnected) iframe.remove(); }, 60_000);
      }, 200);
    };

    iframe.srcdoc = html;
  }
}
