# Vérifie que chaque mot exemple contient bien sa lettre et que chaque lettre isolée est dans son verset.
# Lancer : python3 -I tools/alphabet/test_alphabet.py
import json, os, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'www')
A = json.load(open(os.path.join(ROOT, 'alphabet', 'alphabet.json'), encoding='utf-8'))
AR = json.load(open(os.path.join(ROOT, 'quran', 'ar.json'), encoding='utf-8'))
NORM = {'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ة': 'ه'}
LET = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'
base = lambda w: ''.join(NORM.get(c, c) for c in w if NORM.get(c, c) in LET)
fails = 0
def check(cond, msg):
    global fails
    if not cond: fails += 1; print('FAIL', msg)
check(len(A['letters']) == 28 and ''.join(l['c'] for l in A['letters']) == LET, '28 lettres dans l\'ordre')
for l in A['letters']:
    e = l['ex']; words = AR[e['s'] - 1][e['a'] - 1].split(' ')
    check(e['w'] < len(words) and l['c'] in base(words[e['w']]), f"exemple de {l['c']} : {words[e['w']] if e['w'] < len(words) else '?'}")
    if l['muq']:
        m = l['muq']; v = base(AR[m['s'] - 1][m['a'] - 1].split(' ')[0])
        check(v[m['pos'] - 1:m['pos']] == l['c'], f"lettre isolée {l['c']} dans {m['s']}:{m['a']} ({v})")
check(sum(1 for l in A['letters'] if l['muq']) == 14, '14 lettres isolées')
check(sorted(c for l in A['lessons'] if l['kind'] == 'letters' for c in l['letters']) == sorted(LET), 'chaque lettre dans une leçon')
for k, c in (('sun', 'ش'), ('moon', 'ق')):
    e = A['sunmoon'][k]; check(c in base(AR[e['s'] - 1][e['a'] - 1].split(' ')[e['w']]), f'exemple {k}')
check(all(c in LET for f in A['look'] for c in f), 'familles')
print(f'{fails} échec(s)'); sys.exit(1 if fails else 0)
