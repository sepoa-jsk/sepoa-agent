// 유지보수 견적 — 시스템에 없는 견적서를 파일로 불러오기(2026-12-21 사용자 요청).
// 원 견적이 이 시스템에 없고 파일(PDF)로만 있을 때 쓴다. 파일을 올리면 서버가 견적 종류와 금액을 읽어 돌려주고,
// 그 값을 기본정보의 '유지보수 기준' 칸에 채운다.
//   구축 견적서          → 금액 기준 '직접 입력'  : 원 계약명 · 계약일 · 솔루션 공급가
//   전년도 유지보수 견적서 → 금액 기준 '전년도 금액' : 원 계약명 · 전년도 유지보수 금액(연). 기간이 적혀 있으면 그다음 1년을 새 기간으로
// 값은 AI 가 읽은 것이다 — 결과 창에서 무엇을 읽었고 어디에 넣었는지 보여 주고, 사람이 확인한다.
// 올린 파일은 견적의 첨부파일로 같이 남긴다(새 견적이면 담아 두었다가 처음 저장할 때 올린다).
import { api as http } from '../../../api.js';
import { h, toast, openModal, won } from '../../../ui.js';

const MAX_MB = 20;
const SOL_NAME = { EXPENSE: '경비관리', PROCURE: '전자구매', SEAL: '전자인장' };
const BASIS_TEXT = { DOC: '견적서에 적힌 연 금액', MONTHLY_X12: '월 금액 × 12', ONETIME: '일시불 금액' };
const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;

// 읽은 값 → 유지보수 기준 칸에 넣을 값(순수 계산). cur — 지금 기본정보, picked — 1단계에서 고른 솔루션 코드
//   돌려주는 것: { patch, applied: [[칸 이름, 값]], notes: [글] }
export function maintPatchOf(r, cur = {}, picked = '') {
  const patch = {}, applied = [], notes = [];
  const contract = r.purpose || '';
  if (r.kind === 'MAINT') {
    patch.maint_basis = 'PREV';
    applied.push(['금액 기준', '전년도 금액']);
    if (Number(r.maintAnnual) > 0) {
      patch.maint_prev = Number(r.maintAnnual);
      applied.push(['전년도 유지보수 금액 (연)', `${won(r.maintAnnual)}${BASIS_TEXT[r.annualBasis] ? ` — ${BASIS_TEXT[r.annualBasis]}` : ''}`]);
    }
    // 전년도 기간이 적혀 있고 새 기간을 아직 안 넣었으면 — 종료 다음 날부터 1년
    if (r.maintTo && !cur.maint_from && !cur.maint_to) {
      const from = new Date(r.maintTo + 'T00:00:00');
      from.setDate(from.getDate() + 1);
      const to = new Date(from); to.setFullYear(to.getFullYear() + 1); to.setDate(to.getDate() - 1);
      patch.maint_from = ymd(from); patch.maint_to = ymd(to);
      applied.push(['유지보수 기간', `${patch.maint_from} ~ ${patch.maint_to} (전년도 종료 ${r.maintTo} 다음 날부터 1년)`]);
    }
    notes.push('인상률은 읽지 않습니다. 필요하면 기본정보에서 입력하세요.');
  } else {
    patch.maint_basis = 'MANUAL';
    applied.push(['금액 기준', '직접 입력']);
    if (r.quoteDate) { patch.maint_date = r.quoteDate; applied.push(['계약일', `${r.quoteDate} (견적일자)`]); }
    if (Number(r.solutionSupply) > 0) {
      patch.maint_supply = Number(r.solutionSupply);
      applied.push(['솔루션 공급가', won(r.solutionSupply)]);
    }
  }
  if (contract) { patch.maint_contract = contract; applied.push(['원 계약명', contract]); }
  // 고객 정보는 비어 있을 때만 파일에서 가져온다(구축 견적 불러오기와 같다)
  if (r.customer && !String(cur.customer_name || '').trim()) { patch.customer_name = r.customer; applied.push(['수신처', r.customer]); }
  if (r.solution && picked && r.solution !== picked) {
    notes.push(`견적서의 솔루션은 ${SOL_NAME[r.solution] || r.solution} 인데, 현재 선택한 솔루션은 ${SOL_NAME[picked] || picked} 입니다. 맞는 파일인지 확인하세요.`);
  }
  return { patch, applied, notes };
}

// 파일 고르기 → 읽기 → 반영 → 결과 창. after() 는 반영 뒤 화면을 다시 그릴 때 부른다
export function pickMaintFile(wiz, after) {
  const input = h('input', { type: 'file', accept: '.pdf,.zip,application/pdf', style: 'display:none' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    if (file.size > MAX_MB * 1048576) return toast(`${file.name} — ${MAX_MB}MB 를 넘어 읽지 못했습니다.`, 'err');
    const wait = openModal({ title: '견적서 읽는 중',
      body: h('div', { style: 'padding:6px 2px;font-size:13px;line-height:1.8' },
        h('div', {}, `${file.name} 에서 견적 종류와 금액을 읽고 있습니다.`),
        h('div', { style: 'color:#64748B' }, '수십 초 걸릴 수 있습니다. 창을 닫지 말고 기다려 주세요.')) });
    let r;
    try {
      r = await http.extractQuoteFile(file);
    } catch (err) {
      wait.close();
      return toast(err.message, 'err');
    }
    wait.close();
    const state = wiz.get();
    const { patch, applied, notes } = maintPatchOf(r, state.basic, state.type && state.type.solution);
    wiz.patch({ basic: patch });
    // 원본 파일은 첨부파일로 남긴다 — 저장된 견적이면 바로, 새 견적이면 처음 저장할 때
    let attached = '';
    const cur = wiz.get();
    if (cur.quoteId) {
      try { await http.uploadQuoteFile(cur.quoteId, file, 'ATTACH'); attached = '첨부파일로 등록했습니다.'; }
      catch (err) { attached = `첨부파일로 등록하지 못했습니다 — ${err.message}`; }
    } else {
      cur.pendingFiles = [...(cur.pendingFiles || []), { file, kind: 'ATTACH', key: Date.now() + Math.random() }];
      wiz.patch({});
      attached = '첨부파일로 추가했습니다. 임시저장하면 함께 등록됩니다.';
    }
    if (after) after();
    showResult(r, applied, [...notes, attached]);
  });
  document.body.appendChild(input);
  input.click();
}

function showResult(r, applied, notes) {
  const row = (k, v) => h('tr', {}, h('th', { style: 'text-align:left;font-weight:500;color:#64748B;padding:4px 12px 4px 0;white-space:nowrap;vertical-align:top' }, k),
    h('td', { style: 'padding:4px 0' }, v));
  const table = (rows) => h('table', { style: 'border-collapse:collapse;font-size:13px;width:100%' }, h('tbody', {}, ...rows));
  const head = (t) => h('div', { style: 'font-weight:600;font-size:13px;margin:14px 0 4px' }, t);
  const read = [
    ['견적 종류', r.kind === 'MAINT' ? '유지보수 견적서' : '구축 견적서'],
    ['고객사', r.customer], ['견적번호', r.quoteNo], ['견적일자', r.quoteDate], ['견적용도', r.purpose],
    ['솔루션', SOL_NAME[r.solution] || r.solution],
    ['일시불 금액', Number(r.onetime) ? won(r.onetime) : ''], ['월 금액', Number(r.monthly) ? won(r.monthly) : ''],
    ['유지보수 기간', r.maintFrom || r.maintTo ? `${r.maintFrom || '?'} ~ ${r.maintTo || '?'}` : ''],
  ].filter(([, v]) => v !== '' && v != null);
  const blocks = (r.blocks || []).map((b) => row(`${b.title}${b.recurring ? ' (월)' : ''}`, `${won(b.subtotal)} · ${b.items}줄`));
  const m = openModal({ title: `견적서에서 읽은 내용 — ${r.fileName || ''}`,
    body: h('div', { style: 'width:560px;max-width:100%;max-height:70vh;overflow:auto' },
      h('div', { style: 'font-size:12px;color:#64748B;line-height:1.6' }, 'AI 가 견적서에서 읽은 값입니다. 금액 단위는 원(부가세 별도)이며, 원본과 비교하여 확인하세요.'),
      head('읽은 내용'), table(read.map(([k, v]) => row(k, String(v)))),
      blocks.length ? head('금액 표') : null, blocks.length ? table(blocks) : null,
      head("'유지보수 기준'에 입력한 값"),
      applied.length ? table(applied.map(([k, v]) => row(k, String(v)))) : h('div', { style: 'font-size:13px;color:#64748B' }, '입력한 값이 없습니다.'),
      ...(r.warnings || []).map((w) => h('div', { style: 'margin-top:8px;font-size:13px;color:var(--danger)' }, '확인 필요 — ' + w)),
      ...notes.filter(Boolean).map((t) => h('div', { style: 'margin-top:6px;font-size:12px;color:#64748B' }, t))),
    footer: [h('button', { class: 'btn btn-primary', onclick: () => m.close() }, '확인')] });
}
