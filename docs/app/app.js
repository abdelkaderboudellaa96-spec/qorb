/* FOTON | Mouad Vision — management app. Local-first: all data in this browser (localStorage). */
'use strict';
{
/* ========== Helpers ========== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(+n || 0).toLocaleString('en-US');
const da = n => fmt(n) + ' دج';
const r500 = n => Math.round(n / 500) * 500;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
const ym = s => (s || '').slice(0, 7);
const fdate = s => s ? s.split('-').reverse().join('/') : '—';
const MONTHS = ['جانفي','فيفري','مارس','أفريل','ماي','جوان','جويلية','أوت','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const mName = k => { const [y, m] = k.split('-'); return MONTHS[+m - 1] + ' ' + y; };
const num = v => { const x = parseFloat(v); return isNaN(x) || x < 0 ? 0 : x; };
const clone = o => JSON.parse(JSON.stringify(o));
const icon = (id, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#${id}"/></svg>`;
const ic = id => `<span class="ic" aria-hidden="true">${icon(id)}</span>`;
const byId = (arr, id) => (arr || []).find(x => x.id === id);
const sum = (arr, f) => arr.reduce((a, x) => a + (+f(x) || 0), 0);
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
const optsGrouped = (arr, cur) => { const g = {}; arr.forEach(x => (g[x.g || 'أخرى'] = g[x.g || 'أخرى'] || []).push(x));
  return Object.keys(g).map(k => `<optgroup label="${esc(k)}">${g[k].map(x => opt(x.id, x.n, x.id === cur)).join('')}</optgroup>`).join(''); };

/* ========== Defaults ========== */
const KEY = 'mvf_db_v1', PREV = 'mvf_db_prev', DRAFT = 'mvf_draft';
const CL0 = [
  ['ind','فرد',1,'أفراد'],['student','طالب',.8,'أفراد'],['family','عائلة',1,'أفراد'],['couple','عروسين / مناسبة خاصة',1.1,'أفراد'],
  ['creator','مؤثر / صانع محتوى',1.1,'أفراد'],['artist','فنان / مغني / فرقة',1.15,'أفراد'],['freelance','مقاول ذاتي / حرفي',1.1,'أعمال'],
  ['shop','محل / مطعم / مقهى',1.2,'أعمال'],['clinic','عيادة / مكتب مهني',1.25,'أعمال'],['hotel','فندق / وكالة سياحية',1.3,'أعمال'],
  ['realestate','وكالة عقارية / مرقي',1.3,'أعمال'],['sme','مؤسسة صغيرة أو متوسطة',1.35,'أعمال'],['corp','شركة كبيرة',1.7,'أعمال'],
  ['agency','علامة تجارية / وكالة إشهار',1.6,'أعمال'],['ngo','جمعية / منظمة غير ربحية',.85,'مؤسسات'],['school','مدرسة / مركز تكوين',1.1,'مؤسسات'],
  ['public','مؤسسة عمومية / إدارة',1.4,'مؤسسات'],['monthly','اشتراك محتوى شهري',.9,'مؤسسات'],['other','حالة أخرى',1,'أخرى']
].map(a => ({ id: a[0], n: a[1], m: a[2], g: a[3] }));
const SVC0 = [
  ['portrait','تصوير البورتريه / جلسة فردية','جلسات تصوير','photo',.5,.5,0,0,0,0,'ind'],
  ['family','جلسة عائلية','جلسات تصوير','photo',.5,.5,0,0,0,0,'family'],
  ['grad','تصوير التخرج','جلسات تصوير','photo',.5,.5,0,0,0,0,'student'],
  ['maternity','حمل / مولود جديد','جلسات تصوير','photo',.5,.75,0,0,0,0,'family'],
  ['fashion','أزياء / لوك بوك','جلسات تصوير','photo',1,1,.5,.5,0,1,'creator'],
  ['product','تصوير المنتجات والمطاعم','تجاري','photo',1,1,0,.25,0,0,'shop'],
  ['realestate','تصوير العقارات والديكور','تجاري','video',.5,.75,.25,0,0,0,'realestate'],
  ['tourism','فندق / سياحة / مكان','تجاري','video',1,1.5,.5,.5,0,0,'hotel'],
  ['drone','تصوير جوي بالدرون','تجاري','video',.5,.75,.25,.25,0,0,'sme'],
  ['wedding','تصوير الأعراس والمناسبات (يوم كامل)','مناسبات','event',1,2,.5,0,0,1,'couple'],
  ['engage','خطوبة / حنة / عقيقة','مناسبات','event',.75,1,.25,0,0,0,'couple'],
  ['birthday','عيد ميلاد / حفلة خاصة','مناسبات','event',.5,.5,0,0,0,0,'family'],
  ['event','تغطية الفعاليات والمؤتمرات','مناسبات','event',1,1,.25,0,0,1,'sme'],
  ['recap','فيديو ريكاب سينمائي','مناسبات','video',1,1.5,.5,.25,0,0,'sme'],
  ['sport','رياضة / مباراة / بطولة','مناسبات','event',.5,1,.25,0,0,0,'school'],
  ['reel','فيديو قصير / ريلز','فيديو','video',.5,.5,.25,.25,0,0,'creator'],
  ['ad','الإعلانات التجارية (30 إلى 60 ثانية)','فيديو','video',1,2,1,.5,.5,0,'sme'],
  ['corporate','الفيديوهات الترويجية للمؤسسات','فيديو','video',1.5,3,1,1,1,1,'sme'],
  ['music','كليب موسيقي','فيديو','video',1.5,3,1.5,1,1,1,'artist'],
  ['podcast','البودكاست / مقابلة','فيديو','video',.5,1,.25,.25,0,0,'creator'],
  ['cinema','المشاريع السينمائية الخاصة / وثائقي','فيديو','video',3,6,2,3,2,1,'ind'],
  ['brand','الهوية البصرية والإخراج الفني','إبداعي','content',1,2,.5,2,1,0,'sme'],
  ['monthly','إنتاج المحتوى الشهري للشركات','إبداعي','content',2,5,1,1,0,0,'monthly'],
  ['custom','مشروع مخصص','أخرى','video',1,1,0,0,0,0,'ind']
].map(a => ({ id: a[0], n: a[1], g: a[2], k: a[3], s: a[4], e: a[5], c: a[6], p: a[7], d: a[8], t: a[9], cl: a[10], base: 0, ads: a[0] === 'wedding' ? ['album'] : a[0] === 'ad' ? ['music'] : [] }));
const ADD0 = [
  ['drone','تصوير جوي بالدرون',8000],['rev','مراجعة إضافية',3000],['raw','تسليم الملفات الخام',10000],['vert','نسخة عمودية إضافية للسوشيال',4000],
  ['bts','فيديو كواليس BTS',6000],['cam2','مصور ثانٍ (يوم)',8000],['album','ألبوم صور مطبوع',12000],['music','موسيقى مرخصة',5000],
  ['vo','تعليق صوتي احترافي',6000],['subs','ترجمة ونصوص على الفيديو',3000],['express','تسليم مستعجل خلال 48 ساعة',7000]
].map(a => ({ id: a[0], n: a[1], p: a[2] }));
const INC0 = {
  photo: [['جلسة قصيرة في موقع واحد','15 صورة معدلة','تسليم خلال 7 أيام'],
          ['جلسة كاملة','30 صورة معدلة بألوان احترافية','مراجعة واحدة','تسليم خلال 5 أيام'],
          ['جلسة مطولة بأكثر من موقع','50 صورة معدلة + 5 صور بريتوش متقدم','معرض أونلاين خاص','تسليم سريع خلال 3 أيام']],
  video: [['فيديو رئيسي واحد','مراجعة واحدة','دقة Full HD'],
          ['فيديو رئيسي + نسخة عمودية للسوشيال','مراجعتان','تصحيح ألوان سينمائي','دقة 4K'],
          ['فيديو رئيسي + نسختان عموديتان + تيزر','3 مراجعات','تصحيح ألوان متقدم وتصميم صوت','دقة 4K وعدة صيغ تصدير']],
  event: [['تغطية جزئية','فيديو ملخص قصير','100 صورة معدلة'],
          ['تغطية كاملة لليوم','فيلم ملخص سينمائي 3 إلى 5 دقائق','250 صورة معدلة'],
          ['تغطية كاملة بفريق مزدوج','فيلم سينمائي + ملخص قصير + ريلز','400 صورة + ألبوم']],
  content: [['4 فيديوهات قصيرة','مراجعة واحدة لكل فيديو'],
            ['6 إلى 8 فيديوهات','خطة محتوى شهرية','مراجعتان لكل فيديو'],
            ['10 إلى 12 فيديو','خطة محتوى + سيناريوهات','جلسة صور للمنتجات','تقرير أداء شهري']]
};
const KINDS = { photo: 'تصوير فوتوغرافي', video: 'فيديو', event: 'مناسبات وفعاليات', content: 'محتوى وإبداع' };
function defaults() {
  return { v: 1,
    settings: {
      biz: { name: 'Mouad Vision × FOTON', owner: 'معاذ', role: 'مصور ومخرج سينمائي', phone: '', email: '', address: '', ig: '@mouadh_vision', reg: '', nif: '', nis: '', art: '' },
      tva: 0, tvaNote: 'غير خاضع للرسم على القيمة المضافة (نظام الضريبة الجزافية الوحيدة IFU).',
      rates: { shoot: 10000, edit: 7000, color: 7000, prep: 7000, direct: 9000, minDay: 6000, assistant: 3500, km: 25, night: 5000 },
      depositPct: 40, validity: 7, revisions: 2, loyaltyPct: 5, capacity: 20, overhead: true, wear: true, sound: true,
      pk: [{ n: 'اقتصادية', m: .75 }, { n: 'احترافية', m: 1 }, { n: 'مميزة', m: 1.35 }],
      clientTypes: clone(CL0),
      usage: [{id:'personal',n:'شخصي',m:1},{id:'social',n:'سوشيال ميديا للمؤسسة',m:1.15},{id:'ads',n:'إعلان تجاري ممول',m:1.3},{id:'tv',n:'تلفزيون / لوحات إشهارية',m:1.45},{id:'excl',n:'حصري كامل',m:1.6}],
      rush: [{id:'normal',n:'عادي',m:1},{id:'fast',n:'سريع (+15%)',m:1.15},{id:'rush',n:'مستعجل (+30%)',m:1.3},{id:'urgent',n:'عاجل جدا (+50%)',m:1.5}],
      size: [{id:'s',n:'صغير',m:1},{id:'m',n:'متوسط',m:1.1},{id:'l',n:'كبير',m:1.25},{id:'xl',n:'ضخم',m:1.45}],
      addons: clone(ADD0), services: clone(SVC0), inc: clone(INC0),
      terms: {
        general: 'يشمل السعر الخدمات المذكورة في هذا العرض فقط، وأي طلب إضافي يُسعّر بشكل منفصل.',
        cancel: 'في حال الإلغاء من طرف العميل بعد تأكيد الحجز لا يُسترجع هامش الجدية. يمكن تأجيل موعد التصوير مرة واحدة دون مقابل إذا تم الإبلاغ قبل 72 ساعة على الأقل.',
        raw: 'تُسلَّم الملفات النهائية المعدلة فقط. لا تُسلَّم الملفات الخام والأصلية إلا باتفاق مسبق ومقابل إضافي، وتُحفظ لمدة 30 يوما بعد التسليم.',
        rights: 'يحتفظ مقدم الخدمة بحق عرض الأعمال في ملفه الفني (Portfolio) وحساباته ما لم يُتفق كتابيا على خلاف ذلك.',
        pay: 'نقدا، تحويل بريدي CCP أو BaridiMob'
      }
    },
    clients: [], quotes: [], projects: [], briefs: [], contracts: [], invoices: [], expenses: [], equipment: [], seq: {}
  };
}

/* ========== Storage ========== */
let db;
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
  const def = defaults();
  if (!d || typeof d !== 'object') {
    d = def;
    try { const old = JSON.parse(localStorage.getItem('mv_settings_v2') || 'null'); // rates from the public calculator
      if (old) { const r = d.settings.rates; if (old.rs) r.shoot = old.rs; if (old.re) { r.edit = r.color = r.prep = old.re; } if (old.rm) r.minDay = old.rm; if (old.rt) r.assistant = old.rt; if (old.rk) r.km = old.rk; if (old.rn) r.night = old.rn; } } catch (e) {}
  }
  db = normalize(d);
}
function normalize(d) {
  const def = defaults();
  for (const k in def) if (d[k] === undefined) d[k] = def[k];
  for (const k in def.settings) if (d.settings[k] === undefined) d.settings[k] = def.settings[k];
  ['biz', 'rates', 'terms', 'inc'].forEach(k => { for (const j in def.settings[k]) if (d.settings[k][j] === undefined) d.settings[k][j] = def.settings[k][j]; });
  return d;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); if (window.__mvfSync) window.__mvfSync(); return true; }
  catch (e) { toast('تعذر الحفظ: مساحة المتصفح ممتلئة. صدّر نسخة احتياطية ثم احذف بيانات قديمة.', true); return false; }
}
function snapshot() { try { const cur = localStorage.getItem(KEY); if (cur) localStorage.setItem(PREV, cur); } catch (e) {} }
const S = () => db.settings;
function nextNo(prefix) { const y = new Date().getFullYear(), k = prefix + y; db.seq[k] = (db.seq[k] || 0) + 1; return `${prefix}-${y}-${String(db.seq[k]).padStart(3, '0')}`; }

/* ========== Sound ========== */
let AC = null, BUS = null, lastTick = 0;
function ac() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { AC = new C(); } catch (e) { return null; } } if (AC.state === 'suspended') AC.resume(); return AC; }
function bus() { if (!BUS) { const c = AC.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 4; const m = AC.createGain(); m.gain.value = 1.4; m.connect(c); c.connect(AC.destination); BUS = m; } return BUS; }
function tone(f, d, type, vol, at, f2) {
  if (!AC || !S().sound || AC.state !== 'running') return;
  const t = AC.currentTime + (at || 0), o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g); g.connect(bus()); o.start(t); o.stop(t + d + .02);
}
const sClick = () => { tone(2400, .06, 'sine', .2, 0, 1300); tone(600, .08, 'triangle', .14); };
const sTick = k => { const n = performance.now(); if (n - lastTick < 48) return; lastTick = n; tone(700 + k * 900, .035, 'triangle', .1); };
const sDone = () => { tone(1046, .55, 'sine', .18); tone(1568, .65, 'sine', .12, .07); };
const sSave = () => { tone(880, .12, 'sine', .16); tone(1320, .25, 'sine', .14, .09); };
document.addEventListener('pointerdown', e => { ac(); if (e.target.closest('button,a.btn,select,summary,.pkg,nav a')) sClick(); }, true);

/* ========== UI primitives ========== */
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
function countTo(el, to, dur = 700, snd = false) {
  if (!el) return;
  const from = parseFloat((el.textContent || '0').replace(/[^\d.-]/g, '')) || 0;
  cancelAnimationFrame(el._raf);
  if (RM || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(from + (to - from) * e);
    if (snd) { if (k < 1) sTick(e); else sDone(); } if (k < 1) el._raf = requestAnimationFrame(step); };
  el._raf = requestAnimationFrame(step);
}
let toastT;
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = '', 2800); if (!bad) sSave(); }
function ask(msg, { ok = 'تأكيد', danger = false, word = '' } = {}) {
  return new Promise(res => {
    const d = $('#cfm');
    d.innerHTML = `<div class="dh"><h2>${danger ? 'تأكيد الحذف' : 'تأكيد'}</h2></div><div class="db"><p style="margin:0">${esc(msg)}</p>
      ${word ? `<label style="margin-top:12px">اكتب «${esc(word)}» للتأكيد<input id="cfmw" autocomplete="off"></label>` : ''}</div>
      <div class="df"><button class="btn ${danger ? 'dg' : ''}" id="cfmy" type="button">${esc(ok)}</button><button class="btn gh" id="cfmn" type="button">إلغاء</button></div>`;
    const done = v => { d.close(); res(v); };
    $('#cfmy', d).onclick = () => { if (word && $('#cfmw', d).value.trim() !== word) { $('#cfmw', d).focus(); return; } done(true); };
    $('#cfmn', d).onclick = () => done(false);
    d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal();
  });
}
const dlg = $('#dlg');
function openDlg(title, body, foot = '') {
  dlg.innerHTML = `<div class="dh"><h2>${title}</h2><button class="btn gh sm ic-only" type="button" data-close aria-label="إغلاق">${icon('i-x')}</button></div>
    <div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}`;
  $('[data-close]', dlg).onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
  return dlg;
}
function formData(root) { const o = {}; $$('[name]', root).forEach(el => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); }); return o; }
function field(label, name, val = '', type = 'text', attrs = '') {
  if (type === 'textarea') return `<label>${label}<textarea name="${name}" ${attrs}>${esc(val)}</textarea></label>`;
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(val)}" ${type === 'number' ? 'inputmode="decimal" min="0" step="any"' : ''} ${attrs}></label>`;
}
function selField(label, name, options, attrs = '') { return `<label>${label}<select name="${name}" ${attrs}>${options}</select></label>`; }
function emptyState(i, msg, btn = '') { return `<div class="card empty">${ic(i)}<p style="margin:0 0 12px">${msg}</p>${btn}</div>`; }
function download(name, content, type) { const b = new Blob([content], { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function printHTML(html) { $('#print').innerHTML = html; toast('في نافذة الطباعة اختر «حفظ كـ PDF» لإنشاء الملف'); setTimeout(() => window.print(), 300); }
function phoneIntl(p) { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '213' + d.slice(1); return d; }
function waOpen(phone, text) { const p = phoneIntl(phone); window.open('https://wa.me/' + (p || '') + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); }

/* ========== Domain ========== */
const clientName = id => { const c = byId(db.clients, id); return c ? c.name : ''; };
const eqWear = q => (num(q.price) + num(q.maint)) / Math.max(1, num(q.life) || 1);
const monthlyFixed = () => sum(db.expenses.filter(x => x.rec), x => x.amount);
const QST = { draft: 'قيد الإعداد', sent: 'تم الإرسال', waiting: 'بانتظار الرد', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي الصلاحية' };
const PSTAGE = { prep: 'التحضير', shoot: 'التصوير', edit: 'المونتاج', review: 'المراجعة', delivery: 'التسليم', done: 'منتهي' };
const PSTATUS = { active: 'قيد التنفيذ', paused: 'متوقف', done: 'مكتمل', cancelled: 'ملغى' };
const PAYST = { unpaid: 'غير مدفوع', partial: 'مدفوع جزئيا', paid: 'مدفوع بالكامل', late: 'مبلغ متأخر' };
const ECAT = { fixed: 'مصاريف ثابتة', studio: 'استوديو / كراء', subs: 'اشتراكات وبرامج', equip: 'شراء معدات', maint: 'صيانة', transport: 'نقل ووقود', staff: 'أجور مساعدين', marketing: 'تسويق', other: 'أخرى' };
function svcOf(id) { return byId(S().services, id) || S().services[0]; }
function newInput(svId, extra = {}) {
  const s = S(), sv = svcOf(svId || 'portrait');
  return Object.assign({ sv: sv.id, ct: sv.cl || 'ind', us: 'personal', ru: 'normal', sz: 's', sd: sv.s, ed: sv.e, cd: sv.c, pd: sv.p, dd: sv.d, tm: sv.t || 0,
    km: 0, nt: 0, rent: 0, ex: 0, eq: db.equipment.filter(q => q.def).map(q => q.id), ad: (sv.ads || []).slice(), disc: 0, bm: 'est', bud: 0,
    dep: s.depositPct, val: s.validity, pk: 1, ov: [0, 0, 0], inc: clone((s.inc[sv.k] || s.inc.video)), notes: '', terms: '', clientId: '', ctOther: '', svOther: '', title: '' }, extra);
}
function svcLabel(inp) { return inp.sv === 'custom' && inp.svOther ? inp.svOther : svcOf(inp.sv).n; }
function compute(inp) {
  const s = S(), r = s.rates;
  const m = (arr, id) => (byId(arr, id) || { m: 1 }).m;
  const sd = num(inp.sd), ed = num(inp.ed), cd = num(inp.cd), pd = num(inp.pd), dd = num(inp.dd);
  const days = sd + ed + cd + pd + dd;
  const work = sd * r.shoot + ed * r.edit + cd * r.color + pd * r.prep + dd * r.direct;
  const mult = m(s.clientTypes, inp.ct) * m(s.usage, inp.us) * m(s.rush, inp.ru) * m(s.size, inp.sz);
  const labor = work * mult, shootD = Math.max(sd, .5);
  const asst = num(inp.tm) * r.assistant * shootD, travel = num(inp.km) * r.km, nights = num(inp.nt) * r.night;
  const rent = num(inp.rent), other = num(inp.ex);
  const wear = s.wear ? sum((inp.eq || []).map(id => byId(db.equipment, id)).filter(Boolean), eqWear) * shootD : 0;
  const direct = asst + travel + nights + rent + other + wear;
  const adds = (inp.ad || []).map(id => byId(s.addons, id)).filter(Boolean), addT = sum(adds, a => a.p);
  const overhead = s.overhead ? monthlyFixed() / Math.max(1, num(s.capacity)) * days : 0;
  const floor = r500(days * r.minDay + direct + addT);
  const sv = svcOf(inp.sv);
  let base = s.pk.map(p => r500(labor * num(p.m) + direct + addT)), note = '';
  if (num(sv.base) > 0 && base[1] < num(sv.base)) { const f = num(sv.base) / Math.max(1, base[1]); base = base.map(x => r500(x * f)); }
  if (inp.bm === 'budget' && num(inp.bud) > 0) {
    const B = num(inp.bud), pct = Math.round(B / Math.max(1, base[1]) * 100);
    const e0 = r500(Math.max(B * .75, floor)), e1 = r500(Math.max(B, e0 * 1.2)), e2 = r500(Math.max(B * 1.35, e1 * 1.3)); base = [e0, e1, e2];
    if (B < floor) note = `ميزانية العميل (${da(B)}) أقل من الحد الأدنى لهذا المشروع (${da(floor)}). الباقات رُفعت إلى الحد الأدنى؛ قلّل نطاق العمل أو اعتذر بلطف.`;
    if (!note) note = pct >= 100 ? `ميزانية العميل تغطي نطاق العمل المقدر بالكامل (${pct}%). يمكن اقتراح الباقة المميزة.`
      : `ميزانية العميل تغطي حوالي ${pct}% من نطاق العمل المقدر. قلّل أيام المونتاج أو عدد المخرجات حتى يبقى الربح محفوظا.`;
  }
  const disc = Math.min(90, num(inp.disc));
  const prices = base.map((x, i) => num((inp.ov || [])[i]) > 0 ? r500(num(inp.ov[i])) : r500(x * (1 - disc / 100)));
  const pk = [0, 1, 2].includes(+inp.pk) ? +inp.pk : 1, price = prices[pk];
  const cost = direct + overhead, profit = price - cost, margin = price > 0 ? profit / price : 0;
  const dep = r500(price * num(inp.dep) / 100);
  return { days, work, mult, labor, asst, travel, nights, rent, other, wear, direct, addT, adds, overhead, floor, base, prices, pk, price, cost, profit, margin,
    dep, rem: price - dep, disc, discLoss: r500(base[pk] - (num((inp.ov || [])[pk]) > 0 ? base[pk] : price)), note, below: price < floor };
}
function quoteStatus(q) { if ((q.status === 'sent' || q.status === 'waiting' || q.status === 'draft') && q.expiry && q.expiry < today() && q.status !== 'draft') return 'expired'; return q.status; }
function expireQuotes() { let ch = false; db.quotes.forEach(q => { const s = quoteStatus(q); if (s !== q.status) { q.status = s; ch = true; } }); if (ch) save(); }
function paid(p) { return sum(p.payments || [], x => x.amount); }
function payState(p) { const pd = paid(p), rem = num(p.price) - pd; if (rem > 0 && p.status !== 'cancelled' && (p.payDue || p.due) && (p.payDue || p.due) < today()) return 'late'; if (pd <= 0) return 'unpaid'; return rem <= 0 ? 'paid' : 'partial'; }
function projDays(p) { return num(p.plannedDays); }
function monthLoad(k) { return sum(db.projects.filter(p => p.status === 'active' && ym(p.start) === k), projDays); }
function isRepeat(clientId) { return !!clientId && db.quotes.some(q => q.clientId === clientId && q.status === 'accepted'); }

/* ========== Router ========== */
const VIEWS = {
  dash: ['لوحة التحكم', 'i-home'], calc: ['الحاسبة', 'i-calc'], quotes: ['العروض', 'i-doc'], clients: ['العملاء', 'i-users'],
  projects: ['المشاريع', 'i-film'], briefs: ['البريف', 'i-brief'], contracts: ['العقود', 'i-sign'], invoices: ['الفواتير', 'i-money'], expenses: ['المصاريف والمعدات', 'i-wallet'], settings: ['الإعدادات', 'i-gear']
};
const view = $('#view');
function nav(k) { $('#nav').innerHTML = Object.keys(VIEWS).map(v => `<a href="#${v}"${v === k ? ' aria-current="page"' : ''}>${icon(VIEWS[v][1])}${VIEWS[v][0]}</a>`).join(''); }
function route() {
  const [k0, arg] = location.hash.slice(1).split('/'); const k = VIEWS[k0] ? k0 : 'dash';
  nav(k); expireQuotes();
  if (dlg.open) dlg.close();
  ({ dash: vDash, calc: vCalc, quotes: vQuotes, clients: vClients, projects: vProjects, briefs: vBriefs, contracts: vContracts, invoices: vInvoices, expenses: vExpenses, settings: vSettings })[k](arg ? decodeURIComponent(arg) : '');
  if (arg && /^(projects|briefs|contracts|quotes)$/.test(k)) history.replaceState(null, '', '#' + k);
  $$(':scope > *', view).forEach((el, i) => { el.classList.add('rise'); el.style.animationDelay = i * 50 + 'ms'; });
  document.title = VIEWS[k][0] + ' — FOTON | Mouad Vision';
}
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
window.addEventListener('hashchange', route);
const head = (t, p, acts = '') => `<div class="vh"><div><h1>${t}</h1>${p ? `<p>${p}</p>` : ''}</div><div class="acts">${acts}</div></div>`;

/* ========== Dashboard ========== */
let dashPeriod = 'month';
function inPeriod(d, per) { if (!d) return false; if (per === 'all') return true; if (per === 'year') return d.slice(0, 4) === today().slice(0, 4); if (per === 'month') return ym(d) === ym(today()); return ym(d) === per; }
function vDash() {
  const per = dashPeriod, t = today();
  const months = []; { const d = new Date(); d.setDate(1); for (let i = 11; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); months.push(dstr(x).slice(0, 7)); } }
  const qs = db.quotes.filter(q => inPeriod(q.date, per));
  const pays = db.projects.flatMap(p => (p.payments || []).map(x => ({ ...x, pid: p.id, cid: p.clientId })));
  const pIn = pays.filter(x => inPeriod(x.date, per));
  const exIn = db.expenses.filter(x => inPeriod(x.date, per));
  const revenue = sum(pIn, x => x.amount), costs = sum(exIn, x => x.amount);
  const debts = sum(db.projects.filter(p => p.status !== 'cancelled'), p => Math.max(0, num(p.price) - paid(p)));
  const dep = sum(pIn.filter(x => x.type === 'deposit'), x => x.amount);
  const acc = qs.filter(q => q.status === 'accepted').length, rej = qs.filter(q => q.status === 'rejected').length;
  const active = db.projects.filter(p => p.status === 'active').length;
  const rate = acc + rej ? Math.round(acc / (acc + rej) * 100) : 0;
  const k = (i, label, val, cls = '', unit = 'دج') => `<div class="kpi ${cls}"><span>${icon(i, 'i ig')}${label}</span><b><span data-count="${Math.round(val)}">0</span>${unit ? `<small>${unit}</small>` : ''}</b></div>`;
  // alerts
  const al = [];
  db.projects.filter(p => p.status === 'active' && p.due).forEach(p => { const dd = diffDays(t, p.due);
    if (dd < 0) al.push(['bad', `المشروع «${p.title}» متأخر عن موعد التسليم بـ ${-dd} يوم.`, 'projects/' + p.id]);
    else if (dd <= 3) al.push(['warn', `تسليم «${p.title}» ${dd === 0 ? 'اليوم' : 'بعد ' + dd + ' يوم'}.`, 'projects/' + p.id]); });
  db.projects.filter(p => payState(p) === 'late').forEach(p => al.push(['bad', `مبلغ متأخر على ${clientName(p.clientId) || 'عميل'}: ${da(num(p.price) - paid(p))} (${p.title}).`, 'projects/' + p.id]));
  db.quotes.filter(q => (q.status === 'sent' || q.status === 'waiting') && q.expiry && diffDays(t, q.expiry) <= 2 && diffDays(t, q.expiry) >= 0)
    .forEach(q => al.push(['warn', `العرض ${q.no} ينتهي ${q.expiry === t ? 'اليوم' : 'خلال ' + diffDays(t, q.expiry) + ' يوم'}. تابع مع العميل.`, 'quotes/' + q.id]));
  const load = monthLoad(ym(t)), cap = num(S().capacity);
  if (load > cap) al.push(['bad', `ضغط العمل هذا الشهر ${load} يوم من أصل ${cap} يوم متاحة. تجنب قبول مشاريع جديدة لهذا الشهر.`, 'projects']);
  // chart
  const rev = months.map(mk => sum(pays.filter(x => ym(x.date) === mk), x => x.amount)), cst = months.map(mk => sum(db.expenses.filter(x => ym(x.date) === mk), x => x.amount));
  const mx = Math.max(1, ...rev, ...cst);
  // top services & clients
  const accQ = db.quotes.filter(q => q.status === 'accepted'), base = accQ.length ? accQ : db.quotes;
  const svCount = {}; base.forEach(q => { const n = svcLabel(q.inp); svCount[n] = (svCount[n] || 0) + 1; });
  const topS = Object.entries(svCount).sort((a, b) => b[1] - a[1]).slice(0, 5), mS = Math.max(1, ...topS.map(x => x[1]));
  const cv = {}; db.projects.filter(p => p.status !== 'cancelled').forEach(p => { const n = clientName(p.clientId) || p.clientName || '—'; cv[n] = (cv[n] || 0) + num(p.price); });
  const topC = Object.entries(cv).sort((a, b) => b[1] - a[1]).slice(0, 5), mC = Math.max(1, ...topC.map(x => x[1]));
  const perOpts = opt('month', 'هذا الشهر', per === 'month') + opt('year', 'هذه السنة', per === 'year') + opt('all', 'كل الفترات', per === 'all') + months.slice().reverse().map(mk => opt(mk, mName(mk), per === mk)).join('');
  view.innerHTML = head('لوحة التحكم', 'نظرة سريعة على العروض والمشاريع والمال.',
      `<select id="per" aria-label="الفترة" style="margin:0;width:auto">${perOpts}</select><a class="btn" href="#calc">${icon('i-plus')}عرض سعر جديد</a>`) +
    `<div class="kpis">${k('i-doc', 'قيمة عروض الأسعار', sum(qs, q => q.snap.price), 'hl')}${k('i-check', 'عروض مقبولة', acc, '', '')}${k('i-x', 'عروض مرفوضة', rej, '', '')}
      ${k('i-chart', 'نسبة القبول', rate, '', '%')}${k('i-film', 'مشاريع قيد التنفيذ', active, '', '')}${k('i-money', 'الإيرادات المحصلة', revenue, 'hl')}
      ${k('i-wallet', 'إجمالي التكاليف', costs)}${k('i-spark', 'صافي الربح', revenue - costs, revenue - costs < 0 ? 'bad' : 'hl')}
      ${k('i-alert', 'الديون المستحقة', debts, debts > 0 ? 'bad' : '')}${k('i-lens', 'العربون المحصل', dep)}</div>` +
    `<div class="grid g2">
      <div class="card"><h2>${ic('i-alert')}تنبيهات</h2>${al.length ? al.map(a => `<a class="alert ${a[0]}" href="#${a[2]}" style="color:inherit;text-decoration:none">${icon('i-alert')}<span>${esc(a[1])}</span></a>`).join('') : '<p class="hint">لا توجد تنبيهات. كل شيء في وقته.</p>'}</div>
      <div class="card"><h2>${ic('i-cal')}ضغط العمل</h2>${[0, 1].map(i => { const d = new Date(); const x = dstr(new Date(d.getFullYear(), d.getMonth() + i, 1)).slice(0, 7); const l = monthLoad(x), pc = Math.min(100, l / Math.max(1, cap) * 100);
        return `<div class="hbar"><span>${mName(x)}</span><b class="num">${fmt(l)} / ${fmt(cap)} يوم</b><div class="tr"><i class="${l > cap ? 'over' : ''}" style="width:${pc}%"></i></div></div>`; }).join('')}
        <p class="hint">الأيام المخططة للمشاريع النشطة حسب شهر البداية، مقارنة بالقدرة الشهرية من الإعدادات.</p></div>
    </div>
    <div class="card" style="margin-top:14px"><h2>${ic('i-chart')}الإيرادات والتكاليف — آخر 12 شهرا</h2>
      <div class="chart">${months.map((mk, i) => `<div class="col" title="${esc(mName(mk))}: إيرادات ${da(rev[i])} / تكاليف ${da(cst[i])}"><div class="bars"><i class="r" style="height:${rev[i] / mx * 100}%"></i><i class="c" style="height:${cst[i] / mx * 100}%"></i></div><small>${MONTHS[+mk.slice(5) - 1].slice(0, 4)}</small></div>`).join('')}</div>
      <div class="legend"><span><i style="background:var(--acc)"></i>الإيرادات</span><span><i style="background:var(--g2)"></i>التكاليف</span></div></div>
    <div class="grid g2" style="margin-top:14px">
      <div class="card"><h2>${ic('i-spark')}أكثر الخدمات طلبا</h2>${topS.length ? topS.map(([n, c]) => `<div class="hbar"><span>${esc(n)}</span><b class="num">${c}</b><div class="tr"><i style="width:${c / mS * 100}%"></i></div></div>`).join('') : '<p class="hint">ستظهر هنا بعد حفظ أول عروض الأسعار.</p>'}</div>
      <div class="card"><h2>${ic('i-users')}أفضل العملاء</h2>${topC.length ? topC.map(([n, v]) => `<div class="hbar"><span>${esc(n)}</span><b class="num">${da(v)}</b><div class="tr"><i style="width:${v / mC * 100}%"></i></div></div>`).join('') : '<p class="hint">تظهر بعد تحويل العروض المقبولة إلى مشاريع.</p>'}</div>
    </div>`;
  $('#per').onchange = e => { dashPeriod = e.target.value; vDash(); };
  $$('[data-count]').forEach((el, i) => setTimeout(() => countTo(el, +el.dataset.count, 1100), 150 + i * 60));
}

/* ========== Calculator / quote builder ========== */
let draft = null, editingId = '';
function loadDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d && d.inp) { draft = d.inp; editingId = d.id || ''; } } catch (e) {} if (!draft) draft = newInput(); }
function keepDraft() { try { localStorage.setItem(DRAFT, JSON.stringify({ inp: draft, id: editingId })); } catch (e) {} }
function vCalc(arg) {
  if (arg && arg.startsWith('q:')) { const q = byId(db.quotes, arg.slice(2)); if (q) { draft = clone(q.inp); editingId = q.id; keepDraft(); } history.replaceState(null, '', '#calc'); }
  else if (arg && arg.startsWith('c:')) { draft = newInput(draft ? draft.sv : '', { clientId: arg.slice(2) }); const c = byId(db.clients, draft.clientId); if (c && c.type) draft.ct = c.type; editingId = ''; keepDraft(); history.replaceState(null, '', '#calc'); }
  if (!draft) loadDraft();
  const s = S(), inp = draft, q = editingId ? byId(db.quotes, editingId) : null;
  if (editingId && !q) editingId = '';
  const chips = (arr, sel, name, lab) => arr.map(x => `<label><input type="checkbox" name="${name}" value="${esc(x.id)}"${sel.includes(x.id) ? ' checked' : ''}>${esc(x.n)}${lab ? ' · ' + lab(x) : ''}</label>`).join('');
  view.innerHTML = head(q ? `تعديل العرض ${esc(q.no)}` : 'الحاسبة وعرض سعر جديد', q ? `العميل: ${esc(q.clientName || '—')} · الحالة: ${QST[q.status]}` : 'عمّر المشروع، اختر الباقة، واحفظه كعرض سعر مرقم.',
      `<button class="btn" type="button" data-a="saveQuote">${icon('i-check')}${q ? 'حفظ التعديلات' : 'حفظ كعرض سعر'}</button>${q ? `<button class="btn gh" type="button" data-a="saveAsNew">${icon('i-copy')}حفظ كعرض جديد</button>` : ''}<button class="btn gh" type="button" data-a="resetCalc">${icon('i-plus')}جديد</button>`) +
  `<div class="calc"><form id="cf" onsubmit="return false">
    <fieldset><legend>${ic('i-users')}العميل والمشروع</legend>
      <div class="row"><label>العميل<select name="clientId"><option value="">— بدون عميل محدد —</option>${db.clients.map(c => opt(c.id, c.name + (c.org ? ' · ' + c.org : ''), c.id === inp.clientId)).join('')}</select></label>
        <div style="align-self:end"><button class="btn gh" type="button" data-a="quickClient" style="width:100%">${icon('i-plus')}عميل جديد</button></div></div>
      <div class="row"><label>نوع العميل<select name="ct">${optsGrouped(s.clientTypes, inp.ct)}</select></label>
        <label>الخدمة<select name="sv">${optsGrouped(s.services, inp.sv)}</select></label></div>
      <div class="row">${inp.ct === 'other' ? field('حدد نوع العميل', 'ctOther', inp.ctOther, 'text', 'maxlength="60"') : ''}${inp.sv === 'custom' ? field('صف الخدمة', 'svOther', inp.svOther, 'text', 'maxlength="80"') : ''}${field('عنوان المشروع (اختياري)', 'title', inp.title, 'text', 'maxlength="90" placeholder="مثال: إعلان افتتاح المطعم"')}</div>
    </fieldset>
    <fieldset><legend>${ic('i-cal')}أيام العمل</legend>
      <div class="row">${field('التصوير', 'sd', inp.sd, 'number')}${field('المونتاج', 'ed', inp.ed, 'number')}${field('تصحيح الألوان', 'cd', inp.cd, 'number')}${field('التحضير والسيناريو', 'pd', inp.pd, 'number')}${field('الإخراج', 'dd', inp.dd, 'number')}</div>
      <p class="hint">اختيار الخدمة يعبّي أيام مقترحة. بدّلها حسب المشروع الحقيقي.</p></fieldset>
    <fieldset><legend>${ic('i-spark')}المعاملات والخصم</legend>
      <div class="row"><label>حقوق الاستخدام<select name="us">${s.usage.map(x => opt(x.id, x.n + ' ×' + x.m, x.id === inp.us)).join('')}</select></label>
        <label>الاستعجال<select name="ru">${s.rush.map(x => opt(x.id, x.n, x.id === inp.ru)).join('')}</select></label>
        <label>حجم المشروع<select name="sz">${s.size.map(x => opt(x.id, x.n + ' ×' + x.m, x.id === inp.sz)).join('')}</select></label>
        ${field('خصم %', 'disc', inp.disc, 'number', 'max="90"')}</div>
      ${isRepeat(inp.clientId) ? `<p class="hint">${icon('i-spark')} عميل دائم. <button class="btn gh sm" type="button" data-a="loyalty">تطبيق خصم الوفاء ${s.loyaltyPct}%</button></p>` : ''}</fieldset>
    <fieldset><legend>${ic('i-flow')}التكاليف الإضافية</legend>
      <div class="row">${field('مساعدون (عدد)', 'tm', inp.tm, 'number')}${field('التنقل ذهابا وإيابا (كم)', 'km', inp.km, 'number')}${field('ليالي المبيت', 'nt', inp.nt, 'number')}${field('كراء معدات (دج)', 'rent', inp.rent, 'number')}${field('مصاريف أخرى (دج)', 'ex', inp.ex, 'number')}</div>
      ${db.equipment.length ? `<p class="hint">المعدات المستعملة (يُحسب استهلاكها في التكلفة):</p><div class="chips">${chips(db.equipment, inp.eq || [], 'eq', x => da(eqWear(x)) + '/يوم')}</div>` : `<p class="hint">أضف معداتك في <a href="#expenses/equipment" style="color:var(--acc)">المصاريف والمعدات</a> ليُحسب استهلاكها تلقائيا.</p>`}
    </fieldset>
    <fieldset><legend>${ic('i-plus')}خدمات إضافية</legend><div class="chips">${chips(s.addons, inp.ad || [], 'ad', x => da(x.p))}</div></fieldset>
    <fieldset><legend>${ic('i-crown')}الباقات والميزانية</legend>
      <div class="row"><label>طريقة التسعير<select name="bm">${opt('est', 'حسب تقدير العمل', inp.bm !== 'budget')}${opt('budget', 'حسب ميزانية العميل', inp.bm === 'budget')}</select></label>
        ${inp.bm === 'budget' ? field('ميزانية العميل (دج)', 'bud', inp.bud, 'number') : ''}</div>
      <div class="row" style="margin-top:12px">${s.pk.map((p, i) => `<label>محتوى باقة ${esc(p.n)} (سطر لكل عنصر)<textarea name="inc${i}" rows="4">${esc((inp.inc[i] || []).join('\n'))}</textarea></label>`).join('')}</div>
      <div class="row">${s.pk.map((p, i) => field(`سعر يدوي لـ${esc(p.n)} (اختياري)`, 'ov' + i, num(inp.ov[i]) || '', 'number', 'placeholder="تلقائي"')).join('')}</div>
      <p class="hint">اترك السعر اليدوي فارغا ليُحسب تلقائيا. <button class="btn gh sm" type="button" data-a="resetPk">إعادة الباقات للوضع التلقائي</button></p></fieldset>
    <fieldset><legend>${ic('i-doc')}شروط العرض</legend>
      <div class="row">${field('نسبة العربون %', 'dep', inp.dep, 'number', 'max="100"')}${field('صلاحية العرض (أيام)', 'val', inp.val, 'number')}</div>
      <div class="row">${field('ملاحظات للعميل', 'notes', inp.notes, 'textarea')}${field('شروط خاصة بالمشروع', 'terms', inp.terms, 'textarea')}</div></fieldset>
  </form>
  <div class="res" id="res"></div></div>`;
  const f = $('#cf');
  f.addEventListener('input', e => { readCalc(); if (['ct', 'bm'].includes(e.target.name)) { keepDraft(); vCalc(); return; } paintRes(); keepDraft(); });
  f.addEventListener('change', e => {
    if (e.target.name === 'sv') { const sv = svcOf(e.target.value), keep = { clientId: draft.clientId, title: draft.title, notes: draft.notes, terms: draft.terms, disc: draft.disc, us: draft.us, ru: draft.ru, sz: draft.sz };
      draft = newInput(sv.id, keep); if (!draft.clientId || !byId(db.clients, draft.clientId)?.type) draft.ct = sv.cl || draft.ct; else draft.ct = byId(db.clients, draft.clientId).type; keepDraft(); vCalc(); }
    else if (e.target.name === 'clientId') { readCalc(); const c = byId(db.clients, draft.clientId); if (c && c.type) draft.ct = c.type; keepDraft(); vCalc(); }
    else if (e.target.name === 'eq' || e.target.name === 'ad') { readCalc(); paintRes(); keepDraft(); }
  });
  paintRes(true);
}
function readCalc() {
  const f = $('#cf'); if (!f) return; const d = draft;
  ['clientId', 'ct', 'sv', 'us', 'ru', 'sz', 'bm', 'title', 'notes', 'terms', 'ctOther', 'svOther'].forEach(k => { const el = f.elements[k]; if (el) d[k] = el.value.trim ? el.value.trim() : el.value; });
  ['sd', 'ed', 'cd', 'pd', 'dd', 'tm', 'km', 'nt', 'rent', 'ex', 'disc', 'bud', 'dep', 'val'].forEach(k => { const el = f.elements[k]; if (el) d[k] = num(el.value); });
  d.eq = $$('input[name="eq"]:checked', f).map(x => x.value); d.ad = $$('input[name="ad"]:checked', f).map(x => x.value);
  d.inc = [0, 1, 2].map(i => (f.elements['inc' + i]?.value || '').split('\n').map(x => x.trim()).filter(Boolean));
  d.ov = [0, 1, 2].map(i => num(f.elements['ov' + i]?.value));
}
function paintRes(first) {
  const s = S(), inp = draft, c = compute(inp), res = $('#res'); if (!res) return;
  const pkI = ['i-lens', 'i-spark', 'i-crown'];
  const sugg = [];
  if (c.note) sugg.push(c.note);
  if (c.below) sugg.push(`السعر تحت الحد الأدنى بـ ${da(c.floor - c.price)}. ارفع السعر أو قلّل نطاق العمل.`);
  else sugg.push(`السعر المناسب لهذا المشروع: باقة ${s.pk[1].n} بـ ${da(c.prices[1])}، وهي الأكثر توازنا بين القيمة والربح.`);
  if (isRepeat(inp.clientId) && !num(inp.disc)) sugg.push(`عميل دائم: يمكن منحه خصم وفاء ${s.loyaltyPct}% (أثره على الربح حوالي ${da(r500(c.prices[c.pk] * s.loyaltyPct / 100))}).`);
  const up = s.addons.filter(a => !(inp.ad || []).includes(a.id)).slice(0, 4);
  const was = res.innerHTML === '';
  res.innerHTML = `<div class="slate"><div class="k">${icon('i-spark', 'i ig')}السعر المقترح — باقة ${esc(s.pk[c.pk].n)}</div>
      <div class="big"><span id="tot">${was ? 0 : fmt(c.price)}</span><small>دج</small></div>
      <div class="sub"><span>العربون ${num(inp.dep)}%: <b class="num">${da(c.dep)}</b></span><span>المتبقي: <b class="num">${da(c.rem)}</b></span></div>
      <span class="bd ${c.below ? 'bad' : 'ok'}" style="margin-top:10px">${c.below ? 'تحت الحد الأدنى بـ ' + da(c.floor - c.price) : 'فوق الحد الأدنى بـ ' + da(c.price - c.floor)}</span></div>
    <div class="acts" style="margin:-4px 0 12px"><button type="button" class="btn" data-a="calcInvoice" style="flex:1;justify-content:center">${icon('i-money')}فاتورة للعميل</button><button type="button" class="btn gh" data-a="calcQuotePdf" style="flex:1;justify-content:center">${icon('i-print')}عرض سعر PDF</button></div>
    <div class="pkgs">${s.pk.map((p, i) => `<button type="button" class="pkg" data-a="pickPk" data-id="${i}" aria-pressed="${i === c.pk}">${i === 1 ? '<span class="tag">الأكثر توازنا</span>' : ''}<span class="ic">${icon(pkI[i])}</span>${esc(p.n)}<b>${fmt(c.prices[i])}</b><small>${i === 1 ? 'مرجعية' : (c.prices[i] - c.prices[1] > 0 ? '+' : '') + fmt(c.prices[i] - c.prices[1])}</small></button>`).join('')}</div>
    <div class="card"><h3>${ic('i-crown')}الفرق بين الباقات</h3><div class="tw"><table><tr>${s.pk.map(p => `<th>${esc(p.n)}</th>`).join('')}</tr><tr>${[0, 1, 2].map(i => `<td><ul style="margin:0;padding-inline-start:16px">${(inp.inc[i] || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></td>`).join('')}</tr></table></div></div>
    <div class="card" style="margin-top:12px"><h3>${ic('i-money')}التكلفة والربح (داخلي)</h3><div class="kv">
      <span>التكاليف المباشرة</span><span>${da(c.direct)}</span><span>حصة المصاريف الثابتة</span><span>${da(c.overhead)}</span>
      <span>التكلفة الفعلية</span><span>${da(c.cost)}</span><span><b>الربح الصافي</b></span><span><b style="color:${c.profit < 0 ? 'var(--warn)' : 'var(--gold)'}">${da(c.profit)}</b></span>
      <span>هامش الربح</span><span>${Math.round(c.margin * 100)}%</span><span>الحد الأدنى للمشروع</span><span>${da(c.floor)}</span>
      ${c.disc ? `<span>أثر الخصم ${c.disc}% على الربح</span><span style="color:var(--warn)">−${da(c.discLoss)}</span>` : ''}</div></div>
    <div class="card" style="margin-top:12px"><h3>${ic('i-spark')}اقتراحات</h3>${sugg.map(x => `<p class="hint" style="margin:4px 0">• ${esc(x)}</p>`).join('')}
      ${up.length ? `<p class="hint" style="margin-top:10px">إضافات يمكن اقتراحها على العميل:</p><div class="chips">${up.map(a => `<button type="button" class="btn gh sm" data-a="addAddon" data-id="${esc(a.id)}">${icon('i-plus')}${esc(a.n)} · ${da(a.p)}</button>`).join('')}</div>` : ''}</div>
    <div class="card" style="margin-top:12px"><h3>${ic('i-calc')}تفاصيل الحساب</h3><div class="tw"><table>
      <tr><td>العمل (${fmt(c.days)} يوم)</td><td class="n">${da(c.work)}</td></tr><tr><td>المعامل الإجمالي</td><td class="n">×${(Math.round(c.mult * 100) / 100)}</td></tr>
      <tr><td>المساعدون</td><td class="n">${da(c.asst)}</td></tr><tr><td>التنقل والمبيت</td><td class="n">${da(c.travel + c.nights)}</td></tr>
      <tr><td>كراء ومصاريف أخرى</td><td class="n">${da(c.rent + c.other)}</td></tr><tr><td>استهلاك المعدات</td><td class="n">${da(c.wear)}</td></tr>
      <tr><td>الإضافات</td><td class="n">${da(c.addT)}</td></tr></table></div></div>`;
  const el = $('#tot');
  if (first || was) countTo(el, c.price, 1500, false); else { el.textContent = fmt(c._prev ?? c.price); }
  if (!first && !was) { const prev = paintRes.last ?? c.price; el.textContent = fmt(prev); if (prev !== c.price) { el.parentElement.classList.remove('pop'); void el.offsetWidth; el.parentElement.classList.add('pop'); } countTo(el, c.price, 600, true); }
  paintRes.last = c.price;
}
function buildQuote(asNew) {
  readCalc(); const inp = clone(draft), c = compute(inp), t = today();
  const cl = byId(db.clients, inp.clientId);
  const snap = { price: c.price, prices: c.prices, cost: c.cost, profit: c.profit, dep: c.dep, rem: c.rem, floor: c.floor, days: c.days, svc: svcLabel(inp), pkName: S().pk[c.pk].n,
    ctName: inp.ct === 'other' ? inp.ctOther : (byId(S().clientTypes, inp.ct) || {}).n || '', adds: c.adds.map(a => ({ n: a.n, p: a.p })), direct: c.direct, overhead: c.overhead, margin: c.margin };
  let q = !asNew && editingId ? byId(db.quotes, editingId) : null;
  if (q) { Object.assign(q, { inp, snap, clientId: inp.clientId, clientName: cl ? cl.name : q.clientName, expiry: addDays(q.date, num(inp.val) || 7), updated: t }); }
  else { q = { id: uid(), no: nextNo('MV'), date: t, expiry: addDays(t, num(inp.val) || 7), status: 'draft', inp, snap, clientId: inp.clientId, clientName: cl ? cl.name : '', projectId: '', briefId: inp.briefId || '' }; db.quotes.unshift(q); }
  if (monthLoad(ym(t)) + c.days > num(S().capacity)) setTimeout(() => toast(`تنبيه: هذا المشروع يرفع ضغط العمل هذا الشهر فوق ${S().capacity} يوم.`, true), 2900);
  save(); editingId = q.id; keepDraft(); return q;
}

/* ========== Quotes ========== */
let qFilter = { s: '', st: '' };
function quoteText(q) {
  const s = S(), i = q.inp;
  return `السلام عليكم${q.clientName ? ' ' + q.clientName : ''}،\n\nعرض السعر رقم ${q.no} من ${s.biz.name}:\n` + (q.snap.ctName ? `نوع العميل: ${q.snap.ctName}\n` : '') +
    `الخدمة: ${q.snap.svc} (باقة ${q.snap.pkName})\n` + (i.title ? `المشروع: ${i.title}\n` : '') + `السعر: ${da(q.snap.price)}\n` +
    `هامش الجدية لتأكيد الحجز (${num(i.dep)}%): ${da(q.snap.dep)}، والباقي ${da(q.snap.rem)} عند التسليم.\n` +
    `يشمل: ${(i.inc[i.pk] || []).join('، ')}${q.snap.adds.length ? '، ' + q.snap.adds.map(a => a.n).join('، ') : ''}.\n` +
    `العرض صالح حتى ${fdate(q.expiry)}.\n\nنتشرف بالعمل معكم.`;
}
function vQuotes(arg) {
  const qs = db.quotes.filter(q => (!qFilter.st || q.status === qFilter.st) && (!qFilter.s || (q.no + ' ' + q.clientName + ' ' + q.snap.svc + ' ' + (q.inp.title || '')).toLowerCase().includes(qFilter.s.toLowerCase())));
  view.innerHTML = head('عروض الأسعار', `${db.quotes.length} عرض · القيمة الإجمالية ${da(sum(db.quotes, q => q.snap.price))}`, `<a class="btn" href="#calc" data-a="newQuote">${icon('i-plus')}عرض جديد</a>`) +
    `<div class="filters"><label>${''}<input id="qs" placeholder="ابحث برقم العرض أو اسم العميل أو الخدمة" value="${esc(qFilter.s)}" aria-label="بحث"></label>
     <label><select id="qst" aria-label="الحالة"><option value="">كل الحالات</option>${Object.keys(QST).map(k => opt(k, QST[k], k === qFilter.st)).join('')}</select></label></div>
    <div class="list">${qs.length ? qs.map(q => `<article class="card item" id="q-${q.id}"${arg === q.id ? ' style="border-color:var(--acc)"' : ''}>
      <div><h3><span class="num">${esc(q.no)}</span><span class="bd st-${q.status}">${QST[q.status]}</span>${esc(q.clientName || 'بدون عميل')}</h3>
      <div class="meta"><span>${esc(q.snap.svc)} · باقة ${esc(q.snap.pkName)}</span><span>أُنشئ ${fdate(q.date)}</span><span>صالح حتى ${fdate(q.expiry)}</span>${q.projectId ? '<span>محوّل إلى مشروع</span>' : ''}</div></div>
      <div class="amt">${da(q.snap.price)}<div class="hint" style="margin:0">ربح ${da(q.snap.profit)}</div></div>
      <div class="acts"><a class="btn sm" href="#calc/q:${q.id}">${icon('i-edit')}فتح وتعديل</a>
        <select class="btn gh sm" data-ch="qstatus" data-id="${q.id}" aria-label="تغيير الحالة" style="width:auto;margin:0">${Object.keys(QST).map(k => opt(k, QST[k], k === q.status)).join('')}</select>
        <button class="btn gh sm" data-a="qPdf" data-id="${q.id}">${icon('i-print')}PDF للعميل</button><button class="btn gh sm" data-a="qPdfIn" data-id="${q.id}">${icon('i-print')}نسخة داخلية</button>
        <button class="btn gh sm" data-a="qWa" data-id="${q.id}">${icon('i-wa')}واتساب</button><button class="btn gh sm" data-a="qMail" data-id="${q.id}">${icon('i-mail')}بريد</button>
        <button class="btn gh sm" data-a="qInvoice" data-id="${q.id}">${icon('i-money')}فاتورة</button><button class="btn gh sm" data-a="qDup" data-id="${q.id}">${icon('i-copy')}نسخ</button>
        ${q.status === 'accepted' && !q.projectId ? `<button class="btn sm" data-a="qToProject" data-id="${q.id}">${icon('i-film')}تحويل إلى مشروع</button>` : ''}
        ${q.status === 'accepted' ? `<button class="btn gh sm" data-a="qContract" data-id="${q.id}">${icon('i-sign')}عقد</button>` : ''}
        <button class="btn dg sm" data-a="qDel" data-id="${q.id}">${icon('i-trash')}حذف</button></div></article>`).join('')
      : emptyState('i-doc', db.quotes.length ? 'لا توجد نتائج لهذا البحث.' : 'لا توجد عروض أسعار بعد. أنشئ أول عرض من الحاسبة.', `<a class="btn" href="#calc">${icon('i-plus')}عرض جديد</a>`)}</div>`;
  $('#qs').oninput = e => { qFilter.s = e.target.value; const p = e.target.selectionStart; vQuotes(); const n = $('#qs'); n.focus(); n.setSelectionRange(p, p); };
  $('#qst').onchange = e => { qFilter.st = e.target.value; vQuotes(); };
  if (arg) setTimeout(() => $('#q-' + arg)?.scrollIntoView({ block: 'center', behavior: RM ? 'auto' : 'smooth' }), 100);
}

/* ========== Clients ========== */
let cFilter = '';
function clientForm(c = {}) {
  return `<div class="row">${field('الاسم الكامل *', 'name', c.name, 'text', 'required maxlength="80"')}${field('رقم الهاتف', 'phone', c.phone, 'tel', 'maxlength="20"')}</div>
   <div class="row">${field('المؤسسة', 'org', c.org, 'text', 'maxlength="80"')}${field('البريد الإلكتروني', 'email', c.email, 'email', 'maxlength="80"')}</div>
   <div class="row">${selField('نوع العميل', 'type', optsGrouped(S().clientTypes, c.type || 'ind'))}${field('العنوان', 'address', c.address, 'text', 'maxlength="120"')}</div>
   <div class="row">${field('ملاحظات', 'notes', c.notes, 'textarea')}</div>`;
}
function editClient(id, after) {
  const c = id ? byId(db.clients, id) : null;
  const d = openDlg(c ? 'تعديل العميل' : 'عميل جديد', clientForm(c || {}), `<button class="btn" type="button" id="csave">${icon('i-check')}حفظ</button><button class="btn gh" type="button" data-close2>إلغاء</button>`);
  $('[data-close2]', d).onclick = () => d.close();
  $('#csave', d).onclick = () => { const f = formData($('.db', d)); if (!f.name) { $('[name=name]', d).focus(); toast('اكتب اسم العميل', true); return; }
    let x = c; if (x) Object.assign(x, f); else { x = { id: uid(), created: today(), ...f }; db.clients.unshift(x); }
    db.quotes.forEach(q => { if (q.clientId === x.id) q.clientName = x.name; });
    save(); d.close(); toast(c ? 'تم تعديل بيانات العميل' : 'تمت إضافة العميل'); after ? after(x) : route(); };
}
function clientStats(id) { const qs = db.quotes.filter(q => q.clientId === id), ps = db.projects.filter(p => p.clientId === id);
  return { qs, ps, value: sum(ps.filter(p => p.status !== 'cancelled'), p => p.price), paid: sum(ps, paid), debt: sum(ps.filter(p => p.status !== 'cancelled'), p => Math.max(0, num(p.price) - paid(p))) }; }
function vClients() {
  const list = db.clients.filter(c => !cFilter || (c.name + ' ' + (c.phone || '') + ' ' + (c.org || '') + ' ' + (c.email || '')).toLowerCase().includes(cFilter.toLowerCase()));
  view.innerHTML = head('العملاء', `${db.clients.length} عميل`, `<button class="btn" data-a="newClient">${icon('i-plus')}عميل جديد</button>`) +
    `<div class="filters"><input id="cs" placeholder="ابحث بالاسم أو الهاتف أو المؤسسة" value="${esc(cFilter)}" aria-label="بحث"></div>
    <div class="list">${list.length ? list.map(c => { const st = clientStats(c.id); return `<article class="card item">
      <div><h3>${esc(c.name)}${isRepeat(c.id) ? '<span class="bd st-accepted">عميل دائم</span>' : ''}</h3>
      <div class="meta">${c.org ? `<span>${esc(c.org)}</span>` : ''}${c.phone ? `<span dir="ltr">${esc(c.phone)}</span>` : ''}${c.email ? `<span>${esc(c.email)}</span>` : ''}<span>${esc((byId(S().clientTypes, c.type) || {}).n || '')}</span><span>${st.qs.length} عرض · ${st.ps.length} مشروع</span></div></div>
      <div class="amt">${da(st.value)}${st.debt ? `<div class="hint" style="margin:0;color:var(--warn)">دين ${da(st.debt)}</div>` : ''}</div>
      <div class="acts"><button class="btn sm" data-a="clientView" data-id="${c.id}">${icon('i-users')}الملف</button><a class="btn gh sm" href="#calc/c:${c.id}">${icon('i-calc')}عرض سعر</a>
        <button class="btn gh sm" data-a="clientEdit" data-id="${c.id}">${icon('i-edit')}تعديل</button>${c.phone ? `<button class="btn gh sm" data-a="clientWa" data-id="${c.id}">${icon('i-wa')}واتساب</button>` : ''}
        <button class="btn dg sm" data-a="clientDel" data-id="${c.id}">${icon('i-trash')}حذف</button></div></article>`; }).join('')
      : emptyState('i-users', db.clients.length ? 'لا توجد نتائج.' : 'لا يوجد عملاء بعد.', `<button class="btn" data-a="newClient">${icon('i-plus')}أضف أول عميل</button>`)}</div>`;
  $('#cs').oninput = e => { cFilter = e.target.value; const p = e.target.selectionStart; vClients(); const n = $('#cs'); n.focus(); n.setSelectionRange(p, p); };
}
function clientView(id) {
  const c = byId(db.clients, id); if (!c) return; const st = clientStats(id), br = db.briefs.filter(b => b.clientId === id);
  openDlg(esc(c.name), `<div class="kv" style="margin-bottom:12px"><span>المؤسسة</span><span>${esc(c.org || '—')}</span><span>الهاتف</span><span dir="ltr">${esc(c.phone || '—')}</span><span>البريد</span><span>${esc(c.email || '—')}</span>
      <span>قيمة التعامل</span><span>${da(st.value)}</span><span>المدفوع</span><span>${da(st.paid)}</span><span>الديون</span><span>${da(st.debt)}</span></div>
    ${c.notes ? `<p class="hint">${esc(c.notes)}</p>` : ''}
    <h3>عروض الأسعار</h3>${st.qs.length ? `<table>${st.qs.map(q => `<tr><td><a href="#quotes/${q.id}" style="color:var(--acc)">${esc(q.no)}</a></td><td>${esc(q.snap.svc)}</td><td><span class="bd st-${q.status}">${QST[q.status]}</span></td><td class="n">${da(q.snap.price)}</td></tr>`).join('')}</table>` : '<p class="hint">لا توجد عروض.</p>'}
    <h3>المشاريع</h3>${st.ps.length ? `<table>${st.ps.map(p => `<tr><td><a href="#projects/${p.id}" style="color:var(--acc)">${esc(p.title)}</a></td><td>${PSTATUS[p.status]}</td><td><span class="bd st-${payState(p)}">${PAYST[payState(p)]}</span></td><td class="n">${da(p.price)}</td></tr>`).join('')}</table>` : '<p class="hint">لا توجد مشاريع.</p>'}
    <h3>البريف</h3>${br.length ? br.map(b => `<p style="margin:4px 0"><a href="#briefs/${b.id}" style="color:var(--acc)">${esc(b.no)}</a> · ${esc(b.idea || '').slice(0, 60)}</p>`).join('') : '<p class="hint">لا يوجد.</p>'}`,
    `<a class="btn" href="#calc/c:${c.id}">${icon('i-calc')}عرض سعر جديد</a><button class="btn gh" type="button" data-a="clientEdit" data-id="${c.id}">${icon('i-edit')}تعديل</button>`);
}

/* ========== Projects ========== */
let pFilter = { st: 'active', sort: 'due' };
const DEFTASKS = ['اجتماع التحضير وتحديد الرؤية', 'معاينة المكان وتجهيز المعدات', 'يوم التصوير', 'المونتاج الأولي', 'إرسال النسخة للمراجعة', 'التعديلات النهائية', 'التسليم وأرشفة الملفات'];
function newProjectFromQuote(q) {
  const t = today(), p = { id: uid(), no: nextNo('PR'), title: (q.inp.title || q.snap.svc) + (q.clientName ? ' — ' + q.clientName : ''), clientId: q.clientId, clientName: q.clientName, quoteId: q.id,
    price: q.snap.price, depositPct: num(q.inp.dep), start: t, due: addDays(t, 14), payDue: addDays(t, 14), stage: 'prep', status: 'active', plannedDays: q.snap.days, actualDays: 0,
    tasks: DEFTASKS.map(x => ({ t: x, d: false })), notes: '', payments: [] };
  db.projects.unshift(p); q.projectId = p.id; q.status = 'accepted';
  if (monthLoad(ym(t)) > num(S().capacity)) setTimeout(() => toast('تنبيه: ضغط العمل هذا الشهر تجاوز القدرة المتاحة.', true), 2900);
  save(); return p;
}
function vProjects(arg) {
  const t = today();
  let ps = db.projects.filter(p => !pFilter.st || p.status === pFilter.st);
  ps.sort((a, b) => (pFilter.sort === 'start' ? (a.start || '').localeCompare(b.start || '') : (a.due || '9').localeCompare(b.due || '9')));
  const cap = num(S().capacity), l = monthLoad(ym(t));
  view.innerHTML = head('المشاريع', `${db.projects.filter(p => p.status === 'active').length} مشروع قيد التنفيذ · ضغط هذا الشهر ${fmt(l)} من ${fmt(cap)} يوم`, `<button class="btn" data-a="newProject">${icon('i-plus')}مشروع جديد</button>`) +
    `<div class="filters"><select id="pst" aria-label="الحالة"><option value="">كل الحالات</option>${Object.keys(PSTATUS).map(k => opt(k, PSTATUS[k], k === pFilter.st)).join('')}</select>
      <select id="psort" aria-label="الترتيب">${opt('due', 'حسب موعد التسليم', pFilter.sort === 'due')}${opt('start', 'حسب تاريخ البداية', pFilter.sort === 'start')}</select></div>
    <div class="list">${ps.length ? ps.map(p => { const pd = paid(p), rem = num(p.price) - pd, ps_ = payState(p), dd = p.due ? diffDays(t, p.due) : null, si = Object.keys(PSTAGE).indexOf(p.stage);
      return `<article class="card item"${arg === p.id ? ' style="border-color:var(--acc)"' : ''} id="p-${p.id}"><div><h3>${esc(p.title)}<span class="bd st-${p.status}">${PSTATUS[p.status]}</span><span class="bd st-${ps_}">${PAYST[ps_]}</span></h3>
        <div class="meta"><span>${esc(p.no || '')}</span><span>${icon('i-cal')} ${fdate(p.start)} ← ${fdate(p.due)}</span>${p.status === 'active' && dd !== null ? `<span style="color:${dd < 0 ? 'var(--warn)' : dd <= 3 ? 'var(--amber)' : 'inherit'}">${dd < 0 ? 'متأخر ' + (-dd) + ' يوم' : dd === 0 ? 'التسليم اليوم' : 'باقي ' + dd + ' يوم'}</span>` : ''}<span>المرحلة: ${PSTAGE[p.stage]}</span></div>
        <div class="steps" aria-label="مراحل المشروع">${Object.keys(PSTAGE).slice(0, 5).map((k, i) => `<i class="${i <= si ? 'on' : ''}" title="${PSTAGE[k]}"></i>`).join('')}</div></div>
        <div class="amt">${da(p.price)}<div class="hint" style="margin:0">مدفوع ${da(pd)}${rem > 0 ? ' · باقي ' + da(rem) : ''}</div></div>
        <div class="acts"><button class="btn sm" data-a="projOpen" data-id="${p.id}">${icon('i-edit')}فتح</button><button class="btn gh sm" data-a="projPay" data-id="${p.id}">${icon('i-money')}تسجيل دفعة</button>
          <button class="btn gh sm" data-a="projStatement" data-id="${p.id}">${icon('i-print')}السجل المالي</button><button class="btn gh sm" data-a="pInvoice" data-id="${p.id}">${icon('i-money')}فاتورة</button>${p.quoteId ? `<button class="btn gh sm" data-a="qContract" data-id="${p.quoteId}">${icon('i-sign')}عقد</button>` : ''}
          <button class="btn dg sm" data-a="projDel" data-id="${p.id}">${icon('i-trash')}حذف</button></div></article>`; }).join('')
      : emptyState('i-film', 'لا توجد مشاريع بهذه الحالة. حوّل عرضا مقبولا إلى مشروع أو أنشئ مشروعا يدويا.', `<button class="btn" data-a="newProject">${icon('i-plus')}مشروع جديد</button>`)}</div>`;
  $('#pst').onchange = e => { pFilter.st = e.target.value; vProjects(); };
  $('#psort').onchange = e => { pFilter.sort = e.target.value; vProjects(); };
  if (arg) { const p = byId(db.projects, arg); if (p) { if (p.status !== pFilter.st && pFilter.st) { pFilter.st = ''; vProjects(arg); return; } setTimeout(() => projOpen(arg), 120); } }
}
function projOpen(id, isNew) {
  const p = id ? byId(db.projects, id) : { id: uid(), no: nextNo('PR'), title: '', clientId: '', price: 0, depositPct: S().depositPct, start: today(), due: addDays(today(), 14), payDue: addDays(today(), 14), stage: 'prep', status: 'active', plannedDays: 1, actualDays: 0, tasks: DEFTASKS.map(x => ({ t: x, d: false })), notes: '', payments: [], _new: true };
  const pd = paid(p), exps = db.expenses.filter(x => x.projectId === p.id), ex = sum(exps, x => x.amount);
  const d = openDlg(p._new ? 'مشروع جديد' : esc(p.title), `
    <div class="row">${field('عنوان المشروع *', 'title', p.title, 'text', 'maxlength="100"')}${selField('العميل', 'clientId', '<option value="">—</option>' + db.clients.map(c => opt(c.id, c.name, c.id === p.clientId)).join(''))}</div>
    <div class="row">${field('تاريخ البداية', 'start', p.start, 'date')}${field('موعد التسليم', 'due', p.due, 'date')}${field('آخر أجل للدفع', 'payDue', p.payDue || p.due, 'date')}</div>
    <div class="row">${selField('المرحلة', 'stage', Object.keys(PSTAGE).map(k => opt(k, PSTAGE[k], k === p.stage)).join(''))}${selField('الحالة', 'status', Object.keys(PSTATUS).map(k => opt(k, PSTATUS[k], k === p.status)).join(''))}
      ${field('الأيام المخططة', 'plannedDays', p.plannedDays, 'number')}${field('أيام العمل الفعلية', 'actualDays', p.actualDays, 'number')}</div>
    <div class="row">${field('السعر المتفق عليه (دج)', 'price', p.price, 'number')}${field('نسبة العربون %', 'depositPct', p.depositPct, 'number')}</div>
    <div class="row">${field('ملاحظات', 'notes', p.notes, 'textarea')}</div>
    <h3 style="margin-top:16px">المهام</h3><div id="tasks">${(p.tasks || []).map((x, i) => `<div class="task${x.d ? ' done' : ''}"><input type="checkbox" data-ti="${i}"${x.d ? ' checked' : ''} aria-label="تم"><span>${esc(x.t)}</span><button type="button" class="btn dg sm ic-only" data-tdel="${i}" aria-label="حذف المهمة">${icon('i-trash')}</button></div>`).join('')}</div>
    <div class="row" style="margin-top:8px"><input id="tnew" placeholder="مهمة جديدة" aria-label="مهمة جديدة" style="margin:0"><button type="button" class="btn gh" id="tadd">${icon('i-plus')}إضافة مهمة</button></div>
    ${p._new ? '' : `<h3 style="margin-top:16px">السجل المالي</h3>
    <div class="kv"><span>السعر</span><span>${da(p.price)}</span><span>العربون المطلوب (${num(p.depositPct)}%)</span><span>${da(r500(num(p.price) * num(p.depositPct) / 100))}</span>
      <span>المدفوع</span><span>${da(pd)}</span><span>المتبقي</span><span style="color:${num(p.price) - pd > 0 ? 'var(--warn)' : 'var(--ok)'}">${da(Math.max(0, num(p.price) - pd))}</span>
      <span>مصاريف المشروع</span><span>${da(ex)}</span><span><b>ربح المشروع</b></span><span><b>${da(num(p.price) - ex)}</b></span></div>
    <table style="margin-top:8px"><tr><th>التاريخ</th><th>النوع</th><th>ملاحظة</th><th class="n">المبلغ</th><th></th></tr>${(p.payments || []).map((x, i) => `<tr><td>${fdate(x.date)}</td><td>${x.type === 'deposit' ? 'عربون' : 'دفعة'}</td><td>${esc(x.note || '')}</td><td class="n">${da(x.amount)}</td><td><button type="button" class="btn dg sm ic-only" data-pdel="${i}" aria-label="حذف الدفعة">${icon('i-trash')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="hint">لا توجد دفعات.</td></tr>'}</table>
    <div class="row" style="margin-top:8px"><input id="payA" type="number" inputmode="decimal" min="0" placeholder="المبلغ" aria-label="المبلغ" style="margin:0"><input id="payD" type="date" value="${today()}" aria-label="التاريخ" style="margin:0">
      <select id="payT" aria-label="النوع" style="margin:0">${opt('deposit', 'عربون', !(p.payments || []).length)}${opt('payment', 'دفعة', (p.payments || []).length)}</select><input id="payN" placeholder="ملاحظة" aria-label="ملاحظة" style="margin:0"><button type="button" class="btn" id="payAdd">${icon('i-plus')}تسجيل الدفعة</button></div>
    ${exps.length ? `<h3 style="margin-top:16px">مصاريف مرتبطة</h3><table>${exps.map(x => `<tr><td>${fdate(x.date)}</td><td>${esc(ECAT[x.cat] || '')}</td><td>${esc(x.note || '')}</td><td class="n">${da(x.amount)}</td></tr>`).join('')}</table>` : ''}`}`,
    `<button class="btn" type="button" id="psave">${icon('i-check')}حفظ</button>${p._new ? '' : `<button class="btn gh" type="button" data-a="projStatement" data-id="${p.id}">${icon('i-print')}طباعة السجل المالي</button><button class="btn gh" type="button" data-a="newExpense" data-id="${p.id}">${icon('i-wallet')}مصروف للمشروع</button>`}`);
  const collect = () => { const f = formData($('.db', d)); ['title', 'clientId', 'start', 'due', 'payDue', 'stage', 'status', 'notes'].forEach(k => { if (f[k] !== undefined) p[k] = f[k]; }); ['plannedDays', 'actualDays', 'price', 'depositPct'].forEach(k => p[k] = num(f[k])); p.clientName = clientName(p.clientId) || p.clientName || ''; };
  const persist = () => { if (p._new) { delete p._new; db.projects.unshift(p); } save(); };
  $('#psave', d).onclick = () => { collect(); if (!p.title) { toast('اكتب عنوان المشروع', true); return; } persist(); d.close(); toast('تم حفظ المشروع'); route(); };
  $('#tadd', d).onclick = () => { const v = $('#tnew', d).value.trim(); if (!v) return; collect(); p.tasks.push({ t: v, d: false }); if (!p._new) save(); projReopen(p); };
  $$('[data-ti]', d).forEach(el => el.onchange = () => { p.tasks[+el.dataset.ti].d = el.checked; el.parentElement.classList.toggle('done', el.checked); if (!p._new) save(); });
  $$('[data-tdel]', d).forEach(el => el.onclick = () => { collect(); p.tasks.splice(+el.dataset.tdel, 1); if (!p._new) save(); projReopen(p); });
  if (!p._new) {
    $('#payAdd', d).onclick = () => { const a = num($('#payA', d).value); if (!a) { toast('اكتب مبلغ الدفعة', true); return; } collect();
      p.payments.push({ id: uid(), date: $('#payD', d).value || today(), amount: a, type: $('#payT', d).value, note: $('#payN', d).value.trim() }); save(); toast('تم تسجيل الدفعة'); projReopen(p); };
    $$('[data-pdel]', d).forEach(el => el.onclick = async () => { if (!await ask('حذف هذه الدفعة من السجل؟', { ok: 'حذف', danger: true })) return; p.payments.splice(+el.dataset.pdel, 1); save(); toast('تم حذف الدفعة'); projReopen(p); });
  }
  function projReopen(x) { if (x._new) { projOpenNew(x); } else projOpen(x.id); }
}
function projOpenNew(p) { /* reopen unsaved new project keeping typed fields */ const keep = p; db.projects.unshift(keep); delete keep._new; save(); projOpen(keep.id); }

/* ========== Briefs ========== */
const BF = [['idea', 'فكرة المشروع', 'textarea'], ['goal', 'الهدف من الفيديو', 'textarea'], ['audience', 'الجمهور المستهدف', 'text'], ['platform', 'منصة النشر', 'text'],
  ['duration', 'مدة الفيديو المطلوبة', 'text'], ['shootType', 'نوع التصوير', 'text'], ['style', 'الأسلوب البصري المطلوب', 'textarea'], ['refs', 'المرجعيات والأمثلة (روابط)', 'textarea'],
  ['budget', 'الميزانية التقريبية (دج)', 'number'], ['deadline', 'موعد التسليم', 'date'], ['services', 'الخدمات المطلوبة', 'textarea'], ['notes', 'ملاحظات إضافية', 'textarea']];
function vBriefs(arg) {
  view.innerHTML = head('مولّد البريف', 'استمارة احترافية لجمع معلومات المشروع قبل التسعير.', `<button class="btn" data-a="newBrief">${icon('i-plus')}بريف جديد</button><button class="btn gh" data-a="blankBrief">${icon('i-print')}استمارة فارغة للطباعة</button>`) +
    `<div class="list">${db.briefs.length ? db.briefs.map(b => `<article class="card item"><div><h3><span class="num">${esc(b.no)}</span>${esc(b.clientName || clientName(b.clientId) || 'بدون عميل')}</h3>
      <div class="meta"><span>${fdate(b.date)}</span>${b.platform ? `<span>${esc(b.platform)}</span>` : ''}${b.deadline ? `<span>التسليم ${fdate(b.deadline)}</span>` : ''}${b.quoteId ? `<span>مرتبط بعرض ${esc((byId(db.quotes, b.quoteId) || {}).no || '')}</span>` : ''}</div>
      <p class="hint" style="margin:6px 0 0">${esc((b.idea || '').slice(0, 140))}</p></div><div class="amt">${b.budget ? da(b.budget) : ''}</div>
      <div class="acts"><button class="btn sm" data-a="briefEdit" data-id="${b.id}">${icon('i-edit')}فتح</button><button class="btn gh sm" data-a="briefQuote" data-id="${b.id}">${icon('i-calc')}إنشاء عرض سعر</button>
        <button class="btn gh sm" data-a="briefPrint" data-id="${b.id}">${icon('i-print')}PDF</button><button class="btn dg sm" data-a="briefDel" data-id="${b.id}">${icon('i-trash')}حذف</button></div></article>`).join('')
      : emptyState('i-brief', 'لا يوجد بريف بعد. املأ استمارة مع العميل أو اطبع نسخة فارغة.', `<button class="btn" data-a="newBrief">${icon('i-plus')}بريف جديد</button>`)}</div>`;
  if (arg) setTimeout(() => briefEdit(arg), 120);
}
function briefEdit(id) {
  const b = id ? byId(db.briefs, id) : null, x = b || {};
  const d = openDlg(b ? 'البريف ' + esc(b.no) : 'بريف جديد', `<div class="row">${selField('العميل', 'clientId', '<option value="">—</option>' + db.clients.map(c => opt(c.id, c.name, c.id === x.clientId)).join(''))}${field('اسم العميل (إن لم يكن مسجلا)', 'clientName', x.clientName, 'text')}${field('المؤسسة', 'org', x.org, 'text')}</div>
    ${BF.map(([k, l, t]) => `<div class="row">${field(l, k, x[k], t)}</div>`).join('')}
    <div class="row">${selField('ربط بعرض سعر', 'quoteId', '<option value="">—</option>' + db.quotes.map(q => opt(q.id, q.no + ' · ' + (q.clientName || ''), q.id === x.quoteId)).join(''))}${selField('ربط بمشروع', 'projectId', '<option value="">—</option>' + db.projects.map(p => opt(p.id, p.title, p.id === x.projectId)).join(''))}</div>`,
    `<button class="btn" type="button" id="bsave">${icon('i-check')}حفظ</button>`);
  $('#bsave', d).onclick = () => { const f = formData($('.db', d)); f.budget = num(f.budget);
    let y = b; if (y) Object.assign(y, f); else { y = { id: uid(), no: nextNo('BR'), date: today(), ...f }; db.briefs.unshift(y); }
    if (y.quoteId) { const q = byId(db.quotes, y.quoteId); if (q) q.briefId = y.id; }
    save(); d.close(); toast('تم حفظ البريف'); go('briefs'); };
}

/* ========== Contracts ========== */
function contractFromQuote(q) {
  let c = db.contracts.find(x => x.quoteId === q.id); if (c) return c;
  const s = S(), cl = byId(db.clients, q.clientId) || {}, p = q.projectId ? byId(db.projects, q.projectId) : null, i = q.inp;
  c = { id: uid(), no: nextNo('CT'), date: today(), quoteId: q.id, status: 'draft', provider: s.biz.name, owner: s.biz.owner, provPhone: s.biz.phone, provAddr: s.biz.address,
    client: q.clientName || cl.name || '', org: cl.org || '', clientPhone: cl.phone || '', clientAddr: cl.address || '', clientId: '',
    services: [svcLabel(i) + ' — باقة ' + q.snap.pkName, ...(i.inc[i.pk] || []), ...q.snap.adds.map(a => a.n)].join('\n'),
    price: q.snap.price, deposit: q.snap.dep, pay: s.terms.pay, start: p ? p.start : today(), due: p ? p.due : addDays(today(), 14), revisions: s.revisions,
    rights: ((byId(s.usage, i.us) || {}).n || '') + '. ' + s.terms.rights, cancel: s.terms.cancel, raw: s.terms.raw, special: i.terms || '' };
  db.contracts.unshift(c); save(); return c;
}
function vContracts(arg) {
  const acc = db.quotes.filter(q => q.status === 'accepted' && !db.contracts.some(c => c.quoteId === q.id));
  view.innerHTML = head('عقود الخدمة', 'عقد تلقائي انطلاقا من عرض السعر المقبول، قابل للتعديل والطباعة.', acc.length ? `<select id="ctq" style="margin:0;width:auto" aria-label="اختر عرضا مقبولا">${acc.map(q => opt(q.id, q.no + ' · ' + (q.clientName || ''))).join('')}</select><button class="btn" data-a="ctNew">${icon('i-plus')}إنشاء عقد</button>` : '') +
    `<div class="list">${db.contracts.length ? db.contracts.map(c => `<article class="card item"><div><h3><span class="num">${esc(c.no)}</span><span class="bd ${c.status === 'signed' ? 'st-accepted' : 'st-draft'}">${c.status === 'signed' ? 'موقّع' : 'مسودة'}</span>${esc(c.client)}</h3>
      <div class="meta"><span>${fdate(c.date)}</span><span>عرض ${esc((byId(db.quotes, c.quoteId) || {}).no || '—')}</span><span>التسليم ${fdate(c.due)}</span></div></div><div class="amt">${da(c.price)}</div>
      <div class="acts"><button class="btn sm" data-a="ctEdit" data-id="${c.id}">${icon('i-edit')}تعديل</button><button class="btn gh sm" data-a="ctPrint" data-id="${c.id}">${icon('i-print')}PDF</button><button class="btn dg sm" data-a="ctDel" data-id="${c.id}">${icon('i-trash')}حذف</button></div></article>`).join('')
      : emptyState('i-sign', acc.length ? 'اختر عرضا مقبولا من الأعلى وأنشئ عقده.' : 'لا توجد عقود. عندما يصبح عرض السعر «مقبولا» يمكنك إنشاء عقده من هنا أو من صفحة العروض.')}</div>`;
  if (arg) setTimeout(() => ctEdit(arg), 120);
}
function ctEdit(id) {
  const c = byId(db.contracts, id); if (!c) return;
  const d = openDlg('العقد ' + esc(c.no), `<h3>مقدم الخدمة</h3><div class="row">${field('الاسم التجاري', 'provider', c.provider)}${field('الممثل', 'owner', c.owner)}${field('الهاتف', 'provPhone', c.provPhone)}${field('العنوان', 'provAddr', c.provAddr)}</div>
    <h3>العميل</h3><div class="row">${field('الاسم', 'client', c.client)}${field('المؤسسة', 'org', c.org)}${field('الهاتف', 'clientPhone', c.clientPhone)}${field('العنوان / رقم السجل', 'clientAddr', c.clientAddr)}</div>
    <h3>موضوع العقد</h3><div class="row">${field('الخدمات المتفق عليها (سطر لكل خدمة)', 'services', c.services, 'textarea')}</div>
    <div class="row">${field('السعر الإجمالي (دج)', 'price', c.price, 'number')}${field('العربون (دج)', 'deposit', c.deposit, 'number')}${field('طريقة الدفع', 'pay', c.pay)}</div>
    <div class="row">${field('تاريخ البداية', 'start', c.start, 'date')}${field('موعد التسليم', 'due', c.due, 'date')}${field('عدد التعديلات المسموحة', 'revisions', c.revisions, 'number')}${selField('الحالة', 'status', opt('draft', 'مسودة', c.status !== 'signed') + opt('signed', 'موقّع', c.status === 'signed'))}</div>
    <div class="row">${field('حقوق استخدام المحتوى', 'rights', c.rights, 'textarea')}${field('شروط الإلغاء والتأجيل', 'cancel', c.cancel, 'textarea')}</div>
    <div class="row">${field('شروط تسليم الملفات الأصلية', 'raw', c.raw, 'textarea')}${field('شروط خاصة بالمشروع', 'special', c.special, 'textarea')}</div>`,
    `<button class="btn" type="button" id="ctsave">${icon('i-check')}حفظ</button><button class="btn gh" type="button" id="ctpr">${icon('i-print')}حفظ وطباعة PDF</button>`);
  const sv = () => { const f = formData($('.db', d)); Object.assign(c, f, { price: num(f.price), deposit: num(f.deposit), revisions: num(f.revisions) }); save(); };
  $('#ctsave', d).onclick = () => { sv(); d.close(); toast('تم حفظ العقد'); go('contracts'); };
  $('#ctpr', d).onclick = () => { sv(); d.close(); printHTML(contractDoc(c)); };
}

/* ========== Expenses & equipment ========== */
let eMonth = '', eCat = '';
function vExpenses(arg) {
  const tab = arg === 'equipment' ? 'eq' : arg === 'report' ? 'rep' : 'list';
  const tabs = `<div class="acts" style="margin-bottom:14px"><a class="btn ${tab === 'list' ? '' : 'gh'} sm" href="#expenses">${icon('i-wallet')}المصاريف</a><a class="btn ${tab === 'eq' ? '' : 'gh'} sm" href="#expenses/equipment">${icon('i-box')}المعدات</a><a class="btn ${tab === 'rep' ? '' : 'gh'} sm" href="#expenses/report">${icon('i-chart')}التقرير الشهري</a></div>`;
  if (tab === 'eq') {
    const tw = sum(db.equipment, eqWear);
    view.innerHTML = head('المعدات', `${db.equipment.length} قطعة · الاستهلاك الكلي ${da(tw)} لكل يوم تصوير`, `<button class="btn" data-a="eqNew">${icon('i-plus')}إضافة معدات</button>`) + tabs +
      `<div class="list">${db.equipment.length ? db.equipment.map(q => `<article class="card item"><div><h3>${esc(q.name)}${q.def ? '<span class="bd st-active">تُحسب افتراضيا</span>' : ''}</h3>
        <div class="meta"><span>${esc(q.cat || '')}</span><span>سعر الشراء ${da(q.price)}</span><span>صيانة ${da(q.maint)}</span><span>العمر المتوقع ${fmt(q.life)} يوم استعمال</span>${q.date ? `<span>اشتُري ${fdate(q.date)}</span>` : ''}</div></div>
        <div class="amt">${da(eqWear(q))}<div class="hint" style="margin:0">لكل يوم</div></div>
        <div class="acts"><button class="btn sm" data-a="eqEdit" data-id="${q.id}">${icon('i-edit')}تعديل</button><button class="btn dg sm" data-a="eqDel" data-id="${q.id}">${icon('i-trash')}حذف</button></div></article>`).join('')
        : emptyState('i-box', 'سجّل الكاميرات والعدسات والإضاءة لحساب تكلفة استهلاكها في كل مشروع.', `<button class="btn" data-a="eqNew">${icon('i-plus')}إضافة معدات</button>`)}</div>`;
    return;
  }
  if (tab === 'rep') {
    const mk = eMonth || ym(today()), ex = db.expenses.filter(x => ym(x.date) === mk);
    const byCat = Object.keys(ECAT).map(k => [k, sum(ex.filter(x => x.cat === k), x => x.amount)]).filter(x => x[1] > 0), mx = Math.max(1, ...byCat.map(x => x[1]));
    const fixed = sum(ex.filter(x => x.kind === 'fixed'), x => x.amount), varb = sum(ex.filter(x => x.kind !== 'fixed'), x => x.amount);
    const proj = sum(ex.filter(x => x.projectId), x => x.amount), gen = sum(ex.filter(x => !x.projectId), x => x.amount);
    const shootDays = sum(db.projects.filter(p => ym(p.start) === mk && p.status !== 'cancelled'), p => { const q = byId(db.quotes, p.quoteId); return q ? num(q.inp.sd) : num(p.actualDays) * .4; });
    const wear = sum(db.equipment, eqWear) * shootDays, total = sum(ex, x => x.amount) + wear, rev = sum(db.projects.flatMap(p => p.payments || []).filter(x => ym(x.date) === mk), x => x.amount);
    const months = [...new Set([ym(today()), ...db.expenses.map(x => ym(x.date))])].sort().reverse();
    view.innerHTML = head('التقرير الشهري للمصاريف', mName(mk), `<select id="em" style="margin:0;width:auto" aria-label="الشهر">${months.map(m => opt(m, mName(m), m === mk)).join('')}</select><button class="btn gh" data-a="repPrint">${icon('i-print')}PDF</button>`) + tabs +
      `<div class="kpis"><div class="kpi"><span>المصاريف المسجلة</span><b>${da(sum(ex, x => x.amount))}</b></div><div class="kpi"><span>ثابتة / متغيرة</span><b>${fmt(fixed)} / ${fmt(varb)}</b></div>
        <div class="kpi"><span>مرتبطة بمشاريع / عامة</span><b>${fmt(proj)} / ${fmt(gen)}</b></div><div class="kpi"><span>استهلاك المعدات (${fmt(shootDays)} يوم تصوير)</span><b>${da(wear)}</b></div>
        <div class="kpi bad"><span>التكلفة الحقيقية للتشغيل</span><b>${da(total)}</b></div><div class="kpi hl"><span>الإيرادات المحصلة</span><b>${da(rev)}</b></div>
        <div class="kpi"><span>تكلفة يوم العمل (÷ ${S().capacity})</span><b>${da(total / Math.max(1, S().capacity))}</b></div><div class="kpi ${rev - total < 0 ? 'bad' : 'hl'}"><span>الصافي بعد التكاليف</span><b>${da(rev - total)}</b></div></div>
      <div class="card"><h2>${ic('i-chart')}حسب الفئة</h2>${byCat.length ? byCat.map(([k, v]) => `<div class="hbar"><span>${ECAT[k]}</span><b class="num">${da(v)}</b><div class="tr"><i style="width:${v / mx * 100}%"></i></div></div>`).join('') : '<p class="hint">لا توجد مصاريف في هذا الشهر.</p>'}
      <p class="hint">المصاريف الثابتة الشهرية المتكررة: ${da(monthlyFixed())}. تُوزَّع على أيام العمل في تكلفة كل عرض سعر.</p></div>`;
    $('#em').onchange = e => { eMonth = e.target.value; vExpenses('report'); };
    return;
  }
  const mk = eMonth, ex = db.expenses.filter(x => (!mk || ym(x.date) === mk) && (!eCat || x.cat === eCat)).sort((a, b) => b.date.localeCompare(a.date));
  const months = [...new Set(db.expenses.map(x => ym(x.date)))].sort().reverse();
  view.innerHTML = head('المصاريف', `المعروض: ${da(sum(ex, x => x.amount))} · الثابتة الشهرية ${da(monthlyFixed())}`, `<button class="btn" data-a="newExpense">${icon('i-plus')}مصروف جديد</button>`) + tabs +
    `<div class="filters"><select id="efm" aria-label="الشهر"><option value="">كل الأشهر</option>${months.map(m => opt(m, mName(m), m === mk)).join('')}</select><select id="efc" aria-label="الفئة"><option value="">كل الفئات</option>${Object.keys(ECAT).map(k => opt(k, ECAT[k], k === eCat)).join('')}</select></div>
    <div class="list">${ex.length ? ex.map(x => `<article class="card item"><div><h3>${esc(ECAT[x.cat] || 'مصروف')}<span class="bd ${x.kind === 'fixed' ? 'st-active' : 'st-draft'}">${x.kind === 'fixed' ? 'ثابت' : 'متغير'}</span>${x.rec ? '<span class="bd st-sent">شهري متكرر</span>' : ''}</h3>
      <div class="meta"><span>${fdate(x.date)}</span><span>${x.projectId ? 'مشروع: ' + esc((byId(db.projects, x.projectId) || {}).title || '') : 'مصروف عام'}</span>${x.note ? `<span>${esc(x.note)}</span>` : ''}</div></div>
      <div class="amt">${da(x.amount)}</div><div class="acts"><button class="btn sm" data-a="expEdit" data-id="${x.id}">${icon('i-edit')}تعديل</button><button class="btn dg sm" data-a="expDel" data-id="${x.id}">${icon('i-trash')}حذف</button></div></article>`).join('')
      : emptyState('i-wallet', 'لا توجد مصاريف مسجلة.', `<button class="btn" data-a="newExpense">${icon('i-plus')}مصروف جديد</button>`)}</div>`;
  $('#efm').onchange = e => { eMonth = e.target.value; vExpenses(); };
  $('#efc').onchange = e => { eCat = e.target.value; vExpenses(); };
}
function expEdit(id, projectId) {
  const x = id ? byId(db.expenses, id) : { date: today(), cat: 'other', kind: 'variable', amount: '', projectId: projectId || '', note: '', rec: false };
  const d = openDlg(id ? 'تعديل مصروف' : 'مصروف جديد', `<div class="row">${field('التاريخ', 'date', x.date, 'date')}${field('المبلغ (دج) *', 'amount', x.amount, 'number')}</div>
    <div class="row">${selField('الفئة', 'cat', Object.keys(ECAT).map(k => opt(k, ECAT[k], k === x.cat)).join(''))}${selField('النوع', 'kind', opt('variable', 'متغير', x.kind !== 'fixed') + opt('fixed', 'ثابت', x.kind === 'fixed'))}</div>
    <div class="row">${selField('مرتبط بمشروع', 'projectId', '<option value="">مصروف عام</option>' + db.projects.map(p => opt(p.id, p.title, p.id === x.projectId)).join(''))}${field('ملاحظة', 'note', x.note)}</div>
    <label class="chk"><input type="checkbox" name="rec"${x.rec ? ' checked' : ''}>مصروف شهري متكرر (كراء، اشتراكات...) يدخل في حساب التكلفة الثابتة</label>`,
    `<button class="btn" type="button" id="esave">${icon('i-check')}حفظ</button>`);
  $('#esave', d).onclick = () => { const f = formData($('.db', d)); f.amount = num(f.amount); if (!f.amount) { toast('اكتب المبلغ', true); return; }
    if (id) Object.assign(x, f); else db.expenses.unshift({ id: uid(), ...f }); save(); d.close(); toast('تم حفظ المصروف'); route(); };
}
function eqEdit(id) {
  const q = id ? byId(db.equipment, id) : { name: '', cat: 'كاميرا', price: '', maint: 0, life: 600, date: '', def: true };
  const d = openDlg(id ? 'تعديل المعدات' : 'إضافة معدات', `<div class="row">${field('الاسم *', 'name', q.name, 'text', 'placeholder="مثال: Sony FX3"')}${field('الفئة', 'cat', q.cat, 'text', 'placeholder="كاميرا، عدسة، إضاءة، صوت، درون"')}</div>
    <div class="row">${field('سعر الشراء (دج)', 'price', q.price, 'number')}${field('مصاريف الصيانة المتوقعة (دج)', 'maint', q.maint, 'number')}${field('العمر المتوقع (أيام استعمال)', 'life', q.life, 'number')}${field('تاريخ الشراء', 'date', q.date, 'date')}</div>
    <label class="chk"><input type="checkbox" name="def"${q.def ? ' checked' : ''}>تُحسب تلقائيا في كل عرض سعر جديد</label>
    <p class="hint">الاستهلاك اليومي = (السعر + الصيانة) ÷ أيام الاستعمال المتوقعة. مثال: كاميرا بـ 600,000 دج تعيش 600 يوم تصوير = 1,000 دج لكل يوم.</p>`,
    `<button class="btn" type="button" id="qsave">${icon('i-check')}حفظ</button>`);
  $('#qsave', d).onclick = () => { const f = formData($('.db', d)); if (!f.name) { toast('اكتب اسم المعدات', true); return; } ['price', 'maint', 'life'].forEach(k => f[k] = num(f[k])); if (!f.life) f.life = 1;
    if (id) Object.assign(q, f); else db.equipment.push({ id: uid(), ...f }); save(); d.close(); toast('تم حفظ المعدات'); go('expenses/equipment'); };
}

/* ========== Settings ========== */
function tableEd(key, cols, title, note = '') {
  const arr = S()[key];
  return `<div class="card"><h2>${title}</h2>${note ? `<p class="hint" style="margin-top:0">${note}</p>` : ''}<div class="tw"><table><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr>
    ${arr.map((x, i) => `<tr>${cols.map(c => `<td><input data-tk="${key}" data-ti="${i}" data-tc="${c[0]}" value="${esc(x[c[0]])}" ${c[2] === 'n' ? 'type="number" inputmode="decimal" step="any" min="0" style="max-width:110px"' : ''} aria-label="${esc(c[1])}" style="margin:0"></td>`).join('')}
      <td><button class="btn dg sm ic-only" data-a="rowDel" data-k="${key}" data-id="${i}" aria-label="حذف">${icon('i-trash')}</button></td></tr>`).join('')}</table></div>
    <button class="btn gh sm" data-a="rowAdd" data-k="${key}" style="margin-top:10px">${icon('i-plus')}إضافة</button></div>`;
}
function vSettings() {
  const s = S(), r = s.rates, b = s.biz, t = s.terms;
  const sec = (id, title, body) => `<div class="card" id="${id}"><h2>${title}</h2>${body}<button class="btn sm" data-a="saveSec" data-id="${id}" style="margin-top:12px">${icon('i-check')}حفظ</button></div>`;
  view.innerHTML = head('الإعدادات', 'الأسعار والمعاملات والخدمات والشروط، والنسخ الاحتياطي.') + `<div class="grid g2">
    ${sec('s-biz', ic('i-users') + 'بيانات النشاط', `<div class="row">${field('الاسم التجاري', 'name', b.name)}${field('اسم المسؤول', 'owner', b.owner)}</div><div class="row">${field('الصفة', 'role', b.role)}${field('الهاتف', 'phone', b.phone, 'tel')}</div>
      <div class="row">${field('البريد', 'email', b.email, 'email')}${field('إنستغرام', 'ig', b.ig)}</div><div class="row">${field('العنوان', 'address', b.address)}${field('رقم السجل التجاري RC / بطاقة المقاول الذاتي', 'reg', b.reg)}</div>
      <div class="row">${field('رقم التعريف الجبائي NIF', 'nif', b.nif)}${field('رقم التعريف الإحصائي NIS', 'nis', b.nis)}${field('رقم المادة AI', 'art', b.art)}</div>`)}
    ${sec('s-rates', ic('i-money') + 'الأسعار اليومية (دج)', `<div class="row">${field('يوم التصوير', 'shoot', r.shoot, 'number')}${field('يوم المونتاج', 'edit', r.edit, 'number')}${field('يوم تصحيح الألوان', 'color', r.color, 'number')}</div>
      <div class="row">${field('يوم التحضير', 'prep', r.prep, 'number')}${field('يوم الإخراج', 'direct', r.direct, 'number')}${field('الحد الأدنى لليوم', 'minDay', r.minDay, 'number')}</div>
      <div class="row">${field('أجر المساعد لليوم', 'assistant', r.assistant, 'number')}${field('تكلفة الكيلومتر', 'km', r.km, 'number')}${field('تكلفة الليلة', 'night', r.night, 'number')}</div>`)}
    ${sec('s-rules', ic('i-gear') + 'القواعد العامة', `<div class="row">${field('نسبة العربون %', 'depositPct', s.depositPct, 'number')}${field('صلاحية العرض (أيام)', 'validity', s.validity, 'number')}${field('التعديلات المسموحة', 'revisions', s.revisions, 'number')}</div>
      <div class="row">${field('خصم الوفاء %', 'loyaltyPct', s.loyaltyPct, 'number')}${field('القدرة الشهرية (أيام عمل)', 'capacity', s.capacity, 'number')}</div>
      <label class="chk"><input type="checkbox" name="overhead"${s.overhead ? ' checked' : ''}>توزيع المصاريف الثابتة على أيام المشروع في حساب التكلفة</label>
      <label class="chk"><input type="checkbox" name="wear"${s.wear ? ' checked' : ''}>حساب استهلاك المعدات ضمن تكلفة المشروع وسعره</label>
      <label class="chk"><input type="checkbox" name="sound"${s.sound ? ' checked' : ''}>المؤثرات الصوتية</label>`)}
    ${sec('s-inv', ic('i-money') + 'الفواتير', `<div class="row">${field('الرسم على القيمة المضافة TVA % (0 إذا غير خاضع)', 'tva', s.tva, 'number')}</div>${field('ملاحظة تظهر في الفاتورة بدون TVA', 'tvaNote', s.tvaNote, 'textarea')}`)}
    ${sec('s-pk', ic('i-crown') + 'الباقات الثلاث', s.pk.map((p, i) => `<div class="row">${field('اسم الباقة ' + (i + 1), 'pn' + i, p.n)}${field('معامل السعر', 'pm' + i, p.m, 'number')}</div>`).join('') + '<p class="hint">الباقة الثانية هي المرجعية وتُبرز كالأكثر توازنا.</p>')}
    ${sec('s-terms', ic('i-sign') + 'الشروط الافتراضية', `${field('شروط عامة', 'general', t.general, 'textarea')}${field('الإلغاء والتأجيل', 'cancel', t.cancel, 'textarea')}${field('تسليم الملفات الأصلية', 'raw', t.raw, 'textarea')}${field('حقوق النشر والاستعمال', 'rights', t.rights, 'textarea')}${field('طرق الدفع', 'pay', t.pay)}`)}
    ${sec('s-inc', ic('i-spark') + 'محتوى الباقات حسب نوع الخدمة', Object.keys(KINDS).map(k => `<h3 style="margin:10px 0 4px">${KINDS[k]}</h3><div class="row">${[0, 1, 2].map(i => field(s.pk[i].n, `inc_${k}_${i}`, (s.inc[k][i] || []).join('\n'), 'textarea', 'rows="4"')).join('')}</div>`).join(''))}
    </div>
    <div class="grid g2" style="margin-top:14px">
      ${tableEd('clientTypes', [['n', 'نوع العميل'], ['m', 'المعامل', 'n'], ['g', 'المجموعة']], ic('i-users') + 'أنواع العملاء')}
      ${tableEd('addons', [['n', 'الخدمة الإضافية'], ['p', 'السعر (دج)', 'n']], ic('i-plus') + 'الخدمات الإضافية')}
      ${tableEd('usage', [['n', 'حقوق الاستخدام'], ['m', 'المعامل', 'n']], ic('i-doc') + 'معاملات حقوق الاستخدام')}
      ${tableEd('rush', [['n', 'الاستعجال'], ['m', 'المعامل', 'n']], ic('i-alert') + 'معاملات الاستعجال')}
      ${tableEd('size', [['n', 'حجم المشروع'], ['m', 'المعامل', 'n']], ic('i-chart') + 'معاملات حجم المشروع')}
    </div>
    <div class="card" style="margin-top:14px"><h2>${ic('i-film')}الخدمات</h2><p class="hint" style="margin-top:0">لكل خدمة: الأيام الافتراضية، المساعدون، العميل الافتراضي، السعر الأدنى، والإضافات المقترحة.</p>
      <div class="tw"><table><tr><th>الخدمة</th><th>المجموعة</th><th class="n">تصوير</th><th class="n">مونتاج</th><th class="n">ألوان</th><th class="n">تحضير</th><th class="n">إخراج</th><th class="n">سعر أدنى</th><th></th></tr>
      ${s.services.map(x => `<tr><td>${esc(x.n)}</td><td>${esc(x.g)}</td><td class="n">${x.s}</td><td class="n">${x.e}</td><td class="n">${x.c}</td><td class="n">${x.p}</td><td class="n">${x.d}</td><td class="n">${x.base ? fmt(x.base) : '—'}</td>
        <td><button class="btn gh sm" data-a="svcEdit" data-id="${x.id}">${icon('i-edit')}تعديل</button></td></tr>`).join('')}</table></div>
      <button class="btn gh sm" data-a="svcEdit" style="margin-top:10px">${icon('i-plus')}خدمة جديدة</button></div>
    <div class="card" style="margin-top:14px"><h2>${ic('i-down')}البيانات والنسخ الاحتياطي</h2>
      <p class="hint" style="margin-top:0">كل البيانات محفوظة في هذا المتصفح فقط (${db.clients.length} عميل، ${db.quotes.length} عرض، ${db.projects.length} مشروع، ${db.expenses.length} مصروف). صدّر نسخة احتياطية بانتظام واحتفظ بها في Google Drive أو الهاتف.</p>
      <div class="acts"><button class="btn" data-a="exportJson">${icon('i-down')}تصدير نسخة احتياطية JSON</button><label class="btn gh" style="color:var(--ink)">${icon('i-up')}استيراد نسخة احتياطية<input type="file" id="imp" accept="application/json,.json" hidden></label>
        <button class="btn gh" data-a="restorePrev">${icon('i-arrow')}استرجاع النسخة السابقة</button></div>
      <div class="acts" style="margin-top:10px"><button class="btn gh sm" data-a="csv" data-id="clients">${icon('i-down')}العملاء CSV</button><button class="btn gh sm" data-a="csv" data-id="quotes">${icon('i-down')}العروض CSV</button>
        <button class="btn gh sm" data-a="csv" data-id="projects">${icon('i-down')}المشاريع CSV</button><button class="btn gh sm" data-a="csv" data-id="invoices">${icon('i-down')}الفواتير CSV</button><button class="btn gh sm" data-a="csv" data-id="expenses">${icon('i-down')}المصاريف CSV</button></div>
      <div class="acts" style="margin-top:16px"><button class="btn dg" data-a="wipe">${icon('i-trash')}مسح كل البيانات</button></div></div>`;
  view.addEventListener('change', settingsCellChange);
  $('#imp').onchange = importJson;
}
function settingsCellChange(e) {
  const el = e.target; if (!el.dataset || !el.dataset.tk) return;
  const row = S()[el.dataset.tk][+el.dataset.ti]; if (!row) return;
  const c = el.dataset.tc; row[c] = el.type === 'number' ? num(el.value) : el.value.trim(); save(); toast('تم الحفظ');
}
function saveSec(id) {
  const s = S(), f = formData($('#' + id));
  if (id === 's-biz') Object.assign(s.biz, f);
  if (id === 's-rates') for (const k in f) s.rates[k] = num(f[k]);
  if (id === 's-rules') { ['depositPct', 'validity', 'revisions', 'loyaltyPct', 'capacity'].forEach(k => s[k] = num(f[k])); s.overhead = f.overhead; s.wear = f.wear; s.sound = f.sound; paintTools(); }
  if (id === 's-pk') s.pk = [0, 1, 2].map(i => ({ n: f['pn' + i] || s.pk[i].n, m: num(f['pm' + i]) || s.pk[i].m }));
  if (id === 's-terms') Object.assign(s.terms, f);
  if (id === 's-inv') { s.tva = num(f.tva); s.tvaNote = f.tvaNote; }
  if (id === 's-inc') Object.keys(KINDS).forEach(k => { s.inc[k] = [0, 1, 2].map(i => (f[`inc_${k}_${i}`] || '').split('\n').map(x => x.trim()).filter(Boolean)); });
  save(); toast('تم حفظ الإعدادات');
}
function svcEdit(id) {
  const s = S(), x = id ? byId(s.services, id) : { id: '', n: '', g: 'أخرى', k: 'video', s: 1, e: 1, c: 0, p: 0, d: 0, t: 0, cl: 'ind', base: 0, ads: [] };
  const d = openDlg(id ? 'تعديل الخدمة' : 'خدمة جديدة', `<div class="row">${field('اسم الخدمة *', 'n', x.n)}${field('المجموعة', 'g', x.g)}${selField('نوع المحتوى', 'k', Object.keys(KINDS).map(k => opt(k, KINDS[k], k === x.k)).join(''))}</div>
    <div class="row">${field('أيام التصوير', 's', x.s, 'number')}${field('المونتاج', 'e', x.e, 'number')}${field('تصحيح الألوان', 'c', x.c, 'number')}${field('التحضير', 'p', x.p, 'number')}${field('الإخراج', 'd', x.d, 'number')}${field('المساعدون', 't', x.t, 'number')}</div>
    <div class="row">${selField('العميل الافتراضي', 'cl', optsGrouped(s.clientTypes, x.cl))}${field('السعر الأدنى للخدمة (دج، اختياري)', 'base', x.base || '', 'number')}</div>
    <p class="hint">الإضافات المقترحة تلقائيا:</p><div class="chips">${s.addons.map(a => `<label><input type="checkbox" name="ad_${esc(a.id)}"${(x.ads || []).includes(a.id) ? ' checked' : ''}>${esc(a.n)}</label>`).join('')}</div>`,
    `<button class="btn" type="button" id="svs">${icon('i-check')}حفظ</button>${id && id !== 'custom' ? `<button class="btn dg" type="button" id="svd">${icon('i-trash')}حذف الخدمة</button>` : ''}`);
  $('#svs', d).onclick = () => { const f = formData($('.db', d)); if (!f.n) { toast('اكتب اسم الخدمة', true); return; }
    const y = { id: x.id || uid(), n: f.n, g: f.g || 'أخرى', k: f.k, cl: f.cl, base: num(f.base), ads: s.addons.filter(a => f['ad_' + a.id]).map(a => a.id) };
    ['s', 'e', 'c', 'p', 'd', 't'].forEach(k => y[k] = num(f[k]));
    if (id) Object.assign(x, y); else s.services.splice(s.services.length - 1, 0, y);
    save(); d.close(); toast('تم حفظ الخدمة'); vSettings(); };
  if ($('#svd', d)) $('#svd', d).onclick = async () => { if (!await ask(`حذف الخدمة «${x.n}»؟ العروض القديمة تبقى كما هي.`, { ok: 'حذف', danger: true })) return; s.services = s.services.filter(y => y.id !== x.id); save(); d.close(); toast('تم حذف الخدمة'); vSettings(); };
}
function importJson(e) {
  const file = e.target.files[0]; if (!file) return;
  const rd = new FileReader();
  rd.onload = async () => {
    let d; try { d = JSON.parse(rd.result); } catch (err) { toast('الملف ليس نسخة احتياطية صالحة', true); return; }
    if (!d || !d.settings || !Array.isArray(d.quotes) || !Array.isArray(d.clients)) { toast('الملف لا يحتوي على بيانات هذا التطبيق', true); return; }
    if (!await ask(`استيراد النسخة سيستبدل البيانات الحالية (${db.clients.length} عميل، ${db.quotes.length} عرض) بالنسخة المستوردة (${d.clients.length} عميل، ${d.quotes.length} عرض). البيانات الحالية تُحفظ كنسخة سابقة يمكن استرجاعها.`, { ok: 'استيراد' })) return;
    snapshot(); localStorage.setItem(KEY, JSON.stringify(d)); load(); save(); toast('تم استيراد النسخة الاحتياطية'); route();
  };
  rd.readAsText(file);
}
function toCSV(rows) { return '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); }
function exportCSV(kind) {
  let rows;
  if (kind === 'clients') rows = [['الاسم', 'الهاتف', 'المؤسسة', 'البريد', 'النوع', 'العنوان', 'ملاحظات']].concat(db.clients.map(c => [c.name, c.phone, c.org, c.email, (byId(S().clientTypes, c.type) || {}).n, c.address, c.notes]));
  if (kind === 'quotes') rows = [['الرقم', 'التاريخ', 'الصلاحية', 'العميل', 'الخدمة', 'الباقة', 'السعر', 'التكلفة', 'الربح', 'الحالة']].concat(db.quotes.map(q => [q.no, q.date, q.expiry, q.clientName, q.snap.svc, q.snap.pkName, q.snap.price, Math.round(q.snap.cost), Math.round(q.snap.profit), QST[q.status]]));
  if (kind === 'projects') rows = [['الرقم', 'المشروع', 'العميل', 'البداية', 'التسليم', 'المرحلة', 'الحالة', 'السعر', 'المدفوع', 'المتبقي', 'حالة الدفع']].concat(db.projects.map(p => [p.no, p.title, clientName(p.clientId) || p.clientName, p.start, p.due, PSTAGE[p.stage], PSTATUS[p.status], p.price, paid(p), Math.max(0, num(p.price) - paid(p)), PAYST[payState(p)]]));
  if (kind === 'invoices') rows = [['الرقم', 'التاريخ', 'العميل', 'المجموع', 'المدفوع', 'المتبقي', 'الحالة']].concat(db.invoices.map(v => { const t = invTotals(v); return [v.no, v.date, v.client, t.ttc, t.paid, t.due, IST[t.st]]; }));
  if (kind === 'expenses') rows = [['التاريخ', 'الفئة', 'النوع', 'المبلغ', 'المشروع', 'شهري متكرر', 'ملاحظة']].concat(db.expenses.map(x => [x.date, ECAT[x.cat], x.kind === 'fixed' ? 'ثابت' : 'متغير', x.amount, (byId(db.projects, x.projectId) || {}).title || 'عام', x.rec ? 'نعم' : 'لا', x.note]));
  download(`foton-${kind}-${today()}.csv`, toCSV(rows), 'text/csv;charset=utf-8'); toast('تم تصدير الملف');
}

/* ========== Print documents ========== */
function docHead(title, no, date) {
  const b = S().biz;
  return `<div class="dhd"><div class="lg"><svg viewBox="0 0 24 24"><use href="#i-ap"/></svg><div><b dir="ltr">FOTON</b><span dir="ltr">Mouad Vision</span></div></div>
    <div class="meta"><b>${esc(b.name)}</b><br>${esc(b.owner)}${b.role ? ' · ' + esc(b.role) : ''}<br>${b.phone ? '<span dir="ltr">' + esc(b.phone) + '</span> · ' : ''}${esc(b.email || '')}${b.ig ? '<br><span dir="ltr">' + esc(b.ig) + '</span>' : ''}</div></div>
    <h1>${title}</h1><p style="margin:0 0 10px;color:#455">رقم <b>${esc(no)}</b> · بتاريخ ${fdate(date)}</p>`;
}
function docFoot() { const b = S().biz; return `<div class="ft">${esc(b.name)}${b.address ? ' · ' + esc(b.address) : ''}${b.reg ? ' · ' + esc(b.reg) : ''}</div>`; }
function quoteDoc(q, internal) {
  const s = S(), i = q.inp, cl = byId(db.clients, q.clientId) || {}, t = s.terms;
  return `<div class="doc">${docHead('عرض سعر', q.no, q.date)}
    <div class="box"><b>إلى:</b> ${esc(q.clientName || cl.name || '—')}${cl.org ? ' · ' + esc(cl.org) : ''}${cl.phone ? ' · <span dir="ltr">' + esc(cl.phone) + '</span>' : ''}${q.snap.ctName ? '<br><b>نوع العميل:</b> ' + esc(q.snap.ctName) : ''}
      <br><b>الخدمة:</b> ${esc(q.snap.svc)}${i.title ? ' — ' + esc(i.title) : ''} · <b>صالح حتى:</b> ${fdate(q.expiry)}</div>
    <h2>الباقات المقترحة</h2><div class="pk3">${s.pk.map((p, k) => `<div class="${k === +i.pk ? 'sel' : ''}"><span>${esc(p.n)}${k === +i.pk ? ' ✓ المختارة' : ''}</span><b>${da(q.snap.prices[k])}</b><ul>${(i.inc[k] || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
    ${q.snap.adds.length ? `<h2>الخدمات الإضافية المشمولة</h2><table>${q.snap.adds.map(a => `<tr><td>${esc(a.n)}</td><td class="n">${da(a.p)}</td></tr>`).join('')}</table>` : ''}
    <h2>المبلغ</h2><table><tr><td>المبلغ الإجمالي — باقة ${esc(q.snap.pkName)}</td><td class="n"><b>${da(q.snap.price)}</b></td></tr>
      <tr><td>هامش الجدية / العربون (${num(i.dep)}%) عند تأكيد الحجز</td><td class="n">${da(q.snap.dep)}</td></tr><tr class="tot"><td>المبلغ المتبقي عند التسليم</td><td class="n"><b>${da(q.snap.rem)}</b></td></tr></table>
    ${internal ? `<h2>حسابات داخلية (لا تُرسل للعميل)</h2><div class="int"><table><tr><td>التكاليف المباشرة</td><td class="n">${da(q.snap.direct)}</td></tr><tr><td>حصة المصاريف الثابتة</td><td class="n">${da(q.snap.overhead)}</td></tr>
      <tr><td>التكلفة الفعلية</td><td class="n">${da(q.snap.cost)}</td></tr><tr><td>الربح الصافي</td><td class="n"><b>${da(q.snap.profit)}</b></td></tr><tr><td>هامش الربح</td><td class="n">${Math.round(q.snap.margin * 100)}%</td></tr><tr><td>الحد الأدنى</td><td class="n">${da(q.snap.floor)}</td></tr></table></div>` : ''}
    <h2>الشروط</h2><ul><li>${esc(t.general)}</li><li>عدد التعديلات المسموحة: ${s.revisions}.</li><li>${esc(t.cancel)}</li><li>${esc(t.raw)}</li><li>طرق الدفع: ${esc(t.pay)}.</li><li>العرض صالح حتى ${fdate(q.expiry)}، وتاريخ التصوير يُحجز بعد دفع العربون.</li>${i.terms ? `<li>${esc(i.terms)}</li>` : ''}</ul>
    ${i.notes ? `<h2>ملاحظات</h2><p>${esc(i.notes)}</p>` : ''}
    <div class="sig"><div>موافقة العميل (الاسم، التاريخ، التوقيع)</div><div>عن ${esc(s.biz.name)}</div></div>${docFoot()}</div>`;
}
function contractDoc(c) {
  const art = (n, t, b) => `<h2>المادة ${n}: ${t}</h2>${b}`;
  return `<div class="doc">${docHead('عقد تقديم خدمة تصوير وإنتاج', c.no, c.date)}
    ${art(1, 'الأطراف', `<p><b>الطرف الأول (مقدم الخدمة):</b> ${esc(c.provider)}، يمثله ${esc(c.owner)}${c.provPhone ? '، الهاتف <span dir="ltr">' + esc(c.provPhone) + '</span>' : ''}${c.provAddr ? '، العنوان: ' + esc(c.provAddr) : ''}.</p>
      <p><b>الطرف الثاني (العميل):</b> ${esc(c.client)}${c.org ? '، ' + esc(c.org) : ''}${c.clientPhone ? '، الهاتف <span dir="ltr">' + esc(c.clientPhone) + '</span>' : ''}${c.clientAddr ? '، ' + esc(c.clientAddr) : ''}.</p>`)}
    ${art(2, 'موضوع العقد والخدمات المتفق عليها', `<ul>${String(c.services || '').split('\n').filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)}
    ${art(3, 'السعر وطريقة الدفع', `<p>المبلغ الإجمالي: <b>${da(c.price)}</b>. يدفع العميل عربونا قدره <b>${da(c.deposit)}</b> عند التوقيع، والمبلغ المتبقي <b>${da(num(c.price) - num(c.deposit))}</b> عند التسليم. طريقة الدفع: ${esc(c.pay)}.</p>`)}
    ${art(4, 'مدة التنفيذ والتسليم', `<p>يبدأ التنفيذ بتاريخ ${fdate(c.start)}، ويتم التسليم في أجل أقصاه ${fdate(c.due)}، ما لم يتأخر العميل في تقديم المعلومات أو الموافقات اللازمة.</p>`)}
    ${art(5, 'التعديلات', `<p>يحق للعميل ${fmt(c.revisions)} تعديلات على النسخة المسلمة. أي تعديل إضافي يُسعّر بشكل منفصل.</p>`)}
    ${art(6, 'حقوق استخدام المحتوى', `<p>${esc(c.rights)}</p>`)}
    ${art(7, 'الإلغاء والتأجيل', `<p>${esc(c.cancel)}</p>`)}
    ${art(8, 'تسليم الملفات الأصلية', `<p>${esc(c.raw)}</p>`)}
    ${c.special ? art(9, 'شروط خاصة بالمشروع', `<p>${esc(c.special)}</p>`) : ''}
    <p style="margin-top:12px">حُرر هذا العقد من نسختين، لكل طرف نسخة للعمل بها.</p>
    <div class="sig"><div>الطرف الأول: ${esc(c.provider)}<br>التوقيع:</div><div>الطرف الثاني: ${esc(c.client)}<br>التوقيع:</div></div>${docFoot()}</div>`;
}
function briefDoc(b) {
  const blank = !b; b = b || {};
  return `<div class="doc">${docHead('استمارة بريف المشروع', b.no || '—', b.date || today())}
    <div class="box"><b>العميل:</b> ${blank ? '<div class="line"></div>' : esc(b.clientName || clientName(b.clientId) || '—')}${blank ? '<b>المؤسسة:</b><div class="line"></div>' : b.org ? ' · ' + esc(b.org) : ''}</div>
    ${BF.map(([k, l, t]) => `<h2>${l}</h2>${blank ? `<div class="line"></div>${t === 'textarea' ? '<div class="line"></div><div class="line"></div>' : ''}` : `<p>${k === 'budget' ? (b[k] ? da(b[k]) : '—') : k === 'deadline' ? fdate(b[k]) : esc(b[k] || '—').replace(/\n/g, '<br>')}</p>`}`).join('')}
    ${blank ? '<div class="sig"><div>توقيع العميل</div><div>التاريخ</div></div>' : ''}${docFoot()}</div>`;
}
function statementDoc(p) {
  const exps = db.expenses.filter(x => x.projectId === p.id), pd = paid(p);
  return `<div class="doc">${docHead('السجل المالي للمشروع', p.no || '—', today())}
    <div class="box"><b>المشروع:</b> ${esc(p.title)} · <b>العميل:</b> ${esc(clientName(p.clientId) || p.clientName || '—')}<br><b>الفترة:</b> ${fdate(p.start)} ← ${fdate(p.due)} · <b>الحالة:</b> ${PSTATUS[p.status]} · <b>الدفع:</b> ${PAYST[payState(p)]}</div>
    <h2>الدفعات</h2><table><tr><th>التاريخ</th><th>النوع</th><th>ملاحظة</th><th class="n">المبلغ</th></tr>${(p.payments || []).map(x => `<tr><td>${fdate(x.date)}</td><td>${x.type === 'deposit' ? 'عربون' : 'دفعة'}</td><td>${esc(x.note || '')}</td><td class="n">${da(x.amount)}</td></tr>`).join('') || '<tr><td colspan="4">لا توجد دفعات</td></tr>'}
      <tr class="tot"><td colspan="3">السعر المتفق عليه</td><td class="n">${da(p.price)}</td></tr><tr class="tot"><td colspan="3">المدفوع</td><td class="n">${da(pd)}</td></tr><tr class="tot"><td colspan="3"><b>المتبقي</b></td><td class="n"><b>${da(Math.max(0, num(p.price) - pd))}</b></td></tr></table>
    ${exps.length ? `<h2>مصاريف المشروع (داخلي)</h2><table>${exps.map(x => `<tr><td>${fdate(x.date)}</td><td>${esc(ECAT[x.cat] || '')}</td><td>${esc(x.note || '')}</td><td class="n">${da(x.amount)}</td></tr>`).join('')}<tr class="tot"><td colspan="3">ربح المشروع</td><td class="n"><b>${da(num(p.price) - sum(exps, x => x.amount))}</b></td></tr></table>` : ''}${docFoot()}</div>`;
}
function reportDoc() {
  const mk = eMonth || ym(today()), ex = db.expenses.filter(x => ym(x.date) === mk).sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="doc">${docHead('التقرير الشهري للمصاريف — ' + mName(mk), mk, today())}
    <table><tr><th>التاريخ</th><th>الفئة</th><th>النوع</th><th>المشروع</th><th>ملاحظة</th><th class="n">المبلغ</th></tr>${ex.map(x => `<tr><td>${fdate(x.date)}</td><td>${esc(ECAT[x.cat] || '')}</td><td>${x.kind === 'fixed' ? 'ثابت' : 'متغير'}</td><td>${esc((byId(db.projects, x.projectId) || {}).title || 'عام')}</td><td>${esc(x.note || '')}</td><td class="n">${da(x.amount)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="5"><b>المجموع</b></td><td class="n"><b>${da(sum(ex, x => x.amount))}</b></td></tr></table>
    <h2>حسب الفئة</h2><table>${Object.keys(ECAT).map(k => [k, sum(ex.filter(x => x.cat === k), x => x.amount)]).filter(x => x[1]).map(([k, v]) => `<tr><td>${ECAT[k]}</td><td class="n">${da(v)}</td></tr>`).join('')}</table>${docFoot()}</div>`;
}

/* ========== Invoices ========== */
const W1 = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const W10 = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const WT = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const WH = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
function w3(n) {
  const h = Math.floor(n / 100), r = n % 100, p = [];
  if (h) p.push(WH[h]);
  if (r) p.push(r < 10 ? W1[r] : r < 20 ? W10[r - 10] : (r % 10 ? W1[r % 10] + ' و' : '') + WT[Math.floor(r / 10)]);
  return p.join(' و');
}
function wGroup(n, one, two, few, many) {
  if (n === 1) return one; if (n === 2) return two;
  const r = n % 100; return w3(n) + ' ' + (r >= 3 && r <= 10 ? few : r === 0 || r < 3 ? one : many);
}
function tafqit(x) {
  let n = Math.round(Math.abs(+x || 0)); if (!n) return 'صفر';
  const g = [[1e9, 'مليار', 'ملياران', 'مليارات', 'مليار'], [1e6, 'مليون', 'مليونان', 'ملايين', 'مليون'], [1e3, 'ألف', 'ألفان', 'آلاف', 'ألف']], p = [];
  g.forEach(([v, ...f]) => { const k = Math.floor(n / v); if (k) { p.push(wGroup(k, ...f)); n %= v; } });
  if (n) p.push(w3(n));
  return p.join(' و');
}
const invWords = n => `فقط ${tafqit(n)} دينار جزائري لا غير`;
const IST = { unpaid: 'غير مدفوعة', partial: 'مدفوعة جزئيا', paid: 'مدفوعة' };
function invTotals(v) {
  const ht = sum(v.items || [], x => num(x.q) * num(x.p)), tva = Math.round(ht * num(v.tva) / 100), ttc = ht + tva, paid = Math.min(num(v.paid), ttc);
  return { ht, tva, ttc, paid, due: Math.max(0, ttc - paid), st: paid <= 0 ? 'unpaid' : paid >= ttc ? 'paid' : 'partial' };
}
function invFromQuote(q, paidAmt) {
  const i = q.inp, cl = byId(db.clients, q.clientId) || {}, addT = sum(q.snap.adds, a => a.p);
  const items = [{ d: q.snap.svc + ' — باقة ' + q.snap.pkName + (i.title ? ' (' + i.title + ')' : ''), q: 1, p: q.snap.price - addT }].concat(q.snap.adds.map(a => ({ d: a.n, q: 1, p: a.p })));
  return { client: q.clientName || cl.name || '', org: cl.org || '', phone: cl.phone || '', addr: cl.address || '', clientId: q.clientId || '', quoteId: q.id, projectId: q.projectId || '', items, paid: paidAmt || 0, notes: '' };
}
function invFromDraft() {
  readCalc(); const inp = draft, c = compute(inp), cl = byId(db.clients, inp.clientId) || {}, s = S();
  const items = [{ d: svcLabel(inp) + ' — باقة ' + s.pk[c.pk].n + (inp.title ? ' (' + inp.title + ')' : ''), q: 1, p: c.price - c.addT }].concat(c.adds.map(a => ({ d: a.n, q: 1, p: a.p })));
  const q = editingId ? byId(db.quotes, editingId) : null;
  return { client: cl.name || '', org: cl.org || '', phone: cl.phone || '', addr: cl.address || '', clientId: inp.clientId || '', quoteId: q ? q.id : '', projectId: q ? q.projectId || '' : '', items, paid: 0, notes: '' };
}
function invEdit(v) {
  const s = S(), isNew = !v.id; v = Object.assign({ date: today(), due: addDays(today(), 7), tva: s.tva || 0 }, v);
  if (v.projectId && isNew) { const p = byId(db.projects, v.projectId); if (p && paid(p)) v.paid = paid(p); }
  const rows = () => (v.items || []).map((x, i) => `<tr><td><input data-ii="${i}" data-if="d" value="${esc(x.d)}" aria-label="الوصف" style="margin:0"></td>
      <td style="width:70px"><input data-ii="${i}" data-if="q" type="number" min="0" step="any" value="${esc(x.q)}" aria-label="الكمية" style="margin:0"></td>
      <td style="width:130px"><input data-ii="${i}" data-if="p" type="number" min="0" step="any" value="${esc(x.p)}" aria-label="السعر" style="margin:0"></td>
      <td class="n" style="white-space:nowrap">${da(num(x.q) * num(x.p))}</td><td><button type="button" class="btn dg sm ic-only" data-idel="${i}" aria-label="حذف السطر">${icon('i-trash')}</button></td></tr>`).join('');
  const d = openDlg(isNew ? 'فاتورة جديدة' : 'الفاتورة ' + esc(v.no), `
    <div class="row">${field('اسم العميل *', 'client', v.client, 'text', 'maxlength="90"')}${field('المؤسسة', 'org', v.org)}</div>
    <div class="row">${field('الهاتف', 'phone', v.phone, 'tel')}${field('العنوان / NIF / RC للعميل', 'addr', v.addr)}</div>
    <div class="row">${field('تاريخ الفاتورة', 'date', v.date, 'date')}${field('آخر أجل للدفع', 'due', v.due, 'date')}${field('الرسم على القيمة المضافة %', 'tva', v.tva, 'number')}</div>
    <h3 style="margin-top:14px">البنود</h3><div class="tw"><table><tr><th>الوصف</th><th>الكمية</th><th>السعر (دج)</th><th class="n">المبلغ</th><th></th></tr><tbody id="irows">${rows()}</tbody></table></div>
    <button type="button" class="btn gh sm" id="iadd" style="margin-top:8px">${icon('i-plus')}إضافة بند</button>
    <div class="row" style="margin-top:12px">${field('المبلغ المدفوع (دج)', 'paid', v.paid, 'number')}${field('ملاحظة على الفاتورة', 'notes', v.notes)}</div>
    <div class="kv" id="itot" style="margin-top:10px"></div>`,
    `<button class="btn" type="button" id="iprint">${icon('i-print')}حفظ وطباعة PDF</button><button class="btn gh" type="button" id="idoc">${icon('i-down')}تنزيل Word</button><button class="btn gh" type="button" id="iwa">${icon('i-wa')}واتساب</button><button class="btn gh" type="button" id="isave">${icon('i-check')}حفظ فقط</button>`);
  const read = () => { const f = formData($('.db', d)); ['client', 'org', 'phone', 'addr', 'date', 'due', 'notes'].forEach(k => v[k] = f[k]); v.tva = num(f.tva); v.paid = num(f.paid); };
  const paint = () => { const t = invTotals(v); $('#itot', d).innerHTML = `${v.tva ? `<span>المبلغ خارج الرسم</span><span>${da(t.ht)}</span><span>TVA ${v.tva}%</span><span>${da(t.tva)}</span>` : ''}<span><b>المجموع</b></span><span><b>${da(t.ttc)}</b></span><span>المدفوع</span><span>${da(t.paid)}</span><span><b>المتبقي</b></span><span><b style="color:${t.due ? 'var(--warn)' : 'var(--ok)'}">${da(t.due)}</b></span><span style="grid-column:1/-1" class="hint">${esc(invWords(t.ttc))}</span>`; };
  const bind = () => {
    $$('[data-ii]', d).forEach(el => el.oninput = () => { const x = v.items[+el.dataset.ii]; x[el.dataset.if] = el.dataset.if === 'd' ? el.value : num(el.value); const tr = el.closest('tr'); tr.querySelector('td.n').textContent = da(num(x.q) * num(x.p)); paint(); });
    $$('[data-idel]', d).forEach(el => el.onclick = () => { v.items.splice(+el.dataset.idel, 1); $('#irows', d).innerHTML = rows(); bind(); paint(); });
  };
  $('#iadd', d).onclick = () => { v.items.push({ d: '', q: 1, p: 0 }); $('#irows', d).innerHTML = rows(); bind(); paint(); $$('[data-if="d"]', d).pop().focus(); };
  $('.db', d).addEventListener('input', e => { if (!e.target.dataset.ii) { read(); paint(); } });
  const store = () => { read(); if (!v.client) { toast('اكتب اسم العميل', true); $('[name=client]', d).focus(); return null; } v.items = v.items.filter(x => x.d || num(x.p));
    if (!v.items.length) { toast('أضف بندا واحدا على الأقل', true); return null; }
    let x = v.id ? byId(db.invoices, v.id) : null; if (x) Object.assign(x, v); else { x = Object.assign({ id: uid(), no: nextNo('FA') }, v); db.invoices.unshift(x); v = x; } save(); return x; };
  $('#isave', d).onclick = () => { const x = store(); if (x) { d.close(); toast('تم حفظ الفاتورة ' + x.no); if (location.hash.startsWith('#invoices')) vInvoices(); } };
  $('#iprint', d).onclick = () => { const x = store(); if (x) { d.close(); printHTML(invoiceDoc(x)); if (location.hash.startsWith('#invoices')) vInvoices(); } };
  $('#idoc', d).onclick = () => { const x = store(); if (x) { invWord(x); if (location.hash.startsWith('#invoices')) vInvoices(); } };
  $('#iwa', d).onclick = () => { const x = store(); if (x) waOpen(x.phone, invText(x)); };
  bind(); paint();
}
function invText(v) { const t = invTotals(v); return `السلام عليكم ${v.client}،\n\nفاتورة رقم ${v.no} من ${S().biz.name} بتاريخ ${fdate(v.date)}:\n` + v.items.map(x => `• ${x.d}: ${da(num(x.q) * num(x.p))}`).join('\n') + `\n\nالمجموع: ${da(t.ttc)}\nالمدفوع: ${da(t.paid)}\nالمتبقي: ${da(t.due)}${t.due ? ' (آخر أجل ' + fdate(v.due) + ')' : ''}\n\nشكرا لثقتكم.`; }
function invoiceDoc(v) {
  const s = S(), b = s.biz, t = invTotals(v), ids = [['NIF', b.nif], ['NIS', b.nis], ['RC', b.reg], ['AI', b.art]].filter(x => x[1]);
  return `<div class="doc">${docHead('فاتورة', v.no, v.date)}
    <div class="g2doc"><div class="box"><b>الفاتورة إلى:</b><br><b style="font-size:1.05rem">${esc(v.client)}</b>${v.org ? '<br>' + esc(v.org) : ''}${v.phone ? '<br><span dir="ltr">' + esc(v.phone) + '</span>' : ''}${v.addr ? '<br>' + esc(v.addr) : ''}</div>
      <div class="box"><b>رقم الفاتورة:</b> ${esc(v.no)}<br><b>التاريخ:</b> ${fdate(v.date)}<br><b>آخر أجل للدفع:</b> ${fdate(v.due)}${v.quoteId ? '<br><b>مرجع العرض:</b> ' + esc((byId(db.quotes, v.quoteId) || {}).no || '') : ''}${ids.length ? '<br>' + ids.map(x => `<b>${x[0]}:</b> <span dir="ltr">${esc(x[1])}</span>`).join(' · ') : ''}</div></div>
    <table style="margin-top:14px"><tr><th>#</th><th>الوصف</th><th class="n">الكمية</th><th class="n">سعر الوحدة</th><th class="n">المبلغ</th></tr>
      ${v.items.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.d)}</td><td class="n">${fmt(x.q)}</td><td class="n">${da(x.p)}</td><td class="n">${da(num(x.q) * num(x.p))}</td></tr>`).join('')}
      ${v.tva ? `<tr class="tot"><td colspan="4">المبلغ خارج الرسم (HT)</td><td class="n">${da(t.ht)}</td></tr><tr class="tot"><td colspan="4">الرسم على القيمة المضافة ${v.tva}%</td><td class="n">${da(t.tva)}</td></tr>` : ''}
      <tr class="tot"><td colspan="4"><b>المجموع${v.tva ? ' (TTC)' : ''}</b></td><td class="n"><b>${da(t.ttc)}</b></td></tr>
      ${t.paid ? `<tr class="tot"><td colspan="4">المدفوع</td><td class="n">${da(t.paid)}</td></tr><tr class="tot"><td colspan="4"><b>المتبقي للدفع</b></td><td class="n"><b>${da(t.due)}</b></td></tr>` : ''}</table>
    <p style="margin:12px 0 4px">أُوقفت هذه الفاتورة على مبلغ: <b>${esc(invWords(t.ttc))}</b>.</p>
    ${!v.tva && s.tvaNote ? `<p class="hint" style="margin:4px 0;color:#455">${esc(s.tvaNote)}</p>` : ''}
    <p style="margin:4px 0">طريقة الدفع: ${esc(s.terms.pay)}.</p>${v.notes ? `<p style="margin:4px 0">${esc(v.notes)}</p>` : ''}
    <p style="margin:6px 0"><b>الحالة:</b> ${IST[t.st]}</p>
    <div class="sig"><div>توقيع وختم مقدم الخدمة<br>${esc(b.name)}</div><div>استلام العميل</div></div>${docFoot()}</div>`;
}
function invWord(v) {
  const css = `body{font-family:Arial,'Segoe UI',sans-serif;direction:rtl;color:#0e2123;font-size:12pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfdcdb;padding:6px 8px;text-align:right}th{background:#eaf5f4}
    .n{text-align:left}.tot td{background:#f4f9f9}.box{border:1px solid #cfdcdb;padding:8px 10px;margin:6px 0}.dhd,.lg,.meta,.g2doc,.sig{display:block}.lg svg{display:none}.sig div{margin-top:24px}h1{color:#0a756e}.hint{color:#556}.ft{margin-top:20px;color:#778;font-size:10pt}`;
  download(`invoice-${v.no}.doc`, `﻿<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(v.no)}</title><style>${css}</style></head><body dir="rtl">${invoiceDoc(v)}</body></html>`, 'application/msword');
  toast('تم تنزيل الفاتورة بصيغة Word');
}
let iFilter = '';
function vInvoices() {
  const list = db.invoices.filter(v => !iFilter || (v.no + ' ' + v.client + ' ' + (v.org || '')).toLowerCase().includes(iFilter.toLowerCase()));
  const tot = sum(db.invoices, v => invTotals(v).ttc), due = sum(db.invoices, v => invTotals(v).due);
  view.innerHTML = head('الفواتير', `${db.invoices.length} فاتورة · المجموع ${da(tot)} · غير محصل ${da(due)}`, `<button class="btn" data-a="invNew">${icon('i-plus')}فاتورة جديدة</button>`) +
    `<div class="filters"><input id="is" placeholder="ابحث برقم الفاتورة أو اسم العميل" value="${esc(iFilter)}" aria-label="بحث"></div>
    <div class="list">${list.length ? list.map(v => { const t = invTotals(v); return `<article class="card item"><div><h3><span class="num">${esc(v.no)}</span><span class="bd st-${t.st}">${IST[t.st]}</span>${esc(v.client)}</h3>
      <div class="meta"><span>${fdate(v.date)}</span>${t.due ? `<span style="color:${v.due && v.due < today() ? 'var(--warn)' : 'inherit'}">آخر أجل ${fdate(v.due)}</span>` : ''}<span>${v.items.length} بند</span></div></div>
      <div class="amt">${da(t.ttc)}${t.due ? `<div class="hint" style="margin:0;color:var(--warn)">متبقي ${da(t.due)}</div>` : ''}</div>
      <div class="acts"><button class="btn sm" data-a="invPrint" data-id="${v.id}">${icon('i-print')}PDF</button><button class="btn gh sm" data-a="invWord" data-id="${v.id}">${icon('i-down')}Word</button>
        <button class="btn gh sm" data-a="invOpen" data-id="${v.id}">${icon('i-edit')}تعديل</button><button class="btn gh sm" data-a="invWa" data-id="${v.id}">${icon('i-wa')}واتساب</button>
        ${t.due ? `<button class="btn gh sm" data-a="invPaid" data-id="${v.id}">${icon('i-check')}تم الدفع</button>` : ''}<button class="btn dg sm" data-a="invDel" data-id="${v.id}">${icon('i-trash')}حذف</button></div></article>`; }).join('')
      : emptyState('i-money', db.invoices.length ? 'لا توجد نتائج.' : 'لا توجد فواتير بعد. احسب السعر في الحاسبة واضغط «فاتورة»، أو أنشئ فاتورة يدويا.', `<button class="btn" data-a="invNew">${icon('i-plus')}فاتورة جديدة</button>`)}</div>`;
  $('#is').oninput = e => { iFilter = e.target.value; const p = e.target.selectionStart; vInvoices(); const n = $('#is'); n.focus(); n.setSelectionRange(p, p); };
}

/* ========== Actions (event delegation) ========== */
const A = {
  newQuote: () => { draft = newInput(); editingId = ''; keepDraft(); },
  resetCalc: async () => { if (!await ask('بدء عرض جديد؟ سيتم مسح المدخلات الحالية من الحاسبة (العروض المحفوظة لا تتأثر).', { ok: 'عرض جديد' })) return; draft = newInput(); editingId = ''; keepDraft(); vCalc(); },
  saveQuote: () => { const q = buildQuote(false); toast(`تم حفظ العرض ${q.no}`); setTimeout(() => go('quotes/' + q.id), 350); },
  saveAsNew: () => { editingId = ''; const q = buildQuote(true); toast(`تم إنشاء عرض جديد ${q.no}`); setTimeout(() => go('quotes/' + q.id), 350); },
  quickClient: () => { readCalc(); editClient('', c => { draft.clientId = c.id; if (c.type) draft.ct = c.type; keepDraft(); vCalc(); }); },
  loyalty: () => { readCalc(); draft.disc = S().loyaltyPct; keepDraft(); vCalc(); toast(`تم تطبيق خصم الوفاء ${S().loyaltyPct}%`); },
  pickPk: id => { readCalc(); draft.pk = +id; keepDraft(); $$('.pkg').forEach((b, i) => b.setAttribute('aria-pressed', i === +id)); paintRes(); },
  addAddon: id => { readCalc(); if (!draft.ad.includes(id)) draft.ad.push(id); keepDraft(); vCalc(); toast('تمت إضافة الخدمة إلى العرض'); },
  resetPk: () => { readCalc(); draft.ov = [0, 0, 0]; draft.inc = clone(S().inc[svcOf(draft.sv).k] || S().inc.video); keepDraft(); vCalc(); },
  qPdf: id => printHTML(quoteDoc(byId(db.quotes, id), false)),
  qPdfIn: id => printHTML(quoteDoc(byId(db.quotes, id), true)),
  qWa: id => { const q = byId(db.quotes, id), c = byId(db.clients, q.clientId); waOpen(c && c.phone, quoteText(q)); if (q.status === 'draft') { q.status = 'sent'; save(); vQuotes(); } },
  qMail: id => { const q = byId(db.quotes, id), c = byId(db.clients, q.clientId); location.href = `mailto:${encodeURIComponent((c && c.email) || '')}?subject=${encodeURIComponent('عرض سعر ' + q.no + ' — ' + S().biz.name)}&body=${encodeURIComponent(quoteText(q))}`; if (q.status === 'draft') { q.status = 'sent'; save(); vQuotes(); } },
  qDup: id => { const q = byId(db.quotes, id), t = today(); const n = Object.assign(clone(q), { id: uid(), no: nextNo('MV'), date: t, expiry: addDays(t, num(q.inp.val) || 7), status: 'draft', projectId: '' }); db.quotes.unshift(n); save(); toast('تم نسخ العرض ' + n.no); vQuotes(n.id); },
  qDel: async id => { const q = byId(db.quotes, id); if (!await ask(`حذف العرض ${q.no} نهائيا؟`, { ok: 'حذف', danger: true })) return; db.quotes = db.quotes.filter(x => x.id !== id); if (editingId === id) editingId = ''; save(); toast('تم حذف العرض'); vQuotes(); },
  qToProject: id => { const q = byId(db.quotes, id); const p = newProjectFromQuote(q); toast('تم تحويل العرض إلى مشروع'); go('projects/' + p.id); },
  calcInvoice: () => invEdit(invFromDraft()),
  calcQuotePdf: () => { const q = buildQuote(false); printHTML(quoteDoc(q, false)); },
  qInvoice: id => { const q = byId(db.quotes, id); const p = q.projectId ? byId(db.projects, q.projectId) : null; invEdit(invFromQuote(q, p ? paid(p) : 0)); },
  pInvoice: id => { const p = byId(db.projects, id), q = byId(db.quotes, p.quoteId);
    const v = q ? invFromQuote(q, paid(p)) : { client: clientName(p.clientId) || p.clientName || '', clientId: p.clientId, items: [{ d: p.title, q: 1, p: num(p.price) }], paid: paid(p), notes: '' };
    const c = byId(db.clients, p.clientId) || {}; Object.assign(v, { projectId: p.id, phone: v.phone || c.phone || '', org: v.org || c.org || '' }); if (q && num(p.price) !== q.snap.price) v.items = [{ d: p.title, q: 1, p: num(p.price) }]; invEdit(v); },
  invNew: () => invEdit({ client: '', items: [{ d: '', q: 1, p: 0 }], paid: 0, notes: '' }),
  invOpen: id => invEdit(clone(byId(db.invoices, id))),
  invPrint: id => printHTML(invoiceDoc(byId(db.invoices, id))), invWord: id => invWord(byId(db.invoices, id)),
  invWa: id => { const v = byId(db.invoices, id); waOpen(v.phone, invText(v)); },
  invPaid: async id => { const v = byId(db.invoices, id), t = invTotals(v); if (!await ask(`تسجيل الفاتورة ${v.no} كمدفوعة بالكامل (${da(t.ttc)})؟`, { ok: 'تم الدفع' })) return; v.paid = t.ttc; save(); toast('الفاتورة مدفوعة'); vInvoices(); },
  invDel: async id => { const v = byId(db.invoices, id); if (!await ask(`حذف الفاتورة ${v.no}؟ الأفضل إلغاؤها بفاتورة تصحيحية بدل الحذف إذا أُرسلت للعميل.`, { ok: 'حذف', danger: true })) return; db.invoices = db.invoices.filter(x => x.id !== id); save(); toast('تم حذف الفاتورة'); vInvoices(); },
  qContract: id => { const q = byId(db.quotes, id); if (!q) return; const c = contractFromQuote(q); go('contracts/' + c.id); },
  newClient: () => editClient(''), clientEdit: id => editClient(id), clientView: id => clientView(id),
  clientWa: id => { const c = byId(db.clients, id); waOpen(c.phone, `السلام عليكم ${c.name}،\n`); },
  clientDel: async id => { const c = byId(db.clients, id), st = clientStats(id); if (!await ask(`حذف العميل «${c.name}»؟ ${st.qs.length ? 'عروضه (' + st.qs.length + ') ومشاريعه تبقى محفوظة باسمه.' : ''}`, { ok: 'حذف', danger: true })) return;
    db.clients = db.clients.filter(x => x.id !== id); db.quotes.forEach(q => { if (q.clientId === id) { q.clientId = ''; q.clientName = c.name; } }); db.projects.forEach(p => { if (p.clientId === id) { p.clientId = ''; p.clientName = c.name; } }); save(); toast('تم حذف العميل'); vClients(); },
  newProject: () => projOpen(''), projOpen: id => projOpen(id), projPay: id => projOpen(id), projStatement: id => printHTML(statementDoc(byId(db.projects, id))),
  projDel: async id => { const p = byId(db.projects, id); if (!await ask(`حذف المشروع «${p.title}» مع سجل دفعاته؟`, { ok: 'حذف', danger: true })) return; db.projects = db.projects.filter(x => x.id !== id); db.quotes.forEach(q => { if (q.projectId === id) q.projectId = ''; }); save(); toast('تم حذف المشروع'); vProjects(); },
  newBrief: () => briefEdit(''), briefEdit: id => briefEdit(id), briefPrint: id => printHTML(briefDoc(byId(db.briefs, id))), blankBrief: () => printHTML(briefDoc(null)),
  briefQuote: id => { const b = byId(db.briefs, id); draft = newInput('', { clientId: b.clientId || '', title: (b.idea || '').slice(0, 80), bm: b.budget ? 'budget' : 'est', bud: num(b.budget), notes: b.notes || '', briefId: b.id }); const c = byId(db.clients, b.clientId); if (c && c.type) draft.ct = c.type; editingId = ''; keepDraft(); go('calc'); },
  briefDel: async id => { if (!await ask('حذف هذا البريف؟', { ok: 'حذف', danger: true })) return; db.briefs = db.briefs.filter(x => x.id !== id); save(); toast('تم حذف البريف'); vBriefs(); },
  ctNew: () => { const q = byId(db.quotes, $('#ctq').value); if (!q) return; const c = contractFromQuote(q); toast('تم إنشاء العقد ' + c.no); vContracts(c.id); },
  ctEdit: id => ctEdit(id), ctPrint: id => printHTML(contractDoc(byId(db.contracts, id))),
  ctDel: async id => { if (!await ask('حذف هذا العقد؟', { ok: 'حذف', danger: true })) return; db.contracts = db.contracts.filter(x => x.id !== id); save(); toast('تم حذف العقد'); vContracts(); },
  newExpense: id => expEdit('', id), expEdit: id => expEdit(id),
  expDel: async id => { if (!await ask('حذف هذا المصروف؟', { ok: 'حذف', danger: true })) return; db.expenses = db.expenses.filter(x => x.id !== id); save(); toast('تم حذف المصروف'); vExpenses(); },
  eqNew: () => eqEdit(''), eqEdit: id => eqEdit(id),
  eqDel: async id => { if (!await ask('حذف هذه المعدات من القائمة؟', { ok: 'حذف', danger: true })) return; db.equipment = db.equipment.filter(x => x.id !== id); save(); toast('تم الحذف'); vExpenses('equipment'); },
  repPrint: () => printHTML(reportDoc()),
  saveSec: id => saveSec(id), svcEdit: id => svcEdit(id),
  rowAdd: (_, b) => { const k = b.dataset.k, arr = S()[k]; arr.push(k === 'addons' ? { id: uid(), n: 'خدمة إضافية جديدة', p: 0 } : { id: uid(), n: 'جديد', m: 1, g: 'أخرى' }); save(); vSettings(); },
  rowDel: async (i, b) => { const k = b.dataset.k, arr = S()[k]; if (arr.length <= 1) { toast('يجب أن يبقى عنصر واحد على الأقل', true); return; } if (!await ask(`حذف «${arr[+i].n}»؟`, { ok: 'حذف', danger: true })) return; arr.splice(+i, 1); save(); toast('تم الحذف'); vSettings(); },
  exportJson: () => { download(`foton-backup-${today()}.json`, JSON.stringify(db, null, 1), 'application/json'); toast('تم تصدير النسخة الاحتياطية'); },
  restorePrev: async () => { const p = localStorage.getItem(PREV); if (!p) { toast('لا توجد نسخة سابقة محفوظة', true); return; } if (!await ask('استرجاع النسخة السابقة (قبل آخر استيراد أو مسح)؟ البيانات الحالية ستُستبدل.', { ok: 'استرجاع' })) return; const cur = localStorage.getItem(KEY); localStorage.setItem(KEY, p); if (cur) localStorage.setItem(PREV, cur); load(); toast('تم الاسترجاع'); route(); },
  csv: id => exportCSV(id),
  wipe: async () => { if (!await ask('سيتم مسح كل العملاء والعروض والمشاريع والمصاريف والإعدادات من هذا المتصفح. صدّر نسخة احتياطية قبل المتابعة.', { ok: 'مسح كل شيء', danger: true, word: 'حذف' })) return;
    snapshot(); db = defaults(); save(); localStorage.removeItem(DRAFT); draft = newInput(); editingId = ''; toast('تم مسح البيانات. يمكنك الاسترجاع من «استرجاع النسخة السابقة».'); go('dash'); }
};
function onAct(e) { const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT') return; const f = A[b.dataset.a]; if (!f) return; if (b.tagName !== 'A') e.preventDefault(); f(b.dataset.id || '', b, e); }
view.addEventListener('click', onAct); dlg.addEventListener('click', onAct);
view.addEventListener('change', e => { const el = e.target; if (el.dataset.ch === 'qstatus') { const q = byId(db.quotes, el.dataset.id); q.status = el.value; save(); toast('تم تحديث حالة العرض: ' + QST[q.status]);
  if (q.status === 'accepted' && !q.projectId) ask(`العرض ${q.no} مقبول. تحويله الآن إلى مشروع قيد التنفيذ؟`, { ok: 'تحويل إلى مشروع' }).then(ok => { if (ok) { const p = newProjectFromQuote(q); go('projects/' + p.id); } else vQuotes(); }); else vQuotes(); } });

/* ========== Header tools ========== */
function paintTools() {
  const l = document.documentElement.getAttribute('data-theme') === 'light';
  $('#tg').innerHTML = icon(l ? 'i-moon' : 'i-sun', 'i ig') + (l ? 'الوضع الداكن' : 'الوضع الفاتح');
  $('#snd').innerHTML = icon(S().sound ? 'i-vol' : 'i-mute', 'i ig'); $('#snd').setAttribute('aria-label', S().sound ? 'كتم الصوت' : 'تشغيل الصوت'); $('#snd').title = $('#snd').getAttribute('aria-label');
}
$('#tg').onclick = () => { const r = document.documentElement, l = r.getAttribute('data-theme') !== 'light'; if (l) r.setAttribute('data-theme', 'light'); else r.removeAttribute('data-theme'); try { localStorage.setItem('mv_theme', l ? 'light' : 'dark'); } catch (e) {} paintTools(); };
$('#snd').onclick = () => { S().sound = !S().sound; save(); paintTools(); if (S().sound) { ac(); setTimeout(sClick, 30); } };

/* ========== Boot ========== */
/* Cloud bridge: cloud.js (Firebase) reads and replaces data through this object. */
const CFG = window.FOTON_FIREBASE && window.FOTON_FIREBASE.apiKey ? window.FOTON_FIREBASE : null;
window.MVF = {
  get db() { return db; }, KEY, PREV, toast, ask, icon, esc, snapshot,
  isEmpty: d => !['clients', 'quotes', 'projects', 'briefs', 'contracts', 'invoices', 'expenses', 'equipment'].some(k => (d[k] || []).length),
  adopt(d) { db = normalize(clone(d)); try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} paintTools(); if (!dlg.open) route(); },
  wipeLocal() { [KEY, DRAFT, PREV].forEach(k => localStorage.removeItem(k)); }
};
load(); loadDraft(); save(); paintTools();
if (CFG) { document.documentElement.classList.add('locked'); import('./cloud.js').then(m => m.start(CFG, window.MVF)).catch(() => { if (localStorage.getItem('mvf_uid')) { document.documentElement.classList.remove('locked'); toast('بدون اتصال: تعمل على النسخة المحفوظة في هذا الجهاز', true); } else { const g = document.getElementById('gate'); if (g) g.querySelector('.gmsg').textContent = 'تعذر الاتصال. أول تسجيل دخول يحتاج إنترنت.'; } }); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('afterprint', () => { $('#print').innerHTML = ''; });
route();
}
