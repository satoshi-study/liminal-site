// ログインなしのお試し：入口 → 会話 6 往復 → 登録の案内
import {MAX_CUPS, apiBase, errorText, isInAppBrowser, lookFor, sourceOf, voiceTrialOpen} from './logic.js';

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
const GLASS = '<svg viewBox="0 0 24 34" aria-hidden="true"><path d="M4 3h16l-2 27a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="rgba(245,242,234,.18)" stroke="#F5F2EA" stroke-width="1.4"/><path d="M5.2 13h13.6L17.6 29a1.5 1.5 0 0 1-1.5 1.4H7.9A1.5 1.5 0 0 1 6.4 29z" fill="#E9A23B"/></svg>';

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

// ── 画面
function add(kind, text) {
  const p = document.createElement('p');
  p.className = kind;
  p.textContent = text;
  $('log').append(p);
  $('log').scrollTop = $('log').scrollHeight;
  return p;
}
function draw() {
  const look = s.crisis ? 0 : lookFor(s.cast, s.cups);
  $('stage').dataset.look = look;
  document.querySelectorAll('.stage img').forEach((img, i) => img.classList.toggle('on', i === look));
  $('left').textContent = `あと${s.left}回`;
  $('glasses').innerHTML = GLASS.repeat(s.cups);
  $('glasses').setAttribute('aria-label', s.cups ? `${s.cups}杯出しました` : 'まだ出していません');
  const max = MAX_CUPS[s.cast];
  $('pour').hidden = s.crisis || s.turn === 0 || s.left === 0;
  $('pour').disabled = busy || s.cups >= max;
  $('pour').textContent = s.cups >= max ? `${max}杯出しました` : s.cups ? 'もう一杯おごる' : `${NAME[s.cast]}に一杯おごる`;
  $('go').disabled = busy || !$('text').value.trim();
  $('text').readOnly = busy;   // 送れなかった文を戻すので、待つ間は書き足させない（キーボードは閉じない）
  $('hints').hidden = s.turn > 0 || busy;
}

$('entry').addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  $('begin').disabled = true;
  $('entry-error').hidden = true;
  const cast = new FormData(e.target).get('cast');
  const r = await call('start', {cast, consent: true});
  busy = false;
  $('begin').disabled = false;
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
  $('who').textContent = `${NAME[cast]}・AIキャスト`;
  document.querySelectorAll('.stage img').forEach(x => x.remove());
  for (let i = 3; i >= 0; i--) {
    const img = new Image();
    img.src = `img/${cast}_${i}.jpg`;
    img.alt = i ? '' : NAME[cast];
    $('stage').prepend(img);
  }
  $('log').replaceChildren();
  $('foot').hidden = false;
  $('talk').classList.remove('done');
  $('entry').hidden = true;
  $('talk').hidden = false;
  window.scrollTo(0, 0);
  add('msg cast', r.greeting);
  draw();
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
  add('sys', `${NAME[s.cast]}に一杯おごりました（${s.cups}杯目）`);
  draw();
});

$('text').addEventListener('input', () => s && draw());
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
  add('msg cast', r.reply);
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
    s = null;
  });
  $('log').append(box);
  // 最後の返事が読める位置に止める
  const last = [...document.querySelectorAll('.msg.cast')].pop();
  $('log').scrollTop = error || !last ? $('log').scrollHeight : last.offsetTop - $('log').offsetTop - 12;
}

count('open');
