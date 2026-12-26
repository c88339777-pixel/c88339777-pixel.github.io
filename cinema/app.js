const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const q = new URLSearchParams(location.hash.slice(1));
const v = $('v');
let peer, hostConn, conns = [], size = 1, mic, state = null;
const calls = new Map();
const say = t => $('status').textContent = t;
const log = t => { $('log').append(el('div', { textContent: t })); $('log').scrollTop = 1e9; };
const send = (m, except) => conns.forEach(c => c !== except && c.open && c.send(m));

fetch('films.json', { cache: 'no-store' }).then(r => r.json()).then(films => {
  const film = films.find(f => f.id === q.get('film'));
  if (film) return openRoom(film);
  let picked;
  const say2 = () => $('picked').textContent = 'هنوز فیلمی اضافه نشده.';
  const pick = f => {
    picked = f;
    $('htitle').textContent = f.title; $('hdesc').textContent = f.desc || '';
    $('picked').textContent = 'فیلم انتخاب‌شده: ' + f.title;
    $('hero').style.setProperty('--poster', f.poster ? `url(${JSON.stringify(f.poster)})` : 'none');
    [...$('films').children].forEach((c, i) => c.classList.toggle('on', films[i] === f));
  };
  for (const f of films) {
    const art = f.poster ? el('img', { src: f.poster, alt: '' }) : el('div', { className: 'art', textContent: '▶' });
    $('films').append(el('button', { className: 'poster', onclick: () => pick(f) }, art, el('b', { textContent: f.title })));
  }
  for (const [n, name, info] of [[1, 'یک نفره', 'تماشای اختصاصی'], [2, 'دو نفره', 'چت متنی • گفتگوی صوتی'], [4, 'چهار نفره', 'چت متنی • گفتگوی صوتی']])
    $('rooms').append(el('button', { className: 'room r' + n, onclick: () => {
        if (!picked) return say2(); location.hash = new URLSearchParams({ film: picked.id, size: n }); location.reload(); } },
      el('span', { className: 'info' }, el('b', { textContent: 'اتاق ' + name }), el('small', { textContent: info }), el('em', { textContent: 'ساخت اتاق ‹' })),
      el('span', { className: 'icon', textContent: String(n).replace(/\d/, d => '۰۱۲۳۴۵۶۷۸۹'[d]) })));
  if (films[0]) pick(films[0]);
}).catch(() => $('films').textContent = 'فهرست فیلم‌ها بارگذاری نشد.');

function openRoom(film) {
  $('home').hidden = true; $('room').hidden = false; $('title').textContent = film.title;
  if (film.url.includes('.m3u8') && window.Hls && Hls.isSupported()) { const h = new Hls(); h.loadSource(film.url); h.attachMedia(v); }
  else v.src = film.url; // mp4 و mkv را خود مرورگر پخش می‌کند
  v.onerror = () => say('این مرورگر فرمت یا صدای این فایل رو پشتیبانی نمی‌کنه، یا لینک مشکل داره. Chrome رو امتحان کن یا نسخه‌ی mp4 بذار.');
  size = [1, 2, 4].includes(+q.get('size')) ? +q.get('size') : 1;
  if (size === 1) { $('invite').hidden = $('mic').hidden = $('chat').hidden = true; return; }
  const hostId = q.get('room');
  if (!window.Peer) return say('سرویس اتاق در دسترس نیست.');
  peer = new Peer();
  peer.on('error', e => say('خطای اتصال: ' + e.type));
  peer.on('call', call => { call.answer(mic); hear(call); });
  peer.on('open', id => {
    if (!hostId) {
      q.set('room', id); history.replaceState(null, '', '#' + q);
      say('اتاق آماده‌ست؛ لینک دعوت رو بفرست.');
      peer.on('connection', accept);
      for (const ev of ['play', 'pause', 'seeked']) v.addEventListener(ev, () => send(snapshot()));
      setInterval(() => send(snapshot()), 5000);
    } else {
      v.controls = false; $('sync').hidden = false;
      hostConn = peer.connect(hostId, { reliable: true }); conns = [hostConn];
      hostConn.on('open', () => say('وصل شدی. پخش دست سازنده‌ی اتاقه.'));
      hostConn.on('data', receive);
      hostConn.on('close', () => say('اتاق بسته شد.'));
    }
  });
}
const snapshot = () => ({ type: 'state', t: v.currentTime, paused: v.paused });
function roster() {
  const ids = conns.map(c => c.peer);
  send({ type: 'roster', ids: [peer.id, ...ids] });
}
function accept(c) {
  c.on('open', () => {
    if (conns.length >= size - 1) { c.send({ type: 'full' }); return setTimeout(() => c.close(), 500); }
    conns.push(c); c.send(snapshot()); roster(); log('یک نفر وارد شد.');
  });
  c.on('data', m => { if (conns.includes(c) && m?.type === 'chat') { log('دوست: ' + m.text); send(m, c); } });
  c.on('close', () => { if (!conns.includes(c)) return; conns = conns.filter(x => x !== c); roster(); log('یک نفر خارج شد.'); });
}
let ids = [];
function receive(m) {
  if (m.type === 'chat') log('دوست: ' + m.text);
  if (m.type === 'full') say('اتاق پره.');
  if (m.type === 'roster') { ids = m.ids; callAll(); }
  if (m.type === 'state') { state = m; apply(); }
}
function apply() {
  if (!state) return;
  if (Math.abs(v.currentTime - state.t) > 1.5) v.currentTime = state.t;
  if (state.paused) v.pause(); else v.play().catch(() => say('برای شروع، «همگام شدن» رو بزن.'));
}
$('sync').onclick = apply;
function hear(call) {
  calls.get(call.peer)?.audio?.remove();
  const item = { call }; calls.set(call.peer, item);
  call.on('stream', s => { item.audio?.remove(); item.audio = el('audio', { srcObject: s, autoplay: true }); $('audio').append(item.audio); });
}
// هر کسی که میکروفونش روشنه، صداش رو برای بقیه می‌فرسته
function callAll() {
  if (!mic) return;
  const others = hostConn ? ids : conns.map(c => c.peer);
  for (const id of others) if (id !== peer.id) hear(peer.call(id, mic));
}
$('mic').onclick = async () => {
  try {
    if (!mic) { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } }); callAll(); $('mic').textContent = 'بستن میکروفون'; }
    else { const t = mic.getAudioTracks()[0]; t.enabled = !t.enabled; $('mic').textContent = t.enabled ? 'بستن میکروفون' : 'باز کردن میکروفون'; }
  } catch { say('دسترسی به میکروفون داده نشد.'); }
};
$('f').onsubmit = e => {
  e.preventDefault(); const text = $('msg').value.trim(); if (!text) return;
  send({ type: 'chat', text }); log('من: ' + text); $('msg').value = '';
};
$('invite').onclick = () => navigator.clipboard.writeText(location.href).then(() => say('لینک کپی شد.'), () => say(location.href));
window.onhashchange = () => location.reload();
document.querySelectorAll('[data-go]').forEach(a => a.onclick = () => {
  if ($('home').hidden) location.href = './'; else $(a.dataset.go + '-h').scrollIntoView({ behavior: 'smooth' }); });
