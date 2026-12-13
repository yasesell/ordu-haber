// Masaüstü yönetim paneli: /panel
// Uygulamadaki panelle aynı sunucu fonksiyonlarını kullanır; yetki sunucuda denetlenir.
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore/lite';
import { auth, call } from './admin-api.js';
import { $, CATEGORIES, db, DISTRICT_LIST, DISTRICTS, errText, esc, fold, timeAgo } from './common.js';

const S = { user: null, role: null, view: 'ozet', sources: {}, articles: [], artLast: null, artFilter: 'all', artSearch: '' };
const isAdmin = () => S.role === 'admin';

const VIEWS = [
  { id: 'ozet', label: 'Özet' },
  { id: 'haberler', label: 'Haberler' },
  { id: 'ihbarlar', label: 'Okur ihbarları' },
  { id: 'kaynaklar', label: 'Kaynaklar', admin: true },
  { id: 'bildirim', label: 'Bildirim gönder', admin: true },
  { id: 'otomatik', label: 'Otomatik bildirim', admin: true },
  { id: 'gecmis', label: 'Bildirim geçmişi', admin: true },
  { id: 'hareketler', label: 'İşlem kaydı', admin: true },
  { id: 'yoneticiler', label: 'Yöneticiler', admin: true },
];

const main = () => $('#main');
const toast = (msg, bad = false) => {
  const t = $('#toast');
  t.textContent = msg;
  t.className = bad ? 'show bad' : 'show';
  setTimeout(() => (t.className = ''), 3500);
};
async function act(fn, ok) {
  try {
    await fn();
    if (ok) toast(ok);
    return true;
  } catch (e) {
    toast(errText(e) || 'İşlem yapılamadı', true);
    return false;
  }
}

// ---------------------------------------------------------------- oturum
onAuthStateChanged(auth, async (u) => {
  S.user = u;
  if (!u) return renderLogin();
  main().innerHTML = '<p class="muted">Yetki denetleniyor…</p>';
  try {
    const r = await call('claimAdmin');
    S.role = r.role ?? (r.isAdmin ? 'admin' : null);
  } catch {
    S.role = null;
  }
  if (!S.role) {
    main().innerHTML = `<div class="card"><h2>Yetkin yok</h2><p>${esc(u.email)} hesabının yönetim yetkisi yok. Bir yönetici seni ekleyebilir.</p><button class="btn" id="out">Çıkış yap</button></div>`;
    $('#out').onclick = () => signOut(auth);
    $('#nav').innerHTML = '';
    return;
  }
  const snap = await getDocs(collection(db, 'sources'));
  S.sources = Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  renderNav();
  go(location.hash.slice(1) || 'ozet');
});

function renderLogin() {
  $('#nav').innerHTML = '';
  $('#who').textContent = '';
  main().innerHTML = `<div class="card center"><h2>Ordu Haber yönetim paneli</h2><p>Yönetici ya da editör Google hesabınla giriş yap.</p><button class="btn primary" id="login">Google ile giriş yap</button></div>`;
  $('#login').onclick = () => act(() => signInWithPopup(auth, new GoogleAuthProvider()));
}

function renderNav() {
  $('#who').innerHTML = `${esc(S.user.email)} · ${S.role === 'admin' ? 'yönetici' : 'editör'} · <a href="#" id="logout">çıkış</a>`;
  $('#logout').onclick = (e) => {
    e.preventDefault();
    signOut(auth);
  };
  $('#nav').innerHTML = VIEWS.filter((v) => !v.admin || isAdmin())
    .map((v) => `<a href="#${v.id}" data-view="${v.id}" class="${v.id === S.view ? 'on' : ''}">${esc(v.label)}</a>`)
    .join('');
}
window.addEventListener('hashchange', () => S.role && go(location.hash.slice(1)));

function go(view) {
  const v = VIEWS.find((x) => x.id === view && (!x.admin || isAdmin())) ?? VIEWS[0];
  S.view = v.id;
  renderNav();
  main().innerHTML = '<p class="muted">Yükleniyor…</p>';
  ({ ozet, haberler, ihbarlar, kaynaklar, bildirim, otomatik, gecmis, hareketler, yoneticiler })[v.id]().catch((e) => {
    main().innerHTML = `<p class="bad">${esc(errText(e))}</p>`;
  });
}

// ---------------------------------------------------------------- özet
async function ozet() {
  const [st, ins] = await Promise.all([call('adminStats'), call('adminInsights').catch(() => null)]);
  const tile = (l, v) => `<div class="tile"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
  const max = Math.max(1, ...(ins?.days ?? []).map((d) => d.count));
  const bars = (ins?.days ?? [])
    .map((d) => `<div class="bar"><i style="height:${Math.max(3, (d.count / max) * 120)}px"></i><small>${d.count}</small><span>${esc(d.day.slice(5))}</span></div>`)
    .join('');
  const meter = (rows, name) => {
    const m = Math.max(1, ...rows.map((r) => r.count));
    return rows.map((r) => `<div class="meter"><span>${esc(name(r))}</span><i style="width:${(r.count / m) * 100}%"></i><b>${r.count}</b></div>`).join('');
  };
  main().innerHTML = `
    <div class="tiles">${tile('Son 24 saat', st.today)}${tile('Toplam haber', st.articles)}${tile('Aktif kaynak', st.sources_active)}${tile('Üye', st.users)}${tile('Gizli', st.hidden)}${tile('Kaydedilen', st.bookmarks)}</div>
    ${st.sources_error ? `<div class="warn">${st.sources_error} aktif kaynak son denemede okunamadı.</div>` : ''}
    <button class="btn" id="fetch">Tüm kaynakları şimdi güncelle</button>
    ${ins ? `<h2>Son 7 gün</h2><div class="card bars">${bars}</div>
    <div class="cols"><div><h2>Kategoriler</h2><div class="card">${meter(ins.categories, (r) => r.name)}</div></div>
    <div><h2>Kaynaklar</h2><div class="card">${meter(ins.sources, (r) => S.sources[r.id]?.name ?? r.id)}</div></div></div>
    <p class="muted">Son 7 günde ${ins.notifications_week} bildirim (${ins.notifications_auto_week} otomatik).</p>` : ''}`;
  $('#fetch').onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Okunuyor…';
    await act(async () => {
      const r = await call('refresh', { force: true });
      const ok = r.results.filter((x) => x.ok);
      toast(`${ok.length} kaynak okundu, ${r.fresh ?? 0} yeni haber`);
    });
    ozet();
  };
}

// ---------------------------------------------------------------- haberler
async function loadArticles(more) {
  const parts = [];
  if (S.artFilter === 'hidden') parts.push(where('hidden', '==', true), orderBy('publishedAt', 'desc'));
  else if (S.artFilter === 'pinned') parts.push(where('pinned', '==', true), orderBy('pinnedAt', 'desc'));
  else parts.push(orderBy('publishedAt', 'desc'));
  if (more && S.artLast) parts.push(startAfter(S.artLast));
  parts.push(limit(S.artSearch ? 400 : 60));
  const snap = await getDocs(query(collection(db, 'articles'), ...parts));
  S.artLast = snap.docs[snap.docs.length - 1] ?? S.artLast;
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (S.artSearch) rows = rows.filter((a) => fold(a.title).includes(fold(S.artSearch)));
  S.articles = more ? [...S.articles, ...rows] : rows;
  return snap.docs.length;
}

async function haberler() {
  await loadArticles(false);
  drawArticles();
}

function drawArticles() {
  const opt = (v, l) => `<option value="${v}"${S.artFilter === v ? ' selected' : ''}>${l}</option>`;
  main().innerHTML = `
    <div class="bar-row"><input id="asearch" placeholder="Başlıkta ara" value="${esc(S.artSearch)}">
      <select id="afilter">${opt('all', 'Tümü')}${opt('pinned', 'Manşet')}${opt('hidden', 'Gizlenenler')}</select></div>
    <table class="list"><thead><tr><th></th><th>Haber</th><th>Kategori</th><th>İlçe</th><th></th></tr></thead><tbody>
    ${S.articles
      .map(
        (a) => `<tr class="${a.hidden ? 'dim' : ''}" data-id="${esc(a.id)}">
        <td>${a.imageUrl ? `<img src="${esc(a.imageUrl)}" loading="lazy" alt="">` : ''}</td>
        <td><div class="meta">${a.pinned ? '<b class="tag">MANŞET</b> ' : ''}${a.hidden ? '<b class="tag grey">GİZLİ</b> ' : ''}${esc(S.sources[a.sourceId]?.name ?? a.sourceId)} · ${timeAgo(a.publishedAt)}${a.yerel === false ? ' · Türkiye' : ''}</div>
          <a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.title)}</a></td>
        <td><select data-cat>${CATEGORIES.map((c) => `<option${c === a.category ? ' selected' : ''}>${c}</option>`).join('')}</select></td>
        <td class="muted">${esc((a.ilceler ?? []).map((i) => DISTRICTS[i] ?? i).join(', '))}</td>
        <td class="actions">
          <button data-a="pin">${a.pinned ? 'Manşetten kaldır' : 'Manşet'}</button>
          ${isAdmin() && !a.pinned ? '<button data-a="pinnotify">Manşet + bildirim</button>' : ''}
          <button data-a="edit">Başlık</button>
          <button data-a="hide" class="${a.hidden ? '' : 'danger'}">${a.hidden ? 'Göster' : 'Gizle'}</button>
        </td></tr>`,
      )
      .join('')}</tbody></table>
    <button class="btn" id="amore">Daha fazla</button>`;
  let t;
  $('#asearch').oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(async () => {
      S.artSearch = e.target.value.trim();
      await loadArticles(false);
      drawArticles();
      $('#asearch').focus();
    }, 400);
  };
  $('#afilter').onchange = async (e) => {
    S.artFilter = e.target.value;
    await loadArticles(false);
    drawArticles();
  };
  $('#amore').onclick = async () => {
    await loadArticles(true);
    drawArticles();
  };
  main().querySelectorAll('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    const a = S.articles.find((x) => x.id === id);
    tr.querySelector('[data-cat]').onchange = (e) =>
      act(() => call('adminUpdateArticle', { id, category: e.target.value }), 'Kategori değişti').then((ok) => ok && (a.category = e.target.value));
    tr.querySelectorAll('button[data-a]').forEach((b) => {
      b.onclick = async () => {
        const k = b.dataset.a;
        if (k === 'pin') await act(() => call('adminSetPinned', { id, pinned: !a.pinned }), a.pinned ? 'Manşetten kaldırıldı' : 'Manşete sabitlendi');
        if (k === 'pinnotify') {
          if (!confirm(`Bu haber manşete sabitlenip TÜM abonelere bildirim olarak gönderilsin mi?\n\n${a.title}`)) return;
          await act(() => call('adminSetPinned', { id, pinned: true, notify: true }), 'Manşet + bildirim gönderildi');
        }
        if (k === 'edit') {
          const title = prompt('Yeni başlık (kaynak sonraki okumada değiştirmez):', a.title);
          if (!title || title === a.title) return;
          await act(() => call('adminUpdateArticle', { id, title }), 'Başlık güncellendi');
        }
        if (k === 'hide') await act(() => call('adminSetHidden', { id, hidden: !a.hidden }), a.hidden ? 'Yeniden gösteriliyor' : 'Gizlendi');
        await loadArticles(false);
        drawArticles();
      };
    });
  });
}

// ---------------------------------------------------------------- kaynaklar
async function kaynaklar() {
  const snap = await getDocs(collection(db, 'sources'));
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sort ?? 100) - (b.sort ?? 100));
  S.sources = Object.fromEntries(list.map((s) => [s.id, s]));
  main().innerHTML = `
    <table class="list"><thead><tr><th>Kaynak</th><th>İlçe</th><th>Haber</th><th>Son okuma</th><th>Durum</th><th></th></tr></thead><tbody>
    ${list
      .map(
        (s) => `<tr class="${s.active ? '' : 'dim'}" data-id="${esc(s.id)}"><td><span class="dot" style="background:${esc(s.color)}"></span> <b>${esc(s.name)}</b><div class="muted">${esc(s.feedUrl)}</div></td>
      <td>${esc(DISTRICTS[s.ilce] ?? 'Ordu geneli')}</td><td>${s.articleCount ?? 0} <span class="muted">(24 sa: ${s.todayCount ?? 0})</span></td>
      <td>${s.lastFetchedAt ? timeAgo(s.lastFetchedAt) : '-'}</td><td>${s.lastError ? `<span class="bad">${esc(s.lastError)}</span>` : 'Sağlıklı'}</td>
      <td class="actions"><button data-a="toggle">${s.active ? 'Kapat' : 'Aç'}</button><button data-a="edit">Düzenle</button><button data-a="del" class="danger">Sil</button></td></tr>`,
      )
      .join('')}</tbody></table>
    <h2 id="formtitle">Yeni kaynak</h2>${sourceForm({})}`;
  bindSourceForm(null);
  main().querySelectorAll('tr[data-id]').forEach((tr) => {
    const s = S.sources[tr.dataset.id];
    tr.querySelectorAll('button').forEach((b) => {
      b.onclick = async () => {
        if (b.dataset.a === 'toggle') await act(() => call('adminSetSourceActive', { id: s.id, active: !s.active }), s.active ? 'Kapatıldı' : 'Açıldı');
        if (b.dataset.a === 'del') {
          if (!confirm(`${s.name} ve tüm haberleri silinsin mi? Bu geri alınamaz.`)) return;
          await act(() => call('adminDeleteSource', { id: s.id }), 'Silindi');
        }
        if (b.dataset.a === 'edit') {
          $('#formtitle').textContent = `Düzenle: ${s.name}`;
          $('#sform').outerHTML = sourceForm(s);
          bindSourceForm(s);
          $('#sform').scrollIntoView({ behavior: 'smooth' });
          return;
        }
        kaynaklar();
      };
    });
  });
}

const sourceForm = (s) => `<form id="sform" class="card form">
  <label>Kısa ad<input name="id" value="${esc(s.id ?? '')}" ${s.id ? 'disabled' : ''} placeholder="ornek-haber" pattern="[a-z0-9-]{2,40}" required></label>
  <label>Ad<input name="name" value="${esc(s.name ?? '')}" required></label>
  <label>Site<input name="siteUrl" value="${esc(s.siteUrl ?? '')}" placeholder="https://" required></label>
  <label>RSS<input name="feedUrl" value="${esc(s.feedUrl ?? '')}" placeholder="https://…/rss" required></label>
  <label>Renk<input name="color" type="color" value="${esc(s.color ?? '#6B21A8')}"></label>
  <label>Sıra<input name="sort" type="number" value="${esc(s.sort ?? 100)}"></label>
  <label>İlçe<select name="ilce"><option value="">Ordu geneli</option>${DISTRICT_LIST.map((d) => `<option value="${d.id}"${s.ilce === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
  <label class="check"><input name="active" type="checkbox" ${s.active === false ? '' : 'checked'}> Aktif</label>
  <button class="btn primary">${s.id ? 'Kaydet' : 'Ekle'}</button></form>`;

function bindSourceForm(s) {
  $('#sform').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const data = { id: s?.id ?? f.id, name: f.name, siteUrl: f.siteUrl, feedUrl: f.feedUrl, color: f.color.toUpperCase(), sort: Number(f.sort), ilce: f.ilce || null, active: !!f.active, isNew: !s };
    if (await act(() => call('adminSaveSource', data), s ? 'Kaydedildi' : 'Eklendi')) kaynaklar();
  };
}

// ---------------------------------------------------------------- bildirim
async function bildirim() {
  main().innerHTML = `<form id="nform" class="card form">
    <label>Başlık<input name="title" maxlength="80" required></label>
    <label>Metin<textarea name="body" maxlength="240" rows="3" required></textarea></label>
    <p class="muted">Bildirim, bildirimleri açık olan tüm okurlara hemen gider.</p>
    <button class="btn primary">Gönder</button></form>`;
  $('#nform').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!confirm(`Tüm abonelere gönderilsin mi?\n\n${f.title}\n${f.body}`)) return;
    if (await act(() => call('adminNotify', f), 'Bildirim gönderildi')) e.target.reset();
  };
}

async function otomatik() {
  const { settings: s, today, last_at } = await call('adminGetNotify');
  const hours = (n, v) => `<select name="${n}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select>`;
  main().innerHTML = `<form id="oform" class="card form">
    <label class="check"><input type="checkbox" name="autoEnabled" ${s.autoEnabled ? 'checked' : ''}> Otomatik son dakika bildirimi açık</label>
    <p class="muted">Bugün ${today}/${s.dailyMax} gönderildi${last_at ? `, son ${timeAgo(last_at)}` : ''}.</p>
    <label>Anahtar kelimeler (virgülle)<textarea name="keywords" rows="2">${esc(s.keywords.join(', '))}</textarea></label>
    <fieldset><legend>Bu kategorilerdeki her haber</legend>${CATEGORIES.map((c) => `<label class="check"><input type="checkbox" name="cat" value="${c}" ${s.categories.includes(c) ? 'checked' : ''}> ${c}</label>`).join('')}</fieldset>
    <fieldset><legend>Yalnızca bu kaynaklar (boşsa hepsi)</legend>${Object.values(S.sources).map((x) => `<label class="check"><input type="checkbox" name="src" value="${x.id}" ${s.sources.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</fieldset>
    <div class="grid2"><label>İki bildirim arası (dk)<input type="number" name="minGapMin" value="${s.minGapMin}" min="5" max="720"></label>
    <label>Günde en fazla<input type="number" name="dailyMax" value="${s.dailyMax}" min="0" max="50"></label>
    <label>Sessiz saat başlangıcı${hours('quietStart', s.quietStart)}</label><label>Sessiz saat bitişi${hours('quietEnd', s.quietEnd)}</label>
    <label>Haber en fazla (dk) eski<input type="number" name="maxAgeMin" value="${s.maxAgeMin}" min="15" max="1440"></label>
    <label>Bildirim başlığı<input name="titlePrefix" value="${esc(s.titlePrefix)}" maxlength="30"></label></div>
    <div class="bar-row"><button class="btn primary">Kaydet</button><button class="btn" type="button" id="preview">Son 24 saatte neler bildirilirdi?</button></div>
    <div id="pv"></div></form>`;
  const read = () => {
    const f = new FormData($('#oform'));
    return {
      autoEnabled: !!f.get('autoEnabled'),
      keywords: String(f.get('keywords')).split(',').map((k) => k.trim()).filter(Boolean),
      categories: f.getAll('cat'),
      sources: f.getAll('src'),
      minGapMin: Number(f.get('minGapMin')),
      dailyMax: Number(f.get('dailyMax')),
      quietStart: Number(f.get('quietStart')),
      quietEnd: Number(f.get('quietEnd')),
      maxAgeMin: Number(f.get('maxAgeMin')),
      titlePrefix: String(f.get('titlePrefix')),
    };
  };
  $('#oform').onsubmit = (e) => {
    e.preventDefault();
    act(() => call('adminSaveNotify', read()), 'Ayarlar kaydedildi');
  };
  $('#preview').onclick = async () => {
    const r = await call('adminPreviewNotify', read());
    $('#pv').innerHTML = `<h3>Kurala uyan ${r.count} haber</h3>${r.items.map((i) => `<div class="meta">${timeAgo(i.published_at)} · ${esc(i.why)} — ${esc(i.title)}</div>`).join('') || '<p class="muted">Eşleşme yok.</p>'}`;
  };
}

async function gecmis() {
  const list = await call('adminNotifications');
  main().innerHTML = `<table class="list"><thead><tr><th>Zaman</th><th>Tür</th><th>Bildirim</th></tr></thead><tbody>
    ${list.map((n) => `<tr><td>${n.sent_at ? timeAgo(n.sent_at) : '-'}</td><td>${n.auto ? `otomatik${n.reason ? ` (${esc(n.reason)})` : ''}` : esc(n.sent_by ?? 'elle')}</td><td><b>${esc(n.title)}</b><div>${esc(n.body)}</div></td></tr>`).join('')}</tbody></table>`;
}

async function hareketler() {
  const list = await call('adminAuditLog');
  main().innerHTML = `<table class="list"><thead><tr><th>Zaman</th><th>Kim</th><th>İşlem</th><th>Ayrıntı</th></tr></thead><tbody>
    ${list.map((e) => `<tr><td>${e.at ? timeAgo(e.at) : '-'}</td><td>${esc(e.email ?? '')}</td><td>${esc(e.action)}</td><td class="muted">${esc(e.detail?.title ?? e.detail?.name ?? e.detail?.email ?? e.target ?? '')}</td></tr>`).join('')}</tbody></table>`;
}

async function yoneticiler() {
  const list = await call('adminListAdmins');
  main().innerHTML = `<table class="list"><thead><tr><th>Kişi</th><th>Rol</th><th></th></tr></thead><tbody>
    ${list.map((u, i) => `<tr data-i="${i}"><td><b>${esc(u.name ?? u.email)}</b><div class="muted">${esc(u.email)}${u.pending ? ' · ilk girişte yetki alacak' : ''}</div></td><td>${u.role === 'editor' ? 'Editör' : 'Yönetici'}</td>
      <td class="actions">${u.user_id === S.user.uid ? '(sen)' : `<button data-a="role">${u.role === 'editor' ? 'Yönetici yap' : 'Editör yap'}</button><button data-a="rm" class="danger">Kaldır</button>`}</td></tr>`).join('')}</tbody></table>
    <form id="aform" class="card form"><label>E-posta<input name="email" type="email" required></label>
    <label>Rol<select name="role"><option value="editor">Editör (haber gizle/düzenle, manşet)</option><option value="admin">Yönetici (her şey)</option></select></label>
    <button class="btn primary">Yetki ver</button></form>`;
  main().querySelectorAll('tr[data-i]').forEach((tr) => {
    const u = list[Number(tr.dataset.i)];
    tr.querySelectorAll('button').forEach((b) => {
      b.onclick = async () => {
        if (b.dataset.a === 'role') await act(() => call('adminSetRole', u.pending ? { email: u.email, role: u.role === 'editor' ? 'admin' : 'editor' } : { userId: u.user_id, role: u.role === 'editor' ? 'admin' : 'editor' }), 'Rol değişti');
        if (b.dataset.a === 'rm') {
          if (!confirm(`${u.email} yetkisi kaldırılsın mı?`)) return;
          await act(() => call('adminRemoveAdmin', u.pending ? { email: u.email } : { userId: u.user_id }), 'Kaldırıldı');
        }
        yoneticiler();
      };
    });
  });
  $('#aform').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (await act(() => call('adminAddAdmin', f), 'Yetki verildi')) yoneticiler();
  };
}

// ---------------------------------------------------------------- okur ihbarları
let tipStatus = 'pending';
async function ihbarlar() {
  const list = await call('adminTips', { status: tipStatus });
  const tab = (v, l) => `<button class="chip${tipStatus === v ? ' on' : ''}" data-st="${v}">${l}</button>`;
  main().innerHTML = `<div class="chips">${tab('pending', 'Bekleyen')}${tab('approved', 'Yayımlanan')}${tab('rejected', 'Reddedilen')}</div>
    ${list.length ? '' : '<p class="muted">İhbar yok.</p>'}
    ${list
      .map(
        (t, i) => `<div class="card" data-i="${i}"><div class="meta">${t.created_at ? timeAgo(t.created_at) : ''} · ${esc(DISTRICTS[t.ilce] ?? 'ilçe yok')} · ${esc(t.name ?? '')} ${esc(t.email ?? '')}</div>
      ${t.photo_url ? `<img src="${esc(t.photo_url)}" style="max-width:100%;max-height:360px;border-radius:12px;margin:8px 0" alt="">` : ''}
      ${t.status === 'pending'
        ? `<div class="form"><label>Başlık<input data-f="title" value="${esc(t.title)}"></label><label>Metin<textarea data-f="body" rows="5">${esc(t.body)}</textarea></label>
          <label>Kategori<select data-f="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
          <p class="muted">Yayımlamadan önce doğrula: kişisel bilgi, iftira ya da başkasına ait fotoğraf içermesin.</p>
          <button class="btn" data-a="no">Reddet</button> <button class="btn primary" data-a="yes">Yayımla</button></div>`
        : `<h3>${esc(t.title)}</h3><p>${esc(t.body)}</p>${t.article_id ? `<a href="/h/${esc(t.article_id)}" target="_blank">Yayındaki haber</a>` : ''}`}</div>`,
      )
      .join('')}`;
  main().querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => ((tipStatus = b.dataset.st), ihbarlar())));
  main().querySelectorAll('.card[data-i]').forEach((card) => {
    const t = list[Number(card.dataset.i)];
    card.querySelectorAll('button[data-a]').forEach((b) => {
      b.onclick = async () => {
        const f = (k) => card.querySelector(`[data-f="${k}"]`)?.value;
        const approve = b.dataset.a === 'yes';
        if (await act(() => call('adminReviewTip', { id: t.id, approve, title: f('title'), body: f('body'), category: f('category'), ilce: t.ilce }), approve ? 'Okur haberi yayımlandı' : 'Reddedildi')) ihbarlar();
      };
    });
  });
}
