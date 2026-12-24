// [결재요청] — 견적 한 건 또는 여러 건(복수안)을 결재 한 건으로 올린다(2026-12-24 사용자 요청). 견적 목록과 견적 작성 화면이 같이 쓴다.
//   견적마다 작성 화면과 같은 검사를 하고, 통과하면 상세내용 확인 창을 연다. 묶는 것은 그 창의 [확인 완료] 때다(취소하면 묶이지 않는다)
import { api } from '../../api.js';
import { h, openModal, toast } from '../../ui.js';
import { reopenSeal, sealPreview } from './quote-actions.js';
import { sealErrors } from './wizard/index.js';

// 이미 보낸 견적 — 신청 화면을 다시 열 수 있게 한다. 저장한 뒤라 바로 창을 열면 브라우저가 팝업으로 막을 수 있어 버튼으로 연다(2026-12-24)
function askReopen(quotes) {
  const open = h('button', { class: 'btn btn-primary', onclick: () => { m.close(); reopenSeal(quotes[0].id); } }, '신청 화면 열기');
  const m = openModal({
    title: '이미 결재요청한 견적입니다',
    body: h('div', { style: 'font-size:13px;line-height:1.7' },
      h('div', {}, `날인신청번호: ${quotes[0].seal_no || '-'}`),
      h('div', {}, `견적번호: ${quotes.map((q) => q.quote_no).join(', ')}`),
      h('div', { style: 'margin-top:8px' }, '새로 보내지 않고 인장시스템의 신청 화면을 다시 엽니다. 결재요청 이후 수정한 견적 내용은 그 신청에 반영되지 않습니다.')),
    footer: [h('button', { class: 'btn', onclick: () => m.close() }, '닫기'), open],
  });
}

// picked — 견적 id(고른 순서 = 안 순서). 이미 묶인 견적이 들어 있으면 그 묶음의 안을 모두 담는다. onSaved — 묶거나 보낸 뒤
export async function requestSeal(picked, onSaved) {
  try {
    const ids = [];
    for (const id of picked) for (const m of (await api.quoteBundle(id)).members) if (!ids.includes(m.id)) ids.push(m.id);
    const quotes = await Promise.all(ids.map(async (id) => (await api.getQuote(id)).quote));
    const sent = quotes.filter((q) => q.seal_no || q.seal_link);
    if (sent.length) {
      if (sent.length === quotes.length && quotes.every((q) => q.seal_link === quotes[0].seal_link)) return askReopen(quotes);
      toast(`이미 결재요청한 견적이 있습니다: ${sent.map((q) => `${q.quote_no} (${q.seal_no || '-'})`).join(', ')}`, 'err');
      return;
    }
    const errs = quotes.flatMap((q) => {
      if (String(q.quote_no).startsWith('IM') || !(q.blocks || []).length) return [`${q.quote_no}: 가져온 견적이거나 구 견적이라 결재요청할 수 없습니다.`];
      return sealErrors(q).map((t) => `${q.quote_no}: ${t}`);
    });
    if (errs.length) { toast(`결재요청할 수 없습니다.\n${errs.map((t) => `- ${t}`).join('\n')}`, 'err'); return; }
    if (ids.length > 1) await api.checkBundle(ids[0], ids); // 수신처가 다름 · 같은 견적의 차수 · 이미 보낸 견적 등
    await sealPreview({ id: ids[0] }, { detailOnly: true, confirm: true, ids, onSaved });
  } catch (err) { toast(err.message, 'err'); }
}
