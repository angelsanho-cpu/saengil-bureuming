// node tests/vocative.test.js
const { callName, resolveCallName, josaIga, possessive } = require('../vocative.js');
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
const total = cases.length + possCases.length + 1;
console.log((total - fail) + '/' + total + ' PASS');
process.exit(fail ? 1 : 0);
