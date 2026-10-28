const start=document.querySelector('#start'),end=document.querySelector('#end'),message=document.querySelector('#message'),save=document.querySelector('#save');
async function status(s){const r=await chrome.runtime.sendMessage({type:'sync'});document.querySelector('#status').textContent=`${r?.ok&&r.open?'现在可以访问':'现在是休息时间'}${r?.snoozeUntil?' · 临时放行至 '+new Date(r.snoozeUntil).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}):''} · ${s.start}–${s.end} · 今日剩余 ${r?.ok?Math.ceil(r.remaining/60000):'—'} 分钟 / 15 分钟`;}
chrome.storage.local.get('schedule').then(data=>{const s=Schedule.normalize(data.schedule);start.value=s.start;end.value=s.end;status(s);}).catch(()=>{message.textContent='无法读取设置，请重新打开扩展。';});
document.querySelector('#form').addEventListener('submit',async event=>{
 event.preventDefault();const s={start:start.value,end:end.value};
 if(!Schedule.valid(s)){message.textContent='结束时间需要晚于开始时间。';return;}
 save.disabled=true;
 try{await chrome.storage.local.set({schedule:s});const result=await chrome.runtime.sendMessage({type:'sync'});if(!result?.ok)throw Error();status(s);message.textContent='已保存并应用。';}
 catch{message.textContent='未能确认拦截已更新，请重试或重新加载扩展。';}
 finally{save.disabled=false;}
});
