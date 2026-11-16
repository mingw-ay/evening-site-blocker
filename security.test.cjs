const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const S=require('./schedule.js');
const Q=require('./quota.js');
const Snooze=require('./snooze.js');
const manifest=require('./manifest.json');
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}});
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function harness(failures={},initialOpen=false){
 const calls=[],rules=[],redirects=[],alarms=new Map(),timers=new Map();let timerId=0,open=initialOpen;
 const step=async(name,result)=>{calls.push(name);if(failures[name]>0){failures[name]--;throw Error(name);}return result;};
 const chrome={
  storage:{local:{get:()=>step('storage',{schedule:S.defaults}),set:async()=>{}},onChanged:event()},
  declarativeNetRequest:{updateDynamicRules:async r=>{await step('rules');rules.push(r);}},
  alarms:{get:async n=>{await step('alarm.get');return alarms.get(n);},create:async(n,a)=>{await step('alarm.'+n);alarms.set(n,a);},onAlarm:event()},
  action:{setBadgeText:()=>step('badge.text'),setBadgeBackgroundColor:()=>step('badge.color')},
  windows:{getLastFocused:async()=>({id:1,focused:true})},
  tabs:{get:async id=>({id}),query:options=>step('tabs.query',options?.active?[]:[{id:1,url:'https://youtube.com/watch?v=abc'},{id:2,url:'https://example.com/'},{id:3,url:'https://t.co/abc'}]),update:async(id,args)=>{await step('tabs.update');redirects.push({id,...args});}},
  runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onInstalled:event(),onStartup:event(),onMessage:event()}
 };
 const context=vm.createContext({console:{error(){}},Schedule:{...S,allowed:()=>open},Snooze,Quota:Q,importScripts(){},chrome,
  setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}});
 vm.runInContext(fs.readFileSync('./background.js','utf8'),context);
 return {context,chrome,calls,rules,redirects,alarms,timers,setOpen:v=>{open=v;},settle:async()=>{await vm.runInContext('inFlight',context);await flush();},
  sync:force=>vm.runInContext(`sync(${!!force})`,context),
  async retry(){const [id,timer]=timers.entries().next().value;timers.delete(id);timer.fn();await this.settle();},
  async message(sender){let reply;const accepted=chrome.runtime.onMessage.listeners[0]({type:'sync'},sender,r=>{reply=r;});await this.settle();return {accepted,reply};}
 };
}
const restSender={id:'test',url:'chrome-extension://test/blocked.html',origin:'chrome-extension://test',tab:{id:5},frameId:0};
const popupSender={id:'test',url:'chrome-extension://test/popup.html',origin:'chrome-extension://test'};

test('top-level redirects and embedded requests have separate scoped rules',async()=>{
 const h=harness();await h.settle();assert.equal(h.rules[0].addRules.length,2);
 const [main,frame]=h.rules[0].addRules;
 assert.deepEqual(Array.from(main.condition.resourceTypes),['main_frame']);assert.equal(main.action.type,'redirect');
 assert.deepEqual(Array.from(frame.condition.resourceTypes),['sub_frame']);assert.equal(frame.action.type,'block');
 assert.deepEqual(Array.from(frame.condition.requestDomains),S.domains);
 assert.deepEqual(h.redirects.map(t=>t.id),[1,3]);
 h.setOpen(true);await h.sync(true);assert.equal(h.rules.at(-1).addRules.length,0);assert.deepEqual(Array.from(h.rules.at(-1).removeRuleIds),[1,2]);
});
test('matching iframe scripts are enabled without parent-site permissions',()=>{
 assert.equal(manifest.content_scripts[0].all_frames,true);
 assert.deepEqual(manifest.content_scripts[0].matches,S.patterns);
 assert.deepEqual(manifest.host_permissions,S.patterns);
 assert.ok(S.target('https://t.co/abc'));assert.ok(!S.target('https://t.co.evil.com/'));
});
for(const stage of ['tabs.update','storage','rules','alarm.get','alarm.watchdog','alarm.boundary','badge.text','badge.color','tabs.query']){
 test(`recovers from ${stage} failure and does not couple other enforcement`,async()=>{
  const h=harness({[stage]:1});await h.settle();
  assert.equal(h.timers.size,1);
  if(!['alarm.get','alarm.watchdog'].includes(stage))assert.ok(h.alarms.has('watchdog'));
  if(!['tabs.query','tabs.update'].includes(stage))assert.deepEqual(h.redirects.map(t=>t.id),[1,3]);
  assert.ok(h.calls.includes('rules'));assert.ok(h.calls.includes('alarm.boundary'));
  await h.retry();assert.equal(h.timers.size,0);assert.ok(h.alarms.has('watchdog'));assert.ok(h.rules.length>0);
 });
}
test('storage failure during open hours fails closed then restores on successful retry',async()=>{
 const h=harness({storage:1},true);await h.settle();assert.equal(h.rules.at(-1).addRules.length,2);
 await h.retry();assert.equal(h.rules.at(-1).addRules.length,0);
});
test('timer retry is bounded and watchdog survives persistent DNR failure',async()=>{
 const h=harness({rules:100});await h.settle();
 for(const delay of [1000,5000,15000]){assert.equal([...h.timers.values()][0].ms,delay);await h.retry();}
 assert.equal(h.timers.size,0);assert.ok(h.alarms.has('watchdog'));
 const count=h.calls.filter(c=>c==='rules').length;h.chrome.alarms.onAlarm.listeners[0]();await h.settle();assert.equal(h.calls.filter(c=>c==='rules').length,count+1);
});
test('startup restores watchdog before reading settings',async()=>{
 const h=harness();await h.settle();assert.ok(h.calls.indexOf('alarm.watchdog')<h.calls.indexOf('storage'));
 h.alarms.delete('watchdog');h.chrome.runtime.onStartup.listeners[0]();await h.settle();assert.ok(h.alarms.has('watchdog'));
});
test('reject foreign, web, embedded, missing-origin and unapproved-page senders',async()=>{
 const h=harness();await h.settle();const before=h.calls.filter(c=>c==='rules').length;
 for(const sender of [{...restSender,id:'other'},{...restSender,url:'https://youtube.com/'},{...restSender,frameId:2},{...restSender,origin:undefined},{...restSender,url:'chrome-extension://test/blocked.html?x=1'},{...restSender,tab:undefined,frameId:undefined}]){
  const result=await h.message(sender);assert.equal(result.accepted,false);assert.equal(result.reply,undefined);
 }
 assert.equal(h.calls.filter(c=>c==='rules').length,before);
});
test('legitimate popup and top-level rest page receive status',async()=>{
 const h=harness();await h.settle();for(const sender of [restSender,popupSender]){const result=await h.message(sender);assert.equal(result.accepted,true);assert.equal(result.reply.ok,true);}
});
test('50 public-page messages coalesce into at most one worker pass',async()=>{
 const h=harness();await h.settle();vm.runInContext('lastCompleted=-Infinity',h.context);
 const before=h.calls.filter(c=>c==='rules').length;const replies=[];
 for(let i=0;i<50;i++)h.chrome.runtime.onMessage.listeners[0]({type:'sync'},restSender,r=>replies.push(r));
 await h.settle();assert.equal(h.calls.filter(c=>c==='rules').length-before,1);assert.equal(replies.length,50);
 for(let i=0;i<50;i++)await h.message(restSender);
 assert.equal(h.calls.filter(c=>c==='rules').length-before,1);
});
test('settings change during reconciliation forces a fresh final pass',async()=>{
 const h=harness();h.setOpen(true);h.chrome.storage.onChanged.listeners[0]({schedule:{newValue:{start:'12:00',end:'20:00'}}},'local');await h.settle();
 assert.equal(h.rules.length,2);assert.equal(h.rules.at(-1).addRules.length,0);
});
test('only rest HTML is public; external navigation support does not grant host access',()=>{
 assert.deepEqual(manifest.web_accessible_resources,[{resources:['blocked.html'],matches:['http://*/*','https://*/*']}]);
 assert.ok(!manifest.host_permissions.includes('https://*/*'));assert.ok(!manifest.host_permissions.includes('<all_urls>'));
});
test('embedded rest page performs zero Chrome API calls and creates no timers',()=>{
 const context=vm.createContext({window:{top:{}},chrome:new Proxy({},{get(){throw Error('embedded page accessed chrome');}}),setInterval(){throw Error('embedded timer');}});
 vm.runInContext(fs.readFileSync('./blocked.js','utf8'),context);
});
test('existing target iframe pauses media and navigates itself on cutoff and wake events',async()=>{
 let open=true,paused=0,redirected=0,interval;const events={};const changed=event();
 const context=vm.createContext({Snooze,Quota:Q,Schedule:{...S,allowed:()=>open},window:{top:{},addEventListener:(n,f)=>events[n]=f},document:{querySelectorAll:()=>[{pause(){paused++;}}],addEventListener:(n,f)=>events[n]=f},location:{href:'https://x.com/user/status/123?q=a%26b#part',replace:url=>{assert.equal(url,'chrome-extension://test/blocked.html#https://x.com/user/status/123?q=a%26b#part');redirected++;}},setInterval:f=>interval=f,chrome:{runtime:{getURL:p=>'chrome-extension://test/'+p},storage:{local:{get:async()=>({schedule:S.defaults})},onChanged:changed}}});
 vm.runInContext(fs.readFileSync('./snooze.js','utf8'),context);
 vm.runInContext(fs.readFileSync('./content.js','utf8'),context);await flush();assert.equal(redirected,0);
 open=false;interval();assert.equal(redirected,1);assert.equal(paused,1);
 for(const name of ['pageshow','focus','visibilitychange','play']){events[name]();}
 assert.equal(redirected,5);assert.equal(paused,5);
});

test('quota reserves at most 15 minutes and shares each second across tabs',()=>{
 let now=new Date(2026,9,22,12).getTime(),q=Q.normalize(undefined,now);
 for(let i=0;i<900;i++){
  q=Q.reserve(q,now);assert.equal(Q.reserve(q,now),q);assert.ok(Q.available(q,now));now+=1000;
 }
 assert.equal(q.used,Q.LIMIT);assert.equal(Q.available(q,now),false);assert.equal(Q.reserve(q,now),q);
});
test('quota survives reconstruction, resets on local midnight, and rejects malformed totals',()=>{
 const now=new Date(2026,9,22,15).getTime();let q=Q.reserve(Q.normalize(undefined,now),now);
 assert.equal(Q.normalize(JSON.parse(JSON.stringify(q)),now+2000).used,1000);
 assert.equal(Q.normalize(q,new Date(2026,9,23,0).getTime()).used,0);
 assert.equal(Q.normalize({...q,used:NaN},now).used,Q.LIMIT);
 assert.equal(Q.normalize({...q,used:-1},now).used,Q.LIMIT);
});
const tickSender={id:'test',url:'https://youtube.com/watch?v=1',frameId:0,tab:{id:1}};
async function tick(h,sender=tickSender){let result;const accepted=h.chrome.runtime.onMessage.listeners[1]({type:'tick'},sender,r=>result=r);await vm.runInContext('quotaQueue',h.context);await h.settle();return {accepted,result};}
function usageStore(h,initial){const query=h.chrome.tabs.query;h.chrome.tabs.query=options=>options?.active?Promise.resolve([{id:1,url:'https://youtube.com/'}]):query(options);let usage=initial;h.chrome.storage.local.get=async()=>({schedule:S.defaults,usage});h.chrome.storage.local.set=async data=>{usage=data.usage;};return ()=>usage;}
test('foreground ticks persist once, concurrent tabs share quota, inactive windows spend nothing',async()=>{
 const h=harness({},true);await h.settle();const get=usageStore(h);
 const replies=await Promise.all(Array.from({length:20},()=>tick(h)));assert.ok(replies.every(r=>r.result.ok));assert.ok(get().used>=1000&&get().used<1100);
 const before=get().used;h.chrome.windows.getLastFocused=async()=>({id:1,focused:false});await tick(h);assert.equal(get().used,before);
 h.chrome.windows.getLastFocused=async()=>({id:1,focused:true});await tick(h,{...tickSender,tab:{id:3}});assert.equal(get().used,before);
});
test('spent quota closes DNR and existing tabs during allowed hours and survives fresh worker',async()=>{
 const spent={day:Q.day(),used:Q.LIMIT,until:0};const h=harness({},true);await h.settle();usageStore(h,spent);
 const r=await tick(h);assert.equal(r.result.open,false);assert.equal(h.rules.at(-1).addRules.length,2);assert.deepEqual(h.redirects.map(t=>t.id),[1,3]);
 const fresh=harness({},true);usageStore(fresh,spent);await fresh.settle();assert.notEqual(h.context,fresh.context);assert.equal(fresh.rules.at(-1).addRules.length,2);assert.ok(fresh.alarms.has('watchdog'));
});
test('quota storage write failures deny access without granting an unrecorded second',async()=>{
 const h=harness({},true);await h.settle();usageStore(h);h.chrome.storage.local.set=async()=>{throw Error('disk');};
 const r=await tick(h);assert.equal(r.result.ok,false);assert.equal(r.result.open,false);
});
test('quota message rejects foreign, iframe and non-target senders',async()=>{
 const h=harness({},true);await h.settle();
 for(const s of [{...tickSender,id:'other'},{...tickSender,frameId:1},{...tickSender,url:'https://example.com'},{...tickSender,tab:undefined}])assert.equal((await tick(h,s)).accepted,false);
});
test('closed-tab failure is ignored only when disappearance is confirmed',async()=>{
 const h=harness({'tabs.update':1});h.chrome.tabs.get=async id=>{throw Error(`No tab with id: ${id}.`);};await h.settle();assert.equal(h.timers.size,0);
 const other=harness({'tabs.update':1});other.chrome.tabs.get=async()=>{throw Error('unexpected API failure');};await other.settle();assert.equal(other.timers.size,1);
});
test('deferred old DNR writes converge to latest schedule before replying',async()=>{
 for(const first of [true,false]){
  const h=harness({},first);await h.settle();let release,started;
  const waiting=new Promise(r=>started=r);const gate=new Promise(r=>release=r);const original=h.chrome.declarativeNetRequest.updateDynamicRules;let once=true;
  h.chrome.declarativeNetRequest.updateDynamicRules=async r=>{if(once){once=false;started();await gate;}await original(r);};
  const pending=h.sync(true);await waiting;h.setOpen(!first);h.chrome.storage.onChanged.listeners[0]({schedule:{newValue:{start:'12:00',end:'20:00'}}},'local');release();await pending;
  assert.equal(h.rules.at(-1).addRules.length,first?2:0);
 }
});

test('timer jitter does not drop alternating seconds or charge sleep gaps',()=>{
 const start=new Date(2026,9,22,12).getTime();let q=Q.normalize(undefined,start);
 for(let i=0;i<120;i++)q=Q.reserve(q,start+i*1000+(i%2?0:2));
 assert.ok(q.used>=119000&&q.used<=120002);
 const before=q.used;q=Q.reserve(q,start+3600000);assert.equal(q.used-before,1000);
});

function contentHarness({frame=false,usage,snooze,open=true,hang=false,hangRead=false}={}){
 let now=new Date(2026,9,22,12).getTime(),redirected=0,paused=0;const timers=new Map(),events={},changed=event();
 const window={addEventListener:(n,f)=>events[n]=f};window.top=frame?{}:window;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const context=vm.createContext({Date:Clock,Snooze,Quota:Q,Schedule:{...S,allowed:()=>open},window,
  document:{visibilityState:'visible',hasFocus:()=>true,querySelectorAll:()=>[{pause(){paused++;}}],addEventListener:(n,f)=>events[n]=f},
  location:{replace(){redirected++;}},setInterval:(f,ms)=>timers.set(ms,f),
  chrome:{runtime:{getURL:p=>'chrome-extension://test/'+p,sendMessage:()=>hang?new Promise(()=>{}):Promise.resolve({ok:true,open:true,until:now+1000})},storage:{local:{get:()=>hangRead?new Promise(()=>{}):Promise.resolve({schedule:S.defaults,usage,snooze})},onChanged:changed}}});
 // Use the same deterministic clock inside the quota module.
 vm.runInContext(fs.readFileSync('./quota.js','utf8'),context);
 vm.runInContext(fs.readFileSync('./snooze.js','utf8'),context);
 vm.runInContext(fs.readFileSync('./content.js','utf8'),context);
 return {timers,changed,events,setNow:v=>{now=v;},advance:ms=>{now+=ms;},get now(){return now;},get redirected(){return redirected;},get paused(){return paused;}};
}
test('foreground content closes when a grant expires or a heartbeat never replies',async()=>{
 for(const hang of [false,true]){const h=contentHarness({hang});await flush();assert.equal(h.redirected,0);h.advance(1100);h.timers.get(100)();assert.ok(h.redirected>0);assert.ok(h.paused>0);}
});
test('already loaded target iframe reacts to exhausted shared quota without sending ticks',async()=>{
 const h=contentHarness({frame:true});await flush();assert.equal(h.redirected,0);
 h.changed.listeners[0]({usage:{newValue:{day:Q.day(h.now),used:Q.LIMIT,until:h.now+500}}},'local');assert.equal(h.redirected,0);
 h.advance(600);h.timers.get(100)();assert.ok(h.redirected>0);assert.ok(h.paused>0);
});

test('unresolved initial storage read cannot leave target content open indefinitely',async()=>{
 const h=contentHarness({hangRead:true});await flush();assert.equal(h.redirected,0);h.advance(1100);h.timers.get(100)();assert.ok(h.redirected>0);
});

test('watchdog redirects a foreground target whose content heartbeat has stopped',async()=>{
 const h=harness({},true);await h.settle();usageStore(h,{day:Q.day(),used:1000,until:Date.now()-1000});
 h.chrome.alarms.onAlarm.listeners[0]();await h.settle();assert.equal(h.redirects.at(-1).id,1);
 assert.equal(h.rules.at(-1).addRules.length,0); // new pages may obtain a fresh grant
 const count=h.redirects.length;h.chrome.windows.getLastFocused=async()=>({id:1,focused:false});await h.sync(true);assert.equal(h.redirects.length,count);
});

test('watchdog rechecks a grant renewed while its old window query was pending',async()=>{
 const h=harness({},true);await h.settle();const usage=usageStore(h,{day:Q.day(),used:1000,until:Date.now()-1000});
 let release,started,once=true;const gate=new Promise(r=>release=r),waiting=new Promise(r=>started=r);
 h.chrome.windows.getLastFocused=async()=>{if(once){once=false;started();await gate;}return {id:1,focused:true};};
 const pending=h.sync(true);await waiting;
 let response;h.chrome.runtime.onMessage.listeners[1]({type:'tick'},tickSender,r=>response=r);await vm.runInContext('quotaQueue',h.context);
 assert.equal(response.ok,true);assert.ok(usage().until>Date.now());release();await pending;assert.equal(h.redirects.length,0);
});
test('watchdog revalidates focus after querying the candidate page',async()=>{
 const h=harness({},true);await h.settle();usageStore(h,{day:Q.day(),used:1000,until:Date.now()-1000});
 let calls=0;h.chrome.windows.getLastFocused=async()=>({id:1,focused:++calls===1});
 await h.sync(true);assert.equal(h.redirects.length,0);
});

test('15-minute policy retains same-day usage and clamps old exhausted quota',()=>{
 const now=new Date(2026,9,28,16).getTime();assert.equal(Q.LIMIT,900000);
 for(const used of [0,600000,899999,900000,1200000,1800000]){const q=Q.normalize({day:Q.day(now),used,until:0},now);assert.equal(q.used,Math.min(used,Q.LIMIT));assert.equal(Q.available(q,now),used<Q.LIMIT);}
});

function extensionStore(h,{snooze,used=Q.LIMIT,focused=true}={}){
 const data={schedule:S.defaults,usage:{day:Q.day(),used,until:0},snooze};
 h.chrome.storage.local.get=async()=>({...data});
 h.chrome.storage.local.set=async values=>{Object.assign(data,values);};
 h.chrome.windows.getLastFocused=async()=>({id:1,focused});
 const query=h.chrome.tabs.query;
 h.chrome.tabs.query=async options=>options?.active?[{id:5,url:restSender.url}]:query(options);
 return data;
}
async function extend(h,minutes=1,sender=restSender){
 let response;const accepted=h.chrome.runtime.onMessage.listeners[2]({type:'snooze',minutes},sender,r=>response=r);
 await vm.runInContext('quotaQueue',h.context);await h.settle();await flush();return {accepted,response};
}
test('both extension choices override schedule and exhausted quota, preserve usage and set expiry alarm',async()=>{
 for(const minutes of [1,15]){
  const h=harness();await h.settle();const data=extensionStore(h);const before=Date.now();
  const {response}=await extend(h,minutes);assert.equal(response.ok,true);assert.equal(response.open,true);
  assert.ok(data.snooze.startedAt>=before);assert.equal(data.snooze.until-data.snooze.startedAt,minutes*60000);
  assert.equal(data.usage.used,Q.LIMIT);assert.equal(h.rules.at(-1).addRules.length,0);
  assert.ok(h.alarms.get('boundary').when<=data.snooze.until);
 }
});
test('active extension survives worker reconstruction, then expiry blocks even in normal hours and allows renewal',async()=>{
 const grant=Snooze.grant(1),h=harness({},true);await h.settle();const data=extensionStore(h,{snooze:grant,used:0});
 let result=await h.sync(true);assert.equal(result.open,true);assert.equal(result.snoozeUntil,grant.until);
 data.snooze={startedAt:Date.now()-61000,until:Date.now()-1000};
 result=await h.sync(true);assert.equal(result.open,false);assert.equal(result.reminder,true);assert.equal(h.rules.at(-1).addRules.length,2);
 assert.equal((await extend(h,15)).response.open,true);assert.equal(data.usage.used,0);
});
test('duplicate clicks do not accumulate or replace a running extension',async()=>{
 const h=harness();await h.settle();const data=extensionStore(h);
 const [a,b]=await Promise.all([extend(h,1),extend(h,15)]);
 assert.equal(a.response.ok,true);assert.equal(b.response.ok,true);assert.equal(data.snooze.until-data.snooze.startedAt,60000);
});
test('extension rejects invalid durations and untrusted, embedded, popup or inactive senders',async()=>{
 const h=harness();await h.settle();const data=extensionStore(h);
 for(const value of [0,-1,2,16,NaN,Infinity,'15',null])assert.equal((await extend(h,value)).accepted,false);
 for(const sender of [{...restSender,id:'other'},{...restSender,frameId:1},{...restSender,origin:undefined},popupSender,tickSender])assert.equal((await extend(h,1,sender)).accepted,false);
 h.chrome.windows.getLastFocused=async()=>({id:1,focused:false});assert.equal((await extend(h)).response.ok,false);
 h.chrome.windows.getLastFocused=async()=>({id:1,focused:true});h.chrome.tabs.query=async()=>[{id:5,url:'https://evil.example/'}];assert.equal((await extend(h)).response.ok,false);
 assert.equal(data.snooze,undefined);
});
test('extension storage and rule failures never claim successful access and can recover',async()=>{
 const h=harness();await h.settle();const data=extensionStore(h);
 const save=h.chrome.storage.local.set;h.chrome.storage.local.set=async()=>{throw Error('storage');};
 assert.equal((await extend(h)).response.ok,false);assert.equal(data.snooze,undefined);
 h.chrome.storage.local.set=save;const rules=h.chrome.declarativeNetRequest.updateDynamicRules;
 h.chrome.declarativeNetRequest.updateDynamicRules=async()=>{throw Error('rules');};assert.equal((await extend(h)).response.ok,false);
 h.chrome.declarativeNetRequest.updateDynamicRules=rules;assert.equal((await extend(h)).response.open,true);
});
test('temporary access heartbeat neither consumes nor resets daily quota',async()=>{
 const h=harness();await h.settle();const data=extensionStore(h,{snooze:Snooze.grant(15),used:600000});
 h.chrome.tabs.query=async()=>[{id:1,url:tickSender.url}];
 const result=await tick(h);assert.equal(result.result.open,true);assert.equal(result.result.until,data.snooze.until);assert.equal(data.usage.used,600000);
});

test('foreground and iframe permit temporary access outside schedule, then independently stop at expiry',async()=>{
 for(const frame of [false,true]){
  const now=new Date(2026,9,22,12).getTime();
  const h=contentHarness({frame,open:false,snooze:Snooze.grant(1,now),usage:{day:Q.day(now),used:Q.LIMIT,until:0}});
  await flush();assert.equal(h.redirected,0);h.advance(59999);h.timers.get(100)();assert.equal(h.redirected,0);
  h.advance(1);h.timers.get(100)();assert.ok(h.redirected>0);assert.ok(h.paused>0);
 }
});

test('redirects preserve each target and fragment senders remain authenticated',async()=>{
 const h=harness();await h.settle();
 assert.equal(h.redirects[0].url,'chrome-extension://test/blocked.html#https://youtube.com/watch?v=abc');
 const rule=h.rules[0].addRules[0];
 assert.equal(rule.action.redirect.regexSubstitution,'chrome-extension://test/blocked.html#\\0');
 assert.ok(new RegExp(rule.condition.regexFilter).test('https://x.com/user/status/123?q=a%26b'));
 assert.equal((await h.message({...restSender,url:restSender.url+'#https://x.com/user/status/123'})).reply.ok,true);
 assert.equal((await h.message({...restSender,url:restSender.url+'?bad#https://x.com/'})).accepted,false);
});
