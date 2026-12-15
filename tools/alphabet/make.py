# Écrit www/alphabet/alphabet.json (données pédagogiques de l'alphabet).
# Les mots exemples ne sont jamais tapés : on donne {s, a, w} (sourate, verset, n° du mot)
# et l'appli lit le mot dans le texte du Coran embarqué (quran/ar.json).
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'www', 'alphabet', 'alphabet.json')

# lettre, nom, latin (pour les syllabes), non liante, conseil de prononciation, exemple (s, a, w)
L = [
 ('ا', 'alif', 'a', True, "Support d'une voyelle, ou « â » long. Ne se prononce pas seul.", (108, 1, 0)),
 ('ب', 'bâ', 'b', False, "« b » comme dans « bateau ».", (1, 1, 0)),
 ('ت', 'tâ', 't', False, "« t » comme dans « table ».", (111, 1, 0)),
 ('ث', 'thâ', 'th', False, "Comme le « th » anglais de « think » : la langue entre les dents, sans voix.", (102, 7, 0)),
 ('ج', 'jîm', 'j', False, "« dj » comme dans « djinn ».", (110, 1, 1)),
 ('ح', 'ḥâ', 'ḥ', False, "Un « h » soufflé fort du milieu de la gorge, comme pour embuer une vitre, sans raclement.", (1, 2, 0)),
 ('خ', 'khâ', 'kh', False, "Un « r » raclé du fond de la gorge, comme la « jota » espagnole.", (96, 2, 0)),
 ('د', 'dâl', 'd', True, "« d » comme dans « dos ».", (1, 4, 2)),
 ('ذ', 'dhâl', 'dh', True, "Comme le « th » anglais de « this » : la langue entre les dents, avec la voix.", (107, 6, 0)),
 ('ر', 'râ', 'r', True, "« r » roulé du bout de la langue.", (1, 3, 0)),
 ('ز', 'zây', 'z', True, "« z » comme dans « zéro ».", (99, 1, 1)),
 ('س', 'sîn', 's', False, "« s » comme dans « sac » (jamais « z »).", (87, 1, 0)),
 ('ش', 'shîn', 'sh', False, "« ch » comme dans « chat ».", (113, 2, 1)),
 ('ص', 'ṣâd', 'ṣ', False, "« s » emphatique : un « s » plus grave, le fond de la langue relevé.", (1, 7, 0)),
 ('ض', 'ḍâd', 'ḍ', False, "« d » emphatique : un « d » grave, les bords de la langue contre les molaires.", (1, 7, 8)),
 ('ط', 'ṭâ', 'ṭ', False, "« t » emphatique : un « t » grave, la langue appuyée et relevée.", (91, 6, 2)),
 ('ظ', 'ẓâ', 'ẓ', False, "« th » de « this » emphatique : grave, la langue entre les dents.", (94, 3, 2)),
 ('ع', 'ʿayn', 'ʿ', False, "Un son du fond de la gorge (on la serre), sans équivalent en français. À écouter.", (78, 1, 0)),
 ('غ', 'ghayn', 'gh', False, "Un « r » grasseyé, comme le « r » parisien.", (113, 3, 2)),
 ('ف', 'fâ', 'f', False, "« f » comme dans « fa ».", (110, 3, 0)),
 ('ق', 'qâf', 'q', False, "Un « k » prononcé tout au fond de la gorge (près de la luette).", (112, 1, 0)),
 ('ك', 'kâf', 'k', False, "« k » comme dans « kilo ».", (108, 1, 2)),
 ('ل', 'lâm', 'l', False, "« l » comme dans « lune ».", (112, 3, 0)),
 ('م', 'mîm', 'm', False, "« m » comme dans « mer ».", (114, 2, 0)),
 ('ن', 'nûn', 'n', False, "« n » comme dans « nuit ».", (101, 11, 0)),
 ('ه', 'hâ', 'h', False, "Un « h » léger et soufflé, comme un soupir.", (112, 1, 1)),
 ('و', 'wâw', 'w', True, "« w » comme dans « watt », ou « û » long (« ou »).", (103, 1, 0)),
 ('ي', 'yâ', 'y', False, "« y » comme dans « yaourt », ou « î » long.", (99, 4, 0)),
]
# Lettres isolées (al-muqaṭṭaʿât) récitées par Al-Husary
MUQ = {
 'ا': (2, 1, 'الٓمٓ', 'Alif Lâm Mîm', 1), 'ل': (2, 1, 'الٓمٓ', 'Alif Lâm Mîm', 2), 'م': (2, 1, 'الٓمٓ', 'Alif Lâm Mîm', 3),
 'ص': (7, 1, 'الٓمٓصٓ', 'Alif Lâm Mîm Ṣâd', 4), 'ر': (10, 1, 'الٓر', 'Alif Lâm Râ', 3),
 'ك': (19, 1, 'كٓهيعٓصٓ', 'Kâf Hâ Yâ ʿAyn Ṣâd', 1), 'ه': (19, 1, 'كٓهيعٓصٓ', 'Kâf Hâ Yâ ʿAyn Ṣâd', 2),
 'ي': (19, 1, 'كٓهيعٓصٓ', 'Kâf Hâ Yâ ʿAyn Ṣâd', 3), 'ع': (19, 1, 'كٓهيعٓصٓ', 'Kâf Hâ Yâ ʿAyn Ṣâd', 4),
 'ط': (20, 1, 'طه', 'Ṭâ Hâ', 1), 'س': (26, 1, 'طسٓمٓ', 'Ṭâ Sîn Mîm', 2), 'ح': (40, 1, 'حمٓ', 'Ḥâ Mîm', 1),
 'ق': (42, 2, 'عٓسٓقٓ', 'ʿAyn Sîn Qâf', 3), 'ن': (68, 1, 'نٓ', 'Nûn', 1),
}
GROUPS = [['ا', 'ب', 'ت', 'ث'], ['ج', 'ح', 'خ'], ['د', 'ذ', 'ر', 'ز', 'و'], ['س', 'ش', 'ص', 'ض'], ['ط', 'ظ', 'ع', 'غ'], ['ف', 'ق', 'ك', 'ل'], ['م', 'ن', 'ه', 'ي']]

def forms(c, nc):
    T = 'ـ'
    return {'iso': c, 'ini': c if nc else c + T, 'med': T + c if nc else T + c + T, 'fin': T + c}

letters = []
for c, name, lat, nc, tip, (s, a, w) in L:
    m = MUQ.get(c)
    letters.append({'c': c, 'name': name, 'lat': lat, 'nc': nc, 'tip': tip, 'forms': forms(c, nc), 'ex': {'s': s, 'a': a, 'w': w},
                    'muq': {'s': m[0], 'a': m[1], 'ar': m[2], 'tr': m[3], 'pos': m[4]} if m else None})

SUN = list('تثدذرزسشصضطظلن')
lessons = [{'id': f'g{i+1}', 'kind': 'letters', 'title': 'Lettres ' + ' '.join(g), 'letters': g} for i, g in enumerate(GROUPS)]
lessons += [
 {'id': 'lk', 'kind': 'lookalike', 'title': 'Les lettres qui se ressemblent'},
 {'id': 'v1', 'kind': 'short', 'title': 'Les voyelles courtes'},
 {'id': 'v2', 'kind': 'long', 'title': 'Les voyelles longues'},
 {'id': 's1', 'kind': 'signs', 'title': 'Sukûn, shadda, tanwîn'},
 {'id': 'p1', 'kind': 'special', 'title': 'Les cas particuliers'},
 {'id': 'sl', 'kind': 'sunmoon', 'title': 'Lettres solaires et lunaires'},
 {'id': 'r1', 'kind': 'read', 'title': 'Lire tes sourates'},
]
# Familles de lettres qui ne diffèrent que par les points (ou presque)
LOOK = [['ب', 'ت', 'ث', 'ن', 'ي'], ['ج', 'ح', 'خ'], ['د', 'ذ'], ['ر', 'ز'], ['س', 'ش'], ['ص', 'ض'], ['ط', 'ظ'], ['ع', 'غ'], ['ف', 'ق']]
# Exemples tirés du Coran : ال + lettre solaire (91:1, ash-shams) et lunaire (91:2, al-qamar)
SUNMOON = {'sun': {'s': 91, 'a': 1, 'w': 0}, 'moon': {'s': 91, 'a': 2, 'w': 0}}
data = {'version': 1, 'letters': letters, 'lessons': lessons, 'sun': SUN, 'look': LOOK, 'sunmoon': SUNMOON}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(data, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(letters), 'lettres,', len(lessons), 'leçons')
