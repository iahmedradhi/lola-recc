"use client";
import * as XLSX from "xlsx";

export type Row = Record<string, string | number | boolean | null | undefined>;

export function exportExcel(filename: string, sheets: { name: string; rows: Row[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Note: "No records" }]);
    const cols = Object.keys(s.rows[0] || { Note: "" });
    ws["!cols"] = cols.map((c) => ({ wch: Math.min(45, Math.max(10, c.length + 2, ...s.rows.slice(0, 200).map((r) => String(r[c] ?? "").length + 1))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export async function readExcel(file: File): Promise<Row[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Row>(ws, { defval: "", raw: false, dateNF: "yyyy-mm-dd" });
}
