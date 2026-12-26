/* A page opened while a new version is being put up can miss a file, and a browser would remember that. This fetches it afresh and starts again. */
(function () {
  var busy = false;
  function again() {
    if (busy) return; busy = true; var n = 0; try { n = +(sessionStorage.getItem('lv.again') || 0); sessionStorage.setItem('lv.again', String(n + 1)); } catch (e) { /* no storage: one try */ }
    if (n > 5) return; var L = performance.getEntriesByType('resource').map(function (r) { return r.name; }).filter(function (u) { return /\/assets\/.+\.(js|css)$/.test(u); });
    document.querySelectorAll('script[src],link[href]').forEach(function (e) { var u = e.src || e.href; if (/\/assets\//.test(u)) L.push(u); });
    setTimeout(function () { Promise.all(L.map(function (u) { return fetch(u, { cache: 'reload' }).catch(function () {}); })).then(function () { location.reload(); }); }, 700 + n * 1500);
  }
  addEventListener('error', function (e) { var t = e.target; if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK') && /\/assets\//.test(t.src || t.href || '')) again(); }, true);
  addEventListener('vite:preloadError', again);
  addEventListener('unhandledrejection', function (e) { if (/dynamically imported module|importing a module script|module script failed/i.test(String(e.reason && e.reason.message))) again(); });
  setTimeout(function () { try { if (window.lb) sessionStorage.removeItem('lv.again'); } catch (e) { /* nothing kept */ } }, 20000);
})();
