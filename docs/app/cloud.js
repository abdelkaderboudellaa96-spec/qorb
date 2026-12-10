/* FOTON | Mouad Vision — account sign-in (Google / email) and cloud sync via Firebase.
   Data lives in Firestore at users/{uid}/data/*, each document holding a JSON string chunk.
   Firestore's offline cache keeps the app usable without internet and syncs when back online. */
const V = '10.14.1', B = `https://www.gstatic.com/firebasejs/${V}/`;
const ARR = ['clients', 'quotes', 'projects', 'briefs', 'contracts', 'invoices', 'expenses', 'equipment'];
const MAXB = 600000; // bytes per Firestore document (limit is 1 MiB)
const enc = new TextEncoder(), size = s => enc.encode(s).length;
const $ = s => document.querySelector(s);

const ERR = {
  'auth/invalid-credential': 'الإيميل أو كلمة السر غير صحيحة.', 'auth/wrong-password': 'كلمة السر غير صحيحة.', 'auth/user-not-found': 'لا يوجد حساب بهذا الإيميل.',
  'auth/invalid-email': 'الإيميل غير صالح.', 'auth/email-already-in-use': 'هذا الإيميل عنده حساب من قبل. اختر «دخول».', 'auth/weak-password': 'كلمة السر قصيرة: 6 أحرف على الأقل.',
  'auth/missing-password': 'اكتب كلمة السر.', 'auth/popup-closed-by-user': 'تم إغلاق نافذة Google قبل إكمال الدخول.', 'auth/cancelled-popup-request': 'تم إلغاء الطلب.',
  'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت.', 'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلا ثم أعد المحاولة.',
  'auth/unauthorized-domain': 'هذا الموقع غير مضاف في Firebase (Authorized domains).', 'auth/operation-not-allowed': 'طريقة الدخول هذه غير مفعلة في Firebase.',
  'auth/popup-blocked': 'المتصفح منع نافذة Google. اسمح بالنوافذ المنبثقة أو أعد المحاولة.'
};
const msg = e => ERR[e && e.code] || ('تعذر الإكمال' + (e && e.code ? ' (' + e.code + ')' : '') + '.');

export async function start(cfg, MVF) {
  const [fa, au, fs] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
  const app = fa.initializeApp(cfg);
  const auth = au.getAuth(app);
  let store;
  try { store = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch (e) { store = fs.getFirestore(app); }

  const gate = $('#gate'), gmsg = gate.querySelector('.gmsg'), gbody = gate.querySelector('.gbody');
  const say = (t, bad) => { gmsg.textContent = t || ''; gmsg.classList.toggle('bad', !!bad); };
  let mode = 'in', busy = false, user = null, unsub = null, sent = {}, timer = null, state = 'ok', applying = false;

  /* ---------- Gate UI ---------- */
  const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  function form() {
    const t = { in: ['دخول', 'ليس لديك حساب؟ أنشئ حسابا'], up: ['إنشاء حساب', 'لديك حساب؟ ادخل'], reset: ['إرسال رابط الاسترجاع', 'رجوع للدخول'] }[mode];
    gbody.innerHTML = `<button class="btn gbtn-g" type="button" id="gG">${G}الدخول بحساب Google</button><div class="gor">أو بالإيميل</div>
      <form id="gF" novalidate><label>الإيميل<input name="e" type="email" autocomplete="email" inputmode="email" dir="ltr" required></label>
      ${mode !== 'reset' ? `<label>كلمة السر<input name="p" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" dir="ltr" minlength="6" required></label>` : ''}
      <button class="btn" type="submit" style="margin-top:14px">${t[0]}</button></form>
      <div class="glinks"><button type="button" id="gM">${t[1]}</button>${mode === 'in' ? '<button type="button" id="gR">نسيت كلمة السر؟</button>' : ''}</div>`;
    $('#gG').onclick = google;
    $('#gM').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; say(''); form(); };
    if ($('#gR')) $('#gR').onclick = () => { mode = 'reset'; say('اكتب إيميلك ونبعثلك رابط لتغيير كلمة السر.'); form(); };
    $('#gF').onsubmit = emailSubmit;
  }
  async function run(f) { if (busy) return; busy = true; gbody.style.opacity = .6; try { await f(); } catch (e) { say(msg(e), true); } finally { busy = false; gbody.style.opacity = 1; } }
  function google() {
    run(async () => {
      say('جاري فتح Google…');
      const p = new au.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      try { await au.signInWithPopup(auth, p); }
      catch (e) { if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') await au.signInWithRedirect(auth, p); else throw e; }
    });
  }
  function emailSubmit(ev) {
    ev.preventDefault();
    const f = ev.target, e = f.e.value.trim(), p = f.p ? f.p.value : '';
    if (!e) { say('اكتب الإيميل.', true); return; }
    run(async () => {
      if (mode === 'reset') { await au.sendPasswordResetEmail(auth, e); mode = 'in'; form(); say('بعثنا رابط تغيير كلمة السر إلى إيميلك. تفقد البريد (وحتى Spam).'); return; }
      say(mode === 'up' ? 'جاري إنشاء الحساب…' : 'جاري الدخول…');
      if (mode === 'up') await au.createUserWithEmailAndPassword(auth, e, p); else await au.signInWithEmailAndPassword(auth, e, p);
    });
  }
  au.getRedirectResult(auth).catch(e => say(msg(e), true));

  /* ---------- Chunking ---------- */
  function split(d) {
    const out = { meta: JSON.stringify({ v: d.v, seq: d.seq || {} }), settings: JSON.stringify(d.settings) };
    ARR.forEach(k => {
      let part = [], bytes = 2, i = 0;
      (d[k] || []).forEach(x => { const s = JSON.stringify(x), n = size(s) + 1; if (part.length && bytes + n > MAXB) { out[`${k}_${i++}`] = '[' + part.join(',') + ']'; part = []; bytes = 2; } part.push(s); bytes += n; });
      out[`${k}_${i}`] = '[' + part.join(',') + ']';
    });
    return out;
  }
  function join(docs) {
    const d = {}; const parts = {};
    docs.forEach(x => { const id = x.id, j = x.data().j; if (typeof j !== 'string') return;
      if (id === 'meta') Object.assign(d, JSON.parse(j)); else if (id === 'settings') d.settings = JSON.parse(j);
      else { const m = id.match(/^([a-z]+)_(\d+)$/); if (m && ARR.includes(m[1])) (parts[m[1]] = parts[m[1]] || [])[+m[2]] = JSON.parse(j); } });
    ARR.forEach(k => { d[k] = (parts[k] || []).filter(Boolean).flat(); });
    return d.settings ? d : null;
  }
  const col = () => fs.collection(store, 'users', user.uid, 'data');

  /* ---------- Push (debounced) ---------- */
  async function push(all) {
    if (!user) return;
    const ch = split(MVF.db), b = fs.writeBatch(store); let n = 0;
    for (const id in ch) if (all || sent[id] !== ch[id]) { b.set(fs.doc(col(), id), { j: ch[id], t: fs.serverTimestamp() }); n++; }
    for (const id in sent) if (!(id in ch)) { b.delete(fs.doc(col(), id)); n++; }
    sent = ch;
    if (!n) return;
    setState(navigator.onLine ? 'busy' : 'off');
    await b.commit(); // resolves when the server confirms; offline writes stay queued in the local cache
    setState('ok');
  }
  window.__mvfSync = () => { if (!user || applying) return; clearTimeout(timer); setState(navigator.onLine ? 'busy' : 'off'); timer = setTimeout(() => push(false).catch(() => setState('off')), 1200); };
  addEventListener('online', () => setState('ok')); addEventListener('offline', () => setState('off'));

  /* ---------- Header account button ---------- */
  function setState(s) { state = s; const d = $('#acct .dot'); if (d) d.className = 'dot' + (s === 'busy' ? ' busy' : s === 'off' ? ' off' : ''); const a = $('#acct'); if (a) a.title = s === 'busy' ? 'جاري المزامنة…' : s === 'off' ? 'بدون اتصال: التغييرات محفوظة وتتزامن لاحقا' : 'متزامن مع الحساب'; }
  function acctBtn() {
    let a = $('#acct'); if (!a) { a = document.createElement('button'); a.id = 'acct'; a.type = 'button'; a.className = 'btn gh sm'; $('.tools').prepend(a); a.onclick = acctDlg; }
    const n = (user.displayName || user.email || '?').trim();
    a.innerHTML = `<span class="dot"></span><span class="av">${MVF.esc(n[0].toUpperCase())}</span>`; a.setAttribute('aria-label', 'الحساب: ' + (user.email || n)); setState(state);
  }
  function acctDlg() {
    const d = $('#cfm');
    d.innerHTML = `<div class="dh"><h2>الحساب</h2></div><div class="db"><p style="margin:0 0 6px"><b>${MVF.esc(user.displayName || '')}</b></p><p dir="ltr" style="margin:0 0 12px;text-align:right">${MVF.esc(user.email || '')}</p>
      <p class="hint" style="margin:0">${state === 'off' ? 'بدون اتصال الآن. كل تغيير محفوظ في هذا الجهاز ويتزامن تلقائيا عند رجوع الإنترنت.' : state === 'busy' ? 'جاري المزامنة…' : 'كل البيانات محفوظة في حسابك ومتزامنة بين أجهزتك.'}</p></div>
      <div class="df"><button class="btn dg" type="button" id="aOut">${MVF.icon('i-arrow')}تسجيل الخروج</button><button class="btn gh" type="button" id="aX">إغلاق</button></div>`;
    $('#aX').onclick = () => d.close(); d.oncancel = () => d.close();
    $('#aOut').onclick = async () => { d.close(); await logout(); };
    d.showModal();
  }
  async function logout() {
    if (!await MVF.ask('تسجيل الخروج من هذا الجهاز؟ بياناتك تبقى محفوظة في حسابك، وتُمسح النسخة المحلية من هذا الجهاز.', { ok: 'تسجيل الخروج' })) return;
    clearTimeout(timer);
    try { await push(false); await Promise.race([fs.waitForPendingWrites(store), new Promise((_, r) => setTimeout(() => r(new Error('t')), 8000))]); }
    catch (e) { if (!await MVF.ask('لم تكتمل مزامنة آخر التغييرات (لا يوجد اتصال). إذا خرجت الآن قد تضيع. الخروج رغم ذلك؟', { ok: 'خروج', danger: true })) return; }
    if (unsub) unsub(); unsub = null; window.__mvfSync = null;
    await au.signOut(auth);
    MVF.wipeLocal(); localStorage.removeItem('mvf_uid');
    try { await fs.terminate(store); await fs.clearIndexedDbPersistence(store); } catch (e) {}
    location.reload();
  }

  /* ---------- First load for a signed-in user ---------- */
  function choose() {
    return new Promise(res => {
      const d = $('#cfm');
      d.innerHTML = `<div class="dh"><h2>بيانات موجودة في مكانين</h2></div><div class="db"><p style="margin:0">حسابك فيه بيانات محفوظة، وهذا الجهاز فيه بيانات أخرى. أيهما تريد استعماله؟</p>
        <p class="hint">الخيار الآخر لا يضيع: يُحفظ كنسخة سابقة يمكن استرجاعها من الإعدادات.</p></div>
        <div class="df"><button class="btn" type="button" id="cC">بيانات الحساب</button><button class="btn gh" type="button" id="cL">بيانات هذا الجهاز</button></div>`;
      $('#cC').onclick = () => { d.close(); res('cloud'); }; $('#cL').onclick = () => { d.close(); res('local'); }; d.oncancel = e => e.preventDefault();
      d.showModal();
    });
  }
  async function enter(u) {
    user = u; say('جاري تحميل بياناتك…'); gbody.innerHTML = '';
    let snap;
    try { snap = await fs.getDocsFromServer(col()); } catch (e) { snap = await fs.getDocs(col()); }
    const cloud = join(snap.docs), local = MVF.db, linked = localStorage.getItem('mvf_uid') === u.uid;
    if (!cloud) { await push(true); if (!MVF.isEmpty(local)) MVF.toast('تم رفع بياناتك إلى حسابك'); }
    else {
      sent = {}; snap.docs.forEach(x => { sent[x.id] = x.data().j; });
      let use = 'cloud';
      if (!linked && !MVF.isEmpty(local) && ARR.some(k => JSON.stringify(local[k] || []) !== JSON.stringify(cloud[k] || []))) use = await choose();
      if (use === 'cloud') { if (!linked && !MVF.isEmpty(local)) MVF.snapshot(); applying = true; MVF.adopt(cloud); applying = false; }
      else { localStorage.setItem(MVF.PREV, JSON.stringify(cloud)); await push(true); }
    }
    localStorage.setItem('mvf_uid', u.uid);
    document.documentElement.classList.remove('locked'); acctBtn(); say('');
    unsub = fs.onSnapshot(col(), { includeMetadataChanges: false }, s => {
      if (s.metadata.hasPendingWrites || s.metadata.fromCache) return;
      const d = join(s.docs); if (!d) return;
      const ids = {}; s.docs.forEach(x => { ids[x.id] = x.data().j; });
      if (JSON.stringify(ids) === JSON.stringify(sent)) return; // our own echo
      sent = ids; applying = true; MVF.adopt(d); applying = false; MVF.toast('تم تحديث البيانات من جهاز آخر');
    }, () => setState('off'));
  }

  au.onAuthStateChanged(auth, u => {
    if (u && (!user || user.uid !== u.uid)) enter(u).catch(e => { say('تعذر تحميل البيانات: ' + msg(e), true); form(); });
    else if (!u) { user = null; document.documentElement.classList.add('locked'); say('ادخل لحسابك باش تتحفظ بياناتك وتلقاها في أي جهاز.'); form(); }
  });
}
