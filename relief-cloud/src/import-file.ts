import Papa from 'papaparse';
import type { ImportData } from '../shared/model';

function normalize(rows: Record<string, unknown>[], registry: Record<string, unknown>[] = []): ImportData {
  if (!rows.length || !['guru_id','hari_no','waktu','masa_mula','masa_tamat','subjek_label','kelas_label'].every(k => k in rows[0])) throw new Error('Header Jadual tidak lengkap. Gunakan fail eksport daripada JadualPDF.');
  const names = new Map<string,string>();
  for (const row of registry) if (row.guru_id && row.nama_guru) names.set(String(row.guru_id), String(row.nama_guru));
  for (const row of rows) {
    const id = String(row.guru_id ?? ''), name = String(row.nama_guru ?? names.get(id) ?? '');
    if (!id || !name || (names.has(id) && names.get(id) !== name)) throw new Error('Nama guru dan ID sumber tidak sepadan.');
    names.set(id, name);
    for (const key of ['masa_mula','masa_tamat']) {
      const value = row[key];
      if (value instanceof Date) row[key] = `${value.getUTCHours().toString().padStart(2,'0')}:${value.getUTCMinutes().toString().padStart(2,'0')}`;
      else if (typeof value === 'number') { const n = Math.round(value * 1440); row[key] = `${Math.floor(n / 60).toString().padStart(2,'0')}:${(n % 60).toString().padStart(2,'0')}`; }
    }
  }
  return { teachers: [...names].map(([sourceId,name]) => ({ sourceId,name })), rows };
}
export async function parseTimetable(file: File): Promise<ImportData> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Had fail ialah 5 MB.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'csv') {
    const parsed = Papa.parse<Record<string,unknown>>((await file.text()).replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim() });
    if (parsed.errors.length) throw new Error('CSV tidak sah. Semak bilangan lajur dan tanda petikan.');
    return normalize(parsed.data);
  }
  if (extension === 'json') {
    const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    if (!Array.isArray(raw.jadual)) throw new Error('JSON mesti mengandungi jadual dan guru daripada JadualPDF.');
    return normalize(raw.jadual, raw.guru || []);
  }
  if (extension === 'xlsx') {
    const { default:readWorkbook } = await import('read-excel-file/browser');
    const sheets=await readWorkbook(file);
    const sheetRows = (name: string) => {
      const sheet = sheets.find(s=>s.sheet===name);
      if (!sheet) return [];
      const header=sheet.data[0]?.map(v=>String(v??'').trim())||[];
      return sheet.data.slice(1).filter(row=>row.some(v=>v!==null&&v!=='')).map(row=>Object.fromEntries(header.map((h,i)=>[h,row[i]??''])));
    };
    return normalize(sheetRows('Jadual'), sheetRows('Guru'));
  }
  throw new Error('Pilih fail CSV, Excel (.xlsx) atau JSON.');
}
