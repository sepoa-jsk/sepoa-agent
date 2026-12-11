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
  const totalMm = labor.reduce((a, r) => a + (Number(r.mm) || 0), 0);
  const blockSum = (code) => (q.blocks || []).filter((b) => b.block_code === code).reduce((a, b) => a + (Number(b.subtotal) || 0), 0);
  // 처음 값은 견적 투입공수 전부 내부
  const cost = { rates: Object.fromEntries(KINDS.map(([k, , r]) => [k, r])), mm: { IN: totalMm, OUT: 0, PT: 0 }, turnkey: false, notes: '', reason: '' };
  // 예전 저장 값(투입형태 하나 + 공수 — 2026-11-04 양식)을 새 모양으로 읽는다
  function loadCost(c) {
    if (!c || typeof c !== 'object') return;
    if (c.rates || c.mm && typeof c.mm === 'object') {
      Object.assign(cost.rates, c.rates || {}); Object.assign(cost.mm, c.mm || {});
      cost.turnkey = !!c.turnkey; cost.notes = c.notes || ''; cost.reason = c.reason || '';
      return;
    }
    const n = (v) => Number(v) || 0;
    cost.mm = { IN: 0, OUT: 0, PT: 0 };
    if (c.mode === 'MIX') { cost.mm.IN = n(c.inMm); cost.mm.OUT = n(c.outMm); }
    else if (c.mode === 'OUT') cost.mm.OUT = n(c.mm);
    else if (c.mode === 'TURNKEY') { cost.mm.PT = n(c.mm); cost.turnkey = true; }
    else cost.mm.IN = n(c.mm);
  }
  const mmText = (n) => (Math.round(n * 100) / 100).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '-');
  function costCalc() {
    const rows = KINDS.map(([k, name]) => ({ k, name, rate: Number(cost.rates[k]) || 0, mm: Number(cost.mm[k]) || 0 }))
      .map((r) => ({ ...r, cost: Math.round(r.rate * r.mm) }));
    const mm = Math.round(rows.reduce((a, r) => a + r.mm, 0) * 10000) / 10000;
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
  // 담당자 의견 — 보고내역 맨 아래에 직접 적는다. 보고내역을 다시 만들어도 남긴다(제목 번호는 바뀔 수 있다)
  const OPINION_RE = /<p><b>\d+\. 담당자 의견<\/b><\/p>/;
  function detailTemplate(opinion = '<p><br></p>') {
    const c = costCalc();
    const dc = Number(q.discount_amount) ? ` (특별할인 -${won(q.discount_amount)}원 반영)` : '';
    const monthly = Number(q.monthly_total) ? ` / 월 ${won(q.monthly_total)}원` : '';
    const secs = [
      ['견적 및 손익 요약 (부가세 별도)', [
        li('견적금액', `일시불 ${won(c.amount)}원${dc}${monthly}`),
        li('솔루션 비용', `${won(c.solution)}원 / 인건비 비용 ${won(c.laborRev)}원 (견적금액 − 솔루션)`),
        li('총 투입원가', `${won(c.total)}원`),
        li('예상 이익', `${won(c.profit)}원 (인건비 대비 ${pct(c.profit, c.laborRev)} / 견적금액 대비 ${pct(c.profit, c.amount)})`),
      ]],
      ['공수 및 투입 내역 (M/M 기준)', [
        li('공수', `견적공수 ${mmText(totalMm)} M/M / 실투입공수 ${mmText(c.mm)} M/M (${effortText(c)})`),
        ...c.rows.filter((r) => r.mm > 0).map((r) => li(`${r.name}${r.k === 'PT' && cost.turnkey ? '(턴키)' : ''}`, `${mmText(r.mm)} M/M × ${won(r.rate)}원 = ${won(r.cost)}원`)),
      ]],
    ];
    if (lines(cost.notes).length) secs.push(['특이사항', lines(cost.notes).map((t) => `<li>${esc(t)}</li>`)]);
    if (needReason(c) || lines(cost.reason).length) {
      secs.push([c.effort === 'OVER' ? `공수 초과 사유 (+${mmText(c.diff)} M/M)` : '공수 관련 사유',
        lines(cost.reason).length ? lines(cost.reason).map((t) => `<li>${esc(t)}</li>`) : ['<li>미기재 (사유 입력 필요)</li>']]);
    }
    return [
      ...secs.map(([t, items], i) => `<p><b>${i + 1}. ${esc(t)}</b></p><ul>${items.join('')}</ul>`),
      `<p><b>${secs.length + 1}. 담당자 의견</b></p>` + opinion,
    ].join('');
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
    if (saved.detail) data.detail = saved.detail;
    if (saved.sealKind) data.sealKind = data.docKind = saved.sealKind;
    if (saved.docSeal) data.docSeal = saved.docSeal;
    if (saved.medium) data.medium = saved.medium;
    loadCost(saved.cost);
    if (!saved.detail && saved.cost) data.detail = detailTemplate(); // 원가만 저장돼 있으면 그 값으로 보고내역을 만든다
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
    const area = detail.querySelector('.q2-editor__area');
    const html = area.innerHTML;
    const at = html.match(OPINION_RE);
    data.detail = detailTemplate(at ? html.slice(at.index + at[0].length) || undefined : undefined);
    area.innerHTML = data.detail;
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
  const costCells = {}, sumCells = { mm: h('td', { class: 'num' }), cost: h('td', { class: 'num' }) };
  const resBox = h('div', { class: 'q2-dt__res' });
  const reasonIn = h('textarea', { class: 'ss-input', rows: 2, style: 'width:100%;margin-top:6px', placeholder: '공수 초과 · 동일 사유 (보고내역에 들어갑니다)',
    oninput: (e) => { cost.reason = e.target.value; repaintDetail(); },
    onblur: () => paintCost() }); // 다 지우고 칸을 벗어나면(공수가 견적공수 이내일 때) 칸을 닫는다 — 입력 중에는 닫지 않는다
  reasonIn.value = cost.reason;
  const reasonLabel = h('div', { class: 'q2-dt__reason-h' });
  const reasonBox = h('div', { class: 'q2-dt__reason' }, reasonLabel, reasonIn);
  const notesIn = h('textarea', { class: 'ss-input', rows: 3, style: 'width:100%', placeholder: '일정, 계약 조건, 할인 사유, 주요 이슈 등 — 없으면 비워 둡니다',
    oninput: (e) => { cost.notes = e.target.value; repaintDetail(); } });
  notesIn.value = cost.notes;
  function paintCost() {
    const c = costCalc();
    for (const r of c.rows) costCells[r.k].textContent = won(r.cost);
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
  }
  const changed = () => { paintCost(); repaintDetail(); };
  const c0 = costCalc();
  const ctx = h('div', { class: 'q2-dt__ctx' }, '견적에서 가져옴',
    ...[['견적금액', `${won(c0.amount)}`], ['솔루션', won(c0.solution)], ['인건비', won(c0.laborRev)], ['견적공수', `${mmText(totalMm)} M/M`],
      ...(Number(q.monthly_total) ? [['월 사용료', won(q.monthly_total)]] : [])]
      .map(([k, v]) => h('span', {}, k, ' ', h('b', {}, v))));
  const turnkey = h('label', { class: 'q2-dt__tk' }, h('input', { type: 'checkbox', checked: cost.turnkey,
    onchange: (e) => { cost.turnkey = e.target.checked; repaintDetail(); } }), '턴키');
  const costGrid = h('table', { class: 'ss-grid ss-grid--sized', style: 'width:100%' },
    h('colgroup', {}, h('col', { style: 'width:150px' }), h('col', { style: 'width:170px' }), h('col', { style: 'width:150px' }), h('col', {})),
    h('thead', {}, h('tr', {}, ...['인력 유형', '원가단가 (1 M/M)', '실투입공수 (M/M)', '투입원가 (원)'].map((t) => h('th', {}, t)))),
    h('tbody', {}, ...KINDS.map(([k, name]) => h('tr', {},
      h('td', {}, name, k === 'PT' ? turnkey : null),
      h('td', { class: 'ss-cell--input' }, numIn(cost.rates[k], (v) => { cost.rates[k] = v; changed(); }, `${name} 원가단가`)),
      h('td', { class: 'ss-cell--input' }, numIn(cost.mm[k], (v) => { cost.mm[k] = v; changed(); }, `${name} 실투입공수`, true)),
      (costCells[k] = h('td', { class: 'num' }))))),
    h('tfoot', {}, h('tr', {}, h('td', {}, '합계'), h('td', {}), sumCells.mm, sumCells.cost)));
  paintCost();
  const costPanel = h('div', { class: 'q2-dt__cost' }, ctx, h('div', { class: 'ss-gridwrap', style: 'margin-top:8px' }, costGrid), resBox, reasonBox);
  const reasonMissing = () => needReason(costCalc()) && !lines(cost.reason).length;
  // [상세설명] 버튼(2026-11-20 사용자 요청) — 예전 날인 신청 창의 상세설명만 띄워 고치고 저장한다. 저장한 내용은 [결재요청] 때 그대로 보낸다
  if (opts.detailOnly) {
    let dm;
    const saveBtn = h('button', { class: 'ss-btn ss-btn--save', onclick: async () => {
      // 실투입공수가 견적공수와 같거나 넘으면 사유가 있어야 저장한다(참고 양식: 사유 필수)
      if (reasonMissing()) { reasonIn.focus(); return toast('공수 초과 · 동일 사유를 적어 주세요.', 'err'); }
      saveBtn.disabled = true;
      try {
        await api.saveSealDetail(q.id, { detail: data.detail, sealKind: data.sealKind, docSeal: data.docSeal, medium: data.medium,
          cost: { rates: { ...cost.rates }, mm: { ...cost.mm }, turnkey: cost.turnkey, notes: cost.notes, reason: cost.reason } });
        dm.close();
        toast('저장했습니다.', 'ok');
      } catch (err) { toast(err.message, 'err'); } finally { saveBtn.disabled = false; }
    } }, '저장');
    const dtop = h('div', { class: 'q2-seal__top' },
      h('div', { class: 'q2-seal__title' }, '상세설명', h('span', { class: 'q2-seal__no' }, `${q.quote_no}${rev}`)),
      h('div', { style: 'display:flex;gap:4px;align-items:center' },
        h('button', { class: 'ss-btn ss-btn--default', onclick: () => dm.close() }, '닫기'), saveBtn));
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
    const redo = h('button', { type: 'button', class: 'ss-btn ss-btn--default', style: 'height:26px;font-size:12px', title: '왼쪽 값으로 다시 만든다(담당자 의견은 남는다)', onclick: repaintDetail }, '다시 작성');
    const report = h('section', { class: 'q2-dt__right' },
      h('div', { class: 'q2-dt__rh' }, h('h3', { class: 'q2-sec__h', style: 'margin:0' }, '결재 상신용 보고내역', h('span', { class: 'q2-dt__sub' }, '인장시스템 상세설명으로 넘어갑니다')), redo),
      detail,
      h('div', { class: 'q2-dt__hint' }, '왼쪽 값을 바꾸면 바로 다시 작성됩니다. 맨 아래 담당자 의견은 직접 적고, 다시 작성해도 남습니다.'));
    const body = h('div', { class: 'q2-dt' },
      h('div', { class: 'q2-dt__left' }, dsec(1, '날인 정보', sealInfo), dsec(2, '원가 산정', costPanel), dsec(3, '특이사항', notesIn)),
      report);
    dm = openModal({ title: '', body: h('div', { class: 'q2-seal' }, dtop, body) });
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
      sec(2, '상세설명', costPanel, detail),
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
