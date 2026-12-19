#!/usr/bin/env python3
"""ZAP JSON 보고서를 GitHub 작업 요약(마크다운 표)으로 바꾼다. 사용: zap_summary.py 이름 보고서.json rules.tsv"""
import json, os, sys
name, path, rules_path = sys.argv[1], sys.argv[2], sys.argv[3]
act = {}
for line in open(rules_path, encoding='utf-8'):
    p = line.rstrip('\n').split('\t')
    if len(p) >= 2 and p[0].isdigit(): act[p[0]] = p[1]
try: data = json.load(open(path, encoding='utf-8'))
except Exception as e:
    out = f'## ZAP · {name}\n\n보고서를 읽지 못했습니다: {e}\n'; print(out)
    if os.environ.get('GITHUB_STEP_SUMMARY'): open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8').write(out)
    sys.exit(0)
rows = []
for site in data.get('site', []):
    for a in site.get('alerts', []):
        pid = str(a.get('pluginid', ''))
        rows.append((act.get(pid, 'WARN'), a.get('riskdesc', '').split(' (')[0], pid, a.get('alert', a.get('name', '')), a.get('count', len(a.get('instances', [])))))
order = {'FAIL': 0, 'WARN': 1, 'INFO': 2, 'IGNORE': 3}
rows.sort(key=lambda r: (order.get(r[0], 9), r[2]))
n = lambda k: sum(1 for r in rows if r[0] == k)
out = [f'## OWASP ZAP 기본 점검 · {name}', '', f'- 실패 **{n("FAIL")}** · 경고 **{n("WARN")}** · 무시 {n("IGNORE")}', '']
if rows:
    out += ['| 처리 | 위험도 | 규칙 | 내용 | 건수 |', '|---|---|---|---|---|']
    out += [f'| {r[0]} | {r[1]} | {r[2]} | {r[3]} | {r[4]} |' for r in rows]
out = '\n'.join(out) + '\n'
print(out)
if os.environ.get('GITHUB_STEP_SUMMARY'): open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8').write(out)
