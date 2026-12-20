#!/usr/bin/env python3
"""생일부르밍 자체 보안 점검 (무료, 외부 서비스·키 없음).
GitHub Actions 에서 푸시마다 실행됩니다. '실패'가 하나라도 있으면 빨간불.
(호칭 테스트 node tests/vocative.test.js · JS 문법 node --check 는 워크플로의 별도 단계)

검사 항목
  1. 비밀값 패턴: 개인키, GitHub·AWS·Slack·Google·OpenAI·Anthropic·Stripe 키, 하드코딩 비밀번호
  2. 위험한 JS: eval(, new Function(, document.write(, 문자열 setTimeout/setInterval, lookbehind 정규식
  3. innerHTML 조립: 템플릿 ${...} 보간이 esc()를 거치지 않은 곳(참고), esc() 이스케이프 함수 존재
  4. 외부 스크립트·스타일 로드(index.html 은 CDN 금지 규칙 → 실패), target="_blank" 에 rel=noopener,
     평문 http:// 주소, javascript: 링크
  5. 인라인 스크립트(JSON-LD 데이터 블록은 JSON 형식 확인) · 인라인 이벤트 속성(onclick 등)
  6. 개인정보(실명·약국명·브랜드명) 점검 — 브랜드명은 0건(실패), 사업자 정보 표시(상호·대표자명)는
     전자상거래법·PG 심사에 따라 index.html에만 허용하고 다른 파일에 새면 실패, 작업 규칙 문서는 주의
  7. 구조화 데이터(JSON-LD) · manifest.webmanifest JSON 형식 확인
결과는 표준 출력과 GITHUB_STEP_SUMMARY 에 마크다운으로 남긴다.
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SKIP_DIRS = {'.git', 'node_modules', 'fonts', 'audio'}
EXT = ('.html', '.js', '.json', '.md', '.py', '.yml', '.yaml', '.webmanifest', '.css', '.txt', '.tsv')
SKIP_SCAN = ('tests/security/',)            # 이 스크립트 자신
DEV_DOCS = {'CLAUDE.md', '.claude/settings.json'}  # 저장소 작업 규칙(공개 앱 화면 아님)
APP_FILES = ['index.html', '404.html', 'app.js', 'vocative.js', 'style.css',
             'manifest.webmanifest', '404.html', 'tests/vocative.test.js']

# 개인정보로 보고 0건을 유지할 문자열 (공개 앱에는 실명·약국명·브랜드명을 넣지 않는다)
# 이 스크립트 자체도 공개 저장소에 올라가므로 이름을 글자 그대로 적지 않고 코드포인트로 조립한다
PRIVATE_TERMS = [
    '\ubc0d\uae30\uc801',        # 브랜드
]
# v0.7.0: 전자상거래법 사업자 정보 표시·토스페이먼츠 PG 가맹 심사 필수 항목(상호명·대표자명).
# 서비스 화면인 index.html(푸터·약관 모달)에만 허용하고, README·docs·app.js 등 다른 파일에 새면 실패로 잡는다.
# '이름' 단독 표기는 '실명'의 부분 문자열이라 실명 항목으로 같이 잡는다.
BIZ_DISCLOSURE_TERMS = [
    '\ucd5c\uc0b0\ud638',        # 실명(대표자명)
    '\uac10\uc131\uc57d\uad6d',  # 약국명(상호명)
]
BIZ_DISCLOSURE_FILES = {'index.html'}

SECRETS = [
    ('개인키', r'-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----'),
    ('GitHub 토큰', r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}'),
    ('AWS 액세스 키', r'\b(?:AKIA|ASIA)[0-9A-Z]{16}\b'),
    ('Slack 토큰', r'\bxox[abposr]-[A-Za-z0-9-]{10,}'),
    ('Google API 키', r'\bAIza[0-9A-Za-z_\-]{35}\b'),
    ('OpenAI·Anthropic 키', r'\bsk-(?:ant-)?[A-Za-z0-9_\-]{32,}'),
    ('Stripe 비밀키', r'\b(?:sk|rk)_live_[0-9A-Za-z]{20,}'),
    ('하드코딩 비밀번호', r'''(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*['"][^'"\s]{8,}['"]'''),
]
DANGER = [
    ('eval 사용', r'(?<![\w.])eval\s*\('),
    ('new Function 사용', r'\bnew\s+Function\s*\('),
    ('document.write 사용', r'\bdocument\.write(?:ln)?\s*\('),
    ('문자열 setTimeout/setInterval', r'\bset(?:Timeout|Interval)\s*\(\s*[\'"`]'),
    ('lookbehind 정규식 (iOS 16.3 이하 사파리에서 스크립트 전체가 멈춤)', r'\(\?<[=!]'),
]
EXT_LOAD = re.compile(r'<script\b[^>]*\bsrc\s*=\s*["\'](?:https?:)?//(?!127\.0\.0\.1|localhost)[^"\']+'
                      r'|<link\b(?=[^>]*\brel\s*=\s*["\'][^"\']*(?:stylesheet|preload|modulepreload|import)[^"\']*["\'])[^>]*\bhref\s*=\s*["\'](?:https?:)?//(?!127\.0\.0\.1|localhost)[^"\']+', re.I)
BLANK = re.compile(r'<a\b[^>]*target\s*=\s*["\']_blank["\'][^>]*>', re.I)
HTTP = re.compile(r'http://(?!127\.0\.0\.1|localhost|www\.w3\.org|schemas\.|purl\.org|ns\.adobe)[A-Za-z0-9.-]+\.[a-z]{2,}', re.I)
INLINE_SCRIPT = re.compile(r'<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>', re.S | re.I)
INLINE_HANDLER = re.compile(r'\son(?:click|load|error|submit|input|change|keydown|keyup|mouseover|focus)\s*=\s*["\']', re.I)
JS_URI = re.compile(r'href\s*=\s*["\']\s*javascript:', re.I)
INNER = re.compile(r'\.innerHTML\s*[+]?=\s*`([^`]*)`', re.S)
SAFE_FN = re.compile(r'^\s*(?:esc|escapeHtml|escAttr|String\(Number|Number\(|\d)')


def files():
    try:
        out = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True, timeout=30).stdout.split()
    except Exception:
        out = []
    if not out:
        for dp, dn, fn in os.walk(ROOT):
            dn[:] = [d for d in dn if d not in SKIP_DIRS]
            for f in fn:
                out.append(os.path.relpath(os.path.join(dp, f), ROOT))
    for f in out:
        if any(part in SKIP_DIRS for part in f.split('/')):
            continue
        if f.startswith(SKIP_SCAN):
            continue
        if f.endswith(EXT):
            yield f


rows = []  # (level, file, line, rule, snippet)


def add(level, f, text, pos, rule):
    line = text.count('\n', 0, pos) + 1
    snip = text[pos:pos + 70].split('\n')[0].strip()
    rows.append((level, f, line, rule, snip))


for f in files():
    try:
        text = open(os.path.join(ROOT, f), encoding='utf-8').read()
    except Exception:
        continue

    # 1) 비밀값
    for name, pat in SECRETS:
        for m in re.finditer(pat, text, re.I if '하드코딩' in name else 0):
            add('FAIL', f, text, m.start(), '비밀값 의심: ' + name)

    # 6) 개인정보 점검 — 공개 앱 파일은 실패, 작업 규칙 문서는 주의
    #    단, 사업자 정보 표시(상호·대표자명)는 index.html에만 허용(v0.7.0 · PG 심사·전자상거래법)
    for term in PRIVATE_TERMS + BIZ_DISCLOSURE_TERMS:
        for m in re.finditer(re.escape(term), text):
            if term in BIZ_DISCLOSURE_TERMS and f in BIZ_DISCLOSURE_FILES:
                continue
            if f in DEV_DOCS:
                add('WARN', f, text, m.start(), '개발 문서에 내부 호칭 "' + term + '" (공개 저장소 노출 — 앱 화면 아님)')
            elif term in BIZ_DISCLOSURE_TERMS:
                add('FAIL', f, text, m.start(), '사업자 정보(상호·대표자명)는 index.html에만 표시할 수 있음: "' + term + '"')
            else:
                add('FAIL', f, text, m.start(), '개인정보로 볼 수 있는 문자열 "' + term + '"')

    if f.endswith(('.html', '.js')):
        # 2) 위험한 JS
        for name, pat in DANGER:
            for m in re.finditer(pat, text):
                add('FAIL', f, text, m.start(), name)

        # 4) 외부 리소스·noopener·javascript: 링크
        for m in EXT_LOAD.finditer(text):
            add('FAIL' if f == 'index.html' else 'WARN', f, text, m.start(),
                '외부 리소스 로드' + (' (CDN 금지 규칙)' if f == 'index.html' else ''))
        for m in BLANK.finditer(text):
            if not re.search(r'rel\s*=\s*["\'][^"\']*noopener', m.group(0), re.I):
                add('FAIL', f, text, m.start(), 'target=_blank 에 rel=noopener 없음')
        for m in JS_URI.finditer(text):
            add('FAIL', f, text, m.start(), 'javascript: 링크')

        if f.endswith('.html'):
            # 5) 인라인 스크립트·인라인 이벤트 속성
            for sm in INLINE_SCRIPT.finditer(text):
                if 'application/ld+json' in sm.group(1).lower():
                    try:
                        json.loads(sm.group(2))
                    except Exception as e:
                        add('FAIL', f, text, sm.start(), f'JSON-LD 구조화 데이터 JSON 오류: {e}')
                    continue
                if sm.group(2).strip():
                    add('FAIL' if f == 'index.html' else 'WARN', f, text, sm.start(), '인라인 스크립트')
            for m in INLINE_HANDLER.finditer(text):
                add('FAIL' if f == 'index.html' else 'WARN', f, text, m.start(), '인라인 이벤트 속성(onclick 등)')

    # 3) innerHTML 보간 참고 점검
    if f.endswith('.js'):
        for m in INNER.finditer(text):
            for v in re.finditer(r'\$\{([^}]*)\}', m.group(1)):
                if not SAFE_FN.match(v.group(1)):
                    add('INFO', f, text, m.start(1) + v.start(), 'innerHTML 보간 (esc() 확인 권장)')

    # 4) 평문 http://
    if not f.endswith('.md'):
        for m in HTTP.finditer(text):
            add('WARN', f, text, m.start(), '평문 http:// 주소')

# 앱 핵심 파일 존재·형식 확인
app_js = os.path.join(ROOT, 'app.js')
if os.path.exists(app_js):
    src = open(app_js, encoding='utf-8').read()
    if not re.search(r'function\s+esc\s*\(', src):
        rows.append(('FAIL', 'app.js', 1, 'esc() 이스케이프 함수 없음', ''))
    inner_n = len(re.findall(r'\.innerHTML\b', src))
else:
    rows.append(('FAIL', 'app.js', 1, 'app.js 없음', ''))
    inner_n = 0

man = os.path.join(ROOT, 'manifest.webmanifest')
if os.path.exists(man):
    try:
        json.load(open(man, encoding='utf-8'))
    except Exception as e:
        rows.append(('FAIL', 'manifest.webmanifest', 1, f'JSON 오류: {e}', ''))
else:
    rows.append(('WARN', 'manifest.webmanifest', 1, 'manifest 파일 없음', ''))

notes = []
idx_path = os.path.join(ROOT, 'index.html')
if os.path.exists(idx_path):
    idx = open(idx_path, encoding='utf-8').read()
    if not re.search(r'http-equiv="Content-Security-Policy"', idx):
        notes.append('index.html: CSP 메타 태그 없음 (GitHub Pages는 응답 헤더를 못 정함 · ZAP 10038은 WARN 처리)')
notes.append(f'app.js: innerHTML 사용 {inner_n}곳 (동적 보간은 esc() 확인 필요)')

fails = [r for r in rows if r[0] == 'FAIL']
warns = [r for r in rows if r[0] == 'WARN']
infos = [r for r in rows if r[0] == 'INFO']

# 요약
lines = ['## 자체 보안 점검 · 생일부르밍', '',
         f'- 실패 **{len(fails)}** · 주의 **{len(warns)}** · 참고 {len(infos)}',
         '- 비밀값 · 위험한 JS · CDN · noopener · 인라인 스크립트 · 개인정보(사업자 정보 표시는 index.html만 허용)를 점검했습니다.', '']
shown = fails + warns
if shown:
    lines += ['| 수준 | 파일:줄 | 규칙 | 내용 |', '|---|---|---|---|']
    for lv, f, ln, rule, snip in shown[:80]:
        lines.append(f'| {lv} | `{f}:{ln}` | {rule} | `{snip.replace("|", "\\|")[:60]}` |')
    lines.append('')
if infos:
    lines += [f'<details><summary>참고: innerHTML 보간 {len(infos)}곳</summary>', '']
    lines += [f'- `{f}:{ln}` {snip[:50]}' for _, f, ln, _, snip in infos[:100]]
    lines += ['', '</details>', '']
if notes:
    lines += ['### 참고 메모', ''] + [f'- {n}' for n in notes] + ['']
report = '\n'.join(lines)
print(report)
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as fh:
        fh.write(report + '\n')
sys.exit(1 if fails else 0)
