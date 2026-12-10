/* ================================================================
 * ফুল বাজার ক্যালকুলেটর — Service Worker
 * Strategy:
 *   • Navigation (HTML)   → Network-First → cache → index.html → offline page
 *   • Same-origin assets  → Stale-While-Revalidate (দ্রুত + ব্যাকগ্রাউন্ডে আপডেট)
 *   • Cross-origin (font) → Cache-First → network
 * ================================================================ */

const CACHE_NAME = 'flower-calc-v10';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

/* ---------------- Install ---------------- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        // প্রতিটা ফাইল আলাদাভাবে ক্যাশ করি —
        // একটা ফেল করলেও বাকিগুলো সেভ হবে, install ভাঙবে না
        Promise.all(
          ASSETS_TO_CACHE.map((url) =>
            cache.add(url).catch((err) =>
              console.warn('[SW] Pre-cache failed:', url, err)
            )
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

/* ---------------- Activate ---------------- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n !== CACHE_NAME)
            .map((n) => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* ---------------- Fetch ---------------- */
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // শুধু GET ক্যাশ করি
  if (req.method !== 'GET') return;

  // http(s) ছাড়া অন্য (chrome-extension:, data:, ইত্যাদি) স্কিপ
  if (!req.url.startsWith('http')) return;

  event.respondWith(handleRequest(req));
});

async function handleRequest(req) {
  const isNavigation = req.mode === 'navigate';
  const isSameOrigin = new URL(req.url).origin === self.location.origin;

  /* ---------- 1) HTML নেভিগেশন: Network-First ---------- */
  if (isNavigation) {
    try {
      const res = await fetch(req);
      if (res && res.status === 200) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
      }
      return res;
    } catch (_) {
      // নেটওয়ার্ক নেই → ক্যাশ → index.html → offline page
      const cached = await caches.match(req);
      if (cached) return cached;

      const fallback = await caches.match('./index.html');
      if (fallback) return fallback;

      return offlineResponse();
    }
  }

  /* ---------- 2) Same-origin স্ট্যাটিক: Stale-While-Revalidate ---------- */
  if (isSameOrigin) {
    const cached = await caches.match(req);

    // ব্যাকগ্রাউন্ডে নেটওয়ার্ক আপডেট
    const networkPromise = fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => null);

    if (cached) return cached;

    const res = await networkPromise;
    if (res) return res;

    return offlineResponse();
  }

  /* ---------- 3) Cross-origin (Google Fonts): Cache-First ---------- */
  const cached = await caches.match(req);
  if (cached) return cached;

  try {
    const res = await fetch(req);
    if (res && (res.status === 200 || res.type === 'opaque')) {
      const clone = res.clone();
      caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
    }
    return res;
  } catch (_) {
    return offlineResponse();
  }
}

/* ---------------- Offline Fallback Page ---------------- */
function offlineResponse() {
  const html = `<!doctype html>
<html lang="bn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>📴 অফলাইন</title>
<style>
  body {
    font-family: 'Noto Sans Bengali', sans-serif;
    background: radial-gradient(circle at 0% 0%, rgba(99,102,241,.22), transparent 45%),
                linear-gradient(160deg, #0b0f19, #1e1b4b);
    color: #c7d2fe;
    display: flex; align-items: center; justify-content: center;
    min-height: 100vh; margin: 0; text-align: center; padding: 20px;
  }
  div { max-width: 400px; }
  h1 { font-size: 26px; margin-bottom: 12px; }
  p  { opacity: .7; font-size: 14px; line-height: 1.6; }
</style>
</head>
<body>
  <div>
    <h1>📴 অফলাইন</h1>
    <p>ইন্টারনেট সংযোগ নেই।<br>সংযোগ ফিরিয়ে আবার চেষ্টা করুন।</p>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}
