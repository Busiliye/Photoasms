import Papa from 'papaparse';
import ExcelJS from 'exceljs';

export interface Sheet {
  headers: string[];
  rows: string[][];
}

const MAX_ROWS = 200_000;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return String(v);
}

/** Reads CSV or Excel (.xlsx) into headers + rows of strings. The first row is the header. */
export async function readSheet(data: Buffer, filename: string): Promise<Sheet> {
  const lower = filename.toLowerCase();
  let table: string[][];
  if (lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(data as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { headers: [], rows: [] };
    table = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as ExcelJS.CellValue[]).slice(1);
      table.push(vals.map(cellText));
    });
  } else if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const parsed = Papa.parse<string[]>(data.toString('utf8').replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' });
    table = parsed.data.map((r) => r.map((c) => String(c ?? '')));
  } else {
    throw new Error('Upload a .csv or .xlsx file');
  }
  if (table.length - 1 > MAX_ROWS) throw new Error(`Files are limited to ${MAX_ROWS.toLocaleString()} rows`);
  const [headers = [], ...rows] = table;
  return { headers: headers.map((h) => h.trim()), rows };
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return Papa.unparse(rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)).replace(/^([=+\-@\t\r])/, "'$1"))));
}

export async function toXlsx(sheetName: string, rows: (string | number | null | undefined)[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  for (const r of rows) ws.addRow(r.map((c) => (typeof c === 'string' ? c.replace(/^([=+\-@\t\r])/, "'$1") : c)));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
