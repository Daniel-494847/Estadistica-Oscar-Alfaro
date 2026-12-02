import { Col, Fila, Reprobado, definir } from './config';

/** Valores ya calculados de una hoja de la vista previa (uno por trimestre). */
export interface VistaHoja {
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
