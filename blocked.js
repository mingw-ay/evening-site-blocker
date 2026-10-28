// Public HTML can be embedded by any web origin. Embedded copies stay inert.
(() => {
if (window.top !== window) return;
let current=Schedule.defaults;
async function update(){
 try{
  current=Schedule.normalize((await chrome.storage.local.get('schedule')).schedule);
  const result=await chrome.runtime.sendMessage({type:'sync'});
  const open=!!result?.ok&&result.open;
  document.querySelector('#scheduleLine').textContent=`${current.start}–${current.end}`;
  document.querySelector('#heading').textContent=open?'现在可以访问':'现在是休息时间';
  document.querySelector('#hint').textContent=open?'选择一个网站继续。':(result?.remaining===0?'今天的 15 分钟已用完，明天再来。':'把剩下的时间留给别的事。开放时段开始后，可以重新进入网站。');
  // Refresh potentially stale rules after browser restart/sleep before exposing links.
  document.querySelector('#sites').hidden=!open||!result?.ok;
 }catch{document.querySelector('#hint').textContent='无法确认当前限制，请重新加载扩展后再试。';document.querySelector('#sites').hidden=true;}
}
void update();setInterval(update,15000);window.addEventListener('focus',update);chrome.storage.onChanged.addListener(update);

})();
