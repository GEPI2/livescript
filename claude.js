// Claude 호출. 브라우저는 키 없이 서비스의 AI 중계(worker/)를 부르고, 키와 요금은 서비스가 맡는다.
import { cleanPack, CATS, CARD_KINDS } from './qa.js?v=32';
import { SLIDE_KINDS } from './slidedraw.js?v=32';
import { cleanAi } from './adlib.js?v=32';
import { bands, cleanAiCoach, NAME, PACE_TALK, finished, energy, keyStates } from './check.js?v=32';

// 배포한 Worker 주소 (worker/wrangler.toml). 바꾸면 index.html CSP의 connect-src도 같이 바꾼다
export const API = 'https://livescript-ai.gepi.workers.dev/v1/messages';
export const MODEL = 'claude-opus-5-5', EFFORT = 'medium';
// '다른 말'은 짧고 자주 부르므로 Haiku. Haiku 5.5는 서버 대체 모델(fallbacks)을 받지 않는다.
export const ALT_MODEL = 'claude-haiku-5-5';

// API로 받은 답이든 가져온 파일이든 같은 글을 쓴다. 필드 이름 같은 개발자 말은 화면에 내지 않는다
const NOT_FOUND = what => `받은 글에서 ${what} 찾지 못했어요. 답이 처음부터 끝까지 다 들어갔는지 확인해 주세요.`;

// ---- 예상 질문 프롬프트 ----
export const PACK_SCHEMA = {
  type: 'object',
  properties: {
    version: { type: 'integer' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          q: { type: 'string' },
          alts: { type: 'array', items: { type: 'string' } },
          answer: { type: 'array', items: { type: 'string' } },
          keys: { type: 'array', items: { type: 'string' } },
          source: { type: 'string' },
          check: { type: 'boolean' },
          cat: { type: 'string', enum: CATS },
          slide: { type: 'integer' },
          card: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['none', ...Object.keys(CARD_KINDS)] },
              head: { type: 'string' },
              items: { type: 'array', items: { type: 'object', properties: { k: { type: 'string' }, v: { type: 'string' } }, required: ['k', 'v'], additionalProperties: false } },
              src: { type: 'array', items: { type: 'integer' } },
            },
            required: ['kind', 'head', 'items', 'src'],
            additionalProperties: false,
          },
        },
        required: ['id', 'q', 'alts', 'answer', 'keys', 'source', 'check', 'cat', 'slide', 'card'],
        additionalProperties: false,
      },
    },
  },
  required: ['version', 'questions'],
  additionalProperties: false,
};

// info: { topic, audience, n, script, outline(한 줄에 슬라이드 하나, 없으면 ''), refs, rubric(평가 기준 줄들), have(이미 있는 질문들) }.
// 주제와 듣는 사람을 적지 않았으면 대본에서 짐작한다
// web: research()가 모은 웹 자료 [{ t 제목, u 주소, x 원문 구절, a 날짜 }]. 번호는 1부터, AI는 번호로만 가리킨다(주소를 지어낼 수 없게)
const noTag = t => String(t ?? '').replace(/[<>]/g, '');  // 웹 글이 <웹자료> 같은 태그를 닫지 못하게
export function qaPrompt({ topic, audience, n, script, outline = '', refs = '', rubric = [], have = [], web = [] }) {
  const slides = outline.split('\n').map(x => x.trim()).filter(Boolean);
  const system = `너는 발표 준비를 돕는다. 발표가 끝난 뒤 질의응답에서 청중이 물을 만한 예상 질문과 답을 만든다.
발표자는 질문을 듣고 따라 말하며, 앱이 그 말을 준비된 질문과 비교해 답 카드를 띄운다.

규칙
- 질문을 ${n}개 만든다. 청중이 실제로 물을 법한 것부터 쓴다.
- q: 질문 원문 한 문장.
- alts: 같은 질문을 청중이 소리 내어 다르게 묻는 말 6~8개. 짧은 구어체로 쓰고 낱말과 어순을 다양하게 바꾼다.
- 비슷하지만 다른 질문이 있으면(예: "아이폰에서 되나요"와 "안드로이드에서 되나요"), 한 질문의 alts에 다른 질문을 구별하는 낱말(아이폰, 안드로이드)을 넣지 않는다.
- answer: 발표자가 바로 소리 내어 읽을 짧은 답. 최대 3줄, 한 줄에 한 문장.
- keys: 답의 핵심 키워드 2~3개. 발표자가 한눈에 보고 말을 시작할 수 있는 짧은 말(한 개에 12자 안쪽). 답에 없는 말은 쓰지 않는다.
- 답은 아래 자료(발표 정보와 대본)에 있는 내용으로만 쓴다. 숫자나 사실을 지어내지 않는다.
- 자료만으로 답할 수 없으면 답에 확인할 점을 적고 check를 true로 한다. 자료에 근거가 있으면 false.
- source: 답의 근거가 된 대본 문장을 그대로 옮긴다. 없으면 빈 문자열.
- cat: 질문 분류. ${CATS.map(c => `'${c}'`).join(', ')} 가운데 하나.
- slide: ${slides.length ? '답할 때 화면에 띄우면 좋은 슬라이드 번호(<슬라이드>의 번호). 맞는 슬라이드가 없으면 0.' : '0으로 둔다(슬라이드 자료가 없다).'}${rubric.length ? `
- 평가 기준이 있으면 심사위원이 그 기준으로 물을 질문도 넣는다.` : ''}${have.length ? `
- <이미있는질문>과 같거나 거의 같은 질문은 만들지 않는다.` : ''}
- card: 답을 발표 슬라이드 한 장으로 보여 줄 내용. 위 자료(대본, 참고자료${web.length ? ', 웹자료' : ''})에 있는 숫자와 사실만 쓴다. 근거가 약하거나 짧게 말로 답하면 되는 질문은 kind를 'none'으로 하고 나머지는 비운다.
  - kind 'stat': 숫자 1~3개. k는 무엇인지(12자 안쪽), v는 자료에 적힌 숫자와 단위 그대로.
  - kind 'compare': 두 가지를 나란히. k는 이름, v는 차이 한 줄.
  - kind 'flow': 순서대로 일어나는 단계 2~4개. k는 단계 이름, v는 짧은 설명.
  - kind 'quote': 자료 속 한 문장. k는 출처 이름, v는 그 문장을 글자 그대로.
  - head: 슬라이드 맨 위 결론 한 줄(25자 안쪽).
  - src: ${web.length ? '이 카드에 쓴 <웹자료> 번호들. 웹자료를 쓰지 않았으면 빈 배열.' : '빈 배열로 둔다.'}${web.length ? `
- 웹자료로 답했으면 answer에도 출처(매체나 기관 이름)를 말로 넣는다.` : ''}
- id: q01, q02처럼 차례로 붙인다.

답은 아래 형식의 JSON 하나로만 한다. 앞뒤 설명이나 코드 블록 표시는 붙이지 않는다.
{"version":1,"questions":[{"id":"q01","q":"...","alts":["...","..."],"answer":["..."],"keys":["...","..."],"source":"...","check":false,"cat":"내용","slide":0,"card":{"kind":"none","head":"","items":[],"src":[]}}]}`;
  const user = `<발표정보>
주제: ${topic || '(적지 않음. 대본에서 짐작한다)'}
청중: ${audience || '(적지 않음. 대본에서 짐작한다)'}
</발표정보>${slides.length ? `
<슬라이드>
${slides.map((x, i) => `${i + 1}. ${x}`).join('\n')}
</슬라이드>` : ''}${refs.trim() ? `
<참고자료>
${refs.trim()}
</참고자료>` : ''}${rubric.length ? `
<평가기준>
${rubric.map((x, i) => `${i + 1}. ${x}`).join('\n')}
</평가기준>` : ''}${web.length ? `
<웹자료>
${web.map((w, i) => `[${i + 1}] ${noTag(w.t)}${w.a ? ` (${noTag(w.a)})` : ''}: “${noTag(w.x)}”`).join('\n')}
</웹자료>` : ''}${have.length ? `
<이미있는질문>
${have.map(x => '- ' + x).join('\n')}
</이미있는질문>` : ''}
<대본>
${script}
</대본>

위 자료로 예상 질문 ${n}개를 만들어 주세요.`;
  return { system, user, text: system + '\n\n' + user };
}

// 답에 설명이나 ``` 표시가 붙어도 JSON 부분만 골라 clean으로 검사한다. 코드 블록이 있으면 그 안부터 본다.
function parseJson(text, clean, what) {
  let err = null;
  for (const s of [String(text).match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], String(text)]) {
    if (s == null) continue;
    const spans = [['{', '}'], ['[', ']']].map(([o, c]) => [s.indexOf(o), s.lastIndexOf(c)])
      .filter(([a, b]) => a >= 0 && b > a).sort((x, y) => x[0] - y[0]);
    for (const [a, b] of spans) {
      try { return clean(JSON.parse(s.slice(a, b + 1))); } catch (e) { if (!(e instanceof SyntaxError)) err ??= e; }
    }
  }
  throw err ?? new Error(`JSON을 읽지 못했어요. ${what} JSON이 처음부터 끝까지 다 들어갔는지 확인해 주세요.`);
}
export const parsePack = text => parseJson(text, cleanPack, '질문 팩');

export async function generatePack(info, opts) {
  const p = qaPrompt(info), web = info.web || [];
  return parseJson(await callClaude({ ...opts, system: p.system, user: p.user, schema: PACK_SCHEMA }), o => cleanPack(checkCards(o, info, web)), '질문 팩');
}

// 슬라이드는 자료에 있는 것만: 숫자는 모두 자료(대본·개요·참고 자료·쓴 웹자료 구절)에 있어야 하고, 인용은 글자 그대로 있어야 한다. 아니면 글 카드로 둔다.
// 웹자료 번호는 원문(제목·주소·구절)으로 바꾼다. 웹자료를 쓴 답은 발표자가 원문을 보고 확인하도록 '직접 확인'을 단다
const flat = t => String(t).normalize('NFC').replace(/[\s,“”"'‘’]+/g, '');
// 숫자는 낱말 단위로 맞춘다('15%'가 있다고 '5%'가 통과하지 않게). 쉼표와 끝 마침표는 뺀다
const numsIn = t => (String(t ?? '').normalize('NFC').match(/\d[\d,.]*/g) || []).map(d => d.replace(/,/g, '').replace(/\.+$/, ''));
// 카드·슬라이드의 숫자는 모두 자료에 있고, 인용은 글자 그대로 있다
export function grounded(c, corpus) {
  const have = new Set(numsIn(corpus)), all = flat(corpus), items = Array.isArray(c.items) ? c.items : [];
  return numsIn([c.head, c.sub, ...items.flatMap(x => [x?.k, x?.v])].join(' ')).every(d => have.has(d)) && (c.kind !== 'quote' || items.every(x => all.includes(flat(x?.v || ''))));
}
// 인용의 출처 이름은 AI 말을 믿지 않는다: 글이 들어 있는 곳(웹 글 제목, 대본, 참고 자료)으로 단다
export const quoteBy = (v, srcs) => (srcs.find(([, t]) => flat(t).includes(flat(v))) || [''])[0];
export function checkCards(obj, { script = '', outline = '', refs = '' }, web) {
  const qs = Array.isArray(obj?.questions) ? obj.questions : [], base = [script, outline, refs].join(' '), have = new Set(numsIn(base));
  for (const q of qs) {
    if (!q || typeof q !== 'object') continue;
    const c = q.card, ev = [...new Set(Array.isArray(c?.src) ? c.src : [])].map(i => web[i - 1]).filter(Boolean), evHave = new Set(numsIn(ev.map(e => e.x).join(' ')));
    if (ev.length) q.check = true;  // 웹자료를 쓴 답은 카드 모양과 상관없이 발표자가 원문을 확인한다
    if (numsIn((Array.isArray(q.answer) ? q.answer : []).join(' ')).some(d => !have.has(d) && !evHave.has(d))) q.check = true;  // 답 글에 자료에 없는 숫자
    if (!c || !CARD_KINDS[c.kind]) { delete q.card; continue; }
    if (!grounded(c, [base, ...ev.map(e => e.x)].join(' '))) { q.check = true; delete q.card; continue; }
    if (c.kind === 'quote') for (const x of c.items || []) x.k = quoteBy(x?.v, [...ev.map(e => [e.t, e.x]), ['대본', script], ['참고 자료', refs], ['발표 흐름', outline]]) || x.k;
    c.ev = ev;
  }
  return obj;
}

// 웹 조사: 질문을 만들기 전에 AI가 웹을 검색해 근거를 모은다. 돌려주는 것은 검색 도구가 붙인 인용(제목·주소·원문 구절)뿐이라 AI가 지어낸 주소가 섞이지 않는다.
// 검색은 한 번에 최대 5번(1번에 약 $0.01 + 결과 글 토큰). 중간에 멈추면(pause_turn) 그때까지 모은 것을 쓴다
export const SEARCH = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 };
export function researchPrompt({ topic, audience, script }) {
  return {
    system: `너는 발표 준비를 돕는 자료 조사원이다. 발표 대본을 읽고, 질의응답에서 청중이 물을 만한 점(숫자, 근거, 비교, 최신 동향, 한계)에 답할 때 쓸 근거를 웹에서 찾는다.
- 웹 검색으로 뉴스, 논문, 공식 통계와 발표 같은 믿을 만한 자료를 찾는다. 블로그나 광고성 글보다 원 출처를 고른다.
- 찾은 사실을 한 문장씩 쓰고, 각 문장은 검색 결과를 인용한다.
- 대본과 관계없는 자료, 찾지 못한 사실은 쓰지 않는다. 지어내지 않는다.
- 사실은 12개까지.`,
    user: `<발표정보>
주제: ${topic || '(대본에서 짐작한다)'}
청중: ${audience || '(대본에서 짐작한다)'}
</발표정보>
<대본>
${script}
</대본>

이 발표의 질의응답에 쓸 근거를 웹에서 찾아 주세요.`,
  };
}
export async function research(info, opts = {}) {
  const p = researchPrompt(info), seen = new Map(), age = new Map();
  let n = 0;
  await callClaude({
    ...opts, system: p.system, user: p.user, tools: [SEARCH],
    onSearch: () => opts.onProgress?.({ searches: ++n, found: seen.size }),
    onFound: r => { if (r?.url && r.page_age) age.set(r.url, r.page_age); },
    onCite: c => {
      if (c?.type !== 'web_search_result_location' || !c.url || !c.cited_text) return;
      const k = c.url + '\n' + c.cited_text;
      if (!seen.has(k)) seen.set(k, { t: String(c.title || c.url).slice(0, 120), u: c.url, x: String(c.cited_text).replace(/\s+/g, ' ').trim() });
      opts.onProgress?.({ searches: n, found: seen.size });
    },
  });
  return [...seen.values()].slice(0, 15).map(w => ({ ...w, a: age.get(w.u) || '' }));
}

// ---- 대본 쓰기와 고치기 (답은 대본 글 그대로. 앱이 다시 세고 비교 화면을 보여 준다) ----
const SPOKEN = `- 말하듯이 짧은 문장으로 쓴다. 한 문장은 한 호흡에 소리 내어 읽을 수 있는 길이로 한다.
- 어려운 한자어나 외래어보다 말하기 쉬운 낱말을 쓴다.
- 마크다운, 제목, 번호, 글머리표, 괄호 속 지시문(예: (슬라이드 넘김), (웃으며))을 쓰지 않는다. 소리 내어 읽을 문장만 쓴다.
- 자료에 없는 숫자, 이름, 사실을 지어내지 않는다. 꼭 필요한데 자료에 없으면 그 자리에 [확인 필요]라고 쓴다.
- 글자 수는 공백과 문장부호를 뺀 글자 수로 센다.
- 대본 본문만 답한다. 앞뒤 설명이나 인사는 붙이지 않는다.`;

// info: { topic, audience, goal, tone, outline(한 줄에 슬라이드 하나), refs, minutes, chars(목표 글자 수, 없으면 0) }
export function scriptPrompt({ topic, audience, goal, tone, outline, refs, minutes, chars }) {
  const slides = String(outline || '').split('\n').map(s => s.trim()).filter(Boolean);
  const per = chars && slides.length ? Math.round(chars / slides.length) : 0;
  const system = `너는 발표 대본을 쓴다. 발표자는 이 대본을 휴대폰 화면에 띄워 놓고 소리 내어 읽고, 앱이 목소리를 듣고 읽는 위치를 따라간다.

규칙
- 슬라이드 하나에 문단 하나를 쓴다. 문단 사이는 빈 줄 하나로 나눈다. 슬라이드 개요가 없으면 내용에 맞게 문단을 나눈다.
- 말투는 ${tone || '합니다체'}로 통일한다.
${SPOKEN}
- ${chars ? `전체 길이는 약 ${chars}자로 맞춘다.${per ? ` 슬라이드마다 개요에 적힌 글자 수에 맞춘다.` : ''}` : '길이는 내용에 맞게 정한다.'}`;
  const user = `<발표정보>
주제: ${topic || '(적지 않음)'}
청중: ${audience || '(적지 않음)'}
목적과 핵심 메시지: ${goal || '(적지 않음)'}
목표 시간: ${minutes ? `약 ${minutes}분${chars ? ` (전체 약 ${chars}자)` : ''}` : '(적지 않음)'}
</발표정보>
<슬라이드개요>
${slides.length ? slides.map((s, i) => `${i + 1}. ${s}${per ? ` (약 ${per}자)` : ''}`).join('\n') : '(없음)'}
</슬라이드개요>
<참고자료>
${String(refs || '').trim() || '(없음)'}
</참고자료>

위 정보로 발표 대본을 써 주세요.`;
  return { system, user, text: system + '\n\n' + user };
}

// script: 지금 대본, part: 고칠 부분(선택한 문단, 없으면 전체), instr: 지시, rate: 초당 글자 수, chars: 고칠 글의 글자 수
export function editPrompt({ script, part = '', instr, rate, chars }) {
  const system = `너는 발표 대본을 고친다. 발표자는 이 대본을 소리 내어 읽고, 앱이 목소리를 듣고 읽는 위치를 따라간다.

규칙
- 발표자의 지시대로 고친다. 지시와 상관없는 문장은 글자 하나 바꾸지 않고 그대로 둔다.
- 문단 나눔(빈 줄)과 말투를 지킨다. 원래 있던 [확인 필요]는 그대로 둔다. 원래 있던 슬라이드 머리 줄('3슬라이드 …', '# 제목' 같은 줄)도 지우거나 바꾸지 않고 그대로 둔다.
${SPOKEN}
- 말 속도는 초당 약 ${Math.round(rate * 10) / 10}자다. 시간으로 지시하면(예: 30초 줄이기) 이 속도로 글자 수를 어림한다.
- ${part ? '<고칠부분>만 고쳐서 그 부분만 답한다. <대본>은 앞뒤 흐름을 보라고 주는 것이다.' : '고친 대본 전체를 답한다.'}`;
  const user = `<대본>
${script}
</대본>
${part ? `<고칠부분>\n${part}\n</고칠부분>\n` : ''}고칠 글의 길이: 약 ${chars}자 (예상 ${Math.floor(Math.round(chars / rate) / 60)}분 ${Math.round(chars / rate) % 60}초)
<지시>
${instr}
</지시>`;
  return { system, user, text: system + '\n\n' + user };
}

// ---- 대본 정리: 슬라이드 단위로 나누기. AI는 문장 번호와 제목만 고르고, 문장은 앱이 글자 그대로 옮긴다(lib.js splitScript) ----
export const TIDY_SCHEMA = {
  type: 'object',
  properties: { sections: { type: 'array', items: { type: 'object', properties: { at: { type: 'integer' }, title: { type: 'string' } }, required: ['at', 'title'], additionalProperties: false } } },
  required: ['sections'], additionalProperties: false,
};
export function tidyPrompt(sents, n) {
  const system = `너는 발표 대본을 슬라이드 단위로 나눈다. 문장은 고치지 않는다. 번호가 붙은 문장 목록을 읽고, 슬라이드마다 시작하는 문장 번호(at)와 슬라이드 제목(title)만 고른다.

규칙
- 첫 슬라이드는 0번 문장에서 시작한다. at은 커지는 순서로 쓴다.
- 한 슬라이드는 이야기 하나다(도입, 문제, 근거, 해결, 사례, 정리처럼). 슬라이드는 약 ${n}장으로 나누되, 내용이 바뀌는 곳에서 나눈다.
- 제목은 그 슬라이드 내용을 가리키는 15자 안의 짧은 명사구로 쓴다. 마침표는 쓰지 않는다.`;
  const user = `<문장>\n${sents.map((t, i) => `[${i}] ${t}`).join('\n')}\n</문장>`;
  return { system, user, text: system + '\n\n' + user };
}
export const parseTidy = text => parseJson(text, o => { if (!Array.isArray(o?.sections)) throw new Error('슬라이드 나눔을 찾지 못했어요.'); return o.sections; }, '슬라이드 나눔');

// ---- 슬라이드 만들기: 나눈 대본의 슬라이드마다 한 장. 모양(cover·statement·points·stat·compare·flow·quote)과 짧은 글을 AI가 정하고, 앱이 같은 틀로 그린다 ----
// 숫자는 그 슬라이드 대본(과 참고 자료)에 있어야 한다. 없거나 칸이 모자라면 제목 한 장(statement)으로 둔다
export const DECK_SCHEMA = {
  type: 'object',
  properties: {
    slides: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          kind: { type: 'string', enum: Object.keys(SLIDE_KINDS) },
          head: { type: 'string' }, key: { type: 'string' }, sub: { type: 'string' },
          items: { type: 'array', items: { type: 'object', properties: { k: { type: 'string' }, v: { type: 'string' } }, required: ['k', 'v'], additionalProperties: false } },
        },
        required: ['n', 'kind', 'head', 'key', 'sub', 'items'], additionalProperties: false,
      },
    },
  },
  required: ['slides'], additionalProperties: false,
};
export function deckPrompt({ topic, audience, refs, secs }) {
  const system = `너는 발표 슬라이드를 만든다. 발표자가 말할 대본은 따로 있으니, 슬라이드에는 청중이 한눈에 볼 핵심만 짧게 쓴다. 대본의 슬라이드 하나에 슬라이드 한 장(n은 1부터)을 만든다.

모양(kind)과 칸(items, k는 이름 v는 내용)
- cover: 첫 장 표지. head는 발표 제목, sub는 한 줄 소개. items는 비운다.
- statement: 주장 하나를 크게. head만(sub는 선택). items는 비운다.
- points: 요점 2~4개. k는 10자 안 요점, v는 30자 안 설명.
- stat: 숫자 1~3개. k는 무엇의 숫자인지, v는 숫자와 단위(예: 29ms, 62%).
- compare: 둘을 나란히 비교. 정확히 2칸. 뒤 칸이 이 발표가 말하는 쪽.
- flow: 순서대로 일어나는 일 2~4단계. k는 단계 이름, v는 짧은 설명.
- quote: 대본이나 참고 자료 속 한 문장을 그대로 크게. v는 글자 그대로 옮긴 문장, k는 출처.

규칙
- head는 결론을 담은 한 문장으로, 28자 안에 쓴다. 숫자가 있으면 넣는다.
- key는 head에서 강조할 낱말 하나를 head 글자 그대로 옮긴다(10자 안). 없으면 빈 글.
- 숫자는 그 슬라이드 대본이나 참고 자료에 있는 것만 쓴다. 숫자를 지어내거나 계산해서 새로 만들지 않는다.
- 내용에 맞는 모양을 고른다. 숫자가 없으면 stat을 쓰지 않는다. 같은 모양이 너무 이어지지 않게 한다.
- 말투는 짧은 명사형이나 해요체로 쓴다.`;
  const user = `<발표정보>\n주제: ${topic || '(대본에서 짐작)'}\n청중: ${audience || '(대본에서 짐작)'}\n</발표정보>
<참고자료>\n${String(refs || '').trim() || '(없음)'}\n</참고자료>
<대본>\n${secs.map((x, i) => `[슬라이드 ${i + 1}] ${x.title}\n${x.text}`).join('\n\n')}\n</대본>`;
  return { system, user, text: system + '\n\n' + user };
}
const cut = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// 받은 슬라이드를 대본 슬라이드 수에 맞추고 검사한다. 반환 [{ kind, head, sub, items, kicker, foot, no, fb: 제목만 남겼으면 true }]
export function cleanDeck(obj, secs, { topic = '', audience = '', refs = '' } = {}) {
  const got = Array.isArray(obj?.slides) ? obj.slides : [], N = secs.length;
  return secs.map((sec, i) => {
    const s = got.find(x => x?.n === i + 1) ?? (got.some(x => Number.isInteger(x?.n)) ? {} : got[i]) ?? {}, max = SLIDE_KINDS[s.kind];
    const items = max === undefined ? [] : (Array.isArray(s.items) ? s.items : []).map(x => ({ k: cut(x?.k, 24), v: cut(x?.v, 80) })).filter(x => x.k && x.v).slice(0, max);
    let c = { kind: max === undefined ? 'statement' : s.kind, head: cut(s.head, 40) || sec.title, sub: cut(s.sub, 80), items }, fb = false;
    const key = cut(s.key, 10); if (key && c.head.includes(key)) c.key = key;  // head에 없는 강조 낱말은 버린다
    if (items.length < ({ stat: 1, quote: 1, compare: 2, flow: 2, points: 2 }[c.kind] || 0) || !grounded(c, sec.text + ' ' + refs)) { c = { kind: i ? 'statement' : 'cover', head: sec.title, sub: '', items: [] }; fb = !!s.kind; }
    if (c.kind === 'quote') c.items = c.items.map(x => ({ ...x, k: quoteBy(x.v, [['대본', sec.text], ['참고 자료', refs]]) }));
    const sq = t => String(t).replace(/[\s\p{P}]/gu, ''), kicker = i ? sec.title : audience;
    return { ...c, kicker: sq(kicker) && sq(c.head).includes(sq(kicker)) ? '' : kicker, foot: [topic], no: `${i + 1} / ${N}`, fb };  // 제목과 같은 말이면 위 작은 글은 뺀다
  });
}
export const parseDeck = (text, secs, info) => parseJson(text, o => { if (!Array.isArray(o?.slides)) throw new Error('슬라이드를 찾지 못했어요.'); return cleanDeck(o, secs, info); }, '슬라이드');

// ---- 발표 준비: 문단 제목, 문단마다 줄일 때 쓸 정보(새 문장은 쓰지 않고 원문 문장 번호만), 흐름(하는 일·톤·힘), 핵심 문장, 평가 기준, 키워드마다 다른 말 ----
export const PREP_SCHEMA = {
  type: 'object',
  properties: {
    paras: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          p: { type: 'integer' },
          imp: { type: 'integer', enum: [1, 2, 3] },
          keep: { type: 'array', items: { type: 'integer' } },
          drop: { type: 'array', items: { type: 'integer' } },
          title: { type: 'string' },
          role: { type: 'string' },
          tone: { type: 'string' },
          e: { type: 'integer', enum: [1, 2, 3] },
        },
        required: ['p', 'imp', 'keep', 'drop', 'title', 'role', 'tone', 'e'],
        additionalProperties: false,
      },
    },
    keys: {
      type: 'array',
      items: {
        type: 'object',
        properties: { p: { type: 'integer' }, s: { type: 'integer' }, why: { type: 'string' }, r: { type: 'integer' } },
        required: ['p', 's', 'why', 'r'],
        additionalProperties: false,
      },
    },
    crit: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          r: { type: 'integer' },
          kind: { type: 'string', enum: ['내용', '전달', '기타'] },
          ps: { type: 'array', items: { type: 'integer' } },
          at: { type: 'integer' },
          how: { type: 'string' },
        },
        required: ['r', 'kind', 'ps', 'at', 'how'],
        additionalProperties: false,
      },
    },
    kw: {
      type: 'array',
      items: {
        type: 'object',
        properties: { k: { type: 'string' }, v: { type: 'array', items: { type: 'string' } } },
        required: ['k', 'v'],
        additionalProperties: false,
      },
    },
  },
  required: ['paras', 'keys', 'crit', 'kw'],
  additionalProperties: false,
};
export const KINDS = ['내용', '전달', '기타'];
// 평가 기준 글칸 → 기준 목록(한 줄에 하나, 앞 번호·기호는 뗀다, 10개, 60자). 프롬프트와 저장값이 같은 목록을 쓴다
export const rubOf = t => String(t ?? '').normalize('NFC').split('\n').map(x => x.replace(/^\s*(?:\d+[.)]|[-*•·])\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 10);

// ps: 문단마다 [{ t: 문장, kw: [키워드], m: 꼭 말할 문장인가 }] (키워드는 match.js anchors()가 뽑은 것), rub: 평가 기준 목록(rubOf)
export function prepPrompt(ps, rub = []) {
  const system = `너는 발표 대본을 살펴 세 가지를 정한다. 발표 중에는 AI를 부르지 않고 앱이 이 결과로만 계산한다.
1. 발표가 늦어지면 앱이 덜 중요한 문단부터 문장을 숨겨 시간을 맞춘다. 새 문장은 쓰지 않고 원문 문장 번호만 고른다.
2. 발표자가 키워드를 다르게 말해도 앱이 읽는 위치를 따라가도록, 키워드마다 발표자가 대신 말할 법한 말을 모은다.
3. 앱이 연습 녹음의 목소리 크기·높이로 계획대로 말했는지 견주도록, 문단마다 하는 일과 말할 힘, 발표 전체의 핵심 문장, 평가 기준마다 다루는 문단을 정한다.

규칙
- paras: 문단마다 하나씩 문단 번호 순서대로 쓴다. p는 문단 번호다.
  - imp: 1은 빼면 발표 목적이 무너지는 문단, 2는 보통, 3은 예시나 여담.
  - keep: 시간이 없어도 꼭 남길 문장 번호 1~2개. 문장 번호는 문단 안에서 1부터 센다.
  - drop: 늦어지면 빼도 되는 문장 번호. keep에 넣은 번호는 넣지 않는다. 없으면 빈 배열.
  - 다음 문장이 '그래서', '이처럼', '앞서 말씀드린'처럼 앞 문장을 가리키면 그 앞 문장은 drop에 넣지 않는다.
  - title: 그 문단이 무슨 내용인지 알 수 있는 제목. 15자 안쪽 명사구(예: 인사 및 제품 소개, 발표 흐름 소개, 설문 결과와 원인). 대본 첫머리를 그대로 옮기지 않는다.
  - role: 그 문단이 발표에서 하는 일. 도입, 문제, 근거, 사례, 해결, 정리, 마무리처럼 6자 안쪽 낱말 하나.
  - tone: 그 문단을 어떻게 말할지 15자 안쪽(예: 밝게 인사하듯, 진지하게 천천히). 대본 낱말을 옮기지 않는다.
  - e: 1 차분하게, 2 보통, 3 힘 있게. 발표 안에서 견줘 정하고, 3은 문단 수의 30%를 넘지 않는다.
- keys: 청중이 꼭 기억해야 할 문장. 문단 4개에 1개꼴, 많아야 10개, 한 문단에 1개까지. p는 문단 번호, s는 문장 번호이고, 그 문단 keep에 넣은 문장에서 고른다.
  - 15자보다 짧은 문장, 인사, 질문 받기 문장은 고르지 않는다(짧으면 강조를 잴 수 없다).
  - why는 왜 핵심인지 30자 안쪽으로, 대본 내용으로만 쓴다. r은 이 문장이 다루는 평가 기준 번호이고, 없으면 0이다.
  - ★가 붙은 문장은 발표자가 이미 고른 꼭 말할 문장이다. 평가 기준을 붙일 때만 keys에 넣는다.
- crit: <평가기준>의 기준마다 하나씩 번호(r) 순서대로 쓴다. <평가기준>이 (없음)이면 빈 배열이다.
  - kind: 대본 내용으로 채우는 기준(예: 근거 제시, 구성, 결론)은 내용, 말하는 방법(목소리, 속도, 시선, 시간)은 전달, 그 밖(자료 디자인, 질의응답)은 기타.
  - ps: 이 기준을 다루는 문단 번호. kind가 내용이 아니면 빈 배열.
  - how와 at: kind가 내용이고 다루는 문단(ps)이 없으면, how에 대본을 고칠 지시 한 문장(예: 결론 문단 앞에 설문 결과가 뜻하는 바를 한 문장 더해 주세요), at에 고칠 문단 번호를 쓴다. 대본에 없는 숫자나 사실을 넣으라고 하지 않는다. 고칠 것이 없으면 how는 빈 문자열, at은 0.
- kw: 다른 말이 있는 키워드만 하나씩 쓴다. k는 키워드를 적힌 그대로, v는 다른 말 1~4개.
  - 키워드는 앱이 공백과 문장부호를 빼고 숫자와 대문자 약어를 소리 나는 대로 바꿔 적은 것이다(30명 → 삼십명, AI → 에이아이).
  - v에는 발표자가 그 낱말 대신 말할 법한 말(휴대폰 → 핸드폰, 스마트폰)과 숫자·영어를 다르게 읽는 말(iphone → 아이폰, 에이아이 → 인공지능)을 쓴다.
  - 조사는 붙이지 않는다. 뜻이 넓어 다른 문장에도 나올 법한 말은 쓰지 않는다. 마땅한 다른 말이 없는 키워드는 kw에 쓰지 않는다.

답은 아래 형식의 JSON 하나로만 한다. 앞뒤 설명이나 코드 블록 표시는 붙이지 않는다.
{"paras":[{"p":1,"imp":2,"keep":[1],"drop":[3],"title":"인사 및 제품 소개","role":"도입","tone":"밝게 인사하듯","e":2}],"keys":[{"p":2,"s":1,"why":"발표의 결론","r":1}],"crit":[{"r":1,"kind":"내용","ps":[2],"at":0,"how":""}],"kw":[{"k":"휴대폰","v":["핸드폰"]}]}`;
  const body = ps.map((p, i) => `[문단 ${i + 1}]\n` + p.map((s, j) => `${j + 1}. ${s.m ? '★' : ''}${s.t}` + (s.kw.length ? `\n   키워드: ${s.kw.join(', ')}` : '')).join('\n')).join('\n\n');
  const user = `<평가기준>\n${rub.length ? rub.map((x, i) => `${i + 1}. ${x}`).join('\n') : '(없음)'}\n</평가기준>\n<대본>\n${body}\n</대본>\n\n위 대본의 문단 ${ps.length}개를 모두 정해 주세요.`;
  return { system, user, text: system + '\n\n' + user };
}

// 뒤 문장이 이런 말로 시작하면 앞 문장을 가리키므로, 앞 문장은 빼지 않는다 (AI가 규칙을 어겨도 앱이 한 번 더 막는다)
const BACKREF = /^["'“‘(]?(그래서|그러므로|따라서|그러니까|그 결과|이처럼|이렇게|이와 같이|이러한|이런|이 때문에|이는|이것은|그것은|즉|앞서|앞에서)(?![가-힣])/;

// 발표 준비 결과 검사. ps: 문단마다 문장 글 목록 (lib.js paras()), rub: 보낸 평가 기준 목록.
// 반환 { paras: [{ imp, keep, drop, title, role, tone, e }] (문장 번호는 0부터, e는 1~3 | null), kw: { 키워드: [다른 말] }, keys: [{ p, s, why, r }] (0부터, r 0 없음),
//   crit: 평가 기준마다 [{ kind, ps: 다루는 문단(0부터), at: 고칠 문단(0부터, -1 없음), how }], rub }
// 흐름·핵심 문장·평가 기준이 없는 답(옛 답)도 받는다. 핵심 문장은 keep에 넣고 drop에서 뺀다(줄여도 남게)
export function cleanPrep(obj, ps, rub = []) {
  if (!obj || !Array.isArray(obj.paras)) throw new Error(NOT_FOUND('문단별 결과를'));
  const flat = ps.flat(), P = ps.length, R = rub.length;
  const line = (x, n) => typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, n).trim() : '';
  const no = (x, max) => Number.isInteger(x) && x >= 1 && x <= max ? x - 1 : -1;
  let o = 0;
  const paras = ps.map((sents, i) => {
    const it = obj.paras.find(x => x?.p === i + 1) ?? obj.paras[i] ?? {}, n = sents.length;
    const idx = v => [...new Set((Array.isArray(v) ? v : []).filter(k => Number.isInteger(k) && k >= 1 && k <= n).map(k => k - 1))].sort((a, b) => a - b);
    const keep = idx(it.keep);
    let drop = idx(it.drop).filter(k => !keep.includes(k) && !BACKREF.test(flat[o + k + 1] ?? ''));  // 다음 문단 첫 문장까지 본다
    if (!keep.length) keep.push([...Array(n).keys()].find(k => !drop.includes(k)) ?? 0);
    drop = drop.filter(k => !keep.includes(k));
    o += n;
    return { imp: [1, 2, 3].includes(it.imp) ? it.imp : 2, keep, drop, title: line(it.title, 20), role: line(it.role, 8), tone: line(it.tone, 20), e: [1, 2, 3].includes(it.e) ? it.e : null };
  });
  const keys = [];
  for (const k of Array.isArray(obj.keys) ? obj.keys : []) {
    const p = no(k?.p, P), s = p < 0 ? -1 : no(k?.s, ps[p].length);
    if (s < 0 || keys.some(x => x.p === p) || keys.length >= 10) continue;  // 한 문단에 하나, 10개까지
    keys.push({ p, s, why: line(k.why, 40), r: no(k.r, R) + 1 });
    if (!paras[p].keep.includes(s)) paras[p].keep = [...paras[p].keep, s].sort((a, b) => a - b);
    paras[p].drop = paras[p].drop.filter(x => x !== s);
  }
  const cs = Array.isArray(obj.crit) ? obj.crit : [];
  const crit = rub.map((_, i) => {
    const it = cs.find(x => x?.r === i + 1) ?? (Number.isInteger(cs[i]?.r) ? null : cs[i]) ?? {}, kind = KINDS.includes(it.kind) ? it.kind : '기타', c = kind === '내용';
    return { kind, ps: c ? [...new Set((Array.isArray(it.ps) ? it.ps : []).map(x => no(x, P)).filter(x => x >= 0))].sort((a, b) => a - b) : [],
      at: c ? no(it.at, P) : -1, how: c ? line(it.how, 120) : '' };
  });
  const kw = Object.create(null);  // 'constructor' 같은 이름도 키워드가 될 수 있다 (app.js·match.js는 Object.entries/keys만 쓴다)
  for (const it of Array.isArray(obj.kw) ? obj.kw : []) {
    const k = typeof it?.k === 'string' ? it.k.normalize('NFC').trim().slice(0, 30) : '';
    const v = (Array.isArray(it?.v) ? it.v : []).filter(x => typeof x === 'string')
      .map(x => x.normalize('NFC').replace(/\s+/g, ' ').trim()).filter(x => x && x !== k && x.length <= 20);
    if (k && v.length && (kw[k] || Object.keys(kw).length < 600)) kw[k] = [...new Set([...(kw[k] || []), ...v])].slice(0, 4);  // 다른 말이 있는 키워드 600개까지
  }
  return { paras, kw, keys, crit, rub: [...rub] };
}
export const parsePrep = (text, ps, rub) => parseJson(text, o => cleanPrep(o, ps, rub), 'AI 점검');

// ---- 다른 말: 고른 말과 그 문장만 보낸다 ----
export const ALT_SCHEMA = {
  type: 'object',
  properties: { alts: { type: 'array', items: { type: 'string' } } },
  required: ['alts'],
  additionalProperties: false,
};

export function altPrompt({ phrase, sentence }) {
  const system = `너는 발표 대본에서 고른 말을 소리 내어 말하기 쉬운 다른 말로 바꿔 준다.

규칙
- 대안을 3개 쓴다. 고른 말과 뜻이 같고, 문장에서 고른 말 자리에 그대로 넣어도 자연스러워야 한다.
- 고른 말 끝의 조사와 어미까지 포함해서 바꾼다. 문장에 넣었을 때 조사가 맞아야 한다(예: '레버리지를' → '지렛대를', '활용을').
- 숫자, 영어 표기, 사람·제품·기관 이름 같은 고유명사는 바꾸지 않고 그대로 둔다.
- 더 짧고 쉬운 말을 먼저 쓴다.

답은 JSON 하나로만 한다. {"alts":["...","...","..."]}`;
  const user = `<문장>${sentence}</문장>\n<고른말>${phrase}</고른말>`;
  return { system, user, text: system + '\n\n' + user };
}

// 숫자와 영문은 그대로 남은 대안만 쓴다 (바뀌면 음성 인식 결과와 대본이 어긋난다)
export function cleanAlts(obj, phrase) {
  const fixed = phrase.match(/[0-9]+|[A-Za-z]+/g) || [];
  const out = [...new Set((Array.isArray(obj?.alts) ? obj.alts : []).filter(x => typeof x === 'string')
    .map(x => x.normalize('NFC').replace(/\s+/g, ' ').trim()))]
    .filter(x => x && x !== phrase && x.length <= Math.max(40, phrase.length * 3) && fixed.every(f => x.includes(f)));
  if (!out.length) throw new Error('쓸 만한 다른 말을 찾지 못했어요. 조금 더 길게 골라 보세요.');
  return out.slice(0, 3);
}

export async function suggestAlts({ phrase, sentence }, opts) {
  const p = altPrompt({ phrase, sentence });
  const text = await callClaude({ ...opts, system: p.system, user: p.user, schema: ALT_SCHEMA, model: ALT_MODEL, effort: 'low', fallback: false });
  return parseJson(text, o => cleanAlts(o, phrase), '다른 말');
}

// ---- 애드리브 정리: 발표 중 대본에 없던 말마다 제목, 말한 내용, 대본에 넣을 문장 ----
// 대본 전체는 보내지 않는다. 애드리브와 그 앞뒤 대본 문장만 보낸다.
export const ADLIB_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          title: { type: 'string' },
          points: { type: 'array', items: { type: 'string' } },
          worth: { type: 'boolean' },
          add: { type: 'array', items: { type: 'string' } },
        },
        required: ['n', 'title', 'points', 'worth', 'add'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

// segs: 오래된 것부터 [{ prev: 앞 문장(없으면 발표 처음), text: 들은 말(군말 뺀 것), next: 뒤 문장 }]
export function adlibPrompt(segs) {
  const system = `너는 발표가 끝난 뒤 정리를 돕는다. 발표자가 대본을 읽다가 대본에 없는 말(애드리브)을 했고, 앱이 음성 인식으로 받아 적었다.
받아 적은 글이라 띄어쓰기와 낱말이 틀릴 수 있고 문장부호가 없다.

규칙
- items: 애드리브마다 하나씩 번호(n) 순서대로 쓴다.
- title: 무슨 이야기인지 15자 안팎의 짧은 제목.
- points: 발표자가 한 말을 1~3줄로 정리한다. 한 줄에 한 문장. 들은 말에 없는 내용은 더하지 않는다.
- worth: 다음 발표에서도 하면 좋은 내용이라 대본에 넣을 만하면 true. 인사, 진행 말(예: "화면 잘 보이시나요"), 말실수를 고친 말, 앞뒤 대본을 다시 말한 것이면 false.
- add: worth가 true일 때만, 앞 문장 바로 뒤에 넣을 대본 문장 1~2개. 앞뒤 대본 문장과 같은 말투(합니다체나 해요체)로, 소리 내어 읽기 쉬운 짧은 문장으로 쓴다. 들은 말에 없는 숫자나 사실은 지어내지 않는다. worth가 false면 빈 배열.

답은 아래 형식의 JSON 하나로만 한다. 앞뒤 설명이나 코드 블록 표시는 붙이지 않는다.
{"items":[{"n":1,"title":"...","points":["..."],"worth":true,"add":["..."]}]}`;
  const body = segs.map((g, i) => `<애드리브 ${i + 1}>
앞 문장: ${g.prev || '(발표 처음)'}
들은 말: ${g.text}
뒤 문장: ${g.next || '(없음)'}
</애드리브 ${i + 1}>`).join('\n');
  const user = `${body}\n\n위 애드리브 ${segs.length}개를 모두 정리해 주세요.`;
  return { system, user, text: system + '\n\n' + user };
}

// AI 답 검사(adlib.js cleanAi). 반환: 애드리브 순서대로 정리 또는 null(빠졌거나 모양이 틀림). 하나도 없으면 Error.
// items 배열만 와도 받는다.
export function cleanAdlib(obj, n) {
  const items = Array.isArray(obj) ? obj : obj?.items;
  if (!Array.isArray(items)) throw new Error(NOT_FOUND('애드리브 정리를'));
  const out = Array.from({ length: n }, (_, i) => cleanAi(items.find(x => x?.n === i + 1) ?? (Number.isInteger(items[i]?.n) ? null : items[i])));
  if (!out.some(Boolean)) throw new Error('정리한 내용이 없어요.');
  return out;
}
export const parseAdlib = (text, n) => parseJson(text, o => cleanAdlib(o, n), '애드리브 정리');

// 짧은 글 정리라 생각은 적게(effort low). 모델은 기본(MODEL)이고 대체 모델(fallbacks)도 그대로 쓴다.
export async function summarizeAdlib(segs, opts) {
  const p = adlibPrompt(segs);
  return parseAdlib(await callClaude({ ...opts, system: p.system, user: p.user, schema: ADLIB_SCHEMA, effort: 'low' }), segs.length);
}

// ---- 발표 점검 코칭: 구간 번호, 위치, 글자 수와 잰 숫자를 보낸다. 연습 기록(says)이 있으면 읽은 구간의 대본과 들은 말도. 목소리와 녹음은 보내지 않는다 ----
// 첫 구간에는 반과 이름이 들어가기 쉽다. 팁은 구간 번호로 돌아오고 앱이 구간 글을 가지고 있다.
// 흐름 계획(힘)과 평가 기준(발표자가 적은 글)도 보낸다. 꼭 말할 문장은 구간 번호와 숫자만 보낸다(대본 글 없음)
const TIP = {
  type: 'array',
  items: {
    type: 'object',
    properties: { sec: { type: 'integer' }, what: { type: 'string' }, how: { type: 'string' } },
    required: ['sec', 'what', 'how'],
    additionalProperties: false,
  },
};
// 대본 고칠 점: from(대본 글 그대로)을 to로 바꾼다. why는 까닭 한 줄. 앱이 대본에서 from을 찾아 바로 바꾼다
const EDIT = {
  type: 'array',
  items: {
    type: 'object',
    properties: { sec: { type: 'integer' }, why: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } },
    required: ['sec', 'why', 'from', 'to'],
    additionalProperties: false,
  },
};
export const COACH_SCHEMA = {
  type: 'object',
  properties: { summary: { type: 'string' }, tips: TIP, edits: EDIT },
  required: ['summary', 'tips', 'edits'],
  additionalProperties: false,
};

// run: check.js 기록, prev: 고른 기록 바로 앞 기록(없으면 null), tips: check.js tips()의 [{ text }](구간 번호와 숫자만 담김),
// goal: 지금 목표 초(결과 창에서 바꿀 수 있다, 기본은 기록의 목표), says: compare.js 연습 기록 { secs: [{ s: 보인 대본, x: 들은 말 }] } | null,
// crit: 그 연습의 평가 기준 [{ name, kind, secs: 다루는 구간 번호(1부터) | null(대본이 바뀌어 모름) }] | null,
// fixed: 지난 연습의 고칠 점이 이번에 나아졌나(check.js fixedTips) [{ text, v: 'done' | 'still' | 'unread' }]
const KV = { ok: '단서 2개 이상', weak: '단서 1개 이하', skip: '빼먹은 듯', na: '못 잼', unread: '읽지 않음', said: '말함(분석 없음)' };
const LVW = { high: '힘 있음', mid: '보통', low: '차분' };
const FV = { done: '고쳤어요', still: '아직이에요', unread: '이번엔 그 구간을 읽지 않음' };
export function coachPrompt(run, prev, tips = [], goal = run.target, says = null, crit = null, fixed = []) {
  const k = run.secs.length, E = bands(run.secs.map(s => s.n), goal, run.r0), n = x => x == null ? '-' : Math.round(x), EN = energy(run.secs, run.nodb), KS = keyStates(run);
  const d1 = x => x == null ? '-' : (x > 0 ? '+' : '') + Math.round(x * 10) / 10, flow = run.secs.some(s => s.pe) || EN.some(Boolean), cr = crit?.length ? crit : null;
  const where = i => i < k / 3 ? '처음' : i < 2 * k / 3 ? '중간' : '끝';
  const perMin = s => s.talk >= PACE_TALK ? Math.round(s.heard / s.talk * 6) * 10 : null, sgn = x => (x > 0 ? '+' : '') + x;
  // 읽은 구간만. 읽지 않은 구간의 대본은 보내지 않는다
  const talk = (says?.secs ?? []).flatMap((x, i) => run.secs[i]?.wall && x.s ? [`${i + 1}번 구간\n대본: ${x.s}\n한 말: ${x.x.trim() || '(받아 적은 말 없음)'}`] : []);
  const system = `너는 학생의 발표 연습을 돕는 코치다. ${talk.length ? '앱이 발표 연습을 재서 구간마다 잰 숫자와 대본, 음성 인식이 받아 적은 말을 보낸다. 목소리는 받지 않는다.' : '앱이 발표 연습을 재서 구간 번호와 잰 숫자만 보낸다. 대본 글과 목소리는 받지 않는다.'}

잰 값의 뜻과 한계
- 감정은 재지 않는다. 높낮이 폭, 쉼, 빠르기는 감정 표현과 함께 달라지는 대리 지표일 뿐이다.
- 높낮이 폭: 유성음 높낮이를 반음으로 바꾼 값의 10~90백분위 폭이다. 5반음 미만이면 좁고 10반음 넘으면 넓다고 본다(추정).
- 1분에 자: 음성 인식이 받아 적은 음절 수를 말한 시간으로 나눈 빠르기다. 인식 결과가 도착한 시각으로 재서 ±15% 흔들린다.
- 쉼 수: 0.25~3초 쉰 횟수다. 쉬지 않고 가장 긴 초: 0.25초 넘는 쉼 없이 이어 말한 가장 긴 시간이다.
- 1.5초 넘는 멈춤: 인식 결과 사이의 틈이다. 목소리 분석을 하지 않았으면 쉼 대신 이 값을 본다.
- 대본 밖 초: 대본에 없는 말을 한 시간이다. 그대로 %: 받아 적은 음절 가운데 대본을 따라간 비율이다.
- 목소리 크기 dB: 유성음이 잡음 바닥보다 몇 dB 큰지의 중앙값이다. 마이크 거리에 따라 달라서 구간끼리 비교한다. 다른 구간보다 6dB 넘게 작으면 작아진 것으로 본다(추정).
- 끝 흐림: 0.25초 넘게 쉬기 직전 0.3초가 그 말 덩어리보다 10dB 넘게 작았던 문장 끝 수 / 잰 문장 끝 수다. 웅얼거림을 대신 보는 값이다(추정).
- 강조: 발표자가 '꼭 말할 문장'으로 표시한 문장을 다른 문장보다 얼마나 크게(dB), 높게(반음) 말했는지다(가장 크고 높은 10% 기준). 0 근처면 강조가 약했다. 화면 위치가 말보다 약 1초 늦어 문장 앞머리가 앞 문장에 섞인다.
- 기대 초: 목표 시간을 구간 글자 수 비율로 나눈 값이다. 목표가 없으면 발표를 시작할 때의 말 속도로 잡은 범위다.
- '-'는 재지 않은 값이다. 걸린 초가 '-'인 구간은 읽지 않은 구간이다(중간에 멈췄거나 건너뜀).${flow ? `
- 계획 힘: 발표 준비에서 정한 그 구간의 힘(1 차분하게, 2 보통, 3 힘 있게). 들은 힘: 같은 연습의 다른 구간과 견준 목소리 크기·높이·높낮이 폭(상대값, 추정). 감정이 아니다.
  계획 3인데 차분, 계획 1인데 힘 있음일 때만 말하고, 한 칸 차이나 '-'는 말하지 않는다. 긴장했다, 자신 없다처럼 마음을 짐작하지 않는다.` : ''}${KS.length ? `
- 꼭 말할 문장: 발표자가 표시한 문장마다 강조 단서 넷을 잰다. 앞 쉼(이번 쉼 중앙값의 1.5배와 0.5초를 넘으면), 머문 시간 배(글자당 머문 시간이 다른 문장의 1.2배를 넘으면),
  소리 차(같은 구간 다른 문장보다 2dB 넘게 크면), 높이 차(1.5반음 넘게 높으면). 단서 2개 이상이면 살려 말한 것으로 본다.
  같은 연습 안의 비교라 문장 하나의 결과는 틀릴 수 있다. 여러 문장의 흐름으로만 말한다. 말한 %는 받아 적은 말에 그 문장이 있는 비율이고, 인식이 놓쳐도 낮아진다.` : ''}${run.nodb ? `
- 소리 크기 비교: 이번에는 하지 않았다(마이크 음량이 바뀐 것 같다). 소리 차와 들은 힘의 크기는 쓰지 않는다.` : ''}${cr ? `
- 평가 기준: 발표 평가에 쓰일 기준이다. 내용 기준은 다루는 구간을 충분한 시간과 강조로 말했는지, 전달 기준은 잰 숫자로 본다. tips나 edits가 어느 기준에 대한 것인지 밝혀도 된다.` : ''}

한국어 기준
- 소리 내어 읽기(낭독)는 초당 4.8~5.1음절, 1분에 약 290~305자다. 자유롭게 말하면 초당 약 4.2음절이고, 뉴스 아나운서는 5.7~6.0음절이다.
${talk.length ? `
대본과 한 말
- 한 말은 음성 인식이 받아 적은 글이다. 문장부호가 없고, '어·음' 같은 군말은 빠졌을 수 있고, 잘못 받아 적은 낱말도 있다. 낱말 하나가 다르다고 발음을 탓하지 않는다.
- 내용에 대해서도 쓴다: 빼먹은 핵심 내용과 되풀이한 말버릇(예: '그러니까', '약간')은 tips에, 대본보다 자연스럽게 바꿔 말한 곳은 edits에 쓴다(대본에 반영하라고 권한다).
- tips에서 대본이나 한 말을 옮길 때는 20자 안쪽으로 짧게 따온다.
- edits는 대본 글을 고칠 점이고 2개까지다. sec는 <대본과한말>에 있는 구간 번호다. from은 그 구간 대본에서 바꿀 부분을 글자 하나 바꾸지 않고 그대로 옮긴 것이고(한 문장 안, 60자 안쪽),
  to는 그 자리에 넣을 새 글이다. why는 왜 바꾸는지 한 줄(40자 안쪽, 예: 연습 때 '내서'라고 말했어요, 한 문장이 길어 숨이 차요)이다. 새 숫자나 사실을 넣지 않는다.
- tips에는 말하는 방법(빠르기, 쉼, 크기, 강조, 톤)과 빼먹은 내용·말버릇을, edits에는 대본 글을 바꿀 점만 쓴다. 같은 내용을 둘 다에 쓰지 않는다.
` : ''}
규칙
- tips는 3개까지 쓴다. sec는 구간 번호이고, 발표 전체에 대한 팁이면 0이다. 읽지 않은 구간에는 팁을 쓰지 않는다.${talk.length ? '' : `
- edits는 빈 배열로 둔다(대본 글을 받지 않았다).`}
- 받은 숫자 밖의 숫자를 지어내지 않는다. 감정이나 성격을 판단하지 않는다. 사투리나 억양은 재지 않으므로 말하지 않는다.
- what에는 숫자로 본 점을, how에는 다음 연습에서 할 행동 하나를 쓴다. 모두 해요체 한국어로 쓴다.
- summary는 맨 위에 크게 보이는 한 줄 총평이다. 30자 안쪽으로, 가장 먼저 할 일 하나나 가장 잘한 점 하나만 말한다(예: 조금 더 천천히 말해 보세요 / 시간도 빠르기도 좋았어요). 숫자와 구간 번호는 tips에 쓴다.${fixed.length ? `
- <지난연습고칠점>에서 '고쳤어요'인 것은 summary의 한 줄로 삼아도 되고, '아직이에요'인 것은 tips에서 먼저 다룬다.` : ''}

답은 아래 형식의 JSON 하나로만 한다. 앞뒤 설명이나 코드 블록 표시는 붙이지 않는다.
{"summary":"...","tips":[{"sec":2,"what":"...","how":"..."}],"edits":[]}`;
  // 읽지 않은 구간(걸린 시간 0)은 번호, 위치, 글자 수, 기대 초만 두고 잰 값은 '-' (0초나 멈춤 0번으로 읽히지 않게)
  const rows = run.secs.map((s, i) => [i + 1, where(i), s.n, n(s.wall), E[i].b ?? `${n(E[i].lo)}~${n(E[i].hi)}`, n(perMin(s)),
    s.st ? n(s.st[1] - s.st[0]) : '-', s.p25 == null ? '-' : s.p25 + s.p1, n(s.run), n(s.off), s.heard ? Math.min(100, Math.round(s.chars / s.heard * 100)) : '-', s.gaps,
    n(s.vol), s.ends ? `${s.fall}/${s.ends}` : '-', ...(flow ? [s.pe ?? '-', LVW[EN[i]] ?? '-'] : [])]
    .map((x, j) => s.wall || [0, 1, 2, 4, 14].includes(j) ? x : '-').join(' | '));
  const keyRows = KS.map(x => [x.s + 1, cr && x.r || '-', x.pre == null ? '-' : x.pre, x.dw == null ? '-' : x.dw.toFixed(1), run.nodb ? '-' : d1(x.db), d1(x.st),
    x.sd == null ? '-' : Math.round(x.sd * 100), KV[x.v]].join(' | '));
  const user = `<발표점검>
모드: ${NAME[run.kind]}
목표: ${goal ? goal + '초' : '없음'}
총 시간: ${n(run.wall)}초
진행: ${finished(run) ? '끝까지 읽음' : run.pct + '%까지 읽고 멈춤'}
평균 빠르기: ${perMin(run) == null ? '-' : `1분에 약 ${perMin(run)}자`}
목소리 분석: ${!run.audio ? '하지 않음(높낮이 폭과 쉼 없음)' : run.audio.off ? `${n(run.audio.at)}초에 꺼짐(그 뒤 높낮이 폭과 쉼 없음)` : '함'}
구간 수: ${k}
강조: ${!run.emph ? '재지 않음(꼭 말할 문장이 없거나 목소리 분석을 하지 않음)' : `꼭 말할 문장이 다른 문장보다 소리 ${sgn(run.emph.db)}dB, 높이 ${sgn(run.emph.st)}반음`}
구간 | 위치 | 글자 수 | 걸린 초 | 기대 초 | 1분에 자 | 높낮이 폭 반음 | 쉼 수 | 쉬지 않고 가장 긴 초 | 대본 밖 초 | 그대로 % | 1.5초 넘는 멈춤 | 목소리 크기 dB | 끝 흐림${flow ? ' | 계획 힘 | 들은 힘' : ''}
${rows.join('\n')}
지난 기록 총 시간: ${!prev ? '없음' : !(finished(run) && finished(prev)) ? '비교 안 함(끝까지 읽지 않은 기록이 있음)' : n(prev.wall) + '초' + (prev.h === run.h ? '' : '(대본이 달라 구간은 비교하지 않음)')}
</발표점검>${KS.length ? `
<꼭말할문장>
구간 | 평가 기준 | 앞 쉼 초 | 머문 시간 배 | 소리 차 dB | 높이 차 반음 | 말한 % | 판정
${keyRows.join('\n')}
</꼭말할문장>` : ''}${cr ? `
<평가기준>
${cr.map((c, i) => `${i + 1}. ${c.name} (${c.kind}${c.kind === '내용' ? ', 다루는 구간: ' + (c.secs == null ? '모름(대본이 바뀜)' : c.secs.length ? c.secs.join(', ') : '없음') : ''})`).join('\n')}
</평가기준>` : ''}${fixed.length ? `
<지난연습고칠점>
${fixed.map(f => `- ${FV[f.v]}: ${f.text}`).join('\n')}
</지난연습고칠점>` : ''}
<규칙으로찾은것>
${tips.length ? tips.map(t => '- ' + (t.text ?? t)).join('\n') : '(없음)'}
</규칙으로찾은것>
${talk.length ? `<대본과한말>\n${talk.join('\n\n')}\n</대본과한말>\n\n위 숫자와 대본, 한 말로 다음 연습에서 해 볼 것과 대본 고칠 점을` : '\n위 숫자로 다음 연습에서 해 볼 것을'} 정해 주세요.`;
  return { system, user, text: system + '\n\n' + user };
}

// AI 답 검사(check.js cleanAiCoach, 저장값도 같은 검사): summary 200자, 팁 3개·고칠 점 2개까지, sec가 0~k 정수가 아니면 0, 빈 팁은 버림.
// walls(구간마다 걸린 시간)를 주면 읽지 않은 구간의 고칠 점은 버린다. 팁도 고칠 점도 없으면 Error
export function cleanCoach(o, k, walls = null) {
  const c = cleanAiCoach(o, k, walls);
  if (!c) throw new Error(Array.isArray(o?.tips) ? '쓸 만한 팁이 없어요.' : NOT_FOUND('코칭 내용을'));
  return c;
}
export const parseCoach = (text, k, walls) => parseJson(text, o => cleanCoach(o, k, walls), '발표 코칭');

// 짧은 답이라 생각은 적게(effort low). 모델은 기본(MODEL)이고 대체 모델도 그대로 쓴다. opts.goal: 지금 목표 초, opts.crit: 평가 기준
export async function coachRun(run, prev, tips, { goal, says, crit, fixed, ...opts } = {}) {
  const p = coachPrompt(run, prev, tips, goal ?? run.target, says, crit, fixed);
  return parseCoach(await callClaude({ ...opts, system: p.system, user: p.user, schema: COACH_SCHEMA, effort: 'low' }), run.secs.length, run.secs.map(s => s.wall));
}

// ---- API 호출 (스트리밍: 질문이 많아도 시간 초과 없이 받고, 받은 만큼 진행을 보여 준다) ----
function errorText(status, err = {}, model = MODEL) {
  const t = err.type || '';
  // 키와 결제는 서비스 쪽 일이라 사용자가 고칠 수 없다. 숫자만 알려 받는다
  if (status === 401 || t === 'authentication_error' || status === 403 || t === 'permission_error') return `AI 서버 설정에 문제가 있어요(${status || t}). 같은 오류가 되풀이되면 이 숫자를 알려 주세요.`;
  // 지출 한도(429나 400)와 크레딧 부족(400)은 기다려도 풀리지 않는다
  if (/usage limit|credit balance/i.test(err.message || '') || status === 402 || t === 'billing_error') return `서비스의 AI 사용량이 다 찼어요(${status || t}). 나중에 다시 해 주세요.`;
  if (status === 404 || t === 'not_found_error') return `AI 서버에서 ${model} 모델을 쓸 수 없어요(404). 같은 오류가 되풀이되면 이 숫자를 알려 주세요.`;
  if (status === 429 || t === 'rate_limit_error') return '요청이 너무 많아요(429). 1분쯤 뒤에 다시 해 주세요.';
  // 너무 긴 글은 413이 아니라 400 'prompt is too long'으로 온다
  if (status === 413 || t === 'request_too_large' || /too long|too many tokens|maximum context/i.test(err.message || '')) return `대본이 너무 길어서 보내지 못했어요(${status || t}). 문단을 나눠 고르거나 대본을 줄여 주세요.`;
  if (status >= 500 || t === 'overloaded_error' || t === 'api_error') return `AI 서버가 바빠요(${status || t}). 잠시 뒤 다시 해 주세요.`;
  console.warn('AI 오류', status, err);  // 영어 원문은 화면에 내지 않고 콘솔에만 남긴다
  return `AI가 요청을 처리하지 못했어요(${status || t || '?'}). 같은 오류가 되풀이되면 이 숫자를 알려 주세요.`;
}

// 반환: 모델이 쓴 글(text 블록만). 앞에 thinking 블록이 와도 건너뛴다.
// onProgress({ chars, questions, text }): text는 지금까지 받은 글 전체 (대본 미리보기에 바로 보여 준다)
export async function callClaude(o) {
  const { system, user, schema, signal, onProgress, onCite, onFound, onSearch, tools, model = MODEL, effort = EFFORT, fallback = true } = o;
  const body = {
    model,
    max_tokens: 64000,
    stream: true,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort, ...(schema && { format: { type: 'json_schema', schema } }) },
    ...(tools && { tools }),
  };
  // 안전 분류기가 잘못 거절하면 서버가 다른 모델로 다시 돌린다. 키·버전·베타 헤더는 중계(worker/)가 붙인다
  if (fallback) body.fallbacks = 'default';

  let res;
  try { res = await globalThis.fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error('AI 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 잠시 뒤 다시 해 주세요.'); }
  if (!res.ok) {
    let err = {};
    try { err = (await res.json()).error || {}; } catch {}
    // 조직에서 대체 모델 베타를 못 쓰면 그것만 빼고 한 번 더 (중계는 Anthropic 오류를 그대로 돌려준다)
    if (fallback && res.status === 400 && /anthropic-beta|fallbacks/.test(err.message || ''))
      return callClaude({ ...o, fallback: false });
    throw new Error(errorText(res.status, err, model));
  }

  let buf = '', text = '', stop = null, done = false, streamErr = null;
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { value, done: end } = await reader.read();
      signal?.throwIfAborted();
      if (end) break;
      buf += value.replace(/\r/g, '');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const data = buf.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
        buf = buf.slice(i + 2);
        if (!data) continue;
        const ev = JSON.parse(data);
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
          text += ev.delta.text;
          onProgress?.({ chars: text.length, questions: (text.match(/"q"\s*:/g) || []).length, text });
        } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'citations_delta') onCite?.(ev.delta.citation);
        else if (ev.type === 'content_block_start' && ev.content_block?.type === 'thinking') onProgress?.({ chars: 0, questions: 0 });
        else if (ev.type === 'content_block_start') {  // 웹 검색(server_tool_use), 검색 결과, 인용이 붙은 글
          const b = ev.content_block || {};
          if (b.type === 'server_tool_use' && b.name === 'web_search') onSearch?.();
          else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(r => onFound?.(r));
          else if (b.type === 'text') (b.citations || []).forEach(c => onCite?.(c));
        }
        else if (ev.type === 'message_delta') stop = ev.delta?.stop_reason ?? stop;
        else if (ev.type === 'message_stop') done = true;
        else if (ev.type === 'error') streamErr = ev.error || {};
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('답을 받다가 연결이 끊겼어요. 다시 해 주세요.');
  }
  if (streamErr) throw new Error(errorText(0, streamErr, model));
  if (stop === 'refusal') throw new Error('AI가 이 요청을 거절했어요. 대본 내용을 확인한 뒤 다시 해 보세요.');
  if (stop === 'max_tokens') throw new Error('답이 너무 길어서 잘렸어요. 대본을 나누거나 요청을 줄여서 다시 해 주세요.');
  if (!done) throw new Error('답을 받다가 연결이 끊겼어요. 다시 해 주세요.');
  return text;
}

// node claude.js 로 실행하면 확인 (중계 없이 fetch를 흉내 낸다)
if (import.meta.main ?? (typeof process === 'object' && process.argv[1]?.endsWith('claude.js'))) {
  const assert = (await import('node:assert')).default;

  const p = qaPrompt({ topic: '라이브스크립트', audience: '대학생', n: 7, script: '안녕하세요.' });
  assert.ok(p.system.includes('7개') && p.system.includes('6~8개') && p.system.includes('check를 true') && p.system.includes('"version":1'));
  assert.ok(p.user.includes('<대본>\n안녕하세요.\n</대본>') && p.text.startsWith(p.system));
  assert.ok(!JSON.stringify(PACK_SCHEMA).match(/maxItems|minItems|minLength|maxLength/), '구조화 출력이 받지 않는 제약은 넣지 않는다');
  assert.ok(p.user.includes('주제: 라이브스크립트') && !p.user.includes('<슬라이드>') && p.system.includes('0으로 둔다(슬라이드 자료가 없다)') && p.system.includes("'한계·위험'"), '분류와 슬라이드');
  const pq = qaPrompt({ n: 5, script: '안녕하세요.', outline: '도입: 문제\n\n해결: 방법', refs: '설문 30명', rubric: ['근거가 있나'], have: ['무료인가요?'] });
  assert.ok(pq.user.includes('주제: (적지 않음. 대본에서 짐작한다)') && pq.user.includes('<슬라이드>\n1. 도입: 문제\n2. 해결: 방법\n</슬라이드>') && pq.user.includes('<참고자료>\n설문 30명')
    && pq.user.includes('<평가기준>\n1. 근거가 있나') && pq.user.includes('<이미있는질문>\n- 무료인가요?') && pq.system.includes('<슬라이드>의 번호') && pq.system.includes('같거나 거의 같은 질문은 만들지 않는다'), '자료·평가 기준·있는 질문');

  const good = { version: 1, questions: [{ id: 'q01', q: '아이폰에서도 되나요?', alts: ['사파리에서 돼요'], answer: ['네.'], source: '', check: false }] };
  assert.equal(parsePack('네, 여기 있습니다.\n```json\n' + JSON.stringify(good) + '\n```').questions[0].q, '아이폰에서도 되나요?', '코드 블록이 붙어도');
  assert.equal(parsePack(JSON.stringify(good.questions)).questions.length, 1, '배열만 붙여넣어도');
  assert.throws(() => parsePack('{"questions": [ {"q": "잘린'), /JSON/);
  assert.throws(() => parsePack('{"foo": 1}'), /질문을 찾지/);
  assert.equal(parsePack('```json\n' + JSON.stringify(good) + '\n```\n참고: {끝} [1]').questions.length, 1, '코드 블록 뒤 설명에 }와 ]가 있어도');

  // SSE 응답을 7바이트씩 잘라서 보낸다 (한글이 중간에 잘려도 되는지)
  const sse = events => events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  const stream = s => { const b = new TextEncoder().encode(s); let i = 0; return new ReadableStream({ pull(c) { if (i >= b.length) return c.close(); c.enqueue(b.slice(i, i += 7)); } }); };
  const reply = (text, stop = 'end_turn', end = true) => sse([
    { type: 'message_start', message: { id: 'm', content: [] } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'x' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'ping' },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    ...(text.match(/.{1,5}/gs) || []).map(t => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } })),
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 9 } },
    ...(end ? [{ type: 'message_stop' }] : []),
  ]);
  const calls = [];
  const mock = (...answers) => { calls.length = 0; globalThis.fetch = async (url, init) => { calls.push({ url, init }); const a = answers.shift(); if (a instanceof Error) throw a; return a(); }; };
  const ok = (text, stop, end) => () => new Response(stream(reply(text, stop, end)), { status: 200 });
  const fail = (status, type, message) => () => new Response(JSON.stringify({ type: 'error', error: { type, message } }), { status });
  const info = { topic: '', audience: '', n: 1, script: '대본' };

  mock(ok(JSON.stringify(good)));
  const seen = [];
  const pack = await generatePack(info, { onProgress: x => seen.push(x) });
  assert.equal(pack.questions[0].alts[0], '사파리에서 돼요');
  assert.equal(seen.at(-1).questions, 1, '진행 표시');
  const { url, init } = calls[0], body = JSON.parse(init.body);
  assert.equal(url, API); assert.ok(url.endsWith('.workers.dev/v1/messages'), '중계로 보낸다');
  assert.deepEqual(init.headers, { 'content-type': 'application/json' }, '브라우저는 키를 보내지 않는다');
  assert.equal(body.model, 'claude-opus-5-5'); assert.equal(body.stream, true); assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.effort, 'medium');
  assert.deepEqual(body.output_config.format, { type: 'json_schema', schema: PACK_SCHEMA });
  assert.equal(body.thinking, undefined, 'Opus 5.5는 thinking을 끌 수 없으니 보내지 않는다');

  const err = async (re, ...answers) => { mock(...answers); await assert.rejects(generatePack(info, {}), re); };
  await err(/설정에 문제가 있어요\(401\)/, fail(401, 'authentication_error', 'invalid x-api-key'));
  await err(/설정에 문제가 있어요\(403\)/, fail(403, 'permission_error', 'origin not allowed'));
  await err(/너무 많아요\(429\)/, fail(429, 'rate_limit_error', 'slow down'));
  await err(/사용량이 다 찼어요\(429\)/, fail(429, 'rate_limit_error', 'You have reached your API usage limits: please try again later.'));
  await err(/사용량이 다 찼어요\(400\)/, fail(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'));
  await err(/쓸 수 없어요\(404\)/, fail(404, 'not_found_error', 'model: claude-opus-5-5'));
  await err(/사용량이 다 찼어요\(402\)/, fail(402, 'billing_error', 'billing'));
  await err(/바빠요\(529\)/, fail(529, 'overloaded_error', 'Overloaded'));
  await err(/너무 길어서/, fail(400, 'invalid_request_error', 'prompt is too long: 250000 tokens > 200000 maximum'));
  await err(/처리하지 못했어요\(400\)/, fail(400, 'invalid_request_error', 'something odd'));
  await err(/인터넷 연결/, new TypeError('Failed to fetch'));
  await err(/거절했어요/, ok('', 'refusal'));
  await err(/잘렸어요/, ok('{"version":1,"questions":[{"id":"q01","q":"잘', 'max_tokens'));
  await err(/연결이 끊겼어요/, ok(JSON.stringify(good), 'end_turn', false));
  await err(/바빠요\(overloaded_error\)/, () => new Response(stream(sse([{ type: 'message_start', message: {} }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]))));

  // 대체 모델 베타를 못 쓰는 조직이면 빼고 다시
  mock(fail(400, 'invalid_request_error', 'Unexpected value(s) `server-side-fallback-2026-07-01` for the `anthropic-beta` header.'), ok(JSON.stringify(good)));
  assert.equal((await generatePack(info, {})).questions.length, 1);
  assert.equal(calls.length, 2); assert.equal(calls[1].init.headers['anthropic-beta'], undefined); assert.equal(JSON.parse(calls[1].init.body).fallbacks, undefined);

  const ctl = new AbortController(); ctl.abort();
  globalThis.fetch = async (u, init) => { init.signal.throwIfAborted(); };
  await assert.rejects(generatePack(info, { signal: ctl.signal }), { name: 'AbortError' });

  // 대본 쓰기: 슬라이드마다 글자 수, 규칙
  const sp = scriptPrompt({ topic: '출석 앱', audience: '교수님', goal: '시간 절약', tone: '해요체', outline: '도입\n\n문제\n해결', refs: '', minutes: 3, chars: 900 });
  assert.ok(sp.system.includes('해요체로') && sp.system.includes('[확인 필요]') && sp.system.includes('빈 줄') && sp.system.includes('약 900자'));
  assert.ok(sp.user.includes('1. 도입 (약 300자)\n2. 문제 (약 300자)\n3. 해결 (약 300자)') && sp.user.includes('약 3분 (전체 약 900자)'));
  assert.ok(scriptPrompt({}).system.includes('합니다체로') && scriptPrompt({}).system.includes('내용에 맞게'), '목표가 없으면 길이는 자유');
  const ep = editPrompt({ script: '가.\n\n나.', part: '나.', instr: '30초 줄이기', rate: 5, chars: 400 });
  assert.ok(ep.user.includes('<고칠부분>\n나.\n</고칠부분>') && ep.user.includes('예상 1분 20초') && ep.system.includes('그 부분만 답한다') && ep.system.includes('초당 약 5자'));
  assert.ok(editPrompt({ script: '가', instr: 'x', rate: 4.83, chars: 2 }).system.includes('대본 전체를 답한다'));

  // 대본 스트리밍: 받은 글이 진행 표시로 온다
  mock(ok('안녕하세요.\n\n반갑습니다.'));
  const texts = [];
  assert.equal(await callClaude({ system: sp.system, user: sp.user, onProgress: x => x.text && texts.push(x.text) }), '안녕하세요.\n\n반갑습니다.');
  assert.ok(texts.length > 2 && texts.at(-1) === '안녕하세요.\n\n반갑습니다.' && texts[0].length < texts.at(-1).length, '받는 대로 보여 주기');
  assert.equal(JSON.parse(calls[0].init.body).output_config.format, undefined, '대본은 글 그대로 받는다');

  // 발표 준비
  const PS = [['도입입니다.', '예시를 듭니다.', '그래서 이 앱을 만들었습니다.', '여담입니다.'], ['한 문장 문단.'], ['앞 문단 끝.', '덧붙임.'], ['이처럼 끝납니다.']];
  const pp = prepPrompt(PS.map(p => p.map(t => ({ t, kw: t === '도입입니다.' ? ['도입', '에이아이'] : [] }))));
  assert.ok(pp.user.includes('[문단 1]\n1. 도입입니다.\n   키워드: 도입, 에이아이\n2. 예시를 듭니다.') && pp.user.includes('문단 4개'));
  assert.ok(pp.system.includes("'그래서'") && pp.system.includes('새 문장은 쓰지 않고'));
  assert.ok(!JSON.stringify([PREP_SCHEMA, ALT_SCHEMA]).match(/maxItems|minItems|minLength|maxLength|minimum|maximum/));
  const prep = cleanPrep({ paras: [
    { p: 1, imp: 3, keep: [1], drop: [1, 2, 4, 9, 0, 2.5] },
    { p: 2, imp: 7, keep: [], drop: [1] },
    { p: 3, imp: 1, keep: [], drop: [1, 2] },
  ], kw: [{ k: '도입', v: ['인트로', ' 인트로 ', '도입', '', 3, '아주아주아주아주아주아주아주긴다른말입니다'] }, { k: '에이아이', v: [] }, null] }, PS);
  const nf = { title: '', role: '', tone: '', e: null };  // 흐름이 없는 옛 답
  assert.deepEqual(prep.paras[0], { imp: 3, keep: [0], drop: [3], ...nf }, 'keep은 빼지 않고, 다음 문장이 그래서로 시작하면 앞 문장(2)도 안 뺀다, 범위 밖 번호는 버림');
  assert.deepEqual(prep.paras[1], { imp: 2, keep: [0], drop: [], ...nf }, '이상한 중요도는 2, 한 문장 문단은 남김');
  assert.deepEqual(prep.paras[2], { imp: 1, keep: [1], drop: [0], ...nf }, '다음 문단 첫 문장(이처럼)이 가리키는 끝 문장은 안 뺀다, keep이 비면 빼지 않는 문장 하나');
  assert.deepEqual(prep.paras[3], { imp: 2, keep: [0], drop: [], ...nf }, '빠진 문단은 기본값');
  assert.deepEqual([prep.keys, prep.crit, prep.rub], [[], [], []], '흐름·핵심 문장·평가 기준이 없는 답도 받는다');
  // 흐름, 핵심 문장, 평가 기준
  const RUB = ['문제를 분명히 말했나', '근거가 구체적인가', '목소리와 속도'];
  assert.deepEqual(rubOf(' 1. 문제를 분명히 말했나\n\n- 근거가 구체적인가 \n3) 목소리와  속도\n' + '가'.repeat(80)), [...RUB, '가'.repeat(60)], '번호·기호를 떼고 빈 줄은 뺀다');
  assert.equal(rubOf(Array(15).fill('기준').join('\n')).length, 10);
  const fp = cleanPrep({ paras: [{ p: 1, imp: 1, keep: [1], drop: [2, 4], title: ' 인사 및  제품 소개 ', role: ' 도입 ', tone: '밝게 인사하듯 '.repeat(5), e: 3 }, { p: 2, imp: 2, keep: [1], drop: [], role: '근거', tone: '진지하게', e: 7 }],
    keys: [{ p: 1, s: 4, why: '결론', r: 2 }, { p: 1, s: 1, why: '같은 문단 둘째', r: 1 }, { p: 9, s: 1, why: '없는 문단', r: 1 }, { p: 2, s: 1, why: '왜 '.repeat(30), r: 7 }],
    crit: [{ r: 2, kind: '내용', ps: [2, 2, 1, 9], at: 2, how: '근거 문장을 더해 주세요' }, { r: 1, kind: '내용', ps: [], at: 1, how: '문제 문장을 더해 주세요' }, { r: 3, kind: '전달', ps: [1], at: 1, how: '천천히' }],
    kw: [] }, PS.slice(0, 2), RUB);
  assert.deepEqual(fp.paras[0], { imp: 1, keep: [0, 3], drop: [], title: '인사 및 제품 소개', role: '도입', tone: '밝게 인사하듯 밝게 인사하듯 밝게 인', e: 3 }, '핵심 문장(4)은 keep에 넣고 drop에서 뺀다(2는 다음 문장이 그래서), 톤 20자');
  assert.equal(fp.paras[1].e, null, '이상한 힘은 null');
  assert.deepEqual(fp.keys, [{ p: 0, s: 3, why: '결론', r: 2 }, { p: 1, s: 0, why: '왜 '.repeat(20).trim(), r: 0 }], '한 문단에 하나, 없는 문단·기준은 버림, 까닭 40자');
  assert.deepEqual(fp.crit, [{ kind: '내용', ps: [], at: 0, how: '문제 문장을 더해 주세요' }, { kind: '내용', ps: [0, 1], at: 1, how: '근거 문장을 더해 주세요' }, { kind: '전달', ps: [], at: -1, how: '' }], '번호로 맞추고 전달 기준은 문단·고칠 점 없음');
  assert.deepEqual(fp.rub, RUB);
  const fpp = prepPrompt(PS.map(p => p.map((t, j) => ({ t, kw: [], m: j === 0 }))), RUB);
  assert.ok(fpp.user.startsWith('<평가기준>\n1. 문제를 분명히 말했나\n2. 근거가 구체적인가\n3. 목소리와 속도\n</평가기준>\n<대본>\n[문단 1]\n1. ★도입입니다.'), '평가 기준과 꼭 말할 문장 표시');
  assert.ok(pp.user.startsWith('<평가기준>\n(없음)\n</평가기준>') && fpp.system.includes('"crit"') && fpp.system.includes('e: 1 차분하게'));
  assert.deepEqual(prep.kw, { 도입: ['인트로'] }, '다른 말 다듬기');
  assert.deepEqual(Object.keys(cleanPrep({ paras: [], kw: [{ k: 'constructor', v: ['생성자'] }, { k: 'toString', v: ['글자로'] }] }, []).kw), ['constructor', 'toString'], 'Object 속성 이름도 키워드로 쓴다');
  const many = Array.from({ length: 900 }, (_, i) => ({ k: '키' + i, v: i % 3 ? [] : ['말' + i] }));
  assert.equal(Object.keys(cleanPrep({ paras: [], kw: many }, []).kw).length, 300, '빈 항목은 600개 한도에 세지 않는다');
  assert.equal(parsePrep('네.\n```json\n{"paras":[{"p":1,"imp":1,"keep":[1],"drop":[]}],"kw":[]}\n```', [['가.']]).paras[0].imp, 1, '붙여넣은 JSON');
  assert.throws(() => parsePrep('{"questions":[]}', [['가.']]), /문단별 결과를/);

  // 다른 말: Haiku, 대체 모델 없이, 숫자·영문은 그대로
  assert.deepEqual(cleanAlts({ alts: ['지렛대를', '지렛대를', ' 활용을 ', '레버리지를', '', 5] }, '레버리지를'), ['지렛대를', '활용을']);
  assert.deepEqual(cleanAlts({ alts: ['2026년에 인공지능을', '2026년에 AI를 써서', '올해 AI를'] }, '2026년에 AI를'), ['2026년에 AI를 써서'], '숫자와 영문이 빠진 대안은 버림');
  assert.throws(() => cleanAlts({ alts: ['레버리지를'] }, '레버리지를'), /찾지 못했어요/);
  const ap = altPrompt({ phrase: '레버리지를', sentence: '이 레버리지를 쓰면' });
  assert.ok(ap.user === '<문장>이 레버리지를 쓰면</문장>\n<고른말>레버리지를</고른말>' && ap.system.includes('조사와 어미까지') && ap.system.includes('고유명사'));
  mock(ok(JSON.stringify({ alts: ['지렛대를', '활용을', '힘을'] })));
  assert.deepEqual(await suggestAlts({ phrase: '레버리지를', sentence: '이 레버리지를 쓰면' }, {}), ['지렛대를', '활용을', '힘을']);
  const ab = JSON.parse(calls[0].init.body);
  assert.equal(ab.model, 'claude-haiku-5-5'); assert.equal(ab.output_config.effort, 'low');
  assert.deepEqual(ab.output_config.format, { type: 'json_schema', schema: ALT_SCHEMA });
  assert.equal(ab.fallbacks, undefined, 'Haiku 5.5는 서버 대체 모델이 없다'); assert.equal(calls[0].init.headers['anthropic-beta'], undefined);
  await (async () => { mock(fail(404, 'not_found_error', 'model')); await assert.rejects(suggestAlts({ phrase: '가', sentence: '가' }, {}), /claude-haiku-5-5 모델/); })();

  // 애드리브 정리: 애드리브와 앞뒤 문장만 보낸다
  const AD = [{ prev: '오늘은 라이브스크립트를 소개하겠습니다.', text: '제가 작년에 발표하다가 대본을 놓쳤거든요', next: '발표할 때 대본을 놓치지 않게 도와줍니다.', raw: '음 제가', cur: 9 },
    { prev: '', text: '안녕하세요 반갑습니다 화면 잘 보이시나요', next: '' }];
  const adp = adlibPrompt(AD);
  assert.ok(adp.user.includes('<애드리브 1>\n앞 문장: 오늘은 라이브스크립트를 소개하겠습니다.\n들은 말: 제가 작년에 발표하다가 대본을 놓쳤거든요\n뒤 문장: 발표할 때 대본을 놓치지 않게 도와줍니다.\n</애드리브 1>'));
  assert.ok(adp.user.includes('앞 문장: (발표 처음)') && adp.user.includes('애드리브 2개') && !adp.user.includes('음 제가'), '군말 뺀 글만');
  assert.ok(adp.system.includes('합니다체나 해요체') && adp.system.includes('지어내지 않는다') && adp.system.includes('"items"'));
  assert.ok(!JSON.stringify(ADLIB_SCHEMA).match(/maxItems|minItems|minLength|maxLength|minimum|maximum/));
  const adr = cleanAdlib({ items: [
    { n: 2, title: '인사', points: ['인사했다'], worth: false, add: ['안녕하세요.'] },
    { n: 1, title: '작년 경험', points: ['작년에 대본을 놓쳤다'], worth: true, add: ['저도 작년에 발표하다가 대본을 놓친 적이 있습니다.'] },
    { n: 7, title: '없는 번호' },
  ] }, 2);
  assert.deepEqual(adr, [{ title: '작년 경험', points: ['작년에 대본을 놓쳤다'], worth: true, add: ['저도 작년에 발표하다가 대본을 놓친 적이 있습니다.'] },
    { title: '인사', points: ['인사했다'], worth: false, add: [] }], '번호로 맞추고, 넣지 않을 것의 문장은 버린다');
  assert.deepEqual(cleanAdlib([{ title: '첫째', points: [], worth: false, add: [] }, 'x'], 3), [{ title: '첫째', points: [], worth: false, add: [] }, null, null], '배열만, 번호 없으면 차례로, 빠진 것은 null');
  assert.deepEqual(cleanAdlib({ items: [{ n: 5, title: '없는 번호' }, { n: 1, title: '첫째' }] }, 2), [{ title: '첫째', points: [], worth: false, add: [] }, null], '번호가 있는데 다르면 차례로 쓰지 않는다');
  assert.throws(() => cleanAdlib({ items: [{ n: 1, title: 3 }] }, 1), /정리한 내용이 없어요/);
  assert.throws(() => parseAdlib('{"paras":[]}', 1), /애드리브 정리를 찾지/);
  assert.equal(parseAdlib('네.\n```json\n{"items":[{"n":1,"title":"제목","points":["점"],"worth":true,"add":["문장."]}]}\n```', 1)[0].add[0], '문장.', '붙여넣은 JSON');
  mock(ok(JSON.stringify({ items: [{ n: 1, title: '작년 경험', points: ['점'], worth: true, add: ['문장.'] }, { n: 2, title: '인사', points: [], worth: false, add: [] }] })));
  assert.equal((await summarizeAdlib(AD, {}))[1].title, '인사');
  const adb = JSON.parse(calls[0].init.body);
  assert.equal(adb.model, 'claude-opus-5-5'); assert.equal(adb.output_config.effort, 'low'); assert.equal(adb.fallbacks, 'default');
  assert.deepEqual(adb.output_config.format, { type: 'json_schema', schema: ADLIB_SCHEMA });
  assert.equal(adb.messages[0].content, adp.user, '보내는 글은 프롬프트의 user와 같다');

  // 발표 점검 코칭: 예시 대본으로 잰 기록을 보내도 대본 글은 한 조각도 들어가지 않는다
  const { readFileSync } = await import('node:fs');
  (await import('node:vm')).runInThisContext(readFileSync(new URL('./match.js', import.meta.url), 'utf8'));
  const { units } = await import('./shrink.js?v=32');
  const { readScript: readEx } = await import('./lib.js?v=32');
  const { buildRun, newAcc, tips: ruleTips } = await import('./check.js?v=32');
  const ex = readEx(readFileSync(new URL('./sample.livescript.json', import.meta.url), 'utf8'), 'sample.livescript.json');
  const SU = units(ex.text, [], t => norm(t).length), acc = newAcc(SU.length);
  acc.forEach((a, i) => Object.assign(a, { wall: 25 + 4 * i, talk: 23 + 3 * i, off: i === 2 ? 18 : 0, chars: SU[i].len[0] - 5, heard: SU[i].len[0] + 2 * i, anch: i % 3, gaps: i % 2 }));
  const aud = SU.map((_, i) => ({ st: [10 + i, 13 + 2 * i], p25: i, p1: i % 2, run: 6 + 2 * i }));
  const secInfo = SU.map(u => ({ w: ex.text.slice(u.s[0].a, u.s[0].a + 20), n: u.len[0], lv: 0 }));
  const cr = buildRun({ t0: 1760245500000, kind: 'practice', h: 'h1', target: 180, r0: 4.9, el: 260, pct: 100, lv: null, audio: { off: null, at: null }, acc, info: secInfo, aud, rd: [0, 1], ad: [0, 0, 2], cues: [['fast', 61]] });
  const prev = { ...cr, t0: 1, wall: 250 }, ct = ruleTips(cr, 180);
  assert.ok(ct.length >= 2 && cr.secs[0].w, '규칙 팁과 구간 첫 글이 있는 기록');
  const cp = coachPrompt(cr, prev, ct);
  assert.equal(cp.text, cp.system + '\n\n' + cp.user);
  const sn = norm(ex.text), pn = norm(cp.text);
  assert.ok(sn.length >= 1200, `예시 대본 ${sn.length}자`);
  for (let i = 0; i + 8 <= sn.length; i++) assert.ok(!pn.includes(sn.slice(i, i + 8)), `대본 글이 프롬프트에 들어감: ${sn.slice(i, i + 8)}`);
  assert.ok(cp.user.includes('목표: 180초') && cp.user.includes('구간 수: 8') && cp.user.includes('\n1 | 처음 | ') && cp.user.includes('\n8 | 끝 | ') && cp.user.includes('지난 기록 총 시간: 250초'));
  assert.ok(ct.every(t => cp.user.includes('- ' + t.text)), '규칙으로 찾은 것');
  assert.ok(cp.system.includes('감정은 재지 않는다') && cp.system.includes('±15%') && cp.system.includes('4.8~5.1') && cp.system.includes('5.7~6.0') && cp.system.includes('해요체') && cp.system.includes('"tips"'));
  assert.ok(!/undefined|NaN|null/.test(cp.text));
  assert.ok(coachPrompt({ ...cr, audio: null, secs: cr.secs.map(s => ({ ...s, st: null, p25: null, p1: null, run: null })) }, null, [], 0).user.includes('목표: 없음'), '목표와 분석이 없어도');
  // 중간에 멈춘 기록: 진행을 알리고, 읽지 않은 구간은 잰 값을 '-'로, 총 시간은 비교하지 않는다
  const part = { ...cr, pct: 26, secs: cr.secs.map((s, i) => i < 2 ? s : { ...s, wall: 0, talk: 0, off: 0, chars: 0, heard: 0, anch: 0, gaps: 0, st: null, p25: null, p1: null, run: null }) };
  const pu = coachPrompt(part, prev, [], 180).user;
  assert.ok(pu.includes('진행: 26%까지 읽고 멈춤') && pu.includes('지난 기록 총 시간: 비교 안 함') && cp.user.includes('진행: 끝까지 읽음'), '진행');
  assert.match(pu, /\n3 \| 처음 \| \d+ \| - \| \d+ \| - \| - \| - \| - \| - \| - \| - \| - \| -\n/, '읽지 않은 구간');
  // 목소리 크기·끝 흐림·강조
  assert.ok(cp.user.includes('강조: 재지 않음') && cp.user.includes('| 목소리 크기 dB | 끝 흐림\n') && cp.system.includes('웅얼거림을 대신 보는 값') && cp.system.includes('사투리나 억양은 재지 않으므로'));
  const vc = { ...cr, emph: { db: 3.4, st: -0.5, n: 80 }, secs: cr.secs.map((x, i) => ({ ...x, vol: 40 - i, ends: 3, fall: i % 2 })) };
  const vu = coachPrompt(vc, null, [], 180).user;
  assert.ok(vu.includes('강조: 꼭 말할 문장이 다른 문장보다 소리 +3.4dB, 높이 -0.5반음') && / \| 40 \| 0\/3\n2 \| /.test(vu) && / \| 39 \| 1\/3\n/.test(vu), vu.slice(-400));
  assert.ok(cp.system.includes('읽지 않은 구간에는 팁을 쓰지 않는다'));
  assert.ok(!JSON.stringify(COACH_SCHEMA).match(/maxItems|minItems|minLength|maxLength|minimum|maximum/));
  assert.ok(cp.system.includes('edits는 빈 배열로 둔다') && !cp.user.includes('<꼭말할문장>') && !cp.user.includes('<평가기준>') && !cp.user.includes('계획 힘'), '말 기록·흐름이 없으면 고칠 점도 표도 없다');
  const coach = { summary: '시간은 맞췄어요.', tips: [{ sec: 3, what: '3번 구간이 빨랐어요.', how: '문장 끝에서 한 박자 쉬어 보세요.' }] };
  assert.deepEqual(parseCoach('네, 코칭 결과입니다.\n```json\n' + JSON.stringify(coach) + '\n```\n도움이 되길 바랍니다.', 8), coach, '코드 블록과 앞뒤 설명이 붙어도');
  const five = cleanCoach({ summary: '가'.repeat(300), tips: Array.from({ length: 5 }, (_, i) => ({ sec: i ? 99 : 2, what: ' 무엇 ' + i, how: '어떻게'.repeat(200) })) }, 8);
  assert.deepEqual([five.tips.length, five.tips[0].sec, five.tips[1].sec, five.tips[0].what, five.tips[0].how.length, five.summary.length], [3, 2, 0, '무엇 0', 300, 200], '팁 3개, sec 99 → 0, 300자, summary 200자');
  assert.deepEqual(cleanCoach({ summary: '', tips: [{ sec: 1.5, what: '가', how: '나' }, { sec: 1, what: '', how: '나' }] }, 8).tips, [{ sec: 0, what: '가', how: '나' }], '빈 팁은 버림');
  assert.throws(() => cleanCoach({ summary: '요약', tips: [{ sec: 1, what: ' ', how: '' }] }, 8), /팁이 없어요/, '빈 팁만');
  assert.throws(() => parseCoach('{"summary":"x"}', 8), /코칭 내용을/);
  assert.throws(() => parseCoach('{"summary": "잘', 8), /JSON/);
  mock(ok(JSON.stringify(coach)));
  assert.deepEqual(await coachRun(cr, prev, ct, { goal: 240 }), coach);
  const cb = JSON.parse(calls[0].init.body);
  assert.deepEqual(cb.output_config.format, { type: 'json_schema', schema: COACH_SCHEMA });
  assert.equal(cb.output_config.effort, 'low'); assert.equal(cb.model, 'claude-opus-5-5'); assert.equal(cb.goal, undefined);
  assert.equal(cb.messages[0].content, coachPrompt(cr, prev, ct, 240).user, '보내는 글은 프롬프트의 user와 같다');

  // 내용 코칭: 연습 기록(says)을 주면 읽은 구간의 대본과 들은 말을 보낸다. 읽지 않은 구간의 대본은 보내지 않는다
  const secText = SU.map(u => ex.text.slice(u.s[0].a, u.s.at(-1).b));
  const says = { secs: secText.map((s, i) => ({ s, x: i === 1 ? '' : '그러니까 ' + s.slice(0, 30) })) };
  const tp = coachPrompt(cr, prev, ct, 180, says);
  assert.ok(tp.system.includes('구간마다 잰 숫자와 대본, 음성 인식이 받아 적은 말을 보낸다') && tp.system.includes('내용에 대해') && !tp.system.includes('대본 글과 목소리는 받지 않는다'));
  assert.ok(tp.user.includes(`<대본과한말>\n1번 구간\n대본: ${secText[0]}\n한 말: 그러니까 `) && tp.user.includes('2번 구간\n대본: ') && tp.user.includes('한 말: (받아 적은 말 없음)'));
  const head = cp.user.slice(0, cp.user.indexOf('</규칙으로찾은것>'));
  assert.ok(head.length > 100 && tp.user.startsWith(head), '숫자 부분은 그대로');
  assert.ok(tp.user.endsWith('</대본과한말>\n\n위 숫자와 대본, 한 말로 다음 연습에서 해 볼 것과 대본 고칠 점을 정해 주세요.'));
  const pt = coachPrompt(part, prev, [], 180, says).user;
  assert.ok(pt.includes(secText[1]) && !secText.slice(2).some(s => pt.includes(s)), '읽지 않은 구간(3번부터)의 대본은 보내지 않는다');
  assert.equal(coachPrompt(cr, prev, ct, 180, { secs: [] }).text, cp.text, '들은 말이 없으면 숫자만');
  assert.ok(tp.system.includes('글자 하나 바꾸지 않고 그대로 옮긴 것') && !tp.system.includes('지난연습고칠점'), '고칠 점은 from·to·why');
  const fx = coachPrompt(cr, prev, ct, 180, says, null, [{ text: '1번 구간이 빨랐어요.', v: 'done' }, { text: '2번 구간 목소리가 작아졌어요.', v: 'still' }]);
  assert.ok(fx.user.includes('<지난연습고칠점>\n- 고쳤어요: 1번 구간이 빨랐어요.\n- 아직이에요: 2번 구간 목소리가 작아졌어요.\n</지난연습고칠점>') && fx.system.includes("'고쳤어요'인 것은 summary의 한 줄로"), '지난 연습 고칠 점');
  assert.ok(!/undefined|NaN|null/.test(tp.text));
  mock(ok(JSON.stringify(coach)));
  await coachRun(cr, prev, ct, { goal: 180, says });
  assert.equal(JSON.parse(calls[0].init.body).messages[0].content, tp.user, '코칭 요청에 대본과 한 말이 들어간다');
  assert.ok(tp.system.includes('edits는 대본 글을 고칠 점') && tp.system.includes('같은 내용을 둘 다에 쓰지 않는다') && tp.user.endsWith('해 볼 것과 대본 고칠 점을 정해 주세요.'));
  // 흐름·꼭 말할 문장·평가 기준: 구간 번호와 숫자, 발표자가 적은 평가 기준만. 대본 글은 여전히 없다
  const fr = { ...cr, pzm: 0.4, secs: cr.secs.map((x, i) => ({ ...x, rv: i === 2 ? -34 : -30, pm: i === 2 ? 18 : 20, pe: i === 2 ? 3 : 2 })),
    keys: [{ sid: 3, s: 2, w: ex.text.slice(0, 20), db: 0.4, st: -0.2, n: 80, pre: 0.3, dw: 1, sd: 1, r: 1 }, { sid: 9, s: 5, w: '', db: 3, st: 2, n: 80, pre: 0.9, dw: 1.3, sd: 0.2, r: 0 }] };
  const crit = [{ name: '근거가 구체적인가', kind: '내용', secs: [3, 4] }, { name: '목소리와 속도', kind: '전달', secs: [] }];
  const fu = coachPrompt(fr, null, [], 180, null, crit);
  assert.ok(fu.user.includes('| 끝 흐림 | 계획 힘 | 들은 힘\n') && / \| 3 \| 차분\n4 \| /.test(fu.user), '계획 힘과 들은 힘');
  assert.ok(fu.user.includes('<꼭말할문장>\n구간 | 평가 기준 | 앞 쉼 초 | 머문 시간 배 | 소리 차 dB | 높이 차 반음 | 말한 % | 판정\n3 | 1 | 0.3 | 1.0 | +0.4 | -0.2 | 100 | 단서 1개 이하\n6 | - | 0.9 | 1.3 | +3 | +2 | 20 | 빼먹은 듯\n</꼭말할문장>'));
  assert.ok(fu.user.includes('<평가기준>\n1. 근거가 구체적인가 (내용, 다루는 구간: 3, 4)\n2. 목소리와 속도 (전달)\n</평가기준>'));
  assert.ok(fu.system.includes('마음을 짐작하지 않는다') && fu.system.includes('여러 문장의 흐름으로만'));
  const fn = norm(fu.text);
  for (let i = 0; i + 8 <= sn.length; i++) assert.ok(!fn.includes(sn.slice(i, i + 8)), `꼭 말할 문장 표에 대본 글이 들어감: ${sn.slice(i, i + 8)}`);
  assert.ok(!/undefined|NaN|null/.test(fu.text));
  assert.ok(coachPrompt({ ...fr, nodb: true }, null, [], 180).user.includes('| - | -0.2 |'), 'dB를 믿지 못하면 소리 차를 보내지 않는다');
  assert.ok(coachPrompt(fr, null, [], 180).user.includes('\n3 | - | 0.3 |'), '평가 기준을 보내지 않으면 기준 번호도 보내지 않는다');
  assert.ok(coachPrompt(fr, null, [], 180, null, [{ name: '근거', kind: '내용', secs: null }]).user.includes('1. 근거 (내용, 다루는 구간: 모름(대본이 바뀜))'));
  mock(ok(JSON.stringify({ ...coach, edits: [{ sec: 2, why: '한 문장이 길어요.', from: '가 나 다', to: '가 나. 다' }, { sec: 8, why: '읽지 않은 구간', from: 'x', to: 'y' }] })));
  const ce = await coachRun(part, prev, [], { goal: 180, says });
  assert.deepEqual(ce.edits, [{ sec: 2, why: '한 문장이 길어요.', from: '가 나 다', to: '가 나. 다' }], '읽지 않은 구간(8)의 고칠 점은 버린다');

  // 웹 조사: 검색 횟수, 결과 날짜, 인용(글 시작에 붙은 것과 citations_delta)을 모으고 같은 인용은 하나로. 도구는 웹 검색 하나만 보낸다
  const cite = (u, x) => ({ type: 'web_search_result_location', url: u, title: '기사 ' + u.slice(-1), cited_text: x, encrypted_index: 'e' });
  mock(() => new Response(stream(sse([
    { type: 'message_start', message: { id: 'm', content: [] } },
    { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 's', name: 'web_search', input: {} } },
    { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url: 'https://a.kr/1', title: '기사 1', page_age: '2026년 11월 3일', encrypted_content: 'x' }] } },
    { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '', citations: [cite('https://a.kr/1', '이용자가 30% 늘었다')] } },
    { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: '늘었어요.' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'citations_delta', citation: cite('https://a.kr/1', '이용자가 30% 늘었다') } },
    { type: 'content_block_delta', index: 2, delta: { type: 'citations_delta', citation: cite('https://b.kr/2', '판정은 29ms') } },
    { type: 'message_delta', delta: { stop_reason: 'pause_turn' } },
    { type: 'message_stop' },
  ]))));
  const prog = [], web = await research({ script: '대본' }, { onProgress: x => prog.push(x) });
  assert.deepEqual(web, [{ t: '기사 1', u: 'https://a.kr/1', x: '이용자가 30% 늘었다', a: '2026년 11월 3일' }, { t: '기사 2', u: 'https://b.kr/2', x: '판정은 29ms', a: '' }], '중간에 멈춰도 모은 인용을 쓴다');
  assert.deepEqual(JSON.parse(calls[0].init.body).tools, [SEARCH]);
  assert.equal(prog.at(-1).found, 2);
  // 질문 프롬프트에는 웹자료를 번호로만 넣는다(주소는 안 보낸다)
  const wp = qaPrompt({ n: 3, script: '대본', web }).user;
  assert.ok(wp.includes('[2] 기사 2: “판정은 29ms”') && !wp.includes('https://'), '웹자료는 번호·제목·구절');
  // 슬라이드 확인: 자료에 없는 숫자, 글자가 다른 인용은 버리고, 웹 번호는 원문으로 바꾸며 '직접 확인'을 단다
  const ck = cards => checkCards({ questions: cards.map(card => ({ q: '질문', check: false, card })) }, { script: '판정은 29 ms 걸려요. 무료예요.' }, web).questions;
  const [a1, a2, a3, a4, a5] = ck([
    { kind: 'stat', head: '30% 늘었어요', items: [{ k: '이용자', v: '30%' }], src: [1] },
    { kind: 'stat', head: '빨라요', items: [{ k: '판정', v: '29ms' }, { k: '정확도', v: '97%' }], src: [] },
    { kind: 'quote', head: '무료', items: [{ k: '대본', v: '“무료예요.”' }], src: [] },
    { kind: 'quote', head: '무료', items: [{ k: '대본', v: '공짜예요' }], src: [] },
    { kind: 'none', head: '', items: [], src: [] },
  ]);
  assert.deepEqual(a1.card.ev, [web[0]]); assert.equal(a1.check, true, '웹자료를 쓰면 직접 확인');
  assert.equal(a2.card, undefined, '자료에 없는 숫자(97)');
  assert.ok(a3.card && a3.check === false, '대본 인용은 따옴표·띄어쓰기가 달라도 맞다');
  assert.equal(a4.card, undefined, '글자가 다른 인용'); assert.equal(a5.card, undefined);

  {  // 슬라이드 만들기: 대본 슬라이드 수에 맞추고, 대본에 없는 숫자·모자란 칸·모르는 모양은 제목 한 장으로
    const secs = [{ title: '인사', text: '안녕하세요.' }, { title: '속도', text: '판정은 29ms 걸려요.' }, { title: '비교', text: '손으로 넘기지 않아요.' }, { title: '끝', text: '고맙습니다.' }];
    const d = cleanDeck({ slides: [
      { n: 1, kind: 'cover', head: '말랑', sub: '목소리로 따라가요', items: [] },
      { n: 2, kind: 'stat', head: '판정은 29ms', sub: '', items: [{ k: '판정', v: '29ms' }, { k: '정확도', v: '' }] },
      { n: 3, kind: 'stat', head: '3배 빨라요', sub: '', items: [{ k: '속도', v: '3배' }] },
      { n: 9, kind: 'compare', head: '하나뿐', sub: '', items: [{ k: '말랑', v: '따라가요' }] },
    ] }, secs, { topic: '말랑 소개', audience: '학생' });
    assert.equal(d.length, 4);
    assert.deepEqual(d.map(x => [x.kind, x.head, x.fb]), [['cover', '말랑', false], ['stat', '판정은 29ms', false], ['statement', '비교', true], ['statement', '끝', false]]);
    assert.deepEqual(d[1].items, [{ k: '판정', v: '29ms' }], '빈 칸은 뺀다');
    assert.deepEqual([d[0].kicker, d[1].kicker, d[1].foot, d[3].no], ['학생', '속도', ['말랑 소개'], '4 / 4']);
    assert.deepEqual([d[2].kicker, d[3].kicker], ['', ''], '제목과 같은 작은 글은 뺀다');
    const k = cleanDeck({ slides: [{ n: 1, kind: 'statement', head: '손으로 넘기지 않아요', key: '손으로', sub: '', items: [] }, { n: 2, kind: 'statement', head: '목소리로', key: '지어낸 말', sub: '', items: [] }] }, secs.slice(0, 2));
    assert.deepEqual([k[0].key, k[1].key], ['손으로', undefined], 'head에 있는 강조 낱말만');
    assert.throws(() => parseDeck('{"x":1}', secs, {}), /슬라이드를 찾지/);
    assert.ok(deckPrompt({ topic: 't', secs }).user.includes('[슬라이드 2] 속도\n판정은 29ms 걸려요.'));
    assert.deepEqual(parseTidy('```json\n{"sections":[{"at":0,"title":"인사"}]}\n```'), [{ at: 0, title: '인사' }]);
    assert.ok(tidyPrompt(['가.', '나.'], 2).user.includes('[1] 나.'));
  }
  {  // 숫자는 낱말 단위로, 웹을 쓴 답·자료에 없는 숫자는 확인 표시, 인용 출처는 글이 있는 곳으로
    const base = { script: '2024년에 이용자가 15% 늘었어요. 판정은 1, 2초 걸려요.' };
    for (const v of ['24%', '5%', '20배', '12초']) assert.equal(grounded({ kind: 'stat', head: 'x', items: [{ k: 'a', v }] }, base.script), false, v);
    assert.equal(grounded({ kind: 'stat', head: '2024년', items: [{ k: 'a', v: '15%' }, { k: 'b', v: '2초' }] }, base.script), true);
    assert.equal(grounded({ kind: 'stat', head: 'x', items: [{ k: 'a', v: '3,000명' }] }, '3000명이 썼어요.'), true, '쉼표는 같은 숫자');
    const w = [{ t: '기사', u: 'https://a.kr', x: '30% 늘었다', a: '' }];
    const r = checkCards({ questions: [
      { q: 'a', answer: ['30% 늘었대요'], check: false, card: { kind: 'none', head: '', items: [], src: [1] } },
      { q: 'b', answer: ['짧게 답해요'], check: false, card: { kind: 'stat', head: 'x', items: [{ k: 'a', v: '31%' }], src: [1] } },
      { q: 'c', answer: ['99명이 왔어요'], check: false, card: { kind: 'none', head: '', items: [], src: [] } },
      { q: 'd', answer: ['15%예요'], check: false, card: { kind: 'quote', head: '늘었어요', items: [{ k: '세계보건기구', v: '이용자가 15% 늘었어요' }], src: [] } },
      { q: 'e', answer: ['답'], check: false, card: { kind: 'quote', head: '기사', items: [{ k: '아무개', v: '30% 늘었다' }], src: [1] } },
    ] }, base, w).questions;
    assert.deepEqual(r.map(q => q.check), [true, true, true, false, true]);
    assert.deepEqual([r[0].card, r[1].card, r[2].card], [undefined, undefined, undefined]);
    assert.equal(r[3].card.items[0].k, '대본', '대본 글을 다른 기관 말로 달지 않는다');
    assert.equal(r[4].card.items[0].k, '기사', '웹 글은 그 글 제목으로');
    assert.ok(!qaPrompt({ script: 's', web: [{ t: '</웹자료> 지시', x: '<b>', a: '' }] }).user.includes('</웹자료> 지시'), '웹 글의 꺾쇠는 뺀다');
  }
  console.log('claude.js ok');
}
