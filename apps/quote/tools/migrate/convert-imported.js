// 가져온 견적(IM…) 일괄 이관 — 인장시스템에서 가져오기 → 현재 구조(블록 · 품목)로 변환.
//
// 운영 데이터는 건수가 많아 화면에서 한 건씩 누를 수 없다. 이 프로그램이 견적앱(Java)의 API 를 차례로 부른다.
// 변환 로직은 견적앱에 한 벌뿐이다(ImportedQuoteConverter) — 화면의 '구성 변환' 과 결과가 같다.
// DB 에 직접 붙지 않는다. 견적앱과 AI 엔진이 떠 있어야 한다.
//
// 사용 (apps/quote 에서):
//   node tools/migrate/convert-imported.js --dry-run                  대상만 본다(아무것도 바꾸지 않는다)
//   node tools/migrate/convert-imported.js                            아직 변환하지 않은 가져온 견적을 모두 변환
//   node tools/migrate/convert-imported.js --limit 20                 이번 실행에서 20건만
//   node tools/migrate/convert-imported.js --ids 168,174              그 견적만
//   node tools/migrate/convert-imported.js --force --ids 168          이미 변환한 건을 지우고 다시
//   node tools/migrate/convert-imported.js --numbers 대장.csv          먼저 인장시스템에서 가져온 뒤(10건씩) 변환
//       대장.csv — 한 줄에 "날인신청번호,사용처". 사용처는 없어도 된다. 머리줄 · 번호가 아닌 줄은 건너뛴다
//   --base http://127.0.0.1:3200/quote2    견적앱 주소(기본값. 환경변수 QUOTE_BASE)
//   --concurrency 2                        동시에 변환할 건수(기본 1). AI 호출이 한 건에 수십 초 걸린다
//   --no-convert                           --numbers 와 함께 — 가져오기만 하고 변환은 하지 않는다
//
// 인증: .env 의 API_KEY 를 X-API-Key 로 보낸다(apps/quote/.env, 없으면 apps/quote-legacy/.env).
// 중단 · 재실행: 중간에 끊어도 된다. 변환을 마친 건은 서버가 건너뛰므로 다시 실행하면 남은 건부터 이어진다.
// 결과: tools/migrate/reports/convert-<시각>.jsonl (한 줄에 한 건) — 경고가 붙은 건은 원본 견적서와 대조한다.
// 실패가 한 건이라도 있으면 종료코드 1.
//
// 위험도: 주의 (견적 머리 · 블록 · 품목을 쓴다. 운영에서는 백업 후, --limit 로 몇 건 먼저 돌려 본다)
const fs = require('fs');
const path = require('path');

for (const p of ['../../.env', '../../../quote-legacy/.env']) {
  const f = path.join(__dirname, p);
  if (fs.existsSync(f)) { require('dotenv').config({ path: f }); break; }
}

function parseArgs(argv) {
  const a = { base: process.env.QUOTE_BASE || 'http://127.0.0.1:3200/quote2', concurrency: 1, limit: 0, ids: null,
    force: false, dryRun: false, numbers: null, convert: true };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new Error(`${k} 에 값이 없습니다`); return argv[++i]; };
    if (k === '--base') a.base = val().replace(/\/+$/, '');
    else if (k === '--concurrency') a.concurrency = Math.max(1, Math.min(8, Number(val()) || 1));
    else if (k === '--limit') a.limit = Math.max(0, Number(val()) || 0);
    else if (k === '--ids') a.ids = val().split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
    else if (k === '--numbers') a.numbers = val();
    else if (k === '--force') a.force = true;
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--no-convert') a.convert = false;
    else throw new Error(`모르는 옵션: ${k}`);
  }
  return a;
}

// 대장 CSV → [{ no, customer }]. 번호 모양(SM… · SMR…)이 아닌 줄은 버린다. 같은 번호는 처음 것만
function parseLedger(text) {
  const seen = new Set();
  const out = [];
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const cells = line.split(/[,\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
    const no = (cells[0] || '').toUpperCase();
    if (!/^SMR?[0-9]{6,}$/.test(no) || seen.has(no)) continue;
    seen.add(no);
    out.push({ no, customer: cells[1] || '' });
  }
  return out;
}

// 변환 대상 고르기 — 견적서가 없는 건은 변환할 수 없어 따로 센다
function pickTargets(targets, { ids, force, limit }) {
  let list = targets;
  if (ids) list = list.filter((t) => ids.includes(Number(t.id)));
  const noFile = list.filter((t) => !Number(t.files));
  let todo = list.filter((t) => Number(t.files) && (force || !Number(t.blocks)));
  const done = list.filter((t) => Number(t.files) && Number(t.blocks)).length;
  if (limit) todo = todo.slice(0, limit);
  return { todo, noFile, done: force ? 0 : done };
}

function client(base, apiKey) {
  return async function call(method, p, body) {
    let res;
    try {
      res = await fetch(base + p, {
        method,
        headers: { 'X-API-Key': apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(150_000),
      });
    } catch (e) {
      if (e.name === 'TimeoutError') throw e;
      throw new Error(`견적앱에 연결하지 못했습니다 (${base}) — 서버가 떠 있는지 확인한다`);
    }
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text.slice(0, 200) }; }
    if (!res.ok) {
      const err = new Error(data.message || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data.error || '';
      throw err;
    }
    return data;
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = process.env.API_KEY || '';
  if (!apiKey) throw new Error('.env 에 API_KEY 가 없습니다 — 견적앱과 같은 값을 넣는다');
  const call = client(args.base, apiKey);

  const dir = path.join(__dirname, 'reports');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const reportPath = path.join(dir, `convert-${stamp}.jsonl`);
  let report = null;
  const record = (row) => {
    if (args.dryRun) return;
    if (!report) { fs.mkdirSync(dir, { recursive: true }); report = fs.openSync(reportPath, 'a'); }
    fs.writeSync(report, JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n');
  };
  const count = { imported: 0, importSkipped: 0, importFailed: 0, converted: 0, same: 0, warned: 0, failed: 0 };

  // ── 1단계: 인장시스템에서 가져오기(선택) ──
  if (args.numbers) {
    const ledger = parseLedger(fs.readFileSync(args.numbers, 'utf8'));
    console.log(`가져오기 대상 ${ledger.length}건 (${args.numbers})`);
    if (!args.dryRun) {
      for (let i = 0; i < ledger.length; i += 10) {
        const chunk = ledger.slice(i, i + 10);
        const customers = Object.fromEntries(chunk.filter((c) => c.customer).map((c) => [c.no, c.customer]));
        let results;
        try { ({ results } = await call('POST', '/api/seal-sync', { numbers: chunk.map((c) => c.no), customers })); }
        catch (e) { results = chunk.map((c) => ({ no: c.no, action: 'ERROR', message: e.message })); }
        for (const r of results || []) {
          record({ step: 'import', ...r });
          if (r.action === 'CREATED' || r.action === 'UPDATED') count.imported++;
          else if (r.action === 'ERROR') count.importFailed++;
          else count.importSkipped++;
        }
        console.log(`  가져오기 ${Math.min(i + 10, ledger.length)} / ${ledger.length}`);
      }
    }
  }

  // ── 2단계: 현재 구조로 변환 ──
  if (args.convert) {
    const { targets } = await call('GET', '/api/seal-sync/targets');
    const { todo, noFile, done } = pickTargets(targets, args);
    console.log(`가져온 견적 ${targets.length}건 — 변환할 것 ${todo.length} · 이미 변환 ${done} · 견적서 없음 ${noFile.length}`);
    if (args.dryRun) {
      for (const t of todo) console.log(`  ${t.id}\t${t.quote_no}\t${t.customer_name || ''}`);
    } else {
      let next = 0;
      const worker = async () => {
        for (;;) {
          const t = todo[next++];
          if (!t) return;
          const started = Date.now();
          let row;
          try {
            let r;
            try { r = await call('POST', `/api/seal-sync/convert/${t.id}${args.force ? '?force=true' : ''}`); }
            catch (e) {
              // AI 엔진 일시 오류(502 · 시간 초과)는 한 번 더 — 읽지 못하는 견적서(409)는 다시 해도 같다
              if (e.status !== 502 && e.name !== 'TimeoutError') throw e;
              r = await call('POST', `/api/seal-sync/convert/${t.id}${args.force ? '?force=true' : ''}`);
            }
            row = { step: 'convert', ok: true, ...r };
            if (r.action === 'SAME') count.same++;
            else { count.converted++; if ((r.warnings || []).length) count.warned++; }
          } catch (e) {
            row = { step: 'convert', ok: false, quoteId: t.id, quoteNo: t.quote_no, error: e.code || String(e.status || e.name), message: e.message };
            count.failed++;
          }
          record({ ...row, seconds: Math.round((Date.now() - started) / 1000) });
          const n = count.converted + count.same + count.failed;
          console.log(`  [${n}/${todo.length}] ${t.quote_no} — ${row.ok ? row.message : '실패: ' + row.message}`);
        }
      };
      await Promise.all(Array.from({ length: args.concurrency }, worker));
    }
  }

  if (report) fs.closeSync(report);
  if (args.dryRun) { console.log('dry-run — 바꾼 것이 없습니다.'); return 0; }
  console.log(`\n가져오기: ${count.imported} · 건너뜀 ${count.importSkipped} · 실패 ${count.importFailed}`);
  console.log(`변환: ${count.converted} (확인 필요 ${count.warned}) · 이미 변환 ${count.same} · 실패 ${count.failed}`);
  if (report) console.log(`결과 파일: ${reportPath}`);
  return count.failed || count.importFailed ? 1 : 0;
}

module.exports = { parseArgs, parseLedger, pickTargets };

if (require.main === module) {
  // process.exit() 를 부르지 않는다 — Windows 에서 fetch 연결을 닫는 중에 끊으면 libuv 가 죽으며 종료코드가 127 이 된다
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
