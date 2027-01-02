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

  // ---- contact form: posts to a Google Form in the background
  var form = document.getElementById('contact-form');
  if (form && window.fetch) {
    var done = document.getElementById('contact-done');
    var err = document.getElementById('cf-error');
    var submit = document.getElementById('cf-submit');
    var label = submit.textContent;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      // whitespace-only answers pass "required" here but Google would silently reject them
      var blank = null;
      form.querySelectorAll('[required]').forEach(function (f) {
        f.value = f.value.trim();
        if (!f.value && !blank) blank = f;
      });
      if (blank) { blank.reportValidity(); return; }
      err.hidden = true;
      submit.disabled = true;
      submit.textContent = '送出中…';
      var bot = document.getElementById('cf-website').value;
      // no-cors: the reply is unreadable, so only network failures can be detected
      var sent = bot ? Promise.resolve() : fetch(form.action, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(new FormData(form)) });
      sent.then(function () {
        form.reset();
        form.hidden = true;
        done.hidden = false;
        done.focus();
      }, function () { err.hidden = false; }).then(function () {
        submit.disabled = false;
        submit.textContent = label;
      });
    });
    document.getElementById('cf-again').addEventListener('click', function () {
      done.hidden = true;
      form.hidden = false;
      document.getElementById('cf-name').focus();
    });
  }

  // ---- office addresses switch the embedded map (without JS they open Google Maps)
  var mapBox = document.getElementById('office-map');
  if (mapBox) {
    var frame = mapBox.querySelector('iframe');
    var addrs = document.querySelectorAll('[data-map]');
    addrs.forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        if (!a.hasAttribute('aria-current')) {
          addrs.forEach(function (x) { x.removeAttribute('aria-current'); });
          a.setAttribute('aria-current', 'true');
          document.getElementById('map-label').textContent = a.dataset.map;
          document.getElementById('map-open').href = a.href;
          // a fresh iframe, so that switching does not fill the Back button's history
          var next = frame.cloneNode(false);
          next.title = a.dataset.map + '地圖';
          next.src = 'https://maps.google.com/maps?q=' + a.dataset.query + '&z=16&output=embed';
          frame.replaceWith(next);
          frame = next;
        }
        mapBox.scrollIntoView({ block: 'nearest' });
      });
    });
  }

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
