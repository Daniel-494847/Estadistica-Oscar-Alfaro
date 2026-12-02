// Utilidades de archivos y descargas usadas por la aplicación.

/** Descarga un Blob con un nombre de archivo y libera la URL temporal. */
export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Descarga un objeto como archivo JSON con formato legible. */
export function descargarJson(obj: unknown, nombre: string) {
  descargarBlob(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }), nombre);
}

/** Reduce una imagen a un cuadrado JPEG (por defecto 240×240) para escudos. */
export function reducirImagen(file: File, lado = 240): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = lado;
      c.height = lado;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, lado, lado);
      const s = Math.min(lado / img.width, lado / img.height);
      ctx.drawImage(img, (lado - img.width * s) / 2, (lado - img.height * s) / 2, img.width * s, img.height * s);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Imagen inválida'));
    };
    img.src = url;
  });
}
