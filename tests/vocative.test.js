// node tests/vocative.test.js
const { callName, resolveCallName, josaIga, possessive,
  isPoliteCall, dative, greetingPreview, greetingLine, greetingTitle, greetingShare, greetingLyric, defaultMessage } = require('../vocative.js');
const cases = [
  // 피클 PoC에서 공유된 기대값
  ['상현오빠', '상현오빠'], ['상현쓰', '상현쓰'], ['엄마', '엄마'],
  ['김상현', '상현아'], ['상현', '상현아'], ['하루', '하루야'], ['지민', '지민아'], ['민지', '민지야'],
  ['라온', '라온아'], ['준', '준아'], ['Emma', 'Emma야'],
  // 이미 붙은 아/야 중복 방지
  ['상현아', '상현아'], ['하루야', '하루야'], ['지민아!', '지민아'],
  // 이름 끝 '아'가 이름의 일부인 경우
  ['수아', '수아야'], ['은아', '은아야'], ['지아', '지아야'], ['하나', '하나야'],
  // 1글자 호칭 '형' 오인 방지
  ['태형', '태형아'], ['준형', '준형아'], ['김준형', '준형아'], ['상현형', '상현형'], ['형', '형'],
  // 호칭·존칭
  ['아빠', '아빠'], ['지민언니', '지민언니'], ['선생님', '선생님'], ['박선생님', '박선생님'],
  ['지민님', '지민님'], ['상현씨', '상현씨'], ['할머니', '할머니'], ['이모', '이모'], ['민수누나', '민수누나'],
  // 애칭·이-형
  ['민지찡', '민지찡'], ['지민이', '지민아'],
  // 문장부호·영문
  ['지민!', '지민아'], ['Mia~', 'Mia야'], ['  수아  ', '수아야'], ['', ''],
  // v0.9.0 성+이름 3글자는 성을 떼고 부른다
  ['김영희', '영희야'], ['박서준', '서준아'], ['이수아', '수아야'], ['김하늘빛나래', '김하늘빛나래야'], ['김상현오빠', '김상현오빠']
];
const possCases = [
  ['서준', '서준이의'], ['지민이', '지민이의'], ['서준아', '서준이의'], ['수아', '수아의'], ['하루야', '하루의'],
  ['엄마', '엄마의'], ['상현오빠', '상현오빠의'], ['Emma', 'Emma의'], ['김영희', '영희의'], ['박서준', '서준이의'], ['', '']
];
let fail = 0;
for (const [input, want] of cases) {
  const got = callName(input);
  if (got !== want) { fail++; console.log('FAIL', JSON.stringify(input), '→', got, '(기대', want + ')', resolveCallName(input).kind); }
}
for (const [input, want] of possCases) {
  const got = possessive(input);
  if (got !== want) { fail++; console.log('FAIL possessive', JSON.stringify(input), '→', got, '(기대', want + ')'); }
}
if (josaIga('수아') !== '가' || josaIga('지훈') !== '이') { fail++; console.log('FAIL josaIga'); }
if (josaIga('테스트님') !== '이' || josaIga('민수') !== '가' || josaIga('엄마') !== '가') { fail++; console.log('FAIL josaIga 호칭'); }

// v1.1.7: 존칭 문장·조사 일관성 (닷뚜기 재검수: '테스트님가', '테스트님, 생일 축하해!', 본문 '너')
const politeCases = [
  ['테스트님', true], ['엄마', true], ['아빠', true], ['선생님', true], ['지민님', true], ['상현씨', true], ['할머니', true], ['누나님', true],
  ['지민', false], ['지민아', false], ['민수', false], ['민수야', false], ['테스트야', false], ['서준이', false], ['친구', false], ['', false]
];
for (const [input, want] of politeCases) {
  const got = isPoliteCall(input);
  if (got !== want) { fail++; console.log('FAIL isPoliteCall', JSON.stringify(input), '→', got, '(기대', want + ')'); }
}
const dativeCases = [['테스트님', '께'], ['지민님', '께'], ['상현씨', '께'], ['지민', '에게'], ['수아', '에게'], ['엄마', '에게']];
for (const [input, want] of dativeCases) {
  const got = dative(input);
  if (got !== want) { fail++; console.log('FAIL dative', JSON.stringify(input), '→', got, '(기대', want + ')'); }
}
const previewCases = [
  ['테스트님', '테스트님, 생일 축하해요!'], ['엄마', '엄마, 생일 축하해요!'], ['선생님', '선생님, 생일 축하해요!'],
  ['지민아', '생일 축하해, 지민아!'], ['민수야', '생일 축하해, 민수야!'], ['테스트야', '생일 축하해, 테스트야!'], ['서준이', '생일 축하해, 서준이!']
];
for (const [input, want] of previewCases) {
  const got = greetingPreview(input);
  if (got !== want) { fail++; console.log('FAIL greetingPreview', JSON.stringify(input), '→', got, '(기대', want + ')'); }
}
const lineCases = [
  ['테스트님', '테스트님, 생일 축하해요!'], ['엄마', '엄마, 생일 축하해요!'], ['지민아', '지민아, 생일 축하해!'], ['민수야', '민수야, 생일 축하해!']
];
for (const [input, want] of lineCases) {
  const got = greetingLine(input);
  if (got !== want) { fail++; console.log('FAIL greetingLine', JSON.stringify(input), '→', got, '(기대', want + ')'); }
  const t = greetingTitle(input);
  if (t !== want + ' 🎂') { fail++; console.log('FAIL greetingTitle', JSON.stringify(input), '→', t); }
}
if (greetingShare('테스트님') !== '테스트님 생일 축하해요! 🎂' || greetingShare('지민아') !== '지민아 생일 축하해! 🎂') { fail++; console.log('FAIL greetingShare'); }
if (greetingLyric('테스트님') !== '생일 축하해요, 테스트님! 🎉' || greetingLyric('지민아') !== '생일 축하해, 지민아! 🎉') { fail++; console.log('FAIL greetingLyric'); }
// 본문 기본 한 줄: 존칭이면 '너/네가'가 아니라 호칭+존댓말
if (defaultMessage('테스트님') !== '오늘 하루는 테스트님이 제일 빛나는 날이에요! 🎂') { fail++; console.log('FAIL defaultMessage 테스트님', defaultMessage('테스트님')); }
if (defaultMessage('엄마') !== '오늘 하루는 엄마가 제일 빛나는 날이에요! 🎂') { fail++; console.log('FAIL defaultMessage 엄마', defaultMessage('엄마')); }
if (defaultMessage('지민아') !== '오늘 하루는 네가 제일 빛나는 날이야! 🎂') { fail++; console.log('FAIL defaultMessage 지민아', defaultMessage('지민아')); }
if (/[너네]가|너를|너에게/.test(defaultMessage('테스트님')) || /[너네]가|너를|너에게/.test(greetingTitle('테스트님')) || /[너네]가|너를|너에게/.test(greetingPreview('엄마'))) { fail++; console.log('FAIL 존칭 문장에 반말 잔존'); }
const total = cases.length + possCases.length + 8 + politeCases.length + dativeCases.length + previewCases.length + lineCases.length * 2;
console.log((total - fail) + '/' + total + ' PASS');
process.exit(fail ? 1 : 0);
