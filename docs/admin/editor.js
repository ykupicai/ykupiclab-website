/* Rich-text editor plus image/file handling. Uploads stay in memory until the item is saved. */
(function () {
  'use strict';
  var TOKEN = '__ROOT__';           // build.py replaces this with the relative site root
  var pending = {};                 // path -> {path, base64, url}

  // ---------------------------------------------------------------- uploads
  function newPath(dir, ext) {
    var d = new Date(), m = ('0' + (d.getMonth() + 1)).slice(-2);
    return dir + '/' + d.getFullYear() + '/' + m + '/' + d.getTime().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
  }
  function toBase64(blob) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(r.result.split(',')[1]); };
      r.onerror = no;
      r.readAsDataURL(blob);
    });
  }
  function keep(path, blob) {
    return toBase64(blob).then(function (b) { pending[path] = { path: path, base64: b, url: URL.createObjectURL(blob) }; return path; });
  }
  function decode(file) {
    return new Promise(function (ok, no) {
      var i = new Image();
      i.onload = function () { ok(i); };
      i.onerror = function () { no(new Error('無法讀取「' + file.name + '」，請改用 JPG 或 PNG 圖片。')); };
      i.src = URL.createObjectURL(file);
    });
  }
  function draw(img, w, h, crop, grey, png) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d');
    if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
    if (crop) {
      var s = Math.min(img.naturalWidth, img.naturalHeight);
      // portraits: keep the head, crop from the lower part
      x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) * 0.15, s, s, 0, 0, w, h);
    } else x.drawImage(img, 0, 0, w, h);
    if (grey) {
      var d = x.getImageData(0, 0, w, h), a = d.data;
      for (var i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
      x.putImageData(d, 0, 0);
    }
    return new Promise(function (ok) { c.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.86); });
  }
  function addImage(file) {
    if (!/^image\//.test(file.type)) return Promise.reject(new Error('「' + file.name + '」不是圖片檔。'));
    return decode(file).then(function (img) {
      var k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      var png = file.type === 'image/png', okType = png || file.type === 'image/jpeg';
      if (k === 1 && okType && file.size < 700000) return keep(newPath('images', png ? 'png' : 'jpg'), file);
      var w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      return draw(img, w, h, false, false, false).then(function (b) { return keep(newPath('images', 'jpg'), b); });
    });
  }
  function addPortrait(file) {
    return decode(file).then(function (img) {
      return Promise.all([draw(img, 640, 640, true, true), draw(img, 640, 640, true, false)]);
    }).then(function (b) { return Promise.all([keep(newPath('images', 'jpg'), b[0]), keep(newPath('images', 'jpg'), b[1])]); });
  }
  function addFile(file) {
    if (!/\.pdf$/i.test(file.name)) return Promise.reject(new Error('附件只接受 PDF 檔。'));
    if (file.size > 20e6) return Promise.reject(new Error('PDF 超過 20 MB，請先壓縮。'));
    return keep(newPath('files', 'pdf'), file);
  }
  function pick(accept, multiple) {
    return new Promise(function (ok) {
      var i = document.createElement('input');
      i.type = 'file'; i.accept = accept; i.multiple = !!multiple;
      // attached while open: browsers may drop a detached input before it reports back
      i.hidden = true; document.body.append(i);
      i.onchange = function () { var f = [].slice.call(i.files); i.remove(); ok(f); };
      i.oncancel = function () { i.remove(); };
      i.click();
    });
  }

  function url(path) { return pending[path] ? pending[path].url : '../' + path; }
  // A picture saved a minute ago is in the repository but not on the site yet.
  function withFallback(img, path) {
    img.onerror = function () { img.onerror = null; img.src = window.Store.rawUrl(path); };
    img.src = url(path);
    return img;
  }

  // ---------------------------------------------------------------- HTML <-> editor
  var ALLOWED = { P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, A: 1, UL: 1, OL: 1, LI: 1, H3: 1, H4: 1, H5: 1, IMG: 1, HR: 1, BLOCKQUOTE: 1, PRE: 1, FIGURE: 1, FIGCAPTION: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1 };
  var ATTRS = { A: ['href'], IMG: ['src', 'alt'], TD: ['colspan', 'rowspan'], TH: ['colspan', 'rowspan'] };
  var DROP = 'script,style,iframe,object,embed,form,input,button,textarea,select,meta,link,title,svg,template';

  function safeUrl(u) { return /^(https?:|mailto:|tel:|blob:|__ROOT__|\.\.\/|#)/i.test((u || '').trim()); }
  function parse(html) { return new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html').body; }

  /* strict: pasted content (Word, web pages) — keep only structure.
     otherwise: our own stored content — only strip anything that could run. */
  function clean(body, strict) {
    body.querySelectorAll(DROP).forEach(function (e) { e.remove(); });
    [].slice.call(body.querySelectorAll('*')).reverse().forEach(function (e) {
      [].slice.call(e.attributes).forEach(function (a) {
        var bad = /^on/i.test(a.name) || a.name === 'srcset' || ((a.name === 'href' || a.name === 'src') && !safeUrl(a.value));
        if (bad || (strict && (ATTRS[e.tagName] || []).indexOf(a.name) < 0)) e.removeAttribute(a.name);
      });
      if (!strict) return;
      if (/^H[126]$/.test(e.tagName) || e.tagName === 'DIV') {
        var inner = e.tagName === 'DIV' && e.querySelector('p,div,ul,ol,table,h3,h4,h5');
        var n = document.createElement(e.tagName === 'DIV' ? (inner ? 'section' : 'p') : 'h4');
        while (e.firstChild) n.appendChild(e.firstChild);
        e.replaceWith(n);
        e = n;
      }
      if (!ALLOWED[e.tagName]) e.replaceWith.apply(e, [].slice.call(e.childNodes));
    });
    return body;
  }

  function create(html) {
    var root = document.createElement('div'); root.className = 'ed';
    var bar = document.createElement('div'); bar.className = 'ed-bar'; bar.setAttribute('role', 'toolbar');
    var area = document.createElement('div');
    area.className = 'ed-area entry'; area.contentEditable = 'true';
    area.setAttribute('role', 'textbox'); area.setAttribute('aria-multiline', 'true'); area.setAttribute('aria-label', '內文');
    var original = html || '', start;

    function fill() {
      var body = clean(parse(original), false);
      body.querySelectorAll('[src^="' + TOKEN + '"],[href^="' + TOKEN + '"]').forEach(function (e) {
        var a = e.hasAttribute('src') ? 'src' : 'href', p = e.getAttribute(a).slice(TOKEN.length);
        e.setAttribute('data-path', p);
        if (a === 'src') { e.removeAttribute('src'); } else e.setAttribute('href', url(p));
      });
      area.innerHTML = body.innerHTML || '<p><br></p>';
      area.querySelectorAll('img[data-path]').forEach(function (i) { withFallback(i, decodeURI(i.getAttribute('data-path'))); });
    }
    function read() {
      var body = clean(parse(area.innerHTML), false);
      body.querySelectorAll('[data-path]').forEach(function (e) {
        e.setAttribute(e.tagName === 'IMG' ? 'src' : 'href', TOKEN + e.getAttribute('data-path'));
        e.removeAttribute('data-path');
      });
      body.querySelectorAll('img').forEach(function (i) {
        if (!/^(__ROOT__|https?:)/.test(i.getAttribute('src') || '')) i.remove(); else i.setAttribute('loading', 'lazy');
      });
      body.querySelectorAll('a[href^="http"]').forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
      if (!body.textContent.trim() && !body.querySelector('img,hr')) return '';
      return body.innerHTML.replace(/ style=""/g, '').trim();
    }
    function cmd(name, v) { area.focus(); document.execCommand(name, false, v); }
    function insert(h) { cmd('insertHTML', h); }
    function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML.replace(/"/g, '&quot;'); }
    function fail(e) { window.Admin.toast(e.message, true); }
    function insertImages(files) {
      files.reduce(function (p, f) {
        return p.then(function () { return addImage(f); }).then(function (path) {
          insert('<p><img alt="" data-path="' + path + '" src="' + url(path) + '"></p><p><br></p>');
        });
      }, Promise.resolve()).catch(fail);
    }
    // toolbar clicks and file dialogs lose the caret; remember it
    var range = null;
    function save() { var s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); }
    function restore() { area.focus(); if (range) { var s = getSelection(); s.removeAllRanges(); s.addRange(range); } }

    [
      ['B', '粗體', function () { cmd('bold'); }],
      ['標題', '段落標題', function () { cmd('formatBlock', 'h4'); }],
      ['內文', '一般段落', function () { cmd('formatBlock', 'p'); }],
      ['• 清單', '項目清單', function () { cmd('insertUnorderedList'); }],
      ['1. 編號', '編號清單', function () { cmd('insertOrderedList'); }],
      ['連結', '插入連結', function () {
        save();
        var u = prompt('請貼上網址：', 'https://');
        if (!u) return;
        u = u.trim();
        if (/^[^\s@:/]+@[^\s@]+$/.test(u)) u = 'mailto:' + u;
        else if (!/^[a-z]+:/i.test(u)) u = 'https://' + u;
        if (!safeUrl(u) || u === 'https://') { fail(new Error('這個網址無法使用。')); return; }
        restore();
        if (getSelection().isCollapsed) insert('<a href="' + esc(u) + '">' + esc(u) + '</a>'); else cmd('createLink', u);
      }],
      ['圖片', '插入圖片', function () { save(); pick('image/*', true).then(function (f) { restore(); insertImages(f); }); }],
      ['PDF 附件', '上傳 PDF 並插入下載連結', function () {
        save();
        pick('.pdf,application/pdf').then(function (f) {
          if (!f.length) return;
          return addFile(f[0]).then(function (p) { restore(); insert('<a data-path="' + p + '" href="' + url(p) + '">' + esc(f[0].name) + '</a>&nbsp;'); });
        }).catch(fail);
      }],
      ['清除格式', '清除選取文字的格式與連結', function () { cmd('removeFormat'); cmd('unlink'); }],
      ['↶', '復原', function () { cmd('undo'); }],
      ['↷', '重做', function () { cmd('redo'); }]
    ].forEach(function (b) {
      var e = document.createElement('button');
      e.type = 'button'; e.textContent = b[0]; e.title = b[1]; e.setAttribute('aria-label', b[1]);
      if (b[0] === 'B') e.style.fontWeight = '700';
      e.onmousedown = function (ev) { ev.preventDefault(); };
      e.onclick = b[2];
      bar.appendChild(e);
    });
    area.addEventListener('focus', function () { document.execCommand('defaultParagraphSeparator', false, 'p'); });
    area.addEventListener('paste', function (e) {
      e.preventDefault();
      var c = e.clipboardData, imgs = [].slice.call(c.files).filter(function (f) { return /^image\//.test(f.type); });
      var h = c.getData('text/html');
      if (!h && imgs.length) { insertImages(imgs); return; }
      if (h) {
        var b = clean(parse(h), true);
        // pictures inside pasted content point at other sites or the clipboard: they must be uploaded instead
        var n = b.querySelectorAll('img').length;
        b.querySelectorAll('img').forEach(function (i) { i.remove(); });
        if (n) window.Admin.toast('貼上的內容有 ' + n + ' 張圖片沒有帶入，請用「圖片」按鈕上傳。', true);
        insert(b.innerHTML);
      } else {
        insert(esc(c.getData('text/plain')).split(/\n{2,}/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join(''));
      }
    });
    area.addEventListener('drop', function (e) {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      insertImages([].slice.call(e.dataTransfer.files));
    });
    area.addEventListener('click', function (e) { if (e.target.closest('a')) e.preventDefault(); });
    fill();
    start = read();
    root.appendChild(bar); root.appendChild(area);
    return {
      el: root,
      // untouched content is returned byte for byte, so opening an old post never rewrites it
      value: function () { var v = read(); return v === start ? original : v; },
      live: function () { return area.innerHTML; }
    };
  }

  window.Media = {
    addImage: addImage, addPortrait: addPortrait, pick: pick, img: withFallback,
    pending: function () { return Object.keys(pending).map(function (k) { return pending[k]; }); }
  };
  window.Editor = { create: create };
})();
