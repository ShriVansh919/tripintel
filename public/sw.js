// Keeps the app and everything already opened, so a saved trip works without a connection.
const SHELL = 'shell-1'
const FILES = 'files-1'
const ANSWERS = 'answers-1'
const KEEP = { [FILES]: 220, [ANSWERS]: 160 }

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.add('/')).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => ![SHELL, FILES, ANSWERS].includes(name)).map((name) => caches.delete(name)))).then(() => self.clients.claim()))
})

async function put(name, request, response) {
  const cache = await caches.open(name)
  await cache.put(request, response)
  const keys = await cache.keys()
  if (keys.length > KEEP[name]) await Promise.all(keys.slice(0, keys.length - KEEP[name]).map((key) => cache.delete(key)))
}

/** The network first, then the last good answer. */
async function freshFirst(event, name, key = event.request) {
  try {
    const response = await fetch(event.request)
    if (response.ok) event.waitUntil(put(name, key, response.clone()).catch(() => {}))
    return response
  } catch (error) {
    const saved = await caches.match(key)
    if (saved) return saved
    throw error
  }
}

async function savedFirst(event) {
  const saved = await caches.match(event.request)
  if (saved) return saved
  const response = await fetch(event.request)
  if (response.ok) event.waitUntil(put(FILES, event.request, response.clone()).catch(() => {}))
  return response
}

async function cities(event) {
  const body = await event.request.clone().text()
  return freshFirst(event, ANSWERS, new Request(`/api/cities?saved=${encodeURIComponent(body)}`))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== location.origin) return
  if (request.mode === 'navigate') {
    if (url.pathname === '/') event.respondWith(fetch(request).then((response) => {
      if (response.ok) event.waitUntil(caches.open(SHELL).then((cache) => cache.put('/', response.clone())).catch(() => {}))
      return response
    }, () => caches.match('/')))
  } else if (request.method === 'POST' && url.pathname === '/api/cities') event.respondWith(cities(event))
  else if (request.method !== 'GET') return
  else if (url.pathname.startsWith('/_next/static/')) event.respondWith(savedFirst(event))
  else if (url.pathname.startsWith('/earth/')) event.respondWith(savedFirst(event))
  else if (url.pathname.startsWith('/api/') && url.pathname !== '/api/search') event.respondWith(freshFirst(event, ANSWERS))
})
