import {SupplementaryService} from './supplementary';
import { AppError, assert, dateValue,sessionValue } from '../shared/domain';
import type { ImportRequest } from '../shared/model';
import { authenticate, authProxy, type AuthEnv } from './auth';
import { neonDatabase, type Database } from './db';
import { ReliefService,hash } from './service';
import { AccessService } from './access';
import { EmergencyService } from './emergency';
import { PrintingService } from './printing';
import { ExtraTeacherService } from './extra-teachers';
import { PartnerService } from './partners';
import { MmiService } from './mmi';
import { PortalService } from './portal';
import { ProfileService } from './profiles';

export interface Env extends AuthEnv { PORTAL_LIMITER?:{limit:(o:{key:string})=>Promise<{success:boolean}>};PORTAL_IP_LIMITER?:{limit:(o:{key:string})=>Promise<{success:boolean}>};DATABASE_URL?: string; SCHOOL_NAME?: string; ASSETS?: { fetch(request: Request): Promise<Response> } }
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
async function body(request: Request): Promise<Record<string, unknown>> {
  assert(request.headers.get('Content-Type')?.includes('application/json'), 'Gunakan JSON.', 415);
  const reader = request.body?.getReader(); assert(reader, 'Permintaan kosong.');
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) { const part = await reader.read(); if (part.done) break; length += part.value.length; if (length > 6 * 1024 * 1024) { await reader.cancel(); throw new AppError('Permintaan melebihi 6 MB.', 413); } chunks.push(part.value); }
  const buffer = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  try { const result = JSON.parse(new TextDecoder().decode(buffer)); assert(result && typeof result === 'object' && !Array.isArray(result), 'JSON tidak sah.'); return result; }
  catch { throw new AppError('JSON tidak sah.'); }
}
export async function handle(request: Request, env: Env, database?: Database): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  try {
    const db = database ?? (env.DATABASE_URL ? neonDatabase(env.DATABASE_URL) : null);
    const access=db?new AccessService(db,env):null;
    const allowed=async(email:string)=>{assert(access,'Pangkalan data akses belum disambungkan.',503);return access.allowed(email);};
    if(url.pathname.startsWith('/auth/'))return await authProxy(request,env,allowed);
    if(['/api/shared/teachers','/api/shared/day'].includes(url.pathname)){
      assert(request.method==='GET','Portal bersama hanya untuk semakan.',405);assert(db,'Pangkalan data belum disambungkan.',503);
      const date=dateValue(url.searchParams.get('date')),session=sessionValue(url.searchParams.get('session')||'pagi');
      const teacherId=url.pathname==='/api/shared/day'?url.searchParams.get('teacherId')||'':'';
      if(url.pathname==='/api/shared/day')assert(teacherId.length>0&&teacherId.length<=100,'Pilih nama guru yang sah.');
      const dev=env.LOCAL_DEVELOPMENT==='true'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if(!dev){assert(env.PORTAL_IP_LIMITER,'Portal belum tersedia. Hubungi pentadbir.',503);const ip=request.headers.get('CF-Connecting-IP')||'unknown';assert((await env.PORTAL_IP_LIMITER.limit({key:'portal-ip:'+ip})).success,'Terlalu banyak semakan. Cuba semula sebentar lagi.',429);}
      const portal=new PortalService(db,env.SCHOOL_NAME),result=url.pathname==='/api/shared/teachers'?await portal.sharedTeachers(date,session):await portal.sharedDay(teacherId,date,session);
      return Response.json(result,{headers:{...headers,'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
    }
    if(url.pathname==='/api/teacher/day'){
      assert(request.method==='GET','Portal guru hanya untuk semakan.',405);assert(db,'Pangkalan data belum disambungkan.',503);
      const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];assert(token,'Pautan guru tidak sah atau telah tamat.',401);
      const dev=env.LOCAL_DEVELOPMENT==='true'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if(!dev){assert(env.PORTAL_LIMITER&&env.PORTAL_IP_LIMITER,'Portal belum tersedia. Hubungi pentadbir.',503);const ip=request.headers.get('CF-Connecting-IP')||'unknown';const ipCheck=await env.PORTAL_IP_LIMITER.limit({key:'portal-ip:'+ip});assert(ipCheck.success,'Terlalu banyak semakan. Cuba semula sebentar lagi.',429);const tokenCheck=await env.PORTAL_LIMITER.limit({key:await hash({portal:token})});assert(tokenCheck.success,'Terlalu banyak semakan. Cuba semula sebentar lagi.',429);}
      return Response.json(await new PortalService(db,env.SCHOOL_NAME).day(token,dateValue(url.searchParams.get('date')),sessionValue(url.searchParams.get('session')||'pagi')),{headers:{...headers,'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
    }
    const identity = await authenticate(request, env,allowed);
    if (url.pathname === '/api/me') return Response.json({ ...identity, today: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()) }, { headers });
    assert(db, 'Pangkalan data belum disambungkan.', 503);
    const service = new ReliefService(db, env.SCHOOL_NAME,sessionValue(url.searchParams.get('session')||'pagi'));
    let result: unknown;
    if (request.method === 'GET') {
      const date = url.searchParams.get('date');
      switch (url.pathname) {
        case '/api/day': result = await service.day(dateValue(date)); break;
        case '/api/revision': result = await service.revision(dateValue(date)); break;
        case '/api/candidates': {const allowPK=url.searchParams.get('allowPK')==='1';assert(!allowPK||identity.role==='admin','Pilihan PK hanya untuk pentadbir.',403);result=await service.candidates(dateValue(date),url.searchParams.get('lessonId')??'',allowPK);break;}
        case '/api/import': assert(identity.role === 'admin', 'Akses pentadbir diperlukan.', 403); result = await service.importInfo(); break;
        case '/api/supplementary':result=await new SupplementaryService(db,sessionValue(url.searchParams.get('session')||'pagi')).list(dateValue(date),identity);break;
        case '/api/extra-teachers': result=await new ExtraTeacherService(db).list(identity);break;
        case '/api/profiles': result=await new ProfileService(db).list(dateValue(date),identity);break;
        case '/api/partners': result=await new PartnerService(db,sessionValue(url.searchParams.get('session')||'pagi')).list();break;
        case '/api/mmi':result=await new MmiService(db).list(identity);break;
        case '/api/mmi/recommend':result=await new MmiService(db,sessionValue(url.searchParams.get('session')||'pagi')).recommendations(url.searchParams.get('assignmentId')||'',dateValue(date));break;
        case '/api/portal-links':result=await new PortalService(db).list(identity);break;
        case '/api/access': result=await access!.list(identity);break;
        default: throw new AppError('Endpoint tidak ditemui.', 404);
      }
    } else if (request.method === 'POST') {
      const origin = request.headers.get('Origin');
      assert(!origin || origin === url.origin, 'Asal permintaan tidak dibenarkan.', 403);
      const data = await body(request);
      if(url.pathname==='/api/supplementary/preview')result=await new SupplementaryService(db,sessionValue(url.searchParams.get('session')||'pagi')).preview(data,identity);
      else if(url.pathname==='/api/supplementary/commit')result=await new SupplementaryService(db,sessionValue(url.searchParams.get('session')||'pagi')).commit(data,identity);
      else if(url.pathname==='/api/partners')result=await new PartnerService(db,sessionValue(url.searchParams.get('session')||'pagi')).save(data,identity);
      else if(url.pathname==='/api/mmi')result=await new MmiService(db).save(data,identity);
      else if(url.pathname==='/api/mmi/attach')result=await new MmiService(db,sessionValue(url.searchParams.get('session')||'pagi')).attach(data,identity);
      else if(url.pathname==='/api/portal-links')result=await new PortalService(db).save(data,identity);
      else if(url.pathname==='/api/emergency/preview')result=await new EmergencyService(db,env.SCHOOL_NAME,sessionValue(url.searchParams.get('session')||'pagi')).preview(data);
      else if(url.pathname==='/api/emergency/commit')result=await new EmergencyService(db,env.SCHOOL_NAME,sessionValue(url.searchParams.get('session')||'pagi')).commit(data,identity);
      else if(url.pathname==='/api/print')result=await new PrintingService(db,env.SCHOOL_NAME,sessionValue(url.searchParams.get('session')||'pagi')).report(dateValue(data.date),data as unknown as import('../shared/model').PrintRequest);
      else if(url.pathname==='/api/extra-teachers')result=await new ExtraTeacherService(db).save(data,identity);
      else if(url.pathname==='/api/profiles')result=await new ProfileService(db).save(data,identity);
      else if (url.pathname === '/api/suggest') result = await service.propose(dateValue(data.date),data.lessonIds);
      else if(url.pathname==='/api/access/add'||url.pathname==='/api/access/remove')result=await access!.change(url.pathname.split('/').at(-1)!,data,identity);
      else if (url.pathname === '/api/import/preview' || url.pathname === '/api/import/commit') {
        assert(identity.role === 'admin', 'Import hanya untuk pentadbir.', 403);
        result = url.pathname.endsWith('/preview') ? await service.previewImport(data.payload as ImportRequest)
          : await service.commitImport(data.payload as ImportRequest, String(data.token), String(data.key), identity);
      } else {
        const operation = url.pathname.slice('/api/'.length);
        assert(['absences','assignments','assignment-change','assignment-cancel','absence-cancel','reset'].includes(operation), 'Endpoint tidak ditemui.', 404);
        result = await service.mutate(operation, data as unknown as Parameters<ReliefService['mutate']>[1], identity);
      }
    } else throw new AppError('Kaedah tidak dibenarkan.', 405);
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof AppError) return Response.json({ message: error.message }, { status: error.status, headers });
    const code = (error as { code?: string }).code;
    if (['23505','40001','40P01','55P03'].includes(code ?? '')) return Response.json({ message: 'Data sedang dikemas kini oleh pengguna lain. Muat semula dan semak pilihan.' }, { status: 409, headers });
    // Log a diagnostic code, never SQL parameters, connection strings, or school records.
    console.error('relief_request_failed', { code: code || (error instanceof Error ? error.name : 'unknown') });
    return Response.json({ message: 'Permintaan gagal. Muat semula untuk menyemak status sebelum mencuba lagi.' }, { status: 500, headers });
  }
}
export default { fetch: (request: Request, env: Env) => handle(request, env) };
