// 오늘의 경제·부동산 뉴스 페이지 생성기
// 언론사 RSS에서 제목·링크·시간만 가져와 news/index.html을 만듭니다.
// 기사 본문이나 요약문은 가져오지 않습니다(저작권). 설명 문장은 이 스크립트가 직접 씁니다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { buildQuiz } from './build-quiz.mjs';

const FEEDS = [
  ['연합뉴스', 'https://www.yna.co.kr/rss/economy.xml'],
  ['한국경제', 'https://www.hankyung.com/feed/economy'],
  ['한국경제', 'https://www.hankyung.com/feed/realestate'],
  ['한국경제', 'https://www.hankyung.com/feed/finance'],
  ['매일경제', 'https://www.mk.co.kr/rss/30100041/'],
  ['매일경제', 'https://www.mk.co.kr/rss/50300009/'],
  ['구글뉴스', 'https://news.google.com/rss/search?q=%EB%B6%80%EB%8F%99%EC%82%B0+OR+%EC%B2%AD%EC%95%BD+OR+%EA%B8%88%EB%A6%AC+when:1d&hl=ko&gl=KR&ceid=KR:ko'],
  ['구글뉴스', 'https://news.google.com/rss/search?q=%EC%9C%A1%EC%95%84%ED%9C%B4%EC%A7%81+OR+%EC%97%B0%EB%B4%89+OR+%EC%B5%9C%EC%A0%80%EC%9E%84%EA%B8%88+OR+%EA%B5%AD%EB%AF%BC%EC%97%B0%EA%B8%88+when:1d&hl=ko&gl=KR&ceid=KR:ko'],
];

// 분류: 위에서부터 먼저 걸리는 쪽으로 들어감
const CATS = [
  { id: 'rate', name: '금리·대출', kw: ['금리', '대출', '주담대', '한국은행', /(^|[^신])한은(?!행)/, '기준금리', 'DSR', 'LTV', '예금', '적금', '연준', 'Fed', 'FOMC'],
    about: '금리가 움직이면 대출 이자와 예금 이자가 함께 바뀌어요. 주택담보대출·신용대출이 있다면 변동금리 적용 시점을 확인해 보세요.' },
  { id: 'house', name: '부동산·청약', kw: ['부동산', '아파트', '청약', '분양', '집값', '전세', '월세', '주택', '재건축', '재개발', '매매', '임대', '공시가', '종부세', '양도세', '취득세', 'LH', '입주'],
    about: '청약은 무주택 기간, 부양가족 수, 통장 가입 기간으로 가점이 정해져요. 관심 단지의 모집 공고 일정과 자격 조건을 먼저 확인하세요.' },
  { id: 'work', name: '월급·세금·연금', kw: ['연봉', '월급', '임금', '최저임금', '소득세', '연말정산', '세금', '국민연금', '건강보험', '고용보험', '4대보험', '퇴직', '일자리', '고용', '취업', '실업'],
    links: [['/salary/', '연봉 실수령액 계산기']],
    about: '세율이나 4대보험 요율이 바뀌면 같은 연봉이라도 통장에 들어오는 돈이 달라져요. 내 월급이 얼마나 바뀌는지 계산기로 바로 확인할 수 있어요.' },
  { id: 'family', name: '육아·출산·복지', kw: ['육아', '출산', '저출생', '저출산', '부모급여', '아동수당', '육아휴직', '보육', '어린이집', '신혼', '난임', '돌봄', '복지'],
    links: [['/parental-leave/', '육아휴직 급여 계산기']],
    about: '육아휴직 급여는 통상임금과 휴직 개월 수에 따라 달라지고, 부모가 함께 쓰면 상한액이 올라가요. 내 경우 얼마를 받는지 계산해 보세요.' },
  { id: 'market', name: '증시·환율', kw: ['코스피', '코스닥', '증시', '주가', '환율', '달러', '원화', '엔화', '비트코인', '가상자산', 'ETF', '펀드', '채권', '반도체'],
    about: '주가와 환율은 하루에도 크게 움직여요. 투자 판단은 한 가지 뉴스보다 여러 지표를 함께 보고 하는 게 좋아요.' },
  { id: 'etc', name: '그 밖의 경제', kw: [],
    about: '물가, 수출, 기업 소식처럼 생활비와 일자리에 영향을 주는 경제 소식이에요.' },
];
// 계산기 링크는 분류와 상관없이 제목에 이런 말이 있으면 기사 옆에도 붙임
const ITEM_LINKS = [
  [['연봉', '월급', '실수령', '최저임금', '소득세', '국민연금', '건강보험료', '4대보험', '연말정산'], '/salary/', '실수령액 계산'],
  [['육아휴직', '육아 휴직', '출산휴가', '부모급여', '6+6'], '/parental-leave/', '육아휴직 급여 계산'],
];
// 스포츠·연예 연봉 기사 등 빼기
const SKIP = ['KBO', 'FA ', '구단', '야구', '축구', '농구', '배구', '골프', '리그', '연봉킹', '선수', '감독', '연예', '칼럼]', '[표]', '[포토]', '[게시판]'];
const MAX_PER_CAT = 10;
const MAX_AGE_H = 36;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const decode1 = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ').trim();
const decode = s => { let a = s, b; do { b = a; a = decode1(b); } while (a !== b); return a; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? decode(m[1]) : ''; };

async function fetchFeed([src, url]) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; zeus-news/1.0)' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await res.text();
    const items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(m => m[0]);
    const out = [];
    for (const it of items) {
      let title = tag(it, 'title');
      let link = tag(it, 'link') || (it.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
      const when = new Date(tag(it, 'pubDate') || tag(it, 'dc:date') || Date.now());
      let source = src;
      if (src === '구글뉴스') {
        const s = tag(it, 'source');
        if (s) source = s;
        title = title.replace(/\s+-\s+[^-]+$/, '');
      }
      if (!title || !/^https?:\/\//.test(link)) continue;
      out.push({ g: src === '구글뉴스' ? 1 : 0, title, link, when: isNaN(when) ? new Date() : when, source });
    }
    console.log(`${src} ${url} → ${out.length}건`);
    return out;
  } catch (e) {
    console.log(`실패: ${src} ${url} (${e.message})`);
    return [];
  }
}

const norm = t => t.replace(/\[[^\]]*\]|\([^)]*\)|[^가-힣a-zA-Z0-9]/g, '').slice(0, 24);
const fmtKST = (d, opt) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', ...opt }).format(d);

const now = new Date();
const all = (await Promise.all(FEEDS.map(fetchFeed))).flat()
  .filter(x => now - x.when < MAX_AGE_H * 3600e3 && x.when - now < 3600e3)
  .filter(x => !SKIP.some(k => x.title.includes(k)))
  // 언론사 RSS 기사를 먼저, 구글뉴스 검색 결과는 뒤로
  .sort((a, b) => (a.g - b.g) || (b.when - a.when));

const seen = new Set();
const items = all.filter(x => { const k = norm(x.title); if (seen.has(k)) return false; seen.add(k); return true; });

if (items.length < 5) {
  console.log(`기사가 ${items.length}건뿐이라 페이지를 바꾸지 않습니다.`);
  process.exit(0);
}

const groups = CATS.map(c => ({ ...c, list: [] }));
for (const it of items) {
  const g = groups.find(c => c.kw.some(k => k instanceof RegExp ? k.test(it.title) : it.title.includes(k))) || groups.at(-1);
  g.total = (g.total || 0) + 1;
  if (g.list.length < MAX_PER_CAT) g.list.push(it);
}
const shown = groups.filter(g => g.list.length);

// 분류별로 자주 나온 말 뽑기 (자체 요약 문장용)
const STOP = new Set(['정부', '올해', '내년', '오늘', '지난', '관련', '이번', '위해', '대해', '것으로', '했다', '한다', '있다', '없다', '종합', '속보', '단독', '포토', '영상', '기자']);
function topWords(list, cat) {
  const cnt = new Map();
  for (const { title } of list) {
    const words = new Set(title.replace(/\[[^\]]*\]/g, ' ').split(/[^가-힣A-Za-z0-9+]+/)
      .map(w => w.replace(/(으로|에서|에게|까지|부터|이다|은|는|이|가|을|를|의|에|도|만|과|와|로)$/, ''))
      .filter(w => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)));
    for (const w of words) cnt.set(w, (cnt.get(w) || 0) + 1);
  }
  return [...cnt].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
}
function summary(g) {
  const w = topWords(g.list, g);
  const head = `${g.name} 소식 ${g.list.length}건을 모았어요.`;
  const mid = w.length ? ` 오늘은 ${w.map(x => `‘${x}’`).join(', ')} 이야기가 여러 번 나왔어요.` : '';
  return head + mid + ' ' + g.about;
}

const dateStr = fmtKST(now, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
const timeStr = fmtKST(now, { hour: 'numeric', minute: '2-digit' });
const isoDate = fmtKST(now, { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\.\s?/g, '-').replace(/-$/, '');
const counts = shown.map(g => `${g.name} ${g.list.length}건`).join(', ');

const itemHTML = it => {
  const ext = ITEM_LINKS.find(([kw]) => kw.some(k => it.title.includes(k)));
  return `<li><a class="t" href="${esc(it.link)}" target="_blank" rel="noopener nofollow">${esc(it.title)}</a>
<span class="m">${esc(it.source)} · ${esc(fmtKST(it.when, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${ext ? ` · <a class="calc" href="${ext[1]}">${ext[2]} →</a>` : ''}</span></li>`;
};

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>오늘의 경제·부동산 뉴스 (${esc(dateStr)}) | 금리·청약·월급 소식 한눈에</title>
<link rel="canonical" href="https://zeus.ai.kr/news/">
<meta name="description" content="${esc(dateStr)} 경제·부동산 뉴스를 금리·대출, 부동산·청약, 월급·세금, 육아·복지로 나눠 매일 아침 정리합니다. ${esc(counts)}.">
<meta property="og:title" content="오늘의 경제·부동산 뉴스 (${esc(dateStr)})">
<meta property="og:description" content="금리, 청약, 월급, 육아휴직 소식을 매일 아침 한눈에.">
<meta property="og:url" content="https://zeus.ai.kr/news/">
<meta property="og:type" content="website">
<meta property="og:image" content="https://zeus.ai.kr/og/news.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="생활 계산기 모음">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="google-adsense-account" content="ca-pub-1412272023846411">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1412272023846411" crossorigin="anonymous"></script>
<style>
a{color:var(--ac)}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}
h1{font-size:clamp(28px,4.4vw,40px);line-height:1.25;font-weight:800;margin:44px 0 10px;letter-spacing:-.04em}
.lead{color:var(--sub);margin:0 0 20px}
.sum{background:var(--soft);color:var(--sub);border-radius:16px;padding:16px 18px;margin:0 0 12px;font-size:15px}
.sum b{color:var(--ink)}
.cta{display:inline-block;margin:10px 8px 0 0;background:var(--ac);color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:9px 16px;border-radius:10px}
.cta:hover{background:var(--ac-ink)}
nav.jump{display:flex;gap:8px;margin:16px 0 4px;overflow-x:auto;scrollbar-width:none;position:sticky;top:61px;z-index:5;background:var(--bg);padding:8px 0}
nav.jump::-webkit-scrollbar{display:none}
nav.jump a{flex:none;background:var(--card);color:var(--sub);text-decoration:none;font-weight:600;font-size:14px;padding:8px 14px;border-radius:999px;box-shadow:var(--sh)}
nav.jump a:hover{color:var(--ink)}
section{background:var(--card);border-radius:var(--r);padding:28px 28px 12px;margin-top:16px;box-shadow:var(--sh);scroll-margin-top:120px}
h2{font-size:21px;font-weight:800;letter-spacing:-.03em;line-height:1.3;margin:0 0 14px;display:flex;align-items:center;gap:8px}
h2 span{font-size:13px;font-weight:700;color:var(--ac);background:var(--soft);border-radius:999px;padding:2px 9px;letter-spacing:0}
ul{list-style:none;margin:0;padding:0}
li{padding:14px 0;border-bottom:1px solid var(--ln)}
li:last-child{border-bottom:0}
li a.t{color:var(--ink);text-decoration:none;font-weight:600;font-size:16.5px;line-height:1.5;display:block}
li a.t:hover{color:var(--ac)}
.m{display:block;font-size:13px;color:var(--mut);margin-top:3px}
.m a.calc{font-weight:700;text-decoration:none}
.note{font-size:13px;color:var(--mut);margin:28px 4px}
footer{max-width:820px;margin:0 auto;padding:24px 20px 44px;border-top:1px solid var(--ln);font-size:14px;color:var(--mut)}
footer .wrap{padding:0}
footer a{color:var(--sub);text-decoration:none}
@media(max-width:600px){h1{margin-top:30px}section{padding:22px 18px 8px;margin-inline:-8px}nav.jump{top:96px}}
</style>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;700&display=swap">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<header class="gnb"><div class="gnb-in"><a class="gnb-logo" href="/">생활 계산기 모음</a><nav aria-label="정보 메뉴"><a href="/">계산기</a><a href="/news/" aria-current="page">경제 뉴스</a><a href="/quiz/">경제 퀴즈</a></nav><div class="zone" role="navigation" aria-label="정보와 게임 전환"><a href="/" aria-current="true">정보</a><a href="/games/">게임</a></div></div></header>
<main class="wrap">
<h1>오늘의 경제·부동산 뉴스</h1>
<p class="lead">${esc(dateStr)} ${esc(timeStr)} 기준, 지난 하루 동안 나온 경제·부동산 소식을 주제별로 모았어요. (${esc(counts)}) 제목을 누르면 언론사 원문으로 이동해요.</p>
<p class="sum"><b>🧠 오늘 뉴스로 만든 경제 퀴즈 5문제</b>, 1분이면 풀어요. <a class="cta" href="/quiz/">오늘의 경제 퀴즈 풀기 →</a></p>
<nav class="jump">${shown.map(g => `<a href="#${g.id}">${esc(g.name)}</a>`).join('')}</nav>
${shown.map(g => `<section id="${g.id}">
<h2>${esc(g.name)} <span>${g.list.length}</span></h2>
<p class="sum">${esc(summary(g))}${g.links ? '<br>' + g.links.map(([u, t]) => `<a class="cta" href="${u}">${esc(t)} →</a>`).join('') : ''}</p>
<ul>
${g.list.map(itemHTML).join('\n')}
</ul>
</section>`).join('\n')}
<p class="note">마지막 업데이트: ${esc(dateStr)} ${esc(timeStr)} (한국시간). 기사 제목과 링크는 각 언론사 RSS에서 가져왔으며 기사 저작권은 해당 언론사에 있습니다. 주제별 설명은 이 사이트가 직접 작성한 것으로, 투자·법률 조언이 아닙니다.</p>
</main>
<footer><div class="wrap"><a href="/">생활 계산기 모음</a> · <a href="/quiz/">오늘의 경제 퀴즈</a> · <a href="/salary/">연봉 실수령액 계산기</a> · <a href="/parental-leave/">육아휴직 급여 계산기</a> · <a href="/about/">사이트 소개</a> · <a href="/privacy/">개인정보처리방침</a></div></footer>
</body>
</html>
`;

await mkdir(new URL('../news/', import.meta.url), { recursive: true });
await writeFile(new URL('../news/index.html', import.meta.url), html);
const smPath = new URL('../sitemap.xml', import.meta.url);
const sm = await readFile(smPath, 'utf8');
await buildQuiz({ groups, now, dateStr, isoDate, outUrl: new URL('../quiz/index.html', import.meta.url) });
await writeFile(smPath, sm.replace(/(<loc>https:\/\/zeus\.ai\.kr\/(?:news|quiz)\/<\/loc><lastmod>)[^<]*/g, `$1${isoDate}`));
console.log(`완료: ${items.length}건 중 ${shown.reduce((n, g) => n + g.list.length, 0)}건 표시 (${counts})`);
