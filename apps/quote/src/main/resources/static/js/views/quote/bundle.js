// 복수안 견적(V48, 2026-12-22 사용자 요청) — 견적은 안마다 따로 만들고, 묶은 안을 결재 한 건으로 올린다. 미리보기 · 내려받기는 PDF 한 파일로 합친다.
//   openBundle      : 안 묶기 창 — 견적을 더하고 순서(1안 · 2안 …)를 정한다. 하나만 남기고 저장하면 묶음이 풀린다
//   viewBundle      : 합본 미리보기 — 내려받기와 같은 PDF 를 그대로 띄운다(인장시스템에는 안마다 따로 올린다)
//   downloadBundle  : 합본 PDF 내려받기
import { api } from '../../api.js';
import { h, won, toast, openModal, previewControls } from '../../ui.js';
import { DEP } from './seal-report.js';
import { openQuotePicker } from './wizard/quote-picker.js';

const same = (s) => String(s || '').replace(/\s+/g, '');
export const amountText = (q) => `일시불 ${won(q.onetime_total)}원${Number(q.monthly_total) ? ` / 월 ${won(q.monthly_total)}원` : ''}`;

async function fetchPdf(id) {
  const res = await fetch(api.bundlePdfUrl(id), { credentials: 'same-origin' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `통합 견적서 PDF 생성 실패 (${res.status})`);
  }
  const m = (res.headers.get('content-disposition') || '').match(/filename\*=UTF-8''([^;]+)/);
  return { blob: await res.blob(), name: m ? decodeURIComponent(m[1]) : '견적서.pdf' };
}

function save({ blob, name }) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function downloadBundle(id, btn) {
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'PDF 생성 중…'; }
  try { save(await fetchPdf(id)); } catch (err) { toast(err.message, 'err'); } finally {
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}

export async function viewBundle(id) {
  const frame = h('iframe', { title: '통합 견적서', style: 'width:100%;height:78vh;border:1px solid #E7EAF0;background:#fff' });
  const info = h('span', { style: 'font-size:12px;color:var(--text-3);margin-right:auto' }, '통합 견적서를 생성 중입니다…');
  let file = null;
  const dl = h('button', { class: 'btn', disabled: true, onclick: () => save(file) }, 'PDF 다운로드');
  const m = openModal({ title: '통합 견적서 미리보기', body: frame, footer: [info, dl, h('button', { class: 'btn btn-primary', onclick: () => m.close() }, '닫기')] });
  const box = m.back.querySelector('.modal');
  box.style.width = '960px';
  box.style.maxHeight = '96vh';
  box.querySelector('.modal-body').style.padding = '12px';
  previewControls(frame, box, () => m.close());
  try {
    file = await fetchPdf(id);
    if (!m.back.isConnected) return;
    const url = URL.createObjectURL(file.blob);
    frame.src = url;
    info.textContent = file.name;
    dl.disabled = false;
    const watch = new MutationObserver(() => { if (!m.back.isConnected) { URL.revokeObjectURL(url); watch.disconnect(); } });
    watch.observe(document.body, { childList: true });
  } catch (err) {
    info.textContent = '';
    frame.replaceWith(h('div', { class: 'ss-cell--empty', style: 'padding:24px' }, err.message));
  }
}

// quotes — 처음에 담을 견적(목록에서 고른 순서). 고른 견적이 이미 묶여 있으면 그 묶음의 안을 먼저 담는다
export async function openBundle(quotes, onSaved) {
  let rows = [];
  try {
    const seen = new Set();
    for (const q of quotes) {
      for (const m of (await api.quoteBundle(q.id)).members) {
        if (!seen.has(m.id)) { seen.add(m.id); rows.push(m); }
      }
    }
  } catch (err) { return toast(err.message, 'err'); }
  const wasBundled = rows.length > quotes.length || quotes.some((q) => q.bundle_id);
  const openId = quotes[0].id; // 저장은 처음 고른 견적의 묶음을 기준으로 한다
  const tbody = h('tbody', {});
  const saveBtn = h('button', { class: 'btn btn-primary' }, '저장');
  const small = (label, title, disabled, onclick) => h('button', { type: 'button', class: 'ss-btn ss-btn--default', title, 'aria-label': title, disabled,
    style: 'height:26px;padding:0 8px;font-size:12px', onclick }, label);
  const move = (i, d) => { [rows[i], rows[i + d]] = [rows[i + d], rows[i]]; paint(); };
  function paint() {
    tbody.replaceChildren(...rows.map((q, i) => h('tr', {},
      h('td', { style: 'text-align:center;font-weight:600' }, `${i + 1}안`),
      h('td', {}, q.quote_no),
      h('td', { class: 'ss-cell--left' }, q.customer_name || '-'),
      h('td', {}, q.quote_type === 'MAINT' ? '유지보수' : DEP[q.deployment] || q.deployment || '-'),
      h('td', { class: 'ss-cell--amount' }, won(q.onetime_total)),
      h('td', { class: 'ss-cell--amount' }, Number(q.monthly_total) ? won(q.monthly_total) : '-'),
      h('td', {}, h('span', { style: 'display:inline-flex;gap:4px' },
        small('↑', '위로', i === 0, () => move(i, -1)), small('↓', '아래로', i === rows.length - 1, () => move(i, 1)),
        small('제외', '복수안에서 제외', false, () => { rows.splice(i, 1); paint(); }))))));
    saveBtn.textContent = rows.length < 2 && wasBundled ? '복수안 해제' : '저장';
    saveBtn.disabled = rows.length < 2 && !wasBundled;
  }
  const w = [54, 150, 170, 140, 120, 110, 150];
  const m = openModal({
    title: '복수안 구성',
    body: h('div', { style: 'font-size:13px' },
      h('div', { style: 'line-height:1.6;margin-bottom:10px' }, '선택한 견적을 복수안으로 구성하여 결재 1건으로 요청합니다. 결재 시 견적서는 견적별로 첨부되고, 미리보기 · PDF 는 통합 견적서 1개 파일로 제공됩니다. 견적 금액은 합산하지 않습니다.'),
      h('div', { class: 'ss-gridwrap', style: 'overflow:auto' }, h('table', { class: 'ss-grid ss-grid--sized', style: `width:${w.reduce((a, x) => a + x, 0)}px` },
        h('colgroup', {}, ...w.map((x) => h('col', { style: `width:${x}px` }))),
        h('thead', {}, h('tr', {}, ...['안', '견적번호', '수신처', '구축형태', '일시불(원)', '월(원)', '순서'].map((t) => h('th', {}, t)))), tbody))),
    footer: [h('button', { class: 'btn', style: 'margin-right:auto', onclick: add }, '견적 추가'),
      h('button', { class: 'btn', onclick: () => m.close() }, '취소'), saveBtn],
  });
  m.back.querySelector('.modal').style.width = '960px';
  function add() {
    const customer = (rows[0] || quotes[0]).customer_name || '';
    openQuotePicker({ title: '복수안 견적 선택', okLabel: '추가', keyword: customer, note: '수신처가 같은 견적만 표시됩니다.',
      filter: (q) => same(q.customer_name) === same(customer) && !String(q.quote_no).startsWith('IM') && !rows.some((r) => r.id === q.id),
      onPick: ({ quote }) => { rows.push(quote); paint(); } });
  }
  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    try {
      const r = await api.saveBundle(openId, rows.map((q) => q.id));
      m.close();
      toast(rows.length < 2 ? '복수안을 해제했습니다.' : `${rows.length}개 견적을 복수안으로 구성했습니다.`, 'ok');
      onSaved?.(r.members);
    } catch (err) { saveBtn.disabled = false; toast(err.message, 'err'); }
  };
  paint();
}
