import { api } from '../api.js';
import { h, toast, clear, confirmModal } from '../ui.js';

// 기준정보 > AI 검증 항목(2026-12-16 사용자 요청) — 결재요청 전 AI 검증의 항목을 정의하고 항목마다 검증 프롬프트를 관리한다.
//   표: sq_ai_checks(V42), 저장은 마스터 API(type ai_checks). 결재요청 창의 [확인 완료]가 사용 중인 항목 전부를 AI 엔진으로 검증한다(강제)
//   M1 배치 — 왼쪽 레일: 항목 목록(처리 · 사용) / 오른쪽: 항목 폼 + 프롬프트 + [시험 실행](저장 전 프롬프트로 견적 하나를 검증)
const SOLUTIONS = [['', '공통(전 솔루션)'], ['PROCURE', '전자구매'], ['SEAL', '전자인장'], ['EXPENSE', '경비관리']];
const LEVELS = [['BLOCK', '차단 — 부적합이면 결재요청을 막는다'], ['WARN', '경고 — 알리고 진행 여부를 묻는다']];
const TYPE = 'ai_checks';

export async function renderAiChecks(root) {
  let rows = [];
  let cur = null; // 편집 중인 행(새 항목은 id 없음)
  let base = '';

  document.querySelector('.ss-app')?.classList.add('ss-app--railtitle');
  const railList = h('div');
  const rail = h('aside', { class: 'ss-rail ss-rail--code', style: '--ss-rail-w:300px' },
    h('div', { class: 'ss-rail__head ss-rail__head--title' }, 'AI 검증 항목'),
    h('div', { style: 'padding:8px 12px' }, h('button', { class: 'ss-btn ss-btn--default', style: 'width:100%', onclick: () => edit(null) }, '+ 새 항목')),
    railList);
  const pane = h('div', { class: 'ss-railview__body' });
  root.appendChild(h('div', { class: 'ss-railview' }, rail, pane));

  const snapshot = (r) => JSON.stringify(['code', 'title', 'description', 'prompt', 'solution', 'level', 'active', 'sort'].map((k) => r ? r[k] ?? '' : ''));
  const dirty = () => cur && snapshot(cur) !== base;

  function paintRail() {
    clear(railList);
    if (!rows.length) railList.appendChild(h('div', { class: 'ss-cell--empty', style: 'padding:16px' }, '항목이 없습니다.'));
    for (const r of rows) {
      railList.appendChild(h('div', {
        class: 'ss-rail__code' + (cur && cur.id === r.id ? ' ss-rail__code--active' : ''),
        style: Number(r.active) ? '' : 'opacity:.5',
        onclick: async () => { if (dirty() && !(await leave())) return; edit(r); },
      },
      h('span', { class: 'ss-rail__code-key' }, r.title),
      h('span', { class: 'ss-rail__code-name' }, `${r.level === 'WARN' ? '경고' : '차단'}${Number(r.active) ? '' : ' · 사용 안 함'}`)));
    }
  }
  const leave = () => confirmModal({ title: '저장하지 않은 변경', message: '수정한 내용이 저장되지 않았습니다. 저장하지 않고 이동할까요?', okLabel: '저장하지 않고 이동' });

  function edit(r) {
    cur = r ? { ...r } : { code: '', title: '', description: '', prompt: '', solution: '', level: 'BLOCK', active: 1, sort: rows.length + 1 };
    base = snapshot(cur);
    paintRail();
    paintForm();
  }

  function paintForm() {
    clear(pane);
    const isNew = !cur.id;
    const inp = (key, attrs = {}) => h('input', { class: 'ss-input', value: cur[key] ?? '', ...attrs, oninput: (e) => { cur[key] = e.target.value; } });
    const sel = (key, opts) => h('select', { class: 'ss-select', onchange: (e) => { cur[key] = e.target.value; } },
      ...opts.map(([v, t]) => h('option', { value: v, selected: String(cur[key] ?? '') === v }, t)));
    const field = (label, el, cls = '', req = false) => h('div', { class: `ss-field ${cls}` }, h('label', { class: req ? 'req' : null }, label), el);
    const promptIn = h('textarea', { class: 'ss-input q2-aic__prompt', rows: 14, spellcheck: false,
      placeholder: '무엇을 보고 어떤 경우 부적합인지 입력합니다. 예) 보고내역의 예상 이익과 이익률을 다시 계산해 맞지 않으면 부적합.',
      oninput: (e) => { cur.prompt = e.target.value; count.textContent = `${e.target.value.length} / 4000자`; } }, cur.prompt || '');
    promptIn.value = cur.prompt || '';
    const count = h('span', { class: 'q2-aic__count' }, `${(cur.prompt || '').length} / 4000자`);
    const activeIn = h('input', { type: 'checkbox', checked: !!Number(cur.active), onchange: (e) => { cur.active = e.target.checked ? 1 : 0; } });

    pane.appendChild(h('div', { class: 'ss-edithead' },
      h('div', { class: 'ss-subtitle', style: 'margin:0;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, isNew ? '새 검증 항목' : cur.title),
      h('div', { class: 'ss-actions' },
        isNew ? null : h('button', { class: 'ss-btn ss-btn--default', onclick: remove }, '삭제'),
        h('button', { class: 'ss-btn ss-btn--save', onclick: save }, '저장'))));
    pane.appendChild(h('div', { class: 'ss-detailbar', style: 'margin-top:8px' },
      h('span', { class: 'ss-detailbar__note' }, '결재요청 창의 [확인 완료]가 사용 중인 항목 전부를 AI 엔진으로 검증합니다. 차단 항목이 부적합이거나 AI 엔진에 연결하지 못하면 결재요청을 할 수 없습니다.')));
    pane.appendChild(h('div', { class: 'ss-form ss-form--cols4', style: 'max-width:none;margin:12px 0 0' },
      h('div', { class: 'ss-fields' },
        field('코드', inp('code', { placeholder: 'AI_…', style: 'font-family:var(--ss-mono, monospace)' }), '', true),
        field('검증 항목', inp('title'), 'ss-field--w2', true),
        field('정렬', inp('sort', { inputMode: 'numeric' })),
        field('설명', inp('description', { placeholder: '화면에 보이는 한 줄 설명' }), 'ss-field--w2'),
        field('솔루션', sel('solution', SOLUTIONS)),
        field('처리', sel('level', LEVELS)),
        field('사용', h('label', { style: 'display:flex;align-items:center;gap:6px;height:32px' }, activeIn, '사용')),
        h('div', { class: 'ss-field ss-field--full' },
          h('label', { class: 'req', style: 'display:flex;justify-content:space-between' }, h('span', {}, '검증 프롬프트 (판단 기준)'), count),
          promptIn))));

    // 시험 실행 — 지금 화면의 프롬프트(저장 전)로 견적 하나의 저장된 상세설명을 검증한다
    const qIn = h('input', { class: 'ss-input', style: 'width:120px', placeholder: '견적 ID', inputMode: 'numeric' });
    const out = h('div', { class: 'q2-aic__out' });
    const runBtn = h('button', { class: 'ss-btn ss-btn--default', onclick: async () => {
      if (!String(cur.prompt || '').trim()) return toast('프롬프트를 먼저 입력하세요.', 'err');
      runBtn.disabled = true;
      out.replaceChildren(h('span', { class: 'q2-ai__wait' }, 'AI 엔진이 검증하고 있습니다…'));
      try {
        const r = await api.aiCheckTest({ quoteId: qIn.value.trim(), items: [{ code: cur.code || 'TEST', title: cur.title || '시험', prompt: cur.prompt, level: cur.level }] });
        const x = (r.results || [])[0] || {};
        out.replaceChildren(
          h('div', { class: 'q2-ai__head' }, `${r.quoteNo || ''} 검증 결과 `,
            h('span', { class: `q2-dt__chip q2-dt__chip--${x.ok ? 'ok' : cur.level === 'WARN' ? 'warn' : 'bad'}` }, x.ok ? '✓ 적합' : '✕ 부적합')),
          h('div', { style: 'line-height:1.6' }, x.reason || ''),
          ...(r.stub ? [h('div', { class: 'q2-ai__detail' }, '※ AI 엔진이 시험(stub) 모드라 실제 판정이 아닙니다.')] : []),
          h('details', { style: 'margin-top:6px' }, h('summary', { class: 'q2-ai__detail', style: 'cursor:pointer' }, '검증에 쓴 보고내역 보기'),
            h('pre', { class: 'q2-aic__report' }, r.report || '')));
      } catch (err) {
        out.replaceChildren(h('span', { class: 'q2-ai__err' }, err.message));
      } finally { runBtn.disabled = false; }
    } }, '시험 실행');
    pane.appendChild(h('div', { class: 'q2-aic__test' },
      h('div', { class: 'q2-ai__h', style: 'margin-top:0' }, '시험 실행'),
      h('div', { class: 'ss-detailbar__note', style: 'margin-bottom:6px' }, '저장하지 않은 프롬프트로도 시험할 수 있습니다. 견적의 [상세설명]에 저장된 보고내역으로 검증합니다(아무것도 저장하지 않음).'),
      h('div', { style: 'display:flex;gap:6px;align-items:center' }, qIn, runBtn), out));
  }

  async function save() {
    const c = { ...cur, code: String(cur.code || '').trim().toUpperCase(), title: String(cur.title || '').trim(), prompt: String(cur.prompt || '').trim() };
    if (!c.code || !c.title || !c.prompt) return toast('코드 · 검증 항목 · 프롬프트는 필수입니다.', 'err');
    if (c.prompt.length > 4000) return toast('프롬프트는 4000자 이내로 입력해 주세요.', 'err');
    if (rows.some((r) => r.code === c.code && r.id !== c.id)) return toast(`코드가 중복됩니다: ${c.code}`, 'err');
    const row = { code: c.code, title: c.title, description: String(c.description || '').trim() || null, prompt: c.prompt,
      solution: c.solution || null, level: c.level === 'WARN' ? 'WARN' : 'BLOCK', active: Number(c.active) ? 1 : 0, sort: Number(c.sort) || 0 };
    try {
      const saved = c.id ? await api.masterUpdate(TYPE, c.id, row) : await api.masterCreate(TYPE, row);
      toast('저장되었습니다.', 'ok');
      await load(saved && saved.id ? saved.id : c.id || null, c.code);
    } catch (err) { toast(err.message, 'err'); }
  }

  async function remove() {
    if (!(await confirmModal({ title: '검증 항목 삭제', message: `'${cur.title}' 항목을 삭제할까요?`, okLabel: '삭제', danger: true }))) return;
    try {
      await api.masterDelete(TYPE, cur.id);
      toast('삭제되었습니다.', 'ok');
      cur = null;
      await load();
    } catch (err) { toast(err.message, 'err'); }
  }

  async function load(selectId = null, selectCode = null) {
    try { rows = (await api.masterList(TYPE)).rows || []; } catch (err) { rows = []; toast(err.message, 'err'); }
    const pick = rows.find((r) => (selectId && r.id === selectId) || (selectCode && r.code === selectCode)) || rows.find((r) => cur && r.id === cur.id) || rows[0];
    if (pick) edit(pick); else edit(null);
  }
  load();
}
