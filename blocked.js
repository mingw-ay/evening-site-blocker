// Public HTML can be embedded by any web origin. Embedded copies stay inert.
(() => {
if (window.top !== window) return;
const one=document.querySelector('#oneMinute'),fifteen=document.querySelector('#fifteenMinutes');
const extensions=document.querySelector('#extensions'),message=document.querySelector('#message');
let saving=false,refreshing=false,again=false;
async function update(){
 if(refreshing){again=true;return;}
 refreshing=true;
 try{
  const current=Schedule.normalize((await chrome.storage.local.get('schedule')).schedule);
  const result=await chrome.runtime.sendMessage({type:'sync'});
  const open=!!result?.ok&&result.open;
  document.querySelector('#scheduleLine').textContent=`${current.start}–${current.end}`;
  document.querySelector('#heading').textContent=open?'现在可以访问':(result?.reminder?'延长时间到了':'现在是休息时间');
  document.querySelector('#hint').textContent=result?.snoozeUntil?
   `临时放行还剩 ${Math.max(0,Math.ceil((result.snoozeUntil-Date.now())/1000))} 秒。选择一个网站继续，到时会再次提醒。`:
   open?'选择一个网站继续。':result?.reminder?'可以休息一下，也可以再延长一会儿。':result?.remaining===0?'今天的 15 分钟已用完。':'当前不在每日开放时段。';
  document.querySelector('#sites').hidden=!open;
  extensions.hidden=!result?.ok||open;
  if(!result?.ok)message.textContent='无法确认当前限制，请重新加载页面后再试。';
 }catch{
  message.textContent='无法确认当前限制，请重新加载页面后再试。';
  document.querySelector('#sites').hidden=true;extensions.hidden=true;
 }finally{
  refreshing=false;
  if(again){again=false;void update();}
 }
}
async function extend(event,minutes){
 if(!event.isTrusted||saving)return;
 saving=true;one.disabled=fifteen.disabled=true;message.textContent='正在延长…';
 try{
  const result=await chrome.runtime.sendMessage({type:'snooze',minutes});
  if(!result?.ok||!result.snoozeUntil)throw Error();
  message.textContent='';
  // Keep the URL opaque: decoding would corrupt escaped path/query characters.
  const target=window.location?.hash.slice(1);
  if(result.open&&Schedule.target(target))window.location.replace(target);
 }catch{message.textContent='未能确认临时放行，请重试或重新加载页面。';}
 finally{saving=false;one.disabled=fifteen.disabled=false;await update();}
}
one.addEventListener('click',event=>void extend(event,1));
fifteen.addEventListener('click',event=>void extend(event,15));
void update();setInterval(update,1000);window.addEventListener('focus',update);chrome.storage.onChanged.addListener(update);
})();
