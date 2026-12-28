import { afterEach, describe, expect, test, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { authenticate, authProxy } from '../worker/auth';

const base='https://example.neonauth.ap-southeast-1.aws.neon.tech/relief/auth';
const env={NEON_AUTH_BASE_URL:base,ADMIN_EMAILS:'admin@example.test',ALLOWED_EMAILS:'admin@example.test,ajk@example.test'};
const allowed=async(email:string)=>env.ALLOWED_EMAILS.split(',').includes(email);
afterEach(()=>vi.unstubAllGlobals());
describe('Neon authentication boundary',()=>{
  test('verified provider tokens are mapped to server roles; unverified or unlisted email is rejected',async()=>{
    const {privateKey,publicKey}=await generateKeyPair('EdDSA'),jwk={...await exportJWK(publicKey),kid:'test-key',alg:'EdDSA',use:'sig'};
    const mock=vi.fn().mockResolvedValue(Response.json({keys:[jwk]}));vi.stubGlobal('fetch',mock);
    const token=(email:string,verified:boolean)=>new SignJWT({email,emailVerified:verified}).setProtectedHeader({alg:'EdDSA',kid:'test-key'}).setSubject('test-user').setIssuer(new URL(base).origin).setAudience(new URL(base).origin).setIssuedAt().setExpirationTime('15m').sign(privateKey);
    const request=async(email:string,verified=true)=>new Request('https://relief.example/api/me',{headers:{Authorization:'Bearer '+await token(email,verified)}});
    expect((await authenticate(await request('admin@example.test'),env,allowed)).role).toBe('admin');
    expect((await authenticate(await request('ajk@example.test'),env,allowed)).role).toBe('coordinator');
    await expect(authenticate(await request('admin@example.test',false),env,allowed)).rejects.toThrow(/belum disahkan/);
    await expect(authenticate(await request('outsider@example.test'),env,allowed)).rejects.toThrow(/belum dibenarkan/);
    expect(mock).toHaveBeenCalledTimes(1);
  });
  test('proxy rejects cross-site requests and unlisted email before contacting provider',async()=>{
    const mock=vi.fn();vi.stubGlobal('fetch',mock);
    const request=(origin:string,email:string)=>new Request('https://relief.example/auth/email-otp/send-verification-otp',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email,type:'sign-in'})});
    await expect(authProxy(request('https://elsewhere.example','admin@example.test'),env,allowed)).rejects.toThrow(/Asal permintaan/);
    await expect(authProxy(request('https://relief.example','outsider@example.test'),env,allowed)).rejects.toThrow(/belum dibenarkan/);
    expect(mock).not.toHaveBeenCalled();
  });
  test('same-origin proxy keeps HttpOnly/Secure cookies and scopes them to application host',async()=>{
    const mock=vi.fn().mockResolvedValue(new Response('{}',{headers:{'set-cookie':'__Secure-session=example; Domain=example.neon.tech; Path=/relief/auth; HttpOnly; Secure; SameSite=None','set-auth-jwt':'example-jwt'}}));vi.stubGlobal('fetch',mock);
    const response=await authProxy(new Request('https://relief.example/auth/get-session',{headers:{Cookie:'__Secure-session=example'}}),env,allowed);
    expect(response.headers.get('set-cookie')).toBe('__Secure-session=example; HttpOnly; Secure; Path=/; SameSite=Lax');
    expect(response.headers.get('set-auth-jwt')).toBe('example-jwt');
    expect(mock.mock.calls[0][0]).toBe(base+'/get-session');
    expect(mock.mock.calls[0][1].headers.get('Cookie')).toBe('__Secure-session=example');
  });
});
