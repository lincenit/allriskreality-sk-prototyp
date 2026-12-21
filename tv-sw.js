// The office screen's photo store (/tv, /tv-lite): registered with scope `/tv`, so it controls
// only those two pages. CMS media answers `no-cache`, which makes every photo a network round
// trip on every slide and a blank one when that trip fails; here a photo is fetched once and kept
// while it is in the show. A photo re-cropped under the same name therefore shows only after it
// leaves the show or CACHE is bumped. To retire the worker, ship one that unregisters itself -
// deleting this file leaves the old one running on the panel. Plain ES2017 - the panels run Chromium 63.
var CACHE = 'tv-media-v1'
var MEDIA_PATH = '/api/allrisk-reality-sk-media/file/'

var cacheOpened = null
function openCache() {
  if (!cacheOpened) cacheOpened = caches.open(CACHE)
  return cacheOpened
}

self.addEventListener('install', function () {
  self.skipWaiting()
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (names) {
        return Promise.all(
          names
            .filter(function (name) {
              return name.indexOf('tv-media-') === 0 && name !== CACHE
            })
            .map(function (name) {
              return caches.delete(name)
            }),
        )
      })
      .then(function () {
        return self.clients.claim()
      }),
  )
})

self.addEventListener('fetch', function (event) {
  var request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  var url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.indexOf(MEDIA_PATH) !== 0) return

  event.respondWith(
    openCache().then(function (cache) {
      return cache.match(request).then(function (hit) {
        if (hit) return hit
        return fetch(request).then(function (response) {
          var cacheControl = response.headers.get('cache-control') || ''
          if (response.status === 200 && cacheControl.indexOf('no-store') === -1) {
            // A full store keeps what it holds rather than evicting: in a loop, any eviction
            // drops exactly the photos that come up next. No waitUntil - Chromium 63 throws on
            // one added after the event has been dispatched.
            cache.put(request, response.clone()).catch(function () {})
          }
          return response
        })
      })
    }),
  )
})

// The page sends the show's photos once a lap; anything else has left the show.
self.addEventListener('message', function (event) {
  var data = event.data
  if (!data || data.type !== 'keep' || !Array.isArray(data.urls)) return
  var keep = new Set(
    data.urls.map(function (u) {
      return new URL(u, self.location.origin).href
    }),
  )
  event.waitUntil(
    openCache().then(function (cache) {
      return cache.keys().then(function (requests) {
        return Promise.all(
          requests
            .filter(function (r) {
              return !keep.has(r.url)
            })
            .map(function (r) {
              return cache.delete(r)
            }),
        )
      })
    }),
  )
})
