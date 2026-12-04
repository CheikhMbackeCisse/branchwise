/*
 * Branchwise service worker. The build writes this file to sw.js with the
 * precache manifest filled in (service-worker/plugin.ts). Do not register the
 * template itself.
 *
 * What it does:
 *   install   fetches every file of the build (the app, the engine worker, the
 *             domain files, the fonts, the sample artefacts) into one cache
 *             named after the build. All or nothing: a failed file fails the
 *             install and the previous worker stays.
 *   activate  deletes the caches of older builds and takes control of open
 *             pages, so a page loaded once keeps working when the network goes.
 *   fetch     answers a precached file from the cache, and a page navigation
 *             with the cached index.html. Everything under api/ is network
 *             only: never answered from the cache, never stored. Other origins
 *             and other methods are not touched.
 *
 * No runtime caching: what the build did not list is never stored.
 */
const MANIFEST = {"version":"8362303ccca1f08f","files":["assets/index-CADChpbj.css","assets/index-CApSs7J9.js","assets/worker-kzTk0Pkd.js","domains/clinic-power.v1.json","domains/debt-and-solvency.v1.json","fonts/OFL.txt","fonts/ibm-plex-mono-latin-400-normal.woff2","fonts/ibm-plex-mono-latin-500-normal.woff2","fonts/ibm-plex-mono-latin-600-normal.woff2","fonts/ibm-plex-mono-latin-ext-400-normal.woff2","fonts/ibm-plex-mono-latin-ext-500-normal.woff2","fonts/ibm-plex-mono-latin-ext-600-normal.woff2","fonts/ibm-plex-sans-latin-400-normal.woff2","fonts/ibm-plex-sans-latin-500-normal.woff2","fonts/ibm-plex-sans-latin-600-normal.woff2","fonts/ibm-plex-sans-latin-700-normal.woff2","fonts/ibm-plex-sans-latin-ext-400-normal.woff2","fonts/ibm-plex-sans-latin-ext-500-normal.woff2","fonts/ibm-plex-sans-latin-ext-600-normal.woff2","fonts/ibm-plex-sans-latin-ext-700-normal.woff2","fonts/ibm-plex.css","index.html","register-sw.js"]}

const PREFIX = 'branchwise-precache-'
const CACHE = PREFIX + MANIFEST.version
const SCOPE = self.registration.scope
const urlOf = (file) => new URL(file, SCOPE).href
const PRECACHED = new Set(MANIFEST.files.map(urlOf))
const SHELL = urlOf('index.html')
const NETWORK_ONLY = urlOf('api/')

/** A response that followed a redirect cannot answer a navigation. Keep the body, drop the history. */
async function clean(response) {
  if (!response.redirected) return response
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers })
}

async function precache() {
  const cache = await caches.open(CACHE)
  try {
    await Promise.all(
      [...PRECACHED].map(async (url) => {
        const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }))
        if (!response.ok) throw new Error(`precache: ${url} answered ${response.status}`)
        await cache.put(url, await clean(response))
      }),
    )
  } catch (error) {
    await caches.delete(CACHE)
    throw error
  }
}

async function activate() {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
  }
  await self.clients.claim()
}

async function fromCache(key, request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(key)
  return hit ?? fetch(request)
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return
  if (url.href.startsWith(NETWORK_ONLY)) return
  const key = url.origin + url.pathname
  if (PRECACHED.has(key)) {
    event.respondWith(fromCache(key, request))
    return
  }
  if (request.mode === 'navigate') event.respondWith(fromCache(SHELL, request))
})
