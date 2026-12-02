// Tipos y catálogo de los gráficos estadísticos.

export type TipoGrafico =
  | 'columna'
  | 'linea'
  | 'pastel'
  | 'barras'
  | 'area'
  | 'dispersion'
  | 'histograma'
  | 'combinado';

export const TIPOS_GRAFICO: TipoGrafico[] = [
  'columna',
  'linea',
  'pastel',
  'barras',
  'area',
  'dispersion',
  'histograma',
  'combinado',
];
