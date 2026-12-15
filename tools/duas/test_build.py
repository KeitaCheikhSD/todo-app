# Tests du script de données des douas.
# Lancer : python3 -I tools/duas/test_build.py <chemin vers hisn_almuslim.json>
import json, os, sys, tempfile, traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
SRC = sys.argv[1]
SELECT = os.path.join(HERE, 'select.json')
THEMES = ['paradis', 'protection', 'pardon', 'angoisse', 'sommeil', 'repas', 'maison', 'voyage', 'maladie', 'famille', 'coran']


def load_build():
    import build
    return build


def test_extraction_exacte():
    b = load_build()
    out = b.build(SRC, SELECT)
    hisn = json.load(open(SRC, encoding='utf-8'))
    keys = list(hisn)
    sel = {d['id']: d for d in json.load(open(SELECT, encoding='utf-8'))['duas']}
    for d in out['duas']:
        s = sel[d['id']]
        if 'hisn' not in s:
            assert d['ar'] is None, d['id']
            continue
        text = b.clean(hisn[keys[s['hisn'][0]]]['text'][s['hisn'][1]])
        assert d['ar'] and d['ar'] in text, d['id']
        if s.get('from'): assert d['ar'].startswith(s['from']), d['id']
        if s.get('to'): assert d['ar'].endswith(s['to']), d['id']


def test_reperes_introuvables():
    b = load_build()
    sel = json.load(open(SELECT, encoding='utf-8'))
    bad = next(d for d in sel['duas'] if 'hisn' in d)
    bad = dict(bad, id='doua-test', **{'from': 'زززز'})
    sel['duas'] = [bad]
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='utf-8') as f:
        json.dump(sel, f, ensure_ascii=False)
    try:
        b.build(SRC, f.name)
    except ValueError as e:
        assert 'doua-test' in str(e)
    else:
        raise AssertionError('un repère introuvable doit faire échouer build()')
    finally:
        os.unlink(f.name)


def test_champs():
    b = load_build()
    out = b.build(SRC, SELECT)
    ids = [d['id'] for d in out['duas']]
    assert len(ids) == len(set(ids)), 'identifiants en double'
    assert [t['id'] for t in out['themes']] == THEMES
    for d in out['duas']:
        assert d['themes'] and all(t in THEMES for t in d['themes']), d['id']
        assert d['src'].strip() and d['title'].strip(), d['id']
        if d['ar']: assert d['srcAr'].strip(), d['id']
        if d['quran']:
            for q in d['quran']:
                assert 1 <= q['s'] <= 114 and 1 <= q['a'] <= q['b'], d['id']
        else:
            assert d['ar'] and d['fr'].strip() and d['tr'].strip(), d['id']
        if d['adhkar']:
            assert d['adhkar']['when'] in ('matin', 'soir', 'both') and d['adhkar']['count'] >= 1, d['id']


def test_couverture():
    b = load_build()
    out = b.build(SRC, SELECT)
    for t in THEMES:
        assert sum(t in d['themes'] for d in out['duas']) >= 2, t
    sayyid = next(d for d in out['duas'] if d['id'] == 'sayyid-istighfar')
    assert 'paradis' in sayyid['themes'] and 'البخاري 7/150' in sayyid['srcAr']
    assert sum(1 for d in out['duas'] if d['adhkar'] and d['adhkar']['when'] in ('matin', 'both')) >= 15
    assert sum(1 for d in out['duas'] if d['adhkar'] and d['adhkar']['when'] in ('soir', 'both')) >= 15
    soirs = [d for d in out['duas'] if d.get('soir')]
    assert len(soirs) == 6 and all('أمس' in d['soir']['ar'] for d in soirs)


if __name__ == '__main__':
    fails = 0
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            try:
                fn(); print('PASS', name)
            except Exception:
                fails += 1; print('FAIL', name); traceback.print_exc(limit=1)
    print(f'{fails} échec(s)')
    sys.exit(1 if fails else 0)
