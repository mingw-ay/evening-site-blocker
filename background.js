importScripts('schedule.js', 'quota.js', 'snooze.js');

// A public rest page may be opened many times. Share work and rate-limit its
// messages; trusted schedule/lifecycle events bypass the completed-result cache.
let inFlight = null;
let rerun = false;
let lastResult = null;
let lastCompleted = -Infinity;
let retryTimer = null;
let retryAttempt = 0;
const RETRY_DELAYS = [1000, 5000, 15000];
let quotaQueue=Promise.resolve();
function withQuota(work) {
  const result=quotaQueue.catch(()=>{}).then(work);
  quotaQueue=result.catch(()=>{});
  return result;
}
async function redirectTabs(tabs) {
  const results=await Promise.allSettled(tabs.filter(tab=>tab.id&&Schedule.target(tab.url)).map(async tab=>{
    try { await chrome.tabs.update(tab.id,{url:chrome.runtime.getURL('blocked.html')+'#'+tab.url}); }
    catch(error) {
      try { await chrome.tabs.get(tab.id); }
      catch(missing) { if(missing.message===`No tab with id: ${tab.id}.`)return; }
      throw error;
    }
  }));
  const failed=results.find(result=>result.status==='rejected');
  if(failed)throw failed.reason;
}

async function ensureWatchdog() {
  if (!await chrome.alarms.get('watchdog')) {
    await chrome.alarms.create('watchdog', {periodInMinutes: 1});
  }
}

function scheduleRetry() {
  if (retryTimer !== null || retryAttempt >= RETRY_DELAYS.length) return;
  const delay = RETRY_DELAYS[retryAttempt++];
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void sync(true);
  }, delay);
}

async function reconcile() {
  const failures = [];
  async function attempt(stage, work) {
    try { return await work(); }
    catch (error) { failures.push(stage); console.error(stage, error); }
  }
  // Recovery must exist before any storage/DNR calls. Timer retries also cover
  // alarms API failures while this worker remains alive.
  await attempt('watchdog', ensureWatchdog);
  let s = Schedule.defaults;
  let open = false;
  let quota;
  let extension=Snooze.state(undefined);
  await attempt('settings', async () => {
    s = Schedule.normalize((await chrome.storage.local.get('schedule')).schedule);
    quota = Quota.normalize((await chrome.storage.local.get('usage')).usage);
    extension = Snooze.state((await chrome.storage.local.get('snooze')).snooze);
    open = extension.active || (!extension.pending && Schedule.allowed(s) && Quota.available(quota));
  });
  // If storage fails, fail closed until a retry can read the actual setting.
  const rules = open ? [] : [
    {id: 1, priority: 1, action: {type: 'redirect', redirect: {regexSubstitution: chrome.runtime.getURL('blocked.html')+'#\\0'}},
      condition: {regexFilter: '^https?://.*', requestDomains: Schedule.domains, resourceTypes: ['main_frame']}},
    {id: 2, priority: 1, action: {type: 'block'},
      condition: {requestDomains: Schedule.domains, resourceTypes: ['sub_frame']}}
  ];
  // Independent attempts: failure of rules, badge or an alarm must not skip
  // existing-tab enforcement. Content scripts handle matching embedded frames.
  await Promise.all([
    attempt('rules', () => chrome.declarativeNetRequest.updateDynamicRules({removeRuleIds: [1, 2], addRules: rules})),
    attempt('boundary', () => chrome.alarms.create('boundary', {when: extension.active ? Math.min(extension.until, Schedule.next(s)) : Schedule.next(s)})),
    attempt('tabs', async () => {
      if (!open) {
        await redirectTabs(await chrome.tabs.query({url:Schedule.patterns}));
        return;
      }
      if(extension.active||quota.until>Date.now())return;
      const candidate=await chrome.windows.getLastFocused();
      if(!candidate.focused)return;
      const candidates=await chrome.tabs.query({active:true,windowId:candidate.id,url:Schedule.patterns});
      if(!candidates.some(tab=>Schedule.target(tab.url)))return;
      // Queries above may overlap a successful renewal. Re-read under the same
      // queue as grants, and keep final enforcement in that critical section.
      await withQuota(async()=>{
        const latest=Quota.normalize((await chrome.storage.local.get('usage')).usage);
        if(Snooze.state((await chrome.storage.local.get('snooze')).snooze).active||latest.until>Date.now())return;
        const win=await chrome.windows.getLastFocused();
        if(!win.focused||win.id!==candidate.id)return;
        const tabs=await chrome.tabs.query({active:true,windowId:win.id,url:Schedule.patterns});
        const stillFocused=await chrome.windows.getLastFocused();
        if(!stillFocused.focused||stillFocused.id!==win.id)return;
        await redirectTabs(tabs.filter(tab=>candidates.some(old=>old.id===tab.id)));
      });
    }),
    attempt('badgeText', () => chrome.action.setBadgeText({text: open ? '开' : '休'})),
    attempt('badgeColor', () => chrome.action.setBadgeBackgroundColor({color: open ? '#235d4c' : '#55515d'}))
  ]);
  if (failures.length) {
    scheduleRetry();
    return {ok: false, error: '部分限制未能更新，将自动重试。'};
  }
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = null;
  retryAttempt = 0;
  return {ok: true, open, snoozeUntil: extension.active?extension.until:0, reminder: extension.pending, remaining: Math.max(0, Quota.LIMIT - quota.used)};
}

function sync(force = false) {
  if (inFlight) {
    if (force) rerun = true;
    return inFlight;
  }
  if (!force && lastResult && Date.now() - lastCompleted < 1000) return Promise.resolve(lastResult);
  inFlight = (async () => {
    let result;
    do {
      rerun = false;
      try { result = await reconcile(); }
      catch (error) {
        console.error('reconcile', error);
        scheduleRetry();
        result = {ok: false, error: '限制更新失败，将自动重试。'};
      }
    } while (rerun);
    lastResult = result;
    lastCompleted = Date.now();
    return result;
  })().finally(() => { inFlight = null; });
  return inFlight;
}

function isReminder(url) {
  return typeof url === 'string' && url.split('#')[0] === chrome.runtime.getURL('blocked.html');
}

function trustedPage(sender) {
  if (sender.id !== chrome.runtime.id) return false;
  const popup = chrome.runtime.getURL('popup.html');
  const blocked = chrome.runtime.getURL('blocked.html');
  if (sender.url !== popup && !isReminder(sender.url)) return false;
  if (sender.origin !== chrome.runtime.getURL('').replace(/\/$/, '')) return false;
  // Popup messages have no tab/frame; options/rest pages in tabs must be top-level.
  if (sender.tab) return sender.frameId === 0;
  return sender.url === popup && (sender.frameId === undefined || sender.frameId === 0);
}

chrome.runtime.onInstalled.addListener(() => void sync(true));
chrome.runtime.onStartup.addListener(() => void sync(true));
chrome.alarms.onAlarm.addListener(() => void sync(true));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.schedule || changes.snooze)) void sync(true);
});
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'sync' || !trustedPage(sender)) return false;
  // Popup is not public and needs an immediate post-save reconciliation.
  sync(sender.url === chrome.runtime.getURL('popup.html')).then(reply);
  return true;
});
void sync(true);

// Reservations share the watchdog's final enforcement queue.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.type!=='tick'||sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab||!Schedule.target(sender.url))return false;
 withQuota(async()=>{
  const s=Schedule.normalize((await chrome.storage.local.get('schedule')).schedule);
  let q=Quota.normalize((await chrome.storage.local.get('usage')).usage);
  const extension=Snooze.state((await chrome.storage.local.get('snooze')).snooze);
  const win=await chrome.windows.getLastFocused();
  const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
  const active=win.focused&&tab?.id===sender.tab.id&&Schedule.target(tab.url);
  if(active&&!extension.active&&!extension.pending&&Schedule.allowed(s)){
   const next=Quota.reserve(q);
   if(next!==q){await chrome.storage.local.set({usage:next});q=next;}
  }
  const open=extension.active||(!extension.pending&&Schedule.allowed(s)&&Quota.available(q));
  reply({ok:true,open,until:extension.active?extension.until:(active?q.until:0)});
  if(!open)void sync(true);
 }).catch(()=>{reply({ok:false,open:false});void sync(true);});
 return true;
});

// Only the visible, top-level extension reminder can grant extra time.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.type!=='snooze'||!trustedPage(sender)||!sender.tab||!isReminder(sender.url)||(msg.minutes!==1&&msg.minutes!==15))return false;
 withQuota(async()=>{
  const win=await chrome.windows.getLastFocused();
  const [tab]=await chrome.tabs.query({active:true,windowId:win.id});
  if(!win.focused||tab?.id!==sender.tab.id||tab.url!==sender.url)throw Error('Reminder is not foreground');
  const prior=Snooze.state((await chrome.storage.local.get('snooze')).snooze);
  // Double clicks and concurrent requests do not stack extensions.
  if(!prior.active)await chrome.storage.local.set({snooze:Snooze.grant(msg.minutes)});
 }).then(()=>sync(true)).then(reply).catch(()=>reply({ok:false,error:'未能延长时间，请重试。'}));
 return true;
});
