// 録音がある台詞（アプリの drink_lines.dart・claude_service.py と同じ文。声は voice/<cast>/）
export const HELLO = {
  nagi: 'いらっしゃい。……初めてだよね？　ゆっくりしてって',
  saku: 'いらっしゃい。初めて？　ゆっくりしてってよ',
};
/** 一杯出した直後の一言：[杯数 − 1][テイク] */
export const SERVED = {
  nagi: [
    ['ありがと。……じゃあ、いただくね。', '……ん、おいしい。ちょっと、しゃべりたくなってきた。'],
    ['ふふ、ありがと。なんかもう、楽しくなってきた。', 'あはは、ありがとー。待って、なんで笑ってるんだろ、私。'],
    ['よし！　凪さん、ありがたくいただいた！', 'きみ、いい選び方するね！　凪さんが褒めてつかわす！'],
  ],
  saku: [
    ['お、ありがと。いただくね。', 'ありがと。……うん、全然平気。私、強いから。'],
    ['ありがと。……まだ平気だよ。顔、変わってないでしょ。', '……あ、これ好きなやつだ。ありがとね。'],
    ['ありがとー。んふふ、酔ってないよ。酔ってないってばー。', 'へへ、いただきまーす。なんか、昔のゲームの話したくなってきたー。'],
    ['ありがとー。いま、回復アイテム使った感じー。', 'きたー、経験値。いま、レベル上がった音がしたー。'],
    ['受け取ったー！　ここから先は、私も知らない展開だよー！', 'ありがとー！　さあ、ここが今夜いちばんの見せ場だー！'],
  ],
};
export const servedFile = (cups, take) => `drink_${cups}_${take + 1}`;

/** 声の大きさを 1/60 秒ごとに 0〜1 で出す（口の開きに使う） */
export function envelope(data, rate) {
  const step = Math.max(1, Math.round(rate / 60)), out = [];
  for (let i = 0; i < data.length; i += step) {
    let sum = 0;
    const end = Math.min(data.length, i + step);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    out.push(Math.sqrt(sum / (end - i)));
  }
  const top = Math.max(...out, 1e-6);
  return out.map(v => Math.round(v / top * 100) / 100);
}

/** 返事を出したときに微笑むか。roll は 0〜1 の乱数。割合はアプリの drink_look.dart と同じ */
export const smiles = (text, cast, cups, roll) =>
  /ふふ|あはは|へへ|えへ/.test(text) || (cast === 'nagi' && roll < (cups >= 3 ? .5 : cups === 2 ? .35 : 0));
