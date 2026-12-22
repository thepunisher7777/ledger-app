(() => {
 'use strict';
 const C=window.LedgerSmartPayCore, KEY='ledger.smart-pay.device.v1';
 const DEVICE_COLUMNS='id,user_id,label,currency,categories,created_at,expires_at,revoked_at';
 let hooks, running=false, pending=[], status='', secret='', dialog;
 const prompted=new Set();
 const $=id=>document.getElementById(id);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function config(){try{return JSON.parse(localStorage.getItem(KEY)||'null');}catch{return null;}}
 function writeConfig(value){if(value)localStorage.setItem(KEY,JSON.stringify(value));else localStorage.removeItem(KEY);}
 function connection(){return window.LedgerCouple?.getCycleConnection?.();}
 async function identity(){
  const con=connection();if(!con?.client)throw Error('Conecta una identidad de Ledger para activar Smart Pay.');
  const {data,error}=await con.client.auth.getUser();
  if(error||!data?.user||connection()?.client!==con.client)throw Error('Inicia sesión con tu identidad de Ledger.');
  return {...con,user:data.user.id};
 }
 function same(ctx,cfg){return cfg&&cfg.user===ctx.user&&cfg.namespace===ctx.namespace;}
 async function assertOwner(ctx){const n=await identity();if(n.client!==ctx.client||n.user!==ctx.user)throw Error('La sesión ha cambiado. Operación cancelada.');}
 const check=r=>{if(r.error)throw Error('Smart Pay no está disponible. Comprueba la conexión o la configuración.');return r.data;};
 const categories=()=>[...new Set(hooks.categories())].filter(c=>typeof c==='string'&&c.length>0&&c.length<=100).slice(0,100);
 function updateBadge(){document.querySelectorAll('[data-smart-pay-label]').forEach(x=>{x.textContent=pending.length?'Smart Pay · '+pending.length+' por revisar':'Smart Pay';});}
 function notify(message){status=message;if($('smart-pay-status'))$('smart-pay-status').textContent=message;}
 async function events(ctx,device){return check(await ctx.client.from('ledger_smart_pay_events').select('*').eq('device_id',device).is('imported_at',null).order('received_at',{ascending:true}).limit(100));}
 async function ack(ctx,e){check(await ctx.client.from('ledger_smart_pay_events').update({imported_at:new Date().toISOString()}).eq('device_id',e.device_id).eq('event_id',e.event_id));}
 async function refresh({manual=false}={}){
  const cfg=config();if(!hooks||!cfg||running||!navigator.onLine||document.visibilityState==='hidden'||(!manual&&document.querySelector('dialog[open]')))return;
  running=true;
  try{
   const ctx=await identity();if(!same(ctx,cfg)){pending=[];updateBadge();throw Error('Smart Pay pertenece a otra identidad.');}
   const d=check(await ctx.client.from('ledger_smart_pay_devices').select(DEVICE_COLUMNS).eq('id',cfg.id).maybeSingle());
   if(!d){pending=[];updateBadge();throw Error('Conexión no encontrada.');}
   const cats=categories();
   if(!d.revoked_at&&JSON.stringify(d.categories)!==JSON.stringify(cats)){
    await assertOwner(ctx);check(await ctx.client.from('ledger_smart_pay_devices').update({categories:cats}).eq('id',cfg.id));
   }
   const rows=await events(ctx,cfg.id);await assertOwner(ctx);
   if(config()?.id!==cfg.id)throw Error('La conexión ha cambiado.');
   const review=[];let imported=0;
   for(const e of rows){
    if(config()?.id!==cfg.id||connection()?.client!==ctx.client)break;
    // A locally durable receipt survives retries even after the movement is edited/deleted.
    if(hooks.hasReceipt(C.transactionId(e))){await ack(ctx,e);continue;}
    const account=hooks.accounts().find(a=>a.name===cfg.account);
    if(!C.isValid(e)||!account||account.currency!==e.currency||!cats.includes(e.category)||hooks.duplicate(e,account)){review.push(e);continue;}
    await assertOwner(ctx);
    if(config()?.id!==cfg.id||config()?.account!==cfg.account)break;
    if(hooks.record(e,account,e.category)){imported++;hooks.render();await ack(ctx,e);}else review.push(e);
   }
   pending=review;updateBadge();
   if(imported){hooks.render();hooks.toast(imported+' pago(s) de Apple Pay registrado(s)');}
   if(manual||dialog?.open)notify(review.length?review.length+(review.length===1?' pago pendiente de revisar.':' pagos pendientes de revisar.'):'Bandeja al día.');
   if(dialog?.open&&!secret)await show(ctx,cfg);
   else if(review.some(e=>!prompted.has(C.transactionId(e)))&&!window.LedgerCouple?.isActive()&&!document.querySelector('dialog[open]')){
    review.forEach(e=>prompted.add(C.transactionId(e)));
    setTimeout(()=>{if(config()?.id===cfg.id&&!document.querySelector('dialog[open]'))open();},0);
   }
  }catch(e){if(manual||dialog?.open)notify(e.message||'No se pudo sincronizar.');}
  finally{running=false;updateBadge();}
 }
 function ensureDialog(){
  if(dialog)return dialog;
  dialog=document.createElement('dialog');dialog.id='smart-pay-dialog';dialog.className='sheet';dialog.setAttribute('aria-label','Ledger Smart Pay');
  document.body.append(dialog);
  dialog.addEventListener('close',()=>{secret='';dialog.replaceChildren();});
  return dialog;
 }
 const opt=(value,label,selected=false)=>'<option value="'+esc(value)+'" '+(selected?'selected':'')+'>'+esc(label)+'</option>';
 function layout(body){ensureDialog().innerHTML='<div class="sheet-card compact-sheet"><div class="sheet-handle"></div><div class="sheet-head"><h2>Smart Pay</h2><button class="icon-btn" id="smart-pay-close" aria-label="Cerrar">✕</button></div><p id="smart-pay-status" role="status" class="notice">'+esc(status)+'</p>'+body+'</div>';$('smart-pay-close').onclick=()=>dialog.close();}
 async function open(){
  ensureDialog();if(!dialog.open)dialog.showModal();status='Comprobando conexión…';layout('');
  try{const ctx=await identity();if(!same(ctx,config())){pending=[];updateBadge();}status='';await show(ctx,config());if(config())refresh({manual:true});}
  catch(e){notify(e.message);layout('<p>Personal seguirá funcionando sin cuenta. Para recibir pagos con la app cerrada necesitas una identidad privada.</p><button class="primary-btn" id="smart-pay-login">Iniciar sesión en Ledger</button>');$('smart-pay-login').onclick=()=>{dialog.close();window.LedgerCouple.requestCycleLogin();};}
 }
 async function show(ctx,cfg){
  const ds=check(await ctx.client.from('ledger_smart_pay_devices').select(DEVICE_COLUMNS).order('created_at',{ascending:false}));
  await assertOwner(ctx);if(!dialog?.open)return;
  const bound=same(ctx,cfg)?ds.find(d=>d.id===cfg.id):null;
  const accounts=hooks.accounts();
  const intro='<p><a href="docs/SMART_PAY.md" target="_blank" rel="noopener noreferrer">Guía de configuración de Atajos</a></p><p>Los pagos se guardan en una bandeja privada. Solo se incorporan a Personal al abrir Ledger, con la cuenta y categoría adecuadas. No se comparten con Pareja automáticamente.</p>';
  let body='';
  if(bound){

   body+='<h3>Pendientes de revisar</h3>';
   if(!pending.length)body+='<p>No hay pagos pendientes en esta sesión. Pulsa Sincronizar para consultar la bandeja.</p>';
   for(const [i,e] of pending.entries()){
    if(!C.isValid(e))continue;
    const dup=hooks.duplicate(e,accounts.find(a=>a.name===cfg.account));
    body+='<div class="card smart-pay-event"><b>'+esc(e.merchant)+'</b><strong class="smart-pay-amount">'+esc(new Intl.NumberFormat(undefined,{style:'currency',currency:e.currency}).format(e.amount_minor/100))+'</strong><p>'+esc(e.local_date)+'</p>'+(dup?'<p>Posible duplicado: comprueba si ya lo has registrado.</p>':'')+'<label>Categoría<select class="settings-select" id="smart-pay-cat-'+i+'">'+opt('','Elige la categoría')+categories().map(c=>opt(c,c,c===e.category)).join('')+'</select></label><label><input id="smart-pay-learn-'+i+'" type="checkbox" checked> Recordar este comercio</label><div class="safety-row"><button class="primary-btn" data-smart-pay-confirm="'+i+'">Registrar</button><button class="secondary-btn" data-smart-pay-ignore="'+i+'">Ya registrado / descartar</button></div></div>';
   }
   body+='<div class="card"><h3>'+esc(bound.label)+'</h3><p>'+esc(bound.currency)+' · '+(bound.revoked_at?'Revocada':new Date(bound.expires_at)<new Date()?'Caducada':'Conectada')+'</p><label>Cuenta local<select id="smart-pay-account" class="settings-select">'+opt('','Selecciona una cuenta')+accounts.filter(a=>a.currency===bound.currency).map(a=>opt(a.name,a.name,a.name===cfg.account)).join('')+'</select></label><button class="secondary-btn" id="smart-pay-sync">Sincronizar bandeja</button></div>';
  }else{
   body+='<div class="card"><h3>Conectar Apple Pay</h3><label>Nombre de la automatización<input class="settings-select" id="smart-pay-device-name" maxlength="60" value="iPhone · Apple Pay"></label><label>Cuenta de Ledger<select class="settings-select" id="smart-pay-new-account">'+accounts.filter(a=>['EUR','USD'].includes(a.currency)).map(a=>opt(a.name,a.name+' · '+a.currency)).join('')+'</select></label><p>Al activar, autorizas enviar a Supabase comercio, importe, fecha, divisa y tus nombres de categorías. No se envían tarjetas, saldos ni historial. Esta vista previa admite una tarjeta y cuenta por instalación; selecciona solo esa tarjeta.</p><button id="smart-pay-create" class="primary-btn">Activar y generar clave</button></div>';
  }
  body+=intro;
  if(ds.length){
   body+='<h3>Conexiones</h3>';
   for(const d of ds)body+='<div class="card"><b>'+esc(d.label)+'</b><p>'+esc(d.currency)+' · '+(d.revoked_at?'Revocada':new Date(d.expires_at)<new Date()?'Caducada':'Activa')+'</p>'+(d.revoked_at?'<button class="secondary-btn" data-smart-pay-delete="'+esc(d.id)+'">Eliminar datos de conexión</button>':'<button class="secondary-btn negative" data-smart-pay-revoke="'+esc(d.id)+'">Revocar clave</button>')+'</div>';
  }
  if(bound){
   const rules=check(await ctx.client.from('ledger_smart_pay_rules').select('merchant_key,category').eq('device_id',bound.id).order('merchant_key').limit(100));
   await assertOwner(ctx);if(!dialog.open)return;
   if(rules.length)body+='<h3>Comercios aprendidos</h3>'+rules.map((r,i)=>'<div class="settings-row"><div class="settings-copy"><b>'+esc(r.merchant_key)+'</b><span>'+esc(r.category)+'</span></div><button data-smart-pay-forget="'+i+'">Olvidar</button></div>').join('');
   layout(body);
   dialog.querySelectorAll('[data-smart-pay-forget]').forEach(b=>b.onclick=()=>run(async()=>{await assertOwner(ctx);check(await ctx.client.from('ledger_smart_pay_rules').delete().eq('device_id',bound.id).eq('merchant_key',rules[+b.dataset.smartPayForget].merchant_key));await show(ctx,cfg);}));
  }else layout(body);
  if($('smart-pay-create'))$('smart-pay-create').onclick=()=>run(()=>create(ctx));
  if($('smart-pay-sync'))$('smart-pay-sync').onclick=()=>refresh({manual:true});
  if($('smart-pay-account'))$('smart-pay-account').onchange=e=>{try{writeConfig({...cfg,account:e.target.value});notify('Cuenta local actualizada.');refresh({manual:true});}catch{notify('No se pudo guardar la cuenta.');}};
  dialog.querySelectorAll('[data-smart-pay-revoke]').forEach(b=>b.onclick=()=>run(async()=>{if(!confirm('¿Revocar esta clave? El atajo dejará de enviar pagos.'))return;await assertOwner(ctx);check(await ctx.client.from('ledger_smart_pay_devices').update({revoked_at:new Date().toISOString()}).eq('id',b.dataset.smartPayRevoke));await show(ctx,config());}));
  dialog.querySelectorAll('[data-smart-pay-delete]').forEach(b=>b.onclick=()=>run(async()=>{if(!confirm('¿Eliminar la conexión y su bandeja del servidor? Los movimientos ya guardados localmente no cambian.'))return;await assertOwner(ctx);check(await ctx.client.from('ledger_smart_pay_devices').delete().eq('id',b.dataset.smartPayDelete));if(config()?.id===b.dataset.smartPayDelete){writeConfig(null);pending=[];updateBadge();}await show(ctx,config());}));
  dialog.querySelectorAll('[data-smart-pay-confirm],[data-smart-pay-ignore]').forEach(b=>b.onclick=()=>run(()=>review(ctx,cfg,b)));
 }
 async function run(fn){
  if(running)return;running=true;
  try{await fn();}catch(e){notify(e.message||'No se pudo completar.');}finally{running=false;}
 }
 async function create(ctx){
  const name=$('smart-pay-device-name').value.trim(),account=hooks.accounts().find(a=>a.name===$('smart-pay-new-account').value);
  if(!name||!account)throw Error('Selecciona el nombre y la cuenta.');
  await assertOwner(ctx);
  const bytes=crypto.getRandomValues(new Uint8Array(32));const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
  const token='lsp_'+hex(bytes),hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))),id=crypto.randomUUID();
  check(await ctx.client.from('ledger_smart_pay_devices').insert({id,label:name,currency:account.currency,categories:categories(),token_hash:hash}));
  try{await assertOwner(ctx);writeConfig({id,user:ctx.user,namespace:ctx.namespace,account:account.name});}
  catch(e){await ctx.client.from('ledger_smart_pay_devices').update({revoked_at:new Date().toISOString()}).eq('id',id);throw e;}
  secret=token;status='Clave creada. Cópiala ahora; Ledger no volverá a mostrarla.';
  const endpoint='https://'+ctx.namespace+'/functions/v1/ledger-smart-pay';
  // Never interpolate a credential into URLs, analytics or persistent storage.
  layout('<p>Configura el disparador Transacción en Atajos de iOS. Ejecutar inmediatamente; elige solo la tarjeta correspondiente a esta cuenta.</p><label>URL<input readonly id="smart-pay-url" value="'+esc(endpoint)+'" class="settings-select"></label><label>Cabecera x-ledger-token<input readonly id="smart-pay-token" type="password" class="settings-select"></label><button id="smart-pay-copy" class="primary-btn">Copiar clave privada</button><p>POST JSON: action=capture, event_id único, merchant, amount_minor (céntimos), currency, paid_at ISO 8601, local_date YYYY-MM-DD. Si faltan importe o comercio, no envíes el pago.</p><p>Si result=pending, selecciona una categoría de categories y envía action=classify con el mismo event_id y category. Puedes poner learn=true para recordarlo. Si cancelas, queda en la bandeja.</p><button class="secondary-btn" id="smart-pay-copy-example">Copiar ejemplo JSON (sin clave)</button><button class="secondary-btn" id="smart-pay-done">He copiado la clave</button>');
  $('smart-pay-token').value=token;
  $('smart-pay-copy').onclick=async()=>{try{await navigator.clipboard.writeText(secret);notify('Clave copiada.');}catch{notify('No se pudo copiar. Selecciona la clave manualmente.');$('smart-pay-token').type='text';$('smart-pay-token').select();}};
  $('smart-pay-copy-example').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify({action:'capture',event_id:'EJEMPLO-UNICO',merchant:'Comercio',amount_minor:1299,currency:account.currency,paid_at:new Date().toISOString(),local_date:new Date().toISOString().slice(0,10)},null,2));notify('Ejemplo copiado. Sustituye por las variables de Atajos.');}catch{notify('No se pudo copiar.');}};
  $('smart-pay-done').onclick=()=>{secret='';open();};
 }
 async function review(ctx,cfg,b){
  const ignore=b.hasAttribute('data-smart-pay-ignore'),i=Number(ignore?b.dataset.smartPayIgnore:b.dataset.smartPayConfirm),e=pending[i];
  if(!e||!same(ctx,cfg)||config()?.id!==cfg.id)throw Error('Vuelve a sincronizar la bandeja.');
  const category=$('smart-pay-cat-'+i).value,learn=$('smart-pay-learn-'+i).checked;
  const account=hooks.accounts().find(a=>a.name===config()?.account);
  if(ignore){if(!confirm('¿Marcar como revisado sin crear movimiento?'))return;}
  else {
   if(!account||account.currency!==e.currency||!categories().includes(category))throw Error('Selecciona cuenta compatible y categoría.');
   if(hooks.duplicate(e,account)&&!confirm('Puede ser un duplicado. ¿Registrar de todas formas?'))return;
  }
  await assertOwner(ctx);
  if(config()?.id!==cfg.id||(!ignore&&config()?.account!==account?.name))throw Error('La conexión ha cambiado.');
  if(!(ignore?hooks.skip(e):hooks.record(e,account,category)))throw Error('No se pudo guardar localmente. El pago sigue pendiente.');
  hooks.render();
  if(!ignore&&learn){try{check(await ctx.client.from('ledger_smart_pay_rules').upsert({device_id:e.device_id,merchant_key:e.merchant_key,category}));}catch{hooks.toast('Pago guardado; no se pudo recordar el comercio.');}}
  await ack(ctx,e);pending=pending.filter(x=>x.event_id!==e.event_id);hooks.render();updateBadge();notify(ignore?'Pago revisado.':'Pago guardado.');await show(ctx,config());
 }
 function mount(){
  if(!hooks||window.LedgerCouple?.isActive())return;
  document.querySelectorAll('[data-smart-pay-label]').forEach(b=>b.onclick=open);updateBadge();
 }
 function disconnectLocal(){writeConfig(null);pending=[];prompted.clear();secret='';if(dialog?.open)dialog.close();updateBadge();}
 window.LedgerSmartPay={configure(h){hooks=h;setTimeout(()=>refresh(),1000);},mount,open,refresh,hasConfig:()=>!!config(),disconnectLocal,sessionChanged(event,user){if(event==='SIGNED_OUT'||(user&&config()&&user!==config().user)){pending=[];prompted.clear();secret='';if(dialog?.open)dialog.close();updateBadge();}}};
 window.addEventListener('focus',()=>refresh());
 window.addEventListener('online',()=>refresh());
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
 window.setInterval(()=>{if(config()&&document.visibilityState==='visible')refresh();},60000);
})();
