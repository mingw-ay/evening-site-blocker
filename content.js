(() => {
 let schedule=Schedule.defaults,usage,snooze,ready=false,readFailed=false;
 const readDeadline=Date.now()+1000;
 let quotaOpen=true,pending=false,until=0,wasActive=false;
 const foreground=()=>window.top===window&&document.visibilityState==='visible'&&document.hasFocus();
 function check(){
  const active=foreground();
  // A new foreground visit gets one second to obtain its first persisted grant.
  if(active&&!wasActive)until=Date.now()+1000;
  wasActive=active;
  const extension=Snooze.state(snooze);
  const exhausted=!Quota.available(Quota.normalize(usage));
  if((!ready&&Date.now()>=readDeadline)||(ready&&(readFailed||(!extension.active&&(extension.pending||!Schedule.allowed(schedule)||exhausted||!quotaOpen||(active&&Date.now()>=until)))))){
   document.querySelectorAll('video,audio').forEach(media=>media.pause());
   location.replace(chrome.runtime.getURL('blocked.html')+'#'+location.href);
  }
 }
 function tick(){
  check();
  if(!foreground()||pending)return;
  pending=true;
  chrome.runtime.sendMessage({type:'tick'}).then(r=>{
   quotaOpen=!!r?.ok&&r.open;until=r?.until||0;check();
  }).catch(()=>{quotaOpen=false;check();}).finally(()=>{pending=false;});
 }
 chrome.storage.local.get(['schedule','usage','snooze']).then(data=>{
  schedule=Schedule.normalize(data.schedule);usage=data.usage;snooze=data.snooze;ready=true;check();tick();
 }).catch(()=>{ready=true;readFailed=true;check();});
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  if(changes.schedule)schedule=Schedule.normalize(changes.schedule.newValue);
  if(changes.usage)usage=changes.usage.newValue;
  if(changes.snooze)snooze=changes.snooze.newValue;
  check();
 });
 setInterval(check,100);
 setInterval(tick,500);
 for(const event of ['pageshow','focus'])window.addEventListener(event,tick);
 document.addEventListener('visibilitychange',tick);
 document.addEventListener('play',check,true);
})();
