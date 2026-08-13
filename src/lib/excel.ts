import ExcelJS from "exceljs";

type Dict = Record<string, any>;

const HEADER_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FF1E3A8A" },
};
const HEADER_FONT = {
  bold: true,
  color: { argb: "FFFFFFFF" },
  size: 12,
  name: "Calibri",
};
const HEADER_ALIGN = {
  vertical: "middle" as const,
  horizontal: "center" as const,
  wrapText: true,
};
const TITLE_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FF0F172A" },
};
const TITLE_FONT = {
  bold: true,
  color: { argb: "FFFFFFFF" },
  size: 16,
  name: "Calibri",
};
const BORDER = {
  top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
  right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
};

interface SheetSpec {
  name: string;
  columns: { header: string; key: string; width?: number }[];
  rows: Dict[];
  title?: string;
}

export async function buildWorkbook(sheets: SheetSpec[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MNR Warehouse";
  wb.created = new Date();

  for (const spec of sheets) {
    const ws = wb.addWorksheet(spec.name, {
      views: [{ state: "frozen", ySplit: spec.title ? 3 : 1 }],
    });

    if (spec.title) {
      ws.mergeCells(1, 1, 1, spec.columns.length);
      const c = ws.getCell(1, 1);
      c.value = spec.title;
      c.fill = TITLE_FILL;
      c.font = TITLE_FONT;
      c.alignment = { vertical: "middle", horizontal: "center" };
      ws.getRow(1).height = 28;
      ws.getRow(2).height = 6; // spacer
    }

    const headerRowIdx = spec.title ? 3 : 1;
    ws.columns = spec.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.width ?? 18,
    }));
    // When title exists, columns array set header on row 1 which we already merged; instead set header manually
    if (spec.title) {
      const hr = ws.getRow(headerRowIdx);
      spec.columns.forEach((c, i) => (hr.getCell(i + 1).value = c.header));
    }
    const headerRow = ws.getRow(headerRowIdx);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.alignment = HEADER_ALIGN;
      cell.border = BORDER;
    });

    spec.rows.forEach((row, i) => {
      const excelRow = ws.addRow(row);
      excelRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = BORDER;
        cell.alignment = { vertical: "middle", wrapText: true };
        cell.font = { name: "Calibri", size: 11 };
        if (i % 2 === 1) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF1F5F9" },
          };
        }
      });
    });

    ws.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: headerRowIdx, column: spec.columns.length },
    };
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function readWorkbook(
  file: File,
): Promise<Record<string, Dict[]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out: Record<string, Dict[]> = {};
  wb.eachSheet((ws) => {
    let headerRowIdx = 1;
    // If merged title, header is row 3
    const first = ws.getRow(1);
    if (first.getCell(1).isMerged) headerRowIdx = 3;
    const headers: string[] = [];
    ws.getRow(headerRowIdx).eachCell((c, colNumber) => {
      headers[colNumber - 1] = String(c.value ?? "").trim();
    });
    const rows: Dict[] = [];
    for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      if (!row.hasValues) continue;
      const obj: Dict = {};
      headers.forEach((h, i) => {
        if (!h) return;
        const v = row.getCell(i + 1).value;
        obj[h] =
          v && typeof v === "object" && "text" in (v as any)
            ? (v as any).text
            : v;
      });
      rows.push(obj);
    }
    out[ws.name] = rows;
  });
  return out;
}
