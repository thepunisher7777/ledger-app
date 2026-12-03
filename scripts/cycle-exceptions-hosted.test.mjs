// Authorized fictitious identities only. No owner credentials or financial records are read.
import {createClient} from '@supabase/supabase-js';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const url=process.env.COUPLE_E2E_URL,key=process.env.COUPLE_E2E_PUBLIC_KEY;
if(url!=='https://tsmdkrllkafmlqcwzsii.supabase.co'||!key||process.env.COUPLE_E2E_ALLOW_MUTATIONS!=='fictional-only')throw Error('Explicit fictional-only test-project authorization required');
const Auth=createRequire(import.meta.url)('../couple-auth.js'),prefix='cycles_'+Date.now().toString(36),secret=()=>randomBytes(32).toString('hex');
const clients=Array.from({length:3},()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(30000)})}}));const [A,B,C]=clients;let space;
async function rpc(c,n,args){const {data,error}=await c.rpc(n,args);assert.ifError(error);return data;}
async function save(c,scope,day,ex,rev,s=null){return c.rpc('ledger_cycle_preferences_save',{p_scope:scope,p_base_day:day,p_exceptions:ex,p_revision:rev,p_space:s});}
try{
 for(let i=0;i<clients.length;i++){const password=secret(),name=prefix+i;await Auth.identity(clients[i],{action:'register',username:name,password,newRecoveryCode:secret()});assert.ifError((await clients[i].auth.signInWithPassword({email:name+'@ledger-users.invalid',password})).error);}
 assert.ifError((await save(A,'personal',28,{'2027-01':'2026-12-20'},0)).error);
 assert.ifError((await save(B,'personal',1,{},0)).error);
 const a=(await A.auth.getUser()).data.user.id;
 const denied=await B.from('ledger_cycle_preferences').select('*').eq('user_id',a);assert.ifError(denied.error);assert.deepEqual(denied.data,[]);
 assert.ok((await B.from('ledger_cycle_preferences').insert({user_id:a,cycle_start_day:28,exceptions:{}})).error);
 console.log('[OK] Hosted private preferences persist; independent B cannot read or spoof A owner');
 space=await rpc(A,'ledger_couple_create',{p_name:'FICTICIO ciclo QA',p_alias:'QA A',p_currency:'EUR'});
 const invite=await rpc(A,'ledger_couple_invite',{p_space:space});await rpc(B,'ledger_couple_join',{p_token:invite.token,p_alias:'QA B'});
 const saved=await save(A,'couple',1,{'2027-01':'2026-12-20'},0,space);assert.ifError(saved.error);
 const read=await B.from('ledger_couple_cycle_preferences').select('*').eq('space_id',space).single();assert.ifError(read.error);assert.equal(read.data.exceptions['2027-01'],'2026-12-20');
 const concurrent=await Promise.all([save(A,'couple',1,{'2027-01':'2026-12-19'},1,space),save(B,'couple',1,{'2027-01':'2026-12-18'},1,space)]);assert.equal(concurrent.filter(x=>!x.error).length,1);assert.equal(concurrent.find(x=>x.error).error.code,'PT409',JSON.stringify(concurrent.find(x=>x.error).error));
 assert.deepEqual((await C.from('ledger_couple_cycle_preferences').select('*').eq('space_id',space)).data,[]);assert.ok((await save(C,'couple',1,{},0,space)).error);
 console.log('[OK] Hosted two-member synchronization and actual simultaneous RPC writes: one succeeds, stale client conflicts; third identity blocked');
 const token=(await A.auth.getSession()).data.session.access_token;await rpc(A,'ledger_couple_leave',{p_space:space});assert.deepEqual((await A.from('ledger_couple_cycle_preferences').select('*').eq('space_id',space)).data,[]);assert.ok((await save(A,'couple',1,{},2,space)).error);
 await A.auth.signOut();const response=await fetch(url+'/rest/v1/ledger_cycle_preferences?select=user_id&user_id=eq.'+a,{headers:{apikey:key,Authorization:'Bearer '+token}});const replay=await response.json();assert.ok(response.status===401||Array.isArray(replay)&&replay.length===0);
 console.log('[OK] Hosted leave revokes shared permissions; logged-out token cannot replay private settings');
}finally{
 if(space)try{await A.rpc('ledger_couple_leave',{p_space:space});}catch{}
 await Promise.allSettled(clients.map(c=>c.auth.signOut()));
 console.log('[CLEANUP] Fictitious sessions ended; no real financial records read or written');
}
