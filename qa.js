// 질의응답 판정. 들은 질문이 준비된 질문 중 무엇인지 고른다.
// 순수 계산 부분은 node에서도 돈다(node qa.js). 모델 부분은 쓸 때만 vendor/에서 불러온다.

export const MODEL = 'Xenova/multilingual-e5-small';
export const REV = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
export const MODEL_FILE = `https://huggingface.co/${MODEL}/resolve/${REV}/onnx/model_quantized.onnx`;
export const DIM = 384;
const W = 0.1;  // e5 유사도 + 0.1 × 음절 비교 (준비 질문 20개 시험에서 1순위 21 → 25/30)

export const norm = s => s.normalize('NFC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');

// 모든 질문에 흔히 붙는 군말과 질문 어미. 음절 비교를 흐리므로 빼고 비교한다.
const FILLER = /(^|\s)(혹시|음+|어+|아+|그+|저+|저기요?|좀|이제|뭐|막|약간|그냥|일단|그러니까|그런데|근데|있잖아요|궁금한\s*게\s*있는데요?|질문\s*감사합니다|좋은\s*질문(입니다|이네요|이에요)?|감사합니다)(?=\s|$)/g;
const ENDING = /(어떻게\s*)?(되나요|되는지요?|되는\s*건가요|됩니까|될까요|돼요)(?=\s|$)|궁금(합니다|해요|한데요|하네요)|알고\s*싶(습니다|어요|은데요)|말씀해\s*주(세요|시겠어요|실\s*수\s*있나요)/g;
const TAIL = /(인가요|일까요|는지요|나요|까요|가요|는지|습니까|니까|이에요|예요|에요|어요|아요|요|죠)$/;

export function strip(s) {
  s = ' ' + s.normalize('NFC').replace(/[?？.!,~…]/g, ' ') + ' ';
  s = s.replace(ENDING, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  return s.replace(TAIL, '').trim();
}

// 음절 bigram 집합
export function grams(s) {
  s = norm(strip(s));
  const g = new Set();
  for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
  return g;
}

// 준비 문장의 bigram이 들은 말에 얼마나 들어 있나. 들은 말 앞뒤 군더더기에 강하다.
export function overlap(heard, sent) {
  let n = 0;
  for (const x of sent) if (heard.has(x)) n++;
  return sent.size ? n / sent.size : 0;
}

// '해당 없음 · 관련 대본 구간 보기'(시안): 들은 질문의 음절 조각이 가장 많이 든 대본 문장 n개 [{ i, t, score }]. score(0~1)가 min보다 낮으면 뺀다.
export function scriptHits(sentences, text, n = 3, min = 0.2) {
  const qg = grams(text);
  return sentences.map((t, i) => ({ i, t, score: overlap(grams(t), qg) })).filter(h => h.score >= min).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, n);
}

// 팩의 모든 문장(질문 원문 + 바꿔 묻는 말). 벡터도 이 순서로 저장한다.
export function prepare(pack) {
  const out = [];
  pack.questions.forEach((q, qi) => [q.q, ...q.alts].forEach(text => out.push({ qi, text, g: grams(text) })));
  return out;
}

// 점수 순으로 [{ q, score, e, b }]. qv(들은 말 벡터)와 V(팩 벡터)가 없으면 음절 비교만 쓴다.
export function rank(pack, sents, text, qv = null, V = null) {
  const n = pack.questions.length, hg = grams(text);
  const b = new Array(n).fill(0), e = new Array(n).fill(-1);
  sents.forEach((s, i) => {
    b[s.qi] = Math.max(b[s.qi], overlap(hg, s.g));
    if (qv) {
      let d = 0;
      for (let k = 0, o = i * DIM; k < DIM; k++) d += qv[k] * V[o + k];
      e[s.qi] = Math.max(e[s.qi], d);
    }
  });
  return pack.questions
    .map((q, i) => ({ q, score: qv ? e[i] + W * b[i] : b[i], e: qv ? e[i] : null, b: b[i] }))
    .sort((x, y) => y.score - x.score);
}

// 답 카드 자동 열기와 '확신 낮음' 표시의 기준 (e5 + 0.1 × 음절 점수일 때만 쓴다)
// 준비 질문 20개, 시험 질문 40개(준비된 30, 상관없는 10)로 잰 값: 1등 점수 0.95 이상이고 2등보다 0.07 이상 높으면
// 카드를 열어 맞은 카드 7/30, 엉뚱한 카드 0/40. 가장 가까운 엉뚱한 1등은 0.988점에 차이 0.055였다.
// 확신 낮음(0.92 미만이거나 차이 0.02 미만)은 틀린 1등과 상관없는 질문 16개 중 13개, 맞은 1등 3개에 붙었다.
// ponytail: 시험 질문 40개로 맞춘 값이라 낙관적이다. 기록(qa: 'judge', 'pick')으로 실제 질문을 모아 다시 맞춘다.
export const AUTO_T1 = 0.95, AUTO_GAP = 0.07, LOW_SCORE = 0.92, LOW_GAP = 0.02;
export function confidence(top) {
  const s = top[0]?.score ?? 0, gap = s - (top[1]?.score ?? 0);
  return { sure: s >= AUTO_T1 && gap >= AUTO_GAP, low: s < LOW_SCORE || gap < LOW_GAP };
}

// 벡터에 영향을 주는 부분(질문과 바꿔 묻는 말)만으로 만든 해시. 답을 고쳐도 다시 계산하지 않는다.
export function packHash(pack) {
  const s = JSON.stringify(pack.questions.map(q => [q.q, q.alts]));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

// localStorage에 JSON 숫자 배열로 넣으면 팩 하나가 160만 자가 되므로 base64로 저장
export function toB64(f32) {
  const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Float32Array(u.buffer);
}

// ---- 질문 팩 검사 (AI 결과, 붙여넣은 JSON, 가져온 파일은 모두 믿지 않는다) ----
export const LIMIT = { questions: 60, alts: 12, answer: 6, text: 200, line: 300, keys: 4, key: 30, slide: 300 };
// 질문 분류(Q&A 준비 목록을 묶는다). 모르는 값이나 없으면 분류 없이 둔다(목록에서는 '기타')
export const CATS = ['내용', '근거·숫자', '한계·위험', '비교', '활용·계획', '기타'];
const str = (v, max) => typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const lines = (v, max, n) => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [])
  .map(x => str(x, max)).filter(Boolean))].slice(0, n);

// 답 슬라이드(근거가 있는 답만): kind 모양, head 결론 한 줄, items 칸(모양마다 개수), ev 출처(웹 자료면 주소와 원문 구절).
// 모양에 맞는 칸이 없으면 슬라이드 없이 둔다(글 카드). 주소는 http(s)만 남긴다(카드에 링크로 건다)
export const CARD_KINDS = { stat: 3, compare: 2, flow: 4, quote: 1 };
function cleanCard(c) {
  const n = c && CARD_KINDS[c.kind];
  if (!n) return null;
  const items = (Array.isArray(c.items) ? c.items : []).map(x => ({ k: str(x?.k, 40), v: str(x?.v, 160) })).filter(x => x.k && x.v).slice(0, n);
  if (items.length < (c.kind === 'compare' ? 2 : c.kind === 'flow' ? 2 : 1)) return null;
  const ev = (Array.isArray(c.ev) ? c.ev : []).map(e => ({ t: str(e?.t, 120), u: /^https?:\/\//i.test(e?.u) ? str(e.u, 500) : '', x: str(e?.x, 300), a: str(e?.a, 40) }))
    .filter(e => e.t || e.u).slice(0, 4);
  return { kind: c.kind, head: str(c.head, 60), items, ...(ev.length && { ev }) };
}

export function cleanPack(obj) {
  const items = Array.isArray(obj) ? obj : Array.isArray(obj?.questions) ? obj.questions : null;
  if (!items) throw new Error('받은 글에서 질문을 찾지 못했어요. 답이 처음부터 끝까지 다 들어갔는지 확인해 주세요.');
  const seen = new Set(), out = [];
  for (const it of items) {
    if (out.length >= LIMIT.questions) break;
    if (!it || typeof it !== 'object') continue;
    const q = str(it.q, LIMIT.text);
    if (!q) continue;
    let id = str(it.id, 20), k = out.length + 1;
    while (!/^[\w-]+$/.test(id) || seen.has(id)) id = 'q' + String(k++).padStart(2, '0');
    seen.add(id);
    out.push({
      id, q,
      alts: lines(it.alts, LIMIT.text, LIMIT.alts).filter(a => a !== q),
      answer: lines(it.answer, LIMIT.line, LIMIT.answer),
      keys: lines(typeof it.keys === 'string' ? it.keys.split(/[,，\n]/) : it.keys, LIMIT.key, LIMIT.keys),  // 답 카드 맨 위 핵심 키워드(시안). 없어도 된다
      source: str(it.source, LIMIT.line),
      check: it.check === true,
      // 있을 때만 둔다(옛 팩과 모양이 같게): 분류, 답에 띄울 슬라이드 번호(1부터), 발표자가 고친 질문(다시 만들어도 남긴다)
      ...(CATS.includes(it.cat) && { cat: it.cat }),
      ...(Number.isInteger(it.slide) && it.slide > 0 && it.slide <= LIMIT.slide && { slide: it.slide }),
      ...(it.mine === true && { mine: true }),
      ...((c => c && { card: c })(cleanCard(it.card))),
    });
  }
  if (!out.length) throw new Error('쓸 수 있는 질문이 하나도 없어요.');
  return { version: 1, questions: out };
}

// ---- 모델 (브라우저 전용) ----
let modelP = null;

// transformers 설정. JEV 워커(jev-worker.js)도 같은 설정을 쓴다. rev: 그 모델의 고정 revision
export function setup(env, rev) {
  const wasm = env.backends.onnx.wasm;
  // transformers가 기기에 맞게 고른 ORT 파일(Safari 26 미만은 asyncify가 아닌 빌드)을 CDN 대신 vendor/에서 받는다.
  // 상대 경로를 주면 /vendor/vendor/를 요청하므로 절대 URL로 준다.
  const local = u => new URL('./vendor/' + u.split('/').pop(), import.meta.url).href;
  wasm.wasmPaths = { mjs: local(wasm.wasmPaths.mjs), wasm: local(wasm.wasmPaths.wasm) };
  wasm.numThreads = 1;
  // 켜 두면 .mjs를 blob: URL로 바꿔 불러오는데, CSP(script-src 'self')가 막는다
  env.useWasmCache = false;
  // 'main'을 묻는 요청도 고정한 revision으로 보낸다. 받아 둔 모델이 있으면 Hugging Face에 묻지 않고 바로 불러온다.
  env.remotePathTemplate = `{model}/resolve/${rev}/`;
}

export function loadModel(onProgress) {
  modelP ??= (async () => {
    const { pipeline, env } = await import('./vendor/transformers.min.js');
    setup(env, REV);
    return pipeline('feature-extraction', MODEL, { device: 'wasm', dtype: 'q8', revision: REV, progress_callback: onProgress });
  })();
  modelP.catch(() => { modelP = null; });
  return modelP;
}

// 이 기기에 모델 파일이 받아져 있나 (없으면 자동으로 135MB를 받지 않는다)
export async function modelCached() {
  // 확인만 할 때 빈 캐시를 만들지 않도록 has()부터 본다
  try { return await caches.has('transformers-cache') && !!(await (await caches.open('transformers-cache')).match(MODEL_FILE)); } catch { return false; }
}

// e5는 'query: '를 붙여야 한다. 질문끼리 비교하므로 양쪽 다 query.
export async function embed(pipe, texts) {
  const out = await pipe(texts.map(t => 'query: ' + t.normalize('NFC').trim()), { pooling: 'mean', normalize: true });
  return out.data;
}

// ponytail: 4문장씩 묶으면 q8 양자화 범위가 묶음마다 달라져 한 문장씩 계산한 벡터와 조금 다르다
// (시험 데이터에서 1순위 25 → 24/30, 상위 3개는 28/30 그대로, 속도 이득 약 10%). 실제 평가에서 차이가 보이면 1로.
const BATCH = 4;

// BATCH 문장씩 계산하고 사이사이 화면에 양보한다
export async function embedAll(pipe, texts, onProgress) {
  const V = new Float32Array(texts.length * DIM);
  for (let i = 0; i < texts.length; i += BATCH) {
    V.set(await embed(pipe, texts.slice(i, i + BATCH)), i * DIM);
    onProgress?.(Math.min(i + BATCH, texts.length), texts.length);
    await new Promise(r => setTimeout(r));
  }
  return V;
}

// node qa.js 로 실행하면 확인 (import.meta.main이 없는 node에서도)
if (import.meta.main ?? (typeof process === 'object' && process.argv[1]?.endsWith('qa.js'))) {
  const assert = (await import('node:assert')).default;

  assert.equal(strip('혹시 아이폰에서도 어떻게 되나요?'), '아이폰에서도', '군말과 질문 어미 빼기');
  assert.equal(strip('음 그 가격이 얼마예요'), '가격이 얼마', '앞 군말과 끝 어미');
  assert.equal(strip('좋은 질문 감사합니다. 요금제가 궁금합니다'), '요금제가', '인사말과 궁금합니다');
  assert.equal(strip('필요한 게 뭔가요'), '필요한 게 뭔', '끝 어절만 다듬기');
  assert.equal(strip('어떻게 되나요'), '', '어미만 있으면 빈 문자열');
  assert.deepEqual([...grams('가격이 어떻게 되나요')], ['가격', '격이']);

  const pack = cleanPack({ version: 1, questions: [
    { id: 'q01', q: '아이폰에서도 되나요?', alts: ['사파리에서 작동하나요', 'iOS에서도 돌아가요', '애플 폰으로도 쓸 수 있나요'], answer: ['네, iOS Safari에서 됩니다.'], source: '', check: false },
    { id: 'q02', q: '안드로이드에서도 되나요?', alts: ['갤럭시에서 작동하나요', '크롬 모바일에서 돼요'], answer: ['네, Android Chrome에서 됩니다.'], source: '', check: false },
    { id: 'q03', q: '요금은 얼마인가요?', alts: ['가격이 얼마예요', '유료인가요 무료인가요', '돈 내고 써야 해요'], answer: ['무료입니다.'], source: '', check: true },
  ] });
  const sents = prepare(pack);
  assert.equal(sents.length, 4 + 3 + 4);
  const top = text => rank(pack, sents, text)[0].q.id;
  assert.equal(top('혹시 아이폰 사파리에서도 작동하는지 궁금합니다'), 'q01', '음절 비교: 아이폰');
  assert.equal(top('갤럭시 쓰는데 작동하나요'), 'q02', '음절 비교: 안드로이드');
  assert.equal(top('좋은 질문 감사합니다 그러니까 가격이 얼마인지'), 'q03', '음절 비교: 앞에 인사말이 붙어도');

  // e5 + 0.1 × 음절 비교, 질문마다 원문과 바꿔 묻는 말 중 가장 가까운 것
  const V = new Float32Array(sents.length * DIM), qv = new Float32Array(DIM);
  qv[0] = 1;
  sents.forEach((s, i) => { V[i * DIM] = s.qi === 1 ? 0.9 : 0.8; });  // 벡터로는 q02가 가깝다
  V[0] = 0.85;  // q01 원문만 조금 더 가깝게
  const r = rank(pack, sents, '아이폰에서도 되나요', qv, V);
  assert.equal(r[0].q.id, 'q01', '음절 비교 0.1이 0.05 차이를 뒤집는다');
  assert.ok(Math.abs(r[0].score - (0.85 + 0.1 * 1)) < 1e-6, '점수 = e5 + 0.1 × bigram');
  assert.ok(Math.abs(r[1].score - (0.9 + 0.1 * r[1].b)) < 1e-6);
  assert.equal(rank(pack, sents, '점심 메뉴', qv, V).length, 3, '후보는 모든 질문');

  // 자동 카드와 확신 낮음
  const conf = (a, b) => confidence([{ score: a }, { score: b }]);
  assert.deepEqual(conf(0.97, 0.89), { sure: true, low: false });
  assert.deepEqual(conf(0.988, 0.933), { sure: false, low: false }, '시험에서 엉뚱했던 1등(차이 0.055)은 열지 않는다');
  assert.deepEqual(conf(0.94, 0.80), { sure: false, low: false }, '점수가 모자라면 열지 않는다');
  assert.deepEqual(conf(0.91, 0.80), { sure: false, low: true }, '낮은 점수');
  assert.deepEqual(conf(0.96, 0.95), { sure: false, low: true }, '2등과 거의 같음');
  assert.equal(confidence([{ score: 0.96 }]).sure, true, '질문이 하나뿐이면 차이는 그 점수');
  assert.equal(confidence([]).low, true);

  const h = packHash(pack);
  assert.equal(packHash(cleanPack(JSON.parse(JSON.stringify(pack)))), h, '같은 팩이면 같은 해시');
  assert.equal(packHash({ questions: pack.questions.map(q => ({ ...q, answer: ['다른 답'] })) }), h, '답만 바꾸면 그대로');
  assert.notEqual(packHash({ questions: pack.questions.map((q, i) => i ? q : { ...q, alts: [...q.alts, '새 말'] }) }), h, '바꿔 묻는 말이 바뀌면 다른 해시');

  const f = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i) / 3);
  assert.deepEqual(fromB64(toB64(f)), f, 'base64 왕복');
  assert.deepEqual(fromB64(toB64(f.subarray(10, 20))), f.subarray(10, 20), 'base64 부분 배열');

  // 팩 검사
  const c = cleanPack({ questions: [
    { id: 'q01', q: '  첫 질문  ', alts: ['가', '가', '', 3, '첫 질문'], answer: '줄1\n\n줄2', check: 'true' },
    { id: 'q01', q: '두 번째', alts: 'x' },
    { id: '<img>', q: '세 번째' },
    { q: '' }, null, 'abc', { q: 42 },
    { id: 'q05', q: 'x'.repeat(500), alts: Array.from({ length: 30 }, (_, i) => 'alt' + i), answer: Array(10).fill(0).map((_, i) => '답' + i) },
  ] });
  assert.equal(c.version, 1);
  assert.deepEqual(c.questions.map(q => q.id), ['q01', 'q02', 'q03', 'q05'], 'id 중복과 이상한 id 고치기');
  assert.deepEqual(c.questions[0], { id: 'q01', q: '첫 질문', alts: ['가'], answer: ['줄1', '줄2'], keys: [], source: '', check: false }, '다듬기, 중복 제거, 문자열 아닌 값 버리기');
  assert.deepEqual(cleanPack([{ q: '질문', keys: ['가', ' 가 ', '나', '', 3, '다', '라', '마'] }]).questions[0].keys, ['가', '나', '다', '라'], '핵심 키워드는 4개까지, 중복·빈 값 버림');
  assert.deepEqual(cleanPack([{ q: '질문', keys: '가, 나，다\n라' }]).questions[0].keys, ['가', '나', '다', '라'], '쉼표로 적어도 된다');
  assert.deepEqual(cleanPack([{ q: '가', cat: '비교', slide: 3, mine: true }, { q: '나', cat: '아무거나', slide: 0 }, { q: '다', slide: 2.5, mine: 1 }]).questions.map(({ cat, slide, mine }) => ({ cat, slide, mine })),
    [{ cat: '비교', slide: 3, mine: true }, {}, {}].map(x => ({ cat: x.cat, slide: x.slide, mine: x.mine })), '분류·슬라이드·고친 표시는 맞을 때만');
  assert.deepEqual(c.questions[1].alts, ['x']);
  const SS = ['앱은 설치 없이 브라우저에서 무료로 씁니다.', '질문 판정은 기기 안에서 합니다.', '발표가 늦어지면 뒷부분을 줄여 줍니다.', '무료 오픈소스 모델을 씁니다.'];
  assert.deepEqual(scriptHits(SS, '무료로 쓸 수 있나요').map(h => h.i), [0, 3], '질문의 음절 조각이 많이 든 문장부터');
  assert.deepEqual(scriptHits(SS, '전혀 상관없는 이야기').map(h => h.i), [], '비슷한 문장이 없으면 빈 목록');
  assert.equal(scriptHits(SS, '무료로 쓸 수 있나요', 1).length, 1);
  assert.equal(c.questions[3].q.length, LIMIT.text);
  assert.equal(c.questions[3].alts.length, LIMIT.alts);
  assert.equal(c.questions[3].answer.length, LIMIT.answer);
  assert.equal(cleanPack(Array(100).fill({ q: '질문' })).questions.length, LIMIT.questions, '질문 수 상한');
  // 답 슬라이드: 모양마다 칸 수, 모르는 모양·빈 칸이면 없음, 주소는 http(s)만
  const cd = c => cleanPack([{ q: '질문', card: c }]).questions[0].card;
  assert.deepEqual(cd({ kind: 'stat', head: '빨라요', items: [{ k: '판정', v: '29ms' }, { k: '', v: 'x' }, { k: 'a', v: '1' }, { k: 'b', v: '2' }, { k: 'c', v: '3' }], ev: [{ t: '기사', u: 'javascript:alert(1)', x: '원문' }] }),
    { kind: 'stat', head: '빨라요', items: [{ k: '판정', v: '29ms' }, { k: 'a', v: '1' }, { k: 'b', v: '2' }], ev: [{ t: '기사', u: '', x: '원문', a: '' }] });
  assert.equal(cd({ kind: 'none', items: [{ k: 'a', v: 'b' }] }), undefined, '슬라이드 없음');
  assert.equal(cd({ kind: 'compare', items: [{ k: 'a', v: 'b' }] }), undefined, '비교는 둘이 있어야');
  assert.equal(cd(null), undefined);
  assert.throws(() => cleanPack({}), /질문을 찾지/);
  assert.throws(() => cleanPack({ questions: [{ q: ' ' }] }), /하나도/);
  assert.throws(() => cleanPack(null), /질문을 찾지/);
  // 예시 대본의 질문 팩은 다듬어도 8개 그대로
  const ex = JSON.parse((await import('node:fs')).readFileSync(new URL('./sample.livescript.json', import.meta.url), 'utf8'));
  assert.deepEqual(cleanPack(ex.pack), ex.pack, '예시 질문 팩');
  assert.equal(ex.pack.questions.length, 8);
  assert.equal(rank(ex.pack, prepare(ex.pack), '공짜로 쓸 수 있는 건가요')[0].q.id, 'q01', '음절 비교: 무료 질문');

  // 속도: 질문 40개 × 문장 8개
  const big = cleanPack(Array.from({ length: 40 }, (_, i) => ({ q: pack.questions[i % 3].q + i, alts: [...pack.questions[i % 3].alts, '하나', '둘', '셋', '넷'] })));
  const bs = prepare(big), t0 = performance.now();
  for (let i = 0; i < 1000; i++) rank(big, bs, '혹시 아이폰 사파리에서도 작동하는지 궁금합니다');
  console.log(`qa.js ok (음절 비교 1회 ${((performance.now() - t0) / 1000).toFixed(3)}ms, 문장 ${bs.length}개)`);
}
