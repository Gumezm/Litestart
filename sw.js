/**
 * 静态网页形态的 Service Worker，仅在网页环境注册，扩展页面不注册。
 * 策略：导航请求网络优先，其余同源 GET 资源缓存优先。
 * 脚本 URL 带版本查询参数，新版本发布后旧缓存条目由 purgeStaleEntries 清理。
 */

const CACHE_NAME = 'litestart-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        } catch (e) {
          const cache = await caches.open(CACHE_NAME);
          const cached = (await cache.match(request)) || (await cache.match('/'));
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          await purgeStaleEntries(cache, url);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (e) {
        return Response.error();
      }
    })()
  );
});

// 同一路径仅保留最新查询参数对应的缓存条目
async function purgeStaleEntries(cache, url) {
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((key) => key.pathname === url.pathname && key.href !== url.href)
      .map((key) => cache.delete(key))
  );
}
