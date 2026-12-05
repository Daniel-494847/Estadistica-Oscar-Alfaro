import { Injectable } from '@angular/core';
import { GRADOS, ResumenAnual } from '../models/config';

export interface DatosInforme {
  nombreUE: string;
  gestion: string;
  trimestre: number;
  /** Agregados de la unidad educativa por trimestre (temas, promret, promedio y filas). */
  agg: { temas: any[]; promret: any[]; promedio: number[]; filas: any[] };
  /** Instancias de Chart.js montadas en la vista de gráficos. */
  charts: any[];
  tipoGrafico: string;
  columnasGraficos: number;
}

export interface DatosInformeAnual {
  nombreUE: string;
  gestion: string;
  resumen: ResumenAnual;
}

/** Genera el informe estadístico en Word (docx) con tablas e imágenes de los gráficos. */
@Injectable({ providedIn: 'root' })
export class InformeService {
  async generarWord(p: DatosInforme): Promise<void> {
    const t = p.trimestre;
    const i = t - 1;
    const tem = p.agg.temas[i];
    const pr = p.agg.promret[i];
    const filas = p.agg.filas[i] as { temas: any[]; promret: any[]; promedio: any[] };
    const conPromedio = filas.promedio.some(f => f['prom'] !== '' && f['prom'] != null);
    const proTxt = conPromedio ? Number(p.agg.promedio[i]).toFixed(2) : '-';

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
    const tabla = (cabeceras: string[], filasTabla: string[][], anchos?: number[]) => new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({ tableHeader: true, children: cabeceras.map((h, j) => celda(h, { bold: true, center: true, ancho: anchos?.[j] })) }),
        ...filasTabla.map(f => new TableRow({ children: f.map((v, j) => celda(v, { center: j > 0, ancho: anchos?.[j] })) })),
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
      centro(`UNIDAD EDUCATIVA "${p.nombreUE}" · GESTIÓN ${p.gestion}`, 24),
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
    const idsGraficos = p.tipoGrafico === 'histograma'
      ? ['grafHistograma']
      : ['grafGeneral', 'grafPromRet', 'grafTemas', 'grafPromedios'];
    const capturas = await this.capturarGraficosEscritorio(p.charts, p.columnasGraficos, idsGraficos);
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
    a.href = url;
    a.download = `informe-estadistico-${t}trim.docx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /** Genera el informe anual en Word: temas programados y promedios, en hojas separadas. */
  async generarWordAnual(p: DatosInformeAnual): Promise<void> {
    const {
      Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
      HeadingLevel, AlignmentType, WidthType, PageOrientation,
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
    const tabla = (cabeceras: string[], filasTabla: string[][], anchos?: number[]) => new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({ tableHeader: true, children: cabeceras.map((h, j) => celda(h, { bold: true, center: true, ancho: anchos?.[j] })) }),
        ...filasTabla.map(f => new TableRow({ children: f.map((v, j) => celda(v, { center: j > 0, ancho: anchos?.[j] })) })),
      ],
    });
    const titulo = (texto: string) => new Paragraph({ text: texto, heading: HeadingLevel.HEADING_1, spacing: { before: 200, after: 120 } });
    const centro = (texto: string, size: number, after = 80) => new Paragraph({
      children: [new TextRun({ text: texto, bold: true, size })], alignment: AlignmentType.CENTER, spacing: { after },
    });

    const r = p.resumen;
    const filasTemas = [
      ...r.areas.map(f => [
        f.nombre,
        d(f.programados),
        d(f.avanzados),
        d(f.pctAvanzados, 2) + '%',
        d(f.pctNoAvanzados, 2) + '%',
      ]),
      ['TOTALES', d(r.total.programados), d(r.total.avanzados), d(r.total.pctAvanzados, 2) + '%', d(r.total.pctNoAvanzados, 2) + '%'],
    ];
    const filasPromedios = [
      ...r.areas.map(f => [f.nombre, d(f.promedio, 2)]),
      ['TOTALES', d(r.total.promedio, 2)],
    ];

    const children: any[] = [
      centro('INFORME ESTADÍSTICO ANUAL', 32),
      centro(`UNIDAD EDUCATIVA "${p.nombreUE}" · GESTIÓN ${p.gestion}`, 24),
      centro('RESUMEN ANUAL', 24, 240),
      titulo('1. Temas programados y avanzados anuales'),
      tabla(
        ['ÁREA DE APRENDIZAJE', 'TEMAS PROGRAMADOS', 'TEMAS AVANZADOS', '% AVANZADOS', '% NO AVANZADOS'],
        filasTemas,
        [40, 15, 15, 15, 15],
      ),
      // Los promedios anuales van al final del documento, debajo de los temas.
      titulo('2. Promedios anuales por área'),
      tabla(['ÁREA DE APRENDIZAJE', 'PROMEDIO ANUAL'], filasPromedios, [70, 30]),
    ];

    const doc = new Document({
      sections: [{
        properties: { page: {
          size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 720, right: 720, bottom: 720, left: 720 },
        } },
        children,
      }],
    });
    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'informe-estadistico-anual.docx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /** Captura los gráficos con tamaño de escritorio para insertarlos igual en el Word del celular. */
  private async capturarGraficosEscritorio(
    charts: any[],
    columnasGraficos: number,
    ids: string[],
  ): Promise<{ data: Uint8Array; alto: number }[]> {
    const { Chart } = await import('chart.js');
    const cont = document.createElement('div');
    cont.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;height:380px;visibility:hidden;pointer-events:none;';
    document.body.appendChild(cont);
    const capturas: { data: Uint8Array; alto: number }[] = [];
    const altoBase = columnasGraficos === 1 ? 380 : 320;
    try {
      for (const id of ids) {
        const original = charts.find(c => c?.canvas?.id === id);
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
}
