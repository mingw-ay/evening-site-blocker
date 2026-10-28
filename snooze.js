// A shared wall-clock extension, independent of the daily foreground quota.
(() => {
 const MAX=15*60*1000;
 const day=t=>{const d=new Date(t);return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;};
 function state(raw,now=Date.now()) {
  if(raw===undefined)return {active:false,pending:false,until:0};
  if(!raw||!Number.isFinite(raw.startedAt)||!Number.isFinite(raw.until)||raw.startedAt>now||raw.until<=raw.startedAt||raw.until-raw.startedAt>MAX)return {active:false,pending:true,until:0};
  const active=raw.until>now;
  return {active,pending:!active&&day(raw.until)===day(now),until:raw.until};
 }
 function grant(minutes,now=Date.now()) {
  if(minutes!==1&&minutes!==15)throw Error('Invalid extension duration');
  return {startedAt:now,until:now+minutes*60000};
 }
 const api={state,grant};globalThis.Snooze=api;
 if(typeof module!=='undefined')module.exports=api;
})();
