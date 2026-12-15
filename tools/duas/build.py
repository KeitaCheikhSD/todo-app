# Fabrique www/duas/duas.json à partir de la Citadelle du musulman (hisn_almuslim.json)
# et de notre sélection (select.json). L'arabe des douas de la Sunna est copié mot pour mot
# depuis la source, entre deux repères : il n'est jamais tapé à la main.
# Lancer : python3 -I tools/duas/build.py <chemin vers hisn_almuslim.json>
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'www', 'duas', 'duas.json')


def clean(t):
    # Mise en forme seulement : on retire les astérisques (appels de note du livre) et les espaces en trop
    return ' '.join(t.replace('*', ' ').split())


def extract(text, frm, to, did):
    text = clean(text)
    start = text.find(frm) if frm else 0
    if start < 0: raise ValueError(f'{did} : repère de début introuvable')
    if not to: return text[start:].strip()
    end = text.find(to, start)
    if end < 0: raise ValueError(f'{did} : repère de fin introuvable')
    return text[start:end + len(to)].strip()


def build(src_path, select_path):
    hisn = json.load(open(src_path, encoding='utf-8'))
    keys = list(hisn)
    sel = json.load(open(select_path, encoding='utf-8'))
    duas = []
    for s in sel['duas']:
        did = s['id']
        ar = None
        if 'hisn' in s:
            sec, ti = s['hisn']
            ar = extract(hisn[keys[sec]]['text'][ti], s.get('from'), s.get('to'), did)
        try:
            src_ar = ' · '.join(hisn[keys[a]]['footnote'][b].strip() for a, b in s.get('fn', []))
        except (IndexError, KeyError):
            raise ValueError(f'{did} : note de source introuvable')
        soir = None
        if s.get('soir'):
            # Formulation du soir : dans les notes du livre, après « وإذا أمسى قال : »
            parts = [clean(hisn[keys[a]]['footnote'][b]) for a, b in s['soir']['fn']]
            if not all(':' in t and 'أمسى' in t for t in parts): raise ValueError(f'{did} : note du soir introuvable')
            soir = {'ar': ' … '.join(t.split(':', 1)[1].strip() for t in parts), 'tr': s['soir']['tr']}
        duas.append({
            'id': did, 'title': s['title'], 'themes': s['themes'],
            'ar': ar, 'tr': s.get('tr'), 'fr': s.get('fr'), 'reward': s.get('reward'), 'note': s.get('note'),
            'src': s['src'], 'srcAr': src_ar,
            'quran': s.get('quran'), 'adhkar': s.get('adhkar'), 'soir': soir,
        })
    return {'version': 1, 'themes': sel['themes'], 'duas': duas}


if __name__ == '__main__':
    data = build(sys.argv[1], os.path.join(HERE, 'select.json'))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f"{len(data['duas'])} douas écrites dans {os.path.normpath(OUT)}")
