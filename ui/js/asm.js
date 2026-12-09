/* Active Sessions Manager UI. All server values are HTML-escaped. */
(function (root) {
    'use strict';

    var REFRESH_MS = 30000;
    var timer = null, data = null, selected = {}, notice = '';
    var el = function () { return document.getElementById('asm-app'); };

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function headers(json) {
        var h = { Accept: 'application/json' };
        if (json) h['Content-Type'] = 'application/json';
        try {
            var t = root.PluginHelper && root.PluginHelper.getCsrfToken && root.PluginHelper.getCsrfToken();
            if (t) h['X-XSRF-TOKEN'] = t;
        } catch (e) { /* no token */ }
        return h;
    }

    function call(method, path, body) {
        return fetch(root.ASM_REST_BASE + path, {
            method: method, credentials: 'same-origin', headers: headers(!!body),
            body: body ? JSON.stringify(body) : undefined
        }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        });
    }

    function ago(sec) {
        if (sec < 60) return sec + 's ago';
        if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
        return Math.floor(sec / 3600) + 'h ' + Math.floor(sec % 3600 / 60) + 'm ago';
    }

    function when(ms) { return new Date(ms).toLocaleString(); }

    function load() {
        call('GET', '/sessions').then(function (d) {
            data = d;
            // drop selections for sessions that no longer exist
            var live = {};
            d.sessions.forEach(function (s) { live[s.ref] = 1; });
            Object.keys(selected).forEach(function (k) { if (!live[k]) delete selected[k]; });
            render();
        }).catch(fail);
    }

    function render() {
        var rows = data.sessions.slice().sort(function (a, b) { return a.user.localeCompare(b.user); });
        var distinct = {};
        rows.forEach(function (s) { distinct[s.user] = 1; });
        var picked = Object.keys(selected);

        var body = rows.map(function (s) {
            return '<tr>' + (data.canTerminate ? '<td><input type="checkbox" data-ref="' + esc(s.ref) + '"'
                + (s.current ? ' disabled title="This is your own session"' : '')
                + (selected[s.ref] ? ' checked' : '') + '/></td>' : '')
                + '<td><b>' + esc(s.user) + '</b>' + (s.current ? '<span class="asm-badge">You</span>' : '') + '</td>'
                + '<td>' + esc(when(s.created)) + '</td>'
                + '<td>' + esc(ago(s.idleSeconds)) + '</td>'
                + '<td>' + (s.timeoutSeconds > 0 ? Math.round(s.timeoutSeconds / 60) + ' min' : 'never') + '</td>'
                + '<td>' + (s.current || !data.canTerminate ? '' : '<button class="asm-btn asm-btn-row" data-one="' + esc(s.ref) + '">Sign out</button>') + '</td></tr>';
        }).join('');

        el().innerHTML =
            '<div class="asm-head"><h1>Active Sessions</h1>'
            + '<button class="asm-btn asm-btn-primary" id="asm-refresh"><i class="fa fa-refresh"></i> Refresh</button></div>'
            + (notice ? '<div class="asm-msg">' + esc(notice) + '</div>' : '')
            + '<div class="asm-card asm-score">'
            + '<div><b>' + Object.keys(distinct).length + '</b><span>Users logged in</span></div>'
            + '<div><b>' + rows.length + '</b><span>Active sessions</span></div>'
            + '<div><b>' + data.anonymous + '</b><span>Not signed in (login page)</span></div></div>'
            + '<div class="asm-card"><div class="asm-tools"><span class="asm-grow">Auto-refreshes every 30 seconds</span>'
            + (data.canTerminate ? '<button class="asm-btn asm-btn-danger" id="asm-bulk"' + (picked.length ? '' : ' disabled') + '>'
            + 'Sign out selected (' + picked.length + ')</button>' : '<span>View only</span>') + '</div>'
            + '<table class="asm-table"><thead><tr>' + (data.canTerminate ? '<th><input type="checkbox" id="asm-all" title="Select all"/></th>' : '')
            + '<th>User</th><th>Signed in</th><th>Last activity</th><th>Timeout</th><th></th></tr></thead><tbody>'
            + (body || '<tr><td colspan="6">No signed-in users.</td></tr>') + '</tbody></table></div>';
        notice = '';

        document.getElementById('asm-refresh').onclick = load;
        if (data.canTerminate) document.getElementById('asm-all').onchange = function (e) {
            rows.forEach(function (s) { if (!s.current) { if (e.target.checked) selected[s.ref] = 1; else delete selected[s.ref]; } });
            render();
        };
        Array.prototype.forEach.call(el().querySelectorAll('input[data-ref]'), function (c) {
            c.onchange = function () {
                if (c.checked) selected[c.getAttribute('data-ref')] = 1; else delete selected[c.getAttribute('data-ref')];
                render();
            };
        });
        Array.prototype.forEach.call(el().querySelectorAll('button[data-one]'), function (b) {
            b.onclick = function () { confirmSignOut([b.getAttribute('data-one')]); };
        });
        if (data.canTerminate) document.getElementById('asm-bulk').onclick = function () { confirmSignOut(Object.keys(selected)); };
    }

    function confirmSignOut(refs) {
        var names = data.sessions.filter(function (s) { return refs.indexOf(s.ref) >= 0; })
            .map(function (s) { return s.user; });
        if (!names.length) return;
        clearInterval(timer); // do not refresh underneath the dialog
        var bg = document.createElement('div');
        bg.className = 'asm-modal-bg';
        bg.innerHTML = '<div class="asm-modal" role="dialog" aria-modal="true"><h2>Force sign out?</h2>'
            + '<div>' + names.length + ' session' + (names.length > 1 ? 's' : '') + ' will be terminated immediately. '
            + 'Users lose any unsaved work.</div><ul>'
            + names.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('')
            + '</ul><div class="asm-actions"><button class="asm-btn" id="asm-no">Cancel</button>'
            + '<button class="asm-btn asm-btn-danger" id="asm-yes">Sign out</button></div></div>';
        document.body.appendChild(bg);
        function close() { document.body.removeChild(bg); startTimer(); }
        document.getElementById('asm-no').onclick = close;
        document.getElementById('asm-yes').onclick = function () {
            document.getElementById('asm-yes').disabled = true;
            call('POST', '/terminate', { refs: refs }).then(function (r) {
                notice = r.ended + ' session' + (r.ended === 1 ? '' : 's') + ' signed out'
                    + (r.skipped ? ', ' + r.skipped + ' skipped' : '') + '.';
                selected = {};
                close();
                load();
            }).catch(function (e) { close(); fail(e); });
        };
    }

    function startTimer() { clearInterval(timer); timer = setInterval(load, REFRESH_MS); }

    function fail(e) {
        el().innerHTML = '<div class="asm-card asm-err">Could not load sessions: ' + esc(e.message) + '</div>';
    }

    root.ASM = { start: function () { load(); startTimer(); } };
}(window));
