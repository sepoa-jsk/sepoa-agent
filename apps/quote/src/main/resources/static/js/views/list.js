// 견적 목록 — SingleSuite L1 조회형 (툴바 + 명세바 + 그리드 상자). toray 적용 화면 기준.
//   툴바 좌: Search (입력하면 바로 걸린다) → 필터(상세 검색) · 상태 — 상자 버튼
//   툴바 우: 신규 · 수정 · 차수 추가 · 삭제 — 수정 · 차수 추가는 선택 1건, 삭제는 선택한 견적 전부(확인 후)
//   차수(V11): 같은 건(1차 · 2차 …)은 붙어서 나온다(서버 정렬). 차수 칸이 없는 DB 에서는 모두 1차
//   건수: 툴바 아래 상태별 건수 줄 (전체 n  작성중 n …)
//   상세 검색(2026-11-03): 담당자(작성자) · 구축형태 · 견적일(기간) · 고객사 · 견적번호.
//   관리자는 전체를, 일반 사용자는 처음에 본인이 작성한 견적만 본다(담당자 = 본인). 필터에서 담당자를 '전체'로 바꾸면 모두 본다
import { api } from '../api.js';
import { h, won, toast, clear, debounce, resizableColumns, confirmModal, openModal } from '../ui.js';
import { reviseQuote, downloadSealDoc, reopenSeal } from './quote/quote-actions.js';
import { openBundle } from './quote/bundle.js';
import { requestSeal } from './quote/seal-request.js';
import { clearNewQuote } from './quote/wizard/index.js';
import { store } from '../app.js';

const STATUS = { DRAFT: '작성중', SENT: '발송', WON: '수주', LOST: '실주' };
const STATUS_OPTS = [['', '전체'], ...Object.entries(STATUS)];
// 구축형태 조건 — 구축형은 일시불 · 분납을 함께 찾는다(서버가 ONPREM → ONPREM_*)
const DEP_OPTS = [['', '전체'], ['ONPREM', '온프레미스'], ['SAAS', '퍼블릭 클라우드'], ['PCLOUD', '프라이빗 클라우드']];
const DEP = { ONPREM_LUMP: '온프레미스 일시불', ONPREM_INSTALL: '온프레미스 분납', ONPREM: '온프레미스', SAAS: '퍼블릭 클라우드', PCLOUD: '프라이빗 클라우드' };
// 견적용도는 메모의 [견적용도] 줄이다
const purposeOf = (memo) => (String(memo || '').match(/\[견적용도\]\s*(.+)/) || [])[1] || '';
// 칸 너비 고정 — 한 칸(고객사)이 남는 폭을 다 먹지 않게. 선택 칸 60px
const COLS = [
  ['선택', 60], ['고객사', 200], ['견적용도', 340], ['견적일자', 100], ['견적번호', 160], ['차수', 80], ['솔루션', 100], ['구축형태', 140],
  ['공급가액', 130], ['부가세', 110], ['합계금액', 130], ['월사용료', 120], ['상태', 80], ['날인신청번호', 150], ['결재상태', 110], ['날인문서', 90], ['작성자', 90],
];
// 인장시스템 결재상태(SM_STATUS) 이름 — 명세 ver1.3 '날인신청 상태코드'
const SEAL_STATUS = { T: '임시저장', I: '결재요청', R: '결재반려', CW: '전자날인 대기', CP: '전자날인 처리중', CF: '전자날인 실패',
  SCF: '계약 생성 실패', C: '완료', DW: '검수요청', DR: '검수반려', DC: '검수완료' };
const PAGE_SIZE = 100; // API 최대치. 넘칠 때만 아래에 페이지 이동이 나온다

// 'YYYY-MM-DD' → 'YYYY/MM/DD' (SingleSuite 날짜 표기)
const ymd = (d) => (d ? String(d).slice(0, 10).replace(/-/g, '/') : '');

// 견적번호처럼 보이면 견적번호로, 아니면 고객사명으로 찾는다
const looksLikeQuoteNo = (s) => /^(qt|s)?\d/i.test(s);

const icon = {
  search: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  filter: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18l-7 8v7l-4 2v-9z"/></svg>',
  status: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="10" width="4" height="11"/><rect x="10" y="4" width="4" height="17"/><rect x="17" y="13" width="4" height="8"/></svg>',
};

export async function renderList(root) {
  // 일반 사용자는 처음에 본인 견적만(담당자 = 본인), 관리자는 전체(2026-11-03 사용자 요청)
  const me = store.user || {};
  const myOwner = me.role === 'ADMIN' || me.id == null ? '' : String(me.id);
  const state = { q: '', customer: '', quoteNo: '', status: '', owner: myOwner, dep: '', from: '', to: '', page: 1 };
  let owners = [];

  // ── 툴바 좌: Search ──
  const searchInput = h('input', {
    placeholder: 'Search',
    oninput: debounce(() => {
      const v = searchInput.value.trim();
      state.q = v;
      state.page = 1;
      load();
    }, 350),
  });
  const search = h('div', { class: 'ss-search' },
    searchInput,
    h('button', { class: 'ss-search__btn', 'aria-label': '검색', html: icon.search, onclick: () => load() }));

  // ── 필터: 상세 검색 팝오버 (담당자 · 구축형태 · 견적일 · 고객사 · 견적번호) ──
  const custInput = h('input', { class: 'ss-input' });
  const noInput = h('input', { class: 'ss-input' });
  const ownerSel = h('select', { class: 'ss-select', 'aria-label': '담당자' });
  const paintOwners = () => {
    clear(ownerSel).append(h('option', { value: '' }, '전체'),
      ...owners.map((u) => h('option', { value: String(u.id) }, (u.name || u.email) + (String(u.id) === String(me.id) ? ' (본인)' : ''))));
    // 본인이 아직 견적을 쓰지 않았으면 목록에 없다 — 본인 칸을 따로 둔다
    if (myOwner && !owners.some((u) => String(u.id) === myOwner)) ownerSel.append(h('option', { value: myOwner }, (me.name || me.email || '') + ' (본인)'));
    ownerSel.value = state.owner;
  };
  const depSel = h('select', { class: 'ss-select', 'aria-label': '구축형태' }, ...DEP_OPTS.map(([v, t]) => h('option', { value: v }, t)));
  const fromInput = h('input', { class: 'ss-input', type: 'date', 'aria-label': '견적일 시작', style: 'flex:1;min-width:0' });
  const toInput = h('input', { class: 'ss-input', type: 'date', 'aria-label': '견적일 끝', style: 'flex:1;min-width:0' });
  const syncInputs = () => {
    custInput.value = state.customer; noInput.value = state.quoteNo; ownerSel.value = state.owner;
    depSel.value = state.dep; fromInput.value = state.from; toInput.value = state.to;
  };
  // 견적일 두 칸(시작 ~ 끝)이 들어가도록 이 창만 조금 넓힌다
  const popover = h('div', { class: 'ss-popover', style: 'width:420px', hidden: true },
    h('div', { class: 'ss-popover__head' }, '상세 검색',
      h('button', { class: 'ss-popover__close', 'aria-label': '닫기', html: '&times;', onclick: () => { popover.hidden = true; } })),
    h('div', { class: 'ss-popover__body' },
      h('div', { class: 'ss-popover__actions' },
        h('button', { class: 'ss-btn ss-btn--save', onclick: () => {
          state.customer = custInput.value.trim();
          state.quoteNo = noInput.value.trim();
          state.owner = ownerSel.value; state.dep = depSel.value;
          state.from = fromInput.value; state.to = toInput.value;
          state.page = 1;
          popover.hidden = true;
          load();
        } }, '조회'),
        h('button', { class: 'ss-btn ss-btn--default', onclick: () => {
          Object.assign(state, { customer: '', quoteNo: '', owner: '', dep: '', from: '', to: '' });
          syncInputs();
          state.page = 1;
          load();
        } }, '초기화')),
      h('div', { class: 'ss-popover__row' }, h('label', {}, '담당자'), ownerSel),
      h('div', { class: 'ss-popover__row' }, h('label', {}, '구축형태'), depSel),
      h('div', { class: 'ss-popover__row' }, h('label', {}, '견적일'),
        h('div', { style: 'flex:1;min-width:0;display:flex;align-items:center;gap:4px' }, fromInput, '~', toInput)),
      h('div', { class: 'ss-popover__row' }, h('label', {}, '고객사'), custInput),
      h('div', { class: 'ss-popover__row' }, h('label', {}, '견적번호'), noInput)));
  const filterBtn = h('button', { class: 'ss-tbtn', onclick: (e) => { e.stopPropagation(); statusMenu.hidden = true; syncInputs(); popover.hidden = !popover.hidden; } },
    h('span', { class: 'ss-tbtn__ico--filter', html: icon.filter }), ' 필터');

  // ── 상태 드롭다운 ──
  const statusMenu = h('div', { class: 'ss-dropdown__menu', hidden: true });
  const statusBtn = h('button', { class: 'ss-tbtn', onclick: (e) => { e.stopPropagation(); popover.hidden = true; statusMenu.hidden = !statusMenu.hidden; } },
    h('span', { class: 'ss-tbtn__ico--status', html: icon.status }), ' 상태');
  const paintStatusMenu = () => {
    clear(statusMenu);
    for (const [v, label] of STATUS_OPTS) {
      statusMenu.appendChild(h('button', {
        class: 'ss-dropdown__item' + (state.status === v ? ' is-active' : ''),
        onclick: () => { state.status = v; state.page = 1; statusMenu.hidden = true; load(); },
      }, label));
    }
  };
  paintStatusMenu();

  // 팝오버·드롭다운 바깥을 누르면 닫는다
  const outside = (e) => {
    if (!root.isConnected) { document.removeEventListener('click', outside); return; }
    if (!popover.contains(e.target)) popover.hidden = true;
    if (!statusMenu.contains(e.target)) statusMenu.hidden = true;
  };
  document.addEventListener('click', outside);

  root.appendChild(h('div', { class: 'ss-toolbar' },
    search,
    h('div', { class: 'ss-toolbar__tools' },
      h('div', { class: 'ss-dropdown' }, filterBtn, popover),
      h('div', { class: 'ss-dropdown' }, statusBtn, statusMenu)),
    h('div', { class: 'ss-toolbar__spacer' }),
    h('div', { class: 'ss-actions' },
      h('button', { class: 'ss-btn ss-btn--save', onclick: () => { clearNewQuote(); location.hash = '#/quotes/new'; } }, '신규'),
      h('button', { class: 'ss-btn ss-btn--save', onclick: onEdit }, '수정'),
      h('button', { class: 'ss-btn ss-btn--save', onclick: onRevise }, '차수 추가'),
      h('button', { class: 'ss-btn ss-btn--save', onclick: onBundle }, '복수안 구성'), // 복수안(V48, 2026-12-22)
      h('button', { class: 'ss-btn ss-btn--save', onclick: onSeal }, '결재요청'), // 여러 건을 고르면 결재 한 건으로(2026-12-24)
      // 인장 동기화 — 전자인장시스템 데이터 가져오기(오픈 전 1회성, 관리자만. 2026-12-19 사용자 요청)
      me.role === 'ADMIN' ? h('button', { class: 'ss-btn ss-btn--secondary', onclick: openSealSync }, '인장 동기화') : null,
      h('button', { class: 'ss-btn ss-btn--save', onclick: onDelete }, '삭제'))));

  // ── 필터칩: 걸려 있는 조건이 있을 때만 ──
  const chips = h('div', { class: 'ss-chips' });
  root.appendChild(chips);

  // ── 상태별 건수 줄: 전체 n  작성중 n … — 누르면 그 상태로 거른다. 이 줄이 건수를 대신한다 ──
  const statusItems = h('div', { class: 'ss-statusbar__items' });
  root.appendChild(h('div', { class: 'ss-statusbar' }, statusItems));

  // ── 그리드 ──
  const tbody = h('tbody');
  let quotes = [];
  const picked = new Set(); // 선택한 견적 id
  const allBox = h('input', { type: 'checkbox', 'aria-label': '전체 선택', onchange: (e) => {
    picked.clear();
    if (e.target.checked) quotes.forEach((q) => picked.add(q.id));
    tbody.querySelectorAll('input[data-pick]').forEach((b) => { b.checked = e.target.checked; });
  } });
  const table = h('table', { class: 'ss-grid ss-grid--sized', style: `width:${COLS.reduce((a, [, w]) => a + w, 0)}px` },
    h('colgroup', {}, ...COLS.map(([, w]) => h('col', { style: `width:${w}px` }))),
    h('thead', {}, h('tr', {},
      h('th', { 'data-fixed': '' }, allBox), ...COLS.slice(1).map(([t]) => h('th', {}, t)))),
    tbody);
  root.appendChild(h('div', { class: 'ss-gridwrap ss-gridwrap--fill' }, table));
  resizableColumns(table, 'quote2:list-cols');

  const pager = h('div', { class: 'ss-pager', hidden: true });
  root.appendChild(pager);

  function paintChips() {
    clear(chips);
    const list = [];
    if (state.q) list.push(['검색어 ' + state.q, () => { state.q = ''; searchInput.value = ''; }]);
    if (state.customer) list.push(['고객사 ' + state.customer, () => { state.customer = ''; custInput.value = ''; }]);
    if (state.quoteNo) list.push(['견적번호 ' + state.quoteNo, () => { state.quoteNo = ''; noInput.value = ''; }]);
    if (state.status) list.push(['상태 ' + STATUS[state.status], () => { state.status = ''; }]);
    if (state.owner) {
      const u = owners.find((x) => String(x.id) === state.owner);
      const nm = state.owner === String(me.id) ? '본인' : (u && (u.name || u.email)) || state.owner;
      list.push(['담당자 ' + nm, () => { state.owner = ''; }]);
    }
    if (state.dep) list.push(['구축형태 ' + DEP_OPTS.find(([v]) => v === state.dep)[1], () => { state.dep = ''; }]);
    if (state.from || state.to) list.push([`견적일 ${ymd(state.from) || '처음'} ~ ${ymd(state.to) || '끝'}`, () => { state.from = ''; state.to = ''; }]);
    chips.hidden = !list.length;
    statusBtn.classList.toggle('is-active', !!state.status);
    filterBtn.classList.toggle('is-active', !!(state.customer || state.quoteNo || state.owner || state.dep || state.from || state.to));
    if (!list.length) return;
    chips.appendChild(h('span', {}, '필터 조건'));
    for (const [label, off] of list) {
      chips.appendChild(h('span', { class: 'ss-chip' }, label,
        h('span', { style: 'cursor:pointer', title: '제거', html: '&times;', onclick: () => { off(); state.page = 1; load(); } })));
    }
    chips.appendChild(h('span', { style: 'cursor:pointer', title: '전체 해제', html: '&#9003;', onclick: () => {
      Object.assign(state, { q: '', customer: '', quoteNo: '', status: '', owner: '', dep: '', from: '', to: '' });
      searchInput.value = ''; syncInputs();
      state.page = 1;
      load();
    } }));
  }

  const emptyRow = (text) => h('tr', {}, h('td', { colspan: COLS.length, class: 'ss-cell--empty' }, text));

  async function load() {
    paintChips();
    paintStatusMenu();
    clear(tbody).appendChild(emptyRow('불러오는 중...'));
    try {
      const cond = {};
      // Search 칸과 상세 검색이 같은 조건을 쓰면 상세 검색이 이긴다
      if (state.q) cond[looksLikeQuoteNo(state.q) ? 'quote_no' : 'customer'] = state.q;
      if (state.customer) cond.customer = state.customer;
      if (state.quoteNo) cond.quote_no = state.quoteNo;
      if (state.owner) cond.owner = state.owner;
      if (state.dep) cond.deployment = state.dep;
      if (state.from) cond.from = state.from;
      if (state.to) cond.to = state.to;
      const params = { ...cond, page: state.page, size: PAGE_SIZE };
      if (state.status) params.status = state.status;
      paintStatusCounts(cond);
      const r = await api.listQuotes(params);
      const total = r.total;
      quotes = r.quotes;
      picked.clear(); allBox.checked = false;
      clear(tbody);
      if (!quotes.length) tbody.appendChild(emptyRow('조회된 견적이 없습니다.'));
      const sealCells = {};
      const docCells = {};
      for (const q of quotes) {
        const open = () => { location.hash = `#/quotes/${q.id}`; };
        const purpose = purposeOf(q.memo);
        tbody.appendChild(h('tr', { class: 'is-clickable', onclick: open },
          // 선택 칸은 눌러도 상세로 가지 않는다
          h('td', { onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', 'data-pick': '', 'aria-label': '선택',
            onchange: (e) => { if (e.target.checked) picked.add(q.id); else picked.delete(q.id); allBox.checked = picked.size === quotes.length; } })),
          // 칸 순서 — 고객 · 견적용도 · 견적일자 · 견적번호 · 차수(2026-11-02 사용자 요청)
          h('td', { class: 'ss-cell--left', title: q.customer_name || '' }, q.customer_name || '-'),
          h('td', { class: 'ss-cell--left', title: purpose }, purpose),
          h('td', { class: 'ss-cell--date' }, ymd(q.quote_date)),
          h('td', { class: 'ss-cell--link' }, h('a', { href: `#/quotes/${q.id}` }, q.quote_no)),
          h('td', {}, `${q.revision || 1}차${q.bundle_id ? ` / ${q.bundle_no}안` : ''}`), // 복수안으로 묶인 견적은 안 번호도
          h('td', {}, store.solutionName(q.solution) || q.solution || ''),
          h('td', {}, DEP[q.deployment] || q.deployment || ''),
          h('td', { class: 'ss-cell--amount' }, won(q.supply_amount)),
          h('td', { class: 'ss-cell--amount' }, won(q.vat_amount)),
          h('td', { class: 'ss-cell--amount' }, won(q.total_amount)),
          // 월사용료 — 월정액(SaaS 등)이 없는 견적은 '-'
          h('td', { class: 'ss-cell--amount' }, Number(q.monthly_total) ? won(q.monthly_total) : '-'),
          h('td', { class: 'ss-cell--emphasis' }, STATUS[q.status] || q.status),
          // 날인신청번호 — 결재요청 때 인장시스템이 돌려준 번호(V23 seal_no, 2026-11-20 사용자 요청). 보내기 전이면 '-'
          //   누르면 인장시스템 날인요청 상세조회(명세 ver1.4 doDetail)를 창으로 보인다(2026-12-19 사용자 요청)
          h('td', q.seal_no ? { class: 'ss-cell--link', onclick: (e) => e.stopPropagation() } : {},
            q.seal_no ? h('a', { href: '#', title: '날인요청 상세조회', onclick: (e) => { e.preventDefault(); openSealInfo(q); } }, q.seal_no) : '-'),
          // 결재상태 — 마지막으로 읽은 값을 먼저 보이고, 아래에서 인장시스템에 다시 물어 바꾼다(2026-11-20 사용자 요청)
          (sealCells[q.id] = h('td', {}, q.seal_no ? (SEAL_STATUS[q.seal_status] || q.seal_status || '') : '-')),
          // 날인문서 — 날인이 끝난(완료 C) 견적만 인장시스템 파일다운로드(명세 ver1.4 doDownload)로 받는다(2026-12-19 사용자 요청)
          (docCells[q.id] = h('td', { onclick: (e) => e.stopPropagation() }, sealDocBtn(q, q.seal_status))),
          h('td', {}, q.created_by_name || '-')));
      }
      paintPager(total);
      refreshSealStatus(quotes.filter((q) => q.seal_no), sealCells, docCells);
    } catch (err) {
      clear(tbody).appendChild(emptyRow(err.message));
      toast(err.message, 'err');
    }
  }

  // 날인문서 칸 — 완료(C)면 [내려받기], 아니면 '-'
  function sealDocBtn(q, status) {
    if (!q.seal_no || status !== 'C') return '-';
    return h('button', { type: 'button', class: 'ss-btn ss-btn--secondary', style: 'height:26px;padding:0 10px;font-size:12px', title: '날인 완료 문서 내려받기',
      onclick: (e) => downloadSealDoc(q, e.currentTarget) }, '내려받기');
  }

  // 인장 동기화 창 — 날인신청번호(SM…)를 넣으면 한 건씩 인장시스템에서 읽어 온다(목록 조회가 없어 번호를 받아야 한다).
  //   번호를 비우면 임시저장 · 결재 진행 건의 결재상태만 맞춘다(완료 · 결재반려 제외, 2026-12-24). 10건씩 나눠 보내며 줄마다 결과를 보인다. 다시 돌려도 같은 결과
  function openSealSync() {
    const ACTION = { CREATED: '가져옴', UPDATED: '상태 갱신', SAME: '변동 없음', SKIPPED: '제외', NOT_FOUND: '미등록 번호', ERROR: '오류' };
    const input = h('textarea', { class: 'ss-input', rows: 6, style: 'width:100%;height:auto;padding:8px;font-family:inherit;line-height:1.6',
      placeholder: '한 줄에 한 건 — 날인신청번호 다음에 사용처(고객사)를 입력합니다\n예) SMR25021200116  CJ올리브네트웍스\n    SM261202000003' });
    const note = h('div', { style: 'margin:8px 0;font-size:12px;color:#667085;line-height:1.7' },
      '번호를 입력하지 않으면 임시저장 · 결재 진행 건의 결재상태만 갱신합니다(완료 · 결재반려 건은 제외). 번호를 입력하면 인장시스템의 완료 건(날인용도 견적서)을 견적 목록으로 가져오고 날인 완료본을 첨부로 보관합니다. 번호 뒤에 통합관리대장의 사용처를 입력하면 고객사로 등록하고, 고객사 마스터에 없으면 등록합니다.');
    const prog = h('div', { style: 'margin-top:8px;font-size:13px;font-weight:600' });
    const rows = h('tbody');
    const result = h('div', { class: 'ss-gridwrap', style: 'margin-top:8px;max-height:280px;overflow:auto;display:none' },
      h('table', { class: 'ss-grid', style: 'width:100%' },
        h('thead', {}, h('tr', {}, ...['날인신청번호', '결재상태', '처리', '견적번호', '고객사', '날인문서', '내용'].map((t) => h('th', {}, t)))), rows));
    const runBtn = h('button', { class: 'btn btn-primary', onclick: run }, '가져오기');
    const m = openModal({ title: '인장 동기화 — 전자인장시스템 데이터 가져오기', body: h('div', { style: 'font-size:13px' }, input, note, prog, result),
      footer: [runBtn, h('button', { class: 'btn', onclick: () => m.close() }, '닫기')] });
    m.back.querySelector('.modal').style.width = '860px';
    async function run() {
      // 줄마다 번호 하나 + (있으면) 사용처. 한 줄에 번호가 여럿이면 번호만 읽는다
      const customers = {};
      let nos = [];
      for (const line of input.value.split(/\r?\n/)) {
        const found = line.toUpperCase().match(/SMR?[0-9]{6,}/g) || [];
        nos.push(...found);
        if (found.length === 1) {
          const rest = line.slice(line.toUpperCase().indexOf(found[0]) + found[0].length).replace(/^[\s,;|]+/, '').trim();
          if (rest) customers[found[0]] = rest;
        }
      }
      nos = [...new Set(nos)];
      const typed = input.value.trim();
      if (typed && !nos.length) return toast('날인신청번호(SM…)를 찾지 못했습니다.', 'err');
      runBtn.disabled = true; input.disabled = true;
      try {
        if (!nos.length) nos = (await api.sealSyncOwn()).numbers || [];
        if (!nos.length) { prog.textContent = '동기화할 임시저장 · 결재 진행 건이 없습니다.'; return; }
        clear(rows); result.style.display = '';
        const count = {};
        const fills = []; // 가져온 견적(IM…) — 끝난 뒤 견적서를 읽어 금액 · 솔루션을 채운다
        for (let i = 0; i < nos.length; i += 10) {
          prog.textContent = `가져오는 중… ${Math.min(i + 10, nos.length)} / ${nos.length}`;
          let list;
          try { list = (await api.sealSync(nos.slice(i, i + 10), customers)).results || []; }
          catch (err) { list = nos.slice(i, i + 10).map((no) => ({ no, action: 'ERROR', message: err.message })); }
          for (const r of list) {
            count[r.action] = (count[r.action] || 0) + 1;
            const custTd = h('td', { class: 'ss-cell--left' }, r.customer || '-');
            const noteTd = h('td', { class: 'ss-cell--left' }, r.subject ? `${r.message} — ${r.subject}` : r.message || '');
            if (r.quoteId && String(r.quoteNo || '').startsWith('IM') && r.file && !/못|없습니다/.test(r.file)) fills.push({ r, custTd, noteTd });
            rows.appendChild(h('tr', {}, h('td', {}, r.no), h('td', {}, r.statusName || '-'),
              h('td', { style: r.action === 'ERROR' || r.action === 'NOT_FOUND' ? 'color:#D92D20;font-weight:600' : 'font-weight:600' }, ACTION[r.action] || r.action),
              h('td', {}, r.quoteNo || '-'), custTd, h('td', { class: 'ss-cell--left' }, r.file || '-'), noteTd));
          }
        }
        // 견적서 읽기 — 한 건에 십몇 초(AI). 한 건씩 차례로
        let filled = 0;
        for (let i = 0; i < fills.length; i++) {
          const { r, custTd, noteTd } = fills[i];
          prog.textContent = `견적서 읽는 중… ${i + 1} / ${fills.length} (${r.quoteNo})`;
          try {
            const f = await api.sealSyncFill(r.quoteId);
            if (f.customer) custTd.textContent = f.customer;
            noteTd.textContent = [store.solutionName(f.solution) || f.solution, DEP[f.deployment] || f.deployment,
              f.onetime ? `공급가액 ${won(f.onetime)}` : '', f.monthly ? `월 ${won(f.monthly)}` : ''].filter(Boolean).join(' · ') || '견적서에서 읽은 값이 없습니다';
            filled++;
          } catch (err) {
            noteTd.textContent = `견적서 읽기 실패 — ${err.message}`;
            noteTd.style.color = '#D92D20';
          }
        }
        prog.textContent = `완료했습니다 — 전체 ${nos.length}건: ` + Object.entries(count).map(([k, n]) => `${ACTION[k] || k} ${n}`).join(' · ')
          + (fills.length ? ` / 견적서 읽기 ${filled} / ${fills.length}` : '');
        load();
      } catch (err) {
        prog.textContent = err.message;
      } finally {
        runBtn.disabled = false; input.disabled = false;
      }
    }
  }

  // 날인요청 상세조회 창 — 인장시스템이 지금 돌려주는 값(doDetail). 닿지 않으면 마지막으로 읽은 번호 · 상태만 보인다
  async function openSealInfo(q) {
    const body = h('div', { style: 'font-size:13px' }, '인장시스템에서 읽는 중…');
    const dlBtn = h('button', { class: 'btn', disabled: true, onclick: (e) => downloadSealDoc(q, e.currentTarget) }, '날인 문서 내려받기');
    const m = openModal({ title: `날인요청 상세조회 — ${q.seal_no}`, body,
      footer: [dlBtn, h('button', { class: 'btn btn-primary', onclick: () => m.close() }, '닫기')] });
    m.back.querySelector('.modal').style.width = '600px';
    try {
      const s = await api.sealInfo(q.id);
      if (!s || !s.no) { body.textContent = '결재요청을 보낸 기록이 없습니다.'; return; }
      const row = (k, v) => h('tr', {}, h('th', { style: 'width:130px;text-align:left;padding:7px 10px;background:#F8FAFC;border:1px solid #E4E7EC;font-weight:600;color:#475467' }, k),
        h('td', { style: 'padding:7px 10px;border:1px solid #E4E7EC' }, v || '-'));
      body.replaceChildren(
        h('table', { style: 'width:100%;border-collapse:collapse' },
          row('날인신청번호', s.no), row('결재상태', s.name || s.status), row('신청명', s.subject),
          row('신청자', s.requester ? `${s.requester}${s.requesterId ? ' ( ' + s.requesterId + ' )' : ''}` : ''),
          row('신청구분', s.applyType), row('전자/실물', s.medium), row('날인용도', s.use), row('첨부파일 연계번호', s.attachNo)),
        ...(s.live ? [] : [h('div', { style: 'margin-top:8px;color:#B54708;font-size:12px' }, '인장시스템에 연결하지 못해 마지막으로 읽은 번호 · 상태만 보입니다.')]));
      dlBtn.disabled = !s.downloadable;
      dlBtn.title = s.downloadable ? '' : '날인이 완료된 문서만 받을 수 있습니다';
    } catch (err) {
      body.textContent = err.message;
    }
  }

  // 결재상태 새로 읽기 — 날인신청번호가 있는 줄만, 4건씩 나눠 묻는다. 못 읽으면 마지막으로 읽은 값을 그대로 둔다
  async function refreshSealStatus(rows, cells, docCells = {}) {
    const queue = [...rows];
    const work = async () => {
      for (let q = queue.shift(); q; q = queue.shift()) {
        try {
          const r = await api.sealStatus(q.id);
          if (r && r.status && cells[q.id] && cells[q.id].isConnected) cells[q.id].textContent = r.name || r.status;
          if (r && r.status && docCells[q.id] && docCells[q.id].isConnected) docCells[q.id].replaceChildren(sealDocBtn(q, r.status));
        } catch { /* 그대로 둔다 */ }
      }
    };
    await Promise.all([work(), work(), work(), work()]);
  }

  // 상태별 건수 — 목록 API 가 상태별 집계를 주지 않으므로 상태마다 size=1 로 total 만 받는다.
  // 검색 조건은 같이 걸고 상태 조건만 바꾼다. 늦게 온 응답이 새 조건을 덮지 않게 차례 번호를 둔다
  let countSeq = 0;
  async function paintStatusCounts(cond) {
    const seq = ++countSeq;
    const totals = await Promise.all(STATUS_OPTS.map(([v]) =>
      api.listQuotes({ ...cond, ...(v ? { status: v } : {}), page: 1, size: 1 }).then((r) => r.total, () => '-')));
    if (seq !== countSeq) return;
    clear(statusItems);
    STATUS_OPTS.forEach(([v, label], i) => {
      statusItems.appendChild(h('button', {
        class: 'ss-statusbar__item' + (state.status === v ? ' is-active' : ''),
        onclick: () => { state.status = v; state.page = 1; load(); },
      }, label + ' ', h('b', {}, String(totals[i]))));
    });
  }

  // 수정 — 1건만. 블록형은 견적 작성 화면(수정 모드), 구 섹션형은 예전 편집 화면으로 간다(app.js openEdit)
  function onEdit() {
    if (picked.size !== 1) return toast(picked.size ? '수정은 한 건만 선택하세요.' : '수정할 견적을 선택하세요.', 'err');
    location.hash = `#/quotes/${[...picked][0]}/edit`;
  }

  // 차수 추가 — 1건만. 네고 요청이 오면 고른 견적의 내용으로 다음 차수를 만든다
  function onRevise() {
    if (picked.size !== 1) return toast(picked.size ? '차수 추가는 한 건만 선택하세요.' : '차수를 추가할 견적을 선택하세요.', 'err');
    const q = quotes.find((x) => x.id === [...picked][0]);
    if (q) reviseQuote(q);
  }

  // 안 묶기 — 고른 견적을 고른 순서대로 1안 · 2안 …으로 묶는다. 한 건만 골라도 창에서 더할 수 있다
  function onBundle() {
    if (!picked.size) return toast('복수안으로 구성할 견적을 선택하세요.', 'err');
    openBundle([...picked].map((id) => quotes.find((q) => q.id === id)).filter(Boolean), () => load());
  }

  // 결재요청 — 고른 견적을 고른 순서대로 1안 · 2안 …으로 해서 결재 한 건으로 올린다. 이미 보낸 견적이면 그 신청 화면을 다시 연다
  async function onSeal(e) {
    if (!picked.size) return toast('결재요청할 견적을 선택하세요.', 'err');
    const list = [...picked].map((id) => quotes.find((q) => q.id === id)).filter(Boolean);
    const sent = list.filter((q) => q.seal_no);
    if (sent.length) {
      if (sent.length === list.length && list.every((q) => q.seal_no === list[0].seal_no)) return reopenSeal(list[0].id);
      return toast(`이미 결재요청한 견적이 있습니다: ${sent.map((q) => `${q.quote_no} (${q.seal_no})`).join(', ')}`, 'err');
    }
    const btn = e.currentTarget;
    btn.disabled = true;
    try { await requestSeal(list.map((q) => q.id), () => load()); } finally { btn.disabled = false; }
  }

  async function onDelete() {
    if (!picked.size) return toast('삭제할 견적을 선택하세요.', 'err');
    const list = quotes.filter((q) => picked.has(q.id));
    const names = list.slice(0, 5).map((q) => `${q.quote_no}${q.customer_name ? ' ' + q.customer_name : ''}`).join(', ');
    const ok = await confirmModal({ title: '견적 삭제', danger: true, okLabel: '삭제',
      message: `${list.length}건을 삭제합니다. 되돌릴 수 없습니다.\n${names}${list.length > 5 ? ' 외 ' + (list.length - 5) + '건' : ''}` });
    if (!ok) return;
    let done = 0;
    try {
      for (const q of list) { await api.deleteQuote(q.id); done++; }
      toast(`${done}건을 삭제했습니다.`, 'ok');
    } catch (err) {
      toast(`${done}건 삭제 후 실패: ${err.message}`, 'err');
    }
    load();
  }

  function paintPager(total) {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    pager.hidden = pages <= 1;
    if (pager.hidden) return;
    clear(pager).append(
      h('button', { class: 'ss-btn ss-btn--default', disabled: state.page <= 1, onclick: () => { state.page--; load(); } }, '이전'),
      h('span', {}, `${state.page} / ${pages}`),
      h('button', { class: 'ss-btn ss-btn--default', disabled: state.page >= pages, onclick: () => { state.page++; load(); } }, '다음'));
  }

  // 담당자 목록을 받은 뒤 칩 이름이 보이게 다시 그린다(목록은 바로 불러온다)
  api.quoteOwners().then((r) => { owners = r.rows || []; paintOwners(); paintChips(); }).catch(() => paintOwners());
  load();
}
