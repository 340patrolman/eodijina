"""어디지나 엔진 시험을 머리 없는 크롬으로 돌린다. 끝 코드 0 = 전부 통과.
사용: py -3.12 -X utf8 tools/run_tests.py
"""
import os, re, subprocess, sys, tempfile, pathlib

CHROME = [r'C:\Program Files\Google\Chrome\Application\chrome.exe',
          r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
          os.path.expandvars(r'%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe')]

def main():
    chrome = next((c for c in CHROME if os.path.exists(c)), None)
    if not chrome:
        print('크롬을 못 찾음'); return 2
    page = pathlib.Path(__file__).resolve().parent.parent / 'tests' / 'engine_test.html'
    prof = tempfile.mkdtemp(prefix='eodi_')
    out = subprocess.run([chrome, '--headless=new', '--disable-gpu', '--no-first-run',
                          '--allow-file-access-from-files', '--user-data-dir=' + prof,
                          '--virtual-time-budget=3000', '--dump-dom', page.as_uri()],
                         capture_output=True, text=True, encoding='utf-8', timeout=60).stdout
    m = re.search(r'<pre id="out">(.*?)</pre>', out, re.S)
    if not m:
        print('결과가 돌아오지 않았다'); return 2
    text = m.group(1).replace('&gt;', '>').replace('&lt;', '<').replace('&amp;', '&')
    print(text)
    r = re.match(r'RESULT (\d+)/(\d+)', text)
    return 0 if r and r.group(1) == r.group(2) else 1

if __name__ == '__main__':
    sys.exit(main())
