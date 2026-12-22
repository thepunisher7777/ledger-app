/* Smart Pay: opt-in, private Wallet inbox. No credentials in finance backups. */
(() => {
  'use strict';
  function merchantKey(v) {
    return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }
  function transactionId(e) {return 'smartpay:'+e.device_id+':'+e.event_id;}
  function isValid(e) {
    return !!e && /^[0-9a-f-]{36}$/i.test(e.device_id) && /^[A-Za-z0-9._:-]{8,128}$/.test(e.event_id)
      && Number.isInteger(e.amount_minor) && e.amount_minor>0 && e.amount_minor<=100000000
      && ['EUR','USD'].includes(e.currency) && typeof e.merchant==='string' && e.merchant.length>0 && e.merchant.length<=160
      && /^\d{4}-\d{2}-\d{2}$/.test(e.local_date) && Number.isFinite(Date.parse(e.local_date+'T00:00:00Z')) && new Date(e.local_date+'T00:00:00Z').toISOString().slice(0,10)===e.local_date
      && Number.isFinite(Date.parse(e.paid_at));
  }
  function toTransaction(e, account, categories, category=e.category) {
    if(!isValid(e)||!account||account.currency!==e.currency||!categories.includes(category))throw Error('Revisa la cuenta, divisa o categoría del pago.');
    return {id:transactionId(e),type:'expense',amount:e.amount_minor/100,currency:e.currency,category,account:account.name,
      date:e.local_date,note:e.merchant,createdAt:Date.now(),balanceEffectiveAt:Date.parse(e.paid_at),source:'apple-pay',smartPayEventId:e.event_id};
  }
  function possibleDuplicate(e, account, transactions) {
    return transactions.some(t=>t.id!==transactionId(e)&&t.type==='expense'&&t.account===account?.name&&
      t.date===e.local_date&&t.currency===e.currency&&Math.round(Number(t.amount)*100)===e.amount_minor);
  }
  const api={merchantKey,transactionId,isValid,toTransaction,possibleDuplicate};
  if(typeof module!=='undefined')module.exports=api;
  if(typeof window!=='undefined')window.LedgerSmartPayCore=api;
})();
