(function(root) {
 const defaults = Object.freeze({start:'15:30',end:'19:00'});
 const domains = ['youtube.com','youtu.be','xiaohongshu.com','xhslink.com','x.com','twitter.com','weread.qq.com','t.co','instagram.com'];
 const patterns = domains.map(d => `*://*.${d}/*`);
 function minutes(s) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0,2))*60+Number(s.slice(3)) : NaN; }
 function valid(s) { return !!s && Number.isFinite(minutes(s.start)) && Number.isFinite(minutes(s.end)) && minutes(s.start)<minutes(s.end); }
 function normalize(s) { return valid(s) ? {start:s.start,end:s.end} : {...defaults}; }
 function allowed(s,date=new Date()) { s=normalize(s); const m=date.getHours()*60+date.getMinutes(); return m>=minutes(s.start)&&m<minutes(s.end); }
 function target(url) { try {const u=new URL(url); return ['http:','https:'].includes(u.protocol)&&domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d));} catch {return false;} }
 function next(s,now=new Date()) { s=normalize(s); const candidates=[]; for(const day of [0,1]) for(const time of [s.start,s.end]) {const d=new Date(now); d.setDate(d.getDate()+day); d.setHours(Math.floor(minutes(time)/60),minutes(time)%60,0,0); if(d>now)candidates.push(+d);} return Math.min(...candidates); }
 const api={defaults,domains,patterns,minutes,valid,normalize,allowed,target,next};
 root.Schedule=api;
 if(typeof module!=='undefined')module.exports=api;
})(globalThis);
