// 저장된 견적 한 건에 대한 동작 — 상세(견적 작성 읽기 전용) · 구 상세 화면이 같이 쓴다.
//   복사      : 같은 내용으로 새 견적(새 번호 · 작성중 · 견적일 오늘)을 만들고 수정 화면을 연다
//   차수 추가 : 네고 요청 — 같은 내용으로 다음 차수(1차 번호 + '-2' …)를 만들고 수정 화면을 연다(V11)
//   견적서 보기: PDF 와 같은 렌더러로 그린 견적서(표지 포함)를 띄우고 인쇄로 PDF 를 저장한다
//   삭제      : 확인 후 지우고 목록으로 간다
//   내려받기  : PDF(표지 포함) · Excel — 서버에 저장된 내용으로 만든다
import { api } from '../../api.js';
import { h, toast, confirmModal, openModal, previewControls, windowControls } from '../../ui.js';

// 차수 추가 — 사유(필수, 500자)를 받는다. 사유는 새 차수의 기본정보에 읽기 전용으로 보인다(V13)
export function reviseQuote(quote) {
  const reason = h('textarea', { class: 'ss-input', rows: 4, maxLength: 500, placeholder: '예) 고객 네고 요청 — 월 사용료 10% 인하',
    style: 'width:100%;height:auto;resize:vertical;line-height:1.5;padding:6px 8px' });
  const okBtn = h('button', { class: 'btn btn-primary' }, '차수 추가');
  const m = openModal({
    title: '차수 추가',
    body: h('div', {},
      h('div', { style: 'font-size:13px;line-height:1.6;margin-bottom:10px' },
        `${quote.quote_no} 견적의 내용으로 다음 차수를 만듭니다. 번호는 1차 번호 뒤에 차수가 붙고(예: -2) 견적일은 오늘이 됩니다. 이 견적은 그대로 남습니다. 만든 뒤 바로 수정 화면이 열립니다.`),
      h('label', { style: 'display:block;font-size:12.5px;font-weight:600;margin-bottom:4px' }, '추가 사유', h('span', { style: 'color:var(--ss-red, #FF5252)' }, ' *')),
      reason),
    footer: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), okBtn],
  });
  setTimeout(() => reason.focus(), 0);
  okBtn.onclick = async () => {
    const text = reason.value.trim();
    if (!text) { toast('차수 추가 사유를 넣으세요.', 'err'); reason.focus(); return; }
    okBtn.disabled = true;
    try {
      const { quote: nq } = await api.reviseQuote(quote.id, text);
      m.close();
      toast(`${nq.quote_no} (${nq.revision}차) 견적을 만들었습니다.`, 'ok');
      location.hash = `#/quotes/${nq.id}/edit`;
    } catch (err) { okBtn.disabled = false; toast(err.message, 'err'); }
  };
}

export async function copyQuote(quote) {
  const ok = await confirmModal({ title: '견적 복사', okLabel: '복사',
    message: `${quote.quote_no} 견적을 같은 내용으로 새로 만듭니다. 새 견적번호가 붙고 견적일은 오늘이 됩니다. 만든 뒤 바로 수정 화면이 열립니다.` });
  if (!ok) return;
  try {
    const { quote: nq } = await api.copyQuote(quote.id);
    toast(`${nq.quote_no} 견적을 만들었습니다.`, 'ok');
    location.hash = `#/quotes/${nq.id}/edit`;
  } catch (err) { toast(err.message, 'err'); }
}

// opts.large — 크게(화면 폭 90% · 높이 84%). 결재요청 창의 날인서류 [견적서]에서 연다(2026-11-03 사용자 요청)
export async function viewQuote(quote, opts = {}) {
  const frame = h('iframe', { style: `width:100%;height:${opts.large ? 84 : 72}vh;border:1px solid #E7EAF0;background:#fff` });
  const printBtn = h('button', { class: 'btn', disabled: true, onclick: () => frame.contentWindow.print() }, '인쇄 · PDF 저장');
  const m = openModal({
    title: `견적서 — ${quote.quote_no}`,
    body: frame,
    footer: [printBtn, h('button', { class: 'btn btn-primary', onclick: () => m.close() }, '닫기')],
  });
  const box = m.back.querySelector('.modal');
  box.style.width = opts.large ? '90vw' : '880px';
  if (opts.large) box.style.maxWidth = '1400px';
  box.querySelector('.modal-body').style.padding = '12px';
  previewControls(frame, box, () => m.close());
  try {
    const r = await api.quoteHtml(quote.id);
    frame.srcdoc = r.html;
    printBtn.disabled = false;
  } catch (err) {
    frame.replaceWith(h('div', { class: 'ss-cell--empty', style: 'padding:24px' }, err.message));
  }
}

export async function deleteQuote(quote) {
  const ok = await confirmModal({ title: '견적 삭제', danger: true, okLabel: '삭제',
    message: `${quote.quote_no} 견적을 삭제하시겠습니까? 되돌릴 수 없습니다.` });
  if (!ok) return;
  try { await api.deleteQuote(quote.id); toast('삭제되었습니다.', 'ok'); location.hash = '#/quotes'; }
  catch (err) { toast(err.message, 'err'); }
}

// 내려받기 — 오류(예: 서버에 Chrome 없음)는 화면에 알리려고 링크 대신 fetch 로 받는다
export async function downloadQuote(quote, kind, btn) {
  const label = kind === 'pdf' ? 'PDF' : 'Excel';
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = `${label} 만드는 중…`; }
  try {
    const url = kind === 'pdf' ? api.pdfUrl(quote.id) : api.excelUrl(quote.id);
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || `${label} 내려받기 실패 (${res.status})`);
    }
    const cd = res.headers.get('content-disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/);
    const name = m ? decodeURIComponent(m[1]) : `${quote.quote_no}.${kind === 'pdf' ? 'pdf' : 'xlsx'}`;
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

// 날인 완료 문서 내려받기 — 인장시스템 파일다운로드(명세 ver1.4, 2026-12-02). 날인이 끝난 문서만 받을 수 있다
export async function downloadSealDoc(quote, btn) {
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '받는 중…'; }
  try {
    const res = await fetch(api.sealDownloadUrl(quote.id), { credentials: 'same-origin' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || `날인 문서 내려받기 실패 (${res.status})`);
    }
    const cd = res.headers.get('content-disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/);
    const name = m ? decodeURIComponent(m[1]) : `${quote.quote_no}_날인완료.pdf`;
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

// 인장시스템 신청 화면 창 — 미리 열어 둔 창이 있으면 거기에, 없으면 새로 연다
export function openSealWindow() {
  const win = window.open('', 'sepoa-seal', 'width=1280,height=860');
  // 인장시스템 창이 이미 열려 있으면 다른 사이트 창이라 안을 고칠 수 없다(브라우저가 막는다) — 문구 없이 그 창을 그대로 쓴다.
  //   예전에는 여기서 오류가 나 [결재요청]이 '저장 중…'에서 멈췄다(2026-11-20)
  try { if (win) win.document.body.innerHTML = '<p style="font:14px sans-serif;padding:24px;color:#475569">인장시스템 연결 중…</p>'; } catch { /* 이미 열린 인장시스템 창 */ }
  return win;
}
function openSeal(link, win) {
  if (win && !win.closed) { win.location.href = link; win.focus(); } else window.open(link, 'sepoa-seal', 'width=1280,height=860');
}

// 인장시스템 연계 — 인장시스템 날인 신청 화면에 넣을 내용을 미리 만들어 보여 준다(2026-11-02 사용자 요청).
// [전송]으로 인장시스템 날인요청 인터페이스에 보내고 신청 화면을 연다(2026-11-18). 칸은 모두 고칠 수 있다(2026-11-02 사용자 요청) — 고친 값은 저장하지 않는다.
// 칸은 인장시스템 신청 화면과 같은 순서:
//   신청명 · 상세설명 · 인감/증명 구분 · 전자/실물 구분 · 날인용도 · 제출처 · 날인대상서류(이 견적서 PDF) · 비고
// opts.direct — 이 창을 띄우지 않고 처음 값 그대로 바로 보낸다([결재요청] — 2026-11-18 사용자 요청: 이 창은 숨김).
//   opts.win — 누르는 순간 미리 열어 둔 창(응답 뒤에 열면 브라우저가 팝업으로 막는다). 인장시스템 신청 화면을 여기에 연다
export async function sealPreview(quote, opts = {}) {
  let q;
  try { q = (await api.getQuote(quote.id)).quote; } catch (err) { if (opts.win) opts.win.close(); return toast(err.message, 'err'); }
  // 견적에 올린 첨부파일 — 있으면 날인대상서류 아래에 같이 보여 준다(2026-11-04 사용자 요청). 못 읽으면 칸만 뺀다
  let attach = [];
  try { attach = (await api.quoteFiles(q.id, 'ATTACH')).files || []; } catch { /* 첨부 없이 연다 */ }
  const tag = (t) => (String(q.memo || '').match(new RegExp(`\\[${t}\\]\\s*(.+)`)) || [])[1] || '';
  const purpose = tag('견적용도');
  const won = (n) => (Number(n) || 0).toLocaleString('ko-KR');
  const rev = q.revision > 1 ? ` (${q.revision}차)` : '';
  const customer = q.customer_name || '';
  const fileName = `견적서_${customer}_${q.quote_no}.pdf`;
  const ymd = (d) => String(d || '').slice(0, 10);
  // 상세설명(2026-11-04 사용자 요청) — 데이터로 만든다: 1. 견적 요약 / 2. 원가내역(공수 기반 예측) / 3. AI 의견(AI 가 검증한 결과)
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const li = (k, v) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`;
  // 원가 · 보고내역(2026-12-10 사용자 요청 — '견적서 상신 결재상세내역' 양식 참고, 견적에 이미 있는 값은 다시 받지 않는다)
  //   인력 유형(내부 · 외주 · 파트너사)마다 1 M/M 원가단가 × 실투입공수 = 투입원가.
  //   견적금액(특별할인 · 절사 반영 일시불) − 솔루션 견적 소계 = 인건비 비용, 인건비 비용 − 투입원가 = 예상 이익.
  //   실투입공수가 견적공수와 같거나 넘으면 사유가 필수다(보고내역에 들어간다).
  const KINDS = [['IN', '내부 인력', 8000000], ['OUT', '외주 인력', 6000000], ['PT', '파트너사', 10000000]];
  const labor = (q.blocks || []).filter((b) => b.block_code === 'LABOR').flatMap((b) => b.labor || []);
  // 견적공수 = 개발인건비(LABOR) 공수 + 공수 단위(M/M)로 견적한 품목의 수량.
  //   퍼블릭 클라우드는 개발인건비 블록이 없고 커스터마이징 · 내부시스템 연계를 셋업비용에 M/M 품목으로 넣는다 —
  //   이 공수를 빼면 견적공수가 0 이 되어 실투입이 늘 '초과' 로 나온다(2026-12-20 오류 수정)
  const mmItems = (q.blocks || []).filter((b) => b.block_code !== 'LABOR').flatMap((b) => b.items || [])
    .filter((it) => /^M\s*\/?\s*M$/i.test(String(it.unit || '').trim()));
  const totalMm = Math.round((labor.reduce((a, r) => a + (Number(r.mm) || 0), 0) + mmItems.reduce((a, it) => a + (Number(it.qty) || 0), 0)) * 10000) / 10000;
  const blockSum = (code) => (q.blocks || []).filter((b) => b.block_code === code).reduce((a, b) => a + (Number(b.subtotal) || 0), 0);
  // 원가 산정 행(2026-12-14 사용자 요청 — 인력 유형이 정해져 있지 않다): 행마다 인력 유형을 고르고 원가단가 · 실투입공수를 넣는다.
  //   처음에는 유형을 고르지 않은 한 줄(공수 = 견적공수). 유형을 고르면 그 유형의 기준 원가단가가 들어간다
  // 턴키는 체크 칸 대신 인력 유형 '파트너사(턴키)'로 고른다(2026-12-14 사용자 요청 — 칸을 줄인다). 보고내역에서는 파트너사로 묶는다
  const PICK = [...KINDS, ['TK', '파트너사(턴키)', 10000000]];
  const KIND_NAME = Object.fromEntries(PICK.map(([k, n]) => [k, n]));
  const KIND_RATE = Object.fromEntries(PICK.map(([k, , r]) => [k, r]));
  const isTurnkey = () => cost.lines.some((l) => l.kind === 'TK');
  const cost = { lines: [{ kind: '', rate: 0, mm: totalMm }], notes: '', reason: '', basis: '', basisManual: false };
  // 저장 값 읽기 — 예전 모양(유형별 rates · mm, 2026-12-10 / 투입형태 하나 + 공수, 2026-11-04)도 행으로 바꿔 읽는다
  function loadCost(c) {
    if (!c || typeof c !== 'object') return;
    cost.notes = c.notes || ''; cost.reason = c.reason || '';
    if (c.basisManual && c.basis) { cost.basis = c.basis; cost.basisManual = true; }
    const n = (v) => Number(v) || 0;
    // 예전 턴키 체크(파트너사 + turnkey) → 파트너사(턴키). 이미 TK 행이 있는 새 저장 값은 그대로
    const tk = (k) => (k === 'PT' && c.turnkey && !(c.lines || []).some((l) => l.kind === 'TK') ? 'TK' : k);
    if (Array.isArray(c.lines)) { cost.lines = c.lines.map((l) => ({ kind: tk(l.kind || ''), rate: n(l.rate), mm: n(l.mm) })); return; }
    let mm = {}, rates = { ...KIND_RATE };
    if (c.rates || (c.mm && typeof c.mm === 'object')) { mm = c.mm || {}; Object.assign(rates, c.rates || {}); }
    else if (c.mode === 'MIX') mm = { IN: c.inMm, OUT: c.outMm };
    else if (c.mode === 'OUT') mm = { OUT: c.mm };
    else if (c.mode === 'TURNKEY') mm = { TK: c.mm };
    else if (c.mm != null) mm = { IN: c.mm };
    const ls = PICK.filter(([k]) => n(mm[k]) > 0).map(([k]) => ({ kind: tk(k), rate: n(rates[k] ?? KIND_RATE[k]), mm: n(mm[k]) }));
    if (ls.length) cost.lines = ls;
  }
  const costOut = () => ({ lines: cost.lines.map((l) => ({ ...l })), turnkey: isTurnkey(), notes: cost.notes, reason: cost.reason,
    basis: cost.basis, basisManual: cost.basisManual });
  const mmText = (n) => (Math.round(n * 100) / 100).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '-');
  // 보고내역은 원본 양식('견적서 상신 결재상세내역')과 같이 만 원 단위
  const man = (v) => `${Math.round((Number(v) || 0) / 10000).toLocaleString('ko-KR')}만 원`;
  const manRate = (v) => `${(Math.round((Number(v) || 0) / 100) / 100).toLocaleString('ko-KR')}만 원`;
  const pct1 = (a, b) => `${(b > 0 ? (a / b) * 100 : 0).toFixed(1)}%`;
  const monthlyType = ['SAAS', 'PCLOUD'].includes(q.deployment) && Number(q.monthly_total) > 0; // 월 사용료형(셋업비 + 월 사용료)
  function costCalc() {
    const rows = cost.lines.map((l) => ({ ...l, name: KIND_NAME[l.kind] || '', cost: Math.round((Number(l.rate) || 0) * (Number(l.mm) || 0)) }));
    const mm = Math.round(rows.reduce((a, r) => a + (Number(r.mm) || 0), 0) * 10000) / 10000;
    const total = rows.reduce((a, r) => a + r.cost, 0);
    const amount = Number(q.onetime_total) || 0; // 특별할인 · 절사 반영 일시불(부가세 별도)
    const solution = blockSum('SOLUTION');
    const laborRev = amount - solution;
    const profit = laborRev - total;
    const diff = Math.round((mm - totalMm) * 10000) / 10000;
    const effort = !mm && !totalMm ? 'NONE' : diff > 0 ? 'OVER' : diff === 0 ? 'EQUAL' : 'OK';
    return { rows, mm, total, amount, solution, laborRev, profit, diff, effort };
  }
  const effortText = (c) => (c.effort === 'OVER' ? `견적공수 초과 +${mmText(c.diff)} M/M`
    : c.effort === 'EQUAL' ? '견적공수와 동일' : c.effort === 'OK' ? `견적공수 이내, 잔여 ${mmText(-c.diff)} M/M` : '공수 없음');
  const needReason = (c) => c.effort === 'OVER' || c.effort === 'EQUAL';
  const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const kindMissing = () => cost.lines.some((l) => !l.kind);
  const labels = {
    dep: { ONPREM_LUMP: '온프레미스', ONPREM_INSTALL: '온프레미스', ONPREM: '온프레미스', SAAS: '퍼블릭클라우드', PCLOUD: 'Private Cloud' }[q.deployment] || q.deployment || '-',
    dev: { MAINT: '유지보수', ADDDEV: '추가개발' }[q.quote_type] || '신규프로젝트',
    sol: { PROCURE: '전자구매', SEAL: '전자인장', EXPENSE: '무전표' }[q.solution] || q.solution || '-',
  };
  // 원가 산출 근거(원본 양식 5번) — 직접 고치지 않았으면 값이 바뀔 때마다 다시 쓴다
  function autoBasis(c = costCalc()) {
    const laborLabel = monthlyType ? '셋업비(초기 인건비)' : '인건비 비용';
    const st = c.effort === 'NONE' ? '공수 미입력' : c.effort === 'EQUAL' ? '견적공수와 동일(5번 사유 별도 명시)'
      : c.effort === 'OK' ? `견적공수 이내 준수(잔여 ${mmText(-c.diff)} M/M)` : `견적공수 초과(+${mmText(c.diff)} M/M, 5번 사유 별도 명시)`;
    // 유형 · 단가를 아직 넣지 않은 행은 '×0만' 대신 무엇이 빠졌는지 적는다
    const det = c.rows.filter((r) => r.mm > 0).map((r) => `${r.kind ? r.name.replace(' 인력', '').replace('파트너사', '파트너') : '인력 유형 미선택'} ${mmText(r.mm)}M/M${r.rate > 0 ? `×${manRate(r.rate).replace(' 원', '')}` : '(원가단가 미입력)'}`);
    const out = [
      `• [${labels.dep} / ${labels.dev} / ${labels.sol} / ${monthlyType ? '월 사용료형' : '일반 구축형'} / M/M기준] 견적 ${mmText(totalMm)} M/M 대비 실투입 ${mmText(c.mm)} M/M (${st})`,
      `• 투입원가(${man(c.total)}): ${det.length ? det.join(', ') : '투입 인력 없음'}`,
      `• ${laborLabel} ${man(c.laborRev)} 기준 예상 이익 ${man(c.profit)} (초기 견적 대비 ${pct1(c.profit, c.amount)} / ${laborLabel} 대비 ${pct1(c.profit, c.laborRev)})`,
    ];
    if (monthlyType) out.push(`• 월 사용료: 월 ${man(q.monthly_total)} 별도 과금`);
    return out.join('\n');
  }
  const basisText = () => (cost.basisManual ? cost.basis : autoBasis());
  // 수익성 확보 자가점검(원본 양식 5번) — 항목은 기준정보 > 마스터 관리 > 자가점검 항목(sq_self_checks, V38)에서 관리하고
  //   항목마다 고른 검사 규칙(SELF_RULES)으로 입력값을 판정한다. 화면에 체크칸을 두지 않는다(2026-12-14 사용자 요청)
  //   차단(BLOCK) 항목이 실패하면 확인 · 저장을 막고, 경고(WARN) 항목은 알리고 진행 여부를 묻는다
  const SELF_RULES = {
    REQUIRED: (c) => {
      const miss = [c.amount > 0 ? '' : '견적금액', totalMm > 0 ? '' : '견적공수', c.mm > 0 ? '' : '실투입공수',
        kindMissing() ? '인력 유형' : '', c.total > 0 ? '' : '투입원가'].filter(Boolean);
      return [!miss.length, miss.length ? `누락: ${miss.join(', ')}` : '견적금액 · 견적공수 · 실투입공수 · 인력 유형 · 투입원가 기재'];
    },
    EFFORT_REASON: (c) => (!needReason(c) ? [true, c.effort === 'NONE' ? '공수 미입력' : `견적공수 이내(잔여 ${mmText(-c.diff)} M/M)`]
      : lines(cost.reason).length ? [true, `${c.effort === 'OVER' ? '초과' : '동일'} 사유 기재`]
      : [false, `${c.effort === 'OVER' ? `견적공수 초과(+${mmText(c.diff)} M/M)` : '견적공수와 동일'} — 사유 미기재`]),
    COST_BASIS: (c) => {
      const noRate = c.rows.filter((r) => r.mm > 0 && !(r.rate > 0)).length;
      const noBasis = !lines(basisText()).length;
      return [!noRate && !noBasis, [noRate ? `원가단가 미입력 ${noRate}행` : '', noBasis ? '원가 산출 근거 없음' : ''].filter(Boolean).join(', ') || '원가단가 · 산출 근거 기재'];
    },
    PROFIT_POSITIVE: (c) => [c.profit >= 0, `예상 이익 ${man(c.profit)}`],
    MIN_MARGIN: (c, p) => {
      const m = c.laborRev > 0 ? (c.profit / c.laborRev) * 100 : 0;
      return [c.laborRev > 0 && m >= (Number(p) || 0), `인건비 대비 이익률 ${m.toFixed(1)}% (기준 ${Number(p) || 0}% 이상)`];
    },
  };
  // 기준정보를 못 읽으면(표가 없는 DB 등) 원본 양식의 3개 항목으로 검사한다
  const SELF_DEFAULT = [
    { title: '결재상신 필수 포함항목 기재 완료', rule_key: 'REQUIRED', level: 'BLOCK' },
    { title: '공수 관리 원칙 준수 (동일·초과 시 사유 명시)', rule_key: 'EFFORT_REASON', level: 'BLOCK' },
    { title: '원가 내역 및 산출 근거 타당성 검증', rule_key: 'COST_BASIS', level: 'BLOCK' },
  ];
  let selfItems = SELF_DEFAULT;
  try {
    const rows = ((await api.masterList('self_checks')).rows || []).filter((r) => Number(r.active) && SELF_RULES[r.rule_key]);
    if (rows.length) selfItems = rows;
  } catch { /* 기본 항목으로 */ }
  // → [{ title, ok, level, detail }]
  function checks(c = costCalc()) {
    return selfItems.map((it) => {
      const [ok, detail] = SELF_RULES[it.rule_key](c, it.param);
      return { title: it.title, ok, level: it.level === 'WARN' ? 'WARN' : 'BLOCK', detail };
    });
  }
  function verdict(c = costCalc()) {
    const res = checks(c);
    const bad = res.filter((x) => !x.ok && x.level === 'BLOCK').map((x) => x.title);
    if (bad.length) return [`반려 위험 / 보완 필요 (${bad.join(' · ')})`, 'bad'];
    const warn = res.filter((x) => !x.ok).map((x) => x.title);
    if (warn.length) return [`조건부 상신 (확인 필요: ${warn.join(' · ')})`, 'warn'];
    if (c.effort === 'OVER') return ['조건부 예외 상신 (공수 초과 사유 명시)', 'warn'];
    if (c.effort === 'EQUAL') return ['결재 적합 (공수 동일 사유 명시 완료)', 'ok'];
    return ['결재 적합 (수익성 및 산출근거 충족)', 'ok'];
  }
  // 결재 상신용 보고내역 = 인장시스템 상세설명 — 원본 양식('견적서 상신 결재상세내역 보고')과 같은 제목 · 순서 · 문구(2026-12-14 사용자 요청)
  function detailTemplate() {
    const c = costCalc();
    const tk = isTurnkey() ? ' / 턴키 수행' : '';
    const author = tag('영업담당') || q.created_by_name || '(미입력)';
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const summary = monthlyType ? [
      `- 초기 총 견적금액: ${man(c.amount)} (셋업비 + 솔루션 비용)`,
      `- 솔루션 비용: ${man(c.solution)}`,
      `- 셋업비 (초기 인건비 비용): ${man(c.laborRev)} (초기 총 견적금액 − 솔루션 비용)`,
      `- 월 사용료: 월 ${man(q.monthly_total)}`,
      `- 총 투입원가: ${man(c.total)}`,
      `- 예상 이익 (셋업 기준): ${man(c.profit)} (셋업비 − 총 투입원가)`,
      `- 이익률: 초기 견적금액 대비 ${pct1(c.profit, c.amount)} / 셋업비 대비 ${pct1(c.profit, c.laborRev)}`,
    ] : [
      `- 총 견적금액: ${man(c.amount)}`,
      `- 솔루션 비용: ${man(c.solution)}`,
      `- 인건비 비용: ${man(c.laborRev)} (총 견적금액 − 솔루션 비용)`,
      `- 총 투입원가: ${man(c.total)}`,
      `- 예상 이익: ${man(c.profit)} (인건비 비용 − 총 투입원가)`,
      `- 이익률: 총 견적금액 대비 ${pct1(c.profit, c.amount)} / 인건비 대비 ${pct1(c.profit, c.laborRev)}`,
    ];
    // 4번 — 원본처럼 내부 · 외주 · 파트너사를 모두 적는다(유형별 합계, 단가가 다른 행이 섞이면 평균 단가)
    const kindLine = ([k, name]) => {
      const rs = c.rows.filter((r) => r.kind === k || (k === 'PT' && r.kind === 'TK'));
      const mm = rs.reduce((a, r) => a + (Number(r.mm) || 0), 0), sum = rs.reduce((a, r) => a + r.cost, 0);
      const rate = mm > 0 ? sum / mm : (rs[0] ? rs[0].rate : KIND_RATE[k]);
      return `- ${name}${k === 'PT' && rs.some((r) => r.kind === 'TK') ? ' (턴키 반영)' : ''}: ${mmText(mm)} M/M (1 M/M 단가 ${manRate(rate)} → 원가 ${man(sum)})`;
    };
    const secs = [
      ['1. 기본 정보', [
        `- 구분: ${labels.dep} / ${labels.dev} / ${labels.sol}${tk}`,
        `- 비용 유형 및 공수 기준: ${monthlyType ? '월 사용료형' : '일반 구축형'} / M/M 기준`,
        `- 프로젝트/견적 건명: ${purpose || `${customer} 견적`}`,
        `- 기안/담당자: ${author} (작성일: ${today})`]],
      ['2. 특이사항', (lines(cost.notes).length ? lines(cost.notes) : ['특이사항 없음']).map((t) => `- ${t}`)],
      ['3. 견적 및 손익 요약 (부가세 별도)', summary],
      [`4. ${monthlyType ? '셋업(초기 구축) ' : ''}공수 및 인력 투입 내역 (M/M 기준)`, [
        `- 견적공수: ${mmText(totalMm)} M/M / 총 실투입공수: ${mmText(c.mm)} M/M / 총 투입원가: ${man(c.total)}`,
        ...KINDS.map(kindLine),
        ...(c.rows.some((r) => !r.kind && r.mm > 0) ? [`- 유형 미선택: ${mmText(c.rows.filter((r) => !r.kind).reduce((a, r) => a + r.mm, 0))} M/M (인력 유형 선택 필요)`] : [])]],
    ];
    if (needReason(c) || lines(cost.reason).length) {
      const t = c.effort === 'OVER' ? `5. 공수 초과 예외 사유 (+${mmText(c.diff)} M/M)`
        : c.effort === 'EQUAL' ? `5. 공수 동일 사유 (견적·실투입 ${mmText(c.mm)} M/M 동일)` : '5. 공수 관련 사유';
      secs.push([t, lines(cost.reason).length ? lines(cost.reason).map((x) => (/^[-•]/.test(x) ? x : `- ${x}`)) : ['- 미기재 (사유 입력 필요)']]);
    }
    secs.push([`${secs.length + 1}. 검토 및 산출 근거`, [`- 자가점검 판정: ${verdict(c)[0]}`, ...lines(basisText()).map((x) => (/^[-•]/.test(x) ? x : `- ${x}`))]]);
    return `<p style="margin:0 0 14px 0;"><strong>[견적서 상신 결재상세내역 보고]</strong></p>`
      + secs.map(([t, items], i) => `<div style="margin-bottom:${i === secs.length - 1 ? 0 : 14}px;"><div><strong>${esc(t)}</strong></div>${items.map((x) => `<div>${esc(x)}</div>`).join('')}</div>`).join('');
  }
  const data = {
    // 견적용도에 고객사명이 이미 들어 있으면 한 번만
    title: `${purpose && customer && purpose.includes(customer) ? purpose : `${customer} ${purpose || '견적서'}`} 날인`.trim(),
    detail: detailTemplate(),
    sealKind: '사용인감', medium: '전자', use: '견적서', submitTo: customer,
    note: `<p>세포아 견적 시스템 ${q.quote_no} 에서 연계</p>`, // 비고도 에디터(HTML)
    docKind: '사용인감', docSeal: '사용인감', docName: fileName, docCount: 1,
  };
  // [상세설명] 팝업에서 저장한 내용이 있으면 그것을 쓴다(2026-11-20 사용자 요청). 없으면 위에서 만든 처음 값
  //   상세설명과 함께 인감 · 전자/실물 · 투입형태 · 공수도 저장해 둔다(2026-11-20 사용자 요청)
  try {
    const saved = await api.sealDetail(q.id);
    // 예전 양식(2026-12-10 전)으로 저장된 상세설명은 쓰지 않고 새 양식으로 다시 만든다(2026-12-14 — 원본 양식과 같게)
    if (saved.detail && saved.detail.includes('[견적서 상신 결재상세내역 보고]')) data.detail = saved.detail;
    if (saved.sealKind) data.sealKind = data.docKind = saved.sealKind;
    if (saved.docSeal) data.docSeal = saved.docSeal;
    if (saved.medium) data.medium = saved.medium;
    loadCost(saved.cost);
    if (data.detail !== saved.detail) data.detail = detailTemplate(); // 저장 값(원가)으로 보고내역을 다시 만든다
  } catch { /* 저장한 것 없이 */ }
  if (opts.direct) {
    try {
      openSeal((await api.sealRequest(q.id, data)).link, opts.win);
    } catch (err) {
      if (opts.win) opts.win.close();
      toast(err.message, 'err');
    }
    return;
  }
  // 고르는 칸은 목록에서 고르거나 직접 친다(datalist)
  // 인장시스템 날인요청 인터페이스가 받는 값만(2026-11-18 — 서버 SealController 가 코드로 바꾼다)
  const LISTS = { 'seal-kinds': ['사용인감', '법인인감'], 'seal-names': ['사용인감', '법인인감', '직인'],
    'seal-uses': ['견적서', '계약서', '입찰서류', '신청서', '서약서', '작업계획서', '품의서', '준공서류', '사용인감계', '통장발행 및 출금', '은행거래 관련 서류', '기타'] };
  const lists = Object.entries(LISTS).map(([id, vs]) => h('datalist', { id: 'q2-' + id }, ...vs.map((v) => h('option', { value: v }))));
  const ed = (key, extra = {}) => h('input', { class: 'ss-input', value: data[key] ?? '', style: 'width:100%', ...extra,
    oninput: (e) => { data[key] = e.target.value; } });
  // 화면 구성(2026-11-03 사용자 요청 — 가독성): 위 고정 줄(제목 · 닫기 · 전송) → 1 신청 정보(라벨 | 값 표) → 2 상세설명 → 3 날인대상서류 → 4 비고
  const sec = (no, title, ...body) => h('section', { class: 'q2-sec' },
    h('h3', { class: 'q2-sec__h' }, h('span', { class: 'q2-sec__no' }, String(no)), title), ...body);
  const th = (label, req) => h('th', {}, label, req ? h('span', { class: 'q2-req' }, ' *') : null);
  const td = (ctrl, span) => h('td', span ? { colspan: span } : {}, ctrl);
  // 서식 있는 글 에디터(굵게 · 목록 등) — 상세설명 · 비고(2026-11-03 사용자 요청: 비고도 에디터로). 브라우저 기본 편집(contenteditable)
  // key — data 의 칸(HTML 로 담는다) · minH — 처음 높이(px)
  const editor = (key, minH) => {
    const area = h('div', { class: 'q2-editor__area', contenteditable: 'true', html: data[key], style: minH ? `min-height:${minH}px` : null,
      oninput: () => { data[key] = area.innerHTML; } });
    const tool = (label, cmd, title, style = '') => h('button', { type: 'button', class: 'q2-editor__btn', title, style,
      onmousedown: (e) => { e.preventDefault(); area.focus(); document.execCommand(cmd); data[key] = area.innerHTML; } }, label);
    return h('div', { class: 'q2-editor' },
      h('div', { class: 'q2-editor__bar' },
        tool('B', 'bold', '굵게', 'font-weight:700'), tool('I', 'italic', '기울임', 'font-style:italic'), tool('U', 'underline', '밑줄', 'text-decoration:underline'),
        h('span', { class: 'q2-editor__sep' }),
        tool('• 목록', 'insertUnorderedList', '글머리 목록'), tool('1. 목록', 'insertOrderedList', '번호 목록')),
      area);
  };
  const detail = editor('detail');
  const repaintDetail = () => {
    data.detail = detailTemplate();
    detail.querySelector('.q2-editor__area').innerHTML = data.detail;
  };
  // 원가 산정 칸(2026-12-10) — 견적에 있는 값(견적금액 · 솔루션 · 공수)은 한 줄로 보이기만 하고, 원가단가 · 실투입공수만 받는다.
  //   바꾸면 투입원가 · 예상 이익 · 보고내역이 바로 다시 계산된다
  const numIn = (value, onInput, label, digits) => {
    const show = (v) => (digits ? mmText(v) : won(v));
    const el = h('input', { class: 'ss-cellinput', style: 'text-align:right', value: show(value), inputMode: 'decimal', 'aria-label': label,
      oninput: () => { const v = Number(String(el.value).replace(/[^\d.]/g, '')); onInput(Number.isFinite(v) && v >= 0 ? v : 0); },
      onblur: () => { el.value = show(Number(String(el.value).replace(/[^\d.]/g, '')) || 0); } });
    return el;
  };
  const sumCells = { mm: h('td', { class: 'num' }), cost: h('td', { class: 'num' }) };
  const resBox = h('div', { class: 'q2-dt__res' });
  const reasonIn = h('textarea', { class: 'ss-input', rows: 1, style: 'width:100%;min-height:28px;resize:vertical', placeholder: '공수 초과 · 동일 사유 (보고내역 5번에 들어갑니다)',
    oninput: (e) => { cost.reason = e.target.value; changed(false); },
    onblur: () => paintCost() }); // 다 지우고 칸을 벗어나면(공수가 견적공수 이내일 때) 칸을 닫는다 — 입력 중에는 닫지 않는다
  reasonIn.value = cost.reason;
  const reasonLabel = h('div', { class: 'q2-dt__reason-h' });
  const reasonBox = h('div', { class: 'q2-dt__reason' }, reasonLabel, reasonIn);
  const notesIn = h('textarea', { class: 'ss-input', rows: 3, style: 'width:100%', placeholder: '일정, 계약 조건, 할인 사유, 주요 이슈 등 — 없으면 비워 둡니다 (보고내역 2번)',
    oninput: (e) => { cost.notes = e.target.value; repaintDetail(); } });
  notesIn.value = cost.notes;
  // 수익성 확보 자가점검 · 원가 산출 근거(원본 양식 5번, 2026-12-14 사용자 요청)
  const basisTag = h('span', { class: 'q2-dt__tag' });
  const basisIn = h('textarea', { class: 'ss-input', rows: 3, style: 'width:100%;font-size:12px',
    oninput: (e) => { cost.basis = e.target.value; cost.basisManual = true; changed(false); } });
  const basisRedo = h('button', { type: 'button', class: 'ss-btn ss-btn--default', style: 'height:24px;font-size:12px',
    onclick: () => { cost.basisManual = false; changed(); } }, '자동 다시작성');
  const profitPanel = h('div', { class: 'q2-dt__profit' },
    h('div', { class: 'q2-dt__ph' }, h('span', {}, '원가 산출 근거 ', basisTag), basisRedo), basisIn);
  function paintCost() {
    const c = costCalc();
    c.rows.forEach((r, i) => { const cell = costBody.children[i] && costBody.children[i].querySelector('.q2-dt__rowcost'); if (cell) cell.textContent = won(r.cost); });
    sumCells.mm.textContent = mmText(c.mm);
    sumCells.cost.textContent = won(c.total);
    const cls = c.profit < 0 ? 'neg' : 'pos';
    const badge = c.effort === 'OVER' ? 'bad' : c.effort === 'EQUAL' ? 'warn' : 'ok';
    resBox.replaceChildren(
      h('span', {}, '예상 이익 ', h('b', { class: cls }, won(c.profit))),
      h('span', {}, '이익률 ', h('b', { class: cls }, pct(c.profit, c.laborRev)), h('i', {}, ' 인건비 대비'), ' · ', h('b', {}, pct(c.profit, c.amount)), h('i', {}, ' 견적금액 대비')),
      h('span', { class: `q2-dt__badge q2-dt__badge--${badge}` }, effortText(c)));
    // 사유를 적어 둔 채 공수를 줄여도 칸은 보인다 — 보고내역에 남는 사유를 고치거나 지울 수 있게
    reasonBox.style.display = needReason(c) || lines(cost.reason).length ? '' : 'none';
    reasonLabel.textContent = c.effort === 'OVER' ? `견적공수 초과 (+${mmText(c.diff)} M/M) — 사유를 적어야 저장됩니다`
      : c.effort === 'EQUAL' ? '실투입공수가 견적공수와 같습니다 — 사유를 적어야 저장됩니다'
      : '공수 관련 사유 — 견적공수 이내라 필수는 아닙니다. 고치거나 지울 수 있습니다(지우면 보고내역에서 빠집니다)';
    if (!cost.basisManual) basisIn.value = autoBasis(c);
    basisTag.textContent = cost.basisManual ? '수동 편집됨' : '자동 작성됨';
    basisTag.className = `q2-dt__tag${cost.basisManual ? ' q2-dt__tag--manual' : ''}`;
    // [자동 다시작성]은 직접 고친 뒤에만 쓸모가 있다 — 자동 작성 중에는 숨긴다(값이 바뀌면 이미 저절로 다시 쓴다)
    basisRedo.style.display = cost.basisManual ? '' : 'none';
  }
  basisIn.value = basisText();
  // repaintRows — 행을 더하거나 지울 때만 표를 다시 그린다(입력 중인 칸이 사라지지 않게)
  let onEdit = null; // 결재요청 확인 창 — 고치면 확인을 푼다(행 추가 · 삭제처럼 입력 이벤트가 없는 변경도)
  const changed = (rows = false) => { if (rows) paintRows(); paintCost(); repaintDetail(); if (onEdit) onEdit(); };
  const c0 = costCalc();
  const ctx = h('div', { class: 'q2-dt__ctx' }, '견적에서 가져옴',
    ...[['견적금액', `${won(c0.amount)}`], ['솔루션', won(c0.solution)], ['인건비', won(c0.laborRev)], ['견적공수', `${mmText(totalMm)} M/M`],
      ...(Number(q.monthly_total) ? [['월 사용료', won(q.monthly_total)]] : [])]
      .map(([k, v]) => h('span', {}, k, ' ', h('b', {}, v))));
  const costBody = h('tbody', {});
  function paintRows() {
    costBody.replaceChildren(...cost.lines.map((l, idx) => {
      const rateEl = numIn(l.rate, (v) => { l.rate = v; changed(); }, '원가단가');
      const kindSel = h('select', { class: 'ss-cellinput', 'aria-label': '인력 유형', style: l.kind ? '' : 'color:var(--ss-red, #FF5252)',
        onchange: (e) => {
          l.kind = e.target.value; kindSel.style.color = '';
          l.rate = KIND_RATE[l.kind] || 0; rateEl.value = won(l.rate); // 유형을 고르면 그 유형의 기준 원가단가
          changed();
        } },
        ...(l.kind ? [] : [h('option', { value: '', selected: true, disabled: true }, '선택')]),
        ...PICK.map(([k, n, r]) => h('option', { value: k, selected: l.kind === k }, n)));
      return h('tr', {},
        h('td', { class: 'ss-cell--input' }, kindSel),
        h('td', { class: 'ss-cell--input' }, rateEl),
        h('td', { class: 'ss-cell--input' }, numIn(l.mm, (v) => { l.mm = v; changed(); }, '실투입공수', true)),
        h('td', { class: 'num q2-dt__rowcost' }),
        h('td', { style: 'text-align:center' }, h('button', { type: 'button', class: 'q2-dt__del', title: '행 삭제', 'aria-label': '행 삭제',
          disabled: cost.lines.length < 2, onclick: () => { cost.lines.splice(idx, 1); changed(true); } }, '×')));
    }));
  }
  paintRows();
  const addRow = h('button', { type: 'button', class: 'ss-btn ss-btn--default', style: 'height:24px;font-size:12px',
    onclick: () => { cost.lines.push({ kind: '', rate: 0, mm: 0 }); changed(true); costBody.lastChild?.querySelector('select')?.focus(); } }, '+ 행 추가');
  const costGrid = h('table', { class: 'ss-grid ss-grid--sized', style: 'width:100%' },
    h('colgroup', {}, h('col', { style: 'width:170px' }), h('col', { style: 'width:130px' }), h('col', { style: 'width:110px' }), h('col', {}), h('col', { style: 'width:36px' })),
    h('thead', {}, h('tr', {}, ...['인력 유형', '원가단가 (1 M/M)', '실투입공수 (M/M)', '투입원가 (원)', ''].map((t) => h('th', {}, t)))),
    costBody,
    h('tfoot', {}, h('tr', {}, h('td', {}, '합계'), h('td', {}), sumCells.mm, sumCells.cost, h('td', {}))));
  paintCost();
  const costPanel = h('div', { class: 'q2-dt__cost' }, ctx,
    h('div', { class: 'q2-dt__ph', style: 'margin-top:8px;justify-content:flex-end' }, addRow),
    h('div', { class: 'ss-gridwrap', style: 'margin-top:4px' }, costGrid), resBox, reasonBox);
  const reasonMissing = () => needReason(costCalc()) && !lines(cost.reason).length;
  // 저장 · 연결 전 검사 — 인력 유형을 고르지 않은 행 · 공수 사유 누락
  //   경고창([확인])이 커서를 가져가므로 경고창을 닫은 뒤에 고칠 칸으로 커서를 옮긴다. 막혔으면 true
  //   자가점검 항목(기준정보)으로 검사한다 — 차단 항목 실패면 막고, 경고 항목만 실패면 진행 여부를 묻는다
  const costBlocked = async () => {
    const res = checks();
    const bad = res.filter((x) => !x.ok && x.level === 'BLOCK');
    if (bad.length) {
      await toast(`수익성 확보 자가점검을 통과하지 못했습니다.\n${bad.map((x) => `- ${x.title}: ${x.detail}`).join('\n')}`, 'err');
      const el = kindMissing() ? costBody.children[cost.lines.findIndex((l) => !l.kind)]?.querySelector('select')
        : reasonMissing() ? reasonIn : null;
      el?.focus();
      return true;
    }
    const warn = res.filter((x) => !x.ok);
    if (warn.length && !(await confirmModal({ title: '자가점검 경고', okLabel: '그래도 진행',
      message: `확인이 필요한 항목이 있습니다.\n${warn.map((x) => `- ${x.title}: ${x.detail}`).join('\n')}\n\n그래도 진행할까요?` }))) return true;
    return false;
  };
  // [AI점검](2026-12-14 사용자 요청) — 자가점검 항목별 판정을 보여 주고, AI 엔진이 보고내역을 읽고 쓴 검토 의견을 덧붙인다
  const plainReport = () => {
    const d = document.createElement('div');
    d.innerHTML = String(data.detail || '').replace(/<\/(div|p)>/gi, '</$1>\n').replace(/<br\s*\/?>/gi, '\n');
    return d.textContent.split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
  };
  const aiBtn = h('button', { type: 'button', class: 'ss-btn ss-btn--default', title: '자가점검 판정과 AI 검토 의견 보기', onclick: () => {
    const res = checks();
    const [vt, vk] = verdict();
    const opinion = h('div', { class: 'q2-ai__opinion' }, h('span', { class: 'q2-ai__wait' }, 'AI 엔진이 보고내역을 검토하고 있습니다…'));
    let am = null;
    const closeAi = () => { am?.close(); document.removeEventListener('keydown', onAiKey, true); };
    const onAiKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-alert')) { e.stopPropagation(); closeAi(); } };
    document.addEventListener('keydown', onAiKey, true);
    am = openModal({ title: 'AI점검 — 수익성 확보 자가점검', footer: [h('button', { class: 'btn btn-primary', onclick: closeAi }, '닫기')], body: h('div', { class: 'q2-ai' },
      h('div', { class: 'q2-ai__head' }, '판정 ', h('span', { class: `q2-dt__badge q2-dt__badge--${vk}` }, vt)),
      h('table', { class: 'ss-grid', style: 'width:100%' },
        h('colgroup', {}, h('col', { style: 'width:64px' }), h('col', {}), h('col', { style: 'width:52px' })),
        h('thead', {}, h('tr', {}, ...['결과', '항목 · 판정 근거', '처리'].map((t) => h('th', {}, t)))),
        h('tbody', {}, ...res.map((x) => h('tr', {},
          h('td', { style: 'text-align:center' }, h('span', { class: `q2-dt__chip q2-dt__chip--${x.ok ? 'ok' : x.level === 'WARN' ? 'warn' : 'bad'}` },
            x.ok ? '✓ 통과' : x.level === 'WARN' ? '! 경고' : '✕ 실패')),
          h('td', {}, h('div', { style: 'font-weight:600' }, x.title), h('div', { class: 'q2-ai__detail' }, x.detail)),
          h('td', { style: 'text-align:center' }, x.level === 'WARN' ? '경고' : '차단'))))),
      h('div', { class: 'q2-ai__h' }, 'AI 검토 의견'), opinion) });
    api.sealAiReview(q.id, { report: plainReport(), checks: res })
      .then((r) => opinion.replaceChildren(
        ...lines(r.opinion).map((t) => h('div', {}, t)),
        ...(r.stub ? [h('div', { class: 'q2-ai__detail' }, '※ AI 엔진이 시험(stub) 모드라 실제 의견이 아닙니다.')] : [])))
      .catch((err) => opinion.replaceChildren(h('span', { class: 'q2-ai__err' }, `AI 의견을 받지 못했습니다 — ${err.message}`)));
  } }, 'AI점검');
  // 결재요청 전 AI 검증(2026-12-16 사용자 요청 — 강제) — 기준정보 'AI 검증 항목'의 사용 중 항목 · 프롬프트로 보고내역을 검증한다.
  //   차단 항목이 부적합이거나 판정을 못 받으면(AI 엔진 오류 포함) 막는다. 경고만 부적합이면 진행 여부를 묻는다. 모두 적합이면 바로 통과.
  //   통과면 true. 결과 창을 닫거나(× · 바깥 · Esc) 막히면 false
  const aiVerifyGate = () => new Promise((resolve) => {
    let done = false;
    let am = null;
    const watch = new MutationObserver(() => { if (am && !am.back.isConnected) finish(false); });
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-alert')) { e.stopPropagation(); finish(false); } };
    function finish(v) {
      if (done) return;
      done = true;
      watch.disconnect();
      document.removeEventListener('keydown', onKey, true);
      am?.close();
      resolve(v);
    }
    const box = h('div', { class: 'q2-ai' }, h('span', { class: 'q2-ai__wait' }, 'AI 엔진이 결재요청 전 검증을 하고 있습니다…'));
    const goBtn = h('button', { class: 'btn btn-primary', style: 'display:none', onclick: () => finish(true) }, '그래도 진행');
    am = openModal({ title: '결재요청 전 AI 검증', body: box, footer: [h('button', { class: 'btn', onclick: () => finish(false) }, '닫기'), goBtn] });
    watch.observe(document.body, { childList: true });
    document.addEventListener('keydown', onKey, true);
    api.sealAiVerify(q.id, { report: plainReport(), checks: checks() }).then((r) => {
      if (done) return;
      const rs = r.results || [];
      const bad = rs.filter((x) => !x.ok && x.level !== 'WARN');
      const warn = rs.filter((x) => !x.ok && x.level === 'WARN');
      if (!bad.length && !warn.length) { finish(true); return; }
      const [gt, gk] = bad.length ? ['결재요청을 할 수 없습니다 — 차단 항목을 고친 뒤 다시 [확인 완료]를 눌러 주세요.', 'bad']
        : ['경고 항목이 있습니다. 확인 후 진행할 수 있습니다.', 'warn'];
      box.replaceChildren(
        h('table', { class: 'ss-grid q2-aiv', style: 'width:100%' },
          h('colgroup', {}, h('col', { style: 'width:72px' }), h('col', {}), h('col', { style: 'width:52px' })),
          h('thead', {}, h('tr', {}, ...['결과', '검증 항목 · 사유', '처리'].map((t) => h('th', {}, t)))),
          h('tbody', {}, ...rs.map((x) => h('tr', {},
            h('td', { style: 'text-align:center' }, h('span', { class: `q2-dt__chip q2-dt__chip--${x.ok ? 'ok' : x.level === 'WARN' ? 'warn' : 'bad'}` },
              x.ok ? '✓ 적합' : x.judged === false ? '? 판정 불가' : '✕ 부적합')),
            h('td', {}, h('div', { style: 'font-weight:600' }, x.title), h('div', { class: 'q2-ai__detail', style: 'line-height:1.5' }, x.reason || '')),
            h('td', { style: 'text-align:center' }, x.level === 'WARN' ? '경고' : '차단'))))),
        h('div', { class: `q2-aiv__gate q2-aiv__gate--${gk}` }, gt),
        ...(r.stub ? [h('div', { class: 'q2-ai__detail' }, '※ AI 엔진이 시험(stub) 모드라 실제 판정이 아닙니다.')] : []));
      if (!bad.length) goBtn.style.display = '';
    }).catch((err) => {
      if (done) return;
      box.replaceChildren(h('div', { class: 'q2-ai__err' }, `AI 검증을 하지 못했습니다 — ${err.message}`),
        h('div', { class: 'q2-aiv__gate q2-aiv__gate--bad' }, '결재요청 전 AI 검증은 건너뛸 수 없습니다. AI 엔진이 정상일 때 다시 [확인 완료]를 눌러 주세요.'));
    });
  });
  // [상세설명] 버튼(2026-11-20 사용자 요청) — 예전 날인 신청 창의 상세설명만 띄워 고치고 저장한다. 저장한 내용은 [결재요청] 때 그대로 보낸다
  if (opts.detailOnly) {
    let dm;
    const saveBtn = h('button', { class: 'ss-btn ss-btn--save', onclick: async () => {
      // 실투입공수가 견적공수와 같거나 넘으면 사유가 있어야 저장한다(참고 양식: 사유 필수)
      if (await costBlocked()) return;
      saveBtn.disabled = true;
      try {
        await api.saveSealDetail(q.id, { detail: data.detail, sealKind: data.sealKind, docSeal: data.docSeal, medium: data.medium,
          cost: costOut() });
        dm.close();
        toast('저장했습니다.', 'ok');
      } catch (err) { toast(err.message, 'err'); } finally { saveBtn.disabled = false; }
    } }, '저장');
    // [결재요청](opts.confirm, 2026-12-14 사용자 요청) — 같은 창을 띄워 상세내용을 확인하게 하고, 버튼을 누르면
    //   상세내용을 저장한 뒤 인장시스템에 날인요청을 보내고 신청 화면(연결창)을 연다. 창은 누르는 순간 열어 둔다(팝업 차단)
    // [확인 완료] · [인장시스템 연결] 따로(2026-12-14 사용자 요청) — 확인 완료가 상세내용을 검사 · 저장하고, 그 뒤에야 연결이 켜진다.
    //   확인한 뒤 내용을 고치면 다시 확인해야 한다. 연결 창은 누르는 순간 열어 둔다(응답 뒤에 열면 팝업 차단)
    let confirmed = false;
    const setConfirmed = (v) => {
      confirmed = v;
      connectBtn.disabled = !v;
      connectBtn.title = v ? '' : '먼저 [확인 완료]를 눌러 주세요.';
      confirmBtn.textContent = v ? '확인됨 ✓' : '확인 완료';
      confirmBtn.className = `ss-btn ${v ? 'ss-btn--default' : 'ss-btn--save'}`;
    };
    const confirmBtn = h('button', { class: 'ss-btn ss-btn--save', onclick: async () => {
      if (confirmed) return;
      if (await costBlocked()) return;
      confirmBtn.disabled = true;
      // 자가점검(로직)을 통과하면 AI 검증(강제) — 막히면 확인되지 않는다
      if (!(await aiVerifyGate())) { confirmBtn.disabled = false; return; }
      try {
        await api.saveSealDetail(q.id, { detail: data.detail, sealKind: data.sealKind, docSeal: data.docSeal, medium: data.medium,
          cost: costOut() });
        setConfirmed(true);
        toast('상세내용을 저장했습니다. [인장시스템 연결]을 눌러 주세요.', 'ok');
      } catch (err) { toast(err.message, 'err'); } finally { confirmBtn.disabled = false; }
    } }, '확인 완료');
    const connectBtn = h('button', { class: 'ss-btn ss-btn--save', disabled: true, title: '먼저 [확인 완료]를 눌러 주세요.', onclick: async () => {
      if (!confirmed) return;
      const win = openSealWindow();
      connectBtn.disabled = true; connectBtn.textContent = '연결 중…';
      try {
        openSeal((await api.sealRequest(q.id, data)).link, win);
        dm.close();
      } catch (err) {
        if (win) win.close();
        toast(err.message, 'err');
        connectBtn.disabled = false; connectBtn.textContent = '인장시스템 연결';
      }
    } }, '인장시스템 연결');
    const dtop = h('div', { class: 'q2-seal__top' },
      h('div', { class: 'q2-seal__title' }, opts.confirm ? '결재요청 — 상세내용 확인' : '상세설명', h('span', { class: 'q2-seal__no' }, `${q.quote_no}${rev}`)),
      h('div', { style: 'display:flex;gap:4px;align-items:center' },
        aiBtn, h('button', { class: 'ss-btn ss-btn--default', onclick: () => dm.close() }, opts.confirm ? '취소' : '닫기'),
        ...(opts.confirm ? [confirmBtn, connectBtn] : [saveBtn])));
    // 날인 정보 — 결재요청 때 인장시스템에 넘기는 고르는 값(예전 날인 신청 창의 인감/증명 구분 · 인감명 · 전자/실물)
    const pick = (key, values, label, also) => h('select', { class: 'ss-select', style: 'width:100%', 'aria-label': label,
      onchange: (e) => { data[key] = e.target.value; if (also) data[also] = e.target.value; } },
      ...values.map((v) => h('option', { value: v, selected: v === data[key] }, v)));
    const dsec = (no, title, ...body) => h('section', { class: 'q2-sec' },
      h('h3', { class: 'q2-sec__h' }, h('span', { class: 'q2-sec__no' }, String(no)), title), ...body);
    const dth = (label) => h('th', {}, label, h('span', { class: 'q2-req' }, ' *'));
    const sealInfo = h('table', { class: 'q2-form' },
      h('colgroup', {}, h('col', { style: 'width:112px' }), h('col', {}), h('col', { style: 'width:72px' }), h('col', {}), h('col', { style: 'width:112px' }), h('col', {})), // 좁은 왼쪽 단에서도 고르는 값이 보이게(2026-12-10)
      h('tbody', {}, h('tr', {},
        dth('인감/증명 구분'), h('td', {}, pick('sealKind', ['사용인감', '법인인감'], '인감/증명 구분', 'docKind')),
        dth('인감명'), h('td', {}, pick('docSeal', ['사용인감', '법인인감', '직인'], '인감명')),
        dth('전자/실물 구분'), h('td', {}, pick('medium', ['전자', '실물'], '전자/실물 구분')))));
    // 두 단(2026-12-10 사용자 요청 — 복잡하지 않게, 견적에 있는 정보는 다시 받지 않는다):
    //   왼쪽 1 날인 정보(그대로) · 2 원가 산정 · 3 특이사항 / 오른쪽 결재 상신용 보고내역(= 인장시스템 상세설명)
    const redo = h('button', { type: 'button', class: 'ss-btn ss-btn--default', style: 'height:26px;font-size:12px', title: '왼쪽 값으로 다시 만든다', onclick: repaintDetail }, '다시 작성');
    const report = h('section', { class: 'q2-dt__right' },
      h('div', { class: 'q2-dt__rh' }, h('h3', { class: 'q2-sec__h', style: 'margin:0' }, '결재 상신용 보고내역', h('span', { class: 'q2-dt__sub' }, '인장시스템 상세설명으로 넘어갑니다')), redo),
      detail,
      h('div', { class: 'q2-dt__hint' }, '왼쪽 값을 바꾸면 바로 다시 작성됩니다. 여기서 직접 고친 내용은 왼쪽 값을 바꾸면 다시 쓰이니, 덧붙일 말은 특이사항 · 원가 산출 근거에 적어 주세요.'));
    const body = h('div', { class: 'q2-dt' },
      h('div', { class: 'q2-dt__left' }, dsec(1, '날인 정보', sealInfo), dsec(2, '원가 산정', costPanel), dsec(3, '특이사항', notesIn), dsec(4, '원가 산출 근거', profitPanel)),
      report);
    dm = openModal({ title: '', body: h('div', { class: 'q2-seal' }, dtop, body) });
    // 확인한 뒤 본문(날인 정보 · 원가 · 특이사항 · 보고내역)을 고치면 확인을 풀고 연결을 끈다
    if (opts.confirm) {
      onEdit = () => { if (confirmed) setConfirmed(false); };
      for (const ev of ['input', 'change']) body.addEventListener(ev, onEdit);
    }
    const dbox = dm.back.querySelector('.modal');
    dbox.classList.add('q2-seal-modal');
    dbox.querySelector('.modal-head')?.remove();
    return;
  }
  const medium = h('select', { class: 'ss-select', style: 'width:100%', onchange: (e) => { data.medium = e.target.value; } },
    ...['전자', '실물'].map((v) => h('option', { value: v, selected: v === data.medium }, v)));
  const cellIn = (key, extra = {}) => h('input', { class: 'ss-cellinput', value: data[key] ?? '', ...extra, oninput: (e) => { data[key] = e.target.value; } });
  // 날인서류 — 내려받지 않고 견적서를 큰 미리보기 창으로 연다(2026-11-02 · 11-03 사용자 요청). 이 창 위에 겹쳐 열린다
  const docLink = h('button', { type: 'button', class: 'q2-doclink', title: '이 견적서 미리보기',
    onclick: () => viewQuote(q, { large: true }) }, '견적서');
  const docs = h('table', { class: 'ss-grid ss-grid--sized', style: 'width:100%' },
    h('colgroup', {}, ...[110, 100, 0, 80, 90, 100, 80].map((w) => h('col', { style: w ? `width:${w}px` : '' }))),
    h('thead', {}, h('tr', {}, ...['인감구분 *', '인감명 *', '서류명 *', '날인횟수', '날인서류', '실물 날인서류', '기타파일'].map((t) => h('th', {}, t)))),
    h('tbody', {}, h('tr', {},
      h('td', { class: 'ss-cell--input' }, cellIn('docKind', { list: 'q2-seal-kinds', style: 'text-align:center' })),
      h('td', { class: 'ss-cell--input' }, cellIn('docSeal', { list: 'q2-seal-names', style: 'text-align:center' })),
      h('td', { class: 'ss-cell--input' }, cellIn('docName', { style: 'text-align:left' })),
      h('td', { class: 'ss-cell--input' }, cellIn('docCount', { inputMode: 'numeric', style: 'text-align:right' })),
      h('td', {}, docLink), h('td', {}, '-'), h('td', {}, '-'))));
  const sizeText = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const attachGrid = h('table', { class: 'ss-grid ss-grid--sized', style: 'width:100%' },
    h('colgroup', {}, h('col', {}), h('col', { style: 'width:90px' }), h('col', { style: 'width:100px' }), h('col', { style: 'width:140px' })),
    h('thead', {}, h('tr', {}, ...['파일명', '크기', '올린 사람', '올린 날'].map((t) => h('th', {}, t)))),
    h('tbody', {}, ...attach.map((f) => h('tr', {},
      h('td', { style: 'text-align:left' }, h('a', { href: api.quoteFileUrl(q.id, f.id), 'data-keep': '', style: 'color:var(--ss-link);font-weight:600' }, f.file_name)),
      h('td', { class: 'num' }, sizeText(Number(f.size) || 0)),
      h('td', {}, f.uploaded_by_name || '-'),
      h('td', {}, String(f.created_at || '').slice(0, 16))))));
  let m;
  const sendBtn = h('button', { class: 'ss-btn ss-btn--save', onclick: () => send() }, '전송');
  const winSlot = h('span', { style: 'display:inline-flex' });
  const top = h('div', { class: 'q2-seal__top' },
    h('div', { class: 'q2-seal__title' }, '인장시스템 날인 신청', h('span', { class: 'q2-seal__no' }, `${q.quote_no}${rev}`)),
    h('div', { style: 'display:flex;gap:4px;align-items:center' },
      winSlot, // 최소화 · 최대화(창이 만들어진 뒤 채운다)
      h('button', { class: 'ss-btn ss-btn--default', onclick: () => m.close() }, '닫기'),
      sendBtn));
  // 전송(2026-11-18 사용자 요청) — 서버가 인장시스템 날인요청 인터페이스로 보내고, 돌려받은 주소(ACCESS_LINK)로 신청 화면을 연다.
  // 창은 누르는 순간 먼저 열어 둔다(응답을 기다린 뒤 열면 브라우저가 팝업으로 막는다)
  async function send() {
    const win = openSealWindow();
    sendBtn.disabled = true; sendBtn.textContent = '전송 중…';
    try {
      openSeal((await api.sealRequest(q.id, data)).link, win);
      m.close();
    } catch (err) {
      if (win) win.close();
      toast(err.message, 'err');
    } finally {
      sendBtn.disabled = false; sendBtn.textContent = '전송';
    }
  }
  m = openModal({
    title: '',
    body: h('div', { class: 'q2-seal' },
      top,
      ...lists,
      sec(1, '신청 정보',
        h('table', { class: 'q2-form' },
          h('colgroup', {}, h('col', { style: 'width:130px' }), h('col', {}), h('col', { style: 'width:130px' }), h('col', {})),
          h('tbody', {},
            h('tr', {}, th('신청명', true), td(ed('title'), 3)),
            h('tr', {}, th('인감/증명 구분', true), td(ed('sealKind', { list: 'q2-seal-kinds' })), th('전자/실물 구분'), td(medium)),
            h('tr', {}, th('날인용도'), td(ed('use', { list: 'q2-seal-uses' })), th('제출처', true), td(ed('submitTo')))))),
      sec(2, '상세설명', costPanel, profitPanel, detail),
      sec(3, '날인대상서류', h('div', { class: 'ss-gridwrap' }, docs)),
      attach.length ? sec(4, '첨부파일', h('div', { class: 'ss-gridwrap' }, attachGrid)) : null,
      sec(attach.length ? 5 : 4, '비고', editor('note', 120))),
  });
  const box = m.back.querySelector('.modal');
  box.classList.add('q2-seal-modal');
  box.querySelector('.modal-head')?.remove(); // 제목은 위 고정 줄에
  // 창 확대 · 축소(2026-11-03 사용자 요청) — 최소화하면 위 고정 줄만 오른쪽 아래에 남는다
  winSlot.appendChild(windowControls(box, [...box.querySelector('.q2-seal').children].filter((el) => el !== top)));
}

// 메일 발송 창 — 받는 사람(견적의 이메일) · 참조 · 제목 · 본문을 채워 두고, 견적서 PDF(표지 포함)를 붙인다. Excel 은 고르면.
//   보낸 사람은 시스템 주소(MAIL_FROM), 답장은 로그인한 담당자에게 간다(서버 Reply-To).
//   시험 모드(MAIL_DRY_RUN)면 창 위에 알리고, 보내지 않고 결과만 보여 준다.
//   q: { id, quote_no, customer_name, email, purpose } · onSent(result) — 실제 발송 후 상태(발송)를 화면에 반영할 때
export async function mailQuote(q, onSent) {
  let cfg = { dry_run: true, allowlist: [] };
  try { cfg = await api.mailConfig(); } catch { /* 설정을 못 읽어도 창은 연다 — 보낼 때 서버가 다시 막는다 */ }
  const me = (await import('../../app.js')).store.user || {};
  const title = q.purpose || `${q.customer_name || ''} 견적`.trim();
  const inp = (value, ph) => h('input', { class: 'ss-input', style: 'width:100%', value: value || '', placeholder: ph || '' });
  const to = inp(q.email, '받는 사람 메일 (여러 명은 쉼표로)');
  const cc = inp('', '참조 (여러 명은 쉼표로)');
  const subject = inp(`[세포아소프트] ${title} 견적서 송부 (${q.quote_no})`);
  const body = h('textarea', { class: 'ss-input', style: 'width:100%;height:170px;padding:8px 10px;line-height:1.6;resize:vertical' });
  body.value = `안녕하십니까, 세포아소프트 ${me.name || ''}입니다.\n\n요청하신 ${title} 견적서를 첨부와 같이 보내드립니다.\n검토 후 문의 사항이 있으시면 회신 부탁드립니다.\n\n감사합니다.\n\n세포아소프트 ${me.name || ''}${me.email ? '\n' + me.email : ''}`;
  const pdf = h('input', { type: 'checkbox', checked: true });
  const xls = h('input', { type: 'checkbox' });
  const field = (label, ctrl, req) => h('div', { class: 'ss-field', style: 'margin-bottom:10px' },
    h('label', {}, label, req ? h('span', { class: 'req' }, ' *') : null), ctrl);
  const notice = cfg.dry_run || (cfg.allowlist || []).length
    ? h('div', { style: 'background:#FFF8E1;border:1px solid #F5D77A;border-radius:4px;padding:8px 10px;font-size:12px;margin-bottom:12px;line-height:1.6' },
      cfg.dry_run ? h('div', {}, h('b', {}, '시험 모드'), ' — 실제로 보내지 않고 결과만 보여 줍니다. 서버 설정 MAIL_DRY_RUN=false 로 바꾸면 발송됩니다.') : null,
      (cfg.allowlist || []).length ? h('div', {}, `발송 허용 주소: ${cfg.allowlist.join(', ')}`) : null)
    : null;
  const sendBtn = h('button', { class: 'btn btn-primary' }, cfg.dry_run ? '보내기 (시험)' : '보내기');
  const m = openModal({
    title: `메일 발송 — ${q.quote_no}`,
    body: h('div', {}, notice,
      field('받는 사람', to, true), field('참조', cc), field('제목', subject, true), field('본문', body),
      h('div', { class: 'ss-field' }, h('label', {}, '첨부'),
        h('div', { style: 'display:flex;gap:18px;font-size:13px' },
          h('label', { style: 'display:flex;gap:6px;align-items:center' }, pdf, '견적서 PDF (표지 포함)'),
          h('label', { style: 'display:flex;gap:6px;align-items:center' }, xls, '견적서 Excel')))),
    footer: [h('button', { class: 'btn', onclick: () => m.close() }, '취소'), sendBtn],
  });
  m.back.querySelector('.modal').style.width = '640px';
  sendBtn.onclick = async () => {
    sendBtn.disabled = true; sendBtn.textContent = '보내는 중…';
    try {
      const r = await api.mailQuote(q.id, { to: to.value, cc: cc.value, subject: subject.value, body: body.value,
        attach_pdf: pdf.checked, attach_excel: xls.checked });
      m.close();
      if (r.dry_run) toast(`시험 모드 — 보내지 않았습니다. (받는 사람 ${r.to.join(', ')} · 첨부 ${r.attachments.join(', ') || '없음'})`, 'ok');
      else { toast(`메일을 보냈습니다: ${r.to.join(', ')}`, 'ok'); onSent?.(r); }
    } catch (err) {
      sendBtn.disabled = false; sendBtn.textContent = cfg.dry_run ? '보내기 (시험)' : '보내기';
      toast(err.message, 'err');
    }
  };
  setTimeout(() => (to.value ? subject : to).focus(), 0);
}
