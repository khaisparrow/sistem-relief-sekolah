let token='', expiresAt=0;
let pending:Promise<string>|null=null;
export async function authAction(path:string,data:object={}) {
  const response=await fetch('/auth/'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok)throw new Error(result.message||'Log masuk gagal. Semak kod dan cuba semula.');
  token='';expiresAt=0;
  return result;
}
export async function sessionToken() {
  if(token&&Date.now()<expiresAt)return token;
  if(!pending)pending=(async()=>{
    const response=await fetch('/auth/get-session',{credentials:'same-origin',cache:'no-store'});
    if(!response.ok)return '';
    token=response.headers.get('set-auth-jwt')||'';
    expiresAt=Date.now()+10*60*1000;
    return token;
  })().finally(()=>{pending=null;});
  return pending;
}
export async function signOut(){await authAction('sign-out');location.reload();}
