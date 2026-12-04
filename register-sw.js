/* Registers the offline cache. Written by service-worker/plugin.ts. */
(function () {
  if (!('serviceWorker' in navigator) || !document.currentScript) return
  var url = new URL('sw.js', document.currentScript.src)
  addEventListener('load', function () {
    navigator.serviceWorker.register(url).catch(function (error) {
      console.warn('The offline cache could not be installed. The app needs the network.', error)
    })
  })
})()
