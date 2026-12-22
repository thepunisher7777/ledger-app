// Wallet automation entry point. The only credential accepted here is a scoped
// per-device secret, never a Ledger session or a service key from the client.
const reply = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'
  } });
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({error:'method_not_allowed'},405);
  const token = req.headers.get('x-ledger-token') || '';
  if (!/^lsp_[0-9a-f]{64}$/.test(token)) return reply({error:'invalid_token'},401);
  try {
    if (!req.body) return reply({error:'invalid_body'},400);
    const reader=req.body.getReader();
    const chunks: Uint8Array[]=[];let size=0;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;
      if(size>8192){await reader.cancel();return reply({error:'body_too_large'},413);}
      chunks.push(value);
    }
    const bytes=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    let body;
    try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch{return reply({error:'invalid_body'},400);}
    if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'invalid_body'},400);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
    let service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!service){try{service=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default;}catch{ /* no key configured */ }}
    const url=Deno.env.get('SUPABASE_URL');
    if(!url||!service)return reply({error:'unavailable'},503);
    const r=await fetch(url+'/rest/v1/rpc/ledger_smart_pay_submit',{
      method:'POST',headers:{apikey:service,...(service.startsWith('sb_secret_')?{}:{authorization:'Bearer '+service}),'content-type':'application/json'},
      body:JSON.stringify({p_hash:hash,p_body:body})
    });
    if(!r.ok)return reply({error:'unavailable'},503);
    const result=await r.json();
    if(!result||![200,400,401,409,429].includes(result.status))return reply({error:'unavailable'},503);
    const {status,...output}=result;
    return reply(output,status);
  }catch{return reply({error:'unavailable'},503);}
});
