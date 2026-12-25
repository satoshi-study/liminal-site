// ログインなしのお試し：入口 → 会話 6 往復 → 登録の案内
import {MAX_CUPS, apiBase, errorText, isInAppBrowser, lookFor, sourceOf, voiceTrialOpen} from './logic.js';
import {HELLO, SERVED, servedFile, smiles} from './lines.js';
import * as voice from './voice.js?v=2';

const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const API = apiBase(location);
const SOURCE = sourceOf(location.search);
const NAME = {nagi: '凪', saku: '朔'};
const SIGNUP = 'https://app.liminal-cafe.jp/?ref=trial';
const STORE = 'https://apps.apple.com/jp/app/apple-store/id6772052565?pt=128900036&ct=trial&mt=8';
const IPPAI = 'https://liminal-cafe.jp/ippai/?from=trial';
const ROUNDS = 6;
const HINTS = ['仕事終わった。疲れた', 'おすすめの過ごし方ある？', '転職しようか迷ってる'];
const GLASS = '<svg viewBox="0 0 30 34.5" aria-hidden="true"><path d="M4.4 10h21.2l-2.3 20.6Q15 32.3 6.7 30.6z" fill="#E8A54A"/><path d="M4.4 10h21.2" stroke="#FFE0A8" stroke-width="1.2"/><rect x="11" y="12" width="8.5" height="8" rx="1.6" transform="rotate(-14 15 16)" fill="rgba(255,255,255,.32)" stroke="rgba(255,255,255,.5)" stroke-width=".7"/><path d="M3.6 3h22.8l-3 28.5Q15 33.5 6.6 31.5z" fill="rgba(255,255,255,.1)" stroke="rgba(245,242,234,.85)" stroke-width="1.3" stroke-linejoin="round"/></svg>';

let s = null;      // {id, cast, turn, left, cups, crisis}
let busy = false;

// ── 回数（ページを開いたあいだに、それぞれ 1 回だけ。失敗しても止めない）
const counted = new Set();
function count(event) {
  if (counted.has(event)) return;
  counted.add(event);
  try { navigator.sendBeacon(`${API}/api/trial-count?e=${event}${SOURCE ? `&from=${SOURCE}` : ''}`); } catch (e) {}
}

// ── サーバー。単純リクエスト（text/plain）で送る。届かなければ {error: 'network'}
async function call(path, body) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 60000);
  try {
    const r = await fetch(`${API}/api/trial/${path}`, {
      method: 'POST', body: JSON.stringify(body), signal: stop.signal,
      headers: {'Content-Type': 'text/plain'}, credentials: 'omit',
    });
    const data = await r.json();
    return r.ok ? data : {error: data.error || 'retry'};
  } catch (e) {
    return {error: 'network'};
  } finally {
    clearTimeout(timer);
  }
}

// ── 動く立ち絵（cast.html）。出せない端末では、杯数ごとの静止画のまま
const lives = [];
function mountLive(box, cast) {
  const frame = document.createElement('iframe');
  const live = {box, cast, frame, ready: false, stage: 0};
  frame.src = `cast.html?c=${cast}`;
  frame.title = '';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  box.append(frame);
  lives.push(live);
  return live;
}
function clearLives() {
  for (const l of lives.splice(0)) { l.frame.remove(); l.box.classList.remove('on'); }
}
function tell(live, cmd, data = {}) {
  if (live && live.ready) live.frame.contentWindow.postMessage({liminalCast: live.cast, cmd, ...data}, location.origin);
}
addEventListener('message', e => {
  const live = lives.find(l => l.frame.contentWindow === e.source);
  if (!live || !e.data) return;
  if (!e.data.ready) { live.ready = false; live.box.classList.remove('on'); return; }   // 描けない・途中で落ちた
  live.ready = true;
  live.box.classList.add('on');
  if (live.stage) tell(live, 'drunk', {stage: live.stage});
});
/** 見た目の段を替える（動く絵と、動かない端末の静止画の両方） */
function setLook(live, look) {
  if (!live || live.stage === look) return;
  live.stage = look;
  live.box.querySelector('img').src = `img/${live.cast}_${look}.jpg`;
  tell(live, 'drunk', {stage: look});
}

// ── 入口：いつもの凪と 3 杯目の凪が、かわるがわる話しかける（台詞は店の録音と同じ文）
const DOOR = [
  {look: 0, when: 'いつもの凪', line: HELLO.nagi},
  {look: 3, when: '3杯目の凪', line: SERVED.nagi[2][1]},
];
let doorTimer = 0;
function openDoor() {
  const live = mountLive($('door-live'), 'nagi');
  let i = 0;
  const show = () => {
    const d = DOOR[i];
    setLook(live, d.look);
    $('door-when').textContent = d.when;
    $('door-line').textContent = d.line.replace('　', '\n');
  };
  show();
  doorTimer = setInterval(() => { i = 1 - i; show(); }, 5000);
}
function closeDoor() {
  clearInterval(doorTimer);
  clearLives();
  $('door-live').querySelector('img').src = 'img/nagi_0.jpg';
}
openDoor();

let me = null;   // 会話の画面の立ち絵。声は最初は切（電車や人前でも押せるように）
const say = file => voice.play(`${s.cast}/${file}`, env => tell(me, 'voice', {env}));

// ── 文字を打っている間は、立ち絵を小さくして入力欄をキーボードの上に置く
const vv = window.visualViewport;
let tall = 0;
function fit() {
  if (!vv || $('talk').hidden) return;
  tall = Math.max(tall, vv.height);
  const typing = document.activeElement === $('text') && vv.height < tall * .8;
  document.documentElement.style.setProperty('--vh', `${Math.round(vv.height)}px`);
  $('talk').classList.toggle('typing', typing);
  window.scrollTo(0, 0);
  $('log').scrollTop = $('log').scrollHeight;
}
if (vv) vv.addEventListener('resize', fit);
addEventListener('orientationchange', () => { tall = 0; });

// ── 画面
function add(kind, text) {
  const p = document.createElement('p');
  p.className = kind;
  p.textContent = text;
  $('log').append(p);
  $('log').scrollTop = $('log').scrollHeight;
  return p;
}
function mark(bubble, cups) {   // 酔って話した返事の右上の印（店と同じ）
  bubble.insertAdjacentHTML('beforeend', `<span class="mark" aria-hidden="true">${GLASS}${cups}</span>`);
}
function draw() {
  const look = s.crisis ? 0 : lookFor(s.cast, s.cups);
  setLook(me, look);
  $('left').textContent = `あと${s.left}回`;
  while ($('glasses').children.length > s.cups) $('glasses').lastChild.remove();
  while ($('glasses').children.length < s.cups) $('glasses').insertAdjacentHTML('beforeend', GLASS);
  $('glasses').setAttribute('aria-label', s.cups ? `${s.cups}杯出しました` : 'まだ出していません');
  const max = MAX_CUPS[s.cast];
  $('pour').hidden = s.crisis || s.turn === 0 || s.left === 0;
  $('pour').disabled = busy || s.cups >= max;
  $('pour').innerHTML = GLASS + (s.cups >= max ? `${max}杯出しました` : s.cups ? 'もう一杯出す（無料）' : `${NAME[s.cast]}に一杯出す（無料）`);
  $('go').disabled = busy || !$('text').value.trim();
  $('text').readOnly = busy;   // 送れなかった文を戻すので、待つ間は書き足させない（キーボードは閉じない）
  $('hints').hidden = s.turn > 0 || busy;
  $('log').scrollTop = $('log').scrollHeight;   // 下のボタンが出入りして会話欄の高さが変わっても、最後の文を隠さない
}

const starts = $('entry').querySelectorAll('[name="cast"]');
const lockStarts = off => starts.forEach(b => { b.disabled = off; });
$('door').addEventListener('click', () => { if (!busy) starts[0].click(); });   // 絵は凪なので、凪と始まる

$('entry').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  const cast = e.submitter && e.submitter.value === 'saku' ? 'saku' : 'nagi';
  lockStarts(true);
  $('entry-error').hidden = true;
  const r = await call('start', {cast, consent: true});
  busy = false;
  lockStarts(false);
  if (r.error) {
    const shut = r.error === 'full' || r.error === 'ip_limit';
    $('entry-error').textContent = shut ? errorText(r.error) : 'つながりませんでした。もう一度押してください。';
    if (shut) {
      const links = document.createElement('p');
      links.innerHTML = `<a href="${SIGNUP}" data-signup>登録すると、いまから話せます（無料）</a><br><a href="${IPPAI}">「今夜の一杯」で遊ぶ</a>`;
      links.querySelector('[data-signup]').addEventListener('click', () => count('signup'));
      $('entry-error').append(links);
    }
    $('entry-error').hidden = false;
    return;
  }
  count('start');
  s = {id: r.id, cast, turn: 0, left: r.rounds_left, cups: 0, crisis: false};
  $('app').dataset.cast = cast;
  $('who').textContent = NAME[cast];
  closeDoor();
  $('live').innerHTML = `<img src="img/${cast}_0.jpg" alt="${NAME[cast]}">`;
  me = mountLive($('live'), cast);
  $('log').replaceChildren();
  $('foot').hidden = false;
  $('talk').classList.remove('done');
  $('entry').hidden = true;
  $('talk').hidden = false;
  window.scrollTo(0, 0);
  add('msg cast', r.greeting);
  draw();
  fit();
});

for (const h of HINTS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = h;
  b.addEventListener('click', () => { $('text').value = h; draw(); $('text').focus(); });
  $('hints').append(b);
}

$('pour').addEventListener('click', () => {
  if (busy || s.cups >= MAX_CUPS[s.cast]) return;
  s.cups += 1;
  count('pour');
  add('sys', `${NAME[s.cast]}に一杯出しました（${s.cups}杯目）`);
  const take = Math.random() < .5 ? 0 : 1;
  mark(add('msg cast', SERVED[s.cast][s.cups - 1][take]), s.cups);
  $('swell').classList.remove('go');
  void $('swell').offsetWidth;
  $('swell').classList.add('go');
  draw();
  say(servedFile(s.cups, take));
});

$('text').addEventListener('input', () => {
  if (!s) return;
  draw();
  if (!busy) tell(me, 'scene', {scene: $('text').value ? 'typing' : 'idle'});
});
$('text').addEventListener('blur', () => setTimeout(fit, 100));

$('sound').addEventListener('click', () => {
  const next = $('sound').getAttribute('aria-pressed') !== 'true';
  $('sound').setAttribute('aria-pressed', String(next));
  $('sound-text').textContent = next ? '声' : '声を出す';
  voice.setOn(next);
  if (!next) { tell(me, 'hush'); return; }
  voice.unlock();
  // まだ何も始まっていなければ、最初の一言をいま声にする（文が録音と違うときは黙る）
  const first = $('log').querySelectorAll('.msg');
  if (s && s.turn === 0 && !busy && first.length === 1 && first[0].textContent === HELLO[s.cast]) say('enter_first');
});
$('text').addEventListener('keydown', e => {
  // 変換の確定の Enter では送らない（Safari は isComposing が偽になるので 229 も見る）
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    $('send').requestSubmit();
  }
});

$('send').addEventListener('submit', async e => {
  e.preventDefault();
  const message = $('text').value.trim();
  if (busy || !message || !s || s.left === 0) return;
  busy = true;
  $('text').value = '';
  const mine = add('msg me', message);
  const wait = add('msg cast wait', '');
  voice.stop();
  tell(me, 'hush');
  tell(me, 'scene', {scene: 'thinking'});
  draw();
  const body = {id: s.id, turn: s.turn + 1, message, cups: s.cups};
  let r = await call('send', body);
  // 返事だけ届かなかったときは、同じ番号で聞き直す（サーバーは同じ返事を返し、回数は減らない）
  for (let i = 0; i < 8 && (r.error === 'network' || r.error === 'busy'); i++) {
    await sleep(2500);
    r = await call('send', body);
  }
  wait.remove();
  busy = false;
  if (r.error) {
    tell(me, 'scene', {scene: 'idle'});
    mine.remove();
    $('text').value = message;
    add('sys', errorText(r.error));
    if (r.error === 'expired' || r.error === 'full') { finish(r.error); return; }
    draw();
    return;
  }
  s.left = r.rounds_left;
  s.turn = ROUNDS - s.left;   // 番号はサーバーの残りに合わせる
  s.crisis = r.crisis;
  const bubble = add('msg cast', r.reply);
  if (r.stage) mark(bubble, r.stage);
  tell(me, 'scene', {scene: 'answered', chars: r.reply.length});
  if (!r.crisis && smiles(r.reply, s.cast, r.stage, Math.random())) setTimeout(() => tell(me, 'express', {kind: 'smile'}), 900);
  count('reply');
  draw();
  if (s.left === 0) { count('finish'); finish(); }
});

function finish(error) {
  $('foot').hidden = true;
  $('talk').classList.add('done');
  const box = document.createElement('div');
  box.className = 'ends';
  const again = '<button class="text-btn" type="button" data-again>はじめの画面に戻る</button>';
  if (s.crisis) {
    box.innerHTML = `<p>お試しは、ここまでです。</p><p>つらいときは、いのちの電話（<a href="tel:0120783556">0120-783-556</a>・毎日16時〜21時）や、よりそいホットライン（<a href="tel:0120279338">0120-279-338</a>・福島県からは<a href="tel:0120279226">0120-279-226</a>）に、無料で電話できます。</p>${again}`;
  } else {
    box.innerHTML = `<h2>続きは、お店で。</h2>
      <p>はじめての日に、ドリンク券を5枚お渡しします。無料で1日10往復まで話せて、話したことは次に来たときも覚えています。${voiceTrialOpen(new Date()) ? '1月17日までは、返事を声でも聴けます。' : ''}</p>
      <a class="main-btn" href="${SIGNUP}" data-signup>登録して話す（無料）</a>
      ${isInAppBrowser(navigator.userAgent) ? '<p class="note">ログインできないときは、このページを Safari か Chrome で開き直してください。</p>' : ''}
      <p class="note">ここでの会話は、お店には引き継がれません。iPhone のアプリは<a href="${STORE}" data-signup>こちら</a>。</p>${again}`;
  }
  box.querySelectorAll('[data-signup]').forEach(a => a.addEventListener('click', () => count('signup')));
  box.querySelector('[data-again]').addEventListener('click', () => {
    $('talk').hidden = true;
    $('entry').hidden = false;
    $('text').value = '';
    voice.stop();
    clearLives();
    $('glasses').replaceChildren();
    me = s = null;
    openDoor();
  });
  $('log').append(box);
  // 最後の返事が読める位置に止める
  const last = [...document.querySelectorAll('.msg.cast')].pop();
  $('log').scrollTop = error || !last ? $('log').scrollHeight : last.offsetTop - $('log').offsetTop - 12;
}

count('open');
