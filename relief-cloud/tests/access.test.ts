import { beforeAll, afterAll, describe, expect, test, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { localDatabase } from '../scripts/local-db';
import { AccessService } from '../worker/access';
import { authenticate } from '../worker/auth';
import { handle } from '../worker/index';
import type { Identity } from '../shared/model';

const env={ADMIN_EMAILS:'admin@example.test',ALLOWED_EMAILS:'admin@example.test,first@example.test',NEON_AUTH_BASE_URL:'https://access-test.neonauth.aws.neon.tech/relief/auth'};
const admin:Identity={email:'admin@example.test',role:'admin',local:true},ajk:Identity={email:'first@example.test',role:'coordinator',local:true};
let local:Awaited<ReturnType<typeof localDatabase>>,access:AccessService;
const key=()=>crypto.randomUUID();
beforeAll(async()=>{local=await localDatabase();access=new AccessService(local.db,env);},30000);
afterAll(async()=>{vi.unstubAllGlobals();await local.close();});
describe.sequential('Coordinator membership',()=>{
  test('existing allowlist is imported once and protected admins are listed separately',async()=>{
    const [a,b]=await Promise.all([access.list(admin),new AccessService(local.db,env).list(admin)]);
    expect(a.admins).toEqual(['admin@example.test']);expect(a.members.map(m=>m.email)).toEqual(['first@example.test']);expect(b).toEqual(a);
    await expect(access.list(ajk)).rejects.toMatchObject({status:403});
  });
  test('add normalizes email, retries idempotently, rejects duplicates and malformed email',async()=>{
    const request={email:'  NEW@example.test ',key:key()};
    await access.change('add',request,admin);await access.change('add',request,admin);
    expect(await access.allowed('new@example.test')).toBe(true);
    await expect(access.change('add',{...request,key:key()},admin)).rejects.toMatchObject({status:409});
    await expect(access.change('add',{email:'bad-email',key:key()},admin)).rejects.toThrow(/tidak sah/);
    await expect(access.change('remove',{email:admin.email,key:key(),version:1},admin)).rejects.toMatchObject({status:403});
    await expect(access.change('add',{email:'other@example.test',key:key()},ajk)).rejects.toMatchObject({status:403});
  });
  test('removal is immediately enforced for the same verified JWT and bootstrap cannot restore access',async()=>{
    const {privateKey,publicKey}=await generateKeyPair('EdDSA');
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({keys:[{...await exportJWK(publicKey),kid:'access-key',alg:'EdDSA',use:'sig'}]})));
    const token=await new SignJWT({email:'first@example.test',emailVerified:true}).setProtectedHeader({alg:'EdDSA',kid:'access-key'}).setSubject('coordinator').setIssuer(new URL(env.NEON_AUTH_BASE_URL).origin).setAudience(new URL(env.NEON_AUTH_BASE_URL).origin).setIssuedAt().setExpirationTime('15m').sign(privateKey);
    const request=new Request('https://relief.example/api/me',{headers:{Authorization:'Bearer '+token}});
    expect((await authenticate(request,env,email=>access.allowed(email))).role).toBe('coordinator');
    const before=await access.list(admin),member=before.members.find(m=>m.email==='first@example.test')!;
    const change={email:member.email,version:member.version,key:key()};
    await access.change('remove',change,admin);await access.change('remove',change,admin);
    await expect(authenticate(request,env,email=>access.allowed(email))).rejects.toMatchObject({status:403});
    expect(await new AccessService(local.db,env).allowed(member.email)).toBe(false);
    expect((await handle(request,env,local.db)).status).toBe(403);
    vi.unstubAllGlobals();
  });
  test('re-add requires explicit action, stale removal fails and audit history remains',async()=>{
    await access.change('add',{email:'first@example.test',key:key()},admin);
    expect(await access.allowed('first@example.test')).toBe(true);
    await expect(access.change('remove',{email:'first@example.test',version:1,key:key()},admin)).rejects.toMatchObject({status:409});
    expect((await local.engine.query<{n:number}>("SELECT count(*)::int AS n FROM audit_events WHERE action LIKE 'access-%'")).rows[0].n).toBe(3);
  });
  test('coordinator cannot call management endpoints and cross-site writes are denied',async()=>{
    const read=await handle(new Request('http://localhost/api/access',{headers:{'X-Dev-User':'ajk1@example.test'}}),{...env,LOCAL_DEVELOPMENT:'true'},local.db);expect(read.status).toBe(403);
    const write=await handle(new Request('http://localhost/api/access/add',{method:'POST',headers:{Origin:'http://localhost','Content-Type':'application/json','X-Dev-User':'ajk1@example.test'},body:JSON.stringify({email:'x@example.test',key:key()})}),{...env,LOCAL_DEVELOPMENT:'true'},local.db);expect(write.status).toBe(403);
    const cross=await handle(new Request('http://localhost/api/access/add',{method:'POST',headers:{Origin:'https://elsewhere.example','Content-Type':'application/json'},body:JSON.stringify({email:'x@example.test',key:key()})}),{...env,LOCAL_DEVELOPMENT:'true'},local.db);expect(cross.status).toBe(403);
  });
});
