/* Admin screens: login, lists and edit forms. */
(function () {
  'use strict';
  var app = document.getElementById('app'), S = window.Store, M = window.Media;
  var KEY = 'yk-admin-key';
  var data = null, dirty = false, busy = false;
  var NEWS = '最新消息';
  var HIDDEN_CATS = ['未分類', '精選實績'];   // kept on old posts, not offered for new ones

  // ---------------------------------------------------------------- helpers
  function h(tag, props) {
    var e = document.createElement(tag), kids = [].slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v === undefined || v === null || v === false) return;
      if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
      else if (k === 'value' || k === 'className' || k === 'textContent') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.reduce(function (a, k) { return a.concat(k); }, []).forEach(function (k) { if (k !== null && k !== undefined && k !== false) e.append(k); });
    return e;
  }
  var toastTimer;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.className = ''; }, bad ? 9000 : 5000);
  }
  window.Admin = { toast: toast };
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function go(hash) { dirty = false; if (location.hash === hash) route(); else location.hash = hash; }
  function field(label, control, hint) {
    return h('label', { className: 'f' }, h('span', { className: 'f-label' }, label), control, hint ? h('small', {}, hint) : null);
  }
  function input(v, props) { return h('input', Object.assign({ type: 'text', value: v === null || v === undefined ? '' : String(v) }, props || {})); }
  function area(v, rows) { return h('textarea', { rows: String(rows || 4), value: v || '' }); }
  function button(text, fn, cls) { return h('button', { type: 'button', className: 'b ' + (cls || ''), onclick: fn }, text); }
  function thumb(path) { var i = h('img', { alt: '', loading: 'lazy' }); return path ? M.img(i, path) : h('span', { className: 'noimg' }, '無圖'); }

  // ---------------------------------------------------------------- publish status
  function watch(shas) {
    var bar = document.getElementById('status'), t0 = Date.now();
    if (!bar) return;
    watch.id = (watch.id || 0) + 1;
    var me = watch.id;
    bar.className = 'status wait'; bar.textContent = '已儲存，網站更新中（約 1–3 分鐘）…';
    (function poll() {
      if (me !== watch.id) return;
      S.isLive(shas).then(function (ok) {
        if (me !== watch.id) return;
        if (ok) { bar.className = 'status ok'; bar.textContent = '✓ 最近一次的修改已經上線'; return; }
        if (Date.now() - t0 > 12 * 60000) { bar.className = 'status bad'; bar.textContent = '修改已儲存，但網站還沒更新。若有其他人同時在編輯屬正常；否則請通知網站管理人員。'; return; }
        setTimeout(poll, 10000);
      });
    })();
  }

  /* change(data) runs against the newest content; throw to refuse. */
  function save(message, change, back, done) {
    if (busy) return;
    busy = true; document.body.classList.add('busy');
    toast('儲存中，請稍候…');
    S.commit(message, change, M.pending()).then(function (r) {
      data = r.data; dirty = false;
      if (Object.keys(r.shas).length) { toast(done || '已儲存'); watch(r.shas); } else toast('沒有需要儲存的變更');
      go(back);
    }).catch(function (e) {
      toast(e.message || '儲存失敗，請再試一次。', true);
      if (e.status === 401) logout();
    }).then(function () { busy = false; document.body.classList.remove('busy'); });
  }
  function find(list, orig, same) {
    var i = list.findIndex(same);
    if (i < 0) throw new Error('這個項目已被其他人刪除，請重新整理頁面。');
    if (JSON.stringify(list[i]) !== JSON.stringify(orig)) throw new Error('這個項目剛被其他人修改過。請先複製您的內容，重新整理頁面後再編輯。');
    return i;
  }
  function nextId(d) { return Math.max.apply(null, d.posts.concat(d.projects).map(function (p) { return p.id; })) + 1; }
  function move(list, i, step) { var j = i + step; if (j < 0 || j >= list.length) return; var x = list[i]; list[i] = list[j]; list[j] = x; }

  // ---------------------------------------------------------------- shared widgets
  function imagePicker(path, onchange) {
    var box = h('div', { className: 'pick' });
    function render() {
      box.replaceChildren(
        h('div', { className: 'pick-img' }, thumb(path)),
        h('div', {}, button(path ? '更換圖片' : '選擇圖片', function () {
          M.pick('image/*').then(function (f) { if (f[0]) return M.addImage(f[0]).then(function (p) { path = p; dirty = true; render(); }); })
            .catch(function (e) { toast(e.message, true); });
        }), path ? button('移除', function () { path = null; dirty = true; render(); }, 'link') : null));
    }
    render();
    return { el: box, value: function () { return path || null; } };
  }
  function gallery(paths) {
    paths = (paths || []).slice();
    var box = h('div', { className: 'gal' });
    function render() {
      box.replaceChildren.apply(box, paths.map(function (p, i) {
        return h('div', { className: 'gal-i' }, thumb(p), h('div', {},
          button('←', function () { move(paths, i, -1); dirty = true; render(); }, 'mini'),
          button('→', function () { move(paths, i, 1); dirty = true; render(); }, 'mini'),
          button('刪除', function () { paths.splice(i, 1); dirty = true; render(); }, 'mini')));
      }).concat(button('＋ 加入圖片', function () {
        M.pick('image/*', true).then(function (fs) {
          return fs.reduce(function (q, f) { return q.then(function () { return M.addImage(f); }).then(function (p) { paths.push(p); dirty = true; render(); }); }, Promise.resolve());
        }).catch(function (e) { toast(e.message, true); });
      }, 'add')));
    }
    render();
    return { el: box, value: function () { return paths; } };
  }
  function page(title, actions, body) {
    var main = document.getElementById('main');
    main.replaceChildren(h('div', { className: 'head' }, h('h1', {}, title), h('div', { className: 'head-a' }, actions || [])), body);
    main.oninput = function () { if (main.querySelector('form')) dirty = true; };
    window.scrollTo(0, 0);
  }
  function form(onsubmit) {
    return h.apply(null, ['form', { className: 'form', noValidate: false, onsubmit: function (e) { e.preventDefault(); onsubmit(); } }].concat([].slice.call(arguments, 1)));
  }
  function bar(saveText, back, extra) {
    return h('div', { className: 'savebar' }, h('button', { type: 'submit', className: 'b main' }, saveText), extra || [], button('取消', function () { if (leave()) go(back); }, 'link'));
  }

  // ---------------------------------------------------------------- posts
  function postList() {
    var q = input('', { type: 'search', placeholder: '搜尋標題…', 'aria-label': '搜尋標題' });
    var body = h('tbody');
    function render() {
      var k = q.value.trim().toLowerCase();
      body.replaceChildren.apply(body, data.posts.filter(function (p) { return !k || p.title.toLowerCase().indexOf(k) >= 0; }).map(function (p) {
        var tags = p.categories.filter(function (c) { return HIDDEN_CATS.indexOf(c) < 0; });
        return h('tr', {}, h('td', { className: 'nowrap' }, p.date),
          h('td', {}, h('a', { href: '#/posts/' + p.id }, p.title), p.draft ? h('span', { className: 'tag draft' }, '草稿') : null),
          h('td', { className: 'wide' }, tags.map(function (c) { return h('span', { className: 'tag' + (c === NEWS ? ' on' : '') }, c); })),
          h('td', { className: 'nowrap' }, p.draft ? null : h('a', { href: '../news/' + p.id + '/', target: '_blank', rel: 'noopener' }, '檢視')));
      }));
      if (!body.children.length) body.append(h('tr', {}, h('td', { colspan: '4' }, '找不到符合的消息。')));
    }
    q.oninput = render; render();
    page('最新消息', [button('＋ 新增消息', function () { go('#/posts/new'); }, 'main')],
      h('div', {}, h('p', { className: 'hint' }, '標有「最新消息」的文章會出現在網站的最新消息列表；其他文章仍可由原網址開啟。'), q,
        h('table', { className: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, '日期'), h('th', {}, '標題'), h('th', { className: 'wide' }, '分類'), h('th', {}, ''))), body)));
  }
  function postForm(id) {
    var orig = id === 'new' ? null : data.posts.find(function (p) { return p.id === +id; });
    if (id !== 'new' && !orig) { page('找不到這則消息', [], h('p', {}, h('a', { href: '#/posts' }, '回到列表'))); return; }
    var p = orig ? copy(orig) : { title: '', date: today(), categories: [NEWS], featured_image: null, excerpt: '', content_html: '' };
    var title = input(p.title, { required: true, maxLength: 200, className: 'big', placeholder: '請輸入標題' });
    var date = input(p.date, { type: 'date', required: true });
    var img = imagePicker(p.featured_image), ed = window.Editor.create(p.content_html);
    var cats = [NEWS, '案件公告', '衍古專欄'].concat(data.site.project_categories);
    data.posts.forEach(function (x) { x.categories.forEach(function (c) { if (cats.indexOf(c) < 0 && HIDDEN_CATS.indexOf(c) < 0) cats.push(c); }); });
    var boxes = cats.map(function (c) { return h('input', { type: 'checkbox', value: c, checked: p.categories.indexOf(c) >= 0 }); });
    function submit(draft) {
      if (!title.value.trim()) { title.focus(); toast('請輸入標題。', true); return; }
      if (!/^\d{4}-\d\d-\d\d$/.test(date.value)) { date.focus(); toast('請選擇日期。', true); return; }
      var html = ed.value(), pic = img.value();
      if (!draft && !html && !pic && !confirm('這則消息沒有內文也沒有圖片，確定要發布嗎？')) return;
      var picked = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
      // keep the stored order so that an untouched form is not a change
      var kept = p.categories.filter(function (c) { return picked.indexOf(c) >= 0 || (HIDDEN_CATS.indexOf(c) >= 0 && cats.indexOf(c) < 0); });
      var next = { id: p.id, date: date.value, title: title.value.trim(), categories: kept.concat(picked.filter(function (c) { return kept.indexOf(c) < 0; })),
        featured_image: pic, excerpt: html === p.content_html ? p.excerpt : '', content_html: html };
      if (draft) next.draft = true;
      save((draft ? '儲存草稿：' : orig ? '更新消息：' : '新增消息：') + next.title, function (d) {
        if (orig) d.posts[find(d.posts, orig, function (x) { return x.id === orig.id; })] = next;
        else { next.id = nextId(d); d.posts.unshift(next); }
        d.posts = d.posts.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0].date < b[0].date ? 1 : a[0].date > b[0].date ? -1 : a[1] - b[1]; }).map(function (x) { return x[0]; });
      }, '#/posts', draft ? '草稿已儲存' : '已發布，網站更新中');
    }
    page(orig ? '編輯消息' : '新增消息', [button('預覽', function () { preview(title.value, date.value, ed.live()); })],
      form(function () { submit(false); },
        h('div', { className: 'cols' },
          h('div', {}, field('標題', title), h('div', { className: 'f' }, h('span', { className: 'f-label' }, '內文'), ed.el)),
          h('div', { className: 'side' }, field('發佈日期', date),
            h('fieldset', {}, h('legend', {}, '分類'), boxes.map(function (b) { return h('label', { className: 'chk' }, b, b.value === NEWS ? NEWS + '（顯示在列表）' : b.value); })),
            h('div', { className: 'f' }, h('span', { className: 'f-label' }, '代表圖片'), img.el, h('small', {}, '顯示在最新消息列表，以及分享到社群時的縮圖。')),
            orig ? button('刪除這則消息', function () {
              if (!confirm('確定要刪除「' + orig.title + '」嗎？刪除後網站上就看不到了。')) return;
              save('刪除消息：' + orig.title, function (d) { d.posts.splice(find(d.posts, orig, function (x) { return x.id === orig.id; }), 1); }, '#/posts', '已刪除，網站更新中');
            }, 'danger') : null)),
        bar(orig && !orig.draft ? '更新' : '發布', '#/posts', button(orig && !orig.draft ? '改為草稿（下架）' : '儲存草稿', function () { submit(true); }))));
    if (!orig) title.focus();
  }
  function preview(title, date, html) {
    var css = new URL('../assets/css/style.css', location.href).href;
    var f = h('iframe', { title: '預覽', sandbox: 'allow-same-origin' });
    var t = h('div', {}, title).innerHTML;
    f.srcdoc = '<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><link rel="stylesheet" href="' + css + '"></head><body><main class="container content-area"><article class="post"><h1 class="post-title">' + t + '</h1><p class="post-meta">發佈日期：' + date + '</p><hr><div class="entry">' + html + '</div></article></main></body></html>';
    var box = h('div', { className: 'preview', role: 'dialog', 'aria-modal': 'true', 'aria-label': '預覽' }, h('div', { className: 'preview-h' }, h('strong', {}, '預覽（尚未發布）'), button('關閉預覽', close)), f);
    function close() { box.remove(); document.removeEventListener('keydown', key); }
    function key(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', key);
    document.body.append(box); box.querySelector('button').focus();
  }

  // ---------------------------------------------------------------- projects
  function projectList() {
    page('相關實績', [button('＋ 新增實績', function () { go('#/projects/new'); }, 'main')],
      h('div', {}, h('p', { className: 'hint' }, '排列順序與網站相同，新增的實績會排在該分類最前面。'),
        data.site.project_categories.map(function (c) {
          var list = data.projects.filter(function (p) { return p.category === c; });
          return h('section', {}, h('h2', {}, c + '（' + list.length + '）'), h('ul', { className: 'rows' }, list.map(function (p, i) {
            function shift(step) {
              var other = list[i + step];
              save('調整實績順序', function (d) {
                var a = d.projects.findIndex(function (x) { return x.id === p.id; }), b = d.projects.findIndex(function (x) { return x.id === other.id; });
                if (a < 0 || b < 0) throw new Error('項目已變動，請重新整理頁面。');
                var x = d.projects[a]; d.projects[a] = d.projects[b]; d.projects[b] = x;
              }, '#/projects', '順序已更新');
            }
            return h('li', {}, h('span', { className: 'row-img' }, thumb(p.card_image)), h('a', { href: '#/projects/' + p.id }, p.title),
              h('span', { className: 'row-a' }, h('button', { type: 'button', className: 'b mini', disabled: i === 0, 'aria-label': '上移', onclick: function () { shift(-1); } }, '↑'),
                h('button', { type: 'button', className: 'b mini', disabled: i === list.length - 1, 'aria-label': '下移', onclick: function () { shift(1); } }, '↓')));
          })));
        })));
  }
  function projectForm(id) {
    var orig = id === 'new' ? null : data.projects.find(function (p) { return p.id === +id; });
    if (id !== 'new' && !orig) { page('找不到這筆實績', [], h('p', {}, h('a', { href: '#/projects' }, '回到列表'))); return; }
    var p = orig ? copy(orig) : { category: data.site.project_categories[0], title: '', card_image: null, gallery: [], detail_html: '', latlng: null };
    var title = input(p.title, { required: true, maxLength: 200, className: 'big', placeholder: '請輸入案名' });
    var cat = h('select', {}, data.site.project_categories.map(function (c) { return h('option', { value: c, selected: c === p.category }, c); }));
    var card = imagePicker(p.card_image), gal = gallery(p.gallery), ed = window.Editor.create(p.detail_html);
    var mapEl = h('div', { className: 'map' }), where = h('small', {}), latlng = p.latlng, marker, map;
    function place() {
      where.textContent = latlng ? '已標示位置（' + latlng[0].toFixed(5) + ', ' + latlng[1].toFixed(5) + '）' : '尚未標示，這筆實績不會出現在地圖上。';
      if (marker) { marker.remove(); marker = null; }
      if (latlng && map) marker = window.L.marker(latlng).addTo(map);
    }
    function submit() {
      if (!title.value.trim()) { title.focus(); toast('請輸入案名。', true); return; }
      var html = ed.value(), pics = gal.value(), hasPost = orig && data.posts.some(function (x) { return x.id === orig.id && !x.draft; });
      if (!html && !pics.length && !hasPost) { toast('請至少加入一張相簿圖片或填寫說明，否則點開會沒有內容。', true); return; }
      var next = { id: p.id, category: cat.value, title: title.value.trim(), card_image: card.value() || (orig ? null : pics[0] || null), gallery: pics, detail_html: html || (p.detail_html ? '' : p.detail_html), latlng: latlng };
      save((orig ? '更新實績：' : '新增實績：') + next.title, function (d) {
        if (orig) d.projects[find(d.projects, orig, function (x) { return x.id === orig.id; })] = next;
        else { next.id = nextId(d); d.projects.unshift(next); }
      }, '#/projects', '已發布，網站更新中');
    }
    page(orig ? '編輯實績' : '新增實績', [],
      form(submit, h('div', { className: 'cols' },
        h('div', {}, field('案名', title), h('div', { className: 'f' }, h('span', { className: 'f-label' }, '相簿圖片'), gal.el), h('div', { className: 'f' }, h('span', { className: 'f-label' }, '計畫說明'), ed.el)),
        h('div', { className: 'side' }, field('分類', cat), h('div', { className: 'f' }, h('span', { className: 'f-label' }, '封面圖片'), card.el, h('small', {}, orig ? '顯示在實績列表，會裁成正方形。' : '沒有選的話，會用相簿的第一張。')),
          h('div', { className: 'f' }, h('span', { className: 'f-label' }, '地圖位置'), h('small', {}, '在地圖上點一下標示位置。'), mapEl, where, button('清除位置', function () { latlng = null; dirty = true; place(); }, 'link')),
          orig ? button('刪除這筆實績', function () {
            if (!confirm('確定要刪除「' + orig.title + '」嗎？')) return;
            save('刪除實績：' + orig.title, function (d) { d.projects.splice(find(d.projects, orig, function (x) { return x.id === orig.id; }), 1); }, '#/projects', '已刪除，網站更新中');
          }, 'danger') : null)),
        bar(orig ? '更新' : '發布', '#/projects')));
    if (window.L) {
      map = window.L.map(mapEl).setView(latlng || [23.75, 120.95], latlng ? 14 : 7);
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Tiles &copy; Esri' }).addTo(map);
      map.on('click', function (e) { latlng = [e.latlng.lat, e.latlng.lng]; dirty = true; place(); });
    }
    place();
  }

  // ---------------------------------------------------------------- team
  function teamList() {
    page('團隊成員', [button('＋ 新增成員', function () { go('#/team/new'); }, 'main')],
      h('div', {}, h('p', { className: 'hint' }, '排列順序與「關於衍古」頁相同。'), h('ul', { className: 'rows' }, data.team.map(function (m, i) {
        function shift(step) {
          save('調整團隊成員順序', function (d) {
            if (d.team.length !== data.team.length || d.team[i].name !== m.name) throw new Error('名單已變動，請重新整理頁面。');
            move(d.team, i, step);
          }, '#/team', '順序已更新');
        }
        return h('li', {}, h('span', { className: 'row-img' }, thumb(m.photo)), h('a', { href: '#/team/' + i }, m.name), h('span', { className: 'muted' }, m.title),
          h('span', { className: 'row-a' }, h('button', { type: 'button', className: 'b mini', disabled: i === 0, 'aria-label': '上移', onclick: function () { shift(-1); } }, '↑'),
            h('button', { type: 'button', className: 'b mini', disabled: i === data.team.length - 1, 'aria-label': '下移', onclick: function () { shift(1); } }, '↓')));
      }))));
  }
  function teamForm(id) {
    var orig = id === 'new' ? null : data.team[+id];
    if (id !== 'new' && !orig) { page('找不到這位成員', [], h('p', {}, h('a', { href: '#/team' }, '回到列表'))); return; }
    var m = orig ? copy(orig) : { name: '', title: '', photo: null, photo_large: null, bio_html: '<p><strong>主要學歷</strong><br>◆</p><p><strong>現職</strong><br>◆</p>' };
    var name = input(m.name, { required: true, maxLength: 40 }), title = input(m.title, { required: true, maxLength: 60 });
    var ed = window.Editor.create(m.bio_html), pics = h('div', { className: 'pick' });
    function render() {
      pics.replaceChildren(h('div', { className: 'pick-img' }, thumb(m.photo)), h('div', { className: 'pick-img' }, thumb(m.photo_large)),
        h('div', {}, button(m.photo ? '更換照片' : '選擇照片', function () {
          M.pick('image/*').then(function (f) { if (f[0]) return M.addPortrait(f[0]).then(function (p) { m.photo = p[0]; m.photo_large = p[1]; dirty = true; render(); }); })
            .catch(function (e) { toast(e.message, true); });
        })));
    }
    render();
    function same(x) { return x.name === orig.name && x.photo === orig.photo; }
    page(orig ? '編輯成員' : '新增成員', [], form(function () {
      if (!name.value.trim() || !title.value.trim()) { toast('請填寫姓名和職稱。', true); return; }
      if (!m.photo) { toast('請選擇照片。', true); return; }
      var next = Object.assign({}, m, { name: name.value.trim(), title: title.value.trim(), bio_html: ed.value() });
      save('更新團隊成員', function (d) { if (orig) d.team[find(d.team, orig, same)] = next; else d.team.push(next); }, '#/team', '已發布，網站更新中');
    }, h('div', { className: 'cols' },
      h('div', {}, field('姓名', name), field('職稱', title), h('div', { className: 'f' }, h('span', { className: 'f-label' }, '學經歷'), ed.el)),
      h('div', { className: 'side' }, h('div', { className: 'f' }, h('span', { className: 'f-label' }, '照片'), pics, h('small', {}, '上傳一張彩色照片即可，會自動裁成正方形並產生列表用的黑白照。')),
        orig ? button('移除這位成員', function () {
          if (!confirm('確定要移除「' + orig.name + '」嗎？照片也會一併從網站刪除。')) return;
          save('更新團隊成員', function (d) { d.team.splice(find(d.team, orig, same), 1); }, '#/team', '已移除，網站更新中');
        }, 'danger') : null)), bar(orig ? '更新' : '發布', '#/team')));
  }

  // ---------------------------------------------------------------- site info
  function siteForm() {
    var orig = data.site, s = copy(orig), get = [];
    function bind(obj, key, label, control, hint, required) {
      control.required = !!required;
      get.push(function () {
        var v = control.value.trim();
        if (required && !v) { control.focus(); throw new Error('「' + label + '」不能空白。'); }
        if (v || obj[key] !== undefined) obj[key] = v;
      });
      return field(label, control, hint);
    }
    function lines(obj, key, label, rows, hint) {
      var c = area(obj[key].join('\n'), rows);
      get.push(function () { obj[key] = c.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); if (!obj[key].length) { c.focus(); throw new Error('「' + label + '」不能空白。'); } });
      return field(label, c, hint);
    }
    var services = h('div', {});
    var rows = s.services.map(function (x) { return { name: input(x.name), items: area(x.items.join('\n'), 4) }; });
    function renderServices() {
      services.replaceChildren.apply(services, rows.map(function (r, i) {
        return h('div', { className: 'card' }, field('服務名稱', r.name), field('項目（一行一項）', r.items), h('div', {},
          button('↑', function () { move(rows, i, -1); dirty = true; renderServices(); }, 'mini'), button('↓', function () { move(rows, i, 1); dirty = true; renderServices(); }, 'mini'),
          button('刪除', function () { rows.splice(i, 1); dirty = true; renderServices(); }, 'mini')));
      }).concat(button('＋ 新增服務', function () { rows.push({ name: input(''), items: area('', 4) }); dirty = true; renderServices(); }, 'add')));
    }
    renderServices();
    page('公司資訊', [], form(function () {
      try {
        get.forEach(function (f) { f(); });
        if (s.about.vision.length !== 2) throw new Error('「願景」請維持兩行。');
        s.services = rows.map(function (r) { return { name: r.name.value.trim(), items: r.items.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean) }; });
        if (!s.services.length || s.services.some(function (x) { return !x.name || !x.items.length; })) throw new Error('每個服務都要有名稱和至少一個項目。');
        s.offices.forEach(function (o) { if (!/^0[\d\-]+$/.test(o.phone)) throw new Error(o.label + '的電話格式不正確，例：03-6577515。'); });
        if (!/^https?:\/\//.test(s.recruit_url)) throw new Error('徵才連結請以 https:// 開頭。');
      } catch (e) { toast(e.message, true); return; }
      save('更新公司資訊', function (d) {
        if (JSON.stringify(d.site) !== JSON.stringify(orig)) throw new Error('公司資訊剛被其他人修改過，請重新整理頁面後再編輯。');
        d.site = s;
      }, '#/site', '已發布，網站更新中');
    },
      h('h2', {}, '聯絡資訊'),
      h('div', { className: 'grid3' }, s.offices.map(function (o) {
        return h('div', { className: 'card' }, h('h3', {}, o.label), bind(o, 'address', '地址', input(o.address), null, true), bind(o, 'phone', '電話', input(o.phone), null, true), bind(o, 'fax', '傳真', input(o.fax)));
      })),
      bind(s, 'email', '公司 Email', input(s.email, { type: 'email' }), null, true), bind(s, 'recruit_url', '徵才連結（加入我們）', input(s.recruit_url), null, true),
      h('h2', {}, '關於衍古'),
      bind(s.about, 'heading', '標語', input(s.about.heading), null, true), lines(s.about, 'paragraphs', '公司介紹', 9, '一行是一段。'),
      lines(s.about, 'identity_paragraphs', '企業識別', 6, '一行是一段。'), lines(s.about, 'vision', '願景', 3, '共兩行。'),
      h('h2', {}, '服務項目'), services,
      h('h2', {}, '搜尋引擎'), bind(s, 'description', '網站簡介', area(s.description, 3), '顯示在 Google 搜尋結果。', true),
      bar('更新', '#/site')));
  }

  // ---------------------------------------------------------------- shell
  function leave() { return !dirty || confirm('您有尚未儲存的修改，確定要離開嗎？'); }
  var NAV = [['posts', '最新消息'], ['projects', '相關實績'], ['team', '團隊成員'], ['site', '公司資訊']];
  var current = '';
  function route() {
    if (!data) return;
    if (location.hash !== current && !leave()) { history.replaceState(null, '', current || '#/posts'); return; }
    dirty = false; current = location.hash;
    var p = location.hash.replace(/^#\/?/, '').split('/'), k = p[0] || 'posts', id = p[1];
    document.querySelectorAll('.nav a').forEach(function (a) { if (a.getAttribute('href') === '#/' + k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var screens = { posts: [postList, postForm], projects: [projectList, projectForm], team: [teamList, teamForm], site: [siteForm, siteForm] };
    (screens[k] || screens.posts)[id ? 1 : 0](id);
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', function (e) { if (dirty || busy) { e.preventDefault(); e.returnValue = ''; } });

  function shell() {
    app.replaceChildren(h('div', { className: 'shell' },
      h('aside', { className: 'nav' }, h('div', { className: 'logo' }, '衍古開發', h('small', {}, '網站後台')),
        h('nav', { 'aria-label': '後台選單' }, NAV.map(function (n) { return h('a', { href: '#/' + n[0] }, n[1]); })),
        h('div', { className: 'nav-b' }, h('a', { href: '../', target: '_blank', rel: 'noopener' }, '開啟網站'), button('登出', function () { if (leave()) logout(); }, 'link'))),
      h('div', { className: 'body' }, h('div', { id: 'status', className: 'status' }), h('main', { id: 'main' }))));
    route();
  }
  function logout() { dirty = false; data = null; S.logout(); localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); loginScreen(); }
  function enter(key, remember) {
    return S.login(key).then(S.load).then(function (d) {
      data = d;
      (remember ? localStorage : sessionStorage).setItem(KEY, key.trim());
      shell();
    });
  }
  function loginScreen(msg) {
    var key = input('', { type: 'password', required: true, autocomplete: 'current-password', placeholder: 'github_pat_…' });
    var keep = h('input', { type: 'checkbox' }), err = h('p', { className: 'err', role: 'alert' }, msg || ''), go = h('button', { type: 'submit', className: 'b main' }, '登入');
    app.replaceChildren(h('form', { className: 'login', onsubmit: function (e) {
      e.preventDefault(); err.textContent = ''; go.disabled = true; go.textContent = '登入中…';
      enter(key.value, keep.checked).catch(function (x) { err.textContent = x.message; go.disabled = false; go.textContent = '登入'; });
    } }, h('h1', {}, '衍古開發 網站後台'), field('登入金鑰', key), h('label', { className: 'chk' }, keep, '在這台電腦記住我（公用電腦請勿勾選）'), err, go,
      h('details', {}, h('summary', {}, '如何取得登入金鑰？'), h('ol', {},
        h('li', {}, '用 ykupicai 帳號登入 GitHub，開啟 ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, '建立金鑰頁面'), '。'),
        h('li', {}, 'Token name 填使用者，例如「網站後台－王小明」，Expiration 選擇期限。'),
        h('li', {}, 'Repository access 選 Only select repositories，勾選 ykupiclab-website。'),
        h('li', {}, 'Permissions 加入 Contents，權限設為 Read and write。'),
        h('li', {}, '按 Generate token，複製 github_pat_ 開頭的金鑰貼到上方。')), h('p', {}, '金鑰等同密碼，請勿寄給他人或貼在公開的地方。每人各用一把，離職時在 GitHub 刪除該金鑰即可停權。'))));
    key.focus();
  }

  if (location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    app.replaceChildren(h('div', { className: 'login' }, h('h1', {}, '請改用安全連線'), h('p', {}, '為了保護登入金鑰，後台只能透過 https 使用。'), h('a', { className: 'b main', href: location.href.replace(/^http:/, 'https:') }, '改用 https 開啟')));
    return;
  }
  var saved = localStorage.getItem(KEY) || sessionStorage.getItem(KEY);
  if (!saved) loginScreen();
  else {
    app.replaceChildren(h('p', { className: 'login' }, '載入中…'));
    enter(saved, !!localStorage.getItem(KEY)).catch(function (e) { if (e.status === 401) { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } loginScreen(e.message); });
  }
})();
