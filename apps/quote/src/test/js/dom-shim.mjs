// 브라우저 모듈(static/js)을 Node 에서 불러오기 위한 최소 가짜 DOM.
// 견적 계산(recalcBlocks 등)은 화면 없이 도는 순수 함수다 — 다만 같은 파일이 app.js · ui.js 를 불러오고,
// app.js 는 불러오자마자 bootstrap()(로그인 화면 그리기)을 돌린다. 그 부분이 터지지 않게만 받아 준다.
// 어떤 속성을 읽어도, 어떻게 불러도 다시 같은 가짜를 돌려주는 Proxy 하나로 window · document 를 흉내 낸다.

const any = () => {
  const fn = function () {};
  return new Proxy(fn, {
    get: (t, k) => {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined; // await 가 가짜를 Promise 로 착각하지 않게
      if (k in t) return t[k];
      return (t[k] = any());
    },
    set: (t, k, v) => { t[k] = v; return true; },
    apply: () => any(),
    construct: () => any(),
  });
};

const store = new Map();
globalThis.window = globalThis;
globalThis.document = any();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = { hash: '', href: 'http://localhost/quote2/', pathname: '/quote2/', search: '' };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
// 서버 호출은 하지 않는다 — app.js 의 bootstrap 이 부르는 API 는 실패로 끝난다(테스트와 무관)
globalThis.fetch = async () => { throw new Error('fetch disabled in tests'); };
process.on('unhandledRejection', () => {});

const STATIC = new URL('../../main/resources/static/js/', import.meta.url);
export const load = (path) => import(new URL(path, STATIC).href);
