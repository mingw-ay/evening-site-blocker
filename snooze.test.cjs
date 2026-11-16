const {test}=require('node:test');const assert=require('node:assert/strict');
const S=require('./snooze.js');
test('wall-clock duration and exact inclusive/exclusive expiry for both choices',()=>{
 const now=new Date(2026,9,28,16).getTime();
 for(const minutes of [1,15]){const g=S.grant(minutes,now);assert.equal(S.state(g,now).active,true);assert.equal(S.state(g,g.until-1).active,true);assert.equal(S.state(g,g.until).active,false);assert.equal(S.state(g,g.until).pending,true);}
});
test('sleep/restart cannot renew a grant; active midnight grants survive and stale reminders reset next day',()=>{
 const now=new Date(2026,9,28,23,59,30).getTime(),g=S.grant(15,now);
 assert.equal(S.state(JSON.parse(JSON.stringify(g)),now+60000).active,true);
 assert.equal(S.state(g,g.until+3600000).pending,true);
 assert.equal(S.state(g,new Date(2026,9,30,0).getTime()).pending,false);
});
test('invalid and future grants fail closed while absent state preserves normal policy',()=>{
 const now=Date.now();assert.deepEqual(S.state(undefined,now),{active:false,pending:false,until:0});
 for(const g of [null,{}, {startedAt:now,until:Infinity},{startedAt:now,until:now},{startedAt:now,until:now+900001},{startedAt:now+1,until:now+60000}]){assert.equal(S.state(g,now).active,false);assert.equal(S.state(g,now).pending,true);}
});
const fs=require('node:fs'),vm=require('node:vm');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
function reminderPage(hash=""){
 const navigations=[];
 const nodes=new Map(),messages=[];let refresh;let result={ok:true,open:false,remaining:0},fail=false;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,disabled:false,textContent:'',handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}});return nodes.get(id);};
 const window={location:{hash,replace:url=>navigations.push(url)},addEventListener(){}};window.top=window;
 const context=vm.createContext({Date,window,Schedule:require('./schedule.js'),setInterval(fn){refresh=fn;},document:{querySelector:node},chrome:{
  storage:{local:{get:async()=>({schedule:{start:'15:30',end:'19:00'}})},onChanged:{addListener(){}}},
  runtime:{sendMessage:async msg=>{messages.push(msg);if(msg.type==='snooze'){if(fail)throw Error();result={ok:true,open:true,remaining:0,snoozeUntil:Date.now()+msg.minutes*60000};}return result;}}
 }});
 vm.runInContext(fs.readFileSync('./blocked.js','utf8'),context);
 return {node,messages,navigations,setResult:r=>result=r,setFail:v=>fail=v,update:()=>refresh()};
}
test('reminder exposes both choices; only a real click requests the exact selected duration',async()=>{
 for(const [id,minutes] of [['#oneMinute',1],['#fifteenMinutes',15]]){
  const h=reminderPage();await flush();assert.equal(h.node('#extensions').hidden,false);assert.equal(h.node('#sites').hidden,true);
  h.node(id).handlers.click({isTrusted:false});await flush();assert.equal(h.messages.filter(m=>m.type==='snooze').length,0);
  h.node(id).handlers.click({isTrusted:true});assert.equal(h.node(id).disabled,true);await flush();
  assert.equal(h.messages.find(m=>m.type==='snooze').minutes,minutes);assert.equal(h.node('#sites').hidden,false);assert.equal(h.node('#extensions').hidden,true);assert.equal(h.node(id).disabled,false);
 }
});
test('failed extension keeps reminder retryable and does not expose website links',async()=>{
 const h=reminderPage();await flush();h.setFail(true);h.node('#oneMinute').handlers.click({isTrusted:true});await flush();
 assert.equal(h.node('#oneMinute').disabled,false);assert.equal(h.node('#extensions').hidden,false);assert.equal(h.node('#sites').hidden,true);assert.match(h.node('#message').textContent,/未能/);
});

test('expiry re-exposes both extension choices without stale success text',async()=>{
 const h=reminderPage();await flush();h.node('#oneMinute').handlers.click({isTrusted:true});await flush();
 h.setResult({ok:true,open:false,remaining:0,reminder:true,snoozeUntil:0});h.update();await flush();
 assert.equal(h.node('#extensions').hidden,false);assert.equal(h.node('#sites').hidden,true);
 assert.equal(h.node('#oneMinute').disabled,false);assert.equal(h.node('#fifteenMinutes').disabled,false);
 assert.equal(h.node('#heading').textContent,'延长时间到了');assert.equal(h.node('#message').textContent,'');
 h.node('#fifteenMinutes').handlers.click({isTrusted:true});await flush();assert.equal(h.node('#sites').hidden,false);
});

test('both durations return to the exact original page only after successful release',async()=>{
 const target='https://x.com/user/status/123?q=a%26b&next=%2Fhome#part';
 for(const button of ['#oneMinute','#fifteenMinutes']){
  const h=reminderPage('#'+target);await flush();assert.deepEqual(h.navigations,[]);
  h.setFail(true);h.node(button).handlers.click({isTrusted:true});await flush();assert.deepEqual(h.navigations,[]);
  h.setFail(false);h.node(button).handlers.click({isTrusted:true});await flush();assert.deepEqual(h.navigations,[target]);
 }
});
test('missing, malformed and non-target return URLs retain the safe site picker',async()=>{
 for(const hash of ['', '#javascript:alert(1)', '#https://x.com.evil.test/', '#https://example.com/', '#garbage']){
  const h=reminderPage(hash);await flush();h.node('#fifteenMinutes').handlers.click({isTrusted:true});await flush();
  assert.deepEqual(h.navigations,[]);assert.equal(h.node('#sites').hidden,false);
 }
});
