// 画面に触らない計算だけ（_tests/ogori/logic.test.mjs で確かめる）
export const MAX_CUPS = {nagi: 3, saku: 5};

/** 杯数に合う見た目の段。凪は杯数のまま、朔は 3 杯から変わる（店と同じ） */
export const lookFor = (cast, cups) => (cast === 'saku' ? Math.max(0, cups - 2) : cups);

export const isInAppBrowser = ua => /Twitter|FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|BytedanceWebview/i.test(ua);

/** 声のお試し（2027-01-17 まで・日本時間）の間か */
export const voiceTrialOpen = now => now < new Date('2027-01-18T00:00:00+09:00');

/** どのリンクから来たか（?from=…）。形が違えば空 */
export const sourceOf = search => {
  const v = (new URLSearchParams(search).get('from') || '').toLowerCase();
  return /^[a-z0-9_]{1,20}$/.test(v) ? v : '';
};

/** 手元で試すときだけ ?api= で送り先を替えられる */
export const apiBase = loc => {
  const local = ['localhost', '127.0.0.1'].includes(loc.hostname);
  return (local && new URLSearchParams(loc.search).get('api')) || 'https://liminal-production-6344.up.railway.app';
};

export const ERRORS = {
  full: '今日のお試しは満席です。日付が変わると、また座れます。',
  ip_limit: '今日のお試しは、ここまでです。日付が変わると、また座れます。',
  expired: '時間がたったので、席を片づけました。もう一度はじめられます。',
  retry: 'うまく届きませんでした。もう一度送ってください。',
};
export const errorText = code => ERRORS[code] || ERRORS.retry;
