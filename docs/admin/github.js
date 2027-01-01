/* Storage layer: the repository is the database. Every save is one commit on main,
   and the "build-site" workflow turns it into the public pages. */
(function () {
  'use strict';
  var REPO = 'ykupicai/ykupiclab-website', BRANCH = 'main';
  var API = 'https://api.github.com/repos/' + REPO;
  var FILES = ['posts', 'projects', 'team', 'site'];
  var token = '';

  function ApiError(status, message) { this.status = status; this.message = message; }
  ApiError.prototype = Object.create(Error.prototype);

  function api(path, opt) {
    opt = opt || {};
    var headers = { Authorization: 'Bearer ' + token, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    return fetch(API + path, { method: opt.method || 'GET', headers: headers, cache: 'no-store', body: opt.body ? JSON.stringify(opt.body) : undefined })
      .catch(function () { throw new ApiError(0, '連不上 GitHub，請檢查網路後再試。'); })
      .then(function (r) {
        if (r.ok) return opt.raw ? r.text() : r.json();
        return r.json().catch(function () { return {}; }).then(function (j) {
          var m = r.status === 401 ? '金鑰無效或已過期，請重新登入。'
            : r.status === 403 || r.status === 404 ? '這把金鑰沒有編輯網站的權限。'
            : 'GitHub 回應錯誤（' + r.status + '）：' + (j.message || '');
          throw new ApiError(r.status, m);
        });
      });
  }

  function login(t) {
    token = t.trim();
    // An unreferenced blob changes nothing, but creating one proves the key can write.
    return api('/git/blobs', { method: 'POST', body: { content: 'login-check', encoding: 'utf-8' } });
  }

  function head() { return api('/git/ref/heads/' + BRANCH).then(function (r) { return r.object.sha; }); }

  function load(sha) {
    return Promise.all(FILES.map(function (f) {
      return api('/contents/src/content/' + f + '.json?ref=' + sha, { raw: true }).then(JSON.parse);
    })).then(function (list) {
      var d = {};
      FILES.forEach(function (f, i) { d[f] = list[i]; });
      return d;
    });
  }
  function loadLatest() { return head().then(load); }

  function serialise(v) { return JSON.stringify(v, null, 1); }
  function assetRefs(text) {
    var out = {};
    (text.match(/(?:images|files)\/[^"\\<>]+?\.(?:jpe?g|png|gif|webp|pdf)/gi) || []).forEach(function (m) { out[m] = 1; });
    return out;
  }
  function blob(content, encoding) {
    return api('/git/blobs', { method: 'POST', body: { content: content, encoding: encoding } }).then(function (r) { return r.sha; });
  }

  /* Re-reads the newest content, applies `change(data)` to it and commits, so two people
     editing different items never overwrite each other. Retries if main moved meanwhile.
     uploads: [{path: 'images/…', base64}] */
  function commit(message, change, uploads) {
    var uploaded = null;
    function attempt(n) {
      var sha, data, result, shas = {};
      return head().then(function (s) { sha = s; return Promise.all([load(s), api('/git/trees/' + s + '?recursive=1')]); })
        .then(function (r) {
          data = r[0];
          var exists = {};
          r[1].tree.forEach(function (e) { exists[e.path] = 1; });
          var before = {};
          FILES.forEach(function (f) { before[f] = serialise(data[f]); });
          result = change(data);
          var changed = FILES.filter(function (f) { return serialise(data[f]) !== before[f]; });
          if (!changed.length) return null;
          var after = FILES.map(function (f) { return serialise(data[f]); }).join('\n');
          var tree = [];
          // Files nothing refers to any more (a removed person's photo) leave the site too.
          Object.keys(assetRefs(FILES.map(function (f) { return before[f]; }).join('\n'))).forEach(function (p) {
            if (after.indexOf(p) < 0 && exists['docs/' + p]) tree.push({ path: 'docs/' + p, mode: '100644', type: 'blob', sha: null });
          });
          var used = (uploads || []).filter(function (u) { return after.indexOf(u.path) >= 0; });
          uploaded = uploaded || used.reduce(function (p, u) {
            return p.then(function (list) { return blob(u.base64, 'base64').then(function (s) { return list.concat({ path: 'docs/' + u.path, mode: '100644', type: 'blob', sha: s }); }); });
          }, Promise.resolve([]));
          return uploaded.then(function (list) {
            tree = tree.concat(list);
            return Promise.all(changed.map(function (f) {
              return blob(serialise(data[f]), 'utf-8').then(function (s) {
                shas[f] = s;
                tree.push({ path: 'src/content/' + f + '.json', mode: '100644', type: 'blob', sha: s });
              });
            }));
          }).then(function () { return api('/git/trees', { method: 'POST', body: { base_tree: sha, tree: tree } }); })
            .then(function (t) { return api('/git/commits', { method: 'POST', body: { message: message, tree: t.sha, parents: [sha] } }); })
            .then(function (c) { return api('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: { sha: c.sha, force: false } }); });
        })
        .then(function () { return { data: data, result: result, shas: shas }; })
        .catch(function (e) {
          if ((e.status === 422 || e.status === 409) && n < 4) return new Promise(function (ok) { setTimeout(ok, 600 * n); }).then(function () { return attempt(n + 1); });
          throw e;
        });
    }
    return attempt(1);
  }

  /* The build publishes the git hash of every content file, so "is my save online?" is a comparison. */
  function isLive(shas) {
    return fetch('../content.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (live) { return Object.keys(shas).every(function (f) { return live[f] === shas[f]; }); })
      .catch(function () { return false; });
  }

  window.Store = {
    login: login, load: loadLatest, commit: commit, isLive: isLive,
    logout: function () { token = ''; },
    rawUrl: function (p) { return 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/docs/' + encodeURI(p); }
  };
})();
