/** Descarga un texto como archivo desde el navegador (no toca el repositorio). */
export const downloadTextFile = (fileName: string, text: string): void => {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
