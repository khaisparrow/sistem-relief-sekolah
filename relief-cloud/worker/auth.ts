import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { AppError, assert } from '../shared/domain';
import type { Identity } from '../shared/model';
export interface AuthEnv {
  NEON_AUTH_BASE_URL?: string; ALLOWED_EMAILS?: string; ADMIN_EMAILS?: string;
  LOCAL_DEVELOPMENT?: string;
}
const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export const emails = (value = '') => value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
export function authBase(env:AuthEnv) {
  assert(env.NEON_AUTH_BASE_URL, 'Konfigurasi log masuk belum lengkap. Hubungi pentadbir.', 503);
  const url=new URL(env.NEON_AUTH_BASE_URL);
  assert(url.protocol==='https:' && url.hostname.endsWith('.neon.tech') && url.pathname.endsWith('/auth') && !url.search && !url.username && !url.password, 'Konfigurasi log masuk tidak sah.',503);
  return url;
}
export async function authenticate(request: Request, env: AuthEnv, allowed:(email:string)=>Promise<boolean>): Promise<Identity> {
  const host = new URL(request.url).hostname;
  if (env.LOCAL_DEVELOPMENT === 'true' && ['127.0.0.1', 'localhost', '[::1]'].includes(host)) {
    const email = request.headers.get('X-Dev-User') || 'admin@example.test';
    assert(['admin@example.test','ajk1@example.test','ajk2@example.test'].includes(email), 'Akaun ujian tidak sah.', 403);
    return { email, role: email === 'admin@example.test' ? 'admin' : 'coordinator', local: true };
  }
  const base=authBase(env), issuer=base.origin;
  assert(env.ADMIN_EMAILS,'Senarai pentadbir belum disediakan.',503);
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  assert(token, 'Sila log masuk menggunakan e-mel yang dibenarkan.', 401);
  if (!keys.has(base.href)) keys.set(base.href, createRemoteJWKSet(new URL(base.href + '/.well-known/jwks.json')));
  let payload:JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, keys.get(base.href)!, { issuer, audience: issuer, algorithms: ['EdDSA'] }));
  } catch {
    throw new AppError('Sesi tamat atau pengesahan tidak sah. Log masuk semula.', 401);
  }
  assert(payload.sub && payload.emailVerified===true && payload.banned!==true,'E-mel belum disahkan atau akaun disekat.',403);
  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
  assert(email && await allowed(email), 'Akaun ini belum dibenarkan oleh pentadbir.', 403);
  return { email, role: emails(env.ADMIN_EMAILS).includes(email) ? 'admin' : 'coordinator', local: false };
}

// Same-origin session proxy avoids third-party cookie restrictions. Database access
// still requires a verified JWT and the server-side allowlist on every API call.
export async function authProxy(request:Request,env:AuthEnv,allowedEmail:(email:string)=>Promise<boolean>):Promise<Response> {
  const url=new URL(request.url), path=url.pathname.slice('/auth/'.length);
  const allowed:Record<string,string>={'get-session':'GET','email-otp/send-verification-otp':'POST','sign-in/email-otp':'POST','sign-out':'POST'};
  assert(allowed[path]===request.method && !url.search,'Laluan log masuk tidak dibenarkan.',404);
  const base=authBase(env);
  const out=new Headers({Origin:url.origin,'Content-Type':'application/json'});
  const cookie=request.headers.get('Cookie'); if(cookie)out.set('Cookie',cookie);
  let body:string|undefined;
  if(request.method==='POST') {
    assert(request.headers.get('Origin')===url.origin,'Asal permintaan tidak dibenarkan.',403);
    assert(request.headers.get('Content-Type')?.includes('application/json'),'Gunakan JSON.',415);
    const reader=request.body?.getReader();assert(reader,'Permintaan kosong.');
    const chunks:Uint8Array[]=[];let size=0;
    while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>4096){await reader.cancel();throw new AppError('Permintaan terlalu besar.',413);}chunks.push(part.value);}
    const merged=new Uint8Array(size);let i=0;for(const chunk of chunks){merged.set(chunk,i);i+=chunk.length;}
    let data:Record<string,unknown>;try{data=JSON.parse(new TextDecoder().decode(merged));}catch{throw new AppError('JSON tidak sah.');}
    assert(data&&typeof data==='object'&&!Array.isArray(data),'JSON tidak sah.');
    if(path!=='sign-out'){
      const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
      assert(email && await allowedEmail(email),'E-mel ini belum dibenarkan. Hubungi pentadbir sekolah.',403);
      if(path==='email-otp/send-verification-otp')body=JSON.stringify({email,type:'sign-in'});
      else {assert(typeof data.otp==='string'&&/^\d{6}$/.test(data.otp),'Masukkan kod enam digit.');body=JSON.stringify({email,otp:data.otp});}
    } else body='{}';
  }
  const upstream=await fetch(base.href+'/'+path,{method:request.method,headers:out,body,redirect:'manual',signal:AbortSignal.timeout(15000)});
  const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  const jwt=upstream.headers.get('set-auth-jwt');if(jwt)headers.set('set-auth-jwt',jwt);
  for(const value of upstream.headers.getSetCookie()) {
    const local=value.replace(/;\s*Domain=[^;]*/ig,'').replace(/;\s*Path=[^;]*/ig,'').replace(/;\s*SameSite=[^;]*/ig,'');
    headers.append('Set-Cookie',local+'; Path=/; SameSite=Lax');
  }
  assert(upstream.status<300 || upstream.status>=400,'Respons log masuk tidak dijangka.',502);
  return new Response(upstream.body,{status:upstream.status,headers});
}
