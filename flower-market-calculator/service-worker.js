const CACHE_NAME='flower-calc-v31';
const ASSETS=['./','./index.html','./guide.html','./style.css','./script.js','./manifest.json','./icon-192.png','./icon-512.png'];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache=>Promise.all(ASSETS.map(url=>cache.add(url).catch(e=>console.warn('[SW] Pre-cache fail:',url,e))))).then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys().then(names=>Promise.all(names.filter(n=>n!==CACHE_NAME).map(n=>caches.delete(n)))).then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  if(!req.url.startsWith('http'))return;
  event.respondWith(handleRequest(req));
});

async function handleRequest(req){
  const isNav=req.mode==='navigate';
  const isSame=new URL(req.url).origin===self.location.origin;

  if(isNav){
    try{
      const res=await fetch(req);
      if(res&&res.status===200){const clone=res.clone();caches.open(CACHE_NAME).then(c=>c.put(req,clone)).catch(()=>{})}
      return res;
    }catch(_){
      const cached=await caches.match(req);if(cached)return cached;
      const fb=await caches.match('./index.html');if(fb)return fb;
      return offlineRes();
    }
  }

  if(isSame){
    const cached=await caches.match(req);
    const net=fetch(req).then(res=>{
      if(res&&res.status===200){const clone=res.clone();caches.open(CACHE_NAME).then(c=>c.put(req,clone)).catch(()=>{})}
      return res;
    }).catch(()=>null);
    if(cached)return cached;
    const res=await net;if(res)return res;
    return offlineRes();
  }

  const cached=await caches.match(req);if(cached)return cached;
  try{
    const res=await fetch(req);
    if(res&&(res.status===200||res.type==='opaque')){const clone=res.clone();caches.open(CACHE_NAME).then(c=>c.put(req,clone)).catch(()=>{})}
    return res;
  }catch(_){return offlineRes()}
}

function offlineRes(){
  const html=`<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>📴 অফলাইন</title><style>body{font-family:'Noto Sans Bengali',sans-serif;background:radial-gradient(circle at 0% 0%,rgba(99,102,241,.22),transparent 45%),linear-gradient(160deg,#0b0f19,#1e1b4b);color:#c7d2fe;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:20px}div{max-width:400px}h1{font-size:26px;margin-bottom:12px}p{opacity:.7;font-size:14px;line-height:1.6}</style></head><body><div><h1>📴 অফলাইন</h1><p>ইন্টারনেট সংযোগ নেই।<br>সংযোগ ফিরিয়ে আবার চেষ্টা করুন।</p></div></body></html>`;
  return new Response(html,{status:503,statusText:'Offline',headers:{'Content-Type':'text/html; charset=utf-8'}});
}
