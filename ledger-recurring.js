(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerRecurring=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const occurrenceId=(id,cycle,date)=>'recurring-'+encodeURIComponent(id)+'-'+(date||cycle);
 const clean=v=>String(v||'').trim().toLocaleLowerCase();
 function plan(rules,transactions,options){
  const {cycleKey,startISO,endISO,today,dateForDay}=options;
  const inCycle=t=>String(t.date)>=startISO&&String(t.date)<=endISO;
  return rules.flatMap(rule=>(options.datesForDay?options.datesForDay(rule.day):[dateForDay(rule.day)]).map(date=>{
   const dated=!!options.datesForDay,legacyCycle=options.legacyCycleForDate?.(date)||cycleKey,legacyBounds=options.legacyBoundsForDate?.(date)||{startISO,endISO};
   const inOccurrence=t=>dated?String(t.date)>=legacyBounds.startISO&&String(t.date)<=legacyBounds.endISO:inCycle(t);
   const id=occurrenceId(rule.id,cycleKey,dated?date:undefined),item={rule,date,id,cycleKey,candidates:[]};
   if(rule.active===false)return {...item,status:'paused'};

   if((Array.isArray(rule.skippedCycles)?rule.skippedCycles:[]).includes(dated?legacyCycle:cycleKey)||(rule.skippedDates||[]).includes(date))return {...item,status:'skipped'};
   if(transactions.some(t=>t.id===id||(t.recurringId===rule.id&&(dated?(t.recurringDueDate?t.recurringDueDate===date:t.date===date||t.recurringCycle===legacyCycle||!t.recurringCycle&&inOccurrence(t)):(t.recurringCycle===cycleKey||inCycle(t))))))return {...item,status:'recorded'};
   // Legacy/manual imports may omit recurringId. Recognize exact descriptive matches;
   // leave other plausible matches for review rather than create a second expense.
   const matches=transactions.filter(t=>inOccurrence(t)&&t.type===(rule.type||'expense')&&!t.recurringId&&!t.liabilityId&&clean(t.account)===clean(rule.account)&&(t.currency||'EUR')===(rule.currency||'EUR')&&Math.abs(Number(t.amount)-Number(rule.amount))<0.005&&(clean(t.category)===clean(rule.category)||clean(t.note)===clean(rule.name)));
   if(matches.some(t=>clean(t.note)===clean(rule.name)))return {...item,status:'recorded'};
   if(matches.length)return {...item,status:'review',candidates:matches.map(t=>t.id)};
   return {...item,status:rule.type==='income'?'manual-income':date<=today?'due':'pending'};
  }));
 }
 return {plan,occurrenceId};
});
