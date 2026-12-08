// 말랑 화면. match.js(전역 norm, normMap, anchors, follow, MARK)를 먼저 불러온다.
import { cleanPack, prepare, rank, confidence, scriptHits, packHash, toB64, fromB64, loadModel, modelCached, embed, embedAll, REV, DIM, CATS, norm as plain } from './qa.js?v=32';
import { generatePack, research, parsePack, callClaude, scriptPrompt, editPrompt, prepPrompt, parsePrep, PREP_SCHEMA, suggestAlts, summarizeAdlib, coachRun, rubOf, TIDY_SCHEMA, tidyPrompt, parseTidy, DECK_SCHEMA, deckPrompt, parseDeck } from './claude.js?v=32';
import { SLIDE_CSS, THEMES, slideHTML, slideSvg, fitOf } from './slidedraw.js?v=32';
import { diff, paras, paraRange, paraSpans, sentSpans, around, addVersion, hashText, cleanScript, readScript, headOf, slideHead, cleanParaSlide, bodySents, splitScript } from './lib.js?v=32';
import { slidesFrom, outlineLines, topicOf, pdfThumbs } from './slides.js?v=32';
import { align, swaps, suggest, applyReplace, packSays, readSays, addSays, compareRun, hardWords, wordKey, sentSaid } from './compare.js?v=32';
import { units, shrunk, plan, remap, unitAt, strikes, modeLevels, LABEL } from './shrink.js?v=32';
import { loadJev, closeJev, jevCached, rerank, SIZE as JEV_SIZE, TIMEOUT as JEV_TIMEOUT } from './jev.js?v=32';
import { collector, readSegs, summary, insertAfter, head, addText, MAX as AD_MAX, CTX } from './adlib.js?v=32';
import { modeOf, micIdle, mixKind, secMap, sentAt, newHear, hearStep, hearReset, readHear, newAcc, tickAcc, packAcc, readAcc, ringPush, speechRate,
  newPace, paceHold, paceStep, newCue, cueStep, readSignal, frames, deviceKind, browserKey, audioDefault, newWatch, watchdog, blockOf, audioNote, W_WIN,
  buildRun, readRuns, upsertRun, saveRuns, runLabel, sumLines, statCards, secRows, tips, fixedTips, toneLines, NAME,
  newQuiet, quietStep, secPe, dwell, prePause, pauseMid, clip, keyRows, keyStates, energy, flowGap, PE, DRIFT, KEYS,
  READ_TEST, TEST_END, TEST_LO, TEST_HI, testRate, voiceSum, voiceCards, paceWord, PACE_SLOW, PACE_FAST, PACE_NEWS, RULES, tipRule, splitTip, oftenTips } from './check.js?v=32';

const $ = id => document.getElementById(id);
history.scrollRestoration = 'manual';  // 새로고침하면 브라우저가 옛 스크롤 자리로 되돌리지 않고 render()가 지금 줄을 1/3에 둔다
// 배포 직후 옛 index.html과 섞여 아래에서 멈춰도, 빈 편집창에 친 글이 저장된 대본을 덮어쓰지 않게 다 불러올 때까지 잠근다 (맨 아래에서 푼다)
$('text').readOnly = true;
document.head.append(Object.assign(document.createElement('style'), { textContent: SLIDE_CSS }));  // 슬라이드 모양(답 슬라이드·만든 슬라이드 미리보기)
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
// 저장 공간(약 5MB)이 가득 차면 다시 계산할 수 있는 질문 벡터를 비우고 한 번 더 해 본다
const save = (k, v) => store.set(k, v) || (store.del('ls.vec'), store.set(k, v));
const FULL = '이 기기의 저장 공간이 가득 차서 저장하지 못했어요. 쓰지 않는 대본을 지우고, 그동안 지금 대본은 다른 곳에 복사해 두세요.';

// ---- 대본 보관함 ----
// ls.lib = { cur: 지금 대본 id, list: [{ id, name, src: 마지막으로 대본을 바꾼 방법 }] }
// 대본마다 따로 두는 값(대본, 위치, 목표, 발표 시간, 발표 정보, 버전, 발표 준비)은 sk(이름)에 둔다.
// 첫 대본('a')은 예전 키(ls.script, ls.cur, ls.target, ls.talk, ls.qaInfo)를 그대로 써서 옮길 것이 없고, 이전 판 앱으로 열어도 그 대본이 보인다.
let lib = { cur: 'a', list: [{ id: 'a', name: '대본 1', src: '' }] };
// ls.lib 내용을 목록으로 다듬는다. 읽을 때와 다른 탭이 목록을 바꿨을 때 같이 쓴다
const cleanList = l => (Array.isArray(l?.list) ? l.list : []).filter(e => typeof e?.id === 'string' && /^\w+$/.test(e.id))
  .map(e => ({ id: e.id, name: typeof e.name === 'string' && e.name.trim() ? e.name.slice(0, 40) : '대본', src: typeof e.src === 'string' ? e.src : '' }));
try {
  const l = JSON.parse(store.get('ls.lib'));
  const list = cleanList(l);
  if (list.length) lib = { cur: list.some(e => e.id === l.cur) ? l.cur : list[0].id, list };
} catch {}
const sk = (k, id = lib.cur) => id === 'a' ? 'ls.' + k : `ls.${k}.${id}`;
const entry = () => lib.list.find(e => e.id === lib.cur);
const saveLib = () => save('ls.lib', JSON.stringify(lib)) || tell(FULL);

let S = { s: '' }, A = null, words = [], sents = [], cur = 0, pending = null;
let approx = null;  // 문장 키워드로 옮겨서 위치가 어림값이면 그 키워드 문장 번호. 글자 비교가 다시 맞으면 null.

// 대본을 문장 > 어절 span으로 만든다. 어절마다 정규화 기준 시작/끝(n0, n1)을 기록.
// cuts: 자동 줄이기로 문장을 숨긴 단위의 자리 [{ a, b, lv }] (shrink.js shrunk). 그 문장들은 div.cut 안에 넣는다.
function build(text, cuts = []) {
  text = text.normalize('NFC');
  S = normMap(text);
  const toNorm = [];
  // 숫자처럼 한 글자가 여러 음절로 늘면 at에 같은 값이 반복된다
  for (let i = 0, k = 0; i <= text.length; i++) { while (k < S.at.length && S.at[k] < i) k++; toNorm[i] = k; }

  const root = $('prompt');
  root.textContent = '';
  words = []; sents = [];
  let sEl = null, newSent = true, last = 0, m, host = root, ci = 0;
  const re = /\S+/g;
  while ((m = re.exec(text))) {
    let gap = text.slice(last, m.index);
    if (gap.includes('\n')) newSent = true;
    if (newSent) {
      // 줄인 단위는 문장 경계에서 시작하고 끝난다. 블록이 줄을 바꾸므로 블록 뒤 첫 줄바꿈은 뺀다(빈 줄 수를 원문과 같게).
      if (host !== root && m.index >= cuts[ci].b) { host = root; ci++; gap = gap.replace('\n', ''); }
      if (host === root && cuts[ci] && m.index >= cuts[ci].a) {
        root.append(gap); gap = '';
        host = document.createElement('div');
        host.className = 'cut';
        // 시안: 위에 '핵심만으로 줄였어요' 알약과 '원래 대본 보기' 단추. 단어가 아니라서 위치 계산에는 끼지 않는다
        const hd = document.createElement('div'), pill = document.createElement('span'), ob = document.createElement('button');
        hd.className = 'cuthd'; pill.textContent = ['', '조금 줄였어요', '핵심만으로 줄였어요'][cuts[ci].lv];
        ob.type = 'button'; ob.className = 'orig'; ob.textContent = '원래 대본 보기'; ob.dataset.u = cuts[ci].i;
        hd.append(pill, ob); host.append(hd);
        root.append(host);
      }
      host.append(gap);
      sEl = document.createElement('span');
      sEl.className = 's';
      host.append(sEl);
      sents.push({ el: sEl, first: words.length });
      newSent = false;
    } else sEl.append(gap);
    const w = document.createElement('span');
    w.textContent = m[0];
    w.dataset.i = words.length;
    sEl.append(w);
    words.push({ el: w, t: m[0], s: sents.length - 1, n0: toNorm[m.index], n1: toNorm[m.index + m[0].length] });
    if (/[.?!…。]["'”’)\]]*$/.test(m[0])) newSent = true;
    last = re.lastIndex;
  }
  root.append(text.slice(last));
  // '발표 준비'에서 만든 키워드의 다른 말도 키워드로 쓴다. 키워드 이름으로 찾으므로 대본이 조금 바뀌어도 그대로 쓴다.
  A = anchors(S.s, words, loadPrep()?.kw);
  approx = null;
  cur = Math.min(+store.get(sk('cur')) || 0, S.s.length);
}

function curWord() {
  const c = words.findIndex(w => w.n1 > cur);
  return c < 0 ? words.length : c;
}

// 읽은 어절은 흐리게, 지금 어절은 굵게+밑줄, 지금 문장(.cur)에는 색이 없고 읽는 줄 막대가 줄을 알린다. instant: 새로고침·회전·화면 전환 뒤에는 미끄러지지 않고 바로 옮긴다
function render(instant = false) {
  const c = curWord(), s = words[c]?.s;
  words.forEach((w, i) => {
    const k = i < c ? 'r' : i === c ? 'c' : '';
    if (w.el.className !== k) w.el.className = k;
  });
  sents.forEach((x, i) => {
    x.el.classList.toggle('cur', i === s);
    x.el.classList.toggle('approx', approx !== null && i === s);
  });
  store.set(sk('cur'), cur);

  // 지금 줄을 화면 위에서 1/3 지점에 둔다 (대본 끝이면 마지막 어절)
  const el = words[Math.min(c, words.length - 1)]?.el, rl = $('readline');
  rl.hidden = !el;
  if (el) {
    const top = el.getBoundingClientRect().top, d = top - innerHeight / 3, go = Math.abs(d) > el.offsetHeight * 0.6;
    // 절대 위치로 보낸다: 미끄러지는 중에 또 옮겨도 목표가 겹쳐 더해지지 않아 지금 줄이 읽는 줄 표시에 맞는다
    if (go) scrollTo({ top: scrollY + d, behavior: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    // 읽는 줄 표시: 스크롤이 끝난 뒤 지금 어절이 있을 줄의 왼쪽
    rl.style.top = (go ? innerHeight / 3 : top) + 'px';
    rl.style.height = el.offsetHeight + 'px';
    rl.style.left = $('prompt').getBoundingClientRect().left + 4 + 'px';
  }
}

// by: 누가 옮겼나('voice', 'anchor', 'tap', 'prev', 'next'). 있으면 기록에 남긴다.
function setCur(n, by) {
  n = Math.max(0, Math.min(n, S.s.length));
  if (by) begin();  // 질의응답 화면에서 켠 마이크로 손으로만 넘겨도 발표 시간을 잰다
  cur = n; lastBy = by;  // 발표 점검 구간(secNow)이 누가 옮겼는지 본다
  markSent();
  render();
}

// 손으로 옮기면 들은 말을 비워서 예전 말에 다시 끌려가지 않게 한다
// lastMove: 손으로 옮긴 직후 3초는 대본 밖으로 보지 않는다. 말 속도(onSec)는 목소리가 맞은 때(lastMatch)로만 잰다.
// 손으로 옮겨도 모으던 애드리브를 닫고 지금 자리부터 다시 모은다 (마지막으로 대본이 맞은 뒤 들은 말은 모두 애드리브로 본다)
function jump(n, by) { heard = ''; cut = sessionNorm.length; pending = null; said = 0; lastMove = Date.now(); approx = null; setCur(n, by); tape.close(0); adNew(); }

function sentStart(i) { return words[sents[i].first].n0; }
function prev() {
  if (!words.length) return;
  const s = words[Math.min(curWord(), words.length - 1)].s;
  jump(cur > sentStart(s) ? sentStart(s) : sentStart(Math.max(0, s - 1)), 'prev');
}
function next() {
  const c = curWord();
  if (c < words.length && words[c].s + 1 < sents.length) jump(sentStart(words[c].s + 1), 'next');
}

// ---- 음성 인식 ----
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const NO_SR = '이 브라우저는 음성 인식이 안 돼요. Chrome이나 Safari를 쓰세요. 손으로 넘기기는 돼요.';
let rec, listening = false, errored = false, lock = null, locking = false;
let recOn = false, recOff = 0;  // 인식기가 켜져 있나, 마지막으로 꺼진 때 (크롬이 끝냈다 다시 켜는 틈을 마이크 버튼에 보인다)
let heard = '', sessionNorm = '', cut = 0, lastHeard = 0, lastMatch = 0, lastAnchor = 0, lastResume = 0, lastMove = 0;  // lastResume: 1.5초 넘게 쉰 뒤 첫 결과, lastMove: 손으로 옮기거나 시작한 때
let resFinal = 0;  // 이번 인식 세션에서 확정된 결과 수 (질문 구간 시작점)
let finalSeen = 0, TX_MAX = 3000;  // 이번 세션에서 구간에 모아 둔 확정 결과 수, 구간마다 모아 둘 글자 수
const APPROX_MS = 10000;  // ponytail: 문장 하나를 바꿔 말하는 데 걸리는 시간으로 잡은 값. 기록의 anchor 간격으로 다시 맞춘다.
let said = 0;  // 마지막으로 커서를 옮긴 뒤 새로 들은 글자 수 (말 속도용)

// 어디로 옮길지는 match.js follow()가 정한다 (node match.js 시뮬레이션과 같은 규칙)
function onHeard(h) {
  // 키워드로 옮긴 지 오래면 이어 읽는 중으로 보지 않는다 (애드리브 뒤 키워드 하나에 끌려가지 않게). 점선 표시는 그대로.
  const f = follow(S, A, h, cur, pending, Date.now() - lastAnchor < APPROX_MS ? approx : null);
  pending = f.pending;
  if (f.how) begin();
  if (f.how === 'anchor') {
    const a = accAt();
    if (a) a.anch++;  // 발표 점검: 옮기기 전 구간
    // 키워드로 옮긴 곳은 어림 위치다. jump()처럼 들은 말을 비운다. 글자가 맞은 것은 아니므로
    // lastMatch는 그대로 두고, 말 속도에도 넣지 않는다(그동안 말한 시간도 lastMatch가 그대로라 빠진다).
    // 애드리브는 여기서 닫지 않고 나눌 자리만 적어 둔다(adlib.js anchor). 애드리브에 다음 문장 키워드가 섞여도 커서가 옮겨 가기 때문이다.
    // ponytail: 나눈다면 키워드를 찾는 최근 20음절(match.js A_RECENT) 안에서 커서가 간 만큼을 바꿔 읽은 대본으로 보고 뺀다
    tape.anchor(Math.min(said, 20, Math.max(0, f.pos - cur)), cur, f.pos);
    heard = ''; cut = sessionNorm.length; said = 0; approx = f.sent; lastAnchor = Date.now();
    setCur(f.pos, 'anchor');
    return adNew();
  }
  if (!f.how) return;
  lastMatch = Date.now();
  if (f.how === 'wait') return;
  const was = approx !== null;
  approx = null;  // 글자 비교가 다시 맞았다
  if (f.pos !== cur) voiceMove(f.pos);
  else if (was) render();
}

// 말 속도에는 목소리로 앞으로 간 글자만 센다. 건너뛴 대본은 말하지 않았으므로 새로 들은 만큼까지만.
// 애드리브는 커서가 지나온 대본과 맞춰 경계를 잡는다(adlib.js voice).
function voiceMove(n) {
  const lead = tape.voice(S.s, cur, n), d = n > cur ? Math.min(n - cur, said) : 0;
  matched += d;
  said = 0;
  setCur(n, 'voice');
  const a = accAt();
  if (a) a.chars += d;  // 발표 점검: 옮긴 뒤 구간 (구간 첫 어절을 읽은 것이 앞 구간에 들지 않게)
  adNew(lead);
}

// tail: 들은 말이면 끝이 보이게 앞을 자른다 (안내 글은 앞부터 보인다)
function say(t, tail = false) {
  $('heardT').classList.remove('note');
  const n = tail ? Math.max(8, Math.floor($('heard').clientWidth / 13)) : 0;  // 폭은 앞을 자를 때만 잰다 (화면을 바꿀 때 쓸모없는 강제 레이아웃을 피한다)
  $('heardT').textContent = tail && t.length > n ? '…' + t.slice(1 - n) : t;
  if (qaMode && t) liveMsg(t);  // 질의응답 화면에는 아래 줄이 없으므로
}
// iPhone·iPad의 다른 브라우저(Safari 엔진을 빌려 씀)와 홈 화면 웹앱은 인식 객체가 있어도 동작하지 않는다는 보고가 있다
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) || navigator.standalone ? 'iPhone·iPad에서는 Safari에서 열어 주세요. 다른 브라우저와 홈 화면 앱에서는 음성 인식이 안 될 수 있어요.' : '';
const sayNone = () => { say(SR ? NOT_SAFARI : NO_SR); $('heardT').classList.add('note'); };  // note: 한 줄로 자르지 않고, 실전에서도 보인다
// 한 줄 칩은 좁은 화면에서 잘리므로 오류는 토스트로도 올린다. userAgentData는 Chrome·Edge에만 있다(iPadOS Safari는 UA가 Mac이라 글로는 못 가린다)
const CHROMIUM = !!navigator.userAgentData;
const sayErr = t => { say(t); tell(t); };
// 음성 인식 오류 문구(발표 화면과 읽기 시험이 같이 쓴다). iPhone·iPad Safari는 받아쓰기가 꺼져 있으면 service-not-allowed를 낸다
const recErr = code => code === 'not-allowed' ? '마이크 권한을 허용해 주세요. ' + (CHROMIUM ? '주소창 왼쪽 아이콘에서 마이크를 허용하고 새로고침해 주세요' : 'iPhone·iPad는 설정 > 앱 > Safari > 마이크')
  : code === 'service-not-allowed' ? (CHROMIUM ? '음성 인식이 꺼져 있어요. 브라우저의 음성 인식 설정을 확인해 주세요' : '음성 인식이 꺼져 있어요. iPhone·iPad는 설정 > 일반 > 키보드 > 받아쓰기를 켜 주세요')
  : code === 'network' ? '인터넷 연결을 확인해 주세요' : code === 'audio-capture' ? '마이크를 쓸 수 없어요. 연결과 다른 앱이 쓰는지 확인해 주세요' : '음성 인식이 잠깐 끊겼어요';

function initRec() {
  rec = new SR();
  rec.lang = 'ko-KR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.onstart = () => { recOn = true; finalSeen = 0; };
  rec.onresult = e => {
    let t = '', q = '';
    resN++;
    // 인식기 굶음으로 목소리 분석을 끈 뒤 5초 안에 결과가 오면 분석이 원인이었다고 보고 이 브라우저를 막힘으로 적는다
    if (recProbe) { if (blockOf('rec?', recProbe, Date.now()) === 'rec') setBlock('rec'); recProbe = 0; }
    // 세션 안에서 결과 목록이 새로 시작됐으면 세션이 끝난 것처럼 이어 붙인다 (onend와 같게).
    // 확정 전 결과는 합쳐져 목록이 줄기도 하므로, 지난번 확정 결과 수(resFinal)보다 짧아졌을 때만 새 목록으로 본다.
    if (e.results.length < resFinal) {
      heard = (heard + sessionNorm.slice(cut)).slice(-60);
      hearReset(hs, sessionNorm.length);
      sessionNorm = ''; cut = 0;
      if (qSeg) { qSeg.done += qSeg.cur + ' '; qSeg.cur = ''; qSeg.from = 0; }
      qaIdx = -1;
      tape.end();
    }
    resFinal = e.results.length;
    for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {  // 바뀐 결과만 (i: 이번 인식 세션 안 번호)
      // 확정된 말은 그때의 구간에 모아 둔다. 같은 확정 결과가 다시 오면(i가 앞서지 않으면) 세지 않는다
      if (e.results[i].isFinal && i >= finalSeen) {
        finalSeen = i + 1;
        const a = accAt() ? secNow() : -1;
        if (tx[a] != null) tx[a] = (tx[a] + ' ' + e.results[i][0].transcript).trim().slice(0, TX_MAX);
      }
    }
    for (let i = 0; i < e.results.length; i++) {
      t += e.results[i][0].transcript;
      if (qSeg && i >= qSeg.from) q += e.results[i][0].transcript;
      if (!e.results[i].isFinal && resFinal > i) resFinal = i;
    }
    tape.heard(Array.from(e.results, r => ({ t: r[0].transcript, final: r.isFinal })));  // 질의응답 중에도 넣어야 위치가 맞는다
    const n0 = sessionNorm.length;
    sessionNorm = norm(t);
    said += Math.max(0, sessionNorm.length - n0);
    // 발표 점검: 들은 음절(중간 결과가 줄었다 늘어도 두 번 세지 않음)과 1.5초 넘는 멈춤(그 틈에 인식기가 다시 켜졌으면 세지 않음, 멈추기 전 구간)
    const d = hearStep(hs, sessionNorm.length), a = accAt();
    if (Date.now() - lastHeard > 1500) { lastResume = Date.now(); if (a && recOff <= lastHeard) a.gaps++; }
    lastHeard = Date.now();
    // 질의응답 중에는 대본 추적을 멈춘다 (질문과 답의 낱말에 커서가 끌려가지 않게)
    if (qaMode) { qaIdx = e.results.length - 1; const L = e.results[qaIdx]; onQuestion(q, L.isFinal, L[0].transcript, qaIdx); return; }
    say(t, true);
    onHeard(heard + sessionNorm.slice(cut));
    const b = accAt();
    if (b) b.heard += d;  // 들은 음절은 따라간 글자와 같이 옮긴 뒤 구간에
  };
  // 크롬은 연속 인식을 혼자 끝내기도 해서, 듣는 중이면 다시 시작한다
  rec.onend = () => {
    recOn = false; recOff = Date.now();
    heard = (heard + sessionNorm.slice(cut)).slice(-60);
    hearReset(hs, sessionNorm.length);
    sessionNorm = ''; cut = 0; resFinal = 0; finalSeen = 0;
    if (qSeg) { qSeg.done += qSeg.cur + ' '; qSeg.cur = ''; qSeg.from = 0; }
    qaIdx = -1;
    tape.end();  // 정지했으면 여기서 마지막 애드리브가 정해진다
    // 기다리는 사이 '정지'를 눌렀으면 다시 켜지 않는다
    if (listening) setTimeout(() => { if (listening) try { rec.start(); } catch {} }, errored ? 1000 : 0);
    errored = false;
  };
  rec.onerror = e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    errored = true;
    if (e.error === 'audio-capture' && listening) stopAudio('rec?');  // 분석용 마이크와 부딪쳤을 수 있다. 분석만 끈다
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stop(); sayErr(recErr(e.error)); }
    else if (e.error === 'network') sayErr(recErr(e.error));
    // audio-capture는 분석용 마이크와 부딪친 일시 오류일 수 있어(위에서 분석을 끄면 1초 뒤 혼자 다시 켜진다) 토스트 없이 칩에만 중립 문구로 둔다
    else { console.warn('음성 인식 오류', e.error); say(recErr(e.error)); }
  };
}

// 발표 화면에 있는 동안 화면이 꺼지지 않게 한다 (정지하고 차례를 기다릴 때, 질의응답 중에도). 받는 사이 편집 화면으로 갔으면 바로 놓는다.
// 탭이 숨으면 브라우저가 놓으므로(released) 다시 보일 때 다시 요청한다.
async function keepAwake() {
  if (editing() || locking || (lock && !lock.released)) return;
  locking = true;
  try { const l = await navigator.wakeLock?.request('screen'); if (editing()) l?.release().catch(() => {}); else lock = l || null; } catch {}
  locking = false;
}
function letSleep() { lock?.release().catch(() => {}); lock = null; }

function start() {
  // 대본 끝에서 다시 누르면 처음부터 할지 묻는다 (질의응답 화면의 '질문'은 묻지 않는다)
  if (!qaMode && end && S.s.length && cur >= S.s.length && confirm('대본 끝이에요. 처음부터 다시 할까요?')) jump(0, 'tap');
  if (!rec) initRec();
  listening = true;
  // 질의응답 화면에서 켠 마이크로는 발표 시간을 재지 않는다. 대본을 처음 따라갈 때 잰다(begin).
  if (!t0 || cur === 0) { resetTalk(qaMode ? 0 : Date.now()); baseLevels(); }
  // 30분 넘게 쉬었다가 이어 하면 쉰 시간은 경과 시간에서 뺀다. 끝난 발표면 멈춘 시간(end)도 같이 옮겨서 발표 시간이 그대로 남게.
  else if (Date.now() - seen > 30 * 6e4) { const g = Date.now() - seen; t0 += g; if (end) end += g; }
  runKind = mixKind(runKind, coach);  // 발표 점검: 같은 발표를 다른 모드로 이어 하면 'mixed'
  markSent();
  lastMove = Date.now(); recOff = Date.now(); lastTick = Date.now();
  unstay(); adNew();
  try { rec.start(); } catch {}
  keepAwake();
  document.body.classList.add('listening');
  $('mic').classList.add('on');
  $('mic').textContent = '정지';
  $('mic').setAttribute('aria-label', '듣는 중, 누르면 정지');
  showCoach();
}

// 질의응답 화면에서 마이크를 켜 아직 발표 시간을 재지 않았으면(start()가 미뤄 둠) 대본을 처음 따라간 지금부터 잰다
function begin() {
  if (t0 || !listening || qaMode) return;
  t0 = runT = Date.now(); onSec = 0;
  clearAds();  // 새 발표
  saveTalk();
  markSent();
}

// 반환: 듣고 있었으면 저장한 발표 점검 기록(말한 시간 20초 미만이면 null)
function stop() {
  const was = listening;
  // 발표 점검: 마지막 말(이나 손으로 옮김) 뒤 3초 넘게 말없이 기다리다 정지했으면 그 시간은 지금 구간의 걸린 시간에서 뺀다.
  // 말한 시간도 그때 멈췄다. 그동안 대본 밖이었으면(마지막 결과가 대본과 달랐으면) 대본 밖 시간에서도 뺀다
  const a = accAt(), idle = (Date.now() - Math.max(lastHeard, lastMove)) / 1000 - 3;
  if (a && idle > 0) {
    if (lastHeard - Math.max(lastMatch, lastAnchor, lastResume, lastMove) > 3000) a.off = Math.max(0, a.off - idle);
    a.wall = Math.max(a.talk, a.wall - idle);  // 마지막 타이머 뒤 시간까지 빼므로 말한 시간 아래로는 내리지 않는다
  }
  listening = false;
  markSent();  // 정지한 동안은 어느 문장에도 들지 않는다
  tape.close(null);  // 정지 직전까지 한 말 (확정 결과는 정지 뒤에 온다)
  rec?.stop();
  stopAudio('stop');
  $('mic').classList.remove('on', 'hear', 'gap');
  document.body.classList.remove('listening');
  showCue(null);
  const r = was ? saveRun() : null;
  showCoach();  // 저장한 뒤에 '결과' 단추를 보인다
  if (r && !editing()) renderFb();  // 방금 연습이 다음 연습의 피드백이 된다
  return r;
}
// 듣지 않을 때 마이크 버튼: 모드 글자('● 연습')와 화면 읽기용 이름('연습으로 시작'). 준비 중이면 그 글자 그대로
function micRest() {
  const m = $('mic');
  m.textContent = busy ? '준비 중' : micIdle(coach);
  if (busy) m.removeAttribute('aria-label');
  else m.setAttribute('aria-label', coach === 'live' ? '시작' : NAME[coach] + '으로 시작');
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepAwake();
  if (document.hidden && listening) saveRun();  // 탭을 닫거나 기기가 잠겨도 발표 점검 기록이 남게
});

// ---- 화면 ----
function setMode(editing) {
  stopHear(); edAudio.pause();  // 편집 카드에서 듣던 연습 녹음도(새 연습의 분석·녹음에 섞이지 않게)
  if (editing && qaMode) setQa(false);
  document.body.classList.toggle('editing', editing);
  document.querySelector('meta[name=theme-color]').content = editing ? '#FFFFFF' : '#0F1115';  // 주소창·제목줄 색을 화면(밝은 편집, 어두운 발표)에 맞춘다
  closeUndo(); sayNone();
  if (editing) {
    stop(); letSleep(); scrollTo(0, 0); updEst(); cardAt = -1; cardNew = false; renderCards();  // 연습에서 막힌 낱말과 줄이기 단계가 바뀌었을 수 있다
    if (runFull) { runFull = false; tell(FULL); }
  }
  else {
    keepAwake();
    shrinkUnits(); baseLevels();
    if (!snapshot('발표 시작')) tell(FULL);
    else if (shr.auto && target && !U && !prepCtl) tell(NEED_PREP);  // 발표 준비 뒤에 대본을 고쳤으면 줄이지 못한다(뒤에서 발표 준비 중이면 끝나고 다시 그린다)
    show(); render(true); prepareTalk();
  }
}

// 회전하거나 창 크기를 바꾸면 지금 줄을 다시 1/3에 둔다. 주소창이 숨거나 나오는 정도(높이만 120px 이하)는 손으로 내린 자리를 그대로 둔다.
let vw = innerWidth, vh = innerHeight, resized = 0;
addEventListener('resize', () => {
  clearTimeout(resized);
  resized = setTimeout(() => {
    if (innerWidth === vw && Math.abs(innerHeight - vh) <= 120) return;
    vw = innerWidth; vh = innerHeight;  // 편집·질의응답 화면에서 돌려도 새 크기를 적어 둔다 (돌아올 때 render가 맞춘다)
    if (!editing() && !qaMode) render(true);
  }, 150);
});

// 태블릿은 거치대에 세워 두고 멀리서 읽으므로 기본 글자를 키운다. iPad Safari는 Mac처럼 자신을 알려서 화면 크기와 터치로 가린다.
const TABLET = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) >= 600;
function fontSize(delta) {
  const fs = Math.max(16, Math.min(64, (+store.get('ls.fs') || (TABLET || innerWidth >= 900 ? 34 : 28)) + delta));
  store.set('ls.fs', fs);
  document.documentElement.style.setProperty('--fs', fs + 'px');
  $('hsFs').textContent = fs;
  if (delta && !qaMode && !editing()) render();  // 편집 화면에서는 숨은 대본을 다시 그리지 않는다(읽던 위치를 저장하고 스크롤하므로)
}

// ---- 시간과 말 속도 ----
// 발표 시작 시각, 대본 위에서 말한 시간(초), 목소리로 따라간 글자 수. 대본마다 저장해서 새로고침해도 이어서 잰다(loadScript).
// end: 발표가 끝난 때(대본 끝에 닿았거나 질의응답에 들어간 때). 그 뒤로는 경과 시간을 멈춘다.
//   질의응답에서 대본으로 돌아오거나 끝에서 되돌아가 이어 읽으면 아직 발표 중이므로 푼다.
//   질의응답 시간은 경과에서 빼고(endQa), 대본 끝에서 멈춘 동안은 경과에 든다.
let t0 = 0, onSec = 0, matched = 0, seen = 0, target = 0, end = 0;  // target: 목표 시간(분), 0이면 끔
// endQa: end를 질의응답 때문에 정했나(돌아오면 그동안을 경과에서 뺀다), qaAt: 질의응답 화면에 들어온 때, offT: 마지막으로 대본 밖이던 때(돌아오면 자동 줄이기를 다시 계산)
let endQa = false, qaAt = 0, offT = 0;
const R0 = 5;  // 처음 기본 말 속도(초당 정규화 글자). 한국어 낭독은 쉼을 포함해 초당 4.8~5.1음절
let r0 = R0;  // 이번 발표의 처음 말 속도: 발표를 시작할 때 잰 속도 rate() (편집창 예상과 같은 값에서 출발)
const saveTalk = () => {
  store.set(sk('talk'), JSON.stringify({ t0, onSec, matched, seen: seen = Date.now(), end, endQa, r0,  // seen: 마지막으로 들은 때
    acc: acc && packAcc(acc), hs, rt: runT, kind: runKind, rd, tx, cues, aud: runAud, re, rc: runRec, ag: runAgc }));  // 발표 점검 (아래 '발표 점검' 참고)
  // 말 속도는 사람마다 다르므로 대본과 따로 마지막으로 잰 값을 둔다 (편집 화면의 예상 시간, AI 대본 길이)
  // ponytail: 1분 넘게 말한 마지막 발표 하나로 잰다. 리허설 여러 번을 합치려면 시간 가중 평균으로.
  // 읽기 시험 값은 시험 뒤에 시작한 발표만 덮는다(이어 하던 옛 발표의 누적 값이 방금 잰 값을 지우지 않게)
  const lr = onSec >= 60 && getJ('ls.rate');
  if (onSec >= 60 && !(lr?.by === 'test' && lr.t > runT)) store.set('ls.rate', JSON.stringify({ s: onSec, m: matched }));
};
// 초당 정규화 글자. 연습에서 잰 값이 적을 때는 기본값 쪽으로 당긴다(상태줄 예상 종료와 같은 계산).
// 읽기 시험 값(by: 'test')은 당기지 않는다. 홈 '내 말하기'에 보이는 숫자와 예상 시간·AI 대본 길이가 같은 값이 되게
function rate() {
  let s = 0, m = 0, k = 30;
  try { const r = JSON.parse(store.get('ls.rate')); s = +r.s || 0; m = +r.m || 0; if (r.by === 'test' && s > 0) k = 0; } catch {}
  return (m + R0 * k) / (s + k);
}
const spoken = t => norm(t).length;  // 소리 내어 읽는 글자 수 ([확인 필요] 표시와 문장부호는 빠진다)
// 새 발표: 지난 발표에서 들은 말도 비운다
// 애드리브 목록은 실제로 시작할 때(t) 비운다. 대본을 고쳐서 부르면(0) 그대로 둔다(편집 화면에서 '대본에 넣기'를 이어서 하게).
function resetTalk(t) { t0 = t; onSec = 0; matched = 0; end = 0; endQa = false; r0 = rate(); heard = ''; cut = sessionNorm.length; pending = null; said = 0; newRun(); saveTalk(); tape.reset(); if (t) { clearAds(); coachCtl?.abort(); } }
const mmss = s => { s = Math.max(0, Math.round(s) || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };  // 초는 반올림해 정수로(연습 기록의 걸린 시간은 소수다)

setInterval(() => {
  const tNow = Date.now(), dt = (tNow - lastTick) / 1000;  // 발표 점검은 0.5초가 아니라 실제 시각 차이로 더한다 (창이 가려지면 타이머가 늦어진다)
  lastTick = tNow;
  if (listening) {
    // 손으로 넘긴 글자, 애드리브, 질의응답 시간은 말 속도에서 뺀다
    if (!qaMode && Date.now() - lastMatch < 3000) onSec += 0.5;
    const atEnd = S.s.length && cur >= S.s.length, done = qaMode || atEnd;
    if (t0 && !end && done) { end = Date.now(); endQa = !atEnd; }
    // 질의응답 때문에 멈췄으면 그동안의 시간은 발표 경과에서 뺀다 (대본 끝에서 갔다 왔으면 멈춘 값 그대로)
    else if (end && !done) { if (endQa) t0 += Date.now() - end; end = 0; endQa = false; }
    markSent();  // 질의응답에 들어가거나 대본 끝에 닿았으면 null
    saveTalk();
    // 마이크 버튼: 들리면 채운 원, 조용하면 빈 원, 크롬이 인식을 끝내고 다시 켜는 틈이 길면 '연결 중'.
    // 4초가 넘으면 혼자 다시 켜지 못한 것으로 보고 '다시 듣기' (iOS Safari는 누르는 동작 없이 다시 켜기가 실패하기도 한다)
    const m = $('mic'), gap = !recOn && Date.now() - recOff > 700, label = !gap ? '정지' : stuck() ? '다시 듣기' : '연결 중';
    m.classList.toggle('hear', Date.now() - lastHeard < 1500);
    m.classList.toggle('gap', gap);
    if (m.textContent !== label) m.textContent = label;
    $('listen').lastChild.textContent = !gap ? '듣는 중' : stuck() ? '다시 듣기 필요' : '연결 중';
    m.setAttribute('aria-label', !gap ? '듣는 중, 누르면 정지' : stuck() ? '음성 인식이 멈췄어요. 누르면 다시 들어요' : '음성 인식 다시 연결 중');
  }
  if (editing()) return;
  // 시작 전 대본 처음에 있으면 지난 발표의 시간을 보이지 않는다 (start()가 새로 잰다)
  // 끝났으면 끝난 때에서, 듣지 않는 동안은 마지막으로 들은 때에서 멈춘다
  const now = end || (listening ? Date.now() : seen || Date.now());
  const sec = t0 && (listening || cur) ? Math.max(0, Math.floor((now - t0) / 1000)) : 0;
  const pct = S.s.length ? Math.round(cur / S.s.length * 100) : 0;
  // 키워드로 막 따라갔거나 손으로 옮긴 때도 대본 밖이 아니다 (lastMatch는 말 속도용이라 이 둘에는 안 바꾼다)
  // 쉬었다가 다시 말하기 시작했으면 그때부터 잰다 (첫마디가 대본과 달라도 바로 대본 밖이 아니게)
  const off = !qaMode && listening && lastHeard - Math.max(lastMatch, lastAnchor, lastResume, lastMove) > 3000;
  // 대본 밖(기다리는 중)은 읽는 자리와 아래 줄에서 보인다 (index.html body.off)
  document.body.classList.toggle('off', off);
  // 대본 밖이거나 질의응답 중에는 다시 계산하지 않는다. render() 안에서 하지 않는 것은 다시 그리다가 또 그리지 않게.
  // 대본 밖 말을 하다 대본으로 돌아오면(다시 맞으면) 같은 문단이어도 그만큼 늦어졌으므로 한 번 다시 계산한다.
  if (off) offT = Date.now();
  // 먼 위치 확인을 기다리는 중이면(pending) 확인된 뒤에 한다. 다시 계산하면 setLevels가 기다리던 위치를 버린다.
  else if (offT && !pending && Math.max(lastMatch, lastAnchor) > offT) { offT = 0; uAt = -1; }
  if (listening && !off && !qaMode && t0 && target && shr.auto && U && coach !== 'read') autoShrink(sec);  // 리딩은 재기만 한다
  // 상태줄 큰 칸: 목표 대비 하나(목표가 없으면 경과). 시작 전에는 편집창과 같은 '예상'이고 아직 늦은 것이 아니라 주황을 쓰지 않는다.
  // 작은 칸: 경과. 진행률은 위 막대에 있고 넓은 화면에서만 글자로도 보인다.
  // 아직 시작하지 않았으면(t0 없음) 손으로 옮겨도 '예상'이다
  const started = !!(t0 && (listening || cur)), pre = !listening && !started;
  const goal = coach === 'read' ? 0 : target;  // 리딩은 목표가 없는 것처럼: 경과만, 주황 '초과'와 눈금 없음
  let cls = '', late = false, d = 0;
  if (target) {
    // 예상 종료 = 경과 시간 + 남은 글자 / 말 속도. 처음 30초 동안은 기본 속도 쪽으로 당긴다.
    // 시작 전에는 지난 발표 값이 아니라 편집창 예상과 같은 속도(rate())로 본다 (start()가 r0 = rate()로 새로 잰다).
    const k = listening || cur ? (onSec + 30) / (matched + r0 * 30) : 1 / rate();
    d = Math.round(sec + (S.s.length - cur) * k - target * 60);
  }
  const wide = document.createElement('span');  // 좁은 화면에서는 '이 빠르기면'을 뺀다
  wide.className = 'wide'; wide.textContent = '이 빠르기면 ';
  let badge = [];
  const left = Math.round(target * 60) - sec, run = goal && started;
  if (goal) {
    late = !pre && (d > 0 || left < 0);
    badge = pre ? [`예상 ${d > 0 ? '+' : '-'}${mmss(Math.abs(d))}`] : d > 0 && left >= 0 ? [wide, '예상 +' + mmss(d)] : [];
    cls = pre ? 'pre' : late ? 'late' : '';
  }
  // 상태줄: 시작했고 목표가 있으면 남은 시간을 크게('남은 2:18', 넘으면 '0:12 넘음'), 늦을 것 같으면 배지. 아니면 지난 시간과 '/ 목표'.
  // 질의응답에서는 '질문 답변'과 멈춘 발표 경과.
  $('stSec').textContent = qaMode ? `발표 ${mmss(sec)} 경과` : run ? (left >= 0 ? `남은 ${mmss(left)}` : `${mmss(-left)} 넘음`) : mmss(sec);
  $('stSec').classList.toggle('late', !qaMode && run && left < 0);
  $('stOf').textContent = goal && !qaMode && !run ? ' / ' + mmss(Math.round(target * 60)) : '';
  $('stMain').replaceChildren(...(qaMode ? ['질문 답변'] : badge));
  $('stMain').className = 'main ' + (qaMode ? '' : cls);
  // 진행 막대: 채운 폭은 진행률, 흰 눈금은 목표에 맞추려면 지금 있어야 할 곳(목표가 있고 발표를 시작했을 때만)
  const bar = $('bar'), tick = goal && started;
  bar.style.setProperty('--p', pct + '%');
  bar.style.setProperty('--t', tick ? Math.min(100, sec / (target * 60) * 100) + '%' : '0%');
  bar.lastChild.hidden = !tick;
  bar.classList.toggle('late', late);
  // 시안: 남은 시간 1분 전부터 아래에 알림 칩. 처음 나올 때 한 번 진동(되는 기기만). 목표가 지났거나 리딩·질의응답·멈춘 때는 없다
  const remain = goal && started && listening && !qaMode && !end ? goal * 60 - sec : 0;
  const alertOn = remain > 0 && remain <= 60;
  if (alertOn) { $('timeAlert').textContent = `남은 시간 ${mmss(Math.ceil(remain))}`; if ($('timeAlert').hidden) navigator.vibrate?.(200); }
  $('timeAlert').hidden = !alertOn;
  $('qaBtn').classList.toggle('hot', !qaMode && pct >= 95);
  coachTick(tNow, dt, sec, off, late, d);
}, 500);

// 편집 화면 아래와 AI 도구의 목표 시간은 같은 값이다
function setTarget(v) {
  target = Math.max(0, +v) || 0;
  target ? store.set(sk('target'), target) : store.del(sk('target'));
  for (const id of ['target', 'gMin']) if (document.activeElement !== $(id)) $(id).value = target || '';
  updEst();
}
$('target').oninput = () => setTarget($('target').value);
$('gMin').oninput = () => setTarget($('gMin').value);

// 편집창 아래 '예상 7:40 (+0:20)'. 30분 대본이면 정규화에 휴대폰에서 수 ms가 걸려서 타자를 멈출 때 센다.
function updEst() {
  clearTimeout(updEst.h);
  updEst.h = setTimeout(() => {
    updPrepState();  // 도구줄 'AI 점검' 배지는 타자를 멈춘 뒤에 다시 그린다 (글자마다 그리면 긴 대본에서 무겁다)
    const s = Math.round(spoken($('text').value) / rate()), e = $('est');
    const over = target ? s - Math.round(target * 60) : 0;
    e.textContent = `예상 ${mmss(s)}` + (over > 0 ? ` (+${mmss(over)})` : '');  // 목표는 바로 옆 입력칸에 보인다. 누르면 내 읽기 속도
    e.classList.toggle('over', over > 0);
    updEst.s = s; overBtn();
  }, 150);
  $('shrinkBox').hidden = !target;
  updShrinkUi();
}

// ---- 늦어지면 자동 줄이기 (shrink.js) ----
// sk('shrink') = { on: 줄인 단계를 쓴다(auto나 mode), auto: 발표 중 자동 줄이기(스위치), mode: 미리 줄이기 단계(0 원본, 1 조금 짧게, 2 핵심만; 시안의 세그먼트), h: 대본 해시, pt: 발표 준비를 한 때, lv: 단위마다 단계(0 원문, 1 줄임, 2 요약), asked: 미리 줄인 대본을 물어본 대본,
//   pre: 미리 줄인 대본으로 연습하기로 했으면 그 단계(처음부터 발표할 때마다 이 단계로 시작) }
// 단계는 대본과 '발표 준비' 결과가 그대로일 때만 쓴다. 저장해 두어서 새로고침해도 같은 글이 보인다.
const SHR0 = { on: false, auto: false, mode: 0, h: '', pt: 0, lv: [], asked: '', pre: null };
const NEED_PREP = '자동 줄이기는 AI 점검을 한 뒤에 쓸 수 있어요.';
let shr = { ...SHR0 }, U = null, uAt = -1;  // U: 줄이기 단위(지금 대본으로 한 발표 준비가 없으면 null), uAt: 마지막으로 계산한 때의 단위
function loadShrink() {
  try {
    const v = JSON.parse(store.get(sk('shrink')));
    const lvs = a => a.map(x => [1, 2].includes(x) ? x : 0);
    const auto = (v.auto ?? v.on) === true, mode = [1, 2].includes(v.mode) ? v.mode : 0;  // 옛 저장값은 on이 곧 자동
    shr = { on: auto || mode > 0, auto, mode, h: String(v.h || ''), pt: +v.pt || 0, lv: Array.isArray(v.lv) ? lvs(v.lv) : [], asked: String(v.asked || ''), pre: Array.isArray(v.pre) ? lvs(v.pre) : null };
  } catch { shr = { ...SHR0 }; }
  U = null;
  $('shrinkOn').checked = shr.auto;
  updShrinkUi();
}
const saveShrink = () => store.set(sk('shrink'), JSON.stringify(shr));
function shrinkUnits() {
  const text = $('text').value, h = hashText(text), p = loadPrep();
  U = prepFits(p, text) ? units(text, p.paras, spoken, must()) : null;  // 단계(shr.h)는 해시로 보아서, 글이 바뀌면 원문부터 다시. 꼭 말할 문장은 늘 남는다
  if (U && (shr.h !== h || shr.pt !== p.t || shr.lv.length !== U.length)) {
    if (shr.h === h && shr.lv.some(Boolean)) store.set(sk('cur'), 0);  // 같은 대본으로 발표 준비를 다시 했으면 옛 단계로 잰 위치는 맞지 않는다
    Object.assign(shr, { h, pt: p.t, lv: U.map(() => 0), pre: shr.mode ? modeLevels(U, shr.mode) : null });
    saveShrink();
  } else if (U && U.some((u, i) => shr.lv[i] > u.max || (shr.pre && shr.pre[i] > u.max))) {  // 꼭 말할 문장을 풀어서 단위의 최대 단계가 내려갔다
    shr.lv = shr.lv.map((l, i) => Math.min(l, U[i].max)); if (shr.pre) shr.pre = shr.pre.map((l, i) => Math.min(l, U[i].max));
    saveShrink();
  }
}

// 발표 화면에 들어갈 때와 처음부터 시작할 때. 목표가 없으면 원문으로, 처음부터면 지난 발표에서 줄인 단계를 버리고
// 미리 줄인 대본을 골랐으면 그 단계로 돌아간다. 편집 화면에서는 위치가 메모리에 없을 수 있어서 저장된 위치를 쓴다.
function baseLevels() {
  if (!shr.on || !U) return;
  cur = +store.get(sk('cur')) || 0;
  const L0 = U.map(() => 0), pre = shr.pre?.length === U.length ? shr.pre : L0;
  const lv = shr.mode && !cur ? pre : !target ? L0 : cur ? shr.lv : pre;  // 미리 줄이기 단계를 골랐으면 목표가 없어도 처음부터 그 단계
  if (lv.some((l, i) => l !== shr.lv[i])) setLevels(lv, 'reset');
}

// 발표 화면의 대본. 자동 줄이기가 켜져 있으면 숨긴 문장을 뺀 글이다.
function show() {
  const text = $('text').value, d = shr.on && U ? shrunk(text, U, shr.lv) : { text, cut: [] };
  build(d.text, d.cut);
  uAt = U ? unitAt(U, shr.lv, cur) : -1;
  // 발표 점검 구간은 자동 줄이기 단위와 같다(발표 준비가 없으면 준비 없이 나눈 단위, 경계는 같다). 보이는 문장 → 구간
  SU = U ?? units(text, [], spoken);
  secOf = secMap(SU, shr.on && U ? shr.lv : null);
  const ms = new Set(must()), lv = shr.on && U ? shr.lv : null;
  keyOf = SU.flatMap((u, i) => u.s.filter(x => !lv || x.top >= lv[i]).map(x => ms.has(text.slice(x.a, x.b))));  // 보이는 문장 → 꼭 말할 문장인가(강조를 잰다)
  let g = 0;
  sidOf = SU.flatMap((u, i) => u.s.flatMap(x => { const id = g++; return !lv || x.top >= lv[i] ? [id] : []; }));  // 보이는 문장 → 문장 번호(숨긴 문장도 센다)
  peOf = peFor(text);
  sents.forEach((x, i) => x.el.classList.toggle('key', !!keyOf[i]));  // 연습 모드에서 꼭 말할 문장에 밑줄(body.keymark)
  if (acc?.length !== SU.length) newRun(true);
  renderFb();
}
// 지난 연습 피드백을 대본 옆에: 문단(구간)마다 칩 하나(지난 기록에서 그 구간을 가리킨 첫 팁, 없으면 시간을 넘었는지), 지난번 빼먹은 꼭 말할 문장은 진한 밑줄(.miss).
// 연습은 늘, 실전은 '피드백'을 켰을 때 빼먹은 문장과 시간을 넘은 구간만. 그 구간의 첫 글이 지난 기록과 다르면(고쳤으면) 그 구간은 보이지 않는다
const FB = { fast: '지난번 빨랐어요', jump: '지난번 갑자기 빨라졌어요', fall: '지난번 끝이 흐려졌어요', quiet: '지난번 목소리가 작아졌어요', tone: '지난번 힘이 계획과 달랐어요',
  flat: '지난번 높낮이가 좁았어요', run: '지난번 쉬지 않고 이어 말했어요', read: '지난번 대본만 보고 읽었어요', 'key-skip': '지난번 꼭 말할 문장을 빼먹었어요' };
let liveFb = store.get('ls.liveFb') === '1';
const fbOn = () => coach === 'practice' || liveFb;
function renderFb() {
  for (const x of $('prompt').querySelectorAll('.fb')) x.remove();
  for (const x of sents) x.el.classList.remove('miss');
  const run = runs.at(-1);
  if (!fbOn() || !run || run.secs.length !== SU.length) return;
  const text = $('text').value, goal = Math.round(target * 60), T = coach === 'practice' ? tips(run, goal, 9) : [], rows = secRows(run, null, goal);
  const same = SU.map((u, i) => run.secs[i].w === text.slice(u.s[0].a, u.s[0].a + 40).replace(/\s+/g, ' ').slice(0, 20));
  const miss = keyStates(run).filter(k => k.v === 'skip' && same[k.s]).map(k => k.w);
  const first = new Map();
  sents.forEach((x, i) => {
    if (!first.has(secOf[i])) first.set(secOf[i], i);
    if (keyOf[i] && miss.some(w => x.el.textContent.replace(/\s+/g, ' ').startsWith(w))) x.el.classList.add('miss');
  });
  for (const [k, i] of first) {
    if (!same[k] || !run.secs[k].wall) continue;
    const tip = T.find(x => x.s.includes(k) && FB[x.k]), t = tip ? FB[tip.k] : rows[k].bar.over ? '지난번 시간을 넘었어요' : '';
    if (!t) continue;
    const c = mk('div', t, 'fb');
    c.setAttribute('aria-hidden', 'true');  // 화면 읽기가 읽으면 마이크에 들어간다
    sents[i].el.before(c);
  }
}
$('fbBtn').onclick = () => {
  liveFb = !liveFb;
  liveFb ? store.set('ls.liveFb', '1') : store.del('ls.liveFb');
  showCoach(); renderFb();
  tell(liveFb ? "피드백 켬: 꼭 말할 문장 밑줄, 지난 연습에서 빼먹은 문장과 시간 넘은 문단, 너무 빠를 때 '천천히'가 보여요." : '피드백 끔: 대본만 보여요.');
};
// 구간마다 발표 준비의 계획 힘(check.js secPe). 발표 준비가 지금 대본에 맞지 않으면 null
function peFor(text) {
  const p = loadPrep(), fit = prepFits(p, text);
  return SU.map(u => {
    if (!fit) return null;
    const by = new Map();
    for (const x of u.s) by.set(x.p, (by.get(x.p) ?? 0) + x.n);
    return secPe([...by].map(([q, n]) => ({ n, e: p.paras[q]?.e })));
  });
}

// 지금 단위가 바뀔 때만 다시 계산한다. 말 속도는 상태줄의 예상 종료와 같은 값(목소리로 따라간 글자 ÷ 대본 위에서 말한 시간).
function autoShrink(sec) {
  const u = unitAt(U, shr.lv, cur);
  if (u === uAt) return;
  uAt = u;
  const p = plan(U, shr.lv, cur, sec, (matched + r0 * 30) / (onSec + 30), target * 60);
  if (p.lv.some((l, i) => l !== shr.lv[i])) setLevels(p.lv, 'plan', p.over);
}

// 단계를 바꾸고 대본을 다시 그린다. 지금 위치는 같은 문장의 같은 자리로 옮긴다.
// 발표 중에는 지금 위치에서 300자 뒤부터만 바뀌므로 위치, 들은 말, 어림 상태가 그대로 맞다. 확인을 기다리던 먼 위치만 버린다.
function setLevels(lv, why, over = 0) {
  if (document.body.classList.contains('editing')) cur = +store.get(sk('cur')) || 0;  // 편집 화면에서는 메모리의 옛 읽던 위치가 아니라 이 대본의 저장값으로 잰다
  const c = remap(U, shr.lv, lv, cur), moved = c !== cur, a = moved ? null : approx;
  if (undoAt !== null) undoAt = remap(U, shr.lv, lv, undoAt);  // 되돌릴 위치도 새 대본 기준으로
  shr.lv = lv;
  saveShrink();
  pending = null;
  if (moved) { heard = ''; cut = sessionNorm.length; said = 0; }
  store.set(sk('cur'), c);
  cur = c;
  if (document.body.classList.contains('editing')) return;
  show();  // build()가 어림 상태를 지운다
  approx = a;
  render();
}

$('shrinkOn').onchange = () => {
  shrinkUnits();
  shr.auto = $('shrinkOn').checked;
  shr.on = shr.auto || shr.mode > 0;
  // 끄면 미리 줄이기 단계(없으면 원문)로 돌아간다
  if (!shr.auto && U && shr.lv.some(Boolean)) setLevels(shr.mode ? modeLevels(U, shr.mode) : U.map(() => 0), 'off');
  shr.asked = ''; shr.pre = shr.mode && U ? modeLevels(U, shr.mode) : null;
  saveShrink(); updShrinkUi();
  if (shr.auto && !U) tell(NEED_PREP);
};

// 도구줄 '시간 줄이기' 창(#shrinkDlg): 원본 / 조금 짧게 / 핵심만, 발표 중 자동 줄이기. AI 점검이 있어야 쓰고, 없으면 안내와 'AI 점검' 단추만 보인다.
function setShrinkMode(m) {
  shrinkUnits();
  if (!U) return updShrinkUi();
  shr.mode = m; shr.on = shr.auto || m > 0;
  shr.pre = m ? modeLevels(U, m) : null;
  shr.asked = shr.h + ':' + shr.pt;  // 단계를 골랐으니 '줄인 대본으로 연습할까요?'를 다시 묻지 않는다
  if (!shr.lv.every((l, i) => l === (shr.pre?.[i] ?? 0))) setLevels(shr.pre || U.map(() => 0), 'mode');
  saveShrink(); updShrinkUi();
}
$('modeSeg').onclick = e => { const b = e.target.closest('[data-m]'); if (b && !b.disabled) setShrinkMode(+b.dataset.m); };
function updShrinkUi() {
  const text = $('text').value, p = loadPrep(), fit = prepFits(p, text), u = fit ? units(text, p.paras, spoken, must()) : null, r = rate();
  for (const b of $('modeSeg').children) { b.disabled = !u; b.setAttribute('aria-pressed', u ? +b.dataset.m === shr.mode : false); }
  $('shrinkPrep').hidden = !!u || !text.trim();
  const sb = $('shrinkBtn'), on = !!(u && shr.mode);
  sb.lastChild.textContent = on ? ' · ' + ['', '조금 짧게', '핵심만'][shr.mode] : '';
  sb.classList.toggle('mode', on);  // 좁은 화면은 단계 글을 숨기므로 테두리로도 알린다
  // 고른 단계에서 빼는 문장을 그어 보인다. 창이 열려 있을 때만 그린다(긴 대본이면 무겁다)
  const show = !!(u && shr.mode && $('shrinkDlg').open);
  $('prepCap').hidden = $('prepDiff').hidden = !show;
  updShrinkUi.s = null; sb.title = '';
  if (!u) { $('modeInfo').textContent = text.trim() ? 'AI 점검을 하면 고를 수 있어요.' : ''; return overBtn(); }
  const sec = lv => unitSec(u, lv, r), est = lv => mmss(sec(lv)), L = modeLevels(u, shr.mode);
  $('modeInfo').textContent = shr.mode ? `${['', '조금 짧게', '핵심만'][shr.mode]}: 예상 ${est(L)} (원본 ${est(u.map(() => 0))})` : `원본: 예상 ${est(u.map(() => 0))}`;
  if (on) { updShrinkUi.s = sec(L); sb.title = $('modeInfo').textContent; }
  overBtn();
  if (show) showDiff($('prepDiff'), '', '', strikes(text, u, L));
}
const unitSec = (u, lv, r = rate()) => Math.round(u.reduce((x, y, i) => x + y.len[lv[i]], 0) / r);  // 단계(lv)로 읽을 때 예상 초
// 목표를 넘으면 주황. 줄이기 단계를 골랐으면 그 단계의 예상 시간으로 본다
function overBtn() { $('shrinkBtn').classList.toggle('over', !!target && (updShrinkUi.s ?? updEst.s ?? 0) > target * 60); }
$('shrinkBtn').onclick = () => { $('shrinkDlg').showModal(); updShrinkUi(); };
$('shrinkClose').onclick = () => $('shrinkDlg').close();
$('shrinkPrep').onclick = () => { $('shrinkDlg').close(); $('prepGo').click(); };


// 들어보기(시안): 편집 화면에서 지금 대본을 문장마다 소리 내어 읽어 준다(브라우저 음성 합성). 다시 누르거나 화면을 옮기면 멈춘다.
const TTS = 'speechSynthesis' in window ? speechSynthesis : null;
let hearing = 0;  // 읽는 중이면 읽기 번호(멈추면 0)
function stopHear() {
  if (!hearing) return;
  hearing = 0; TTS.cancel();
  $('listenBtn').setAttribute('aria-pressed', false); $('listenBtn').setAttribute('aria-label', '대본 들어보기'); $('listenBtn').lastChild.textContent = '들어보기';
}
$('listenBtn').hidden = !TTS;
$('listenBtn').setAttribute('aria-label', '대본 들어보기');
$('listenBtn').onclick = () => {
  if (hearing) return stopHear();
  const ss = paras($('text').value).flat().map(t => t.replace(MARK, ' ').trim()).filter(Boolean);
  if (!ss.length) return tell('먼저 대본을 쓰거나 붙여넣으세요.');
  const id = hearing = Date.now();
  $('listenBtn').setAttribute('aria-pressed', true); $('listenBtn').setAttribute('aria-label', '대본 들어보기 멈추기'); $('listenBtn').lastChild.textContent = '멈추기';
  TTS.cancel();
  ss.forEach((t, k) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'ko-KR';
    if (k === ss.length - 1) u.onend = u.onerror = () => { if (hearing === id) stopHear(); };
    TTS.speak(u);
  });
};
addEventListener('pagehide', stopHear);

// 원래 대본 보기(시안): 줄인 단위의 원문. 숨긴 문장은 흐리게 취소선을 긋는다. 편집 화면의 대본은 그대로다.
function showOrig(i) {
  const u = U?.[i];
  if (!u) return;
  const text = $('text').value, box = $('origText');
  box.replaceChildren();
  let o = u.s[0].a;
  for (const s of u.s) {
    box.append(text.slice(o, s.a));
    const x = document.createElement(s.top < shr.lv[i] ? 'del' : 'span');
    x.textContent = text.slice(s.a, s.b);
    box.append(x);
    o = s.b;
  }
  $('origDlg').showModal();
}
$('prompt').addEventListener('click', e => { const b = e.target.closest('button.orig'); if (b) showOrig(+b.dataset.u); });
$('origClose').onclick = () => $('origDlg').close();

// ---- 발표 점검: 모드, 구간 시간, 말 빠르기, 실시간 힌트, 목소리 분석, 기록 (계산은 check.js) ----
// 모드는 탭마다 sessionStorage ls.coach에 둔다. 새 탭은 늘 실전이라 전날 연습 모드가 교실 발표에 남지 않는다.
let coach = 'live';
try { coach = modeOf(sessionStorage.getItem('ls.coach')); } catch {}
// 이번 발표(t0)의 값. ls.talk에 같이 둔다(saveTalk). SU: 구간(자동 줄이기 단위), secOf: 보이는 문장 → 구간,
// acc: 구간마다 걸린·말한·대본 밖 시간과 글자 수(check.js newAcc), hs: 들은 음절, runKind: 모드(이어 하다 바꾸면 'mixed'),
// rd: 구간마다 말투 신호 수, cues: [[힌트, 경과 초]], runAud: 목소리 분석(null이면 안 함, { off: 꺼진 이유, at }), re: 발표 중 새로고침했나
// runT: 기록 번호(처음 시작한 때). t0는 질의응답 시간이나 긴 쉼만큼 뒤로 밀리므로 따로 둔다
let tx = [];  // 구간마다 그때 들은 확정 말(연습 결과의 '대본과 실제로 한 말'). acc와 같은 때 새로 시작한다
let SU = [], secOf = [], keyOf = [], acc = null, hs = newHear(), runKind = null, rd = [], cues = [], runAud = null, re = false, runT = 0;
// sidOf: 보이는 문장 → 문장 번호(sid: SU.flatMap(u => u.s) 순번, 숨긴 문장도 센다), peOf: 구간마다 계획 힘(1~3 | null)
// sentEv: 이번 발표에서 지금 문장이 바뀐 차례 [[performance.now(), sid | null(정지·질의응답·대본 끝), 옮긴 것]]. 머문 시간, 문장 앞 쉼, 녹음 듣기 자리에 쓴다(메모리만)
// runRec: 이번 발표를 녹음했나, runAgc: 자동 음량 조절이 꺼지지 않은 마이크로 쟀나(그러면 dB 비교를 하지 않는다)
let sidOf = [], peOf = [], sentEv = [], lastSid, runRec = false, runAgc = false;
// 메모리만: 말 빠르기 창(5초마다 한 줄), 판정 상태, 보이는 힌트, 높낮이·쉼 프레임(F), 켜진 분석(au)
let ring = [], ringT = 0, rdT = 0, pst = newPace(), pace = null, readNow = false, flatW = null, cst = newCue(), cueK = null, F = null, au = null, qst = newQuiet(), quiet = false;
let lastTick = Date.now(), resN = 0, recProbe = 0;  // resN: 받은 인식 결과 수(감시용), recProbe: 인식기 굶음으로 분석을 끈 때
let runs = [], runFull = false;  // runs: 이 대본의 최근 기록, runFull: 저장 공간이 모자라 저장하지 못함(정지 뒤 알림)
// keep: 구간 수만 바뀌었으면(show) 발표 정보는 두고 구간 값만 새로
function newRun(keep = false) {
  acc = newAcc(SU.length); rd = SU.map(() => 0); tx = SU.map(() => ''); F = au && frames(SU.length);  // 분석 중이면 새 구간 수로 이어 잰다
  if (keep) return;
  hs = newHear(); hs.base = -sessionNorm.length;  // 이번 인식 세션에서 이미 들은 말은 세지 않는다
  runT = t0; runKind = null; cues = []; runAud = null; re = false; ring = []; ringT = 0; rdT = 0; pst = newPace(); pace = null; readNow = false; cst = newCue();
  qst = newQuiet(); quiet = false; sentEv = []; lastSid = undefined; runRec = false; runAgc = false;
}
// 지금 구간: 목소리로 왔으면 마지막으로 읽기 시작한 어절의 문장(문단 끝까지 읽고 하는 대본 밖 말은 그 구간), 손이나 키워드로 옮겼으면
// 옮겨 간 어절의 문장(구간 첫 어절로 옮기고 읽기 전까지가 건너뛴 앞 구간에 들지 않게). 40ms마다 부르므로 위치와 대본이 그대로면 다시 찾지 않는다.
let secMemo = null, lastBy = null;  // lastBy: 마지막으로 커서를 옮긴 것 (setCur)
function secNow() {
  if (secMemo?.cur !== cur || secMemo.words !== words || secMemo.by !== lastBy) {
    const i = sentAt(words, cur + (lastBy === 'voice' ? 0 : 1));
    secMemo = { cur, words, by: lastBy, s: Math.max(0, Math.min(secOf[i] ?? 0, SU.length - 1)), key: !!keyOf[i], sid: sidOf[i] ?? null };
  }
  return secMemo.s;
}
const keyNow = () => (secNow(), secMemo.key);  // 지금 문장이 꼭 말할 문장인가
const nodbNow = () => runAgc || (F?.drift() ?? 0) > DRIFT;  // dB 비교를 믿지 못함: 자동 음량 조절이 켜졌거나 잡음 바닥이 6dB 넘게 움직였다
const sidNow = () => (secNow(), secMemo.sid);
const offNow = () => lastHeard - Math.max(lastMatch, lastAnchor, lastResume, lastMove) > 3000;  // 대본 밖(500ms 타이머의 off와 같은 기준)
// 지금 문장이 바뀌었으면 sentEv에 남긴다. 듣지 않거나 질의응답·대본 끝이면 null(그동안은 어느 문장에도 들지 않는다)
function markSent(stop = false) {
  const s = !stop && listening && t0 && !qaMode && !end && SU.length ? sidNow() : null;
  if (s === lastSid) return;
  lastSid = s;
  sentEv.push([performance.now(), s, lastBy]);
  if (sentEv.length > 20000) sentEv.shift();
}
const wallSum = () => acc ? acc.reduce((x, a) => x + a.wall, 0) : elapsed();  // 결과 창 총 시간과 같은 기준(구간 걸린 시간 합)
// 발표 중 지금 구간의 누적. 시작 전, 질의응답 중, 대본 끝에 닿은 뒤(맺음말, 정지 뒤에 오는 확정 결과)면 없음 (걸린 시간을 더하는 coachTick과 같은 조건)
const accAt = () => listening && t0 && !qaMode && !end && acc?.[secNow()];
const elapsed = () => t0 ? Math.max(0, Math.floor(((end || Date.now()) - t0) / 1000)) : 0;  // 상태줄 경과(질의응답 시간 뺌)

// 500ms 타이머에서. 걸린 시간·말한 시간·대본 밖 시간을 지금 구간에 더하고, 5초마다 빠르기와 말투를 판정하고, 힌트를 정한다.
function coachTick(now, dt, sec, off, late, d) {
  const talking = listening && !qaMode && t0 && !end && acc;
  if (talking) tickAcc(acc, secNow(), dt, { talk: now - lastHeard < 3000, off });
  const rest = S.s.length - cur, hold = paceHold({ sec, off, qa: qaMode, now, lastMove, rest, r0, recOn, recOff });
  if (talking && now - ringT >= 5000) {
    ringT = now;
    const sum = k => acc.reduce((x, a) => x + a[k], 0);
    ringPush(ring, [sum('talk'), sum('heard'), sum('chars'), sum('anch'), ads.at(-1)?.id ?? 0]);  // 애드리브는 번호로 센다(목록은 50개에서 멈춤)
    const r = speechRate(ring), lv = au && F ? F.live(performance.now()) : null;
    flatW = lv?.flat ?? null;
    pace = paceStep(pst, r, now, { hold, goal: target * 60, sec, rest, d });
    quiet = coach === 'practice' && quietStep(qst, lv, now, { hold, nodb: nodbNow(), calm: peOf[secNow()] === 1 });  // '크게'는 연습에서만
    readNow = coach !== 'read' && readSignal(ring, flatW, !!au);  // 리딩은 읽는 것이 목적이라 말투 신호를 세지 않는다
    if (readNow && now - rdT >= 60000) { rdT = now; rd[secNow()]++; }  // 결과 창에는 60초에 많아야 한 번 센다
  }
  // 인식기가 다시 켜지는 짧은 틈('연결 중')에는 두고(판정은 paceHold가 멈춤), '다시 듣기'(4초)나 대본 끝이면 지운다
  const hide = off || qaMode || !listening || stuck() || !!end;
  showCue(cueStep(cst, { mode: coach, on: fbOn(), pace, quiet, read: readNow, late, shrinkOn: shr.auto && !!U, hold, hide }, now), sec);
}
// 상태줄 작은 칸의 힌트. 바뀔 때만 고치고, 켤 때 결과용으로 남긴다.
function showCue(c, sec = 0) {
  const k = c?.k ?? null, el = $('cue'), w = c?.word ?? '';
  if (k !== cueK) {
    if (k) cues.push([k, sec]);
    cueK = k;
  }
  if (el.textContent !== w) el.textContent = w;
  el.classList.toggle('dim', !!c?.dim);
}

// 발표 점검 모드: [연습] 탭은 연습, [실전] 탭은 실전(탭이 정한다)
function setCoach(m) {
  const was = coach;
  coach = modeOf(m);
  try { sessionStorage.setItem('ls.coach', coach); } catch {}
  showCoach();
  if (was !== coach && !editing()) renderFb();  // 연습 ↔ 실전: 보이는 피드백이 다르다
}
function showCoach() {
  document.body.classList.toggle('keymark', fbOn());  // 발표 화면의 꼭 말할 문장 밑줄(실전은 '피드백'을 켰을 때)
  $('fbBtn').setAttribute('aria-pressed', liveFb);
  $('resBtn').hidden = listening || qaMode || !runs.length;  // 지난 결과는 정지한 동안에만
  if (!listening) micRest();
}
$('resBtn').onclick = () => openCheck();

// ---- 목소리 분석: PC Chrome에서 인식기와 따로 마이크를 하나 더 열어 높낮이·쉼·크기·끝 흐림·강조를 잰다 (소리는 저장하지 않는다) ----
// 인식기는 건드리지 않는다. 부딪치면 분석만 끄고, 멈춘 인식기는 기존 '다시 듣기'가 맡는다.
const devKind = () => deviceKind(navigator, matchMedia('(pointer: coarse)').matches, !!window.AudioContext);
const getJ = k => { try { const v = JSON.parse(store.get(k)); return v && typeof v === 'object' ? v : null; } catch { return null; } };
// 목소리 분석: PC Chrome의 연습은 켜고(홈 › 설정에서 끈다) 실전은 끈다. 인식기와 부딪친 브라우저는 막힘으로 적어 두고 켜지 않는다
function audioWant(m = coach) {
  const key = browserKey(navigator);
  return audioDefault(devKind(), m, getJ('ls.audio'), !!(key && getJ('ls.audioBlock')?.[key]));
}
const MIC = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };  // 분석은 원래 소리로(발표 화면과 읽기 시험)
// 이 브라우저(brand + 주버전)에서 분석이 막힌다고 적는다. 업데이트하면 키가 달라 다시 시험한다.
function setBlock(v) {
  const key = browserKey(navigator);
  if (key) store.set('ls.audioBlock', JSON.stringify({ ...getJ('ls.audioBlock'), [key]: v }));
}
function startAudio() {
  if (au || qaMode || !listening || !SU.length || devKind() !== 'desktop' || !audioWant()) return;
  let me;
  try {
    me = au = { ctx: new AudioContext(), b: [], c: null, w: newWatch() };  // b: 감시용 1초 칸(최근 8개), c: 채우는 칸
    me.ctx.resume().catch(() => {});
  } catch { au = null; return; }
  F ??= frames(SU.length);
  runAud ??= { off: null, at: null };
  navigator.mediaDevices.getUserMedia({ audio: MIC }).then(stream => {
    me.stream = stream;
    if (au !== me) return stream.getTracks().forEach(t => t.stop());  // 기다리는 사이 정지했다
    if (runAud?.off) runAud = { off: null, at: null };  // 이어 한 발표에서 다시 켜졌다. 꺼져 있던 사이 구간은 높낮이 없이 보인다
    const ctx = me.ctx, an = ctx.createAnalyser(), tr = me.tr = stream.getAudioTracks()[0], set = tr?.getSettings?.() || {};
    an.fftSize = ctx.sampleRate > 48000 ? 4096 : 2048;  // 48kHz 넘게 받으면 창을 늘려야 낮은 목소리를 잡는다
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    me.iv = setInterval(() => { an.getFloatTimeDomainData(buf); audioFrame(me, buf); }, 40);
    if (set.autoGainControl === true) runAgc = true;  // 자동 음량 조절이 켜졌다고 알려 주면 이번 발표는 크기를 견주지 않는다(알려 주지 않으면 잡음 바닥 움직임으로 본다)
    startRec(me, stream);
  }, () => { if (au === me) stopAudio('denied'); });
}
// 40ms마다 프레임 하나. 1초마다 감시: 분석기 말소리, 인식 결과 수, 들은 음절, 최대 dB, 바닥, 모두 0
function audioFrame(me, buf) {
  const t = performance.now(), r = F.push(buf, me.ctx.sampleRate, t, secNow(), keyNow(), sidNow(), offNow());
  // 탭이 숨으면 Chrome이 40ms 타이머를 1초 넘게 늦춰 1초 칸에 프레임이 한두 개뿐이다. 그런 칸으로는 충돌을 판정하지 않는다
  if (document.hidden) { me.b = []; me.c = null; return; }
  const c = me.c ??= { t, sp: 0, mx: -Infinity, fl: 0, res: resN, hn: hs.n };
  if (r.on) c.sp += 0.04;
  c.mx = Math.max(c.mx, r.db); c.fl = r.floor;
  if (t - c.t < 1000) return;
  me.b.push({ sp: c.sp, res: resN - c.res, hn: hs.n - c.hn, mx: c.mx, fl: c.fl, z: c.mx < -150 });  // 샘플이 모두 0이면 -180dB
  if (me.b.length > W_WIN) me.b.shift();
  me.c = null;
  const why = watchdog(me.w, me.b, { recOn, muted: !!me.tr?.muted, ended: me.tr?.readyState === 'ended' });
  if (why) stopAudio(why);
}
// why: 'stop' | 'qa' | 'edit' | 'load' | 'hide'(끝냄) 또는 'rec?' | 'audio' | 'lost' | 'denied'(문제로 꺼짐, 결과 창에 적는다)
// 막힘으로 적는 것은 'audio'(바로)와 'rec?'(끄자 5초 안에 인식이 풀리면)뿐이다. 'lost'(마이크를 뽑거나 장치에서 끔)는 인식기와 부딪친 것이 아니다
function stopAudio(why) {
  const me = au;
  if (!me) return;
  au = null; flatW = null;
  clearInterval(me.iv);
  if (me.rec) stopRec(me.rec);  // 트랙을 멈추기 전에 녹음을 끝낸다(조각 하나가 저장된다)
  me.stream?.getTracks().forEach(t => t.stop());
  me.ctx.close().catch(() => {});
  if (!['rec?', 'audio', 'lost', 'denied'].includes(why)) return;
  // 대본 끝까지 간 뒤면 빠진 값이 없다. 때는 결과 창의 총 시간과 같은 기준(구간 걸린 시간 합, 멈춘 시간 뺌)
  if (!end) runAud = { off: why, at: wallSum() };
  if (why === 'audio') setBlock('audio');
  if (why === 'rec?') recProbe = Date.now();
}

// ---- 내 읽기 속도: 정해진 글(READ_TEST)을 소리 내어 읽고 말 빠르기와 말하는 방식을 잰다 ----
// 발표용 인식기와 상태(talk, runs, cur)는 건드리지 않고 인식기를 따로 하나 만든다(start()/stop()은 기록·코칭까지 바꾼다).
// 결과: ls.rate { s: 말한 초, m: 음절, by: 'test', t }(rate()가 그대로 쓴다), ls.readTest { t, r, v: voiceSum | null, why: v가 없는 까닭 }.
// 그 뒤에 시작한 연습이 60초를 넘으면 그 빠르기가 ls.rate를 덮는다(가장 최근 값). 출처 줄이 어느 쪽인지 말한다.
// 자리는 홈 '내 발표' 탭의 '내 말하기' 섹션(창이 아니다). 시간 줄의 '예상'과 새 발표 만들기의 '내 읽기 속도 재기'는 여기로 온다
const TL = spoken(READ_TEST), SP_MAX = 180e3, SP_FIN = 1500, SP_QUIET = 1500, SP_STARVE = 5000;
let sp = null;  // 재는 중 { rec, h: 들은 음절, len, resFinal, pts: [[ms, 들은 음절]], t0, last: 마지막 결과 때, err, a: 목소리 분석, iv, fin, go, wl }
function openSpeed() {
  openHome();
  $('spTitle').focus(); $('spSec').scrollIntoView({ block: 'start' });
  $('spSec').classList.add('flash'); setTimeout(() => $('spSec').classList.remove('flash'), 1600);  // 어디로 왔는지 잠깐 테두리로
  spSay('예상 시간과 AI 대본 길이는 이 빠르기로 계산해요.' + (getJ('ls.rate')?.by === 'test' ? '' : ' 1분 읽고 재면 더 정확해져요.'));
}
const spSay = t => { $('spMsg').textContent = t; if (t) tell(t); };  // 줄이 카드 밖 아래라 토스트로도 올린다
// v: 'dash' 결과 | 'run' 읽는 중 | 'fail' 못 잼. quiet가 아니면 바뀐 화면의 첫 자리로 포커스를 옮긴다(누른 단추가 숨어 포커스가 빠지지 않게)
function spView(v, quiet) {
  $('spDash').hidden = v !== 'dash'; $('spTest').hidden = v === 'dash';
  $('spEnd').textContent = v === 'run' ? '다 읽었어요' : '다시 읽기';
  if (quiet) return;
  if (v === 'dash') return $('spTitle').focus();
  $('spTest').scrollIntoView({ block: 'start' }); $('spEnd').focus({ preventScroll: true });  // 폰에서도 시험 글이 위에서부터 보이게
}
// 홈을 닫거나 다른 탭으로 가면 재던 것을 버리고 결과 화면으로 되돌린다(못 잰 화면도. 다시 오면 시험 글이 아니라 결과가 보이게)
const spQuit = () => { spStop(); spSay(''); if (!$('spTest').hidden) spView('dash', true); };
function spStart() {
  if (!SR) { spSay(NO_SR); return $('spMsg').scrollIntoView({ block: 'nearest' }); }  // 폰에서는 안내가 단추보다 한참 아래라 보이게
  stopHear(); edAudio.pause();  // 들어보기·녹음 소리를 시험 인식기가 듣지 않게
  spStop();
  spSay(''); tell('');  // 남은 토스트가 시험 글과 단추를 가리지 않게
  const me = sp = { h: newHear(), len: 0, resFinal: 0, pts: [], t0: Date.now(), last: Date.now(), err: false };
  me.a = spAudio();  // 누른 동작 안에서 연다(AudioContext)
  const r = me.rec = new SR();
  r.lang = 'ko-KR'; r.continuous = true; r.interimResults = true;
  r.onresult = e => {
    if (sp !== me) return;
    if (e.results.length < me.resFinal) { hearReset(me.h, me.len); me.len = 0; }  // 세션 안에서 결과 목록이 새로 시작됐다(initRec과 같다)
    me.resFinal = e.results.length;
    let t = '';
    for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (!e.results[i].isFinal && me.resFinal > i) me.resFinal = i; }
    const nt = norm(t);
    me.len = nt.length; me.last = Date.now();
    if (hearStep(me.h, me.len) > 0) me.pts.push([me.last, me.h.n]);
    me.a.sp = 0;
    $('spProg').value = Math.min(1, me.h.n / TL);
    // 끝말까지 들었으면 1.5초 조용할 때 끝낸다. 문장 사이 쉼에 끝나지 않게 끝말을 본다(못 들으면 '다 읽었어요'나 3분 상한)
    clearTimeout(me.fin);
    if (nt.endsWith(TEST_END) || me.h.n >= TL) me.fin = setTimeout(() => sp === me && spDone(), SP_FIN);
  };
  r.onend = () => {
    hearReset(me.h, me.len); me.len = 0; me.resFinal = 0;
    if (sp === me) setTimeout(() => { if (sp === me) try { r.start(); } catch {} }, me.err ? 1000 : 0);  // 크롬이 혼자 끝내도 이어서 듣는다
    me.err = false;
  };
  r.onerror = e => {
    if (sp !== me || e.error === 'no-speech' || e.error === 'aborted') return;
    me.err = true;
    if (e.error === 'audio-capture' && me.a.ctx) return spMute(me.a, '말하는 방식을 재는 마이크가 음성 인식과 부딪쳐서 껐어요.');  // 분석만 끄면 1초 뒤 다시 듣는다
    spStop(); spView('fail'); spSay(recErr(e.error));
  };
  try { r.start(); } catch {}
  navigator.wakeLock?.request('screen').then(l => sp === me ? me.wl = l : l.release(), () => {});  // 편집 화면에서는 keepAwake가 잡지 않는다
  me.iv = setInterval(() => {
    if (Date.now() - me.t0 > SP_MAX) return spDone();
    // 분석용 마이크가 결과 없이 말소리를 5초 넘게 들으면 둘이 부딪친 것으로 보고 분석만 끈다(발표 화면 감시와 같은 뜻)
    if (me.a.iv && me.a.sp > SP_STARVE) spMute(me.a, '말하는 방식을 재는 마이크가 음성 인식과 부딪쳐서 껐어요.');
  }, 1000);
  // 분석기가 잡음 바닥을 잡게 1.5초 조용히 기다린 뒤 글을 밝힌다
  $('spProg').value = 0; $('spText').classList.add('wait');
  $('spHint').textContent = '잠깐 조용히 기다려 주세요…';
  me.go = setTimeout(() => { $('spText').classList.remove('wait'); $('spHint').textContent = '평소 발표하듯 소리 내어 읽어 주세요. 다 읽으면 저절로 끝나요.'; }, SP_QUIET);
  spView('run');
}
// 저장하지 않고 멈춘다. 멈춘 기록을 돌려준다(spDone이 계산한다)
function spStop() {
  const me = sp;
  if (!me) return null;
  sp = null;
  clearInterval(me.iv); clearTimeout(me.fin); clearTimeout(me.go);
  try { me.rec.abort(); } catch {}
  me.wl?.release().catch(() => {});
  spMute(me.a);
  $('spText').classList.remove('wait'); $('spHint').textContent = '';
  return me;
}
// 말하는 방식을 잴 수 없는 까닭(잴 수 있으면 '')
const spNo = () => devKind() !== 'desktop' ? 'PC Chrome에서 읽으면 높낮이·쉼·목소리 크기·문장 끝도 봐요.'
  : !audioWant('practice') ? '홈 › 설정에서 목소리 분석을 켜면 높낮이·쉼·목소리 크기·문장 끝도 봐요.' : '';
// PC Chrome에서 목소리 분석을 켰으면 마이크를 하나 더 열어 frames로 잰다(글 전체가 연습 결과의 구간 하나). 못 켜면 { why }. sp: 결과 없이 들은 말소리 ms
function spAudio() {
  const no = spNo();
  if (no) return { why: no };
  const a = { F: frames(1), sp: 0 };
  try { a.ctx = new AudioContext(); a.ctx.resume().catch(() => {}); } catch { return { why: '이 브라우저에서는 말하는 방식을 재지 못해요.' }; }
  navigator.mediaDevices.getUserMedia({ audio: MIC }).then(stream => {
    a.stream = stream;
    if (!a.ctx) return spMute(a);  // 기다리는 사이 끝났다
    const an = a.ctx.createAnalyser();
    an.fftSize = a.ctx.sampleRate > 48000 ? 4096 : 2048;
    a.ctx.createMediaStreamSource(stream).connect(an);
    a.agc = stream.getAudioTracks()[0]?.getSettings?.().autoGainControl === true;
    const buf = new Float32Array(an.fftSize);
    a.iv = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      if (a.F.push(buf, a.ctx.sampleRate, performance.now()).on) a.sp += 40;
    }, 40);
  }, () => spMute(a, '마이크를 열지 못해 말하는 방식은 재지 못했어요.'));
  return a;
}
function spMute(a, why) {
  if (!a) return;
  if (why) a.why = why;
  clearInterval(a.iv); a.iv = null;
  a.stream?.getTracks().forEach(t => t.stop());
  a.ctx?.close().catch(() => {}); a.ctx = null;
}
function spDone() {
  const me = spStop();
  if (!me) return;
  const res = testRate(me.pts, TL);
  if (res.why) {
    spView('fail');
    return spSay({ cover: '글을 거의 끝까지 읽어야 잴 수 있어요. 다시 읽어 주세요.', short: '조금 더 길게 읽어 주세요.', odd: '소리가 고르게 들리지 않았어요. 조용한 곳에서 다시 읽어 주세요.' }[res.why]);
  }
  const a = me.a, v = a.F && !a.why ? voiceSum(a.F.secs(), a.agc || (a.F.drift() ?? 0) > DRIFT) : null, t = Date.now();
  store.set('ls.rate', JSON.stringify({ s: res.s, m: res.m, by: 'test', t }));
  store.set('ls.readTest', JSON.stringify({ t, r: res.r, v, why: v ? '' : a.why || '목소리를 충분히 받지 못해 말하는 방식은 재지 못했어요.' }));
  updEst(); renderCards(); renderHome(); spView('dash');  // 시간 줄·문단 카드·발표 카드의 예상도 새 속도로
  spSay('내 속도를 쟀어요. 예상 시간과 AI 대본 길이를 이 속도로 계산해요.');
}
function renderSpeed() {
  const lr = getJ('ls.rate'), last = getJ('ls.readTest'), r = rate(), day = t => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  $('spSrc').textContent = lr?.by === 'test' ? `읽기 시험 · ${day(lr.t)}` : lr?.s ? '최근 연습에서 잰 빠르기' : '아직 안 쟀어요 · 보통 빠르기로 계산해요';
  $('spR').replaceChildren(String(Math.round(r * 60)), mk('small', ' 음절/분'));
  $('spMark').style.left = `${Math.min(100, Math.max(0, (r - TEST_LO) / (TEST_HI - TEST_LO) * 100))}%`;
  $('spPace').textContent = { 느림: '느린 편이에요', 보통: '보통 빠르기예요', 빠름: '빠른 편이에요' }[paceWord(r)] + (r > PACE_NEWS ? ' · 뉴스 아나운서보다 빨라요' : '');
  $('spGo').textContent = last ? '다시 재기' : '1분 읽고 내 속도 재기';
  $('spGo').className = '';  // 홈의 강조 단추는 '새 발표 만들기' 하나만(무엇부터 할지 헷갈리지 않게)
  $('spCards').hidden = !last?.v;
  $('spCards').replaceChildren(...(last?.v ? voiceCards(last.v).map(statBox) : []));
  $('spWhy').textContent = !last ? spNo() || '읽기 시험을 하면 높낮이·쉼·목소리 크기·문장 끝도 봐요.' : last.v ? `${day(last.t)} 읽기 시험에서 쟀어요. 기준은 추정이라 참고만 해 주세요.` : last.why;
}
// 빠르기 눈금: 띠 폭을 결과 창 기준값(느림 4.0, 빠름 5.5)에 맞춘다
[PACE_SLOW - TEST_LO, PACE_FAST - PACE_SLOW, TEST_HI - PACE_FAST].forEach((w, i) => { $('spScale').children[i].style.flexGrow = w; });
$('spText').textContent = READ_TEST;
$('est').onclick = $('spOpen').onclick = openSpeed;
$('spGo').onclick = spStart;
$('spEnd').onclick = () => sp ? spDone() : spStart();
$('spBack').onclick = () => { spStop(); spSay(''); spView('dash'); };

// ---- 연습 녹음: 목소리 분석 스트림을 그대로 녹음한다(마이크를 더 열지 않는다). 리딩·연습에서 '가'의 '연습 녹음'이 켜져 있을 때만 ----
// 시작~정지 한 번이 조각 하나다. requestData()나 timeslice를 쓰면 Chrome이 WebM 길이를 0.001초로 적어 되감기가 안 되므로 정지할 때 한 번에 받는다.
// 새로고침하면 하던 조각은 저장되지 않는다(정지해야 파일이 닫힌다). 저장소는 IndexedDB 'livescript-rec'(같은 출처의 다른 Pages 사이트와 겹치지 않는 이름)
// 키 `${대본 id}:${runT}:${조각 시작 Date.now()}`, 값 { blob, ms: 길이, marks: [[ms, sid, 구간]] }. 기록(runs)에서 빠진 발표의 조각은 gcTakes가 지운다
const REC_MAX_MS = 60 * 60e3, REC_TYPE = 'audio/webm;codecs=opus';
const recWant = () => store.get('ls.rec') !== '0' && coach !== 'live';  // 연습은 녹음(홈 › 설정에서 끈다), 실전은 녹음하지 않는다
let recSaving = 0, recFail = false;  // 저장 중인 조각 수, 저장 실패를 알렸나(한 번만)
function startRec(me, stream) {
  if (!recWant() || !runT || !window.MediaRecorder || me.rec) return;
  let mr;
  try { mr = new MediaRecorder(stream, { ...(MediaRecorder.isTypeSupported(REC_TYPE) && { mimeType: REC_TYPE }), audioBitsPerSecond: 32000 }); mr.start(); }
  catch { return; }
  const r = me.rec = { mr, chunks: [], key: `${lib.cur}:${runT}:${Date.now()}`, id: lib.cur, t0: runT, at: performance.now(), mark: [0, sidNow(), secNow()] };
  mr.ondataavailable = e => { if (e.data.size) r.chunks.push(e.data); };
  mr.onstop = () => saveSeg(r);
  r.cap = setTimeout(() => { if (mr.state !== 'inactive') { stopRec(r); tell('녹음은 한 번에 60분까지만 해요. 그 뒤는 녹음하지 않았어요.'); } }, REC_MAX_MS);
  runRec = true;
  if (!store.get('ls.recTold')) { store.set('ls.recTold', '1'); tell('연습을 녹음하고 있어요. 녹음은 이 기기에만 남아요. 끄려면 홈 › 설정에서 꺼 주세요.', { stay: true }); }
}
// 녹음을 끝낸다. 녹음하던 동안 문장이 바뀐 때(sentEv)를 조각 안 시각으로 바꿔 지금 둔다(파일은 onstop에서 오는데 그때는 대본을 바꿨을 수 있다)
function closeMarks(r) {
  if (r.marks) return;
  const end = performance.now();
  r.ms = Math.round(end - r.at);
  r.marks = [r.mark, ...sentEv.filter(([t]) => t > r.at && t <= end).map(([t, sid]) => [Math.round(t - r.at), sid, sid == null ? null : sidSec(sid)])];
}
function stopRec(r) {
  clearTimeout(r.cap);
  if (r.mr.state === 'inactive') return;
  closeMarks(r);
  r.wait = true; recSaving++;
  try { r.mr.stop(); } catch { r.wait = false; recSaving--; }
}
// 조각 저장. 그사이 이 대본의 기록을 지웠으면(그 발표가 기록에도 지금 발표에도 없으면) 버린다
async function saveSeg(r) {
  clearTimeout(r.cap);
  closeMarks(r);  // 장치가 끊겨 녹음이 혼자 멈췄으면 지금 시각까지
  try {
    if (!r.chunks.length || (r.id === lib.cur && r.t0 !== runT && !runs.some(x => x.t0 === r.t0))) return;
    await segPut(r.key, { blob: new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' }), ms: r.ms, marks: r.marks });
  } catch (e) {
    console.warn('녹음 저장 실패', e);
    if (!recFail) { recFail = true; tell('녹음은 저장하지 못했어요. 저장 공간이 모자라거나 이 창에서는 저장할 수 없어요. 연습 기록은 남아요.'); }
  } finally {
    if (r.wait) { r.wait = false; recSaving--; }
    if ($('checkDlg').open) renderTake(true);  // 정지하자마자 열린 결과 창에 녹음이 생겼다
  }
}
// sid → 구간 번호(지금 SU 기준)
const sidSec = sid => { let o = 0; for (const [i, u] of SU.entries()) { if (sid < o + u.s.length) return i; o += u.s.length; } return null; };

let dbp = null;
function idb() {
  return dbp ??= new Promise((ok, no) => {
    const q = indexedDB.open('livescript-rec', 2);
    q.onupgradeneeded = () => { for (const n of ['segs', 'media']) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n); };
    q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); dbp = null; }; ok(d); };
    q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
  }).catch(e => { dbp = null; throw e; });
}
// f(store)가 돌려준 요청의 결과를 거래가 끝난 뒤 돌려준다
async function idbDo(mode, f, name = 'segs') {
  const d = await idb();
  return new Promise((ok, no) => {
    const tx = d.transaction(name, mode), q = f(tx.objectStore(name));
    tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error);
  });
}
const keyRange = p => IDBKeyRange.bound(p, p + '\uffff');
const segPut = (k, v) => idbDo('readwrite', st => st.put(v, k));
const segDel = p => idbDo('readwrite', st => st.delete(keyRange(p))).catch(() => {});
// 부가자료(media): `${대본 id}:slides` → { kind, name, slides: [{ n, title, body }] }, `${id}:thumb:${n}` → PDF 쪽 그림 Blob, `${id}:img:${질문 id}` → 답에 붙인 그림 Blob
const media = (mode, f) => idbDo(mode, f, 'media');
const mediaPut = (k, v) => media('readwrite', st => st.put(v, k));
const mediaGet = k => media('readonly', st => st.get(k)).catch(() => null);
const mediaDel = p => media('readwrite', st => st.delete(keyRange(p))).catch(() => {});
const mediaKeys = p => media('readonly', st => st.getAllKeys(keyRange(p))).catch(() => []);
// 이 발표(대본 id, t0)의 조각들 [{ key, blob, ms, marks }] (오래된 것부터). 저장소를 못 열면 []
async function segsOf(id, t0) {
  try {
    const p = `${id}:${t0}:`, [ks, vs] = await Promise.all([idbDo('readonly', st => st.getAllKeys(keyRange(p))), idbDo('readonly', st => st.getAll(keyRange(p)))]);
    return ks.map((key, i) => ({ key, ...vs[i] })).filter(g => g.blob instanceof Blob && Array.isArray(g.marks));
  } catch { return []; }
}
// 기록(runs)에 없는 발표의 조각과 지운 대본의 조각을 지운다. 지금 발표(runT)는 남긴다(20초가 안 돼 아직 기록이 없어도 이어 할 수 있다)
async function gcTakes() {
  try {
    const keep = new Set([...runs.map(r => r.t0), runT].map(String)), ids = new Set(lib.list.map(e => e.id)), id = lib.cur;
    for (const k of await idbDo('readonly', st => st.getAllKeys())) {
      const [a, t] = String(k).split(':');
      if (!ids.has(a) || (a === id && !keep.has(t))) await idbDo('readwrite', st => st.delete(k));
    }
  } catch {}
}

// 녹음 듣기. 결과 창은 #cAudio(재생 막대), 편집 카드는 edAudio를 쓴다. 조각 하나를 [from, to]초만 듣고 멈춘다(timeupdate). objectURL은 창을 닫거나 대본을 바꿀 때 놓는다
const edAudio = new Audio(), urls = new Map();
const urlOf = g => { if (!urls.has(g.key)) urls.set(g.key, URL.createObjectURL(g.blob)); return urls.get(g.key); };
function freeUrls() { for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); }
// 듣기 끝 자리(to)는 그 자리에 닿거나, 사용자가 멈추거나(끝까지 가서 멈춘 것은 빼고) 창을 닫으면 지운다. 남으면 나중에 전체를 들을 때 엉뚱한 곳에서 멈춘다
for (const el of [edAudio, $('cAudio')]) {
  el.addEventListener('timeupdate', () => { if (el.dataset.to && el.currentTime >= +el.dataset.to) el.pause(); });
  el.addEventListener('pause', () => { if (!el.ended) delete el.dataset.to; if (!el.dataset.busy) setPlaying(null); });  // busy: 다른 조각으로 갈아 끼우는 중의 pause는 넘긴다
  el.addEventListener('ended', () => setPlaying(null));
}
const ready = el => new Promise(ok => { if (el.readyState >= 1) return ok(); el.addEventListener('loadedmetadata', ok, { once: true }); el.addEventListener('error', ok, { once: true }); });  // 못 읽는 조각이면 play()가 거절돼 표시가 돌아온다
// btn: 누른 듣기 단추(재생 중 표시). 없으면(구간 띠 등) 표시를 지운다
async function playClip(t0, has, el = $('cAudio'), btn = null) {
  const segs = await segsOf(lib.cur, t0), c = clip(segs, has);
  if (!c) return tell('녹음에서 이 부분을 찾지 못했어요.');  // 아직 아무것도 바꾸지 않았다(다른 단추가 재생 중일 수 있다)
  const g = segs[c.i], u = urlOf(g);
  el.dataset.busy = '1'; setPlaying(btn);
  if (el.getAttribute('src') !== u) { el.src = u; el.dataset.seg = c.i; }
  await ready(el);
  el.currentTime = c.from; el.dataset.to = c.to;
  delete el.dataset.busy;
  el.play().catch(() => { if (playing === btn) setPlaying(null); });  // 다른 단추로 넘어가며 거절된 것이면 그 단추 표시는 둔다
}
// 결과 창 맨 위 녹음 줄. 고른 기록이 바뀔 때만 src를 바꾼다(목표 시간을 고쳐 다시 그려도 듣던 것이 끊기지 않게). 조각이 여럿이면 끝나면 다음 조각
let takeSeq = 0, takeSegs = [];
async function renderTake(force = false) {
  const [run] = runPair(), el = $('cAudio'), box = $('cTake'), my = ++takeSeq;
  if (!run?.rec) { box.hidden = true; el.pause(); el.dataset.t0 = ''; return; }
  if (!force && el.dataset.t0 === String(run.t0)) return;
  const segs = await segsOf(lib.cur, run.t0);
  if (my !== takeSeq) return;
  box.hidden = false; takeSegs = segs;
  const tot = segs.reduce((x, g) => x + g.ms, 0);
  $('cTakeMsg').textContent = !segs.length ? (recSaving ? '녹음을 정리하고 있어요…' : '녹음을 찾지 못했어요. 새로고침하기 전에 하던 녹음은 남지 않아요.')
    : `연습 녹음 ${mmss(tot / 1000)}` + (segs.length > 1 ? ` · 정지했다 이어 한 ${segs.length}조각을 이어서 들려 줘요` : '') + ' · 이 기기에만 남아요';
  el.hidden = !segs.length;
  if (segs.length && el.dataset.t0 !== String(run.t0)) { el.src = urlOf(segs[0]); el.dataset.seg = 0; }
  el.dataset.t0 = segs.length ? run.t0 : '';
  renderMarks();
}
// 녹음 아래 구간 띠: 지금 조각에서 같은 구간이 이어진 자리마다 칸 하나. 누르면 그 자리부터 듣고, 재생하면 지금 구간 칸과 구간 줄에 불이 들어온다.
// 화면 위치가 말보다 약 1초 늦어서(clip과 같은 값) 문장 표시보다 1초 앞을 그 구간으로 본다
const LAG_S = 1;
function segSpans(g) {
  const out = [];
  for (const [ms, , sec] of g?.marks ?? []) {
    const last = out.at(-1);
    if (last && last.to == null && last.sec === sec) continue;
    if (last && last.to == null) last.to = ms;
    if (sec != null) out.push({ sec, from: ms, to: null });
  }
  if (out.at(-1)?.to == null && out.length) out.at(-1).to = g.ms;
  return out.map(x => ({ sec: x.sec, from: Math.max(0, x.from / 1000 - LAG_S), to: Math.max(0, x.to / 1000 - LAG_S) }));
}
function renderMarks() {
  const [run] = runPair(), el = $('cAudio'), g = takeSegs[+el.dataset.seg || 0], box = $('cMarks');
  if (!run?.rec || !g?.ms) return box.replaceChildren();
  const bad = new Set(tips(run, Math.round(target * 60), 9).flatMap(x => x.s)), T = g.ms / 1000;
  box.replaceChildren(...segSpans(g).filter(x => x.to > x.from).map(x => {
    const b = mk('button', '', bad.has(x.sec) ? 'bad' : '');
    b.tabIndex = -1; b.dataset.i = x.sec; b.title = `${x.sec + 1}번 구간`;
    b.style.left = x.from / T * 100 + '%'; b.style.width = (x.to - x.from) / T * 100 + '%';
    b.onclick = () => { setPlaying(null); delete el.dataset.to; el.currentTime = x.from; el.play().catch(() => {}); };
    return b;
  }));
}
function markNow() {
  const el = $('cAudio'), t = el.currentTime, sp = segSpans(takeSegs[+el.dataset.seg || 0]).find(x => t >= x.from && t < x.to), i = el.paused && !t ? -1 : sp?.sec ?? -1;
  for (const d of $('cSecs').children) d.classList.toggle('now', +d.dataset.i === i);
  for (const b of $('cMarks').children) b.classList.toggle('now', +b.dataset.i === i);
}
$('cAudio').addEventListener('timeupdate', markNow);
$('cAudio').addEventListener('loadedmetadata', renderMarks);
$('cAudio').addEventListener('ended', () => {
  const el = $('cAudio'), i = +el.dataset.seg + 1;
  if (el.dataset.to) { delete el.dataset.to; return; }  // 구간·문장 듣기가 조각 끝에서 끝났다. 다음 조각으로 넘어가지 않는다
  if (!takeSegs[i]) return;
  el.src = urlOf(takeSegs[i]); el.dataset.seg = i; el.play().catch(() => {});
});

// ---- 발표 점검 기록 (대본마다 sk('runs')에 최근 5회) ----
// 정지, 질의응답, 탭 숨김에서 저장한다(같은 발표면 바꿔 씀). 말한 시간 20초 미만이면 저장하지 않는다(check.js buildRun).
// 저장 공간이 모자라면 듣는 중에는 알리지 않고 runFull로 두었다가 정지 뒤 알린다.
// 구간 i의 보이는 대본(자동 줄이기로 숨긴 문장은 뺀다)
function secScript(i) {
  const text = $('text').value, lv = shr.on && U ? shr.lv[i] : 0;
  return SU[i].s.filter(x => x.top >= lv).map(x => text.slice(x.a, x.b)).join(' ');
}
// 꼭 말할 문장마다 기록 한 줄(check.js run.keys): 강조 단서(F.keys), 앞 쉼, 머문 시간 비, 들은 말로 본 말한 비율, 평가 기준 번호. p: 지금 대본에 맞는 발표 준비 | null
function keyData(text, lv, p) {
  const ms = new Set(must()), all = SU.flatMap((u, i) => u.s.map(x => ({ x, i }))), idOf = new Map(all.map((o, id) => [o.x, id]));
  const keys = ms.size ? all.flatMap((o, id) => ms.has(text.slice(o.x.a, o.x.b)) ? [id] : []).slice(0, KEYS) : [];
  if (!keys.length) return [];
  const fk = new Map((F?.keys() ?? []).map(k => [k.sid, k])), pz = F?.pauses() ?? [], vis = i => SU[i].s.filter(x => !lv || x.top >= lv[i]);
  const dw = dwell(sentEv, performance.now(), new Map(all.map((o, id) => [id, spoken(text.slice(o.x.a, o.x.b))])), new Set(keys));
  // 말한 비율: 구간 끝 문장의 확정 결과는 다음 구간에 들기 쉬워서 앞뒤 구간의 들은 말까지 같이 맞춘다
  const said = new Map();
  for (const i of new Set(keys.map(id => all[id].i))) {
    const near = [i - 1, i, i + 1].filter(j => j >= 0 && j < SU.length), ss = near.flatMap(vis);
    const r = sentSaid(ss.map(x => text.slice(x.a, x.b)), near.map(j => tx[j] || '').join(' '));
    ss.forEach((x, k) => { if (all[idOf.get(x)].i === i) said.set(idOf.get(x), r[k]); });
  }
  const first = new Map();
  for (const [t, sid, by] of sentEv) if (sid != null && !first.has(sid)) first.set(sid, { t, by });
  return keys.map(id => {
    const { x, i } = all[id], f = fk.get(id), e = first.get(id), t = text.slice(x.a, x.b);
    // 앞 쉼: 목소리로 그 문장에 왔을 때만. 구간 첫 문장은 문단 사이 쉼이 늘 있어 보지 않는다
    const pre = F && f?.n > 0 && e?.by === 'voice' && vis(i)[0] !== x ? prePause(pz, e.t) : null;  // 분석기가 그 문장을 들었을 때만(꺼진 뒤 문장은 못 잼)
    return { sid: id, s: i, w: t.replace(/\s+/g, ' ').slice(0, 20), db: f?.db ?? null, st: f?.st ?? null, n: f?.n ?? 0, pre, dw: dw.get(id) ?? null,
      sd: tx[i] != null && acc?.[i]?.wall ? said.get(id) ?? null : null, r: p ? rubNo(p, x.p, t) : 0 };
  });
}
// 꼭 말할 문장의 평가 기준 번호(1부터, 없으면 0): 발표 준비가 고른 핵심 문장이면 그 번호, 아니면 그 문단을 다루는 첫 내용 기준
function rubNo(p, para, t) {
  const k = p.keys?.find(k => k.t === t);
  if (k?.r) return k.r;
  const c = (p.crit ?? []).findIndex(c => c.kind === '내용' && c.ps.includes(para));
  return c + 1;
}
function saveRun() {
  if (!t0 || !acc || acc.length !== SU.length) return null;
  const text = $('text').value, lv = shr.on && U ? shr.lv : null, ad = SU.map(() => 0), origSec = SU.flatMap((u, i) => u.s.map(() => i));
  for (const g of ads) ad[origSec[Math.max(0, g.s ?? 0)] ?? 0]++;  // 애드리브의 앞 문장(원문 번호)이 든 구간
  const p = loadPrep(), fit = prepFits(p, text);
  const r = buildRun({
    t0: runT || t0, kind: runKind || coach, h: hashText(text), target: Math.round(target * 60), r0, el: elapsed(), pct: S.s.length ? Math.round(cur / S.s.length * 100) : 0,
    lv, re, audio: runAud, acc, aud: F?.secs() ?? null, emph: F?.emph() ?? null, rd, ad, cues, ai: null,
    info: SU.map((u, i) => ({ w: text.slice(u.s[0].a, u.s[0].a + 40).replace(/\s+/g, ' ').slice(0, 20), n: u.len[lv?.[i] ?? 0], lv: lv?.[i] ?? 0, pe: peOf[i] ?? null })),
    keys: keyData(text, lv, fit ? p : null), nodb: !!F && nodbNow(), pzm: F ? pauseMid(F.pauses()) : null,
    ph: fit ? p.t : 0, rh: fit && p.rub?.length ? hashText(p.rub.join('\n')) : '', rec: runRec,  // 그때의 발표 준비와 평가 기준(결과 창이 지금 것과 같을 때만 기준별로 묶는다)
  });
  if (!r) return null;
  runs = upsertRun(runs, r);
  runFull = !save(sk('runs'), saveRuns(runs));
  gcTakes();  // 기록에서 빠진 발표의 녹음
  // 구간마다 보인 대본과 들은 말도 같이 둔다(대본을 나중에 고쳐도 비교할 수 있게). 못 저장해도 연습 기록은 남는다
  store.set(sk('says'), JSON.stringify(addSays(readSays(store.get(sk('says'))), { t0: r.t0, secs: packSays(SU.map((_, i) => [secScript(i), tx[i] || ''])) }, runs.map(x => x.t0))));
  return r;
}

// ---- 발표 점검 결과 창 ----
// runSel: 고른 기록(t0)
let runSel = 0, coachCtl = null;
const coachMsg = t => { $('coachMsg').textContent = t; };
const mk = (tag, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
// 고른 기록과 바로 앞 기록 (없으면 가장 최근 것)
function runPair() {
  const i = runs.findIndex(r => r.t0 === runSel), k = i < 0 ? runs.length - 1 : i;
  return [runs[k] ?? null, runs[k - 1] ?? null];
}
const ruleTips = (run, goal) => tips(run, goal, 9).map(x => x.text);  // AI에는 화면의 3개보다 많이 준다

function openCheck(t) {
  runSel = t || 0;  // 없으면 가장 최근 기록
  coachMsg('');
  $('checkMsg').textContent = runFull ? FULL : '';
  runFull = false;
  renderCheck();
  if (!$('checkDlg').open) $('checkDlg').showModal();
}
// ---- 연습 결과: 대본과 실제로 한 말, 대본 수정 제안, 회차별 시간, 구간부터 연습 (계산은 compare.js) ----
let diffSec = -1;  // 결과 창에서 보고 있는 구간(-1이면 다르게 말한 곳이 가장 많은 구간)
// 연습마다 저장한 대본·들은 말을 비교한다. 이 연습(run)까지의 { says: 이 연습, cmp: 구간별 비교, per: 연습마다 바꿔 말한 것 }. 들은 말이 없으면 null
function compareOf(run) {
  const all = readSays(store.get(sk('says'))), mine = all.find(x => x.t0 === run.t0);
  if (!mine) return null;
  const upto = runs.filter(r => r.t0 <= run.t0).flatMap(r => all.filter(x => x.t0 === r.t0));
  const cmps = upto.map(compareRun);
  return { says: mine, cmp: compareRun(mine), per: cmps.map(c => swaps(c.flatMap(x => x.ops))) };
}
const ignored = () => { try { const v = JSON.parse(store.get(sk('sugIgnore'))); return Array.isArray(v) ? v : []; } catch { return []; } };
function renderCompare(run) {
  const c = compareOf(run), box = $('cDiffBox');
  $('cSug').replaceChildren(); box.hidden = !c;
  const sec = secRows(run, null, Math.round(target * 60));
  // 가장 많이 넘은 구간부터 연습(시안의 '2번 문단만 반복 연습')
  const worst = sec.map((r, i) => [r.bar.wall - r.bar.hi, i]).sort((a, b) => b[0] - a[0])[0];
  $('cRepeat').hidden = !(worst && worst[0] > 0 && run.secs.length > 1);
  if (!$('cRepeat').hidden) { $('cRepeat').textContent = `${worst[1] + 1}번 구간부터 연습`; $('cRepeat').onclick = () => startFromSection(worst[1]); }
  renderHist(run);
  if (!c) return;
  // 4번째 숫자 카드와 제안
  const sg = suggest(c.per, ignored()), n = c.cmp.reduce((x, y) => x + y.n, 0);
  const card = mk('div', '', 'stat');
  card.append(mk('div', '대본과 다르게 말한 곳', 'k'), mk('div', String(n), 'v'), mk('div', sg.length ? `대본 고칠 점 ${sg.length}개` : '대본 고칠 점 없음', 'note'));
  $('cStats').append(card);
  $('cSug').replaceChildren(...sg.map(g => sugCard(g.runs >= 2 ? `연습 ${g.runs}번 연속 이렇게 말했어요` : `이번 연습에서 ${g.n}번 이렇게 말했어요`, g.from, g.to,
    () => applySuggest(g, run), () => ignoreSug(g.k))));
  // 비교할 구간: 다르게 말한 곳이 있는 구간. 고르지 않았으면 가장 많은 구간
  const has = c.cmp.map((x, i) => [x.n, i]).filter(x => x[0] > 0);
  if (!has.length) { $('cDiffSec').replaceChildren(); $('cDiffTxt').textContent = '대본과 다르게 말한 곳이 없어요.'; return; }
  const pick = has.some(x => x[1] === diffSec) ? diffSec : has.sort((a, b) => b[0] - a[0])[0][1];
  $('cDiffH').textContent = `${pick + 1} · ${run.secs[pick]?.w || '구간'} — 대본과 실제로 한 말`;
  $('cDiffSec').replaceChildren(...c.cmp.flatMap((x, i) => x.n ? [(() => {
    const b = mk('button', `${i + 1}번 구간 (${x.n})`);
    b.setAttribute('aria-pressed', i === pick);
    b.onclick = () => { diffSec = i; renderCheck(); $('cDiffSec').querySelector('[aria-pressed=true]')?.focus(); };  // 전체를 다시 그린다(숫자 카드·고칠 점 카드가 겹치거나 빠지지 않게)
    return b;
  })()] : []));
  const out = [];
  for (const o of c.cmp[pick].ops) {
    if (o.t === '=') out.push(o.s, ' ');
    else if (o.t === '-') out.push(mk('del', o.s), ' ');
    else if (o.t === '+') out.push(mk('ins', o.w), ' ');
    else { const u = mk('u', o.s, 'chg'); u.title = `들은 말: ${o.w}`; out.push(u, ' '); }
  }
  $('cDiffTxt').replaceChildren(...out);
}
// 대본 고칠 점 카드: 까닭 한 줄, 바뀌는 곳(from → to, 없으면 생략), 바꾸기 / 그대로 두기
function sugCard(why, from, to, go, no, goLabel = '바꾸기') {
  const d = mk('div', '', 'sug'), row = mk('div', '', 'row'), g = mk('button', goLabel, 'go'), n = mk('button', '그대로 두기');
  g.onclick = go; n.onclick = no;
  row.append(g, n);
  d.append(mk('p', why, 'why'));
  if (from) { const c = mk('p', '', 'chg'); c.append(mk('del', from), ' → ', mk('ins', to)); d.append(c); }
  d.append(row);
  return d;
}
const ignoreSug = k => { store.set(sk('sugIgnore'), JSON.stringify([...ignored(), k])); renderCheck(); $('checkTitle').focus(); };
// 제안 반영: 지금 대본에서 모두 바꾸고 새 버전으로 남긴다. 대본에서 못 찾으면(그사이 고쳤으면) 알린다
function applySuggest(g, run) {
  const [t, n] = applyReplace($('text').value, g.from, g.to);
  if (!n) { $('checkMsg').textContent = `'${g.from}' 말을 대본에서 찾지 못했어요. 대본이 바뀐 것 같으면 직접 고쳐 주세요.`; return; }
  if (!snapshot('연습 제안 반영 전')) { $('checkMsg').textContent = NOKEEP; return; }
  setText(t, '연습 제안');
  snapshot('연습 제안 반영');
  store.set(sk('sugIgnore'), JSON.stringify([...ignored(), g.k]));  // 바꿨으니 같은 제안은 다시 하지 않는다
  renderCheck();
  $('checkMsg').textContent = `${n}곳을 바꿨어요: '${g.from}' → '${g.to}'. 새 버전으로 저장했어요.`;
}
// 구간 i부터 연습: 연습 모드로 발표 화면에 가서 그 구간의 첫 글자에 선다
function startFromSection(i) {
  $('checkDlg').close();
  if (qaMode) setQa(false);
  goTab('practice', true, () => jump(SU.slice(0, i).reduce((x, u, j) => x + u.len[shr.on && U ? shr.lv[j] ?? 0 : 0], 0)));
}

// 숫자 카드 하나(연습 결과와 내 읽기 속도): 이름, 값(단위), 아래 글(over면 주황)
function statBox(c) {
  const box = mk('div', '', 'stat'), v = mk('div', c.value, 'v');
  if (c.unit) v.append(mk('small', c.unit));
  box.append(mk('div', c.label, 'k'), v, mk('div', c.note, c.over ? 'note over' : 'note'));
  return box;
}
function renderCheck() {
  $('checkNoSr').hidden = !!SR;
  $('cRunBox').hidden = $('cDel').hidden = !SR;
  const [run, prev] = runPair(), goal = Math.round(target * 60);
  $('checkTitle').textContent = ({ live: '실전 결과', mixed: '발표 결과' })[run?.kind] ?? '연습 결과';
  $('cEmpty').hidden = !!run;
  $('cRunBox').hidden = $('cRun').hidden = !run;
  $('cDel').disabled = !runs.length && !runRec;  // 기록이 아직 없어도(20초 미만) 녹음은 지울 수 있게
  if (!SR || !run) { $('cTake').hidden = true; return; }
  runSel = run.t0;
  $('cRun').replaceChildren(...[...runs].reverse().map(r => new Option(runLabel(r), r.t0, false, r === run)));
  const sum = sumLines(run, prev, goal);
  if (!run.audio) sum.push(devKind() === 'desktop' ? (run.kind === 'live' ? '실전은 목소리 분석 없이 재요.' : '목소리 분석 없이 쟀어요. 홈 › 설정에서 켜면 높낮이·쉼·목소리 크기도 봐요.')
    : '이 브라우저에서는 높낮이·쉼·목소리 크기를 재지 않아요. PC Chrome에서 연습하면 볼 수 있어요.');
  $('cStats').replaceChildren(...statCards(run, prev, goal).map(statBox));
  renderCompare(run);
  renderEdits(run);
  const ns = $('cSug').children.length, sn = $('cStats').querySelector('.stat:nth-child(4) .note');
  $('cSugBox').hidden = !ns;
  if (sn) sn.textContent = ns ? `대본 고칠 점 ${ns}개` : '대본 고칠 점 없음';  // 바꿔 말한 제안과 AI 고칠 점을 같이 센다
  renderFixed(run, prev, goal);
  renderAdBox(run);
  renderTake();
  // 걸린 시간·평균 빠르기·대본 밖은 위 숫자 카드에 있으므로 글에서는 뺀다
  $('cSum').replaceChildren(...sum.slice(1).filter(t => !/^(평균 빠르기|대본 밖) /.test(t)).map(t => mk('p', t)));
  if (run.re && run.rec) $('cSum').append(mk('p', '새로고침하기 전에 하던 녹음은 남지 않아요.'));
  if (run.nodb) $('cSum').append(mk('p', '이번엔 소리 크기 비교를 하지 않았어요. 마이크 음량이 저절로 바뀌었을 수 있어요.'));
  const tone = toneLines(run);
  $('cTone').replaceChildren(...(tone.length ? [mk('h3', '읽는 말투'), ...tone.map((t, i) => mk('p', t, i ? 'small' : ''))] : []));
  renderKeys(run);
  // 다음에 해 볼 것. AI 결과가 있으면 그 자리를 AI 팁으로 바꾸고 규칙으로 찾은 것은 접어 둔다.
  const rule = tips(run, goal).map(x => {
    const [what, how] = splitTip(x.text), li = tipLi(run, what, how, x.s, tipRule(x.k));
    if (x.k === 'over' && !shr.auto && prepFits(loadPrep(), $('text').value)) { const b = mk('button', '자동 줄이기 켜기'); b.onclick = shrinkFromCheck; li.append(b); }
    return li;
  });
  const ai = run.ai, at = ai?.tips.length ? ai.tips : null;  // 고칠 점만 온 답이면 규칙 팁을 그대로 보인다
  $('cTipsH').textContent = at ? 'AI 코칭' : '다음에 해 볼 것';
  $('cAiSum').textContent = ai ? ai.summary : rule.length ? '' : '규칙으로 찾은 고칠 점이 없어요.';  // 번호 없는 한 줄
  $('cAiSum').hidden = !$('cAiSum').textContent;
  $('cAiSum').classList.toggle('one', !!ai && ai.summary.length <= 40);  // 한 줄 총평이면 크게(옛 기록의 긴 요약은 그대로)
  $('cTips').replaceChildren(...(at ? at.map(x => tipLi(run, (x.sec && !x.what.includes(`${x.sec}번`) ? `${x.sec}번 구간: ` : '') + x.what, x.how, x.sec ? [x.sec - 1] : [])) : rule));
  $('cRule').hidden = !at || !rule.length;
  $('cRuleList').replaceChildren(...(at ? rule : []));
  // 구간: 첫 줄(번호·첫 글, 걸린 시간·판정), 막대(연보라 띠 기대 시간, 진한 보라 걸린 시간), 정도 낱말, 숫자 보기
  const pc = x => `${Math.max(0, Math.min(100, x * 100))}%`;
  $('cSecs').replaceChildren(...secRows(run, prev, goal).map((r, i) => {
    const box = mk('div', '', 'sec'), h = mk('p', '', 'sh'), bar = mk('div', '', 'cbar'), band = mk('i'), w = mk('b'), m = r.bar.max || 1;
    box.dataset.i = i;
    h.append(mk('span', r.head), mk('b', r.time));
    if (run.rec && run.secs[i].wall) h.append(listenBtn(`${i + 1}번 구간 듣기`, b => playClip(run.t0, x => x[2] === i, undefined, b)));
    band.style.left = pc(r.bar.lo / m); band.style.width = pc((r.bar.hi - r.bar.lo) / m);
    w.style.width = pc(r.bar.wall / m);
    w.classList.toggle('over', r.bar.over);  // 시안: 기대 띠를 넘으면 주황
    bar.setAttribute('aria-hidden', 'true');
    bar.append(band, w);
    if (r.bar.b != null) { const g = mk('u'); g.style.left = pc(r.bar.b / m); bar.append(g); }  // 목표 눈금(시안의 검은 세로선)
    box.append(h, bar);
    if (r.words) box.append(mk('p', r.words, 'small'));
    if (r.nums.length) {
      const dt = mk('details'), ul = mk('ul'), sm = mk('summary', '숫자 보기');
      sm.setAttribute('aria-label', `${i + 1}번 구간 숫자 보기`);  // 화면 읽기의 컨트롤 목록에서 구간을 가린다
      dt.append(sm, ul);
      for (const n of r.nums) ul.append(mk('li', n));
      box.append(dt);
    }
    return box;
  }));
  markNow();
  if ($('cAudio').dataset.t0 === String(run.t0)) relink($('checkDlg'));  // 같은 기록을 듣는 중일 때만
}
// 지난번 고칠 점: 바로 앞 기록의 팁(화면에 보인 3개)이 이번에 나아졌나(check.js fixedTips). 팁은 첫 문장만
const FIXV = { done: '고쳤어요', still: '아직이에요', unread: '이번엔 못 봤어요' };
function renderFixed(run, prev, goal) {
  const f = fixedTips(run, prev, goal);
  $('cFixed').hidden = !f.length;
  $('cFixedList').replaceChildren(...f.map(x => { const li = mk('li', '', x.v); li.append(mk('span', FIXV[x.v], 'fv'), mk('span', x.text.split(/(?<=[.?!])\s/)[0])); return li; }));
}
// 애드리브(가장 최근 연습만): AI가 정리했으면 대본에 넣을 만한 것을 보이고 바로 넣는다. '모두 보기'는 애드리브 정리 창
function renderAdBox(run) {
  const n = run === runs.at(-1) ? ads.length : 0, worth = ads.filter(g => g.ai?.worth);
  $('cAds').hidden = !n;
  if (!n) return;
  $('cAdSum').textContent = adCtl ? `대본에 없던 말 ${n}개를 AI가 정리하는 중이에요…` : ads.some(g => g.ai) ? `대본에 없던 말 ${n}개 가운데 ${worth.length}개를 대본에 넣을 만해요.` : `대본에 없던 말 ${n}개를 모았어요.`;
  $('cAdList').replaceChildren(...worth.slice(0, 3).map(g => {
    const d = mk('div', '', 'adw'), b = mk('button', '대본에 넣기');
    b.onclick = () => { openAd(); adInsert(g); };
    d.append(mk('p', g.ai.title || g.text.slice(0, 40), 't'), ...(g.ai.add.length ? [mk('p', g.ai.add.join(' '), 'small')] : []), b);
    return d;
  }));
  $('cAd').textContent = worth.length ? '모두 보기' : '살펴보기';
}
// 회차별: 걸린 시간 · 말 빠르기 · 꼭 말할 문장(살린 수 / 표시한 수). 지금 보는 연습만 진한 보라. 값이 없는 회차는 빈 막대
let histM = 'wall';
const HIST = {
  wall: { f: r => r.wall, t: v => mmss(v) },
  rate: { f: r => r.talk >= 20 ? r.heard / r.talk * 60 : null, t: v => String(Math.round(v)) },
  keys: { f: r => { const K = keyStates(r); return K.length ? K.filter(k => k.v === 'ok' || k.v === 'said').length / K.length : null; }, t: (v, r) => { const K = keyStates(r); return `${K.filter(k => k.v === 'ok' || k.v === 'said').length}/${K.length}`; } },
};
function renderHist(run) {
  $('cHistBox').hidden = runs.length < 2;
  const has = m => runs.some(r => HIST[m].f(r) != null);
  for (const b of $('cHistM').children) { b.hidden = !has(b.dataset.m); b.setAttribute('aria-pressed', b.dataset.m === histM); }
  if (!has(histM)) histM = 'wall';
  const h = HIST[histM], vs = runs.map(h.f), mx = Math.max(...vs.filter(v => v != null), histM === 'keys' ? 1 : 0.001);
  $('cHist').replaceChildren(...runs.map((r, i) => {
    const d = mk('div', '', r === run ? 'now' : ''), bar = mk('i'), v = vs[i];
    bar.style.height = v == null ? '2px' : Math.max(6, Math.round(v / mx * 80)) + 'px';
    d.append(mk('span', v == null ? '-' : h.t(v, r)), bar, mk('span', `${i + 1}회`));
    return d;
  }));
}
$('cHistM').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { histM = b.dataset.m; renderHist(runPair()[0]); } };
$('cRun').onchange = () => { runSel = +$('cRun').value; coachMsg(''); renderCheck(); };
$('checkClose').onclick = () => $('checkDlg').close();
$('checkDlg').addEventListener('close', () => { const a = $('cAudio'); a.pause(); a.removeAttribute('src'); a.load(); a.dataset.t0 = ''; edAudio.pause(); edAudio.removeAttribute('src'); freeUrls(); });

// 듣기 단추(선 아이콘 + '듣기'). label: 화면 읽기용 이름(어느 구간·문장인지)
const PLAY = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M5 3l8 5-8 5z"/></svg>';
const STOP = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/></svg>';
// 지금 재생 중인 듣기 단추 하나만 멈춤 모양으로 둔다(글자는 그대로, 아이콘과 aria-pressed만)
let playing = null;
function setPlaying(b) {
  if (playing === b) return;
  if (playing?.isConnected) { playing.querySelector('svg').outerHTML = PLAY; playing.removeAttribute('aria-pressed'); }
  if (b) { b.querySelector('svg').outerHTML = STOP; b.setAttribute('aria-pressed', 'true'); }
  playing = b;
}
// 재생 중에 목록을 다시 그리면(AI 코칭 도착, 카드 다시 열기) 단추가 새로 생긴다. 같은 이름의 새 단추로 표시를 옮긴다(못 찾으면 그대로 두고 pause·ended가 지운다)
function relink(root) {
  if (!playing || playing.isConnected) return;
  const l = playing.getAttribute('aria-label'), nb = [...root.querySelectorAll('button.play')].find(x => x.getAttribute('aria-label') === l);
  if (nb) { playing = null; setPlaying(nb); }
}
// f(b): 이 단추의 구간을 재생한다(playClip에 b를 넘긴다). 재생 중에 다시 누르면 멈춘다
function listenBtn(label, f) {
  const b = mk('button', '', 'ic play');
  b.type = 'button'; b.innerHTML = PLAY + '<span>듣기</span>'; b.setAttribute('aria-label', label);
  b.onclick = e => { e.stopPropagation(); if (playing === b) { $('cAudio').pause(); edAudio.pause(); } else f(b); };
  return b;
}
// 고칠 점 하나: 머리줄 [기준 이름] 기준 …(규칙으로 찾은 것만), 무엇(진하게), 어떻게(흐리게), 녹음이 있으면 지적한 구간 듣기 줄
function tipLi(run, what, how, s, r) {
  const li = mk('li', '', 'tip');
  if (r) { const h = mk('p', '', 'tip-h'); h.append(mk('b', r.name), mk('span', `기준 ${r.tag}`)); li.append(h); }
  li.append(mk('p', what, 'tip-t'));
  if (how) li.append(mk('p', how, 'tip-a'));
  return clipRow(li, run, s);
}
// 지적한 구간 듣기 줄: 녹음이 있고 읽은 구간이면 '▶ 듣기', 여럿이면 구간마다 '▶ 3번 구간'. 많으면 앞 CLIP_N곳과 '외 N곳'. li를 돌려준다
const CLIP_N = 5;
function clipRow(li, run, s) {
  const a = run.rec ? s.filter(i => run.secs[i]?.wall > 0) : [];
  if (!a.length) return li;
  const row = mk('span', '', 'clips');
  for (const i of a.slice(0, CLIP_N)) {
    const b = listenBtn(`${i + 1}번 구간 녹음 듣기`, b => playClip(run.t0, m => m[2] === i, undefined, b));
    if (a.length > 1) b.lastChild.textContent = `${i + 1}번 구간`;  // 하나면 '듣기'(위 글에 구간 번호가 있다)
    row.append(b);
  }
  if (a.length > CLIP_N) row.append(mk('span', `외 ${a.length - CLIP_N}곳`, 'small'));
  li.append(row);
  return li;
}
// 평가 기준 목록(dt 이름, dd 기준을 '·'로 이은 한 줄). keys가 있으면 그것만
function critList(keys) { return RULES.filter(r => !keys || keys.includes(r.k)).flatMap(r => [mk('dt', r.name), mk('dd', r.tags.join(' · '))]); }
$('cCritList').replaceChildren(...critList());
$('spCrit').replaceChildren(...critList(['fast', 'flat', 'run', 'vol', 'fall', 'emph']));  // 홈 '내 말하기'의 말하는 방식
// 발표 준비의 문단 q가 든 구간 번호들(0부터, 지금 대본의 SU)
const secsOfPara = q => SU.flatMap((u, j) => u.s.some(x => x.p === q) ? [j] : []);
// 그 연습 때의 평가 기준이 지금 발표 준비의 것과 같으면 그 발표 준비, 아니면 null(기준 번호가 다른 기준을 가리킬 수 있다)
function rubPrep(run) {
  const p = loadPrep();
  return p?.rub?.length && run.rh && run.rh === hashText(p.rub.join('\n')) ? p : null;
}
// '꼭 말할 문장' 묶음(check.js keyRows): 요약 한 줄, 손볼 문장은 펼치고 나머지는 접는다. 평가 기준이 있으면 기준마다 한 줄
function renderKeys(run) {
  const kr = keyRows(run), box = $('cKeys');
  box.replaceChildren(); box.hidden = !kr;
  if (!kr) return;
  const p = rubPrep(run);
  box.append(mk('h3', '꼭 말할 문장'), mk('p', kr.sum));
  const row = k => {
    const d = mk('div', '', 'krow ' + k.v), h = mk('p', '', 'kh');
    h.append(mk('span', k.label, 'kv'), mk('span', `${k.s + 1}번 구간` + (k.w ? ` · “${k.w}${k.w.length >= 20 ? '…' : ''}”` : ''), 'kt'));
    if (p && k.r) h.append(mk('span', `기준 ${k.r}`, 'kb'));
    if (run.rec && k.v !== 'unread') h.append(listenBtn(`꼭 말할 문장 듣기: ${k.w || k.s + 1 + '번 구간'}`, b => playClip(run.t0, m => m[1] === k.sid, undefined, b)));
    d.append(h);
    if (k.detail) d.append(mk('p', k.detail, 'small'));
    if (k.todo) d.append(mk('p', k.todo, 'small'));
    return d;
  };
  const fix = kr.rows.filter(k => ['weak', 'skip', 'na'].includes(k.v)), rest = kr.rows.filter(k => !fix.includes(k));
  box.append(...fix.map(row));
  if (rest.length) { const dt = mk('details'); dt.append(mk('summary', fix.length ? `나머지 ${rest.length}개 보기` : `모두 보기(${rest.length}개)`), ...rest.map(row)); box.append(dt); }
  if (p) {
    const text = $('text').value, same = run.h === hashText(text) && SU.length === run.secs.length && prepFits(p, text), rb = mk('div', '', 'rub');
    rb.append(mk('h4', '평가 기준'));
    p.rub.forEach((name, i) => {
      const c = p.crit?.[i], K = kr.rows.filter(k => k.r === i + 1);
      let note = c?.kind === '전달' ? '위 숫자와 구간별 결과로 봐요' : '연습으로는 재지 않아요';
      if (c?.kind === '내용') {
        const secs = same ? [...new Set(c.ps.flatMap(secsOfPara))].sort((a, b) => a - b) : [], wall = secs.reduce((x, j) => x + (run.secs[j]?.wall ?? 0), 0);
        note = [!same ? '대본이 바뀌어 구간은 보지 않아요' : secs.length ? `${secs.map(j => j + 1).join(', ')}번 구간` : '연결된 문단이 없어요',
          secs.length && run.wall && `시간 ${Math.round(wall / run.wall * 100)}%`, K.length ? `꼭 말할 문장 ${K.length}개 · 살림 ${K.filter(k => k.v === 'ok').length}개` : '꼭 말할 문장 없음'].filter(Boolean).join(' · ');
      }
      rb.append(mk('p', `${i + 1}. ${name} — ${note}`, 'small'));
    });
    box.append(rb);
  }
  box.append(mk('p', run.audio ? '단서: 앞 쉼·천천히·크게·높게. 2개 이상이면 살려 말한 것으로 봐요.' : '목소리 분석 없이 재서 말했는지만 봐요.', 'small'));
}
// AI 코칭의 '대본 고칠 점'(2개까지)을 대본 제안 카드 모양으로. '그대로 두기'는 그 기록에서 다시 보이지 않는다
function renderEdits(run) {
  const ign = ignored();
  for (const e of run.ai?.edits ?? []) {
    const k = `ai:${run.t0}:${hashText(`${e.sec}|${e.why}|${e.from ?? ''}|${e.to ?? e.how}`)}`;  // 차례가 아니라 내용으로(다시 받은 코칭의 다른 고칠 점을 숨기지 않게)
    if (ign.includes(k)) continue;
    // 구간 자리: 대본이 그대로이거나, 고쳤어도 구간 수가 같으면(앞 고칠 점을 바꾼 뒤) 그 구간
    const why = (e.sec ? `${e.sec}번 구간 · ` : '') + e.why, u = () => e.sec && SU.length === run.secs.length ? SU[e.sec - 1] : null;  // 구간 수가 같을 때만(글이 같아도 문단 묶는 규칙이 바뀌면 구간이 달라진다)
    $('cSug').append(e.from ? sugCard(why, e.from, e.to, () => applyEdit(e, k, u()), () => ignoreSug(k))
      : sugCard(why, '', '', () => fixWith(u(), e.how), () => ignoreSug(k), e.sec ? `${e.sec}번 구간 고치기` : '대본 고치기'));
  }
}
// AI 고칠 점 바꾸기: 대본에서 from을 찾아(띄어쓰기는 느슨하게) 한 곳만 바꾼다. 그 구간 안에 있으면 그것을. 못 찾으면 AI로 고치기 창을 연다
function applyEdit(e, k, u) {
  const text = $('text').value, re = new RegExp(e.from.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g');
  const [a, b] = u ? [u.s[0].a, u.s.at(-1).b] : [0, text.length];
  let m, hit = null;
  while ((m = re.exec(text))) { hit ??= m; if (m.index >= a && m.index < b) { hit = m; break; } }
  if (!hit) return fixWith(u, `「${e.from}」을(를) 「${e.to}」(으)로 바꿔 주세요. 까닭: ${e.why}`);
  if (!snapshot('AI 고칠 점 반영 전')) { $('checkMsg').textContent = NOKEEP; return; }
  setText(text.slice(0, hit.index) + e.to + text.slice(hit.index + hit[0].length), 'AI 고칠 점');
  store.set(sk('sugIgnore'), JSON.stringify([...ignored(), k]));
  renderCheck();
  $('checkMsg').textContent = `바꿨어요: '${e.from}' → '${e.to}'. 바꾸기 전 대본은 버전 기록에 있어요.`;
}
// 고칠 지시(how)로 'AI 도구 › 지시로 고치기'를 연다. u(구간)나 문단 자리 { a, b }를 주면 그 글만 고른다. 바로 시작한다(적용 전 비교·버전 저장은 그대로)
function fixWith(u, how) {
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (qaMode) setQa(false);
  goTab('script');
  const ta = $('text'), a = u?.s ? u.s[0].a : u?.a, b = u?.s ? u.s.at(-1).b : u?.b;
  ta.setSelectionRange(a ?? 0, b ?? 0);
  openAi('edit');
  $('instr').value = how;
  $('onlySel').checked = !!u && !$('onlySelBox').hidden;
  aiStart();
}
$('cDel').onclick = () => {
  if ((!runs.length && !runRec) || !confirm('이 대본의 연습 기록과 녹음을 모두 지울까요? 되돌릴 수 없어요.')) return;
  coachCtl?.abort();
  runs = []; store.del(sk('runs')); store.del(sk('says'));
  const a = $('cAudio'); a.pause(); a.removeAttribute('src'); a.dataset.t0 = ''; edAudio.pause(); freeUrls(); segDel(lib.cur + ':');
  resetTalk(0);  // 이어 하던 발표의 잰 값(ls.talk)도 버린다. 남기면 다음 정지에 지운 기록이 다시 저장된다. 다음 시작이 새 발표다
  renderCheck();
  $('checkMsg').textContent = '기록을 지웠어요.';
  $('checkTitle').focus();  // 누른 단추가 꺼져 포커스가 창 밖으로 나가지 않게
};
// 다시 연습: 연습 탭의 대본 처음에 둔다. 마이크는 사용자가 누른다.
$('cPractice').onclick = () => {
  $('checkDlg').close();
  if (qaMode) setQa(false);
  goTab('practice', true, () => jump(0));
};
$('cAd').onclick = () => { openAd(); if (!adCtl && ads.some(g => !g.ai)) $('adAi').click(); };
function shrinkFromCheck() {
  $('shrinkOn').checked = true;
  $('shrinkOn').onchange();
  renderCheck();
  if (shr.auto && U) $('checkMsg').textContent = '자동 줄이기를 켰어요. 다음 발표부터 목표보다 늦어지면 뒤 문단을 줄여요.';
  $('checkTitle').focus();  // 누른 단추는 다시 그려져 없어졌다
}

// AI 코칭: 잰 숫자와 읽은 구간의 대본·들은 말을 보낸다(claude.js coachPrompt). 결과는 그 기록의 ai에 둔다.
// 평가 기준은 그 연습 때의 것이 지금 발표 준비와 같을 때만 보낸다. 다루는 구간은 대본이 그 연습 때와 같을 때만
function critFor(run) {
  const p = rubPrep(run);
  if (!p) return null;
  const text = $('text').value, same = run.h === hashText(text) && SU.length === run.secs.length && prepFits(p, text);  // 문단 번호가 지금 구간과 맞을 때만
  return p.rub.map((name, i) => { const c = p.crit?.[i]; return { name, kind: c?.kind ?? '기타', secs: c?.kind !== '내용' ? [] : same ? [...new Set(c.ps.flatMap(secsOfPara))].sort((a, b) => a - b).map(j => j + 1) : null }; });
}
function setCoachAi(t, ai) {
  const r = runs.find(x => x.t0 === t);
  if (!r) { coachMsg('그사이 기록이 지워졌어요.'); return false; }
  r.ai = ai;
  if (!save(sk('runs'), saveRuns(runs))) $('checkMsg').textContent = FULL;
  runSel = t;
  renderCheck();
  coachMsg('');
  return true;
}
async function askCoach() {
  if (coachCtl) return coachCtl.abort();
  const [run, prev] = runPair();
  if (!run) return;
  const goal = Math.round(target * 60), ctl = coachCtl = new AbortController();
  $('coachAi').textContent = '멈추기';
  coachMsg('AI 코칭을 받는 중…');
  $('coachMsg').setAttribute('aria-busy', 'true');  // 받는 동안 바뀌는 글자 수를 화면 읽기가 하나하나 읽지 않게
  try {
    const ai = await coachRun(run, prev, ruleTips(run, goal), {
      signal: ctl.signal, goal, says: compareOf(run)?.says, crit: critFor(run), fixed: fixedTips(run, prev, goal),
      onProgress: () => coachMsg('AI 코칭을 받는 중…'),
    });
    setCoachAi(run.t0, ai);
  } catch (e) {
    coachMsg(e.name === 'AbortError' ? '멈췄어요.' : e.message);
  } finally {
    $('coachMsg').removeAttribute('aria-busy');
    if (coachCtl === ctl) coachCtl = null;
    $('coachAi').textContent = 'AI 코칭';
  }
}
$('coachAi').onclick = askCoach;

// 파일 내려받기 (대본 파일, 질문 팩)
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---- 애드리브: 대본에 없는 말을 따로 모은다 (adlib.js) ----
// ads: 마지막 발표의 애드리브. 대본마다 sk('adlib')에 두어 새로고침 뒤와 발표가 끝난 뒤에도 본다. 새 발표를 시작하면 비운다.
// adRes: 보여 준 '대본에 넣기' 비교 { id, full, shown }
let ads = [], adRes = null, adCtl = null;
const tape = collector(addAd, norm);
const editing = () => document.body.classList.contains('editing');
const adMsg = t => { $('adMsg').textContent = t; };

// 지금 자리: 앞 문장(읽던 문장, 아무것도 안 읽었으면 -1), 그 자리 바로 앞 말, 앞뒤 문장 (보이는 대본 기준, 앞뒤 문장은 CTX자까지)
// 앞 문장 번호 s는 원문 기준이다(자동 줄이기로 숨긴 문장을 센다). '대본에 넣기'가 원문에서 같은 문장이 여러 번 나올 때 가린다.
function adInfo() {
  const k = words.findLastIndex(w => w.n0 < cur), s = k < 0 ? -1 : words[k].s;
  const sent = i => words.filter(w => w.s === i).map(w => w.t).join(' ').slice(0, CTX);
  const shown = shr.on && U ? U.flatMap((u, i) => u.s.map(x => x.top >= shr.lv[i])) : null;  // 원문 문장마다 보이는지
  let c = -1;
  return { cur, s: shown && s >= 0 ? shown.findIndex(v => v && ++c === s) : s,
    snip: words.slice(Math.max(0, k - 2), k + 1).map(w => w.t).join(' ').slice(-24), prev: s < 0 ? '' : sent(s), next: sent(s + 1) };
}
// 듣는 중이고, 질의응답이 아니고, 대본 끝이 아닐 때만 모은다. lead: 끝에서 이미 들어온 애드리브 음절 수
function adNew(lead) { if (listening && !qaMode && cur < S.s.length) tape.open(adInfo(), lead); }
function addAd(g) {
  if (!t0) return;
  ads.push({ id: (ads.at(-1)?.id || 0) + 1, t: Math.max(0, g.at - t0), e: Math.max(0, g.end - t0), ...g.info, raw: g.raw, text: g.text });
  if (ads.length > AD_MAX) ads.shift();
  saveAds(); renderAds();
}
// ponytail: 저장 공간이 가득 차면 애드리브는 이 화면에만 남는다 (발표 중에 알림을 띄우지 않는다)
const saveAds = () => ads.length ? store.set(sk('adlib'), JSON.stringify(ads)) : store.del(sk('adlib'));
// 하던 AI 정리는 멈춘다. 번호(id)는 새 발표에서 1부터 다시 쓰이므로 결과는 번호가 아니라 애드리브 자체에 맞춘다(adSet).
function clearAds() { adCtl?.abort(); ads = []; adRes = null; saveAds(); renderAds(); }

function adCard(g, full) {
  const d = document.createElement('div');
  const el = (tag, text, cls = '', to = d) => { const e = document.createElement(tag); e.textContent = text; e.className = cls; to.append(e); return e; };
  d.className = 'ad';
  el('p', head(g), 'small');
  el('p', g.text);
  if (g.ai) {
    if (g.ai.title) el('p', g.ai.title, 't');
    if (g.ai.points.length) { const ul = el('ul', ''); for (const p of g.ai.points) el('li', p, '', ul); }
    el('p', g.ai.worth ? '대본에 넣을 만해요' + (g.ai.add.length ? ': ' + g.ai.add.join(' ') : '') : '대본에 넣지 않아도 돼요', g.ai.worth ? 'small ok' : 'small');
  }
  // 대본에 넣기는 듣지 않을 때만 (넣으면 읽던 위치가 처음으로 돌아간다)
  if (!full || listening) return d;
  const done = $('text').value.includes(addText(g).replace(/[.?!…。]+$/, ''));  // 넣은 글이 지금 대본에 있다 (버전으로 되돌리면 다시 없다)
  if (done) el('p', "대본에 들어 있어요. 되돌리려면 [대본]의 '버전 기록'에서 골라요.", 'small');
  if (adRes?.id !== g.id) { el('button', done ? '한 번 더 넣기' : '대본에 넣기').onclick = () => adInsert(g); return d; }
  const cap = el('p', '지금 대본과 비교: ', 'small');
  el('ins', '더할 말', '', cap);
  showDiff(el('div', '', 'diff'), adRes.shown, adRes.full);  // '적용'과 '취소'는 창 아래 줄에
  return d;
}

// 최근 것이 위 (새로 생겨도 내리지 않고 보이게). 복사 글만 오래된 것부터.
function renderAds() {
  const n = ads.length, list = [...ads].reverse();
  $('adHead').textContent = !n ? '아직 모은 애드리브가 없어요. 발표 중에 대본에 없는 말을 이어서 하면 여기에 모여요.'
    : `발표에서 대본에 없던 말 ${n}개를 모았어요. '대본에 넣기'를 누르면 바뀌는 곳을 보여 주고, '적용'을 눌러야 대본이 바뀌어요.`;
  $('adAi').disabled = !n && !adCtl;
  $('adAi').textContent = adCtl ? '멈추기' : 'AI 정리';  // 연습을 정지하면 autoAd가 뒤에서 정리한다
  $('adCopy').disabled = !n;
  $('adList').replaceChildren(...list.map(g => adCard(g, true)));
  $('adApply').hidden = $('adCancel').hidden = !adRes;
}

function openAd() {
  adRes = null; adMsg(adCtl ? 'AI가 정리하는 중…' : '');
  $('adOut').hidden = true;
  renderAds();
  $('adDlg').showModal();
}
$('adClose').onclick = () => $('adDlg').close();
$('adApply').onclick = () => adApply();
$('adCancel').onclick = () => { adRes = null; adMsg(''); renderAds(); };

async function adCopy() {
  if (!ads.length) return;
  const t = summary(ads);
  try { await navigator.clipboard.writeText(t); tell(`애드리브 ${ads.length}개를 복사했어요.`); }
  catch {
    if (!$('adDlg').open) openAd();
    const o = $('adOut');
    o.value = t; o.hidden = false; o.select();
    adMsg('자동 복사가 안 돼요. 아래 칸의 글을 직접 복사하세요.');
  }
}
$('adCopy').onclick = adCopy;

// AI 정리: 애드리브와 앞뒤 문장만 보낸다(claude.js adlibPrompt).
// segs: 보낸 애드리브(그 순서가 res 순서). 그사이 새 발표가 되었거나 다른 대본으로 갔으면 ads에 없다. 반환: 적용했나
function adSet(segs, res) {
  if (!segs.some(g => ads.includes(g))) { adMsg("그사이 새 발표가 시작됐거나 대본이 바뀌었어요. 'AI 정리'를 다시 눌러 주세요."); return false; }
  segs.forEach((g, i) => { if (res[i] && ads.includes(g)) g.ai = res[i]; });
  saveAds(); renderAds();
  const w = res.filter(x => x?.worth).length, miss = res.filter(x => !x).length;
  adMsg(`정리했어요. 대본에 넣을 만한 애드리브 ${w}개` + (miss ? `, 정리하지 못한 것 ${miss}개` : '') + '.');
  return true;
}
$('adAi').onclick = async () => {
  if (adCtl) return adCtl.abort();
  const segs = [...ads];
  if (!segs.length) return;
  adCtl = new AbortController();
  renderAds();
  adMsg('AI에 보내는 중…');
  try {
    adSet(segs, await summarizeAdlib(segs, {
      signal: adCtl.signal,
      onProgress: x => adMsg(x.chars ? `AI가 쓰는 중… ${x.chars}자` : 'AI가 생각하는 중…'),
    }));
  } catch (e) {
    adMsg(e.name === 'AbortError' ? '멈췄어요.' : e.message);
  } finally {
    adCtl = null;
    renderAds();
  }
};
// 연습을 정지하면 애드리브도 정리해 둔다(결과 창 '애드리브'에 넣을 만한 것이 보인다)
async function autoAd() {
  if (adCtl || !ads.length || ads.every(g => g.ai)) return;
  const segs = [...ads], ctl = adCtl = new AbortController();
  if ($('checkDlg').open) renderAdBox(runPair()[0]);
  try { adSet(segs, await summarizeAdlib(segs, { signal: ctl.signal })); }
  catch (e) { if (e.name !== 'AbortError') console.warn('애드리브 정리', e); }
  finally { if (adCtl === ctl) adCtl = null; renderAds(); if ($('checkDlg').open) renderAdBox(runPair()[0]); }
}

// 대본에 넣기: 애드리브가 나온 문장 바로 뒤에 AI가 쓴 문장(없으면 들은 말)을 넣는다. AI 결과처럼 비교를 보여 주고, 적용하기 전에 버전을 남긴다.
function adInsert(g) {
  const now = $('text').value, full = insertAfter(now, g.prev, addText(g), g.s);
  if (full == null) return adMsg('대본에서 이 애드리브의 앞 문장을 찾지 못했어요. 그사이 대본을 고쳤다면 직접 넣어 주세요.');
  adRes = { id: g.id, full, shown: now };
  adMsg("바뀌는 곳을 확인하고 '적용'을 누르세요.");
  renderAds();
  $('adList').querySelector('.diff')?.scrollIntoView({ block: 'nearest' });
  $('adApply').focus();
}
function adApply() {
  const r = adRes;
  adRes = null;
  if (!r) return;
  if ($('text').value !== r.shown) { renderAds(); return adMsg("그사이 대본이 바뀌었어요. '대본에 넣기'를 다시 눌러 주세요."); }
  if (!snapshot('애드리브 넣기 전')) { renderAds(); return adMsg(NOKEEP); }
  const kept = keptIn();
  setText(r.full, '애드리브');  // 대본이 바뀌었으므로 발표 준비와 질문 팩은 다른 수정처럼 '다시 준비' 안내를 받는다
  renderAds();
  adMsg('대본에 넣었어요.' + (kept && ` 넣기 전 대본은 ${kept}에 있어요.`));
  $('adTitle').focus();
}

// 대본이 바뀌면 처음부터 다시 읽는다. src: 바꾼 방법(버전 목록에 보인다)
function textChanged(src) {
  stopHear();
  // 저장소에는 아직 고치기 전 대본이 있다. 다른 대본에 갔다 오거나 새로고침해도 받을 수 있게 이 탭에도 둔다.
  const t = $('text').value;
  if (!save(sk('script'), t)) {
    // 가득 차면 이 대본의 오래된 버전부터 지운다 (지금 쓰는 대본이 옛 버전보다 중요하다)
    const vs = vers();
    let gone = 0, ok = false;
    while (!ok && vs.length) { vs.pop(); gone++; vs.length ? store.set(sk('vers'), JSON.stringify(vs)) : store.del(sk('vers')); ok = store.set(sk('script'), t); }
    tell(ok ? `저장 공간이 모자라 이 대본의 오래된 버전 ${gone}개를 지웠어요.` : FULL);
  }
  store.set(sk('cur'), 0); cur = 0; resetTalk(0);
  const long = t.length > 100000;
  if (long && !textChanged.long) tell('대본이 10만 자를 넘으면 따라가기 준비가 느려져서 발표 화면이 늦게 열릴 수 있어요.');
  textChanged.long = long;
  setSrc(src);
  updEst(); showEmpty(); updPrepState();
  if (!editing() && !listening) { shrinkUnits(); show(); render(true); }
}
function setText(t, src) { $('text').value = t.normalize('NFC'); textChanged(src); undo = null; updAlt(); }
// 맥이나 PDF에서 복사한 한글은 자모가 풀린 꼴(NFD)이다. 편집창 글을 NFC로 맞춰 두어야 고른 위치, 버전 비교, AI 결과가 같은 글자를 센다.
function nfc() {
  const ta = $('text'), v = ta.value, n = v.normalize('NFC');
  if (n === v) return;
  const at = i => v.slice(0, i).normalize('NFC').length, a = at(ta.selectionStart), b = at(ta.selectionEnd);
  ta.value = n; ta.setSelectionRange(a, b);
}
$('text').oninput = e => { if (!e.isComposing) nfc(); textChanged('직접 고침'); undo = null; updAlt(); };
const marks = () => ($('text').value.match(MARK) || []).length;
// ---- 탭: 대본 · 연습 · 실전 · Q&A ----
// 연습·실전은 발표 화면(어두운 화면, coach 모드만 다르다), 대본·Q&A는 밝은 화면(body.editing). 듣는 동안은 탭 줄이 숨어서 바꿀 수 없다.
const TABS = ['script', 'practice', 'live', 'qa'];
let tab = 'script';
function showTab() {
  for (const t of TABS) document.body.classList.toggle('t-' + t, tab === t);
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.tab === tab);
  $('ttl').textContent = entry().name;
  saveView();
}
// 탭으로 간다. 빈 대본이면 연습·실전에 가지 않고, [확인 필요]가 남았으면 묻는다. 갔으면 true
function goTab(t, ask = true, then) {
  if (t === 'practice' || t === 'live') {
    if (!$('text').value.trim()) { tell("먼저 대본을 쓰거나 붙여넣어 주세요."); return false; }
    const n = marks();
    if (editing() && n && ask) { askMarks(t, n, then); return false; }  // 창에서 고르면 그때 간다
    setCoach(t);
    tab = t; showTab();
    if (editing()) setMode(false);
    autoPrep();
    then?.();
    return true;
  }
  tab = t; showTab();
  if (!editing()) setMode(true);
  if (t === 'qa') openQa();
  if (t === 'script') $('cList').querySelectorAll('.pta').forEach(autosize);  // 숨은 동안 다시 그려진 열린 카드는 높이가 0이다
  return true;
}
// [확인 필요]가 남은 대본으로 연습·실전에 가려 할 때: [확인하러 가기]는 첫 자리의 카드를 열고, [바로 연습]은 그대로 간다
let markTo = 'practice', markThen = null;
function askMarks(t, n, then) {
  markTo = t; markThen = then;
  $('markMsg').textContent = `대본에 [확인 필요]가 ${n}곳 남아 있어요. AI가 근거를 찾지 못한 곳이에요. 읽지 않아도 따라가기에는 문제없어요.`;
  $('markSkip').textContent = t === 'live' ? '바로 실전' : '바로 연습';
  if (!$('markDlg').open) $('markDlg').showModal();
}
$('markSkip').onclick = () => { $('markDlg').close(); goTab(markTo, false, markThen); };
$('markGo').onclick = () => {
  $('markDlg').close();
  const text = $('text').value, m = new RegExp(MARK.source).exec(text);
  if (!m) return;
  const ps = paraSpans(text), i = Math.max(0, ps.findIndex(([a, b]) => m.index >= a && m.index < b)), a = ps[i]?.[0] ?? 0;
  if (homeOpen()) closeHome();
  goTab('script');
  cardAt = i; cardNew = false; renderCards.focus = [m.index - a, m.index - a + m[0].length]; renderCards();  // 그 문단 카드를 열고 [확인 필요]를 골라 둔다
  $('cList').querySelector('.pta')?.scrollIntoView({ block: 'center' });
};
$('tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) goTab(b.dataset.tab); };
// AI 점검(옛 이름 발표 준비): 지금 대본에 맞는 준비가 없으면 연습·실전에 들어갈 때 뒤에서 한 번 한다. 끝나면 줄이기·강조 판정에 쓴다
let prepCtl = null;
async function autoPrep() {
  const text = $('text').value;
  const pp = loadPrep();
  if (prepCtl || aiCtl || !text.trim() || prepFits(pp, text) && pp.paras.some(x => x.title)) return;  // AI 창에서 하던 일이 있으면 다음에 들어올 때 한다. 문단 제목이 없는 옛 준비는 한 번 다시 한다
  let job;
  try { job = jobFor('prep'); } catch { return; }
  const ctl = prepCtl = new AbortController(), id = lib.cur;
  updPrepState();  // AI 창에 '점검하는 중'
  tell('AI 점검 중이에요. 끝나면 문단 제목과 짧은 버전이 생겨요.');
  try {
    const t = await callClaude({ ...job.prompt, schema: job.schema, signal: ctl.signal });
    if (lib.cur !== id || $('text').value !== text) return;  // 그사이 다른 대본으로 갔거나 고쳤다
    job.done(t);
    if (!editing() && !listening) { shrinkUnits(); show(); render(true); }
    tell('AI 점검을 마쳤어요.');
  } catch (e) {
    if (e.name !== 'AbortError') { console.warn('AI 점검', e); tell("AI 점검을 못 했어요. [대본]의 'AI 점검'을 눌러 주세요."); }
  } finally { if (prepCtl === ctl) { prepCtl = null; updPrepState(); } }
}
const stuck = () => listening && !recOn && Date.now() - recOff > 4000;
$('mic').onclick = () => {
  if (!stuck()) {
    // 목소리 분석은 마이크 버튼과 스페이스로 시작할 때만 켠다 (AudioContext는 누른 동작 안에서 만들어야 소리가 난다)
    if (!listening) { start(); return startAudio(); }
    // 리딩·연습은 정지하면 결과 창을 연다(기록이 저장됐고 다른 창이 없을 때, 끝까지 가지 않아도). 실전은 열지 않는다.
    // 연습은 정지하면 결과 창을 연다(기록이 저장됐고 다른 창이 없을 때, 끝까지 가지 않아도). 실전은 '결과' 단추만 보인다
    const r = stop();
    if (runFull) { runFull = false; tell(FULL); }
    else if (r && coach !== 'live' && !document.querySelector('dialog[open]')) {
      openCheck(r.t0);
      if (!coachCtl) askCoach();  // 코칭을 바로 받는다
      autoAd();
    } else if (r) tell("방금 발표의 결과는 위 '결과'에서 볼 수 있어요." + (audioNote(r) && ' ' + audioNote(r)));
    else if (!r && !qaMode && ($('toast').hidden || $('toastX').hidden)) {  // 닫을 때까지 남는 안내(녹음 안내 등)는 덮지 않는다
      const fin = end && S.s.length && cur >= S.s.length, more = coach === 'live' ? '' : ' 20초 넘게 읽어야 결과가 나와요.';  // 끝까지 읽었으면 이어 갈 곳이 없다(start가 처음부터 할지 묻는다)
      if (!fin) tell(`잠깐 멈췄어요. '${coach === 'live' ? '● 시작' : '● 연습'}'을 누르면 읽던 곳부터 이어 가요.` + more);
      else if (more) tell(more.trim());
    }
    return;
  }
  recOff = Date.now();  // 다시 4초를 기다린다
  try { rec.start(); } catch {}
};
$('prev').onclick = prev;
$('next').onclick = next;

// 대본을 눌러 옮기면 5초 동안 되돌릴 수 있다 (손바닥이 스쳐도 위치를 잃지 않게). 잇달아 눌러도 되돌릴 곳은 처음 누르기 전 위치.
let undoAt = null, undoT = 0;
function closeUndo() { clearTimeout(undoT); undoAt = null; $('undoBar').hidden = true; }
$('prompt').onclick = e => {
  const i = e.target.dataset.i;
  if (i == null) return;
  undoAt ??= cur;
  jump(words[i].n0, 'tap');
  unstay();  // 되돌리기 막대와 같은 자리
  $('undoBar').hidden = false;
  clearTimeout(undoT);
  undoT = setTimeout(closeUndo, 5000);
};
$('undoBtn').onclick = () => { const n = undoAt; closeUndo(); if (n !== null) jump(n, 'undo'); };
// 버튼에 포커스가 남으면 스페이스가 버튼을 한 번 더 누르게 되므로 바로 뗀다.
// 마우스·터치로 누른 때만 포커스를 뗀다(키보드로 누르면 detail이 0)
addEventListener('click', e => e.detail && e.target.closest('button')?.blur());
// 키보드(Tab)로 포커스가 온 단추는 스페이스로 그 단추를 누른다. 마우스로 열고 닫은 창이 포커스를 되돌려 준 단추는 그렇게 보지 않는다(그때 스페이스는 계속 마이크)
let tabbed = false;
addEventListener('pointerdown', () => { tabbed = false; }, true);
addEventListener('keydown', e => { if (e.key === 'Tab') tabbed = true; }, true);
addEventListener('keydown', e => {
  if (document.body.classList.contains('editing') || qaMode || e.target.closest?.('input, textarea, dialog')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') next();
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev();
  else if (e.key === ' ' && SR && !busy && !(tabbed && e.target.closest?.('button, summary, a, select'))) $('mic').onclick();  // 인식이 멈췄으면 정지 대신 다시 듣기
  else if (e.key === '+' || e.key === '=') fontSize(2);
  else if (e.key === '-') fontSize(-2);
  else return;
  e.preventDefault();
});

// ---- 질의응답: 판정 준비 ----
// 팩 = { version, questions: [{ id, q, alts, answer, source, check }] }
let pack = null, qsents = [], V = null, vecKey = '', pipe = null, busy = false;
let modelState = store.get('ls.embLoading') ? 'crashed' : 'off';  // off | loading | ready | failed | crashed
let modelErr = '', modelJob = null, vecJob = null;
// 이 기기 설정: JEV 모드(실험, 기본 꺼짐, WebGPU가 있는 기기에만 보임)
let jevOn = store.get('ls.jev') === '1';
let jev = null, jevJob = null, jevState = store.get('ls.jevLoading') ? 'crashed' : 'off';  // off | loading | ready | failed | nogpu | crashed
const HAS_GPU = !!navigator.gpu;

function setPack(p) { pack = p; qsents = p ? prepare(p) : []; V = null; vecKey = ''; }

// 모델을 불러오다 탭이 강제 종료되면 표시가 남는다. 다음에는 이 기기에서 자동으로 불러오지 않는다.
function loadJudge(onProgress) {
  modelJob ??= (async () => {
    modelState = 'loading'; showModel();
    store.set('ls.embLoading', '1');
    try {
      const p = await loadModel(onProgress);
      await embed(p, ['준비']);  // 첫 판정이 늦지 않게 한 번 돌려 둔다
      pipe = p; modelState = 'ready';
      navigator.storage?.persist?.().catch(() => {});
    } catch (e) {
      modelBroke(e);
    } finally {
      store.del('ls.embLoading');
      modelJob = null;
      showModel();
    }
  })();
  return modelJob;
}
// 새로고침이나 페이지 이동은 강제 종료가 아니다. 탭이 죽을 때는 pagehide가 오지 않으므로 그때는 표시가 남는다.
addEventListener('pagehide', () => { if (modelJob) store.del('ls.embLoading'); if (jevJob) store.del('ls.jevLoading'); stopAudio('hide'); });

// JEV 모델(Kev-0.6B, 워커에서 돈다). e5처럼 불러오다 탭이 죽으면 표시가 남아 다음에는 자동으로 불러오지 않는다.
// 실패하면 e5만으로 판정한다. WebGPU가 없거나 f16 셰이더가 안 되면 jev.js가 받기 전에 멈춘다.
function loadJudgeJev(onProgress) {
  jevJob ??= (async () => {
    jevState = 'loading'; showJev(); showModel();
    store.set('ls.jevLoading', '1');
    try { jev = await loadJev(onProgress); jevState = 'ready'; }
    catch (e) {
      if (e.message !== 'off') console.warn('JEV 오류', e);  // off: 불러오는 중에 JEV 모드를 껐다
      jev = null; jevState = e.message === 'off' ? 'off' : e.message === 'nogpu' ? 'nogpu' : 'failed';
    }
    finally { store.del('ls.jevLoading'); jevJob = null; showJev(); showModel(); }
  })();
  return jevJob;
}
// 받아 둔 모델이 있을 때만 불러온다 (340MB를 저절로 받지 않는다)
const jevNow = () => jevOn && HAS_GPU && jevState === 'off' && jevCached().then(c => c && loadJudgeJev(() => {}));

function showJev() {
  $('jevBox').hidden = !HAS_GPU;
  $('jevOn').checked = jevOn;
  $('jevMsg').textContent = !jevOn ? `큰 모델(${JEV_SIZE})은 처음 한 번만 받아요. 그래픽 가속이 되는 기기(컴퓨터 Chrome 등)에서만 쓰고, 안 되면 기본 방식으로 골라요.` +
    (matchMedia('(pointer: coarse)').matches ? ' 휴대폰·태블릿에서는 데이터와 메모리가 많이 들어 권하지 않아요.' : '') : {
    off: `모델이 없으면 기본 방식으로만 골라요. 와이파이에서 한 번 받아 두면 이 기기에서 계속 써요.`,
    loading: '큰 모델을 불러오는 중…',
    ready: '큰 모델 준비됐어요. 이 기기 안에서 계산해요.',
    failed: '큰 모델을 쓸 수 없어요. 기본 방식으로 골라요.',
    nogpu: '이 기기에서는 큰 모델을 쓸 수 없어요. 기본 방식으로 골라요.',
    crashed: '지난번에 큰 모델을 불러오다 멈췄어요. 이 기기에서는 자동으로 불러오지 않아요.',
  }[jevState];
  $('getJev').hidden = !jevOn || jevState === 'ready' || jevState === 'nogpu';
  $('getJev').disabled = jevState === 'loading';
  $('getJev').textContent = jevState === 'failed' || jevState === 'crashed' ? '큰 모델 다시 받기' : `큰 모델 받기 (${JEV_SIZE}, 와이파이 권장)`;
}
$('getJev').onclick = () => loadJudgeJev(p => p.status === 'progress_total' && ($('jevMsg').textContent = '큰 모델 받는 중' + pctText(p)));
$('jevOn').onchange = () => {
  jevOn = $('jevOn').checked;
  jevOn ? store.set('ls.jev', '1') : store.del('ls.jev');
  // GPU 메모리를 비우고, 받는 중이면 받기를 멈춘다. 다시 켜면 받아 둔 파일로 불러온다.
  if (!jevOn && (jevState === 'ready' || jevState === 'loading')) { closeJev(); jev = null; jevState = 'off'; }
  showJev(); showModel();
  jevNow();
};

// 불러오기나 계산이 실패하면 음절 비교로 돌아간다. 실행이 한 번 실패하면 transformers의 실행 순서가 막혀
// 이후 계산도 모두 실패하므로(새로고침해야 풀림) 모델을 더 쓰지 않는다.
function modelBroke(e) {
  console.warn('판정 모델 오류', e);
  pipe = null; modelState = 'failed';
  modelErr = e instanceof TypeError ? '인터넷 연결을 확인하고 다시 시도해 주세요.' : '페이지를 새로고침한 뒤 다시 시도해 주세요.';
  showModel();
}

// 팩 벡터: 해시와 모델 버전이 같으면 저장해 둔 것을 쓰고, 다르면 다시 계산한다
function vectors(onProgress) {
  if (!pipe || !pack) return Promise.resolve();
  const p = pack, texts = qsents.map(s => s.text), hash = packHash(p);
  if (vecKey === hash + ':' + REV) return Promise.resolve();
  if (vecJob) return vecJob.then(() => vectors(onProgress));  // 하던 계산이 끝난 뒤 지금 팩으로 다시 확인
  vecJob = (async () => {
    let v = null;
    try {
      const saved = JSON.parse(store.get('ls.vec'));
      if (saved.hash === hash && saved.rev === REV) v = fromB64(saved.b64);
    } catch {}
    if (v?.length !== texts.length * DIM) {
      try { v = await embedAll(pipe, texts, onProgress); } catch (e) { return modelBroke(e); }
      store.set('ls.vec', JSON.stringify({ hash, rev: REV, b64: toB64(v) }));
    }
    if (pack === p) { V = v; vecKey = hash + ':' + REV; }  // 계산하는 동안 팩이 바뀌었으면 버린다
  })().finally(() => {
    vecJob = null; showModel();
    if (pipe && pack && pack !== p) vectors();  // 그사이 바뀐 팩은 prepareTalk가 busy라 건너뛰었을 수 있다 (V 없이 '준비 중'에 머물지 않게)
  });
  return vecJob;
}

function setBusy(b) {
  busy = b;
  $('mic').disabled = b || !SR;
  if (!listening) micRest();
  $('ask').disabled = b || !pack;
}

const pctText = p => p.status === 'progress_total' ? ` ${Math.round(p.progress)}% (${Math.round(p.loaded / 1e6)}/${Math.round(p.total / 1e6)}MB)` : '';

// 발표 모드에 들어갈 때: 팩이 있고 모델이 이 기기에 있으면, 마이크를 켜기 전에 불러온다
async function prepareTalk() {
  showModel();
  if (!pack || busy || (!pipe && (modelState === 'crashed' || modelState === 'failed'))) return;
  setBusy(true);  // 캐시를 확인하는 동안에도 마이크를 막는다
  try {
    if (pipe || modelState === 'loading' || await modelCached()) {
      const job = loadJudge(p => p.status === 'progress_total' && say('질문 찾기 모델 불러오는 중' + pctText(p)))
        .then(() => vectors((i, n) => say(`질문 준비 중 ${i}/${n}`)));
      job.then(() => pipe && jevNow(), () => {});  // JEV는 e5 후보를 다시 고르므로 e5 다음에. 워커에서 불러오므로 마이크를 막지 않는다.
      // 모델 불러오기가 10초를 넘으면(네트워크가 느리거나 멈춤) 마이크를 막지 않는다. 불러오기는 뒤에서 계속된다.
      const slow = new Promise(r => setTimeout(r, 10000)).then(() => modelState === 'loading' ? null : job);
      await Promise.race([job, slow]);
    }
  } catch (e) { console.warn(e); }
  finally { setBusy(false); sayNone(); }
}

function showModel() {
  const ready = modelState === 'ready', stuck = modelState === 'crashed' || modelState === 'failed';
  $('modelMsg').textContent = {
    off: '질문 찾기 모델이 없으면 글자 비교만으로 골라요. 와이파이에서 한 번 받아 두면 이 기기에서 계속 써요.',
    loading: '질문 찾기 모델을 불러오는 중…',
    ready: '질문 찾기 모델 준비됨 (이 기기 안에서 계산해요)',
    failed: '질문 찾기 모델을 쓸 수 없어요. 글자 비교만 써요. ' + modelErr,
    crashed: '지난번에 모델을 불러오다 멈췄어요. 이 기기에서는 자동으로 불러오지 않아요.',
  }[modelState];
  $('getModel').hidden = ready;
  $('getModel').disabled = modelState === 'loading';
  $('getModel').textContent = stuck ? '다시 시도' : '질문 찾기 모델 받기 (약 135MB, 와이파이 권장)';
  const j = !jevOn || !HAS_GPU ? '' : jev ? ' + 큰 모델' : { loading: ' · 큰 모델 준비 중', off: ' · 큰 모델 없음' }[jevState] || ' · 큰 모델 없이';
  $('qaState').textContent = !pack ? "준비된 질문이 없어요. [Q&A] 탭에서 만들어 주세요."
    // 모델이 준비된 뒤 질문 벡터를 계산하기 전(V 없음)도 준비 중이다. 벡터 계산이 실패하면 modelBroke가 ready를 푼다.
    : modelState === 'loading' || vecJob || (ready && !V) ? '질문 찾기 모델 준비 중… 그동안은 글자 비교로 골라요'
    : ready ? `질문 ${pack.questions.length}개 · 질문 찾기 모델(이 기기 안)${j}` : `질문 ${pack.questions.length}개 · 글자 비교로 고르는 중`;
  // 모델 받기는 질의응답 화면 맨 아래에 둔다 ('질문'이 위에 오게). 받는 동안에는 버튼을 감추고 진행을 그 자리에 보인다.
  $('qaGet').hidden = !pack || ready;
  $('qaRetry').hidden = modelState === 'loading';  // 발표 화면에 들어갈 때 저절로 불러오는 중이어도 감춘다
  $('qaRetry').textContent = stuck ? '다시 시도' : '질문 찾기 모델 받기 (약 135MB, 와이파이 권장)';
  const none = '질문 찾기 모델이 없으면 글자만 비교해서 골라요.';
  if (modelState !== 'loading') $('qaGetMsg').textContent = none;
  else if ($('qaGetMsg').textContent === none) $('qaGetMsg').textContent = '질문 찾기 모델을 불러오는 중…';  // 받기 버튼으로 받으면 진행이 이 글을 덮는다
  $('ask').disabled = busy || !pack;
}

// 프렙 창의 '모델 받기'와 질의응답 화면의 '판정 모델 받기'('다시 시도')
async function getModel(report) {
  await loadJudge(p => p.status === 'progress_total' && report('모델 받는 중' + pctText(p)));
  if (pipe && pack) await vectors((i, n) => report(`질문 준비 중 ${i}/${n}`));
  report('');
}
$('getModel').onclick = () => getModel(t => t && ($('modelMsg').textContent = t));
// 받는 동안에도 마이크와 '질문'은 쓴다(그동안은 글자 비교). 받는 동안 버튼을 감춰서 두 번 눌리지 않고, 진행은 버튼 자리 위 글에 보인다.
$('qaRetry').onclick = () => getModel(t => t && ($('qaGetMsg').textContent = t)).finally(showModel);

// ---- 질의응답 화면 ----
// Q&A를 켜면 누를 것 없이 듣는다. 말하는 동안 글자 비교로 가장 비슷한 질문의 답 카드를 바로 띄우고, 말이 끝나면(확정 결과) 질문 찾기 모델로 다시 골라
// 확실하면 카드를 잠근다. 잠긴 동안 발표자가 답하는 말에는 카드가 바뀌지 않고, 묻는 말끝이나 다른 질문과 확실히 맞는 말이 들리면 새 질문으로 본다.
// ponytail: 묻는 말끝은 어림이다(답에 '…해 주세요'가 나오면 새 질문으로 본다). 틀리면 '다음 질문'을 누른다
let qaMode = false, qSeg = null, qLock = null, qaIdx = -1;  // qSeg: 지금 질문으로 모으는 말 { from: 인식 결과 번호, done, cur }, qLock: 잠근 카드의 질문 id('none': 해당 없음), qaIdx: 마지막 인식 결과 번호
let asked = '';  // 마지막으로 판정한 질문. 전체 목록에서 고른 카드에도 보여 준다.
const ASK = /(까요|나요|니까|가요|죠|뭐예요|뭔가요|어때요|는지요|은지요|궁금(합니다|해요|한데요)|알고\s*싶(어요|습니다)|주세요|주시겠어요|주실\s*수\s*있나요)\s*[?？]?$/;
const isAsk = t => ASK.test(t.trim()) || /[?？]\s*$/.test(t);
// 왼쪽 '들은 질문' 칸: 안내 글은 작게, 들은 질문은 크게
function liveMsg(t) { const l = $('live'); l.textContent = t; l.className = ''; delete l.dataset.src; }
function liveQ(t) { if (!t) return liveMsg(''); const l = $('live'); l.textContent = '“' + t + '”'; l.className = 'q'; }
let judgeN = 0;  // 판정 번호. 새 질문을 시작하면 늘려서 늦게 끝난 판정을 버린다.
// 새 질문을 받을 준비: 카드·후보를 지우고 다음 인식 결과부터 모은다
function freshQ() {
  qLock = null; judgeN++; asked = '';
  qSeg = { from: qaIdx + 1, done: '', cur: '' };
  $('card').hidden = true; $('hits').hidden = true; $('chips').textContent = ''; $('chips').classList.remove('final'); $('qaTime').textContent = ''; $('qaLow').hidden = true;
}

function setQa(on) {
  if (on) { tape.close(0); qaAt = Date.now(); closeUndo(); stopAudio('qa'); if (listening) saveRun(); }  // 질의응답에서 하는 말은 애드리브가 아니다. 목소리 분석은 다음 시작 때 다시 켠다
  qaMode = on;
  sayNone();  // 돌아왔을 때 예전 말이 남지 않게
  document.body.classList.toggle('qa', on);
  $('qaBtn').textContent = on ? '대본으로' : '질의응답';
  if (on) {
    qaIdx = listening ? resFinal - 1 : -1; freshQ();
    scrollTo(0, 0); showModel(); renderAll();
    liveMsg(!pack ? '' : SR ? '질문을 따라 말하면 답 카드가 바로 떠요.' : NO_SR);
    if (SR && !listening && pack) start();  // Q&A를 누른 것이 시작이다(누를 것을 줄인다)
  }
  else { qSeg = null; qLock = null; jump(cur); }  // 질의응답 중에 들은 말에 커서가 끌려가지 않게
  askBtn(); showCoach();
}
// 발표 중 질의응답에 다녀와 대본을 이어 읽으면 목소리 분석은 다음 마이크 시작까지 꺼져 있다. 결과 창에 그 때를 적는다
$('qaBtn').onclick = () => {
  setQa(!qaMode);
  if (!qaMode && listening && runAud && !runAud.off && !au && cur < S.s.length) runAud = { off: 'qa', at: wallSum() };
};

// '다음 질문'은 카드가 잠겼을 때만. 답 카드를 연 동안(body.carded)은 카드를 화면 위로 올린다
function askBtn() {
  $('ask').hidden = !qLock;
  $('askHint').hidden = !qLock || $('card').hidden;
  document.body.classList.toggle('carded', !$('card').hidden);
}
$('ask').onclick = () => {
  freshQ(); askBtn();
  liveMsg('다음 질문을 따라 말해 주세요.');
  if (SR && !listening) start();
};

// 들은 말. 말하는 동안에는 글자 비교 1등의 답을 바로 띄우고(잠그지 않는다), 확정되면 판정한다. 잠긴 동안에는 새 질문인지만 본다
function onQuestion(q, fin, last, idx) {
  if (!qSeg || !pack) return;
  if (qLock) { if (fin && last.trim()) newAsk(last.trim(), idx); return; }
  qSeg.cur = q;
  const text = (qSeg.done + q).replace(/\s+/g, ' ').trim();
  if (!text) return;
  liveQ(text.slice(-80));
  if (fin) return judge(text);
  const top = rank(pack, qsents, text).slice(0, 3);
  if (top[0]?.b > 0) openCard(top[0].q, top, text, 'live', 0);
}
// 잠긴 동안 확정된 말이 새 질문인가: 묻는 말끝이거나, 다른 질문과 확실히 맞으면(모델이 있으면 확신, 없으면 글자 비교 0.6 이상)
async function newAsk(t, idx) {
  const lock = qLock;
  let fresh = isAsk(t);
  if (!fresh) {
    try {
      const qv = pipe && V ? await embed(pipe, [t]) : null, all = rank(pack, qsents, t, qv, V);
      fresh = !!all[0] && all[0].q.id !== lock && (qv ? confidence(all).sure : all[0].b >= 0.6);
    } catch (e) { modelBroke(e); }
  }
  if (!fresh || qLock !== lock || !qaMode) return;
  freshQ();
  qSeg = { from: idx, done: '', cur: t };
  judge(t);
}

// 확정된 질문을 e5 + 음절 비교로 판정. JEV 모드면 Kev가 e5 후보 5개와 '해당 없음' 가운데 다시 고른다.
async function judge(text) {
  if (!pack) return;
  const n = ++judgeN, t = performance.now();
  asked = text;
  let qv = null;
  try { if (pipe && V) qv = await embed(pipe, [text]); } catch (e) { modelBroke(e); }
  if (n !== judgeN) return;
  const all = rank(pack, qsents, text, qv, V), ms = Math.round(performance.now() - t);
  let top = all.slice(0, 3), jv = null, jmsg = '';
  if (qv && jev && jevOn) {
    const t1 = performance.now(), five = all.slice(0, 5);
    try {
      const late = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), JEV_TIMEOUT));
      // 질문은 끝 300자까지만 (길게 이어 말해도 입력이 수천 토큰이 되지 않게)
      jv = { ...rerank(five, await Promise.race([jev(text.slice(-300), five.map(r => r.q.q)), late])), ms: Math.round(performance.now() - t1) };
      top = jv.chips;
    } catch (e) {
      // 늦은 것도 오류처럼 닫는다. 워커는 한 번에 하나씩 처리하므로 멈춘 판정 뒤의 판정도 모두 늦어진다. 'JEV 다시 시도'로 다시 연다.
      const slow = e.message === 'timeout';
      if (!slow) console.warn('JEV 오류', e);
      closeJev(); jev = null; jevState = 'failed'; showJev(); showModel();
      jmsg = ' · 큰 모델이 안 돼서 기본 방식으로 골랐어요';
    }
    if (n !== judgeN) return;
  }
  // 확실하면 카드를 열고 잠근다: 모델이 있으면 '확신 낮음'이 아닐 때, 없으면 글자 비교 0.3 이상. 아니면 후보 칩과 '잘 모르겠어요'(같은 질문을 이어 모은다)
  const c = qv ? confidence(all) : null, best = jv?.noneFirst ? null : top[0], ok = !!best && (qv ? !c.low : best.b >= 0.3);
  $('qaTime').textContent = (qv ? '이 기기 안에서 골랐어요' : '글자 비교로 골랐어요') + ` · ${ms + (jv?.ms ?? 0)}ms` + jmsg;
  liveQ(text);  // 들은 질문은 카드를 열어도 왼쪽에 남는다
  if (ok) openCard(best.q, top, text, 'auto', 0);
  else { $('card').hidden = true; chips(top, text, true, jv?.noneFirst, !!qv); askBtn(); }
  $('qaLow').hidden = ok;
}

function chip(label, fn, cls = '') {
  const b = document.createElement('button');
  b.className = 'chip ' + cls;
  b.textContent = label;
  b.onclick = fn;
  return b;
}

// noneFirst: JEV가 '해당 없음'을 높은 확률로 골랐으면 맨 앞에. sim: e5 판정이면 칩마다 유사도를 보인다
function chips(top, text, final, noneFirst = false, sim = false) {
  const box = $('chips');
  box.textContent = '';
  box.classList.toggle('final', final);  // 판정이 끝난 후보는 번호를 달고 1순위에 테두리
  // 말하는 동안 바뀌는 후보는 읽어 주지 않는다 (화면 읽기 소리가 질문 인식에 섞이지 않게). 판정이 끝나면 읽어 준다.
  $('qaRes').setAttribute('aria-busy', !final);
  const none = final && chip('해당 없음 · 관련 대본 구간 보기', () => { box.textContent = ''; $('qaLow').hidden = true; showHits(asked); }, 'none');
  if (none && noneFirst) box.append(none);
  top.forEach((r, i) => {
    const b = chip(r.q.q, () => openCard(r.q, top, text, final ? 'chip' : 'live', i), i ? '' : 'top');
    if (final) { const n = document.createElement('span'); n.className = 'n'; n.textContent = i + 1; b.prepend(n); }
    box.append(b);
  });
  if (none && !noneFirst) box.append(none);
}

// 카드는 다음 '질문'을 누를 때까지 저절로 바뀌지 않는다
// how: 어떻게 열었나('chip', 'live' 말하는 중의 칩, 'more' 카드 아래 칩, 'list' 전체 목록, 'auto' 자동). rank: 후보 중 몇째(0부터)
function openCard(q, top = [], text = '', how = '', rank = -1) {
  if (how !== 'live') { qLock = q.id; qSeg = { from: qaIdx + 1, done: '', cur: '' }; }  // 다음 말은 답이거나 새 질문
  $('chips').textContent = ''; $('hits').hidden = true; if (how !== 'live') liveQ(text); $('qaLow').hidden = true;
  $('cardHeard').textContent = how === 'live' ? '듣는 중 · 가장 비슷한 질문' : rank < 0 ? '고른 질문' : rank ? '비슷한 질문' : '가장 비슷한 질문';
  $('cardRank').hidden = rank < 0;
  $('cardRank').textContent = (rank + 1) + '순위';
  $('cardQ').textContent = q.q;
  $('cardKeys').replaceChildren(...(q.keys || []).map(k => mk('span', k)));
  $('cardCheck').hidden = !q.check;
  const ul = $('cardA');
  ul.textContent = '';
  for (const a of q.answer.length ? q.answer : ['준비된 답이 없어요.']) {
    const li = document.createElement('li');
    li.textContent = a;
    ul.append(li);
  }
  $('cardSrc').textContent = q.source ? '근거: ' + q.source : '';
  $('cardSrc').hidden = !q.source;
  cardSlide(q);
  cardMat(q);
  // 카드 아래: 다른 후보(번호는 순위)와 '해당 없음'. 답의 일부로 보이지 않게 이름표를 단다
  const more = $('cardMore');
  more.textContent = '';
  if (top.length) {
    if (top.some(r => r.q !== q)) {
      const p = document.createElement('p');
      p.className = 'small';
      p.textContent = '다른 후보';
      more.append(p);
    }
    top.forEach((r, i) => {
      if (r.q === q) return;
      const b = chip(r.q.q, () => openCard(r.q, top, text, 'more', i));
      const n = document.createElement('span'); n.className = 'n'; n.textContent = i + 1; b.prepend(n);
      more.append(b);
    });
    more.append(chip('해당 없음 · 관련 대본 구간 보기', () => showHits(asked), 'none'));
  }
  const was = $('card').hidden;
  $('card').hidden = false;
  askBtn();
  if (was) $('card').scrollIntoView({ block: 'start' });
  if (['chip', 'more', 'list'].includes(how)) $('cardQ').focus({ preventScroll: true });  // 누른 칩은 사라지므로 포커스를 답 카드 제목으로 (화면 읽기도 답이 열린 것을 안다). 자동으로 열릴 때는 포커스를 뺏지 않는다
}

// '해당 없음'(시안): 들은 질문과 가까운 대본 문장을 보여 주고, 누르면 질의응답에서 나가 그 문장으로 간다. 없으면 전체 질문 목록을 연다.
function showHits(text) {
  const ss = sents.map((_, i) => words.filter(w => w.s === i).map(w => w.t).join(' ')), hs = text ? scriptHits(ss, text) : [];
  $('card').hidden = true; qLock = 'none'; qSeg = { from: qaIdx + 1, done: '', cur: '' }; askBtn();
  $('hits').hidden = false;
  $('hitList').replaceChildren(...(hs.length ? hs.map(h => {
    const b = chip(h.t.length > 90 ? h.t.slice(0, 89) + '…' : h.t, () => { $('hits').hidden = true; setQa(false); jump(sentStart(h.i), 'tap'); });
    const n = document.createElement('small'); n.textContent = `대본 ${h.i + 1}번째 문장`; b.append(n);
    return b;
  }) : [mk('p', '비슷한 대본 문장을 찾지 못했어요. 아래 전체 질문 목록에서 골라 보세요.', 'small')]));
  if (!hs.length) { $('all').open = true; $('all').scrollIntoView(); }
  $('hitsH').focus({ preventScroll: true });  // 누른 칩이 사라지므로 포커스를 이 제목으로 (Tab으로 첫 대본 칩에 닿는다)
}

// 마지막 수단: 검색칸이 달린 전체 질문 목록
// 검색은 친 글자 그대로 비교한다. match.js의 norm은 AI를 에이아이로 바꿔서 'ai'나 '20'으로 못 찾는다.
function renderAll() {
  const f = plain($('allQ').value), box = $('allList');
  box.textContent = '';
  for (const q of pack?.questions || [])
    if (!f || plain([q.q, ...q.alts].join(' ')).includes(f))
      box.append(chip(q.q, () => { $('all').open = false; openCard(q, [], asked, 'list'); }));
}
$('allQ').oninput = renderAll;
// 브라우저 기본 지우기(×)는 너무 작아서 칸을 텍스트로 두고, 누르면 전체를 골라 새로 치면 바로 바뀌게 한다
$('allQ').onfocus = e => setTimeout(() => e.target.select());

// ---- Q&A 준비 ([Q&A] 탭) ----
// draft: 화면의 질문 목록(빈 질문도 둔다). 고칠 때마다 빈 질문을 뺀 팩으로 바로 저장한다(qa.js cleanPack). 질문 벡터는 고치기를 멈춘 뒤 다시 계산한다.
// 발표자가 고친 질문은 mine으로 두어 '질문 다시 만들기'에도 남긴다. qOpen: 펼쳐 둔 질문 id(다시 그려도 펼친 채로)
let draft = [], genCtl = null, qOpen = new Set(), vecT = 0;
const copyQs = qs => qs.map(q => ({ ...q, alts: [...q.alts], answer: [...q.answer], keys: [...(q.keys || [])] }));
const prepMsg = (t, quiet) => { $('prepMsg').textContent = t; if (t && !quiet) tell(t); };  // 목록 위 줄은 아래 단추에서 멀다. 결과·오류는 토스트로도, 진행 문구(quiet)는 줄에만
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function touched(it) {
  if (it) it.mine = true;
  const items = draft.filter(q => q.q.trim());
  $('qCount').textContent = items.length;
  if (!items.length) { store.del(sk('pack')); store.del('ls.vec'); setPack(null); showModel(); return; }
  let p;
  try { p = cleanPack({ questions: items }); } catch (e) { return prepMsg(e.message); }
  if (!save(sk('pack'), JSON.stringify(p))) prepMsg('이 기기에 저장하지 못했어요. 저장 공간이 가득 찼어요. 쓰지 않는 발표를 지우거나 질문을 내보내 두세요.');
  setPack(p);
  clearTimeout(vecT);
  if (pipe) vecT = setTimeout(() => vectors().then(showModel), 1500);
  showModel();
}

function info(have = []) {
  return {
    topic: $('topic').value.trim(),
    audience: $('audience').value.trim(),
    n: Math.max(1, Math.min(40, Math.round(+$('count').value) || 20)),
    script: $('text').value.normalize('NFC').trim(),
    outline: pinfo.outline || '', refs: pinfo.refs || '', rubric: rubOf(pinfo.rubric || ''), have,
  };
}

// 발표 정보 (대본마다). 'Q&A 준비'와 'AI 도구'의 같은 data-info 칸이 같은 값을 쓴다. 창을 열 때 채운다.
let pinfo = {};
function fillInfo() {
  for (const el of document.querySelectorAll('[data-info]'))
    el.value = pinfo[el.dataset.info] ?? (el.tagName === 'SELECT' ? el.options[0].value : el.defaultValue);
  $('gMin').value = target || '';
}
for (const el of document.querySelectorAll('[data-info]'))
  el.oninput = el.onchange = () => { pinfo[el.dataset.info] = el.value; store.set(sk('qaInfo'), JSON.stringify(pinfo)) || tell(FULL); };

function field(tag, label, value, set) {
  const l = document.createElement('label');
  const el = document.createElement(tag);
  l.className = 'small';
  l.append(label, el);
  el.value = value;
  if (tag === 'textarea') el.rows = Math.min(8, Math.max(2, value.split('\n').length));
  el.oninput = () => set(el.value);
  return l;
}

// 분류마다 묶고(CATS 차례, 분류가 없으면 '기타'), 질문은 한 줄로 접어 둔다. 찾기 칸은 질문과 바꿔 묻는 말에서 찾는다
// 발표 준비 순서: 대본 → 슬라이드로 나누기 → 슬라이드 만들기 → 질문 만들기 → 답 슬라이드. 끝난 단계는 ✓, 다음 단계는 채운 단추
function updFlow() {
  const text = $('text').value, ps = paraSpans(text);
  const ok = { gen: !!text.trim(), tidy: ps.filter(([a, b]) => slideHead(text.slice(a, b))).length >= 2, deck: slideRec?.kind === 'ai', qa: draft.some(q => q.q.trim()), ans: draft.some(q => q.card) };
  const next = Object.keys(ok).find(k => !ok[k]);
  for (const b of $('flow').querySelectorAll('button')) { b.classList.toggle('ok', ok[b.dataset.f]); b.classList.toggle('next', b.dataset.f === next); }
}
$('flow').onclick = e => {
  const f = e.target.closest('button')?.dataset.f;
  const done = e.target.closest('button').classList.contains('ok');
  // 끝난 단계는 창만 연다(AI는 '나누기'·'슬라이드 만들기'를 눌러야 다시 부른다). 받아 둔 결과가 있어도 다시 부르지 않는다
  if (f === 'tidy' || f === 'deck') { openAi(f); if (!done && aiRes?.tab !== f) aiStart(); }
  else if (f === 'qa' || f === 'ans') { $('tabs').querySelector('[data-tab="qa"]').click(); if (f === 'qa' && !done && !genCtl) $('gen').click(); }  // 만드는 중에 누르면 멈추지 않는다
};
function renderDraft() {
  updFlow();
  const box = $('qList'), f = plain($('qFind').value), groups = new Map(CATS.map(c => [c, []]));
  draft.forEach((it, i) => { if (!f || plain([it.q, ...it.alts].join(' ')).includes(f)) groups.get(CATS.includes(it.cat) ? it.cat : '기타').push(i); });
  $('qCount').textContent = draft.filter(q => q.q.trim()).length;
  $('gen').textContent = genCtl ? '멈추기' : draft.length ? '질문 다시 만들기' : '질문 만들기';
  $('genMore').hidden = !draft.length || !!genCtl;
  box.replaceChildren(...[...groups].flatMap(([c, is]) => {
    if (!is.length) return [];
    const h = mk('h3', c); h.append(mk('span', String(is.length)));
    return [h, ...is.map(qItem)];
  }));
  if (!box.children.length) box.append(mk('p', draft.length ? '찾는 질문이 없어요.' : "아직 질문이 없어요. '질문 만들기'를 눌러 주세요.", 'small'));
}
function qItem(i) {
  const it = draft[i], d = mk('details', '', 'qitem' + (it.check ? ' check' : '')), sm = mk('summary'), body = mk('div', '', 'qbody'), qt = mk('span', it.q || '새 질문', 'qt');
  d.open = qOpen.has(it.id);
  d.ontoggle = () => { d.open ? qOpen.add(it.id) : qOpen.delete(it.id); };
  const keys = mk('span', '', 'qk');
  keys.append(...(it.keys || []).filter(k => k.trim()).slice(0, 3).map(k => mk('span', k.trim())));
  sm.append(qt, keys, ...(it.check ? [mk('span', '직접 확인', 'qb warn')] : []), ...(it.card ? [mk('span', '답 슬라이드', 'qb')] : []), ...(it.slide ? [mk('span', `슬라이드 ${it.slide}`, 'qb')] : []), ...(imgs.has(it.id) ? [mk('span', '그림', 'qb')] : []));
  const set = (f, redraw) => v => { f(v); touched(it); if (redraw) renderDraft(); else qt.textContent = it.q || '새 질문'; };
  const cat = document.createElement('select'), cl = mk('label', '분류 ', 'small');
  cat.append(...CATS.map(c => new Option(c, c, false, c === (it.cat || '기타'))));
  cat.onchange = () => set(v => { it.cat = v; }, true)(cat.value);
  cl.append(cat);
  const chk = document.createElement('label'), cb = document.createElement('input');
  chk.className = 'chk'; cb.type = 'checkbox'; cb.checked = it.check; cb.setAttribute('aria-label', `${it.q || '새 질문'} 직접 확인`);
  cb.onchange = () => set(v => { it.check = v; }, true)(cb.checked);
  chk.append(cb, ' 직접 확인');
  const del = mk('button', '삭제'); del.setAttribute('aria-label', `${it.q || '새 질문'} 삭제`);
  del.onclick = () => { draft.splice(i, 1); touched(); if (imgs.delete(it.id)) media('readwrite', st => st.delete(`${lib.cur}:img:${it.id}`)).catch(() => {}); renderDraft(); $('addQ').focus(); };
  const row = mk('div', '', 'row'), src = mk('p', '근거: ' + it.source, 'small'), web = mk('p', '', 'small');
  src.hidden = !it.source;
  if (it.card?.ev?.length) web.append('웹 근거(원문을 열어 확인해 주세요): ', ...it.card.ev.flatMap((e, j) => [...(j ? [' · '] : []), evLink(e)]));
  web.hidden = !web.childNodes.length;
  row.append(chk, mk('span', '', 'grow'), del);
  body.append(
    field('input', '질문', it.q, set(v => { it.q = v; })),
    field('textarea', '바꿔 묻는 말 (한 줄에 하나)', it.alts.join('\n'), set(v => { it.alts = v.split('\n'); })),
    field('textarea', '답 (한 줄에 하나)', it.answer.join('\n'), set(v => { it.answer = v.split('\n'); })),
    field('input', '핵심 키워드 (쉼표로 나눠 2~3개, 답 카드 맨 위에 보여요)', (it.keys || []).join(', '), set(v => { it.keys = v.split(/[,，]/); })),
    cl, ...qMat(it, set), src, web, row,
  );
  d.append(sm, body);
  return d;
}
$('qFind').oninput = renderDraft;

// 받은 질문 팩을 목록에 넣는다. 다시 만들 때는 발표자가 고친 질문(mine)을 남기고, 더 만들 때는 모두 남긴다. 새 질문은 id를 새로 붙인다(남긴 질문과 겹치지 않게)
function takePack(p, how, keep = draft.filter(q => q.mine)) {
  const fresh = copyQs(p.questions).map(q => ({ ...q, id: newId(), mine: undefined }));
  draft = [...keep, ...fresh];
  touched(); renderDraft();
  const n = fresh.filter(q => q.check).length;
  prepMsg(`${how} 질문 ${fresh.length}개를 넣었어요.` + (keep.length && how !== '더 만든' ? ` 직접 고친 질문 ${keep.length}개는 그대로 뒀어요.` : '') + (n ? ` '직접 확인'이 붙은 ${n}개는 자료에 없거나 웹에서 찾은 근거라서 원문을 확인해 주세요.` : ''));
}


// ---- 부가자료: 올린 발표 자료(슬라이드)와 답에 붙인 그림 (이 기기의 IndexedDB에만 둔다. 파일로 내보내기에는 들어가지 않는다) ----
// slideRec: 지금 대본의 슬라이드 { kind, name, slides, thumbs: 쪽 그림이 있는 쪽 번호 } | null, imgs: 그림을 붙인 질문 id. objectURL은 대본을 바꿀 때 놓는다
let slideRec = null, imgs = new Set(), matSeq = 0;
const murls = new Map();
async function mediaUrl(k) {
  if (!murls.has(k)) { const b = await mediaGet(k); if (!(b instanceof Blob)) return null; murls.set(k, URL.createObjectURL(b)); }
  return murls.get(k);
}
const dropUrl = k => { if (murls.has(k)) { URL.revokeObjectURL(murls.get(k)); murls.delete(k); } };
function freeMedia() { for (const u of murls.values()) URL.revokeObjectURL(u); murls.clear(); }
async function loadMedia() {
  const id = lib.cur, [rec, tk, ik] = await Promise.all([mediaGet(`${id}:slides`), mediaKeys(`${id}:thumb:`), mediaKeys(`${id}:img:`)]);
  if (id !== lib.cur) return;
  slideRec = Array.isArray(rec?.slides) ? { ...rec, thumbs: new Set(tk.map(k => +String(k).split(':')[2])) } : null;
  imgs = new Set(ik.map(k => String(k).split(':').slice(2).join(':')));
  showMat();
  if (tab === 'qa') renderDraft();
}
// 읽은 자료를 이 대본에 둔다. PDF는 쪽 그림을 뒤에서 만든다(앞 60쪽)
async function keepSlides(file, kind, slides) {
  const id = lib.cur, my = upSeq;  // 만들기에서 '빼기'를 누르면 upSeq가 바뀐다
  try { await mediaDel(`${id}:thumb:`); await mediaPut(`${id}:slides`, { kind, name: file.name, slides: slides.map(({ n, title, body }) => ({ n, title, body })) }); } catch { return; }
  if (my !== upSeq) return mediaDel(`${id}:slides`);  // 저장하는 사이에 뺐으면 되살리지 않는다
  for (const k of [...murls.keys()]) if (k.startsWith(`${id}:thumb:`)) dropUrl(k);
  slideRec = { kind, name: file.name, slides, thumbs: new Set() };
  showMat();
  if (kind !== 'pdf') return;
  try {
    const th = await pdfThumbs(file);
    for (const [i, b] of th.entries()) if (b) await mediaPut(`${id}:thumb:${i + 1}`, b);
    if (lib.cur === id && slideRec?.name === file.name) slideRec.thumbs = new Set(th.flatMap((b, i) => b ? [i + 1] : []));
  } catch (e) { console.warn('쪽 그림', e); }
}
// [Q&A] 탭 위 자료 줄
function showMat() {
  updFlow();
  $('qaMatT').textContent = slideRec ? `발표 자료: ${slideRec.name} · ${slideRec.slides.length}장. 답마다 맞는 슬라이드를 붙여요.` : '발표 자료(PPTX·PDF)를 올리면 답에 맞는 슬라이드를 붙여요. 그림은 질문마다 붙일 수 있어요.';
  $('qaMatBtn').textContent = slideRec ? '자료 바꾸기' : '발표 자료 올리기';
  // 문단 카드의 '슬라이드 N' 칩은 장수만 본다. 편집 화면이 아니면 돌아올 때(setMode) 그리고, 글 치는 중이면 카드를 닫을 때 그린다
  const n = slideRec?.slides.length || 0;
  if (n !== showMat.n && editing() && !$('cList').contains(document.activeElement)) { showMat.n = n; renderCards(); }
}
$('qaMatBtn').onclick = () => $('qaFile').click();
// 웹에서 근거 찾기: 켜 두면 질문을 만들 때마다 AI가 대본 내용으로 웹을 검색한다(검색어에 대본 내용이 들어간다). 고른 것은 이 기기에 남긴다
$('webOn').checked = store.get('ls.webOn') !== '0';
$('webOn').onchange = () => store.set('ls.webOn', $('webOn').checked ? '1' : '0');
// 슬라이드 색(만든 슬라이드와 답 슬라이드 모두). 쪽 그림은 '적용'할 때의 색으로 굳는다
const theme = () => THEMES[store.get('ls.slideTheme')] ? store.get('ls.slideTheme') : 'paper';
$('deckTheme').replaceChildren(...Object.entries(THEMES).map(([k, t]) => { const o = mk('option', t); o.value = k; return o; }));
$('deckTheme').value = theme();
$('deckTheme').onchange = () => { store.set('ls.slideTheme', $('deckTheme').value); if (aiRes?.tab === 'deck') showDeck(aiRes); };
$('qaFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  prepMsg('자료를 읽는 중이에요…', true);
  try {
    const { kind, slides } = await slidesFrom(f);
    pinfo.outline = outlineLines(slides); store.set(sk('qaInfo'), JSON.stringify(pinfo)); fillInfo();  // 질문을 만들 때 슬라이드 개요를 보내 AI가 답마다 슬라이드를 고른다
    await keepSlides(f, kind, slides);
    renderDraft();
    prepMsg(`슬라이드 ${slides.length}장을 읽었어요. '질문 다시 만들기'를 누르면 답마다 맞는 슬라이드를 붙여요.`);
  } catch (err) { prepMsg('자료를 읽지 못했어요. ' + err.message); }
};
// 그림 붙이기: 긴 변 1280px JPEG로 줄여 둔다
async function shrinkImg(file, max = 1280) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
}
// 질문 하나의 부가자료 칸: 답에 띄울 슬라이드 고르기(자료가 있을 때), 그림 붙이기·빼기
// 슬라이드 고르기 선택지: 맨 앞 하나(값 0)와 '번호. 제목'. v가 고른 쪽
const slideOpts = (first, v) => [new Option(first, 0), ...slideRec.slides.map(x => new Option(`${x.n}. ${x.title}`.slice(0, 50), x.n, false, x.n === v))];
function qMat(it, set) {
  const out = [], key = () => `${lib.cur}:img:${it.id}`;
  if (slideRec) {
    const sel = document.createElement('select'), l = mk('label', '답에 띄울 슬라이드 ', 'small');
    sel.append(...slideOpts('없음', it.slide));
    sel.onchange = () => set(v => { it.slide = +v || undefined; }, true)(sel.value);
    l.append(sel); out.push(l);
  }
  const pick = document.createElement('input'), l = mk('label', imgs.has(it.id) ? '그림 바꾸기 ' : '그림 붙이기 ', 'small');
  pick.type = 'file'; pick.accept = 'image/*';
  pick.onchange = async () => {
    const f = pick.files[0];
    if (!f) return;
    try { await mediaPut(key(), await shrinkImg(f)); dropUrl(key()); imgs.add(it.id); renderDraft(); }
    catch { prepMsg('그림을 붙이지 못했어요. 다른 그림 파일로 해 보세요.'); }
  };
  l.append(pick); out.push(l);
  if (imgs.has(it.id)) {
    const im = new Image(), rm = mk('button', '그림 빼기');
    im.className = 'qimg'; im.alt = '답에 붙인 그림';
    mediaUrl(key()).then(u => { if (u) im.src = u; });
    rm.onclick = async () => { await media('readwrite', st => st.delete(key())).catch(() => {}); dropUrl(key()); imgs.delete(it.id); renderDraft(); };
    out.push(im, rm);
  }
  return out;
}
// 답 슬라이드(근거가 있는 답만): 결론 한 줄, 모양(숫자·비교·흐름·인용)대로 칸, 맨 아래 출처(웹 자료는 원문 링크)
const evLink = e => { const t = e.t + (e.a ? ` (${e.a})` : ''); if (!e.u) return t; const a = mk('a', t); a.href = e.u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = e.x; return a; };
function cardSlide(q) {
  const c = q.card, box = $('cardSlide');
  box.hidden = $('cardSay').hidden = !c;
  const sc = c && { ...c, kicker: `${q.cat ? q.cat + ' · ' : ''}Q. ${q.q}`, head: c.head || q.q, fl: c.ev?.length ? '출처: ' : '근거: 대본과 참고 자료', foot: (c.ev || []).map(e => ({ t: e.t + (e.a ? ` (${e.a})` : ''), u: e.u })) };
  box.innerHTML = c ? slideHTML({ ...sc, fit: fitOf(sc, theme()) }, theme()) : '';  // slideHTML이 글을 이스케이프한다
}
// 답 카드의 부가자료: 붙인 그림이 먼저, 없으면 고른 슬라이드(쪽 그림이 있으면 그림, 없으면 제목과 글)
async function cardMat(q) {
  const box = $('cardMat'), my = ++matSeq, id = lib.cur, sl = q.slide && slideRec?.slides[q.slide - 1], mine = imgs.has(q.id);
  box.replaceChildren(); box.hidden = true;
  const url = mine ? await mediaUrl(`${id}:img:${q.id}`) : sl && slideRec.thumbs.has(q.slide) ? await mediaUrl(`${id}:thumb:${q.slide}`) : null;
  if (my !== matSeq) return;
  if (url) {
    const im = new Image(); im.src = url; im.alt = mine ? '답에 붙인 그림' : `슬라이드 ${q.slide}: ${sl.title}`;
    box.append(im, ...(mine ? [] : [mk('span', `슬라이드 ${q.slide}`, 'ms')]));
  } else if (sl) { const d = mk('div', '', 'st'); d.append(mk('b', `슬라이드 ${q.slide} · ${sl.title}`), ...(sl.body ? [mk('p', sl.body.slice(0, 240))] : [])); box.append(d); }
  box.hidden = !box.children.length;
}

function openQa() {
  draft = copyQs(pack?.questions || []);
  fillInfo(); renderDraft(); showModel(); showJev();
  $('prepTitle').focus({ preventScroll: true });
}

// 질문 만들기: 칸을 채우지 않아도 대본(과 올린 자료·평가 기준)으로 만든다. more: 지금 질문과 겹치지 않게 5개 더
async function genQs(more) {
  if (genCtl) return genCtl.abort();
  const inf = info(more ? draft.map(q => q.q.trim()).filter(Boolean) : []);
  if (!inf.script) return prepMsg('먼저 [대본]에 대본을 써 주세요.');
  if (more) inf.n = 5;
  genCtl = new AbortController(); renderDraft();
  let webFail = false;
  try {
    // 웹 조사(켰을 때): 실패해도 질문은 대본으로 만든다
    if ($('webOn').checked) {
      prepMsg('AI가 웹에서 근거를 찾는 중이에요…', true);
      try { inf.web = await research(inf, { signal: genCtl.signal, onProgress: x => prepMsg(`웹에서 근거를 찾는 중… 검색 ${x.searches}번 · 자료 ${x.found}건`, true) }); }
      catch (e) { if (e.name === 'AbortError') throw e; webFail = true; console.warn('웹 조사 실패', e); }
    }
    prepMsg('AI가 질문을 만드는 중이에요…', true);
    const p = await generatePack(inf, {
      signal: genCtl.signal,
      onProgress: x => prepMsg(x.chars ? `AI가 쓰는 중… 질문 ${x.questions}개` : 'AI가 생각하는 중…', true),
    });
    takePack(p, more ? '더 만든' : 'AI가 만든', more ? draft : undefined);
    if (webFail) tell('웹 조사는 하지 못해서 대본과 참고 자료로만 만들었어요.');
  } catch (e) {
    prepMsg(e.name === 'AbortError' ? '멈췄어요.' : e.message, e.name === 'AbortError');  // 다른 발표로 가서 멈춘 것까지 토스트로 알리지 않는다
  } finally {
    genCtl = null; renderDraft();
  }
}
$('gen').onclick = () => genQs(false);
$('genMore').onclick = () => genQs(true);


$('addQ').onclick = () => {
  const id = newId();
  draft.push({ id, q: '', alts: [], answer: [], keys: [], source: '', check: false, mine: true });
  qOpen.add(id); renderDraft();
  $('qList').querySelector(`.qitem[open] input`)?.focus();
};

$('exportPack').onclick = () => {
  let p;
  try { p = cleanPack({ questions: draft }); } catch (e) { return prepMsg('내보낼 질문이 없어요.'); }
  download('qa-pack.json', JSON.stringify(p, null, 2));
};
$('importBtn').onclick = () => $('importFile').click();
$('importFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 2e6) return prepMsg('파일이 너무 커요. 질문 팩 JSON 파일인지 확인해 주세요.');
  let p;
  try { p = parsePack(await f.text()); } catch (err) { return prepMsg('가져오지 못했어요. ' + err.message); }
  if (draft.length && !confirm(`지금 질문 ${draft.length}개를 가져온 질문으로 모두 바꿀까요? 되돌릴 수 없어요.`)) return;
  takePack(p, '파일에서 가져온', []);
};


// ---- 알림: 열린 창이 있으면 그 창의 상태 줄에, 없으면 화면 아래에 ----
// stay: 6초 뒤 사라지지 않고 [닫기]를 누르거나 다른 알림이 올 때까지 남는다
function tell(t, { stay = false } = {}) {
  const box = document.querySelector('dialog[open] [role=status]');
  if (box) { box.textContent = t; return; }
  $('toastT').textContent = t;
  $('toastX').hidden = !stay;
  $('toast').hidden = !t;
  clearTimeout(tell.h);
  if (!stay) tell.h = setTimeout(() => { $('toast').hidden = true; }, 6000);
}
$('toastX').onclick = () => { $('toast').hidden = true; };
const unstay = () => { if (!$('toastX').hidden) $('toast').hidden = true; };  // 남겨 둔 안내는 시작하거나 대본을 바꾸면 닫는다

// ---- 대본 고르기, 새로 만들기, 이름 바꾸기, 지우기 (편집 화면에서만) ----
function loadScript() {
  stopAudio('load');
  stopHear(); edAudio.pause(); cardAt = -1; cardNew = false; diffSec = -1; upSlides = null; showUp();  // 앞 대본의 화면 값(열린 카드, 읽어 주던 소리, 올린 자료 칩)은 비운다
  genCtl?.abort(); aiCtl?.abort(); altCtl?.abort(); adCtl?.abort(); coachCtl?.abort(); prepCtl?.abort();
  document.body.classList.remove('pasting'); $('genMsg').textContent = '';  // 하던 AI 일은 앞 대본의 것이므로 멈춘다 (결과가 다른 대본에 들어가지 않게)
  $('text').value = (store.get(sk('script')) || '').normalize('NFC');
  target = +store.get(sk('target')) || 0;
  cur = +store.get(sk('cur')) || 0;  // 메모리의 읽던 위치도 이 대본 것으로 (편집 화면에서 render()·setLevels가 옛 값을 저장하지 않게)
  $('target').value = target || '';
  t0 = onSec = matched = seen = end = 0; endQa = false; r0 = rate(); heard = ''; cut = sessionNorm.length; pending = null; said = 0;
  // 발표 점검: 구간 수가 같을 때만 구간 누적을 되살린다. 높낮이·쉼(F)은 메모리에만 있어서 새로고침 전 것은 빠진다(re).
  SU = units($('text').value, [], spoken); secOf = []; keyOf = []; newRun();
  runs = readRuns(store.get(sk('runs'))); runSel = 0; freeUrls();
  try {
    const v = JSON.parse(store.get(sk('talk'))); t0 = +v.t0 || 0; onSec = +v.onSec || 0; matched = +v.matched || 0; seen = +v.seen || t0; end = +v.end || 0; endQa = v.endQa === true; r0 = +v.r0 || rate();
    acc = readAcc(v.acc, SU.length) || acc;
    hs = readHear(v.hs); hs.base = hs.n;  // 새로고침 뒤 인식은 새 세션부터
    runT = +v.rt || t0;
    runKind = ['read', 'practice', 'live', 'mixed'].includes(v.kind) ? v.kind : null;
    if (Array.isArray(v.rd) && v.rd.length === SU.length) rd = v.rd.map(x => +x || 0);
    if (Array.isArray(v.tx) && v.tx.length === SU.length) tx = v.tx.map(x => String(x).slice(0, TX_MAX));
    if (Array.isArray(v.cues)) cues = v.cues;
    runAud = v.aud && typeof v.aud === 'object' ? v.aud : null;
    re = v.re === true || !!runAud;
    runRec = v.rc === true; runAgc = v.ag === true;  // 새로고침 전에 녹음한 조각은 남아 있다
  } catch {}
  gcTakes();  // 기록에 없는 발표의 녹음과 지운 대본의 녹음(다른 탭에서 지웠을 수 있다)
  try { pinfo = JSON.parse(store.get(sk('qaInfo'))) || {}; } catch { pinfo = {}; }
  fillInfo();
  try { setPack(cleanPack(JSON.parse(store.get(sk('pack'))))); } catch { setPack(null); }  // 질문 팩도 대본마다 (첫 대본은 예전 ls.pack)
  loadShrink();
  draft = []; qOpen = new Set(); clearTimeout(vecT);
  slideRec = null; imgs = new Set(); freeMedia(); loadMedia(); showMat();
  aiRes = null; undo = null; sel = null;
  ads = readSegs(store.get(sk('adlib'))); adRes = null; tape.reset();
  showTab(); updEst(); updAlt(); renderAds(); showEmpty(); unstay(); updPrepState();
}

const cleanName = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 40);
// 같은 이름이 둘 생기면 ' (2)'처럼 번호를 붙인다 (이름은 40자까지). self: 이름을 바꾸는 대본 자신은 빼고 본다
// 기본 이름은 안 쓰인 가장 작은 '대본 N'
const nextName = () => { let n = 1; while (lib.list.some(x => x.name === `대본 ${n}`)) n++; return `대본 ${n}`; };
const uniqueName = (name, self = null) => { for (let i = 2, b = name.slice(0, 35); lib.list.some(x => x !== self && x.name === name); i++) name = `${b} (${i})`; return name; };
// 새 발표: 이름은 '대본 N'으로 두고 머리줄의 이름을 눌러 바꾼다. [대본] 탭의 '새 발표 만들기' 화면이 열린다
// 손대지 않은 빈 발표: 이름이 '대본 N'이고 대본·목표·발표 정보가 없다. 홈에 카드로 그리지 않고, 새 발표를 누르면 다시 쓴다(빈 '대본 N'이 쌓이지 않게)
const blank = e => /^대본 \d+$/.test(e.name) && !(store.get(sk('script', e.id)) || '').trim() && !+store.get(sk('target', e.id))
  && !Object.entries(getJ(sk('qaInfo', e.id)) || {}).some(([k, v]) => k !== 'tone' && String(v ?? '').trim())
  && !store.get(sk('vers', e.id)) && !store.get(sk('runs', e.id)) && !store.get(sk('pack', e.id));  // 대본만 비운 발표(버전·연습 기록·질문이 남음)는 빈 발표가 아니다
// ponytail: 다른 탭이 열어 둔 빈 발표도 다시 쓴다. 두 탭에서 동시에 새 발표를 쓰면 같은 발표에 덮어쓴다(드묾). 문제가 되면 탭마다 연 발표를 표시해 건너뛴다
function newPres() {
  const b = lib.list.find(blank), id = b?.id ?? Date.now().toString(36);
  if (!b) lib.list.push({ id, name: uniqueName(nextName()), src: '' });
  lib.cur = id;
  saveLib(); loadScript(); closeHome(); goTab('script');
  $('createH').focus();
}

// ---- 내 발표 (시안의 홈): 대본마다 카드 하나, 아래에 최근 연습. 머리줄의 '말랑'을 누르면 열린다 ----
const homeOpen = () => !$('home').hidden;
// 보던 곳(발표·탭·홈)을 이 탭의 sessionStorage에 둔다. 새로고침하면 그 자리로, 새 탭·새 방문은 홈으로 연다
let booted = false, been = false;  // been: 발표를 한 번이라도 열었다(홈에 '이어서 하기'를 보인다)
function saveView() { if (booted) try { sessionStorage.setItem('ls.view', JSON.stringify({ id: lib.cur, tab, home: homeOpen(), been })); } catch {} }
function closeHome() { spQuit(); been = true; $('home').hidden = true; document.body.classList.remove('home'); $('homeBtn').setAttribute('aria-expanded', 'false'); saveView(); }
function openHome() {
  if (!editing()) setMode(true);
  renderHome(); setHomeTab('main');
  $('homeBack').hidden = !been || blank(entry()); $('homeBackT').textContent = `'${entry().name}' 이어서 하기`;
  $('home').hidden = false; document.body.classList.add('home'); $('homeBtn').setAttribute('aria-expanded', 'true'); $('homeH').focus();
  saveView();
}
// 홈에서 발표를 고른다: 대본이 없으면 [대본], 있으면 [연습]
function pick(id, ask = true) {
  if (id !== lib.cur) { lib.cur = id; saveLib(); loadScript(); }
  closeHome();
  backTo($('text').value.trim() ? 'practice' : 'script', ask);
}
function renderHome() {
  const grid = $('hGrid'), all = [], r = rate();
  renderSpeed();
  grid.replaceChildren(...lib.list.filter(e => !blank(e)).map(e => {
    const text = (store.get(sk('script', e.id)) || '').trim(), g = Math.round((+store.get(sk('target', e.id)) || 0) * 60);
    const rs = readRuns(store.get(sk('runs', e.id))), last = rs.at(-1);
    for (const r of rs) all.push({ e, r, goal: g });
    const b = mk('button', '', e.id === lib.cur ? 'pcard on' : 'pcard');
    const th = mk('div', text ? text.slice(0, 60) + (text.length > 60 ? '…' : '') : '아직 비어 있어요', text ? 'th' : 'th none');
    th.setAttribute('aria-hidden', 'true');  // 카드 이름은 발표 이름부터 읽히게 (미리보기는 눈으로만)
    if (e.id === lib.cur) b.setAttribute('aria-current', 'true');
    const badge = !text ? mk('span', '대본 쓰는 중', 'badge')
      : !last ? mk('span', '아직 연습 전', 'badge')
      : !g ? mk('span', `최근 ${mmss(last.wall)}`, 'badge')
      : last.wall > g + 15 ? mk('span', `최근 ${mmss(last.wall)} · ${mmss(last.wall - g)} 초과`, 'badge over')
      : mk('span', `최근 ${mmss(last.wall)} · 시간 안`, 'badge ok');
    const info = mk('div'), ft = mk('div', '', 'ft');
    info.append(mk('div', e.name, 'nm'), mk('div', `${text ? `예상 ${mmss(Math.round(spoken(text) / r))} · ` : ''}${g ? '목표 ' + mmss(g) : '목표 없음'}${rs.length ? ` · 연습 ${rs.length}회` : ''}`, 'mt'));
    ft.append(badge, mk('span', !text ? '대본 쓰기' : last ? '이어서 연습' : '연습하러 가기', 'go'));
    b.append(th, info, ft);
    b.onclick = () => pick(e.id);
    return b;
  }));
  const add = mk('button', '＋ 새 발표 만들기', 'pcard new');
  add.onclick = newPres;
  grid.append(add);
  // 내 말하기의 자주 받는 지적(모든 발표의 연습에서 고칠 점을 기준별로 센다)
  const often = oftenTips(all), tl = trendLine(all);
  $('spOften').hidden = !often.length && !tl;
  $('spTrendS').textContent = tl;
  $('spOftenL').replaceChildren(...often.map(o => {
    const li = mk('li'), bar = mk('i');
    bar.style.setProperty('--w', `${Math.round(o.n / o.of * 100)}%`);
    li.append(mk('b', o.name), bar, mk('span', `${o.n}/${o.of}`));
    return li;
  }));
  const top = all.sort((x, y) => y.r.t0 - x.r.t0).slice(0, 3);
  $('hRunsH').hidden = !top.length;
  $('hRuns').replaceChildren(...top.map(({ e, r }) => {
    const b = mk('button');
    b.append(mk('span', e.name), mk('span', runLabel(r)));
    b.onclick = () => { pick(e.id, false); openCheck(r.t0); };  // 결과를 보러 가는 길에는 [확인 필요]를 묻지 않는다(창이 겹친다)
    return b;
  }));
}
// 내 말하기의 추이 한 줄: 모든 발표의 최근 연습 8회 중 처음과 지금. 고칠 점은 화면에 3개만 보이므로 전부(99) 센다
function trendLine(all) {
  const seq = [...all].sort((x, y) => x.r.t0 - y.r.t0).slice(-8);
  if (seq.length < 2) return '';
  const t = seq.map(x => tips(x.r, x.goal, 99).length), v = seq.map(x => HIST.rate.f(x.r)).filter(x => x != null);
  return [`고칠 점 ${t[0]} → ${t.at(-1)}개`, v.length > 1 && `빠르기 ${Math.round(v[0])} → ${Math.round(v.at(-1))}`].filter(Boolean).join(' · ');
}
// 홈 탭: 내 발표 / 연습 기록 / 설정
function setHomeTab(t) {
  if (t !== 'main') spQuit();
  for (const b of document.querySelectorAll('.htabs [data-t]')) b.setAttribute('aria-selected', b.dataset.t === t);
  for (const d of document.querySelectorAll('#home [data-tp]')) d.hidden = d.dataset.tp !== t;
  if (t === 'runs') {
    const all = lib.list.flatMap(e => readRuns(store.get(sk('runs', e.id))).map(r => ({ e, r }))).sort((x, y) => y.r.t0 - x.r.t0);
    $('hRunsAll').replaceChildren(...all.map(({ e, r }) => {
      const b = mk('button');
      b.append(mk('span', e.name), mk('span', runLabel(r)));
      b.onclick = () => { pick(e.id, false); openCheck(r.t0); };  // 결과를 보러 가는 길에는 [확인 필요]를 묻지 않는다(창이 겹친다)
      return b;
    }));
  }
  if (t === 'set') {
    $('hsInstall').hidden = !installEv || matchMedia('(display-mode: standalone)').matches;
    $('hsAudio').hidden = devKind() !== 'desktop';
    $('hsAudioOn').checked = getJ('ls.audio')?.r !== false && store.get('ls.rec') !== '0';
  }
}
for (const b of document.querySelectorAll('.htabs [data-t]')) b.onclick = () => setHomeTab(b.dataset.t);
// 연습할 때 목소리 분석·녹음(같이 켜고 끈다). 다시 켜면 이 브라우저의 막힘 기록을 지운다(다시 시험)
$('hsAudioOn').onchange = () => {
  const on = $('hsAudioOn').checked, key = browserKey(navigator);
  store.set('ls.audio', JSON.stringify({ ...getJ('ls.audio'), r: on }));
  on ? store.del('ls.rec') : store.set('ls.rec', '0');
  if (on && key) { const b = getJ('ls.audioBlock') || {}; delete b[key]; store.set('ls.audioBlock', JSON.stringify(b)); }
  renderSpeed();  // 내 말하기의 '설정에서 켜면…' 줄을 바로 바꾼다
};
$('hsSm').onclick = () => fontSize(-2);
$('hsBg').onclick = () => fontSize(2);
// 홈 단추(로고): 늘 홈을 연다. 홈에서는 맨 위로 올린다. 보던 탭으로는 홈의 '이어서 하기'나 Esc로 돌아간다
// 연습·실전으로 못 가면([확인 필요]에서 취소) [대본]으로 간다. 안 그러면 편집 모드에 연습 탭이 남아 화면이 빈다
const backTo = (t, ask = true) => goTab(t, ask) || goTab('script');
$('homeBtn').onclick = () => { if (!homeOpen()) return openHome(); setHomeTab('main'); $('home').scrollTop = 0; $('homeH').focus(); };
$('homeBack').onclick = e => { closeHome(); backTo(tab, false); if (!e.detail && tab === 'script') $('homeBtn').focus(); };  // 키보드로 눌렀으면 포커스를 남긴다(연습·실전은 스페이스가 마이크라 그대로 둔다)
// 같은 브라우저의 다른 탭(설치한 앱 창 포함)이 대본 목록을 바꾸면 따라간다. 안 그러면 이 탭의 옛 목록이 저장될 때 다른 탭에서 만든 대본이 목록에서 사라진다.
addEventListener('storage', e => {
  if (e.key !== 'ls.lib' || !e.newValue) return;
  try {
    const list = cleanList(JSON.parse(e.newValue)), me = entry();
    if (!list.some(x => x.id === me.id)) list.push(me);  // 지금 열어 둔 대본은 다른 탭이 지워도 목록에 둔다
    lib.list = list; showTab(); if (homeOpen()) renderHome();
  } catch {}
});
$('hNew').onclick = newPres;
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !homeOpen() || document.querySelector('dialog[open]')) return;
  if (sp || !$('spTest').hidden) return $('spBack').click();  // 읽는 중이면 시험만 그만둔다
  closeHome(); backTo(tab, false); $('homeBtn').focus();  // 포커스가 사라지면 Tab이 엉뚱한 곳에서 시작한다
});  // 포커스가 사라지면 Tab이 엉뚱한 곳에서 시작한다

// 앱으로 설치: Chrome이 설치할 수 있다고 알려 줄 때만 홈 설정에 버튼을 보인다 (배너나 재촉은 없다). 설치한 앱 창에서는 숨긴다.
let installEv = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; });
addEventListener('appinstalled', () => { installEv = null; $('hsInstall').hidden = true; });
$('hsInstall').onclick = () => { installEv?.prompt().catch(() => {}); installEv = null; $('hsInstall').hidden = true; };  // prompt()는 한 번만 된다. 닫으면 Chrome이 다음에 다시 알려 준다.
// 머리줄의 발표 이름을 누르면 이름을 바꾼다
$('ttl').onclick = () => {
  const e = entry(), name = cleanName(prompt('발표 이름', e.name));
  if (!name) return;
  e.name = uniqueName(name, e);
  saveLib(); showTab();
};
$('mDel').onclick = $('eDel').onclick = () => {
  const e = entry();
  if (!confirm(`'${e.name}' 대본과 버전, 질문, 연습 기록, 녹음을 모두 지울까요? 되돌릴 수 없어요.`)) return;
  segDel(e.id + ':'); mediaDel(e.id + ':');
  for (const k of ['script', 'cur', 'target', 'talk', 'qaInfo', 'pack', 'vers', 'prep', 'shrink', 'adlib', 'runs', 'says', 'sugIgnore', 'must', 'hardIgnore', 'paraSlide']) store.del(sk(k));
  lib.list = lib.list.filter(x => x !== e);
  if (!lib.list.length) lib.list.push({ id: Date.now().toString(36), name: '대본 1', src: '' });
  lib.cur = lib.list[0].id;
  saveLib(); loadScript(); been = false; openHome();  // 지운 뒤 열리는 발표는 이어서 할 것이 아니다
  tell(`대본을 지웠어요: '${e.name}'`);
};

// 대본 파일: PC에서 쓴 대본을 발표용 휴대폰으로 옮긴다. 목표 시간, 발표 정보, 질문 팩, 발표 준비도 같이 (휴대폰에서 AI를 다시 부르지 않게).
// 가져오면 새 대본으로 더한다. 글 파일(.txt)도 받는다.
$('mExport').onclick = () => download(`${entry().name}.livescript.json`, JSON.stringify({
  app: 'livescript', kind: 'script', name: entry().name, text: $('text').value, target, info: pinfo, pack, prep: loadPrep(), must: must(), paraSlide: paraSlide(),
}));
$('mImport').onclick = () => $('scriptFile').click();
$('scriptFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 3e5) return tell('가져오지 못했어요. 파일이 너무 커요. 대본은 10만 자(약 300KB)까지 가져올 수 있어요.');  // 글이 길수록 따라가기 준비가 제곱으로 느려진다(2MB는 열 때마다 45초)
  importScript(await f.text(), f.name);
};
// 예시 대본: 같은 출처의 파일을 가져오기와 같은 길로 연다. 발표 준비 전에도 자동 줄이기, 따라가기, 질문 판정을 바로 볼 수 있게 자동 줄이기를 켜 둔다.
// 예시를 이미 받았으면(지우지 않았으면) 그 발표를 연다. 누를 때마다 '예시 (2)', '(3)'이 쌓이지 않게
function openDemo() {
  const id = store.get('ls.demo');
  if (!id || !lib.list.some(e => e.id === id && e.src === '파일에서 가져옴' && (store.get(sk('script', id)) || '').trim())) return false;  // 글을 고쳤으면(src가 바뀐다) 내 발표다. 새로 받는다
  if (id !== lib.cur) { lib.cur = id; saveLib(); loadScript(); }
  closeHome(); goTab('script');
  tell('받아 둔 예시 대본을 열었어요. 새로 받으려면 이 발표를 지우고 다시 눌러 주세요.');
  return true;
}
$('hSample').onclick = $('eSample').onclick = () => openDemo() || fetch('sample.livescript.json?v=32').then(r => { if (!r.ok) throw new Error(); return r.text(); })
  .then(t => importScript(t, 'sample.livescript.json', true)).catch(() => tell('예시 대본을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
$('ePaste').onclick = () => { document.body.classList.add('pasting'); showEmpty(); $('text').focus(); };
// 빈 대본이면 '새 발표 만들기' 화면을 보인다. '직접 붙여넣기'를 누르면 그 자리에 붙여넣을 칸(#text)이 열린다
const showEmpty = () => { $('create').hidden = !!$('text').value.trim() || document.body.classList.contains('pasting'); if (!cardEditing) renderCards(); };

// ---- 문단 카드 (시안의 대본 편집) ----
// 대본이 있으면 편집 화면은 문단마다 카드 하나(번호·첫 글·예상 시간)다. 카드를 누르면 그 문단만 글칸이 되고 아래에 '꼭 말할 문장'과 '더 짧게·더 쉽게'가 나온다.
// 글은 그대로 숨은 #text에 있어서(저장, 버전, AI가 모두 이 칸을 읽는다) 카드에서 고치면 그 문단 자리만 #text에 반영한다.
let cardAt = -1, cardEditing = false, cardNew = false;  // 글칸이 된 카드 번호(-1 없음), 글 치는 중(다시 그리지 않는다), 끝에 더한 빈 카드가 열려 있나
let cardSpan = null;                                       // 글칸이 된 문단의 지금 자리 { a, b }(#text 안 위치)
const must = () => { try { const v = JSON.parse(store.get(sk('must'))); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const saveMust = a => a.length ? store.set(sk('must'), JSON.stringify(a.slice(0, 200))) : store.del(sk('must'));  // 꼭 말할 문장(글 그대로). shrink.js units()가 늘 남긴다
const hardIgnore = () => { try { const v = JSON.parse(store.get(sk('hardIgnore'))); return Array.isArray(v) ? v : []; } catch { return []; } };
// 문단에 띄울 슬라이드: 직접 고른 쪽 sk('paraSlide') = { 머리글: 쪽 }이 먼저, 아니면 순서대로(문단 i → i+1쪽, 장수를 넘으면 마지막 쪽). 자료가 없으면 0
const paraSlide = () => { try { return cleanParaSlide(JSON.parse(store.get(sk('paraSlide')))); } catch { return {}; } };
function slidesOf(text = $('text').value, ps = paraSpans(text)) {
  const n = slideRec?.slides.length || 0, pick = paraSlide();
  return ps.map(([a, b], i) => { const t = text.slice(a, b); return n && Math.min(n, pick[headOf(t)] || slideHead(t)?.no || i + 1); });  // 고른 쪽 > 머리 줄의 번호('3슬라이드') > 문단 순서
}
const MDHEAD = /^[^\S\n]*#{1,6}[ \t]+\S/m;  // 대본이 '# 제목' 줄을 슬라이드 머리 줄로 쓰고 있다(AI가 고친 글에서 그 줄을 지우지 않는다)
// 카드·목차 제목: 슬라이드 머리 줄로 시작하면 그 제목(없으면 그 아래 첫 글), 아니면 문단 첫 글. 넘치면 CSS가 줄인다
const titleOf = t => {
  const h = slideHead(t);
  if (h?.title) return h.title.replace(/\s+/g, ' ').slice(0, 40);
  const w = headOf(h ? t.trimStart().split('\n').slice(1).join(' ') : t) || headOf(t);  // 머리 줄뿐이면 그 줄 그대로
  return w.length > 14 ? w.slice(0, 13) + '…' : w;
};
// 카드·목차 제목: 직접 쓴 슬라이드 제목 > 발표 준비(AI)가 지은 문단 제목 > 문단 첫 글
const cardTitle = (t, ai) => (!slideHead(t)?.title && ai) || titleOf(t);
// 연습 때 막힌 낱말(compare.js hardWords): 저장된 연습의 대본·들은 말을 다시 맞춘다. 연습 기록이 그대로면 다시 계산하지 않는다
let hardMemo = { raw: null, list: [] };
function hardList() {
  const raw = store.get(sk('says')) || '';
  if (hardMemo.raw !== raw) hardMemo = { raw, list: hardWords(readSays(raw).map(r => r.secs.flatMap(x => x.x.trim() ? align(x.s, x.x) : []))) };
  const ig = hardIgnore();
  return hardMemo.list.filter(h => !ig.includes(h.k));
}
// 목차: ☰는 펼치고 접기(터치), 고정은 이 기기에 기억한다(ls.tocPin)
const tocPin = on => { document.body.classList.toggle('tocpin', on); $('tocPin').setAttribute('aria-pressed', on); };
tocPin(store.get('ls.tocPin') === '1');
const tocOpen = on => { $('cNav').classList.toggle('open', on); $('tocBtn').setAttribute('aria-expanded', on); };
$('tocBtn').onclick = () => tocOpen(!$('cNav').classList.contains('open'));
$('tocPin').onclick = () => { const on = !document.body.classList.contains('tocpin'); store.set('ls.tocPin', on ? '1' : '0'); tocPin(on); tocOpen(false); };
const autosize = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };

const titleTried = new Set();  // 제목 없는 옛 준비를 다시 해 본 대본(이 탭에서 한 번)
function renderCards() {
  const text = $('text').value, on = !!text.trim();
  document.body.classList.toggle('cards', on);
  $('cards').hidden = !on;
  if (!on) { cardAt = -1; cardNew = false; return; }
  updFlow();
  const ps = paraSpans(text), ss = sentSpans(text), ms = new Set(must()), hard = new Map(hardList().map(h => [h.k, h]));
  const pp = loadPrep(), fit = pp?.paras.length === ps.length ? pp : null, why = new Map((pp?.keys ?? []).map(k => [k.t, k]));  // 역할 칩, 꼭 말할 문장의 까닭
  const sn = slidesOf(text, ps);
  if (cardAt >= ps.length) cardAt = cardNew ? ps.length : -1;
  const hs = ps.map(([a, b]) => slideHead(text.slice(a, b))).filter(Boolean), byHead = hs.length >= 2;  // 슬라이드 머리 줄로 묶인 대본
  const newHead = !byHead ? '' : hs.some(h => h.no) ? `${Math.max(...hs.map(h => h.no)) + 1}슬라이드\n` : `# 슬라이드 ${hs.length + 1}\n`;  // '# '만으로는 머리 줄이 아니다(제목이 있어야 한다)
  $('cAdd').textContent = byHead ? '＋ 슬라이드 추가' : '＋ 문단 추가';
  $('cToc').replaceChildren();
  $('cList').replaceChildren(...[...ps.map(([a, b], i) => ({ a, b, i })), ...(cardNew ? [{ a: text.trimEnd().length + 2, b: text.trimEnd().length + 2, i: ps.length }] : [])].map(({ a, b, i }) => {
    const t = text.slice(a, b), on = i === cardAt, card = mk('article', '', on ? 'pc on' : 'pc');
    card.id = 'p' + (i + 1); card.dataset.i = i;
    card.setAttribute('aria-label', `${i + 1}번 문단`);
    const ph = mk('div', '', 'ph');
    const ai = fit?.paras[i]?.title || '';
    card.dataset.ai = ai;  // 글을 고치는 동안에도 제목을 지킨다(cardInput)
    ph.append(mk('span', `${i + 1} · ${cardTitle(t, ai) || '새 문단'}`, 'pn'));
    const role = fit?.paras[i]?.role;
    if (role) { const c = mk('span', role, 'prole'); c.title = [fit.paras[i].tone, fit.paras[i].e && `힘: ${PE[fit.paras[i].e]}`].filter(Boolean).join(' · '); ph.append(c); }
    const chip = sn[i] ? mk('span', `슬라이드 ${sn[i]}`, 'pslide') : null;  // 끝에 더한 빈 카드(i = 문단 수)는 없다
    ph.append(...(chip ? [chip] : []), mk('span', `예상 ${est(t)}`, 'pe'));
    if (i < ps.length) {  // 끝에 더한 빈 카드는 지울 글이 없다
      const x = mk('button', '×', 'pdel'); x.type = 'button'; x.title = '이 문단 지우기'; x.setAttribute('aria-label', `${i + 1}번 문단 지우기`);
      x.onclick = e => {
        e.stopPropagation();
        if (!confirm(`${i + 1}번 문단을 지울까요?`)) return;
        const cur = $('text').value, [pa, pb] = paraSpans(cur)[i] ?? [a, b];  // 열린 카드는 글을 고쳐 자리가 바뀌었을 수 있다
        $('text').value = cutPara(cur, pa, pb).text;
        cardAt = -1; cardNew = false; cardSpan = null;
        cardEditing = true; textChanged('문단 지움'); cardEditing = false;
        renderCards();
      };
      ph.append(x);
    }
    card.append(ph);
    if (on) {
      const ta = mk('textarea', '', 'pta');
      // 슬라이드로 묶인 대본에 더하는 카드는 다음 머리 줄을 채워 연다(없으면 마지막 슬라이드에 묶인다)
      ta.value = t || (cardNew && i === ps.length ? newHead : ''); ta.dataset.a = a; ta.setAttribute('aria-label', `${i + 1}번 문단 고치기`); ta.placeholder = '여기에 문단을 쓰세요';
      cardSpan = { a, b };
      ta.addEventListener('input', e => { if (!e.isComposing) cardInput(ta); });
      ta.addEventListener('compositionend', () => cardInput(ta));
      for (const ev of ['select', 'keyup', 'mouseup', 'focus']) ta.addEventListener(ev, () => cardSel(ta));
      card.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); const k = cardAt; cardAt = -1; cardNew = false; renderCards(); $('p' + (k + 1))?.focus(); } });  // 글칸·슬라이드 고르기 어디서나
      const fb = cardFeedback(text, a), pl = fit?.paras[i], pt = pl && [pl.tone, pl.e && `힘: ${PE[pl.e]}`].filter(Boolean).join(' · ');
      card.append(...(pt ? [mk('p', '말할 때: ' + pt, 'small pplan')] : []), ...(chip ? [slidePick(ta, i, chip)] : []), ta, ...(fb ? [fb] : []), cardTool(ta));  // 발표 준비가 정한 톤과 힘
    } else {
      const p = mk('p', '', 'pt');
      p.replaceChildren(...paraNodes(text, a, b, ss[i] || [], ms, hard, why, fit?.rub));  // 꼭 말할 문장은 표시, 막힌 낱말은 점선 밑줄
      card.append(p);
      card.tabIndex = 0;
      card.addEventListener('click', e => { if (!e.target.closest('.hard, .hardpop')) cardOpen(i, e); });
      card.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); cardOpen(i); } });
    }
    const n = mk('a');
    n.href = '#p' + (i + 1); n.append(mk('b', i + 1), mk('span', cardTitle(t, ai) || '새 문단'));
    if (on) n.setAttribute('aria-current', 'true');
    n.onclick = e => { e.preventDefault(); tocOpen(false); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); cardOpen(i); };
    $('cToc').append(n);
    return card;
  }));
  $('cAdd').hidden = cardNew;
  const ta = $('cList').querySelector('.pta');
  if (ta) { autosize(ta); if (renderCards.focus) { ta.focus(); ta.setSelectionRange(...renderCards.focus); } }
  renderCards.focus = null;
  relink($('cList'));
  if (pp && !pp.paras.some(x => x.title) && !homeOpen() && !titleTried.has(lib.cur)) { titleTried.add(lib.cur); autoPrep(); }  // 문단 제목이 없는 옛 준비(v=27 전)는 대본을 열면 한 번 다시 한다(실패해도 이 탭에서는 한 번). 준비가 아예 없는 새 대본은 연습에 들어갈 때
}
// 열린 카드의 '이 문단에 띄울 슬라이드'. 고르면 저장하고 칩만 바꾼다(카드를 다시 그리지 않아 포커스가 남는다). '자동'은 고른 것을 지운다
function slidePick(ta, i, chip) {
  const n = slideRec.slides.length, sel = document.createElement('select'), l = mk('label', '이 문단에 띄울 슬라이드 ', 'small pslidesel');
  const auto = () => Math.min(n, slideHead(ta.value)?.no || i + 1);  // slidesOf와 같은 순서: 머리 줄의 번호 > 문단 순서
  sel.append(...slideOpts(`자동 (${auto()})`, Math.min(n, paraSlide()[headOf(ta.value)] || 0)));
  sel.onchange = () => {
    const m = paraSlide(), h = headOf(ta.value);  // 글을 고쳤을 수 있으니 고를 때의 머리글로
    if (!h) return;
    if (+sel.value) m[h] = +sel.value; else delete m[h];
    if (Object.keys(m).length) store.set(sk('paraSlide'), JSON.stringify(m)); else store.del(sk('paraSlide'));
    chip.textContent = `슬라이드 ${Math.min(n, +sel.value || auto())}`;
  };
  l.append(sel);
  return l;
}
// 문단 글을 노드로: 문장 사이 글은 그대로, 꼭 말할 문장은 <mark>(발표 준비가 고른 문장이면 title에 까닭·평가 기준), 막힌 낱말은 점선 밑줄 단추
function paraNodes(text, a, b, sents, ms, hard, why = new Map(), rub = null) {
  const out = [];
  let o = a;
  const words = (from, to, host) => {
    for (const m of text.slice(from, to).matchAll(/\S+|\s+/g)) {
      const t = m[0], k = wordKey(t), h = k && hard.get(k);
      if (!h) { host.push(t); continue; }
      const w = mk('span', t.replace(/[^0-9A-Za-z가-힣]+$/, ''), 'hard'), end = from + m.index + w.textContent.length;
      w.tabIndex = 0; w.setAttribute('role', 'button'); w.dataset.a = from + m.index; w.dataset.b = end; w.dataset.k = k;
      w.onclick = e => { e.stopPropagation(); hardPop(w, h); };
      w.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hardPop(w, h); } };
      host.push(w, t.slice(w.textContent.length));
    }
  };
  for (const [sa, sb] of sents) {
    words(o, sa, out);
    if (ms.has(text.slice(sa, sb))) {
      const mk2 = mk('mark', '', 'must'), inner = [], k = why.get(text.slice(sa, sb));
      if (k) mk2.title = [k.why, k.r && rub?.[k.r - 1] && `평가 기준: ${rub[k.r - 1]}`].filter(Boolean).join(' · ');
      words(sa, sb, inner); mk2.append(...inner); out.push(mk2);
    }
    else words(sa, sb, out);
    o = sb;
  }
  words(o, b, out);
  return out;
}
// 열린 카드의 '지난 연습' 줄: 가장 최근 기록에서 이 문단으로 시작하는 구간(첫 20자가 같은)의 판정 2~3개와 듣기. 고쳐도 첫 글이 같으면 남는다
function cardFeedback(text, a) {
  const run = runs.at(-1), w = text.slice(a, a + 40).replace(/\s+/g, ' ').slice(0, 20);
  const i = run ? run.secs.findIndex(s => s.w && s.w === w && s.wall > 0) : -1;
  if (i < 0) return null;
  const s = run.secs[i], r = secRows(run, null, Math.round(target * 60))[i], ks = keyStates(run).filter(k => k.s === i && ['weak', 'skip'].includes(k.v));
  const items = [...r.words.split(' · ').filter(x => /빠르기 빠름|빠르기 느림|힘|끝 흐림|작아짐/.test(x)), ...ks.map(k => `꼭 말할 문장 ${k.v === 'skip' ? '빼먹은 것 같음' : '더 살려 보세요'}`)].slice(0, 3);
  const d = mk('div', '', 'pfb');
  d.append(mk('span', '지난 연습', 'k'), mk('span', items.length ? items.join(' · ') : `걸린 시간 ${mmss(s.wall)} · 고칠 점 없음`));
  if (run.rec) d.append(listenBtn('이 문단 연습 녹음 듣기', b => playClip(run.t0, m => m[2] === i, edAudio, b)));  // 듣는 중에 누르면 멈춘다(listenBtn)
  return d;
}
// 카드를 글칸으로. e가 있으면 누른 자리에 커서를 둔다
// 문단을 앞뒤 구분(빈 줄·줄바꿈)까지 떼어 낸다. 빈 문단 자리에 빈 줄이 남으면 줄마다 나눈 대본이 빈 줄 기준으로 바뀌어 아래 문단이 모두 하나로 합쳐진다
function cutPara(text, a, b) {
  const l = text.slice(0, a).trimEnd(), r = text.slice(b).trimStart();
  const sep = (l ? text.slice(l.length, a) : text.slice(b, text.length - r.length)) || '\n\n';
  return { text: l + (l && r ? sep : '') + r, l: l.length, hasL: !!l, hasR: !!r, sep };
}
function cardOpen(i, e) {
  if (cardSpan?.gone != null && cardAt >= 0 && i > cardAt) i--;  // 비워서 뗀 문단 아래 카드는 한 칸씩 당겨졌다
  if (cardAt === i) return;
  cardAt = i; cardNew = false;
  let at = null;
  const card = e?.currentTarget;
  if (e && card && document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(e.clientX, e.clientY), pt = card.querySelector('.pt');
    if (r && pt?.contains(r.startContainer)) {
      const w = document.createTreeWalker(pt, NodeFilter.SHOW_TEXT);
      let n = 0, x;
      while ((x = w.nextNode())) { if (x === r.startContainer) { n += r.startOffset; break; } n += x.length; }
      at = [n, n];
    }
  }
  renderCards.focus = at || [1e9, 1e9];
  renderCards();
}
// 카드에서 글을 치면 그 문단 자리만 #text에 넣는다
function cardInput(ta) {
  const text = $('text').value, nf = ta.value.normalize('NFC');
  if (nf !== ta.value) { const a = ta.selectionStart, b = ta.selectionEnd; ta.value = nf; ta.setSelectionRange(a, b); }
  let { a, b } = cardSpan;
  if (cardNew) {  // 끝에 더한 빈 카드: 처음 글자를 칠 때 문단 구분(빈 줄)과 함께 붙인다
    const base = text.trimEnd();
    a = b = base.length + (base ? 2 : 0);
    if (!ta.value.trim()) return;
    $('text').value = base + (base ? '\n\n' : '') + ta.value;
    cardNew = false; cardSpan = { a, b: a + ta.value.length };
  } else if (!ta.value.trim()) {  // 다 지운 문단: 구분까지 뗀다(다시 쓰면 되살린다)
    if (cardSpan.gone != null) return;
    const c = cutPara(text, a, b);
    $('text').value = c.text;
    cardSpan = { a: c.hasR ? c.l + (c.hasL ? c.sep.length : 0) : c.l, b: 0, gone: c.sep, hasL: c.hasL, hasR: c.hasR };
    cardSpan.b = cardSpan.a;
  } else if (cardSpan.gone != null) {  // 비운 문단에 다시 쓰기 시작했다: 뗀 구분을 되살려 이웃과 붙지 않게
    const { gone: sep, hasL, hasR } = cardSpan, pre = hasR ? '' : hasL ? sep : '';
    $('text').value = text.slice(0, a) + pre + ta.value + (hasR ? sep : '') + text.slice(a);
    cardSpan = { a: a + pre.length, b: a + pre.length + ta.value.length };
  } else {
    const oh = headOf(text.slice(a, b)), nh = headOf(ta.value), m = paraSlide();  // 고른 슬라이드는 글을 고쳐도 이 문단을 따라간다
    if (m[oh] && nh && oh !== nh) { m[nh] = m[oh]; delete m[oh]; store.set(sk('paraSlide'), JSON.stringify(m)); }
    $('text').value = text.slice(0, a) + ta.value + text.slice(b);
    cardSpan = { a, b: a + ta.value.length };
  }
  cardEditing = true;
  textChanged('직접 고침'); undo = null; updAlt();
  cardEditing = false;
  autosize(ta);
  ta.dataset.a = cardSpan.a;
  const card = ta.closest('.pc');
  card.querySelector('.pe').textContent = `예상 ${est(ta.value)}`;
  card.querySelector('.pn').textContent = `${+card.dataset.i + 1} · ${cardTitle(ta.value, card.dataset.ai) || '새 문단'}`;
  updMust(ta);
}
// 카드 글칸의 선택을 숨은 #text에 옮겨서 '다른 말'과 AI 문단 고치기가 그대로 읽는다
function cardSel(ta) {
  if (!cardSpan) return;
  $('text').setSelectionRange(cardSpan.a + ta.selectionStart, cardSpan.a + ta.selectionEnd);
  updAlt(); updMust(ta);
}
const cardPos = ta => cardSpan.a + ta.selectionStart;
// 열린 카드가 든 문단 번호. 시작 자리로 찾고, 없으면(끝에 더한 글이 앞 문단에 묶였을 때) 카드 글과 겹치는 문단
function cardPara(text) {
  const ps = paraSpans(text), i = ps.findIndex(([a]) => a === cardSpan.a);
  return i < 0 ? ps.findIndex(([a, b]) => a < cardSpan.b && b > cardSpan.a) : i;  // 빈 카드(아직 글이 없음)는 -1
}
// 커서가 든 문장(#text 위치) [시작, 끝]
function sentAtCaret(ta) {
  const text = $('text').value, i = cardPara(text), ss = sentSpans(text)[i] || [], c = cardPos(ta);
  return ss.find(([a, b]) => c >= a && c <= b + 1) ?? ss.findLast(([a]) => a <= c) ?? null;
}
function updMust(ta) {
  const card = ta.closest('.pc'), btn = card?.querySelector('.mustb');
  if (!btn) return;
  const text = $('text').value, s = sentAtCaret(ta), ms = must(), i = cardPara(text);
  const n = (sentSpans(text)[i] || []).filter(([a, b]) => ms.includes(text.slice(a, b))).length;
  btn.setAttribute('aria-pressed', !!s && ms.includes(text.slice(...s)));
  btn.lastChild.textContent = n ? ` ${n}개` : '';
}
function cardTool(ta) {
  const d = mk('div', '', 'ptool'), m = mk('button', '', 'mustb'), sp = mk('span', '', 'grow'), lb = mk('span', '이 문단 다시 만들기', 'small');
  m.type = 'button'; m.setAttribute('aria-pressed', 'false');
  m.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path fill="currentColor" d="M5 1h4l-.5 4L11 7.5H7.6L7 13l-.6-5.5H3L5.5 5z"/></svg>꼭 말할 문장<span></span>';  // 마지막 span은 개수 자리
  m.onclick = () => {
    const s = sentAtCaret(ta);
    if (!s) return tell('표시할 문장에 커서를 두세요.');
    const t = $('text').value.slice(...s), ms = must();
    saveMust(ms.includes(t) ? ms.filter(x => x !== t) : [...ms, t]);
    updMust(ta);
    if (document.body.classList.contains('editing')) { shrinkUnits(); updShrinkUi(); updPrepState(); }  // 늘 남기는 문장이 바뀌었다(배지 숫자도)
  };
  const mkBtn = (label, ins) => { const b = mk('button', label); b.type = 'button'; b.onclick = () => remake(ta, ins); return b; };
  d.append(m, sp, lb, mkBtn('더 짧게', '이 문단을 같은 뜻으로 더 짧게 줄여 줘'), mkBtn('더 쉽게', '이 문단을 더 쉬운 말로 바꿔 줘'));
  queueMicrotask(() => updMust(ta));
  return d;
}
// 이 문단 다시 만들기: AI 도구의 '지시로 고치기'를 이 문단만으로 열고 바로 시작한다
function remake(ta, instr) {
  $('text').setSelectionRange(cardSpan.a, cardSpan.a + ta.value.length);
  openAi('edit');
  $('instr').value = instr;
  $('onlySel').checked = true;
  aiStart();
}
// 막힌 낱말을 누르면 연습 때 바꿔 말한 말이 추천으로 나온다. 누르면 그 자리만 바뀐다
function hardPop(w, h) {
  $('cList').querySelectorAll('.hardpop').forEach(x => x.remove());
  const pop = mk('div', '', 'hardpop'), row = mk('div', '', 'row'), cardId = w.closest('.pc').id;
  pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', '대체 단어 추천');
  pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pop.remove(); w.focus(); } });  // 키보드로 닫는 길
  pop.append(mk('div', `'${h.w}' — 연습 때 ${h.runs}번 막혔어요`, 'small'));
  const a = +w.dataset.a, b = +w.dataset.b, orig = w.textContent;
  for (const alt of h.alts) {
    const x = mk('button', alt);
    x.onclick = () => {
      const ta = $('text');
      if (ta.value.slice(a, b) !== orig) return tell('그사이 대본이 바뀌어서 바꾸지 못했어요.');
      if (!snapshot('막힌 낱말 바꾸기 전', true)) return tell(NOKEEP);
      ta.setRangeText(alt, a, b, 'preserve');
      ta.dispatchEvent(new Event('input'));
      setSrc('막힌 낱말 바꿈');
      tell(`바꿨어요: '${orig}' → '${alt}'`);
      document.getElementById(cardId)?.focus();  // 다시 그려진 카드로 포커스 (고른 단추는 사라졌다)
    };
    row.append(x);
  }
  const no = mk('button', '추천 안 함', 'no');
  no.onclick = () => { store.set(sk('hardIgnore'), JSON.stringify([...hardIgnore(), h.k])); renderCards(); document.getElementById(cardId)?.focus(); };
  row.append(no);
  pop.append(row);
  const card = w.closest('.pc'), cr = card.getBoundingClientRect(), wr = w.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(wr.left - cr.left, cr.width - 348)) + 'px';
  pop.style.top = wr.bottom - cr.top + 6 + 'px';
  card.append(pop);
  row.firstChild.focus();
}
document.addEventListener('click', e => { if (!e.target.closest('.hardpop, .hard')) document.querySelectorAll('.hardpop').forEach(x => x.remove()); });
// 글칸 밖을 누르면 글칸을 닫고 카드로 되돌린다(고친 글은 이미 반영됐다)
document.addEventListener('pointerdown', e => {
  if (cardAt < 0 || !editing() || e.target.closest('.pc.on, dialog, #cNav, header, footer, #edTools')) return;
  cardAt = -1; cardNew = false; renderCards();
});
$('cAdd').onclick = () => { cardNew = true; cardAt = paraSpans($('text').value).length; renderCards.focus = [1e9, 1e9]; renderCards(); };  // 채워 둔 머리 줄 뒤에 커서

async function importScript(raw, fname, demo = false) {
  let r;
  try { r = readScript(raw, fname); } catch (err) { return tell('가져오지 못했어요. ' + (err instanceof SyntaxError ? '파일 내용이 깨졌어요.' : err.message)); }
  const id = Date.now().toString(36), k = n => sk(n, id);
  if (!save(k('script'), r.text)) return tell(FULL);
  if (r.target) store.set(k('target'), r.target);
  store.set(k('qaInfo'), JSON.stringify(r.info));
  try { store.set(k('pack'), JSON.stringify(cleanPack(r.pack))); } catch {}  // 질문 팩이 없거나 깨졌으면 질문 없이
  if (r.prep) store.set(k('prep'), JSON.stringify(r.prep));
  if (r.must.length) store.set(k('must'), JSON.stringify(r.must));  // 꼭 말할 문장도 같이 와야 다른 기기에서 자동 줄이기가 그 문장을 남긴다
  if (Object.keys(r.paraSlide).length) store.set(k('paraSlide'), JSON.stringify(r.paraSlide));  // 쪽 번호만 온다. 자료는 그 기기에서 다시 올린다
  if (demo) store.set(k('shrink'), JSON.stringify({ on: true }));
  // 같은 기기에서 내보냈다 가져오면 이름이 겹치므로 ' (2)'처럼 번호를 붙인다 (이름은 40자까지)
  const name = uniqueName(cleanName(r.name) || nextName());
  const was = lib.cur;
  lib.list.push({ id, name, src: '파일에서 가져옴' });
  lib.cur = id;
  // 목록을 저장하지 못하면(저장 공간 부족) 방금 넣은 것을 되돌리고 성공이라고 알리지 않는다 (saveLib가 이미 알렸다)
  if (!saveLib()) { lib.list.pop(); lib.cur = was; for (const n of ['script', 'target', 'qaInfo', 'pack', 'prep', 'shrink', 'must', 'paraSlide']) store.del(k(n)); return; }
  if (demo) store.set('ls.demo', id);  // 다시 누르면 사본을 만들지 않고 이것을 연다
  loadScript(); closeHome(); goTab('script');
  // 모델이 이 기기에 있으면 발표 화면에 들어갈 때 알아서 불러오고 '질문 찾기 모델 받기'도 보이지 않는다
  const get = demo && modelState === 'off' && !await modelCached() ? " 질문 찾기 모델은 [Q&A] 탭에서 받아요." : '';
  // 예시는 처음 쓰는 사람이 따라 할 안내라 닫을 때까지 남긴다
  if (demo) tell("예시 대본을 열었어요. 위 [연습]을 누르고 '● 연습'을 누른 뒤 소리 내어 읽어 보세요." + get, { stay: true });
  else tell(`새 대본으로 가져왔어요: '${entry().name}'.` + (pack ? ` 질문 ${pack.questions.length}개도 같이 왔어요.` : ''));
}

// ---- 버전 ----
// sk('vers') = [{ t, label: 만든 때, src: 대본을 바꾼 방법, text }] 최신이 앞
// ponytail: 버전마다 대본 전체를 저장한다(30분 대본 30개면 약 40만 자). 공간이 모자라면 오래된 것부터 지운다.
// 긴 대본을 여러 개 두는 일이 흔해지면 바로 뒤 버전과의 차이(lib.js diff)만 저장한다.
function vers() {
  try { const v = JSON.parse(store.get(sk('vers'))); return Array.isArray(v) ? v.filter(x => typeof x?.text === 'string') : []; } catch { return []; }
}
// 저장 공간이 모자라면 오래된 버전부터 지우며 다시 해 본다. 지운 알림은 부른 쪽의 알림('적용했어요' 등) 뒤에 보이게 미룬다.
function saveVers(vs) {
  let gone = 0;
  while (!save(sk('vers'), JSON.stringify(vs))) {
    if (vs.length <= 1) return false;
    vs.pop(); gone++;
  }
  if (gone) setTimeout(() => tell(`저장 공간이 모자라 오래된 버전 ${gone}개를 지웠어요.`));
  return true;
}
// 지금 대본을 버전으로 남긴다. 지금 대본이 버전에 있으면 true(새로 남겼거나, 바로 앞 버전과 같거나, 빈 대본), 저장 공간이 모자라 못 남기면 false.
// 대본을 바꾸는 쪽은 false이면 바꾸지 않는다(NOKEEP). once: 바로 앞 버전이 같은 이유로 만든 것이면 또 만들지 않는다('다른 말'처럼 잇달아 쓰는 것)
const NOKEEP = '저장 공간이 가득 차서 지금 대본을 버전에 남기지 못해 바꾸지 않았어요. 쓰지 않는 대본을 지우거나, 지금 대본을 다른 곳에 복사해 둔 뒤 다시 해 주세요.';
function snapshot(label, once = false) {
  const vs = vers();
  if (once && vs[0]?.label === label) return true;
  const nv = addVersion(vs, { t: Date.now(), label, src: entry().src || '직접 고침', text: $('text').value });
  return !nv || saveVers(nv);
}
// 지금 대본이 들어 있는 버전 이름 (snapshot 바로 뒤, 대본을 바꾸기 전에 부른다). 없으면 ''(빈 대본).
// 바로 앞 버전과 같으면 새로 남기지 않으므로 그 버전이다(발표 직후면 '발표 시작').
const keptIn = () => { const v = vers()[0]; return v?.text === $('text').value ? `'${v.label}' 버전(${when(v.t)})` : ''; };

const when = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const est = t => mmss(Math.round(spoken(t) / rate()));
const histMsg = t => { $('histMsg').textContent = t; };
let picked = null;  // 버전 창에서 고른 버전

function openHist() { picked = null; histMsg(''); renderVers(); $('hist').showModal(); }
$('histClose').onclick = () => $('hist').close();
function saveVersion() {
  const t = $('text').value;
  if (!t.trim()) return '빈 대본은 저장하지 않아요.';
  if (vers()[0]?.text === t) return '바로 앞 버전과 같아서 따로 저장하지 않았어요.';
  return snapshot('직접 저장') ? '버전을 저장했어요.' : FULL;
}
$('verSave').onclick = () => { histMsg(saveVersion()); renderVers(); };

function renderVers() {
  const box = $('verList'), vs = vers();
  box.textContent = '';
  if (!vs.length) box.textContent = '아직 저장된 버전이 없어요.';
  for (const v of vs) {
    const b = document.createElement('button'), s = document.createElement('small');
    const on = picked?.t === v.t && picked.text === v.text;
    b.className = 'ver' + (on ? ' on' : '');
    b.setAttribute('aria-pressed', on);
    b.append(`${when(v.t)} · ${v.label}`);
    s.textContent = `${v.src || '직접 고침'} · 예상 ${est(v.text)}`;
    b.append(s);
    b.onclick = () => { picked = v; renderVers(); };
    box.append(b);
  }
  $('verView').hidden = $('verRestore').hidden = !picked;
  if (!picked) return;
  const now = $('text').value, d = Math.round(spoken(now) / rate()) - Math.round(spoken(picked.text) / rate());
  $('verHead').textContent = `${when(picked.t)} 버전 → 지금 대본: 예상 ${est(picked.text)} → ${est(now)} (${d < 0 ? '-' : '+'}${mmss(Math.abs(d))})`;
  showDiff($('verDiff'), picked.text, now);
  $('verDiff').scrollIntoView({ block: 'nearest' });
}

// 되돌리기: 지금 대본을 버전으로 남긴 뒤 바꾼다. 안내할 글을 돌려준다.
function restoreVer(v) {
  if (v.text === $('text').value) return '지금 대본과 같아요.';
  if (!snapshot('되돌리기 전')) return NOKEEP;
  const kept = keptIn();
  setText(v.text, `되돌림(${when(v.t)})`);
  return '되돌렸어요.' + (kept && ` 되돌리기 전 대본은 ${kept}에 있어요.`);
}
$('verRestore').onclick = () => {
  if (!picked) return;
  histMsg(restoreVer(picked));
  picked = null;
  renderVers();
};

$('verBtn').onclick = openHist;  // 도구줄 '버전 기록'

// 어절 단위 비교를 그린다. 길게 같은 부분은 앞뒤만 보이고 눌러야 펼친다(30분 대본도 휴대폰에서 읽을 수 있게).
// d: 이미 나눈 결과가 있으면 그것을 그린다(미리 줄이기 창)
function showDiff(box, a, b, d = diff(a, b)) {
  box.textContent = '';
  d.forEach(({ t, v }, i) => {
    if (t === '=' && v.length > 240) {
      const head = i ? v.slice(0, 80) : '', tail = i < d.length - 1 ? v.slice(-80) : '';
      const more = document.createElement('button');
      more.textContent = `… 같은 내용 ${v.length - head.length - tail.length}자 …`;
      more.onclick = () => more.replaceWith(v.slice(head.length, v.length - tail.length));
      return box.append(head, more, tail);
    }
    const el = document.createElement(t === '+' ? 'ins' : t === '-' ? 'del' : 'span');
    el.textContent = v;
    box.append(el);
  });
  if (!d.some(x => x.t !== '=')) box.prepend('(바뀐 곳 없음)\n');
}

// ---- AI 도구: 새로 쓰기, 지시로 고치기, 발표 준비 ----
// job = { tab, prompt: { system, user, text }, schema?, done(받은 글) }. API로 부른다.
let aiTab = 'gen', aiCtl = null, aiRes = null, aiSel = null;
const aiMsg = t => { $('aiMsg').textContent = t; };
const GO = { gen: 'AI로 쓰기', edit: 'AI로 고치기', prep: '점검하기', tidy: '나누기', deck: '슬라이드 만들기' }, AI_TITLE = { gen: '대본 만들기', edit: 'AI로 고치기', prep: 'AI 점검', tidy: '슬라이드로 나누기', deck: '슬라이드 만들기' };

function openAi(tab = aiTab) {
  // 편집창에서 고른 글이 있으면 그 문단만 고칠 수 있다
  const ta = $('text');
  aiSel = ta.selectionEnd > ta.selectionStart ? paraRange(ta.value, ta.selectionStart, ta.selectionEnd) : null;
  setPane(tab); aiMsg('');
  if (!$('ai').open) { $('ai').showModal(); if (tab === 'prep') $('aiGo').focus(); }  // 평가 기준 칸이 먼저 잡혀 폰 자판이 뜨지 않게
}
$('aiClose').onclick = () => $('ai').close();  // 쓰던 중이면 뒤에서 계속 받는다 (다시 열면 결과가 있다)

function setPane(t) {
  aiTab = t;
  $('aiTitle').textContent = AI_TITLE[t];
  for (const p of document.querySelectorAll('#ai [data-pane]')) p.hidden = p.dataset.pane !== t;
  $('aiGo').textContent = aiCtl ? '멈추기' : GO[t];
  $('aiResBox').hidden = $('aiApply').hidden = aiRes?.tab !== t;  // 결과는 만든 탭에서만 (새로 쓴 초안을 '고치기'에서 적용하지 않게)
  if (t === 'deck') $('aiResBox').hidden = true;
  $('deckBox').hidden = !(t === 'deck' && aiRes?.tab === 'deck');
  $('aiOut').hidden = true;
  if (t === 'prep') updPrepState();
  if (t === 'edit') {
    $('onlySelBox').hidden = !aiSel;
    if (aiSel) $('selInfo').textContent = `고른 문단만 고치기 (${spoken($('text').value.slice(...aiSel))}자)`;
  }
}

// ---- 새 발표 만들기 화면 (시안의 대본 만들기): 발표자료 올리기, 듣는 사람·발표 시간은 직접 적는다(칩·말투는 뺐다. 말투는 AI가 합니다체로) ----
// 평가 기준은 AI 창의 'AI 점검' 칸에 있다. 주제·듣는 사람은 Q&A 준비에도 같은 이름의 칸이 있어서 이 화면 것을 먼저 찾는다
const gInfo = k => $('create').querySelector(`[data-info="${k}"]`) || $('ai').querySelector(`[data-info="${k}"]`);
const genMsg = (t, quiet) => { $('genMsg').textContent = t; if (t && !quiet) tell(t); };  // 줄이 화면 맨 아래라 올리기 칸에서 안 보인다
const setInfo = (k, v) => { const el = gInfo(k); el.value = v; el.dispatchEvent(new Event('change')); };  // 저장은 change에서

// 올린 자료의 슬라이드. 파일 줄과 슬라이드 조각(처음 셋과 '+N장')을 그리고, 개요 칸에 슬라이드마다 한 줄을 넣는다.
let upSlides = null;
function showUp() {
  $('upRow').hidden = $('upThumbs').hidden = !upSlides;
  if (!upSlides) return;
  const sl = upSlides.slides;
  $('upExt').textContent = upSlides.kind === 'pdf' ? 'PDF' : 'PPT';
  $('upName').textContent = upSlides.name;
  $('upInfo').textContent = `슬라이드 ${sl.length}장 · 내용 읽기 완료`;
  $('upThumbs').replaceChildren(...sl.slice(0, 3).map(s => mk('div', `${s.n} ${s.title}`)), ...(sl.length > 3 ? [mk('div', `+${sl.length - 3}장`, 'more')] : []));
}
let upSeq = 0;  // 늦게 끝난 앞 파일이 방금 고른 파일을 덮지 않게 마지막으로 고른 것만 반영한다
async function takeSlides(file) {
  if (!file) return;
  const my = ++upSeq;
  genMsg('자료를 읽는 중이에요…', true);
  try {
    const { kind, slides } = await slidesFrom(file);
    if (my !== upSeq) return;
    if (!slides.some(s => s.body || !/^슬라이드 \d+$/.test(s.title))) throw new Error('읽을 수 있는 글이 없어요. 그림만 있는 자료는 개요를 직접 적어 주세요.');
    upSlides = { name: file.name, kind, slides };
    setInfo('outline', outlineLines(slides));
    keepSlides(file, kind, slides);
    if (!gInfo('topic').value.trim()) setInfo('topic', topicOf(slides, file.name));
    showUp();
    genMsg(`슬라이드 ${slides.length}장을 읽어 개요 칸에 넣었어요. 고칠 곳이 있으면 고쳐 주세요.`);
  } catch (e) { if (my === upSeq) genMsg('자료를 읽지 못했어요. ' + e.message); }
}
$('slideFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; takeSlides(f); };
$('upClear').onclick = () => {
  upSeq++;  // 읽는 중에 빼면 늦은 결과가 되살아나지 않게
  // 뺀 자료가 Q&A 답과 문단 칩에 남지 않게 이 기기에서도 지운다. [Q&A]에서 다른 자료로 바꿨으면 그건 둔다
  if (slideRec && slideRec.name === upSlides?.name) { mediaDel(`${lib.cur}:slides`); mediaDel(`${lib.cur}:thumb:`); slideRec = null; showMat(); }
  if (upSlides && gInfo('outline').value === outlineLines(upSlides.slides)) setInfo('outline', '');  // 직접 고친 개요는 남긴다
  upSlides = null; showUp(); genMsg('');
};
// 대본 만들기: 칸은 이 화면에 두고, 쓰는 과정과 비교·적용은 AI 작업 창에서 본다
$('genGo').onclick = () => { try { jobFor('gen'); } catch (e) { return genMsg(e.message); } openAi('gen'); aiStart(); };
for (const ev of ['dragenter', 'dragover']) $('upDrop').addEventListener(ev, e => { e.preventDefault(); $('upDrop').classList.add('over'); });
// 자료 올리기 칸 밖에 파일을 놓아도 브라우저가 그 파일로 이동해 앱을 벗어나지 않게 한다 (글을 끌어다 놓는 것은 'Files'가 아니라 그대로)
for (const ev of ['dragover', 'drop']) addEventListener(ev, e => { if (e.dataTransfer?.types?.includes('Files') && !e.target.closest?.('#upDrop')) e.preventDefault(); });
for (const ev of ['dragleave', 'drop']) $('upDrop').addEventListener(ev, e => { e.preventDefault(); $('upDrop').classList.remove('over'); if (ev === 'drop') takeSlides(e.dataTransfer.files[0]); });

$('instrChips').onclick = e => {
  const b = e.target.closest('button');
  if (b) { $('instr').value = b.textContent; $('instr').focus(); }
};

// 지금 탭의 할 일. 프롬프트에 넣을 입력이 모자라면 Error
function jobFor(tab) {
  const text = $('text').value.normalize('NFC'), r = rate();
  const need = (ok, msg) => { if (!ok) throw new Error(msg); };
  if (tab === 'gen') {
    const g = k => gInfo(k).value.trim();
    const i = { topic: g('topic'), audience: g('audience'), goal: g('goal'), outline: g('outline'), refs: g('refs'), minutes: target };
    need(i.topic || i.outline, '주제나 슬라이드 개요를 적어 주세요.');
    i.chars = target ? Math.round(target * 60 * r) : 0;
    return { tab, prompt: scriptPrompt(i), done: t => showRes({ tab, text: cleanScript(t), base: text, range: null, src: 'AI 초안', check: true }) };
  }
  need(text.trim(), '먼저 대본을 쓰거나 붙여넣으세요.');
  // 대본 정리: AI는 슬라이드가 시작하는 문장 번호와 제목만 고르고, 문장은 글자 그대로 옮긴다
  if (tab === 'tidy') {
    const list = bodySents(text);
    need(list.length >= 3, '문장이 너무 적어서 나눌 게 없어요.');
    const n = Math.max(2, Math.min(15, Math.round(spoken(text) / rate() / 45)));  // 한 장에 약 45초
    return { tab, schema: TIDY_SCHEMA, prompt: tidyPrompt(list.map(x => x.s), n), done: t => showRes({ tab, text: splitScript(text, parseTidy(t)), base: text, range: null, src: '슬라이드로 나누기' }) };
  }
  // 슬라이드 만들기: 나눈 대본의 문단(슬라이드)마다 한 장
  if (tab === 'deck') {
    const ps = paraSpans(text), secs = ps.map(([a, b]) => { const t = text.slice(a, b), h = slideHead(t); return { title: h?.title || titleOf(t), text: h ? t.split('\n').slice(1).join('\n').trim() : t }; });
    const hs = ps.map(([a, b]) => slideHead(text.slice(a, b))).filter(Boolean);
    need(hs.length >= 2, "먼저 '슬라이드로 나누기'로 대본을 슬라이드 단위로 나눠 주세요.");
    need(!hs.some(h => h.no), "머리 줄에 슬라이드 번호('3슬라이드')가 있으면 순서가 어긋날 수 있어요. '슬라이드로 나누기'를 먼저 해 주세요.");  // slidesOf는 번호를 먼저 따른다. 만든 슬라이드는 문단 차례
    need(secs.length <= 30, '슬라이드가 30장이 넘어요. 대본을 줄이거나 나눔을 줄여 주세요.');
    const g = k => gInfo(k).value.trim(), info = { topic: g('topic'), audience: g('audience'), refs: g('refs') };
    return { tab, schema: DECK_SCHEMA, prompt: deckPrompt({ ...info, secs }), done: t => showDeck({ text, deck: parseDeck(t, secs, info) }) };
  }
  if (tab === 'edit') {
    const instr = $('instr').value.trim(), range = $('onlySel').checked && !$('onlySelBox').hidden ? aiSel : null;
    need(instr, '어떻게 고칠지 적어 주세요.');
    const part = range ? text.slice(...range) : '';
    // '30초 줄이기'처럼 줄일 양을 말했는데 고칠 글이 그만큼 길지 않으면 보내지 않는다 (거의 다 지운 답이나 빈 답이 온다).
    // '5분으로 줄여'처럼 목표 길이를 말한 지시는 막지 않는다.
    const chars = spoken(part || text), m = instr.match(/(\d+(?:\.\d+)?)\s*(초|분)\s*(?:정도|만큼|쯤)?\s*줄/);
    if (m) need(m[1] * (m[2] === '분' ? 60 : 1) * r < chars * 0.8, `고칠 글이 예상 ${mmss(Math.round(chars / r))}밖에 안 돼서 ${m[1]}${m[2]} 줄이기는 어려워요. 문단을 더 고르거나 지시를 바꿔 주세요.`);
    return { tab, prompt: editPrompt({ script: text, part, instr, rate: r, chars }), done: t => showRes({ tab, text: cleanScript(t, MDHEAD.test(part || text)), base: text, range, src: 'AI 고침' }) };
  }
  // 발표 준비: 문단·문장은 lib.js paras(), 키워드는 match.js anchors()로 뽑아 보낸다
  const ps = paras(text), flat = ps.flat(), words = [];
  let s = '';
  flat.forEach((t, si) => t.replace(MARK, ' ').split(/\s+/).filter(Boolean).forEach(x => { const n0 = s.length; s += norm(x); words.push({ s: si, t: x, n0, n1: s.length }); }));
  const kw = flat.map(() => new Set());
  for (const a of anchors(s, words).list) kw[a.sent].add(a.k);
  let k = 0;
  const ms = new Set(must()), rub = rubOf(gInfo('rubric').value);  // 평가 기준은 글칸에 지금 적힌 것(저장은 change에서)
  const input = ps.map(p => p.map(t => ({ t, kw: [...kw[k++]], m: ms.has(t) })));
  return {
    tab, schema: PREP_SCHEMA, prompt: prepPrompt(input, rub),
    done: t => {
      const p = parsePrep(t, ps, rub);
      p.keys = p.keys.map(x => ({ ...x, t: ps[x.p][x.s] }));  // 핵심 문장은 글 그대로도 둔다(꼭 말할 문장과 맞추고, 대본을 조금 고쳐도 남게)
      if (!save(sk('prep'), JSON.stringify({ h: hashText(text), t: Date.now(), ...p, n: ps.map(x => x.length) }))) throw new Error(FULL);
      updPrepState(); updShrinkUi();  // 준비가 생겼으니 '시간 줄이기' 단계 단추를 켠다
      if (editing() && !$('cList').contains(document.activeElement)) renderCards();  // 문단 카드의 역할 칩(글 치는 중이면 카드를 닫을 때 그린다)
      aiMsg('점검을 마쳤어요.' + (p.keys.length ? ` 핵심 문장 ${p.keys.length}개를 골랐어요.` : ''));
    },
  };
}

// 저장된 발표 준비 결과 { h: 만든 대본의 해시, t, paras: [{ imp, keep, drop, title, role, tone, e }] (문장 번호 0부터, lib.js paras() 기준), kw, n: 문단마다 문장 수,
//   keys: 핵심 문장 [{ p, s, t: 문장 글, why, r }], rub: 그때 보낸 평가 기준, crit: 기준마다 { kind, ps, at, how } }
// paras는 늦어지면 줄이기(shrink.js)가 쓴다. 문장 번호만 쓰므로 대본이 같거나(h) 문단과 문장 수가 같을 때(n)만 쓴다. keys는 글로 맞춘다.
function loadPrep() {
  try {
    const p = JSON.parse(store.get(sk('prep')));
    if (!p || !Array.isArray(p.paras)) return null;
    // anchors()가 받는 모양만 남긴다 (저장된 값이 깨져도 발표 화면이 멈추지 않게)
    p.kw = Object.fromEntries(Object.entries(p.kw && typeof p.kw === 'object' ? p.kw : {}).filter(([, v]) => Array.isArray(v) && v.every(x => typeof x === 'string')));
    const ints = v => Array.isArray(v) ? v.filter(Number.isInteger) : [];  // shrink.js units()가 받는 모양
    const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    p.paras = p.paras.map(x => ({ imp: [1, 2, 3].includes(x?.imp) ? x.imp : 2, keep: ints(x?.keep), drop: ints(x?.drop), title: str(x?.title, 20), role: str(x?.role, 8), tone: str(x?.tone, 20), e: [1, 2, 3].includes(x?.e) ? x.e : null }));
    p.n = Array.isArray(p.n) && p.n.every(Number.isInteger) ? p.n : null;
    p.keys = (Array.isArray(p.keys) ? p.keys : []).filter(k => Number.isInteger(k?.p) && Number.isInteger(k?.s) && typeof k.t === 'string' && k.t)
      .map(k => ({ p: k.p, s: k.s, t: k.t, why: str(k.why, 40), r: Number.isInteger(k.r) && k.r > 0 ? k.r : 0 })).slice(0, 10);
    p.rub = (Array.isArray(p.rub) ? p.rub : []).filter(x => typeof x === 'string' && x).map(x => x.slice(0, 60)).slice(0, 10);
    p.crit = p.rub.map((_, i) => {
      const c = Array.isArray(p.crit) ? p.crit[i] : null, kind = ['내용', '전달', '기타'].includes(c?.kind) ? c.kind : '기타', on = kind === '내용';
      return { kind, ps: on ? ints(c.ps) : [], at: on && Number.isInteger(c.at) ? c.at : -1, how: on ? str(c.how, 120) : '' };
    });
    return p;
  } catch { return null; }
}
// 오타 하나를 고쳐도 문단과 문장 수가 같으면 문장 번호가 그대로 맞으므로 계속 쓴다
// 문단마다 문장 수(n)가 같아야 맞다. 글이 같아도 문단 나누는 규칙이 바뀌면(슬라이드 머리 줄로 묶기) 문단 번호가 어긋난다. n이 없는 옛 준비는 글이 같을 때만
const prepFits = (p, text) => !!p && (p.n ? p.n.join() === paras(text).map(x => x.length).join() : p.h === hashText(text) && p.paras?.length === paras(text).length);
function updPrepState() {
  const p = loadPrep(), text = $('text').value, fits = prepFits(p, text);
  const busy = !!(prepCtl || aiCtl && run.tab === 'prep');  // aiTab은 보이는 칸일 뿐이라 돌고 있는 일의 칸(run.tab)을 본다
  $('prepState').textContent = busy ? '점검하는 중이에요. 창을 닫아도 계속해요.'
    : !p ? '아직 안 했어요. 연습을 시작하면 저절로 해요.'
    : fits ? `${when(p.t)}에 점검했어요 · 문단 ${p.paras.length}개`
    : '대본이 바뀌었어요. 다시 점검해 주세요.';
  const n = renderPrepFlow(p, fits, text, busy), b = $('prepGo'), need = !!text.trim() && !fits;
  b.textContent = 'AI 점검' + (n ? ' ' + n : '');
  b.title = n ? `제안 ${n}개` : need ? $('prepState').textContent : '';  // 점(.need)은 그림뿐이라 title(설명)로도 알린다
  b.classList.toggle('need', need);
  // 평가 기준 칸: 몇 개로 읽었는지. 보낸 뒤 고친 기준이 반영된 것처럼 보이지 않게 점검 중엔 막는다
  gInfo('rubric').readOnly = busy;
  updRubN(p, busy);
  GO.prep = fits ? '다시 점검하기' : '점검하기';
  if (aiTab === 'prep' && !aiCtl) $('aiGo').textContent = GO.prep;  // 멈추기는 run()이 정한다
}

// 평가 기준 칸 아래 줄: 몇 개로 읽었는지, 점검 때와 달라졌는지(지운 것도). 칠 때마다 불리므로 결과 목록은 다시 그리지 않는다
function updRubN(p = loadPrep(), busy = !!(prepCtl || aiCtl && run.tab === 'prep')) {
  const now = rubOf(gInfo('rubric').value), changed = p && !busy && now.join('\n') !== (p.rub ?? []).join('\n');
  $('rubN').textContent = now.length ? `기준 ${now.length}개를 읽었어요` + (changed ? '. 다시 점검하면 반영돼요.' : '.')
    : changed ? '기준을 지웠어요. 다시 점검하면 반영돼요.' : '적으면 대본에 빠진 내용을 찾아요.';
}

// AI 점검 결과: 만들어 두는 것 네 줄(+평가 기준). 점검 전엔 하는 일, 뒤엔 결과와 바로 가는 단추. 제안 수(도구줄 배지: 고를 핵심 문장 + 빠진 기준)를 돌려준다
const PREP_ROWS = [['title', '문단 제목', '목차와 카드 머리에 붙여요.'], ['tone', '말하는 법', '문단마다 역할·말투·힘 줄 곳을 정해요.'],
  ['short', '짧은 버전', '늦어지면 덜 중요한 문장부터 빼요.'], ['keys', '핵심 문장', '줄여도 꼭 남길 문장을 골라요.']];
function renderPrepFlow(p, fits, text, busy) {
  const box = $('prepFlow'), rows = {};
  box.replaceChildren(...PREP_ROWS.map(([k, name, what]) => {
    const x = rows[k] = mk('li', '', 'pi' + (fits ? ' ok' : busy ? ' wait' : ''));
    x.dataset.k = k; x.title = what;
    x.append(mk('b', name), mk('span', fits ? '' : what));
    return x;
  }));
  if (!fits) return 0;
  const say = (k, t, btn, cls) => { rows[k].querySelector('span').textContent = t; if (btn) { const g = mk('button', btn[0], cls); g.onclick = btn[1]; rows[k].append(g); return g; } };
  const closeAi = () => $('ai').close();
  say('title', `문단 ${p.paras.filter(x => x.title).length}개에 붙였어요`, ['목차 보기', () => { closeAi(); tocOpen(true); $('cNav').scrollIntoView({ block: 'nearest' }); }], 'toc');
  // 역할·말투·핵심 문장이 없던 때의 옛 점검(예시 대본 포함)은 그 두 줄을 아직 안 한 것으로 보인다
  const flow = p.paras.filter(x => x.role || x.tone).length, old = !flow && !p.keys.length;
  const strong = p.paras.filter(x => x.e === 3).length;
  if (old) for (const k of ['tone', 'keys']) { rows[k].classList.remove('ok'); say(k, '다시 점검하면 만들어요'); }
  else say('tone', `문단 ${flow}개에 역할·말투를 달았어요` + (strong ? ` · 힘줄 문단 ${strong}개` : ''));
  // 짧은 버전: 원본과 핵심만의 예상 시간. 평가 기준을 칠 때마다 불리므로 같은 대본·꼭 말할 문장이면 다시 세지 않는다
  const ms = new Set(must()), key = [text, p.t, [...ms].join('\n'), rate()].join('\0');
  if (renderPrepFlow.k !== key) { const u = units(text, p.paras, spoken, [...ms]); renderPrepFlow.k = key; renderPrepFlow.s = [unitSec(u, u.map(() => 0)), unitSec(u, modeLevels(u, 2))]; }
  const [o, m2] = renderPrepFlow.s;
  if (m2 < o) say('short', `원본 ${mmss(o)} → 핵심만 ${mmss(m2)}`, ['시간 줄이기', () => { closeAi(); $('shrinkBtn').click(); }]);
  else say('short', '줄일 문장이 없어요');
  const sug = p.keys.filter(k => !ms.has(k.t) && sentSpans(text).flat().some(([a, b]) => text.slice(a, b) === k.t));
  if (sug.length) {
    const li = k => { const x = mk('li', k.t.slice(0, 40) + (k.t.length > 40 ? '…' : '')); x.title = k.why; return x; }, ul = mk('ul');
    ul.append(...sug.slice(0, 3).map(li));
    rows.keys.append(ul);
    if (sug.length > 3) { const more = mk('details'), u2 = mk('ul'); u2.append(...sug.slice(3).map(li)); more.append(mk('summary', `${sug.length - 3}개 더 보기`), u2); rows.keys.append(more); }
    say('keys', `${sug.length}개 골랐어요`, ['꼭 말할 문장으로 표시', () => {
      saveMust([...must(), ...sug.map(k => k.t)]);
      if (editing()) { shrinkUnits(); renderCards(); }
      updPrepState(); updShrinkUi(); tell(`꼭 말할 문장 ${sug.length}개를 표시했어요.`); $('aiGo').focus();  // 누른 단추는 다시 그려져 없어졌다
    }], 'go');
  } else if (!old) {
    const marked = p.keys.filter(k => ms.has(k.t)).length;
    say('keys', !marked ? (p.keys.length ? '고른 문장이 바뀌었어요' : '고를 문장이 없었어요') : marked === p.keys.length ? `${marked}개 다 표시했어요` : `${marked}개 표시했어요`);
  }
  let miss = 0;
  if (p.rub.length) {
    const r = mk('li', '', 'pi ok'), con = p.crit.filter(c => c.kind === '내용').length, talk = p.rub.length - con;
    r.dataset.k = 'rub'; r.append(mk('b', '평가 기준'), mk('span', ''));
    box.append(r); rows.rub = r;
    p.crit.forEach((c, i) => {
      if (c.kind !== '내용' || c.ps.length) return;
      miss++;
      const d = mk('div', '', 'miss'), go = mk('button', '대본 고치기', 'go');
      go.onclick = () => { const sp = paraSpans($('text').value)[c.at]; fixWith(sp && { a: sp[0], b: sp[1] }, c.how || `평가 기준 '${p.rub[i]}'을(를) 다루는 내용을 알맞은 곳에 더해 주세요. 대본에 없는 숫자나 사실은 지어내지 마세요.`); };
      d.append(mk('b', `'${p.rub[i]}' 내용이 없어요`), ...(c.how ? [mk('p', c.how, 'small')] : []), go);
      r.append(d);
    });
    // 말하기(전달·기타) 기준은 대본에서 찾을 수 없어서 수만 알린다. 연습 결과 코칭이 본다(critFor)
    say('rub', [con && (miss ? `${con}개 중 ${con - miss}개 다뤘어요` : `${con}개 모두 다뤘어요`), talk && `말하기 기준 ${talk}개는 연습 결과에서 봐요`].filter(Boolean).join(' · '));
  }
  return sug.length + miss;
}
gInfo('rubric').addEventListener('input', () => updRubN());
// 지금 대본에 맞는 점검이 있으면 AI를 다시 부르지 않고 결과만 보인다. 뒤에서 autoPrep이 도는 중이면 또 보내지 않는다. 다시 하려면 창의 '다시 점검하기'
// 한 번도 안 했으면 창만 연다(무엇을 만드는지 보고 평가 기준을 넣은 뒤 '점검하기')
$('prepGo').onclick = () => { const p = loadPrep(); openAi('prep'); if (p && !prepCtl && !prepFits(p, $('text').value)) aiStart(); };

$('aiGo').onclick = async () => {
  if (aiCtl) return aiCtl.abort();
  if (aiTab === 'prep' && prepCtl) return aiMsg('점검하는 중이에요. 끝나면 결과가 보여요.');  // 뒤에서 autoPrep이 같은 일을 하는 중
  try { await run(jobFor(aiTab)); } catch (e) { aiMsg(e.message); }
};
// 창을 열면서 바로 시작하는 단추(더 짧게, 구간 고치기, 발표 준비 하기, 대본 만들기). 뒤에서 하던 일은 멈추지 않는다(aiGo는 누르면 멈추기다)
function aiStart() { if (aiCtl) aiMsg('AI가 앞의 일을 하는 중이에요. 끝난 뒤 다시 눌러 주세요.'); else $('aiGo').click(); }

// API로 부른다. 대본은 받는 대로 읽기 전용 미리보기에 보여 준다.
async function run(job) {
  aiCtl = new AbortController(); run.tab = job.tab;
  $('aiGo').textContent = '멈추기';
  if (job.tab === 'prep') updPrepState();  // '점검하는 중'
  $('aiShorter').disabled = $('aiLonger').disabled = $('aiApply').disabled = true;
  const out = $('aiOut'), live = !['prep', 'tidy', 'deck'].includes(job.tab);  // JSON으로 받는 일은 미리보기를 띄우지 않는다
  let frame = 0, last = '';
  out.value = ''; out.hidden = !live;
  $('aiMsg').scrollIntoView({ block: 'nearest' });  // 휴대폰에서는 입력칸 아래라 안 보인다
  aiMsg('AI에 보내는 중…');
  try {
    const t = await callClaude({
      ...job.prompt, schema: job.schema, signal: aiCtl.signal,
      onProgress: x => {
        if (!x.chars) return aiMsg('AI가 생각하는 중…');
        aiMsg(`AI가 쓰는 중… ${x.chars}자`);
        last = x.text;
        if (live && !frame) frame = requestAnimationFrame(() => { frame = 0; out.value = last; out.scrollTop = out.scrollHeight; });
      },
    });
    cancelAnimationFrame(frame);
    out.hidden = true;
    job.done(t);
  } catch (e) {
    aiMsg(e.name === 'AbortError' ? '멈췄어요.' : e.message);
  } finally {
    aiCtl = null; run.tab = null;
    $('aiGo').textContent = GO[aiTab];
    if (job.tab === 'prep') updPrepState();
    $('aiShorter').disabled = $('aiLonger').disabled = $('aiApply').disabled = false;
  }
}

// 만든 슬라이드 미리보기. '적용'을 누르면 이 대본의 발표 자료가 된다(올린 PDF처럼, 쪽 그림은 SVG)
function showDeck(r) {
  aiRes = { tab: 'deck', ...r };
  setPane('deck');
  for (const s of r.deck) s.fit = fitOf(s, theme());  // 넘치는 장은 글자를 줄인다. 저장할 때 쪽 그림도 이 크기
  $('deckGrid').replaceChildren(...r.deck.map(s => { const d = mk('div', '', 'slw'); d.innerHTML = slideHTML(s, theme()); return d; }));  // slideHTML이 글을 이스케이프한다
  $('aiApply').hidden = false;
  const fb = r.deck.filter(s => s.fb).length;
  aiMsg(`슬라이드 ${r.deck.length}장을 만들었어요. 확인하고 '적용'을 누르면 이 발표의 발표 자료가 돼요.` + (slideRec ? ` 지금 자료(${slideRec.name})는 바뀌어요.` : '') + (fb ? ` 대본에 없는 숫자가 나왔거나 칸이 모자란 ${fb}장은 제목만 넣었어요.` : ''));
}
async function saveDeck(r) {
  if ($('text').value !== r.text) return aiMsg('그사이 대본이 바뀌었어요. 슬라이드를 다시 만들어 주세요.');
  const id = lib.cur, name = 'AI 슬라이드', slides = r.deck.map((s, i) => ({ n: i + 1, title: s.head, body: [s.sub, ...s.items.map(x => `${x.k} ${x.v}`)].filter(Boolean).join(' · '), card: s }));
  try {
    await mediaDel(`${id}:thumb:`);
    await mediaPut(`${id}:slides`, { kind: 'ai', name, slides });
    for (const s of slides) await mediaPut(`${id}:thumb:${s.n}`, new Blob([slideSvg(s.card, 1280, theme())], { type: 'image/svg+xml' }));
  } catch { return aiMsg('슬라이드를 이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
  for (const k of [...murls.keys()]) if (k.startsWith(`${id}:thumb:`)) dropUrl(k);
  if (lib.cur !== id) return;
  slideRec = { kind: 'ai', name, slides, thumbs: new Set(slides.map(s => s.n)) };
  store.del(sk('paraSlide'));  // 예전 자료로 직접 고른 쪽은 새 슬라이드와 맞지 않는다. 문단 차례 = 슬라이드 차례
  pinfo.outline = outlineLines(slides); store.set(sk('qaInfo'), JSON.stringify(pinfo)); fillInfo();  // 질문 만들기가 답마다 이 슬라이드를 고른다(PDF를 올릴 때와 같다)
  aiRes = null; $('deckBox').hidden = $('aiApply').hidden = true;
  showMat(); renderCards();
  aiMsg("발표 자료로 넣었어요. 다음은 Q&A 탭의 '질문 만들기'예요. 근거가 있는 답은 같은 모양의 답 슬라이드로 나와요.");
}

// 결과: r = { tab: 만든 탭, text: 받은 글, base: 보낼 때 대본, range: 고친 문단 [시작, 끝] 또는 null, src, check: 길이 확인 }
function showRes(r) {
  if (!r.text) throw new Error('받은 대본이 비어 있어요.');
  const now = $('text').value;
  if (r.range && now !== r.base) throw new Error('그사이 대본이 바뀌었어요. 다시 고쳐 주세요.');
  r.full = r.range ? r.base.slice(0, r.range[0]) + r.text + r.base.slice(r.range[1]) : r.text;
  r.shown = now;
  aiRes = r;
  if (aiTab !== r.tab) setPane(r.tab);  // 받는 사이 다른 일을 열었으면 결과를 만든 일로
  // 앱이 다시 센다. 목표와 10% 넘게 다르면 줄이기/늘리기
  const s = Math.round(spoken(r.full) / rate()), off = target ? s / (target * 60) - 1 : 0;
  $('aiLen').textContent = `예상 ${mmss(s)}` + (target ? ` / 목표 ${mmss(Math.round(target * 60))} (${off < 0 ? '' : '+'}${Math.round(off * 100)}%)` : '');
  $('aiShorter').hidden = !(r.check && off > 0.1);
  $('aiLonger').hidden = !(r.check && off < -0.1);
  showDiff($('aiDiff'), now, r.full);
  $('aiResBox').hidden = $('aiApply').hidden = false;
  $('aiMsg').scrollIntoView({ block: 'start' });
  const marks = (r.full.match(MARK) || []).length;
  aiMsg("바뀌는 곳을 확인하고 '적용'을 누르세요." + (marks ? ` [확인 필요] ${marks}곳은 발표 전에 직접 확인해 고쳐 주세요.` : ''));
}

// 길이 맞추기: 받은 대본을 다시 고쳐 받는다 (편집창 대본은 그대로)
function fixJob(longer) {
  const r = aiRes, T = Math.round(target * 60 * rate()), len = spoken(r.full);
  const instr = `전체 길이를 약 ${T}자로 ${longer ? '늘려' : '줄여'} 주세요. 지금은 약 ${len}자입니다. 문단 수와 순서는 그대로 두세요.` +
    (longer ? ' 늘릴 때는 설명이나 예시를 더하고, 자료에 없는 사실은 [확인 필요]로 표시하세요.' : ' 줄일 때는 덜 중요한 설명과 예시부터 뺍니다.');
  return { tab: aiTab, prompt: editPrompt({ script: r.full, instr, rate: rate(), chars: len }), done: t => showRes({ ...r, text: cleanScript(t, MDHEAD.test(r.full)), range: null }) };
}
for (const [id, longer] of [['aiShorter', false], ['aiLonger', true]])
  $(id).onclick = () => {
    if (!aiRes || aiCtl) return;
    run(fixJob(longer));
  };

// 적용: 지금 대본을 버전으로 남긴 뒤 바꾼다
$('aiApply').onclick = () => {
  const r = aiRes;
  if (!r) return;
  if (r.tab === 'deck') return saveDeck(r);
  if ($('text').value !== r.shown) {
    try { showRes(r); } catch (e) { return aiMsg(e.message); }
    return aiMsg("대본이 바뀌어서 비교를 다시 했어요. 확인하고 다시 '적용'을 누르세요.");
  }
  if (!snapshot('AI 적용 전')) return aiMsg(NOKEEP);
  const kept = keptIn();  // 빈 대본에 적용했으면 ''
  setText(r.full, r.src);
  aiRes = null;
  $('aiResBox').hidden = $('aiApply').hidden = true;
  aiMsg('적용했어요.' + (kept && ` 적용 전 대본은 ${kept}에 있어요.`));
};

// ---- 다른 말: 편집창에서 고른 말을 Claude Haiku가 바꿔 준다 ----
let sel = null, undo = null, altCtl = null;  // sel: 고른 말 { a, b, t }, undo: 마지막으로 바꾼 것 { a, alt, orig }
function updAlt() {
  const ta = $('text'), card = document.activeElement?.classList.contains('pta') ? document.activeElement : null;
  // 버튼을 누르느라 편집창 밖으로 나가도 고른 말을 기억한다. 카드 글칸의 선택은 문단 시작 자리를 더해 #text 위치로 본다
  if (document.activeElement === ta || (card && cardSpan)) {
    let a = card ? cardSpan.a + card.selectionStart : ta.selectionStart, b = card ? cardSpan.a + card.selectionEnd : ta.selectionEnd;
    const raw = ta.value.slice(a, b);
    a += raw.length - raw.trimStart().length; b -= raw.length - raw.trimEnd().length;  // 앞뒤 공백은 빼고 바꾼다
    const t = ta.value.slice(a, b);
    sel = t && t.length <= 40 && !t.includes('\n') ? { a, b, t } : null;
    if (undo && sel && (sel.a !== undo.a || sel.t !== undo.alt)) undo = null;  // 다른 말을 새로 고르면 되돌리기 대신 다른 말
  }
  $('altBtn').hidden = !(undo || sel);
  $('altBtn').textContent = undo ? '되돌리기' : '다른 말';
}
document.addEventListener('selectionchange', updAlt);
$('text').addEventListener('select', updAlt);  // Firefox는 편집창 안 선택에 selectionchange가 오지 않는다

$('altBtn').onclick = async () => {
  const ta = $('text');
  if (undo) {
    const u = undo, e = u.a + u.alt.length;
    if (ta.value.slice(u.a, e) === u.alt) { ta.setRangeText(u.orig, u.a, e, 'select'); ta.dispatchEvent(new Event('input')); setSrc('다른 말'); }
    undo = null;
    return updAlt();
  }
  if (!sel || ta.value.slice(sel.a, sel.b) !== sel.t) { sel = null; return updAlt(); }
  const { a, b, t } = sel;
  $('altFrom').textContent = `'${t}' 대신 쓸 말`;
  $('altList').textContent = '';
  $('altMsg').textContent = 'AI에 묻는 중…';
  $('altDlg').showModal();
  altCtl?.abort();
  const ctl = altCtl = new AbortController();
  try {
    const alts = await suggestAlts({ phrase: t, sentence: around(ta.value, a, b) }, { signal: ctl.signal });
    $('altMsg').textContent = '누르면 그 자리만 바뀌어요.';
    for (const x of alts) $('altList').append(chip(x, () => replaceAlt(a, b, t, x)));
  } catch (e) {
    if (e.name !== 'AbortError') $('altMsg').textContent = e.message;
  }
};
$('altClose').onclick = () => { altCtl?.abort(); $('altDlg').close(); };

function setSrc(src) { const e = entry(); if (e.src !== src) { e.src = src; saveLib(); } }
function replaceAlt(a, b, orig, alt) {
  const ta = $('text');
  if (ta.value.slice(a, b) !== orig) return ($('altMsg').textContent = '그사이 대본이 바뀌어서 바꾸지 못했어요. 다시 골라 주세요.');
  if (!snapshot('다른 말 전', true)) return ($('altMsg').textContent = NOKEEP);
  ta.setRangeText(alt, a, b, 'select');
  ta.dispatchEvent(new Event('input'));  // 저장, 예상 시간 (oninput이 undo를 지우므로 그 뒤에 둔다)
  setSrc('다른 말');
  undo = { a, alt, orig };
  sel = null;
  $('altDlg').close();
  updAlt();
}

if (!SR) $('mic').disabled = true;
sayNone();
fontSize(0);
loadScript();
showCoach();
$('text').readOnly = false; $('toast').hidden = true;  // 여기까지 오면 앱이 다 불러와졌다 (index.html은 읽기 전용과 안내로 시작)
store.del('ls.key'); try { sessionStorage.removeItem('ls.key'); } catch {}  // 예전에 넣어 둔 사용자 AI 키를 지운다. 이제 키는 중계(worker/)에만 있다
setMode(true); showTab();
document.body.classList.add('ready');  // 여기까지 가려 둔다. 바로 아래에서 홈을 열어서 편집 화면이 홈 앞에 번쩍이지 않는다
// 첫 화면은 홈(내 발표 카드). 새로고침이면 보던 발표·탭으로 돌아간다(같은 탭의 sessionStorage). 가려진 동안에는 제목에 포커스를 줄 수 없어서 ready 뒤에 연다
const view0 = (() => { try { return JSON.parse(sessionStorage.getItem('ls.view')); } catch { return null; } })();
booted = true;
const back0 = view0 && view0.id === lib.cur && TABS.includes(view0.tab);
if (back0 && !view0.home) { been = true; goTab(view0.tab, false) || goTab('script'); saveView(); }
else { if (back0 && view0.been) { been = true; tab = view0.tab; showTab(); } openHome(); }  // 홈에서 새로고침해도 '이어서 하기'와 Esc가 보던 탭으로 간다
// 오프라인에서도 열리게 (sw.js). https와 *.localhost에서만 된다. 개발 주소(localhost, 127.0.0.1)는 고친 모듈이 캐시에 가리지 않게 뺀다.
if ('serviceWorker' in navigator && isSecureContext && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
