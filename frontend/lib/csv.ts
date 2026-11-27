// Exporta una tabla a CSV (se abre en Excel).

/**
 * El nombre y la dirección los escribe cualquiera en el checkout. Si una celda
 * empieza con = + - @, Excel la ejecuta como fórmula: se antepone un apóstrofo.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, rows: string[][]): void {
  // El BOM hace que Excel lea bien las tildes y la ñ
  const content = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
