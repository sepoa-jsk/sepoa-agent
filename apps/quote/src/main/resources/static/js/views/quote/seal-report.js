// 결재 상신용 보고내역(= 인장시스템 상세설명)의 원가 계산 · 자가점검 · 문구 — 화면(결재요청 창)은 quote-actions.js.
//   createPlan  : 견적 한 건의 원가 입력값과 계산. detailTemplate() 이 견적 한 건의 보고내역
//   bundleReport: 복수안 — 여러 견적을 의견 하나로 쓴다(2026-12-24 사용자 요청). 금액은 안별로 나란히 적고 합산하지 않는다(택일)
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tagOf = (q, t) => (String(q.memo || '').match(new RegExp(`\\[${t}\\]\\s*(.+)`)) || [])[1] || '';
const purposeOf = (q) => tagOf(q, '견적용도') || `${q.customer_name || ''} 견적`;
const authorOf = (q) => tagOf(q, '영업담당') || q.created_by_name || '(미입력)';
const todayText = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// 구축형태 이름 — 안 이름('1안 온프레미스 일시불')에 쓴다. 서버 QuoteBundle.label 과 같은 말
export const DEP = { ONPREM_LUMP: '온프레미스 일시불', ONPREM_INSTALL: '온프레미스 분납', ONPREM: '온프레미스', SAAS: '퍼블릭 클라우드', PCLOUD: '프라이빗 클라우드' };
export const planLabel = (i, q) => `${i + 1}안 ${q.quote_type === 'MAINT' ? '유지보수' : DEP[q.deployment] || ''}`.trim();
// 날인서류 이름(견적 한 건) — '온프레미스 일시불 견적서_고객사 전자구매_QT….pdf'. 복수안은 서버(SealController.docName)가 앞에 '1안'을 붙인다
const SOLUTION_NAME = { PROCURE: '전자구매', SEAL: '전자인장', EXPENSE: '경비관리' };
export const docName = (q) => `${`${planLabel(0, q).replace(/^1안 ?/, '')} 견적서`.trim()}_${`${q.customer_name || ''} ${SOLUTION_NAME[q.solution] || ''}`.trim()}_${q.quote_no}.pdf`.replace(/[\\/:*?"<>|]/g, '');

// 원가 · 보고내역(2026-12-10 사용자 요청 — '견적서 상신 결재상세내역' 양식 참고, 견적에 이미 있는 값은 다시 받지 않는다)
//   인력 유형(내부 · 외주 · 파트너사)마다 1 M/M 원가단가 × 실투입공수 = 투입원가.
//   견적금액(특별할인 · 절사 반영 일시불) − 솔루션 견적 소계 = 인건비 비용, 인건비 비용 − 투입원가 = 예상 이익.
//   실투입공수가 견적공수와 같거나 넘으면 사유가 필수다(보고내역에 들어간다).
export const KINDS = [['IN', '내부 인력', 8000000], ['OUT', '외주 인력', 6000000], ['PT', '파트너사', 10000000]];
export const PICK = [...KINDS, ['TK', '파트너사(턴키)', 10000000]];
const KIND_NAME = Object.fromEntries(PICK.map(([k, n]) => [k, n]));
export const KIND_RATE = Object.fromEntries(PICK.map(([k, , r]) => [k, r]));
export const mmText = (n) => (Math.round(n * 100) / 100).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '-');
// 보고내역은 원본 양식('견적서 상신 결재상세내역')과 같이 만 원 단위
const man = (v) => `${Math.round((Number(v) || 0) / 10000).toLocaleString('ko-KR')}만 원`;
const manRate = (v) => `${(Math.round((Number(v) || 0) / 100) / 100).toLocaleString('ko-KR')}만 원`;
const pct1 = (a, b) => `${(b > 0 ? (a / b) * 100 : 0).toFixed(1)}%`;
export const effortText = (c) => (c.effort === 'OVER' ? `견적공수 초과 +${mmText(c.diff)} M/M`
  : c.effort === 'EQUAL' ? '견적공수와 동일' : c.effort === 'OK' ? `견적공수 이내, 잔여 ${mmText(-c.diff)} M/M` : '공수 없음');
export const needReason = (c) => c.effort === 'OVER' || c.effort === 'EQUAL';
export const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
// 기준정보를 못 읽으면(표가 없는 DB 등) 원본 양식의 3개 항목으로 검사한다
export const SELF_RULE_KEYS = ['REQUIRED', 'EFFORT_REASON', 'COST_BASIS', 'PROFIT_POSITIVE', 'MIN_MARGIN'];
export const SELF_DEFAULT = [
  { title: '결재상신 필수 포함항목 기재 완료', rule_key: 'REQUIRED', level: 'BLOCK' },
  { title: '공수 관리 원칙 준수 (동일·초과 시 사유 명시)', rule_key: 'EFFORT_REASON', level: 'BLOCK' },
  { title: '원가 내역 및 산출 근거 타당성 검증', rule_key: 'COST_BASIS', level: 'BLOCK' },
];

const reportHtml = (secs) => `<p style="margin:0 0 14px 0;"><strong>[견적서 상신 결재상세내역 보고]</strong></p>`
  + secs.map(([t, items], i) => `<div style="margin-bottom:${i === secs.length - 1 ? 0 : 14}px;"><div><strong>${esc(t)}</strong></div>${
    items.map((x) => (typeof x === 'string' ? `<div>${esc(x)}</div>` : x.html)).join('')}</div>`).join('');

export function createPlan(q, selfItems = SELF_DEFAULT) {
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
    const author = authorOf(q);
    const today = todayText();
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
        `- 프로젝트/견적 건명: ${purposeOf(q)}`,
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
    return reportHtml(secs);
  }
  const reasonMissing = () => needReason(costCalc()) && !lines(cost.reason).length;
  return { q, id: q.id, totalMm, cost, monthlyType, labels, isTurnkey, costCalc, loadCost, costOut, autoBasis, basisText, kindMissing, reasonMissing, checks, verdict, detailTemplate };
}

// 복수안 통합 보고내역 — plans: createPlan 결과(안 순서). 특이사항은 한 번만 쓴다(1안의 값)
export function bundleReport(plans) {
  const uniq = (f) => [...new Set(plans.map(f))].join(', ');
  const name = (i) => planLabel(i, plans[i].q);
  const calc = plans.map((p) => p.costCalc());
  const cell = 'border:1px solid #DFE1E6;padding:4px 8px;';
  const row = (label, vals) => `<tr><td style="${cell}">${esc(label)}</td>${vals.map((v) => `<td style="${cell}text-align:right;">${esc(v)}</td>`).join('')}</tr>`;
  const table = `<table style="border-collapse:collapse;margin:4px 0;"><tbody><tr>${['구분', ...plans.map((_, i) => name(i))]
    .map((t) => `<th style="${cell}background:#F4F5F7;">${esc(t)}</th>`).join('')}</tr>${[
    row('초기 견적금액', calc.map((c) => man(c.amount))),
    ...(plans.some((p) => Number(p.q.monthly_total) > 0) ? [row('월 사용료', plans.map((p) => (Number(p.q.monthly_total) > 0 ? `월 ${man(p.q.monthly_total)}` : '-')))] : []),
    row('솔루션 비용', calc.map((c) => man(c.solution))),
    row('인건비(셋업비)', calc.map((c) => man(c.laborRev))),
    row('총 투입원가', calc.map((c) => man(c.total))),
    row('예상 이익', calc.map((c) => man(c.profit))),
    row('이익률 (견적금액 대비)', calc.map((c) => pct1(c.profit, c.amount))),
    row('이익률 (인건비 대비)', calc.map((c) => pct1(c.profit, c.laborRev))),
  ].join('')}</tbody></table>`;
  const notes = lines(plans[0].cost.notes);
  const secs = [
    ['1. 기본 정보', [
      `- 구분: ${uniq((p) => p.labels.dep)} / ${uniq((p) => p.labels.dev)} / ${uniq((p) => p.labels.sol)}`,
      `- 프로젝트/견적 건명: ${[...new Set(plans.map((p) => purposeOf(p.q)))].join(' / ')} (${plans.length}개 안, 고객사 택일)`,
      `- 견적번호: ${plans.map((p, i) => `${i + 1}안 ${p.q.quote_no}`).join(' / ')}`,
      `- 기안/담당자: ${uniq((p) => authorOf(p.q))} (작성일: ${todayText()})`]],
    ['2. 특이사항', (notes.length ? notes : ['특이사항 없음']).map((t) => `- ${t}`)],
    ['3. 견적 및 손익 요약 (부가세 별도)', [{ html: table },
      '- 인건비(셋업비) = 초기 견적금액 − 솔루션 비용, 예상 이익 = 인건비(셋업비) − 총 투입원가. 택일하는 안이라 합산하지 않습니다.']],
    ['4. 공수 및 인력 투입 내역 (M/M 기준)', plans.flatMap((p, i) => [
      `- ${name(i)}: 견적공수 ${mmText(p.totalMm)} M/M / 총 실투입공수 ${mmText(calc[i].mm)} M/M / 총 투입원가 ${man(calc[i].total)}`,
      ...calc[i].rows.filter((r) => r.mm > 0).map((r) => `  · ${r.name || '인력 유형 미선택'} ${mmText(r.mm)} M/M × 1 M/M 단가 ${manRate(r.rate)} = ${man(r.cost)}`)])],
  ];
  // 공수 초과 · 동일 사유는 그런 안만 적는다. 자동으로 쓴 산출 근거가 '5번 사유'를 가리키므로 번호는 늘 5번이다
  const reasons = plans.flatMap((p, i) => (needReason(calc[i]) || lines(p.cost.reason).length
    ? (lines(p.cost.reason).length ? lines(p.cost.reason) : ['미기재 (사유 입력 필요)']).map((x) => `- ${i + 1}안 (${effortText(calc[i])}): ${x.replace(/^[-•]\s*/, '')}`) : []));
  if (reasons.length) secs.push(['5. 공수 관련 사유', reasons]);
  secs.push([`${secs.length + 1}. 검토 및 산출 근거`, plans.flatMap((p, i) => [
    `- ${name(i)} 자가점검 판정: ${p.verdict(calc[i])[0]}`,
    ...lines(p.basisText()).map((x) => `  ${/^[-•]/.test(x) ? x : `• ${x}`}`)])]);
  return reportHtml(secs);
}
