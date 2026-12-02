import { Injectable } from '@angular/core';

type PdfLibs = {
  html2canvas: typeof import('html2canvas').default;
  jsPDF: typeof import('jspdf').jsPDF;
};

/**
 * Genera los PDF de la vista previa capturando cada `.hoja` con html2canvas.
 * Cada trimestre se ajusta a una sola página Carta apaisada y se mantiene por
 * debajo de 1 MB eligiendo la mejor combinación de resolución/calidad.
 */
@Injectable({ providedIn: 'root' })
export class PdfService {
  private async cargarLibs(): Promise<PdfLibs> {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);
    return { html2canvas, jsPDF };
  }

  async generar(nombreArchivo: string, seleccionadas?: HTMLElement[]) {
    const libs = await this.cargarLibs();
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
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
