/* Shared behaviour: mobile nav toggle, team bio panel, dialog helpers. */
(function () {
  'use strict';

  // ---- mobile nav
  var toggle = document.getElementById('nav-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // ---- generic dialog helper (used by team panel + project modal)
  var lastFocus = null;
  function openDialog(el) {
    lastFocus = document.activeElement;
    el.hidden = false;
    document.body.classList.add('locked');
    var c = el.querySelector('[data-close].panel-close, [data-close].modal-close');
    if (c) c.focus();
  }
  function closeDialog(el) {
    el.hidden = true;
    document.body.classList.remove('locked');
    if (lastFocus) lastFocus.focus();
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-close]');
    if (t) closeDialog(t.closest('.panel, .modal'));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelector('.panel:not([hidden]), .modal:not([hidden])');
    if (open) closeDialog(open);
  });
  window.YK = { openDialog: openDialog, closeDialog: closeDialog };

  // ---- team panel (about page)
  var dataEl = document.getElementById('team-data');
  var panel = document.getElementById('member-panel');
  if (dataEl && panel) {
    var team = JSON.parse(dataEl.innerHTML);
    var root = (document.querySelector('link[rel="icon"]').getAttribute('href') || '').replace('assets/brand/favicon.png', '');
    document.querySelectorAll('[data-member]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = team[+btn.dataset.member];
        var img = document.getElementById('panel-img');
        img.src = root + m.photo_large;
        img.alt = m.name;
        document.getElementById('panel-name').textContent = m.name;
        document.getElementById('panel-title').textContent = m.title;
        document.getElementById('panel-body').innerHTML = m.bio_html || '';
        panel.querySelector('.panel-sheet').scrollTop = 0;
        openDialog(panel);
      });
    });
  }
})();
