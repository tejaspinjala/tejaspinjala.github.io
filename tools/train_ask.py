"""Trains the page's assistant and writes assets/ask/model.dat. Run: python3 tools/train_ask.py
Text -> hashed words, word pairs and letter chunks -> 64 hidden units -> one score per topic.
assets/js/ask.js repeats features() exactly; tests/ask.test.mjs checks that the two agree."""
import json, os, random, re, struct
import numpy as np
from sklearn.neural_network import MLPClassifier
from ask_questions import NAMES, QUESTIONS, TEMPLATES
from ask_test import FINAL, TEST
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); DIM, HIDDEN = 4096, 64
topics = list(json.load(open(ROOT + '/assets/ask/topics.json'))); rnd = random.Random(5)
STOP = set('a an the is are was were do does did you your youre of to in on for with and or it its that this have has had i me my can could would be at any how what where who when which why know used use worked work tell about kind much some so there been ever done get got make made built build they their as if up out when we us then than not just really like want need see show give good thing things stuff'.split())

SHORT = dict(u='you', ur='your', r='are', y='why', pls='please', plz='please', abt='about', wat='what', wut='what', whats='what', hows='how', wheres='where', whos='who', proj='project')

def fnv(s):
    h = 2166136261
    for c in s: h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    return h
def features(text):
    words = [SHORT.get(w, w) for w in re.sub(r'[^a-z0-9]+', ' ', re.sub(r"['’]", '', text.lower())).split()]; v = np.zeros(DIM)
    def add(s, w): v[fnv(s) % DIM] += w
    for i, w in enumerate(words):
        k = .22 if w in STOP else 1
        add('w ' + w, 1.6 * k)
        if i: add('p ' + words[i - 1] + ' ' + w, .35 if w in STOP and words[i - 1] in STOP else .8)
        p = '<' + w + '>'
        if k == 1:
            for n in (3, 4):
                for j in range(len(p) - n + 1): add(p[j:j + n], .45)
    return v / (np.linalg.norm(v) or 1)

base = [(q, t) for t, qs in QUESTIONS.items() for q in qs.split('|')] + [(f.format(n), t) for t, ns in NAMES.items() for n in ns for f in TEMPLATES]
# the page's own suggestions must always work
page = open(ROOT + '/assets/js/main.js').read(); page = page[page.index('const ASKS = {'):]; base += [(q, k) for k, q in re.findall(r"(\w+): '([^']*)'", page[:page.index('};')]) for _ in range(3)] + [("What’s your best project?", 'best'), ('How do you make AI reliable?', 'aiwork'), ('Where did you study?', 'education'), ('How do you keep AI honest?', 'aiwork')] * 3
held = {re.sub(r'\W+', ' ', q.lower()).strip() for part in (TEST, FINAL) for qs in part.values() for q in qs}; base = [(q, t) for q, t in base if re.sub(r'\W+', ' ', q.lower()).strip() not in held]
ASK = ['do you know {}', 'have you used {}', 'have you worked with {}', 'experience with {}', 'are you good at {}', 'how good are you at {}', 'do you support {}', 'what did you do with {}', 'have you written {}', 'have you built {}', 'where can i read about {}', 'can you do {}', 'got any {}', 'your {}', 'is {} something you do', 'how much {} do you have', 'what is your {}']
LEAD = ['', '', '', 'so ', 'hey, ', 'can you tell me ', 'i want to know ', 'please ', 'do you have any experience with ', 'what about ', 'have you ever done ', 'any ']
def vary(q):
    w = q.split()
    if len(w) <= 3 and rnd.random() < .45: q = rnd.choice(ASK).format(q); w = q.split()
    if len(w) > 3 and rnd.random() < .3: w.pop(rnd.randrange(len(w)))
    q = ' '.join(w)
    if len(q) > 6 and rnd.random() < .35:  # a typo
        i = rnd.randrange(len(q) - 1); q = rnd.choice([q[:i] + q[i + 1:], q[:i] + q[i + 1] + q[i] + q[i + 2:], q[:i] + q[i] + q[i:]])
    return (rnd.choice(LEAD) if len(w) < 5 else '') + q
count = {t: sum(1 for _, u in base if u == t) for t in topics}; most = 300
X, Y = [], []
for _ in range(150): X.append(features(' '.join(''.join(rnd.choice('abcdefghijklmnopqrstuvwxyz') for _ in range(rnd.randint(3, 9))) for _ in range(rnd.randint(1, 3))))); Y.append(topics.index('offtopic'))
for q, t in base:
    for k in range(max(2, round(most / count[t]))): X.append(features(q if k == 0 else vary(q))); Y.append(topics.index(t))
print(len(base), 'questions,', len(X), 'after variations,', len(topics), 'topics')
net = MLPClassifier((HIDDEN,), alpha=2e-3, learning_rate_init=3e-3, max_iter=12, batch_size=128, random_state=3).fit(np.array(X, 'f4'), Y)

def pack(m): s = np.abs(m).max() / 127; return s, np.round(m / s).astype('i1')
W1, W2 = net.coefs_; b1, b2 = net.intercepts_; s1, q1 = pack(W1); s2, q2 = pack(W2)
def run(q): h = np.maximum(0, features(q) @ (q1 * s1) + b1); z = h @ (q2 * s2) + b2; e = np.exp(z - z.max()); return e / e.sum()
def score(name, part):
    good = sure = sure_good = n = 0
    for t, qs in part.items():
        for q in qs:
            p = run(q); g = topics[p.argmax()]; n += 1; good += g == t; sure += p.max() >= .5; sure_good += p.max() >= .5 and g == t
            if g != t: print(f'   {q!r}: {g} {p.max():.0%}, should be {t}')
    print(f'{name}: {good}/{n} right; confident on {sure}, of which {sure_good} right'); return [int(v) for v in (good, n, sure_good, sure)]
score('seen while tuning', TEST); final = score('final, never tuned on', FINAL)
samples = {q: [topics[run(q).argmax()], round(float(run(q).max()), 4)] for q in ("what's your GPA?", 'have you used Elasticsearch', 'do you snowboard', 'what project did u work on', 'how do I bake bread')}
meta = json.dumps(dict(dim=DIM, hidden=HIDDEN, topics=topics, s1=float(s1), s2=float(s2), stop=sorted(STOP), short=SHORT, score=final, samples=samples, asked=len(base), exam=[[round(float(run(q).max()), 3), int(topics[run(q).argmax()] == t)] for t, qs in FINAL.items() for q in qs])).encode(); meta += b' ' * (-len(meta) % 4)
open(ROOT + '/assets/ask/model.dat', 'wb').write(struct.pack('<I', len(meta)) + meta + b1.astype('<f4').tobytes() + b2.astype('<f4').tobytes() + q1.tobytes() + q2.tobytes())
print('KB', os.path.getsize(ROOT + '/assets/ask/model.dat') // 1024)
