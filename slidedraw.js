// 슬라이드 한 장 그리기(발표 슬라이드와 Q&A 답 슬라이드가 같은 틀). 스위스 스타일: 종이 바탕, 강조색 하나, 직각, 1px 선, 큰 글자일수록 가늘게.
// 크기는 감싼 .slw 폭을 따라 cqw로 바뀐다. 쪽 그림은 같은 HTML을 SVG(foreignObject)에 넣어 만든다(그림 안에서는 웹 글꼴 대신 기기 글꼴)
// s = { kind, kicker, head, sub, items: [{ k, v }], fl: 아래 줄 앞말, foot: [글 | { t, u }], no }
export const SLIDE_KINDS = { cover: 0, statement: 0, points: 4, stat: 3, compare: 2, flow: 4, quote: 1 };

export const SLIDE_CSS = `
.slw{container-type:inline-size;width:100%}
.sl{--bg:#fafaf8;--fg:#0a0a0a;--mu:#4a4a4a;--mu2:#6b6b6b;--ln:#d9d9d6;--ac:#4B3FD6;--lk:#3A2FB8;--thin:300;--fit:1}
.sl.t-dark{--bg:#121215;--fg:#f2f2ef;--mu:#b4b4b0;--mu2:#8e8e8a;--ln:#34343a;--ac:#9086FF;--lk:#ABA3FF}
.sl.t-contrast{--bg:#fff;--fg:#000;--mu:#1f1f1f;--mu2:#333;--ln:#000;--ac:#2B1FC0;--lk:#1E1496;--thin:400}
.sl{box-sizing:border-box;aspect-ratio:16/9;width:100%;overflow:hidden;display:flex;flex-direction:column;gap:2.2cqw;padding:4.4cqw 5cqw 2.8cqw;background:var(--bg);color:var(--fg);
 font-family:"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;word-break:keep-all;text-align:left;line-height:1.4}
.sl *{box-sizing:border-box;margin:0}
.sl .sk{display:flex;align-items:center;gap:.9cqw;font-size:max(9px,1.15cqw);font-weight:600;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl .sk i{flex:none;width:.9cqw;height:.9cqw;background:var(--ac)}
.sl h2{font-size:calc(3.9cqw*var(--fit));font-weight:var(--thin);line-height:1.22;letter-spacing:-.03em;text-wrap:balance;overflow-wrap:anywhere;word-break:keep-all}
.sl h2 em{font-style:normal;font-weight:400;color:var(--ac)}
.sl .ss{font-size:calc(1.6cqw*var(--fit));color:var(--mu);line-height:1.5}
.sl .sb{flex:1;min-height:0;display:flex;align-items:stretch;overflow:hidden}
.sl h2{overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3}
.sl .sf span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl .sf{display:flex;justify-content:space-between;gap:2cqw;padding-top:1.1cqw;border-top:1px solid var(--ln);font-size:max(9px,1.1cqw);font-weight:500;color:var(--mu2);font-variant-numeric:tabular-nums}
.sl .sf a{color:var(--lk)}
.sl.k-cover .sb,.sl.k-statement .sb{display:none}
.sl.k-cover h2,.sl.k-statement h2{margin-top:auto}
.sl.k-cover .ss,.sl.k-statement .ss{margin-bottom:auto}
.sl.k-cover h2{font-size:calc(6.2cqw*var(--fit));font-weight:var(--thin);line-height:1.12;letter-spacing:-.04em}
.sl.k-cover .sk i{width:6cqw;height:.5cqw}
.sl.k-statement h2{font-size:calc(5cqw*var(--fit));font-weight:var(--thin)}
.sl .c{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;gap:.8cqw;padding:1.4cqw 1.8cqw 0;border-left:1px solid var(--ln)}
.sl .c:first-child{border-left:0;padding-left:0}
.sl .c span{font-size:max(9px,1.3cqw);font-weight:500;color:var(--mu);line-height:1.45}
.sl.k-stat .c{justify-content:flex-end;padding-bottom:.6cqw}
.sl.k-stat .c b{order:-1;margin-bottom:auto;white-space:nowrap;font-size:calc(8.6cqw*var(--fit));font-weight:var(--thin);line-height:.95;letter-spacing:-.04em;color:var(--ac);font-variant-numeric:tabular-nums}
.sl.k-stat .c b small{margin-left:.3em;font-size:.36em;font-weight:400;letter-spacing:0}
.sl.k-stat.n1 .c{flex-direction:row;align-items:flex-end;justify-content:flex-start;gap:3cqw}
.sl.k-stat.n1 .c b{order:0;margin:0;font-size:calc(13cqw*var(--fit))}
.sl.k-stat.n1 .c span{max-width:30cqw;padding-bottom:1.6cqw;font-size:calc(1.8cqw*var(--fit));color:var(--fg)}
.sl.k-compare .c b{font-size:max(9px,1.15cqw);font-weight:600;color:var(--mu2)}
.sl.k-compare .c span{font-size:calc(2.3cqw*var(--fit));font-weight:var(--thin);color:var(--fg);line-height:1.4}
.sl.k-compare .c:last-child{border-left:2px solid var(--ac);padding-left:2.4cqw}
.sl.k-compare .c:last-child b{color:var(--ac)}
.sl.k-points .sb{flex-direction:column}
.sl.k-points .c{flex-direction:row;align-items:center;gap:2cqw;padding:0;border:0;border-top:1px solid var(--ln)}
.sl.k-points .c u{flex:none;width:3cqw;text-decoration:none;font-size:max(9px,1.1cqw);font-weight:600;color:var(--ac);font-variant-numeric:tabular-nums}
.sl.k-points .c b{flex:none;width:22cqw;font-size:calc(1.7cqw*var(--fit));font-weight:500}
.sl.k-points .c span{font-size:calc(1.5cqw*var(--fit));font-weight:400}
.sl.k-flow .sb{position:relative;padding-top:2.6cqw}
.sl.k-flow .sb::before{content:"";position:absolute;left:0;right:0;top:2.6cqw;border-top:1px solid var(--fg)}
.sl.k-flow .c{border:0;padding:2.2cqw 2cqw 0 0}
.sl.k-flow .c u{position:absolute;left:0;top:-.5cqw;width:1cqw;height:1cqw;background:var(--bg);border:1px solid var(--fg)}
.sl.k-flow .c:last-child u{background:var(--ac);border-color:var(--ac)}
.sl.k-flow .c i{font-style:normal;font-size:max(9px,1.1cqw);font-weight:600;color:var(--ac);font-variant-numeric:tabular-nums}
.sl.k-flow .c b{font-size:calc(1.9cqw*var(--fit));font-weight:500;line-height:1.3}
.sl.k-quote .c{justify-content:safe center;gap:1.4cqw;padding:0 0 0 3cqw;border-left:.5cqw solid var(--ac)}
.sl.k-quote .c b{font-size:calc(3.3cqw*var(--fit));font-weight:var(--thin);line-height:1.45;letter-spacing:-.02em}
.sl.k-quote .c.long b{font-size:calc(2.3cqw*var(--fit))}
.sl.k-stat .c s{order:-1;display:block;height:.55cqw;margin-bottom:.6cqw;background:var(--ln);text-decoration:none}
.sl.k-stat .c s::after{content:"";display:block;width:var(--p);height:100%;background:var(--ac)}
.sl.k-points.n4 .sb{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;column-gap:3cqw}
.sl.k-points.n4 .c{flex-direction:column;align-items:flex-start;justify-content:center;gap:.6cqw}
.sl.k-points.n4 .c b{width:auto;font-size:calc(2.1cqw*var(--fit))}
.sl.k-points.n4 .c span{font-size:calc(1.6cqw*var(--fit))}
`;

const esc = s => String(s ?? '').replace(/[\0-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 제목의 강조 낱말(key), 없으면 첫 숫자(단위 3글자까지)를 강조색으로
const hl = (t, key) => { const at = key ? t.indexOf(key) : -1, m = at >= 0 ? { index: at, 0: key } : /\d[\d.,]*\s*[^\s\d.,]{0,3}/.exec(t); return m ? esc(t.slice(0, m.index)) + `<em>${esc(m[0])}</em>` + esc(t.slice(m.index + m[0].length)) : esc(t); };
// 숫자와 단위를 나눈다(단위는 작게). '3~5회', '10:1'처럼 뒤에 숫자가 또 있으면 통째로. 긴 숫자는 칸에 맞게 줄인다
const num = (v, n) => { const m = /^([+-]?\d[\d.,]*%?)\s*([^\d~:\-–/][^\d]*)?$/.exec(v), big = m ? m[1] : v, fs = Math.min(n === 1 ? 13 : 8.6, (n === 1 ? 70 : n === 2 ? 52 : 34) / Math.max(1, big.length * .62 + (m?.[2] ? m[2].length * .36 : 0))); return `<b style="font-size:calc(${fs.toFixed(2)}cqw*var(--fit))">${m ? esc(m[1]) + (m[2] ? `<small>${esc(m[2])}</small>` : '') : esc(v)}</b>`; };
const link = f => typeof f === 'string' ? esc(f) : /^https?:\/\//i.test(f?.u) ? `<a href="${esc(f.u)}" target="_blank" rel="noopener noreferrer">${esc(f.t)}</a>` : esc(f?.t);

export const THEMES = { paper: '종이', dark: '어두운', contrast: '고대비' };
export function slideHTML(s, theme) {
  const kind = SLIDE_KINDS[s.kind] === undefined ? 'statement' : s.kind, it = (s.items || []).slice(0, SLIDE_KINDS[kind]), two = n => String(n).padStart(2, '0');
  const pct = it.length > 1 && it.every(x => /^\d+(\.\d+)?%$/.test(String(x.v).trim()) && parseFloat(x.v) <= 100);  // 모두 100 이하 %면 막대
  const col = (x, i) => kind === 'stat' ? `<div class="c"><span>${esc(x.k)}</span>${num(String(x.v), it.length)}${pct ? `<s style="--p:${parseFloat(x.v)}%"></s>` : ''}</div>`
    : kind === 'points' ? `<div class="c"><u>${two(i + 1)}</u><b>${esc(x.k)}</b><span>${esc(x.v)}</span></div>`
    : kind === 'flow' ? `<div class="c"><u></u><i>${two(i + 1)}</i><b>${esc(x.k)}</b><span>${esc(x.v)}</span></div>`
    : kind === 'quote' ? `<div class="c${String(x.v).length > 60 ? ' long' : ''}"><b>“${esc(String(x.v).replace(/^[“"'‘]+|[”"'’]+$/g, ''))}”</b><span>${esc(x.k)}</span></div>`
    : `<div class="c"><b>${esc(x.k)}</b><span>${esc(x.v)}</span></div>`;
  const fit = +s.fit > 0 && +s.fit < 1 ? ` style="--fit:${(+s.fit).toFixed(2)}"` : '';
  return `<div class="sl k-${kind} n${it.length}${THEMES[theme] && theme !== 'paper' ? ' t-' + theme : ''}"${fit}>${s.kicker ? `<div class="sk"><i></i>${esc(s.kicker)}</div>` : ''}<h2>${hl(String(s.head ?? ''), s.key)}</h2>`
    + (s.sub ? `<p class="ss">${esc(s.sub)}</p>` : '') + `<div class="sb">${it.map(col).join('')}</div>`
    + `<div class="sf"><span>${esc(s.fl)}${(s.foot || []).map(link).join(' · ')}</span><span>${esc(s.no)}</span></div></div>`;
}
// 글이 넘치면(제목이 3줄을 넘거나 칸이 잘리면) 글자를 단계로 줄인 비율. 화면 밖 1280px에서 재므로 미리보기 크기와 상관없다. s.fit에 넣으면 쪽 그림도 같은 크기
const over = e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
export function fitOf(s, theme) {
  const w = document.createElement('div');
  w.className = 'slw'; w.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;visibility:hidden;pointer-events:none';
  w.innerHTML = slideHTML({ ...s, fit: 0 }, theme); document.body.append(w);
  const el = w.firstChild; let f = 1;
  for (f of [1, .92, .84, .76, .68, .6]) { el.style.setProperty('--fit', f); if (![el, el.querySelector('h2'), ...el.querySelectorAll('.sb, .sb .c')].some(e => e && over(e))) break; }
  w.remove();
  return f;
}
// 쪽 그림(SVG). <img>로 띄운다
export const slideSvg = (s, w = 1280, theme) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w * 9 / 16}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="slw"><style>${SLIDE_CSS}</style>${slideHTML(s, theme)}</div></foreignObject></svg>`;

// node slidedraw.js 로 스스로 점검
if (typeof process === 'object' && process.argv[1]?.endsWith('slidedraw.js')) {
  const assert = (await import('node:assert')).default;
  const h = slideHTML({ kind: 'stat', kicker: '근거 · Q. 빨라요?', head: '판정은 29ms 만에', items: [{ k: '중앙값', v: '29ms' }, { k: '<b>', v: '0회' }], foot: ['대본', { t: '기사', u: 'https://a.kr/1' }, { t: '나쁜', u: 'javascript:alert(1)' }], no: '3 / 9' });
  assert.ok(h.includes('<em>29ms</em>') && h.includes('29<small>ms</small>') && h.includes('k-stat n2'));
  assert.ok(/<b style="[^"]+">62%<\/b>/.test(slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '62%' }] })), '%는 숫자와 같은 크기');
  assert.ok(/>3~5회<\/b>/.test(slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '3~5회' }] })) && />10:1<\/b>/.test(slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '10:1' }] })), '범위·비율은 통째로');
  const fsz = v => +/font-size:calc\(([\d.]+)cqw/.exec(slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v }, { k: 'b', v: '1' }, { k: 'c', v: '2' }] }))[1];
  assert.ok(fsz('3,000,000명') < fsz('29ms') && fsz('29ms') <= 8.6, '긴 숫자는 작게');
  assert.ok(!slideSvg({ head: '제목\u0001끝', kicker: '청중\u001f' }).match(/[\u0001\u001f]/), 'XML에 못 쓰는 글자는 뺀다');
  assert.ok(h.includes('&lt;b&gt;') && !h.includes('javascript:') && h.includes('href="https://a.kr/1"'), '글은 이스케이프, http(s)만 링크');
  assert.ok(slideHTML({ kind: 'nope', head: 'a' }).includes('k-statement'), '모르는 모양은 한 문장');
  assert.equal(slideHTML({ kind: 'compare', head: 'x', items: [1, 2, 3].map(i => ({ k: i, v: i })) }).match(/class="c"/g).length, 2, '모양마다 칸 수 제한');
  const svg = slideSvg({ kind: 'quote', head: '“따옴표” & <꺾쇠>', items: [{ k: '안내서', v: '"무료예요"' }] });
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|#39;)/.test(svg) && !svg.includes('<꺾쇠>'), 'XML로 읽히는 SVG');
  assert.ok(!/[<&]/.test(SLIDE_CSS), 'CSS에 < & 가 없다(SVG 안에 그대로 넣는다)');
  assert.ok(slideHTML({ head: 'a' }, 'dark').includes(' t-dark') && !slideHTML({ head: 'a' }, 'paper').includes(' t-') && !slideHTML({ head: 'a' }, 'x"').includes(' t-'), '아는 테마만 클래스로');
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(SLIDE_CSS.split('\n').filter(l => !l.startsWith('.sl{--') && !l.startsWith('.sl.t-')).join('\n')), '색은 변수로만');
  assert.ok(slideHTML({ head: 'a', fit: .76 }).includes('style="--fit:0.76"') && !slideHTML({ head: 'a', fit: '1;x' }).includes('style'), '줄인 비율은 숫자만');
  assert.ok(slideHTML({ head: '손으로 넘기지 29번', key: '넘기지' }).includes('손으로 <em>넘기지</em> 29번'), '강조 낱말이 숫자보다 먼저');
  assert.ok(!slideHTML({ head: 'a' }).includes('class="sk"') && slideHTML({ head: 'a', kicker: 'b' }).includes('class="sk"'), '작은 글이 없으면 칸도 없다');
  assert.ok(slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '62%' }, { k: 'b', v: '30%' }] }).includes('<s style="--p:62%">') && !slideHTML({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '62%' }, { k: 'b', v: '3회' }] }).includes('<s '), '모두 %일 때만 막대');
  console.log('slidedraw ok');
}
