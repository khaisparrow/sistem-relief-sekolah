import type { DayView, Identity, EmergencyResult } from '../shared/model';
import { sessionToken } from './auth';
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export function currentSession():'pagi'|'petang' {return sessionStorage.getItem('relief-session')==='petang'?'petang':'pagi';}
export function localUser() { return sessionStorage.getItem('relief-local-user') || 'admin@example.test'; }
export async function api<T>(path: string, data?: unknown): Promise<T> {
  const headers: Record<string,string> = { 'Content-Type': 'application/json' };
  if (import.meta.env.DEV) headers['X-Dev-User'] = localUser();
  else {const token=await sessionToken();if(token)headers.Authorization='Bearer '+token;}
  // The same key is reused for the one automatic network retry.
  const payload = data === undefined ? undefined : JSON.stringify({ key: crypto.randomUUID(), ...(data as object) });
  path+=(path.includes('?')?'&':'?')+'session='+currentSession();
  let response: Response;
  try { response = await fetch('/api/' + path, { method: payload ? 'POST' : 'GET', headers, body: payload }); }
  catch {
    await new Promise(resolve => setTimeout(resolve, 700));
    try { response = await fetch('/api/' + path, { method: payload ? 'POST' : 'GET', headers, body: payload }); }
    catch { throw new ApiError('Sambungan terputus. Draf masih ada. Muat semula data untuk menyemak rekod yang sudah disimpan.', 0); }
  }
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new ApiError('Sesi log masuk mungkin tamat. Buka semula aplikasi.', 401);
  const result = await response.json();
  if (!response.ok) throw new ApiError(result.message || 'Permintaan gagal.', response.status);
  return result;
}
export type Me = Identity & { today: string };
export type MutationResult = { day: DayView; affected?: number; replay?: boolean; batchId?:string; createdAssignmentIds?:string[]; emergency?:EmergencyResult };
