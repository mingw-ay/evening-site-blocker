// One shared, persisted reservation per second; no URLs or browsing history.
(() => {
 const LIMIT=15*60*1000, SLICE=1000;
 const day=(now=Date.now())=>{const d=new Date(now);return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
 function normalize(raw,now=Date.now()) {
  if(raw===undefined||raw?.day!==day(now))return {day:day(now),used:0,until:0};
  if(!Number.isFinite(raw.used)||raw.used<0||raw.used>LIMIT||!Number.isFinite(raw.until))return {day:day(now),used:LIMIT,until:0};
  return {day:raw.day,used:raw.used,until:Math.min(raw.until,now+SLICE)};
 }
 const available=(q,now=Date.now())=>q.used<LIMIT||q.until>now;
 function reserve(q,now=Date.now()) {
  if(q.used>=LIMIT)return q;
  const covered=Math.max(0,q.until-now);
  const duration=Math.min(Math.max(0,SLICE-covered),LIMIT-q.used);
  if(duration===0)return q;
  return {...q,used:q.used+duration,until:Math.max(now,q.until)+duration};
 }
 const api={LIMIT,SLICE,day,normalize,available,reserve};
 globalThis.Quota=api;if(typeof module!=='undefined')module.exports=api;
})();
