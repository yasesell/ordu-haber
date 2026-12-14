// Web okuyucu: /haberler
import { collection, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore/lite';
import { $, CATEGORIES, db, DISTRICT_LIST, DISTRICTS, esc, fold, timeAgo } from './common.js';

const state = { tab: 'Tümü', ilce: localStorage.getItem('ilce') || '', search: '', items: [], last: null, done: false, sources: {} };
const PAGE = 30;

async function loadSources() {
  const snap = await getDocs(query(collection(db, 'sources'), where('active', '==', true)));
  for (const d of snap.docs) state.sources[d.id] = d.data();
}

function baseQuery() {
  const parts = [where('visible', '==', true)];
  if (state.ilce && state.tab !== 'Türkiye') parts.push(where('ilceler', 'array-contains', state.ilce));
  else parts.push(where('yerel', '==', state.tab !== 'Türkiye'));
  if (state.tab !== 'Tümü' && state.tab !== 'Türkiye') parts.push(where('category', '==', state.tab));
  parts.push(orderBy('publishedAt', 'desc'));
  return parts;
}

async function load(more = false) {
  const list = $('#list');
  if (!more) {
    state.items = [];
    state.last = null;
    state.done = false;
    list.innerHTML = '<p class="muted">Yükleniyor…</p>';
  }
  const parts = baseQuery();
  if (more && state.last) parts.push(startAfter(state.last));
  parts.push(limit(state.search ? 300 : PAGE));
  try {
    const snap = await getDocs(query(collection(db, 'articles'), ...parts));
    state.last = snap.docs[snap.docs.length - 1] ?? state.last;
    state.done = snap.docs.length < (state.search ? 300 : PAGE);
    let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (state.search) {
      const words = fold(state.search).split(/\s+/).filter(Boolean);
      rows = rows.filter((a) => words.every((w) => fold(`${a.title} ${a.summary ?? ''}`).includes(w)));
      state.done = true;
    }
    state.items.push(...rows);
    render();
  } catch (e) {
    list.innerHTML = `<p class="muted">Haberler yüklenemedi: ${esc(e.message)}</p>`;
  }
}

function render() {
  const list = $('#list');
  if (!state.items.length) {
    list.innerHTML = '<p class="muted">Bu seçimde haber yok.</p>';
    $('#more').hidden = true;
    return;
  }
  list.innerHTML = state.items
    .map((a) => {
      const s = state.sources[a.sourceId];
      return `<a class="item" href="/h/${esc(a.id)}">
        <div class="txt"><div class="meta"><img class="logo-s" src="/logos/${esc(a.sourceId)}.png" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'dot',style:'background:${esc(s?.color ?? '#888')}'}))">${esc(s?.name ?? a.sourceId)} · ${timeAgo(a.publishedAt)}${a.category && a.category !== 'Gündem' ? ` · <b>${esc(a.category)}</b>` : ''}</div>
        <h3>${esc(a.title)}</h3>${a.summary ? `<p>${esc(a.summary)}</p>` : ''}</div>
        ${a.imageUrl ? `<img loading="lazy" src="${esc(a.imageUrl)}" alt="" onerror="this.remove()">` : ''}</a>`;
    })
    .join('');
  $('#more').hidden = state.done;
}

function chips() {
  $('#tabs').innerHTML = ['Tümü', ...CATEGORIES, 'Türkiye']
    .map((c) => `<button class="chip${c === state.tab ? ' on' : ''}" data-tab="${esc(c)}">${esc(c)}</button>`)
    .join('');
  const sel = $('#ilce');
  sel.innerHTML = `<option value="">Tüm Ordu</option>${DISTRICT_LIST.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}`;
  sel.value = state.ilce;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) {
    state.tab = b.dataset.tab;
    chips();
    load();
  }
});
$('#ilce').addEventListener('change', (e) => {
  state.ilce = e.target.value;
  localStorage.setItem('ilce', state.ilce);
  $('#place').textContent = state.ilce ? DISTRICTS[state.ilce] : 'Ordu';
  load();
});
let t;
$('#q').addEventListener('input', (e) => {
  clearTimeout(t);
  t = setTimeout(() => {
    state.search = e.target.value.trim();
    load();
  }, 350);
});
$('#more').addEventListener('click', () => load(true));

chips();
$('#place').textContent = state.ilce ? DISTRICTS[state.ilce] : 'Ordu';
loadSources().finally(() => load());
