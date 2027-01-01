/* Projects page: Leaflet map with project markers, category tabs, project detail modal. */
(function () {
  'use strict';
  var root = document.getElementById('projects-js').dataset.root || './';
  var modal = document.getElementById('project-modal');

  // ---- tabs (WAI-ARIA tabs pattern)
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  function selectTab(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      var n = tabs[(i + d + tabs.length) % tabs.length];
      n.focus(); selectTab(n);
    });
  });

  // ---- modal
  function showProject(id) {
    var tpl = document.getElementById('pdata-' + id);
    if (!tpl) return;
    var p = JSON.parse(tpl.innerHTML);
    var main = document.getElementById('pm-main');
    var thumbs = document.getElementById('pm-thumbs');
    document.getElementById('pm-title').textContent = p.title;
    document.getElementById('pm-detail').innerHTML = p.detail || '';
    thumbs.innerHTML = '';
    var gallery = p.gallery || [];
    modal.classList.toggle('no-gallery', !gallery.length);
    if (!gallery.length) main.removeAttribute('src');
    if (gallery.length) { main.src = root + gallery[0]; main.alt = p.title; }
    if (gallery.length > 1) {
      gallery.forEach(function (src, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', '圖片 ' + (i + 1));
        if (i === 0) b.setAttribute('aria-current', 'true');
        b.innerHTML = '<img loading="lazy" alt="" src="' + root + src + '">';
        b.addEventListener('click', function () {
          main.src = root + src;
          thumbs.querySelectorAll('button').forEach(function (x) { x.removeAttribute('aria-current'); });
          b.setAttribute('aria-current', 'true');
        });
        thumbs.appendChild(b);
      });
    }
    modal.querySelector('.modal-dialog').scrollTop = 0;
    window.YK.openDialog(modal);
  }
  document.querySelectorAll('[data-project]').forEach(function (b) {
    b.addEventListener('click', function () { showProject(b.dataset.project); });
  });

  // ---- map
  if (!window.L) return;
  var map = L.map('project-map', { scrollWheelZoom: false }).setView([23.75, 120.95], 7);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 18,
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
  }).addTo(map);
  map.on('focus click', function () { map.scrollWheelZoom.enable(); });
  map.on('blur mouseout', function () { map.scrollWheelZoom.disable(); });

  var markers = JSON.parse(document.getElementById('project-markers').textContent || '[]');
  var bounds = [];
  markers.forEach(function (p) {
    var m = L.marker(p.latlng, { title: p.title, alt: p.title }).addTo(map);
    var h = document.createElement('h5'); h.textContent = p.title;
    m.bindPopup(h, { closeButton: false });
    m.on('mouseover', function () { this.openPopup(); });
    m.on('mouseout', function () { this.closePopup(); });
    m.on('click', function () { showProject(p.id); });
    bounds.push(p.latlng);
  });
  function fit() { if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 9 }); }
  fit();
  window.addEventListener('resize', function () { map.invalidateSize(); });
})();
