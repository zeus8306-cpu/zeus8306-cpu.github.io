// 오늘의 경제 퀴즈 페이지 생성기
// build-news.mjs가 모은 기사 제목과 분류로 매일 5문제를 만들어 quiz/index.html에 넣습니다.
// 유료 AI 없이 동작합니다. 기사 본문은 쓰지 않고 제목과 링크만 씁니다.
import { writeFile, mkdir } from 'node:fs/promises';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 날짜로 정해지는 난수 (같은 날엔 늘 같은 퀴즈)
function rng(seedStr) {
  let h = 2166136261;
  for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// 받침에 따라 '이에요/예요'
const jong = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0; };
const ieyo = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? '이에요' : '예요') : '예요'; };

// 빈칸 문제에 쓸 경제 용어 (긴 것부터 맞춤)
const TERMS = {
  rate: ['기준금리', '주담대', '금리', '대출', '예금', '적금', 'DSR', 'LTV', '한국은행', '연준', 'FOMC', '가계부채', '이자'],
  house: ['아파트', '청약', '분양', '집값', '전세', '월세', '재건축', '재개발', '공시가격', '종부세', '양도세', '취득세', '부동산', '주택', '입주', '매매', '임대'],
  work: ['최저임금', '연말정산', '국민연금', '건강보험', '고용보험', '퇴직연금', '소득세', '연봉', '월급', '임금', '일자리', '고용', '취업', '실업'],
  family: ['육아휴직', '부모급여', '아동수당', '저출생', '출산', '어린이집', '돌봄', '신혼부부', '보육'],
  market: ['코스피', '코스닥', '증시', '주가', '환율', '달러', '엔화', '비트코인', '가상자산', 'ETF', '펀드', '채권', '반도체', '외국인'],
  etc: ['수출', '수입', '물가', '관세', '유가', '소비', '성장률', 'GDP', '무역', '반도체', '자동차', '배터리', '조선', '원전', '인공지능', 'AI', '플랫폼', '편의점', '항공'],
};
const ALL_TERMS = [...new Set(Object.values(TERMS).flat())].sort((a, b) => b.length - a.length);
const termCat = t => Object.keys(TERMS).find(k => TERMS[k].includes(t));

// 경제 상식 문제 은행 (오늘 가장 많이 나온 분야에서 하나 고름)
const BANK = {
  rate: [
    ['우리나라 기준금리를 정하는 곳은 어디일까요?', ['한국은행 금융통화위원회', '기획재정부', '금융감독원', '국회'], '기준금리는 한국은행 금융통화위원회가 1년에 여덟 번 회의를 열어 정해요.'],
    ['DSR(총부채원리금상환비율)은 무엇을 기준으로 계산할까요?', ['연 소득 대비 1년간 갚는 모든 대출 원리금', '집값 대비 대출 금액', '예금 대비 대출 금액', '자산 대비 빚'], 'DSR은 1년 동안 갚아야 하는 모든 대출의 원금과 이자를 연 소득으로 나눈 비율이에요. 집값 대비 대출 비율은 LTV예요.'],
    ['LTV(주택담보인정비율)는 무엇의 비율일까요?', ['집값 대비 대출 금액', '연 소득 대비 대출 원리금', '전세가 대비 매매가', '월급 대비 생활비'], 'LTV는 집값의 몇 %까지 빌릴 수 있는지를 뜻해요. 집값 5억 원에 LTV 70%면 최대 3억 5천만 원이에요.'],
    ['미국의 기준금리를 정하는 회의는 무엇일까요?', ['FOMC', 'OPEC', 'G20', 'IMF 총회'], 'FOMC(연방공개시장위원회)는 미국 중앙은행인 연준(Fed)의 금리 결정 회의예요.'],
    ['변동금리로 대출을 받았는데 기준금리가 오르면 보통 어떻게 될까요?', ['매달 내는 이자가 늘어난다', '이자가 줄어든다', '대출 원금이 줄어든다', '아무 변화가 없다'], '변동금리 대출은 일정 주기마다 금리가 다시 정해져서, 시장 금리가 오르면 이자도 늘어나요.'],
    ['2025년 9월부터 은행 예금자보호 한도는 1인당 얼마일까요?', ['1억 원', '5천만 원', '3천만 원', '무제한'], '2025년 9월 1일부터 예금자보호 한도가 5천만 원에서 1억 원으로 올랐어요(금융회사별, 원금+이자 합산).'],
  ],
  house: [
    ['청약 가점제의 만점은 몇 점일까요?', ['84점', '100점', '64점', '120점'], '무주택 기간 32점, 부양가족 수 35점, 청약통장 가입 기간 17점을 더해 84점이 만점이에요.'],
    ['청약 가점 항목 가운데 배점이 가장 큰 것은 무엇일까요?', ['부양가족 수', '무주택 기간', '청약통장 가입 기간', '나이'], '부양가족 수가 최대 35점으로 가장 커요. 무주택 기간은 32점, 통장 가입 기간은 17점이에요.'],
    ['‘전세가율’은 무엇을 뜻할까요?', ['매매가 대비 전세가 비율', '전세 대출 금리', '전세 계약 갱신율', '월세 대비 전세 비율'], '전세가율이 높으면 집값과 전세금 차이가 작다는 뜻이라, 집값이 떨어질 때 보증금을 돌려받기 어려울 수 있어요.'],
    ['부동산을 ‘살 때’ 내는 세금은 무엇일까요?', ['취득세', '양도소득세', '종합부동산세', '재산세'], '취득세는 살 때, 양도소득세는 팔아서 이익이 났을 때, 재산세·종부세는 가지고 있는 동안 내요.'],
    ['재산세와 종합부동산세는 매년 언제 집을 가진 사람에게 매길까요?', ['6월 1일', '1월 1일', '12월 31일', '3월 1일'], '과세 기준일은 매년 6월 1일이에요. 그래서 집을 사고팔 때 잔금일을 6월 1일 전후로 맞추기도 해요.'],
    ['‘재건축’에 대한 설명으로 맞는 것은?', ['낡은 아파트 등을 허물고 새로 짓는 것', '도로·상하수도까지 동네 전체를 새로 정비하는 것', '집 내부만 고치는 것', '공공임대주택을 짓는 것'], '재건축은 기반시설은 괜찮은데 건물이 낡은 경우, 재개발은 도로 같은 기반시설까지 열악한 동네를 정비하는 경우예요.'],
  ],
  work: [
    ['다음 중 ‘4대보험’이 아닌 것은?', ['자동차보험', '국민연금', '건강보험', '고용보험'], '4대보험은 국민연금, 건강보험, 고용보험, 산재보험이에요. 산재보험은 회사가 전액 내요.'],
    ['직장인 국민연금 보험료는 누가 낼까요?', ['회사와 근로자가 절반씩', '근로자 혼자 전부', '회사 혼자 전부', '정부가 전부'], '직장가입자는 보험료를 회사와 근로자가 반씩 나눠 내요. 그래서 월급에서는 절반만 빠져요.'],
    ['‘연말정산’은 무엇일까요?', ['1년간 미리 뗀 세금과 실제 낼 세금을 비교해 정산하는 것', '연말에 보너스를 받는 것', '회사 1년 결산', '4대보험료를 새로 정하는 것'], '매달 월급에서 간이세액표대로 세금을 떼고, 다음 해 초에 실제 세금과 비교해 더 냈으면 돌려받고 덜 냈으면 더 내요.'],
    ['최저임금을 심의해 정하는 곳은 어디일까요?', ['최저임금위원회', '한국은행', '국세청', '국회 본회의'], '근로자·사용자·공익위원 각 9명으로 된 최저임금위원회가 심의·의결하고 고용노동부 장관이 고시해요.'],
    ['연봉이 같아도 실수령액이 사람마다 다른 가장 큰 이유는?', ['부양가족 수에 따라 소득세가 달라서', '은행마다 이자가 달라서', '회사 규모가 달라서', '사는 지역이 달라서'], '간이세액표는 부양가족 수(본인 포함)와 자녀 수에 따라 세금이 달라요. 연봉 실수령액 계산기에서 바로 비교해 볼 수 있어요.'],
  ],
  family: [
    ['2026년 육아휴직 급여, 처음 1~3개월의 월 상한액은 얼마일까요?', ['250만 원', '150만 원', '200만 원', '300만 원'], '2025년부터 1~3개월은 통상임금 100%, 월 250만 원까지 받아요. 4~6개월은 200만 원, 7개월부터는 80%·160만 원이 상한이에요.'],
    ['부모가 둘 다 육아휴직을 쓰면 첫 6개월 상한액이 올라가는 제도는?', ['6+6 부모육아휴직제', '3+3 제도', '아빠의 달', '부모급여'], '6+6 제도는 생후 18개월 안에 부모가 모두 휴직하면 첫 6개월 상한이 월 250만 원부터 450만 원까지 단계적으로 올라가요.'],
    ['부모급여는 만 0세 아이에게 매달 얼마일까요?', ['100만 원', '50만 원', '30만 원', '70만 원'], '부모급여는 만 0세 월 100만 원, 만 1세 월 50만 원이에요. 어린이집을 다니면 보육료를 빼고 차액을 받아요.'],
    ['육아휴직 급여는 어디에 신청할까요?', ['고용센터(고용보험)', '국민연금공단', '주민센터', '국세청'], '육아휴직 급여는 고용보험에서 나오며, 고용24 누리집이나 고용센터에서 신청해요.'],
    ['‘합계출산율’은 무엇을 뜻할까요?', ['여성 한 명이 평생 낳을 것으로 예상되는 아이 수', '1년 동안 태어난 아이 수', '부부 한 쌍의 평균 자녀 수', '인구 1천 명당 출생아 수'], '합계출산율은 여성 1명이 평생 낳을 것으로 예상되는 평균 출생아 수예요. 인구 1천 명당 출생아 수는 ‘조출생률’이에요.'],
  ],
  market: [
    ['코스피(KOSPI)는 어떤 지수일까요?', ['유가증권시장 전체 주가 흐름을 보여 주는 지수', '중소·벤처기업 시장 지수', '미국 대표 주가지수', '환율 지수'], '코스피는 삼성전자 같은 큰 기업이 많은 유가증권시장의 종합주가지수예요. 코스닥은 기술·벤처 기업 중심 시장이에요.'],
    ['원/달러 환율이 1,400원에서 1,300원이 되면?', ['원화 가치가 올랐다', '원화 가치가 떨어졌다', '달러 가치가 올랐다', '아무 의미가 없다'], '1달러를 사는 데 원화가 덜 들게 됐으니 원화 가치가 오른 거예요(원화 강세). 해외여행·수입품 값이 싸져요.'],
    ['채권 금리가 오르면 이미 발행된 채권의 가격은?', ['떨어진다', '오른다', '변하지 않는다', '두 배가 된다'], '새로 나오는 채권이 이자를 더 주면 예전 채권의 매력이 줄어 가격이 떨어져요. 금리와 채권 가격은 반대로 움직여요.'],
    ['ETF에 대한 설명으로 맞는 것은?', ['주식처럼 거래소에서 사고파는 펀드', '은행 정기예금 상품', '정부가 원금을 보장하는 상품', '가상자산의 한 종류'], 'ETF(상장지수펀드)는 지수 등을 따라가는 펀드를 거래소에 상장해 주식처럼 실시간으로 사고팔 수 있게 만든 거예요.'],
    ['환율이 크게 오르면(원화 약세) 일반적으로 어떤 일이 생길까요?', ['수입품 가격이 오른다', '해외여행 비용이 줄어든다', '수입 원자재가 싸진다', '수출 기업이 불리해진다'], '원화 가치가 떨어지면 같은 물건을 수입하는 데 원화가 더 들어서 수입품·원자재 값이 오르고 물가에 부담이 돼요.'],
  ],
  etc: [
    ['물가가 계속 오르는 현상을 무엇이라고 할까요?', ['인플레이션', '디플레이션', '스태그네이션', '리세션'], '인플레이션은 물가가 지속적으로 오르는 현상이에요. 반대로 물가가 계속 떨어지면 디플레이션이에요.'],
    ['경기는 나쁜데 물가는 오르는 현상은?', ['스태그플레이션', '골디락스', '디플레이션', '리플레이션'], '스태그플레이션은 경기 침체(stagnation)와 물가 상승(inflation)이 함께 오는 상황이에요.'],
    ['‘무역수지 흑자’는 무슨 뜻일까요?', ['수출액이 수입액보다 많다', '수입액이 수출액보다 많다', '정부 세금이 남았다', '기업 이익이 늘었다'], '한 나라가 판(수출) 금액이 산(수입) 금액보다 많으면 무역수지 흑자예요.'],
    ['GDP(국내총생산)에 대한 설명으로 맞는 것은?', ['일정 기간 한 나라 안에서 새로 생산된 최종 재화·서비스의 가치', '한 나라 국민이 가진 재산 총액', '정부의 1년 예산', '수출액과 수입액의 합'], 'GDP는 나라 안에서 새로 만든 최종 생산물의 가치예요. GDP가 늘어난 비율을 경제성장률이라고 해요.'],
    ['수입품에 매기는 세금은?', ['관세', '부가가치세', '법인세', '인지세'], '관세는 다른 나라에서 들어오는 물건에 매기는 세금이에요. 관세가 오르면 그 물건 값이 비싸지기 쉬워요.'],
  ],
};

const VAGUE = ['세금', '고용', '매매', '임대', '복지', '예금', '주택', '펀드'];
const AMBIG = /집|빌라|오피스텔|토지|땅|상가|세금|이자|투자/;

export async function buildQuiz({ groups, now, dateStr, isoDate, outUrl }) {
  const r = rng('quiz-' + isoDate);
  const named = groups.filter(g => g.id !== 'etc' && g.list.length);
  const catName = Object.fromEntries(groups.map(g => [g.id, g.name]));
  const usedLinks = new Set();
  const qs = [];

  // 1) 오늘 가장 많이 나온 분야 (1등이 하나일 때만)
  const cnt = g => g.total ?? g.list.length;
  const sorted = [...named].sort((a, b) => cnt(b) - cnt(a));
  if (sorted.length >= 4 && cnt(sorted[0]) > cnt(sorted[1])) {
    const opts = shuffle(sorted.slice(0, 4), r);
    qs.push({
      type: '오늘의 흐름',
      q: '오늘 아침 뉴스에서 가장 많이 나온 분야는 무엇일까요?',
      opts: opts.map(g => g.name),
      ans: opts.indexOf(sorted[0]),
      exp: `오늘 모은 기사는 ${sorted.map(g => `${g.name} ${cnt(g)}건`).join(', ')}이었어요.`,
      more: ['/news/#' + sorted[0].id, `${sorted[0].name} 뉴스 보기`],
    });
  }

  // 2) 헤드라인 빈칸 채우기
  const cands = [];
  for (const g of groups) for (const it of g.list) {
    const t = it.title;
    if (t.length < 12 || t.length > 60) continue;
    const term = ALL_TERMS.find(w => t.includes(w) && t.split(w).length === 2);
    if (!term) continue;
    cands.push({ it, term, g });
  }
  const blanks = [];
  const usedTerms = new Set();
  for (const c of shuffle(cands, r)) {
    if (usedTerms.has(c.term) || blanks.some(b => b.g.id === c.g.id)) continue;
    usedTerms.add(c.term); blanks.push(c);
  }
  const wantBlank = 5 - qs.length - 2; // 분류 1 + 상식 1 남겨 둠
  for (const { it, term } of blanks.slice(0, wantBlank)) {
    const tc = termCat(term);
    // 같은 분야 말은 정답처럼 들어맞을 수 있어 다른 분야 용어로만 오답을 만듦
    const wrong = shuffle(ALL_TERMS.filter(w => termCat(w) !== tc && !TERMS[tc].includes(w) && !it.title.includes(w)), r).slice(0, 3);
    const opts = shuffle([term, ...wrong], r);
    usedLinks.add(it.link);
    qs.push({
      type: '빈칸 채우기',
      q: '오늘 나온 이 기사 제목의 빈칸에 들어갈 말은?',
      head: it.title.replace(term, '＿'.repeat(Math.min(term.length, 4))),
      opts, ans: opts.indexOf(term),
      exp: `정답은 ‘${term}’${ieyo(term)}. (${it.source})`,
      link: it.link, full: it.title,
    });
  }

  // 3) 어느 분야 기사일까? (키워드가 한 분야에만 걸리는 기사)
  const clear = [];
  for (const g of named) for (const it of g.list) {
    if (usedLinks.has(it.link)) continue;
    const t = it.title;
    const hits = groups.filter(x => x.kw.some(k => k instanceof RegExp ? k.test(t) : t.includes(k)));
    // 다른 분야 용어나 애매한 말이 섞인 제목은 빼서 정답이 둘로 보이지 않게
    const otherTerm = Object.keys(TERMS).some(c => c !== g.id && c !== 'etc' && TERMS[c].some(w => t.includes(w)));
    const kw = g.kw.find(k => !(k instanceof RegExp) && t.includes(k));
    if (hits.length === 1 && !otherTerm && kw && !VAGUE.includes(kw) && !AMBIG.test(t)) clear.push({ it, g, kw });
  }
  const need = 5 - qs.length - 1;
  for (const { it, g, kw } of shuffle(clear, r).filter((c, i, a) => a.findIndex(x => x.g.id === c.g.id) === i).slice(0, Math.max(1, need))) {
    const others = shuffle(groups.filter(x => x.id !== 'etc' && x.id !== g.id), r).slice(0, 3);
    const opts = shuffle([g, ...others], r);
    usedLinks.add(it.link);
    qs.push({
      type: '분야 맞히기',
      q: '이 기사는 어느 분야 소식일까요?',
      head: it.title,
      opts: opts.map(x => x.name), ans: opts.indexOf(g),
      exp: `${g.name} 소식이에요.${kw ? ` 제목의 ‘${kw}’${jong(kw) ? '이' : '가'} 힌트예요.` : ''} (${it.source})`,
      link: it.link,
    });
  }

  // 4) 경제 상식 (가장 많이 나온 분야에서, 날마다 돌아가며)
  const day = Math.floor(Date.parse(isoDate) / 864e5);
  const cats = (sorted.length ? sorted.map(g => g.id) : []).concat(Object.keys(BANK)).filter((c, i, a) => a.indexOf(c) === i);
  let ci = 0;
  while (qs.length < 5) {
    const cat = cats[ci % cats.length];
    const bank = BANK[cat];
    const [q, choices, exp] = bank[(day + ci * 3) % bank.length];
    const opts = shuffle(choices, r);
    qs.push({ type: '경제 상식 · ' + catName[cat], q, opts, ans: opts.indexOf(choices[0]), exp });
    ci++;
  }
  const quiz = { date: isoDate, dateStr, qs: qs.slice(0, 5) };

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>오늘의 경제 퀴즈 (${esc(dateStr)}) | 매일 아침 뉴스로 5문제</title>
<link rel="canonical" href="https://zeus.ai.kr/quiz/">
<meta name="description" content="${esc(dateStr)} 경제·부동산 뉴스로 만든 오늘의 경제 퀴즈 5문제. 금리, 청약, 월급, 환율 상식을 1분 만에 풀고 연속 기록에 도전하세요.">
<meta property="og:title" content="오늘의 경제 퀴즈 (${esc(dateStr)})">
<meta property="og:description" content="매일 아침 뉴스로 만드는 경제 퀴즈 5문제. 나는 몇 개 맞힐까?">
<meta property="og:url" content="https://zeus.ai.kr/quiz/">
<meta property="og:type" content="website">
<meta property="og:image" content="https://zeus.ai.kr/og/quiz.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="생활 계산기 모음">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="google-adsense-account" content="ca-pub-1412272023846411">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1412272023846411" crossorigin="anonymous"></script>
<style>
a{color:var(--ac)}
.wrap{max-width:680px;margin:0 auto;padding:0 20px}
h1{font-size:clamp(28px,5vw,40px);line-height:1.25;font-weight:800;margin:44px 0 8px;letter-spacing:-.04em}
.lead{color:var(--sub);margin:0 0 20px}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 16px}
.stats div{background:var(--card);border-radius:16px;padding:14px 10px;text-align:center;box-shadow:var(--sh)}
.stats b{display:block;font-weight:800;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}
.stats span{font-size:12.5px;color:var(--mut);font-weight:500}
#app{background:var(--card);border-radius:var(--r);padding:8px 26px 26px;box-shadow:var(--sh)}
.bar{height:6px;background:var(--fill);margin:18px 0 6px;border-radius:999px;overflow:hidden}.bar i{display:block;height:100%;background:var(--ac);border-radius:999px;transition:width .3s}
.card{padding:14px 0 0}
.tag{display:inline-block;background:var(--soft);color:var(--ac);font-weight:700;font-size:13px;padding:3px 10px;border-radius:8px;margin-bottom:10px}
.q{font-weight:700;font-size:21px;line-height:1.45;letter-spacing:-.03em;margin:0 0 14px}
.head{background:var(--fill);border-radius:14px;padding:14px 16px;font-weight:600;margin:0 0 14px;color:var(--sub)}
.opts{display:grid;gap:8px}
.opts button{font:inherit;text-align:left;padding:16px 18px;border:2px solid transparent;border-radius:14px;background:var(--fill);color:var(--ink);cursor:pointer;font-weight:600;font-size:16px;transition:background .15s,border-color .15s}
.opts button:hover:not(:disabled){background:var(--soft);border-color:var(--ac)}
.opts button:disabled{cursor:default}
.opts button.ok{border-color:var(--ok);background:var(--ok);color:#fff}
.opts button.no{border-color:var(--no);background:transparent;color:var(--no);text-decoration:line-through}
.exp{margin:14px 0 0;padding:16px 18px;border-radius:14px;background:var(--fill);color:var(--sub);font-size:15px}
.exp b.o{color:var(--ok)}.exp b.x{color:var(--no)}
.exp a{font-weight:700;font-size:14px;text-decoration:none}
.next{margin-top:14px;width:100%;font:inherit;font-weight:700;font-size:16px;padding:15px 22px;border:0;border-radius:14px;background:var(--ac);color:#fff;cursor:pointer}
.next:hover{background:var(--ac-ink)}
.result{padding:28px 8px 8px;text-align:center}
.result .big{font-weight:800;font-size:60px;line-height:1;color:var(--ac);letter-spacing:-.04em}
.result .dots{font-size:26px;letter-spacing:4px;margin:12px 0}
.result p{margin:6px 0;color:var(--sub)}
.result p b{color:var(--ink);font-size:18px}
.btns{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:18px}
.btns a,.btns button{font:inherit;font-weight:700;font-size:15px;padding:12px 18px;border:0;border-radius:12px;background:var(--fill);color:var(--ink);text-decoration:none;cursor:pointer}
.btns .pri{background:var(--ac);color:#fff}
.review{padding:0;margin:0}
.review li{padding:14px 0;border-bottom:1px solid var(--ln);list-style:none;font-size:15px;color:var(--sub)}
.review li:last-child{border-bottom:0}
.review li b{color:var(--ink)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ink);color:var(--card);padding:12px 20px;border-radius:12px;font-weight:600;display:none;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.note{font-size:13px;color:var(--mut);margin:24px 4px}
footer{max-width:680px;margin:0 auto;padding:24px 20px 44px;border-top:1px solid var(--ln);font-size:14px;color:var(--mut)}
footer .wrap{padding:0}
footer a{color:var(--sub);text-decoration:none}
@media(max-width:600px){h1{margin-top:30px}#app{padding:4px 18px 20px}.q{font-size:19px}}
</style>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;700&display=swap">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body>
<header class="gnb"><div class="gnb-in"><a class="gnb-logo" href="/">생활 계산기 모음</a><nav aria-label="정보 메뉴"><a href="/">계산기</a><a href="/news/">경제 뉴스</a><a href="/quiz/" aria-current="page">경제 퀴즈</a></nav><div class="zone" role="navigation" aria-label="정보와 게임 전환"><a href="/" aria-current="true">정보</a><a href="/games/">게임</a></div></div></header>
<main class="wrap">
<h1>오늘의 경제 퀴즈</h1>
<p class="lead">${esc(dateStr)} 아침 뉴스로 만든 5문제예요. 매일 한국시간 오전 6시 30분쯤 새 문제가 나와요.</p>
<div class="stats"><div><b id="stStreak">0</b><span>연속 기록(일)</span></div><div><b id="stBest">0</b><span>최고 연속</span></div><div><b id="stAvg">-</b><span>평균 정답</span></div></div>
<div id="app"><noscript>퀴즈를 풀려면 자바스크립트를 켜 주세요.</noscript></div>
<p class="note">문제의 기사 제목과 링크는 각 언론사 RSS에서 가져왔고 기사 저작권은 해당 언론사에 있습니다. 문제와 해설은 이 사이트가 직접 만들었으며 투자·법률 조언이 아닙니다. 기록은 이 브라우저에만 저장돼요.</p>
</main>
<div class="toast" id="toast"></div>
<footer><div class="wrap"><a href="/">생활 계산기 모음</a> · <a href="/news/">오늘의 경제 뉴스</a> · <a href="/salary/">연봉 실수령액 계산기</a> · <a href="/parental-leave/">육아휴직 급여 계산기</a> · <a href="/about/">사이트 소개</a> · <a href="/privacy/">개인정보처리방침</a></div></footer>
<script id="quiz" type="application/json">${JSON.stringify(quiz).replace(/</g, '\\u003c')}</script>
<script>
(function(){
const Q=JSON.parse(document.getElementById('quiz').textContent);
const KEY='econQuiz';
const load=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return{}}};
const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){}};
let S=load();S.days=S.days||{};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const app=$('app');
const dayNum=d=>Math.round(Date.parse(d)/864e5);
function curStreak(){ // 마지막으로 푼 날이 오늘이나 어제면 유지
  if(!S.last)return 0;const gap=dayNum(Q.date)-dayNum(S.last);return gap<=1&&gap>=0?S.streak||0:0}
function stats(){
  $('stStreak').textContent=curStreak();$('stBest').textContent=S.best||0;
  const v=Object.values(S.days).filter(d=>d.done).map(d=>d.score);$('stAvg').textContent=v.length?(v.reduce((a,b)=>a+b,0)/v.length).toFixed(1)+'/5':'-'}
let ans=(S.days[Q.date]&&S.days[Q.date].ans)||[];
let i=ans.length;
function render(){
  stats();
  if(i>=Q.qs.length)return result();
  const q=Q.qs[i];
  app.innerHTML='<div class="bar"><i style="width:'+(i/Q.qs.length*100)+'%"></i></div>'+
   '<div class="card"><span class="tag">'+(i+1)+' / '+Q.qs.length+' · '+esc(q.type)+'</span>'+
   '<p class="q">'+esc(q.q)+'</p>'+(q.head?'<div class="head">'+esc(q.head)+'</div>':'')+
   '<div class="opts">'+q.opts.map((o,k)=>'<button data-k="'+k+'">'+'①②③④'[k]+' '+esc(o)+'</button>').join('')+'</div><div id="after"></div></div>';
  app.querySelectorAll('.opts button').forEach(b=>b.onclick=()=>choose(+b.dataset.k));
}
function choose(k){
  const q=Q.qs[i];const right=k===q.ans;
  app.querySelectorAll('.opts button').forEach((b,j)=>{b.disabled=true;if(j===q.ans)b.classList.add('ok');else if(j===k)b.classList.add('no')});
  ans.push(k);
  if(ans.length===Q.qs.length)finish();else{S.days[Q.date]={ans};save(S)}
  let more='';
  if(q.link)more='<br><a href="'+esc(q.link)+'" target="_blank" rel="noopener nofollow">'+(q.full?'전체 제목: '+esc(q.full):'기사 원문 보기')+' →</a>';
  if(q.more)more='<br><a href="'+esc(q.more[0])+'">'+esc(q.more[1])+' →</a>';
  $('after').innerHTML='<div class="exp"><b class="'+(right?'o">정답이에요!':'x">아쉬워요!')+'</b> '+esc(q.exp)+more+'</div>'+
   '<button class="next" id="nx">'+(i+1<Q.qs.length?'다음 문제':'결과 보기')+'</button>';
  $('nx').onclick=()=>{i++;render();window.scrollTo({top:app.offsetTop-80,behavior:'smooth'})};
}
function finish(){
  const score=ans.filter((a,k)=>a===Q.qs[k].ans).length;
  const first=!(S.days[Q.date]&&S.days[Q.date].done);
  if(first){
    const gap=S.last?dayNum(Q.date)-dayNum(S.last):99;
    S.streak=gap===1?(S.streak||0)+1:gap===0?(S.streak||1):1;
    S.last=Q.date;S.best=Math.max(S.best||0,S.streak);
  }
  S.days[Q.date]={ans,score,done:1};
  const keys=Object.keys(S.days).sort();while(keys.length>60)delete S.days[keys.shift()];
  save(S);
}
function shareText(score){
  const dots=Q.qs.map((q,k)=>ans[k]===q.ans?'🟩':'🟥').join('');
  return '오늘의 경제 퀴즈 '+Q.dateStr+'\\n'+dots+' '+score+'/5'+(curStreak()>1?' · 🔥'+curStreak()+'일 연속':'')+'\\nhttps://zeus.ai.kr/quiz/';
}
function result(){
  const score=ans.filter((a,k)=>a===Q.qs[k].ans).length;
  const msg=['내일은 더 잘할 수 있어요!','시작이 반이에요!','조금만 더!','경제 뉴스 좀 보시는군요!','경제 고수에 가까워요!','완벽해요! 오늘의 경제 박사 🎓'][score];
  app.innerHTML='<div class="result"><div class="big">'+score+' / 5</div>'+
   '<div class="dots">'+Q.qs.map((q,k)=>ans[k]===q.ans?'🟩':'🟥').join('')+'</div>'+
   '<p><b>'+msg+'</b></p><p>🔥 '+curStreak()+'일 연속으로 풀었어요. 내일 아침 6시 30분에 새 문제가 나와요.</p>'+
   '<div class="btns"><button class="pri" id="sh">결과 공유하기</button><a href="/news/">오늘 뉴스 읽기</a></div></div>'+
   '<h2 style="font-size:20px;font-weight:800;letter-spacing:-.03em;margin:28px 0 4px">정답 다시 보기</h2><ul class="review">'+
   Q.qs.map((q,k)=>'<li>'+(ans[k]===q.ans?'⭕':'❌')+' <b>'+esc(q.q)+'</b>'+(q.head?'<br><span style="color:var(--mut)">'+esc(q.head)+'</span>':'')+'<br>정답: <b>'+esc(q.opts[q.ans])+'</b> · '+esc(q.exp)+(q.link?' <a href="'+esc(q.link)+'" target="_blank" rel="noopener nofollow">원문 →</a>':'')+'</li>').join('')+'</ul>';
  $('sh').onclick=async()=>{const t=shareText(score);
    if(navigator.share){try{await navigator.share({text:t});return}catch(e){if(e.name==='AbortError')return}}
    try{await navigator.clipboard.writeText(t);toast('결과를 복사했어요. 친구에게 붙여 넣어 보세요!')}catch(e){prompt('아래 내용을 복사하세요',t)}};
  stats();
}
function toast(t){const e=$('toast');e.textContent=t;e.style.display='block';setTimeout(()=>e.style.display='none',2500)}
render();
})();
</script>
</body>
</html>
`;
  await mkdir(new URL('./', outUrl), { recursive: true });
  await writeFile(outUrl, html);
  console.log('퀴즈 완료: ' + quiz.qs.map(q => q.type).join(', '));
  return quiz;
}
