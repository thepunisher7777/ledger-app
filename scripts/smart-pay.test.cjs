const assert=require('node:assert/strict'),Core=require('../ledger-smart-pay.js'),fs=require('fs'),vm=require('vm');
const e={device_id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',event_id:'payment-00001',merchant:'Mercadona',currency:'EUR',amount_minor:1299,paid_at:'2026-12-22T11:30:00+01:00',local_date:'2026-12-22',category:'Comida'};
const account={name:'CaixaBank',currency:'EUR'};
assert.equal(Core.merchantKey('  CAFÉ -- 123'),'cafe 123');
const t=Core.toTransaction(e,account,['Comida']);
assert.equal(t.amount,12.99);assert.equal(t.type,'expense');assert.equal(t.category,'Comida');assert.equal(t.account,'CaixaBank');assert.equal(t.date,e.local_date);assert.equal(t.balanceEffectiveAt,Date.parse(e.paid_at));
assert.equal(Core.toTransaction(e,account,['Comida']).id,t.id);
assert.throws(()=>Core.toTransaction(e,{...account,currency:'USD'},['Comida']));
assert.throws(()=>Core.toTransaction({...e,category:'Inventada'},account,['Comida']));
assert.equal(Core.isValid({...e,local_date:'2026-99-99'}),false);
assert.equal(Core.isValid({...e,local_date:'2026-02-31'}),false);
assert.equal(Core.isValid({...e,amount_minor:-1}),false);
assert.equal(Core.possibleDuplicate(e,account,[t]),false);
assert.equal(Core.possibleDuplicate(e,account,[{...t,id:'manual'}]),true);
const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.ok(html.includes('smartPayStorageRaw'));assert.ok(html.includes('next.smartPayReceipts'));
assert.ok(sw.includes("'./ledger-smart-pay.js'")&&sw.includes("'./ledger-smart-pay-ui.js'"));
// Run actual Edge handler in a mock Deno environment, with a stub backend.
let handler,called=0;
const src=require('node:module').stripTypeScriptTypes(fs.readFileSync('supabase/functions/ledger-smart-pay/index.ts','utf8'));
vm.runInNewContext(src,{Deno:{serve:h=>handler=h,env:{get:k=>k==='SUPABASE_URL'?'https://example.test':k==='SUPABASE_SERVICE_ROLE_KEY'?'test-server-secret':undefined}},Response,Request,TextDecoder,TextEncoder,Uint8Array,crypto:globalThis.crypto,
 fetch:async(url,init)=>{called++;assert.equal(url,'https://example.test/rest/v1/rpc/ledger_smart_pay_submit');assert.equal(init.headers.authorization,'Bearer test-server-secret');const x=JSON.parse(init.body);assert.match(x.p_hash,/^[0-9a-f]{64}$/);assert.equal(x.p_body.action,'capture');return Response.json({status:200,result:'pending',categories:['Comida']});}});
(async()=>{
 const url='https://example.test/functions/v1/ledger-smart-pay',token='lsp_'+'a'.repeat(64);
 assert.equal((await handler(new Request(url))).status,405);
 assert.equal((await handler(new Request(url,{method:'POST',body:'{}'}))).status,401);
 assert.equal((await handler(new Request(url,{method:'POST',headers:{'x-ledger-token':token},body:'a'.repeat(9000)}))).status,413);
 assert.equal((await handler(new Request(url,{method:'POST',headers:{'x-ledger-token':token},body:'not json'}))).status,400);
 const res=await handler(new Request(url,{method:'POST',headers:{'x-ledger-token':token},body:JSON.stringify({action:'capture'})}));
 assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');assert.equal((await res.json()).result,'pending');assert.equal(called,1);
 console.log('[OK] Smart Pay money, date, categorization validation, duplicate detection, PWA and edge handler');
})().catch(e=>{console.error(e);process.exitCode=1;});
