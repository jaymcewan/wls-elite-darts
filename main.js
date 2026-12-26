import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const configured = Boolean(url && key && !key.includes('paste_your'));
const supabase = configured ? createClient(url, key) : null;

const state = {
  tab: 'home', divisions: [], players: [], fixtures: [], settings: {},
  user: null, isAdmin: false, loading: true, error: '', notice: '',
  filterDivision: 'all', search: '',
};
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = (v, d = null) => { const n = Number(v); return v === '' || v == null || Number.isNaN(n) ? d : n; };
const setting = (k, d = '') => state.settings[k] ?? d;
const playerName = id => state.players.find(p => p.id === id)?.name || 'Unknown player';
const divisionName = id => state.divisions.find(d => d.id === id)?.name || 'No division';

async function load() {
  state.loading = true; render();
  if (!configured) { state.loading = false; state.error = 'Site not connected yet: add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Cloudflare, then redeploy.'; render(); return; }
  const [div, pla, fix, set, sess] = await Promise.all([
    supabase.from('divisions').select('*').order('sort_order').order('name'),
    supabase.from('players').select('*').order('name'),
    supabase.from('fixtures').select('*').order('created_at'),
    supabase.from('settings').select('*'),
    supabase.auth.getSession(),
  ]);
  const err = div.error || pla.error || fix.error || set.error;
  if (err) state.error = `Could not load league data: ${err.message}. Have you run supabase/schema.sql in Supabase?`;
  else {
    state.error = '';
    state.divisions = div.data || []; state.players = pla.data || []; state.fixtures = fix.data || [];
    state.settings = Object.fromEntries((set.data || []).map(r => [r.key, r.value]));
  }
  state.user = sess.data?.session?.user || null;
  state.isAdmin = false;
  if (state.user) {
    const { data } = await supabase.from('admins').select('user_id').eq('user_id', state.user.id).maybeSingle();
    state.isAdmin = Boolean(data);
  }
  state.loading = false; render();
}

function tableFor(divisionId) {
  const pw = num(setting('points_win', '2'), 2), pd = num(setting('points_draw', '1'), 1);
  const rows = new Map(state.players.filter(p => p.division_id === divisionId).map(p => [p.id,
    { player: p, p: 0, w: 0, d: 0, l: 0, lf: 0, la: 0, pts: 0, form: [] }]));
  const played = state.fixtures.filter(f => f.division_id === divisionId && f.played && f.home_legs != null && f.away_legs != null)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  for (const f of played) {
    const h = rows.get(f.home_player_id), a = rows.get(f.away_player_id);
    if (!h || !a) continue;
    h.p++; a.p++; h.lf += f.home_legs; h.la += f.away_legs; a.lf += f.away_legs; a.la += f.home_legs;
    if (f.home_legs > f.away_legs) { h.w++; a.l++; h.pts += pw; h.form.push('W'); a.form.push('L'); }
    else if (f.home_legs < f.away_legs) { a.w++; h.l++; a.pts += pw; a.form.push('W'); h.form.push('L'); }
    else { h.d++; a.d++; h.pts += pd; a.pts += pd; h.form.push('D'); a.form.push('D'); }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || (y.lf - y.la) - (x.lf - x.la) || y.lf - x.lf || x.player.name.localeCompare(y.player.name));
}

function tableHtml(d) {
  const rows = tableFor(d.id);
  if (!rows.length) return `<div class="card"><h3>${esc(d.name)}</h3><p class="muted">No players in this division yet.</p></div>`;
  return `<div class="card"><h3>${esc(d.name)} ${d.min_avg != null || d.max_avg != null ? `<span class="pill">${esc(d.min_avg ?? '0')}–${esc(d.max_avg ?? '∞')} avg</span>` : ''}</h3>
  <table><thead><tr><th>#</th><th>Player</th><th>Avg</th><th>P</th><th>W</th><th>D</th><th>L</th><th>LF</th><th>LA</th><th>+/-</th><th>Pts</th><th>Form</th></tr></thead>
  <tbody>${rows.map((r, i) => `<tr class="${i === 0 && r.p ? 'leader' : ''}"><td>${i + 1}</td><td>${esc(r.player.name)}</td><td>${esc(r.player.average ?? '—')}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.lf}</td><td>${r.la}</td><td>${r.lf - r.la}</td><td><strong>${r.pts}</strong></td><td>${esc(r.form.slice(-5).join(' ') || '—')}</td></tr>`).join('')}</tbody></table></div>`;
}

function fixtureHtml(f, admin = false) {
  return `<div class="fixture"><div><strong>${esc(playerName(f.home_player_id))}</strong> v <strong>${esc(playerName(f.away_player_id))}</strong>
    <div class="muted">${esc(divisionName(f.division_id))}${f.round_label ? ' · ' + esc(f.round_label) : ''}${f.notes ? ' · ' + esc(f.notes) : ''}</div></div>
    <div class="score">${f.played ? `${esc(f.home_legs)} – ${esc(f.away_legs)}` : 'v'}</div>
    ${admin ? `<button class="btn small" data-action="edit-fixture" data-id="${f.id}">Result / Edit</button>
               <button class="btn small danger" data-action="delete-fixture" data-id="${f.id}">Delete</button>` : ''}
  </div>`;
}

function homeHtml() {
  const played = state.fixtures.filter(f => f.played);
  const latest = [...played].slice(-8).reverse();
  return `<div class="grid">
    <div class="card"><h3>${esc(setting('season_name', 'Current season'))}</h3><p>${esc(setting('league_info'))}</p>
    ${setting('deadline') ? `<p><strong>All league games by:</strong> ${esc(setting('deadline'))}</p>` : ''}</div>
    <div class="card"><h3>Season progress</h3><p><strong>${played.length}</strong> of <strong>${state.fixtures.length}</strong> fixtures played</p>
    <p class="muted">${state.players.length} players · ${state.divisions.length} divisions · Camera needed</p></div></div>
    <h2>Division leaders</h2><div class="grid">${state.divisions.map(d => { const t = tableFor(d.id)[0];
      return `<div class="card"><h3>${esc(d.name)}</h3><p>${t ? `<strong>${esc(t.player.name)}</strong> — ${t.pts} pts` : 'No players yet'}</p></div>`; }).join('') || '<div class="card">No divisions yet. Admin: add divisions and players to get started.</div>'}</div>
    <h2>Latest results</h2><div class="card">${latest.map(f => fixtureHtml(f)).join('') || '<p class="muted">No results yet.</p>'}</div>`;
}

function fixturesHtml(admin = false) {
  const list = state.fixtures.filter(f => state.filterDivision === 'all' || f.division_id === state.filterDivision);
  return `<div class="card"><label>Division</label><select id="filter-division">
    <option value="all">All divisions</option>
    ${state.divisions.map(d => `<option value="${d.id}" ${state.filterDivision === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
    <div class="card"><h3>Fixtures & results</h3>${list.map(f => fixtureHtml(f, admin)).join('') || '<p class="muted">No fixtures yet.</p>'}</div>`;
}

function playersHtml() {
  const q = state.search.toLowerCase();
  const list = state.players.filter(p => p.name.toLowerCase().includes(q));
  return `<div class="card"><label>Search players</label><input id="player-search" value="${esc(state.search)}" placeholder="Type a name…"></div>
  <div class="card"><table><thead><tr><th>Player</th><th>Average</th><th>Division</th></tr></thead>
  <tbody>${list.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.average ?? '—')}</td><td>${esc(divisionName(p.division_id))}</td></tr>`).join('')}</tbody></table>
  ${list.length ? '' : '<p class="muted">No players found.</p>'}</div>`;
}

const divisionOptions = (sel = '') => `<option value="">No division</option>` + state.divisions.map(d =>
  `<option value="${d.id}" ${sel === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
const playerOptions = (sel = '') => state.players.map(p =>
  `<option value="${p.id}" ${sel === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');

function adminHtml() {
  if (!configured) return `<div class="card"><h3>Admin</h3><p>Connect Supabase first (see README).</p></div>`;
  if (!state.user) return `<div class="card"><h3>Admin login</h3>
    <form id="login-form"><label>Email</label><input name="email" type="email" required autocomplete="email">
    <label>Password</label><input name="password" type="password" required autocomplete="current-password">
    <button class="btn primary">Log in</button></form>
    <p class="muted">Admin accounts are created by Jay in Supabase. Players do not need an account.</p></div>`;
  if (!state.isAdmin) return `<div class="card"><h3>Logged in as ${esc(state.user.email)}</h3>
    <p>This account is not in the admins table yet, so it cannot make changes. Jay: run the admin insert SQL in README step 5 for this email.</p>
    <button class="btn" data-action="logout">Log out</button></div>`;

  return `
  <div class="card"><div class="row"><div><h3>Admin — ${esc(state.user.email)}</h3><p class="muted">Changes save to Supabase and show for everyone on refresh.</p></div>
    <button class="btn" data-action="logout">Log out</button>
    <button class="btn" data-action="export">Export CSV</button></div></div>

  <div class="card"><h3>Season settings</h3><form id="settings-form"><div class="row">
    <div><label>Season name</label><input name="season_name" value="${esc(setting('season_name'))}"></div>
    <div><label>All games by (text/date)</label><input name="deadline" value="${esc(setting('deadline'))}" placeholder="e.g. 4 weeks from start"></div>
    <div><label>Points for a win</label><input name="points_win" type="number" step="1" value="${esc(setting('points_win', '2'))}"></div>
    <div><label>Points for a draw</label><input name="points_draw" type="number" step="1" value="${esc(setting('points_draw', '1'))}"></div></div>
    <label>League info shown on Home</label><textarea name="league_info" rows="3">${esc(setting('league_info'))}</textarea>
    <button class="btn primary">Save settings</button></form></div>

  <div class="grid">
  <div class="card"><h3>Add division</h3><form id="division-form">
    <label>Name</label><input name="name" required placeholder="e.g. Division 1">
    <div class="row"><div><label>Min average</label><input name="min_avg" type="number" step="0.01"></div>
    <div><label>Max average</label><input name="max_avg" type="number" step="0.01"></div>
    <div><label>Order</label><input name="sort_order" type="number" value="0"></div></div>
    <button class="btn primary">Add division</button></form>
    ${state.divisions.map(d => `<div class="fixture"><span>${esc(d.name)}</span><button class="btn small danger" data-action="delete-division" data-id="${d.id}">Delete</button></div>`).join('')}</div>

  <div class="card"><h3>Add player</h3><form id="player-form">
    <label>Name</label><input name="name" required>
    <label>Average</label><input name="average" type="number" step="0.01">
    <label>Division</label><select name="division_id">${divisionOptions()}</select>
    <button class="btn primary">Add player</button></form></div>
  </div>

  <div class="card"><h3>Bulk import players</h3>
    <p class="muted">One per line: <code>Name, 45.2</code> or just <code>Name</code>. They go into the division you pick.</p>
    <form id="bulk-form"><label>Division</label><select name="division_id">${divisionOptions()}</select>
    <textarea name="text" rows="8" placeholder="Jay McEwan, 44.5&#10;Player Two, 52"></textarea>
    <button class="btn primary">Import players</button></form></div>

  <div class="card"><h3>Players (${state.players.length})</h3>
    ${state.players.map(p => `<form class="fixture player-edit" data-id="${p.id}">
      <input name="name" value="${esc(p.name)}" aria-label="Name">
      <input name="average" type="number" step="0.01" value="${esc(p.average ?? '')}" aria-label="Average" style="max-width:110px">
      <select name="division_id" style="max-width:190px">${divisionOptions(p.division_id || '')}</select>
      <button class="btn small primary">Save</button>
      <button type="button" class="btn small danger" data-action="delete-player" data-id="${p.id}">Delete</button></form>`).join('') || '<p class="muted">No players yet.</p>'}</div>

  <div class="card"><h3>Generate fixtures</h3>
    <p class="muted">Round-robin: everyone in the division plays everyone else. Safe to re-run — existing pairings are skipped. No set dates.</p>
    <form id="generate-form"><div class="row"><div><label>Division</label><select name="division_id" required>${divisionOptions()}</select></div>
    <div><label>Home & away (play twice)?</label><select name="twice"><option value="no">No — once</option><option value="yes">Yes — twice</option></select></div>
    <button class="btn primary">Generate fixtures</button></div></form></div>

  <div class="card"><h3>Add one fixture</h3><form id="fixture-form"><div class="row">
    <div><label>Division</label><select name="division_id">${divisionOptions()}</select></div>
    <div><label>Home player</label><select name="home_player_id" required>${playerOptions()}</select></div>
    <div><label>Away player</label><select name="away_player_id" required>${playerOptions()}</select></div>
    <div><label>Round label (optional)</label><input name="round_label" placeholder="e.g. Week 1"></div>
    <button class="btn primary">Add fixture</button></div></form></div>

  <div id="fixture-editor"></div>
  ${fixturesHtml(true)}`;
}

function render() {
  const tabs = [['home', 'Home'], ['tables', 'Tables'], ['fixtures', 'Fixtures'], ['players', 'Players'], ['admin', 'Admin']];
  let body = '';
  if (state.loading) body = '<div class="card">Loading league…</div>';
  else if (state.tab === 'home') body = homeHtml();
  else if (state.tab === 'tables') body = state.divisions.map(tableHtml).join('') || '<div class="card">No divisions yet.</div>';
  else if (state.tab === 'fixtures') body = fixturesHtml(false);
  else if (state.tab === 'players') body = playersHtml();
  else body = adminHtml();

  $('#app').innerHTML = `<div class="wrap">
    <header class="hero"><img src="/logo.jpg" alt="WLS Elite logo">
      <h1>WLS ELITE</h1><p class="sub">Online darts league · Average-based divisions · No set dates · 4 weeks to play league games · Camera needed</p></header>
    <nav>${tabs.map(([id, label]) => `<button data-tab="${id}" class="${state.tab === id ? 'active' : ''}">${label}</button>`).join('')}</nav>
    ${state.error ? `<div class="msg error">${esc(state.error)}</div>` : ''}
    ${state.notice ? `<div class="msg ok">${esc(state.notice)}</div>` : ''}
    ${body}
    <footer>WLS Elite 👑 · All averages welcome — send Jay a PM with your average to join.</footer></div>`;
  bind();
}

async function run(fn, okMsg) {
  state.notice = ''; state.error = '';
  try { const { error } = await fn(); if (error) throw error; state.notice = okMsg; await load(); }
  catch (e) { state.error = e.message || String(e); render(); }
}
const formObj = form => Object.fromEntries(new FormData(form).entries());

function downloadCsv(name, rows) {
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}

function bind() {
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; state.notice = ''; render(); });
  const fd = $('#filter-division'); if (fd) fd.onchange = () => { state.filterDivision = fd.value; render(); };
  const ps = $('#player-search'); if (ps) ps.oninput = () => { state.search = ps.value; const v = ps.value; render(); const n = $('#player-search'); n.focus(); n.setSelectionRange(v.length, v.length); };

  const login = $('#login-form');
  if (login) login.onsubmit = async e => { e.preventDefault(); const f = formObj(login);
    const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
    if (error) { state.error = error.message; render(); } else { state.notice = 'Logged in.'; await load(); } };

  const settings = $('#settings-form');
  if (settings) settings.onsubmit = e => { e.preventDefault(); const f = formObj(settings);
    run(() => supabase.from('settings').upsert(Object.entries(f).map(([key, value]) => ({ key, value }))), 'Settings saved.'); };

  const div = $('#division-form');
  if (div) div.onsubmit = e => { e.preventDefault(); const f = formObj(div);
    run(() => supabase.from('divisions').insert({ name: f.name.trim(), min_avg: num(f.min_avg), max_avg: num(f.max_avg), sort_order: num(f.sort_order, 0) }), 'Division added.'); };

  const pla = $('#player-form');
  if (pla) pla.onsubmit = e => { e.preventDefault(); const f = formObj(pla);
    run(() => supabase.from('players').insert({ name: f.name.trim(), average: num(f.average), division_id: f.division_id || null }), 'Player added.'); };

  const bulk = $('#bulk-form');
  if (bulk) bulk.onsubmit = e => { e.preventDefault(); const f = formObj(bulk);
    const rows = f.text.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const m = line.match(/^(.*?)[,\s]+(\d+(?:\.\d+)?)\s*$/);
      return m ? { name: m[1].replace(/,$/, '').trim(), average: Number(m[2]), division_id: f.division_id || null }
               : { name: line, average: null, division_id: f.division_id || null };
    }).filter(r => r.name);
    if (!rows.length) { state.error = 'No players to import.'; render(); return; }
    run(() => supabase.from('players').insert(rows), `${rows.length} players imported.`); };

  document.querySelectorAll('.player-edit').forEach(form => form.onsubmit = e => { e.preventDefault(); const f = formObj(form);
    run(() => supabase.from('players').update({ name: f.name.trim(), average: num(f.average), division_id: f.division_id || null }).eq('id', form.dataset.id), 'Player saved.'); });

  const gen = $('#generate-form');
  if (gen) gen.onsubmit = async e => { e.preventDefault(); const f = formObj(gen);
    const players = state.players.filter(p => p.division_id === f.division_id);
    if (players.length < 2) { state.error = 'Add at least 2 players to that division first.'; render(); return; }
    const existing = new Set(state.fixtures.filter(x => x.division_id === f.division_id).map(x => `${x.home_player_id}|${x.away_player_id}`));
    const rows = [];
    for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
      const pairs = f.twice === 'yes' ? [[players[i], players[j]], [players[j], players[i]]] : [[players[i], players[j]]];
      for (const [h, a] of pairs) if (!existing.has(`${h.id}|${a.id}`))
        rows.push({ division_id: f.division_id, home_player_id: h.id, away_player_id: a.id });
    }
    if (!rows.length) { state.notice = 'All those fixtures already exist — nothing added.'; render(); return; }
    run(() => supabase.from('fixtures').insert(rows), `${rows.length} fixtures generated.`); };

  const fix = $('#fixture-form');
  if (fix) fix.onsubmit = e => { e.preventDefault(); const f = formObj(fix);
    if (f.home_player_id === f.away_player_id) { state.error = 'Home and away player must be different.'; render(); return; }
    run(() => supabase.from('fixtures').insert({ division_id: f.division_id || null, home_player_id: f.home_player_id,
      away_player_id: f.away_player_id, round_label: f.round_label || null }), 'Fixture added.'); };

  document.querySelectorAll('[data-action]').forEach(btn => btn.onclick = async () => {
    const { action, id } = btn.dataset;
    if (action === 'logout') { await supabase.auth.signOut(); state.notice = 'Logged out.'; await load(); }
    if (action === 'export') {
      downloadCsv('wls-players.csv', [['Name', 'Average', 'Division'], ...state.players.map(p => [p.name, p.average ?? '', divisionName(p.division_id)])]);
      downloadCsv('wls-fixtures.csv', [['Division', 'Home', 'Away', 'Home legs', 'Away legs', 'Played'],
        ...state.fixtures.map(f => [divisionName(f.division_id), playerName(f.home_player_id), playerName(f.away_player_id), f.home_legs ?? '', f.away_legs ?? '', f.played])]);
      state.notice = 'CSV files downloaded — keep them as a backup.'; render();
    }
    const del = (table, label) => { if (confirm(`Delete this ${label}? This cannot be undone.`))
      run(() => supabase.from(table).delete().eq('id', id), `${label} deleted.`); };
    if (action === 'delete-division') del('divisions', 'division');
    if (action === 'delete-player') del('players', 'player');
    if (action === 'delete-fixture') del('fixtures', 'fixture');
    if (action === 'edit-fixture') {
      const f = state.fixtures.find(x => x.id === id); if (!f) return;
      $('#fixture-editor').innerHTML = `<div class="card"><h3>Result: ${esc(playerName(f.home_player_id))} v ${esc(playerName(f.away_player_id))}</h3>
        <form id="result-form"><div class="row">
        <div><label>${esc(playerName(f.home_player_id))} legs</label><input name="home_legs" type="number" min="0" value="${esc(f.home_legs ?? '')}"></div>
        <div><label>${esc(playerName(f.away_player_id))} legs</label><input name="away_legs" type="number" min="0" value="${esc(f.away_legs ?? '')}"></div>
        <div><label>Played?</label><select name="played"><option value="yes" ${f.played ? 'selected' : ''}>Yes — result counts</option><option value="no" ${!f.played ? 'selected' : ''}>No — not played yet</option></select></div>
        <div><label>Round label</label><input name="round_label" value="${esc(f.round_label ?? '')}"></div>
        <button class="btn primary">Save result</button></div></form></div>`;
      $('#fixture-editor').scrollIntoView({ behavior: 'smooth' });
      $('#result-form').onsubmit = e => { e.preventDefault(); const v = formObj(e.target);
        run(() => supabase.from('fixtures').update({ home_legs: num(v.home_legs), away_legs: num(v.away_legs),
          played: v.played === 'yes', round_label: v.round_label || null }).eq('id', id), 'Result saved — table updated for everyone.'); };
    }
  });
}

if (supabase) supabase.auth.onAuthStateChange(() => { /* load() refreshes admin status after login/logout */ });
load();
