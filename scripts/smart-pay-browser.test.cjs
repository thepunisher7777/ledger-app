const {chromium}=require('playwright-core'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{try{let file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep)&&file!==root)throw Error();if((await fs.stat(file)).isDirectory())file=path.join(file,'index.html');res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'es-ES'});
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await c.addInitScript(()=>{localStorage.setItem('ledger.analytics.consent.v1','no');localStorage.setItem('ledger.onboarding.v1','done');});
  const p=await c.newPage();await p.goto(origin+'/');await p.locator('[data-route=settings]').click();
  await p.evaluate(()=>{
   const device='dddddddd-dddd-4ddd-8ddd-dddddddddddd',user='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',namespace='fixture.invalid',date=new Date().toISOString();
   const base={device_id:device,merchant_key:'mercadona',merchant:'Mercadona',amount_minor:1299,currency:'EUR',paid_at:date,local_date:date.slice(0,10),category:'Comida',received_at:date,imported_at:null};
   const data={ledger_smart_pay_devices:[{id:device,user_id:user,label:'iPhone ficticio',currency:'EUR',categories:['Comida'],created_at:date,expires_at:'2099-01-01',revoked_at:null}],ledger_smart_pay_events:[{...base,event_id:'payment-00001'},{...base,event_id:'payment-00002',merchant:'Café ficticio',merchant_key:'cafe ficticio',amount_minor:499,category:null}],ledger_smart_pay_rules:[]};
   const client={auth:{getUser:async()=>({data:{user:{id:user}},error:null})},from(table){
    let op='select',filters=[],value,one=false;
    const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},is(k,v){filters.push(x=>x[k]===v);return q},order(){return q},limit(){return q},maybeSingle(){one=true;return q},update(v){op='update';value=v;return q},upsert(v){op='upsert';value=v;return q},delete(){op='delete';return q},then(resolve,reject){
     try{let rows=data[table].filter(x=>filters.every(f=>f(x)));if(op==='update')rows.forEach(x=>Object.assign(x,value));if(op==='upsert')data[table].push(value);resolve({data:one?rows[0]||null:rows,error:null});}catch(e){reject(e);}
    }};return q;
   }};
   window.smartPayFixture=data;window.LedgerCouple.getCycleConnection=()=>({client,namespace});
   localStorage.setItem('ledger.smart-pay.device.v1',JSON.stringify({id:device,user,namespace,account:'Principal'}));
  });
  await p.locator('[data-smart-pay-label]').click();
  await p.locator('#smart-pay-sync').waitFor();
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('flowfi.public.v27')||'{}').transactions?.length===1);
  await p.locator('#smart-pay-cat-0').waitFor();
  assert.equal(await p.locator('#smart-pay-dialog .smart-pay-event').count(),1);
  assert.match(await p.locator('#smart-pay-dialog .smart-pay-event').innerText(),/Café ficticio/);
  const dims=await p.locator('#smart-pay-dialog .sheet-card').evaluate(el=>({width:el.scrollWidth,client:el.clientWidth,background:getComputedStyle(el).backgroundColor}));
  assert.ok(dims.width<=dims.client+1);assert.notEqual(dims.background,'rgba(0, 0, 0, 0)');
  await fs.mkdir(path.join(root,'browser-artifacts'),{recursive:true});await p.screenshot({path:path.join(root,'browser-artifacts','smart-pay-mobile.png')});
  await p.locator('#smart-pay-cat-0').selectOption('Restaurante');await p.locator('[data-smart-pay-confirm="0"]').click();
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('flowfi.public.v27')).transactions.length===2);
  await p.waitForFunction(()=>window.smartPayFixture.ledger_smart_pay_events.every(e=>e.imported_at));
  const result=await p.evaluate(()=>({state:JSON.parse(localStorage.getItem('flowfi.public.v27')),rules:window.smartPayFixture.ledger_smart_pay_rules}));
  assert.equal(result.state.transactions[0].amount,12.99);assert.equal(result.state.transactions[1].category,'Restaurante');assert.equal(result.state.smartPayReceipts.length,2);assert.equal(result.rules[0].category,'Restaurante');
  await p.evaluate(()=>{window.smartPayFixture.ledger_smart_pay_events[0].imported_at=null;});
  await p.locator('#smart-pay-sync').click();await p.waitForFunction(()=>window.smartPayFixture.ledger_smart_pay_events.every(e=>e.imported_at));
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('flowfi.public.v27')).transactions.length),2);
  await p.evaluate(()=>window.LedgerSmartPay.sessionChanged('SIGNED_OUT'));
  assert.equal(await p.locator('#smart-pay-dialog[open]').count(),0);
  console.log('[OK] real Chromium mobile: auto import, pending review, merchant learning, durable retry receipt, responsive sheet and sign-out');
  await c.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
