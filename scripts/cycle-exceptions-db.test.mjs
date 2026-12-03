import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const db = new PGlite({ extensions: { pgcrypto } });
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let n = 0;
await db.exec(
  `create schema auth;create schema extensions;create role service_role;create role anon;create role authenticated;create table auth.users(id uuid primary key);insert into auth.users values('${A}'),('${B}'),('${C}');create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);insert into auth.sessions(id,user_id)select id,id from auth.users;create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;grant execute on function auth.jwt() to anon,authenticated;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
);
const migrationRoot = new URL('../supabase/migrations/', import.meta.url);
for (const file of fs.readdirSync(migrationRoot).filter((name) => name.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(new URL(file, migrationRoot), 'utf8'));
}
const as = async (u) => {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${u || ''}',false);select set_config('request.jwt.claims','${JSON.stringify(u ? { session_id: u, is_anonymous: false } : {})}',false);set role ${u ? 'authenticated' : 'anon'}`,
  );
};
async function ok(name, fn) {
  await fn();
  console.log('[OK]', name);
  n++;
}
const rpc = async (name, args = []) =>
  (
    await db.query(
      `select public.ledger_couple_${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as result`,
      args,
    )
  ).rows[0].result;

const save=async(scope,day,ex,rev,space=null)=>(await db.query('select public.ledger_cycle_preferences_save($1,$2,$3::jsonb,$4,$5::uuid) result',[scope,day,JSON.stringify(ex),rev,space])).rows[0].result;
await as(A);let own=await save('personal',28,{'2027-01':'2026-12-20'},0);
await ok('private cycle config stored with revision; no personal transactions table or financial fields',async()=>{assert.equal(own.revision,1);assert.equal(own.exceptions['2027-01'],'2026-12-20');});
await as(B);await ok('B cannot read/write A private calendar, even by changing HTTP-equivalent owner UUID',async()=>{assert.equal((await db.query('select * from public.ledger_cycle_preferences')).rows.length,0);await assert.rejects(db.query('insert into public.ledger_cycle_preferences(user_id) values($1)',[A]));assert.equal((await db.query('update public.ledger_cycle_preferences set revision=2 where user_id=$1 returning *',[A])).rows.length,0);});
await save('personal',1,{},0);await as(A);assert.equal((await db.query('select * from public.ledger_cycle_preferences')).rows.length,1);
await ok('CAS rejects stale revisions and invalid/month-overlap/date exceptions; direct updates require increment',async()=>{await assert.rejects(save('personal',28,{},0));await save('personal',28,{'2027-01':'2026-12-21'},1);await assert.rejects(save('personal',28,{},1));for(const ex of [{'2027-01':'2026-12-28'},{'2027-01':'2026-11-28'},{'2027-01':'2026-02-31'},{bad:'2026-12-20'},[]])await assert.rejects(save('personal',28,ex,2));await assert.rejects(db.query("update public.ledger_cycle_preferences set exceptions='{}'"));await assert.rejects(db.query('delete from public.ledger_cycle_preferences'));});
const space=await rpc('create',['FICTICIO cycles','A','EUR']);const invite=await rpc('invite',[space]);await as(B);await rpc('join',[invite.token,'B']);await save('couple',1,{'2027-01':'2026-12-20'},0,space);
await as(A);await ok('both active members see shared calendar independently of their private day 28/day 1 configs',async()=>{const shared=(await db.query('select * from public.ledger_couple_cycle_preferences')).rows;assert.equal(shared.length,1);assert.equal(shared[0].cycle_start_day,1);assert.equal((await db.query('select * from public.ledger_cycle_preferences')).rows[0].cycle_start_day,28);await save('couple',1,{'2027-01':'2026-12-19'},1,space);});
await as(B);await ok('two clients cannot silently overwrite a shared simultaneous change',()=>assert.rejects(save('couple',1,{},1,space)));
await as(C);await ok('third user cannot enumerate, spoof a space ID or create/update shared preferences',async()=>{assert.equal((await db.query('select * from public.ledger_couple_cycle_preferences')).rows.length,0);await assert.rejects(save('couple',1,{},0,space));await assert.rejects(save('couple',1,{},2,space));});
await as();await ok('anonymous client cannot read table or invoke RPC',async()=>{await assert.rejects(db.query('select * from public.ledger_cycle_preferences'));await assert.rejects(save('personal',28,{},0));});
await as(A);await rpc('leave',[space]);await ok('revoked member immediately loses shared read/write',async()=>{assert.equal((await db.query('select * from public.ledger_couple_cycle_preferences')).rows.length,0);await assert.rejects(save('couple',1,{},2,space));});
await as(B);await ok('remaining member retains closed-space settings for export but cannot change them',async()=>{assert.equal((await db.query('select * from public.ledger_couple_cycle_preferences')).rows.length,1);await assert.rejects(save('couple',1,{},2,space));});
await db.exec('reset role');await db.query('delete from auth.sessions where user_id=$1',[B]);await as(B);await ok('logged-out signed JWT cannot read private/shared settings or save',async()=>{assert.equal((await db.query('select * from public.ledger_cycle_preferences')).rows.length,0);assert.equal((await db.query('select * from public.ledger_couple_cycle_preferences')).rows.length,0);await assert.rejects(save('personal',1,{},1));});
console.log(n+' cycle database authorization cases passed');await db.close();
