"""Group records that the same query needs. This only affects download locality."""
from collections import Counter, defaultdict
import re
import unicodedata

TARGET = 420_000  # uncompressed bytes per independently fetched part


def partitions(core, entries, sizes):
    """Weighted union of related spellings, then deterministic first-fit packing.

    These are hints only. A missed hint costs more requests but cannot exclude a match.
    """
    def key(word):
        word = unicodedata.normalize("NFKC", word.strip().lower())
        folded = "".join(core["ts"].get(c, c) for c in word)
        # A space between two English words is meaningful. A CJK/Latin
        # boundary space is usually only typography, e.g. 做 gym and 做gym.
        return re.sub(r"(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fffa-z0-9])|(?<=[a-z0-9])\s+(?=[\u3400-\u9fff])", "", folded)

    forms, reverse, synonyms = defaultdict(set), defaultdict(set), defaultdict(set)
    for ident, entry in entries.items():
        for v in entry["variants"]:
            forms[key(v["w"])].add(ident)
    for line in core["hkMandarin"].splitlines()[1:]:
        ident, _, _, names = line.split("\t")
        for alias in names.split("/"):
            if alias and ident in entries:
                reverse[key(alias)].add(ident)
                synonyms[ident].add(key(alias))
    related, targets = defaultdict(set), defaultdict(set)
    for group in core["wordnet"] + core["mandarinSynonyms"]:
        aliases = {key(w) for w in group[1]}
        for alias in aliases:
            related[alias].update(aliases)
            if len(group) == 6:
                targets[alias].update(key(w) for w, _ in group[2])

    def reach(name):
        seeds = forms[name] | reverse[name]
        needed = seeds.copy()
        names = related[name].copy()
        for ident in seeds:
            for word in entries[ident].get("sims") or []:
                needed.update(forms[key(word)])
            names.update(synonyms[ident])
        for alias in names:
            needed.update(forms[alias], reverse[alias])
        for word in targets[name]:
            needed.update(forms[word])
        for ident in list(needed):
            for variant in entries[ident]["variants"]:
                needed.update(forms[key(variant["w"])])
        return needed

    links = Counter()
    for name in sorted(set(forms) | set(reverse) | set(related)):
        members = reach(name)
        # Star edges avoid the quadratic cost of every pair within a large sense.
        if 1 < len(members) <= 128:
            anchor = min(members, key=int)
            for member in members - {anchor}:
                links[anchor, member] += max(1, 120 // len(members))

    groups = {k: [k] for k in entries}
    owner = {k: k for k in entries}
    for u, v in sorted(links, key=lambda pair: (-links[pair], pair)):
        a, b = owner[u], owner[v]
        if a == b or sizes[a]+sizes[b] > TARGET * .86:
            continue
        if len(groups[a]) < len(groups[b]):
            a, b = b, a
        sizes[a] += sizes[b]
        for ident in groups[b]:
            owner[ident] = a
        groups[a].extend(groups.pop(b))

    parts, used = [], []
    for k in sorted(groups, key=lambda k: (-sizes[k], int(k))):
        index = next((i for i, n in enumerate(used) if n+sizes[k] <= TARGET), len(parts))
        if index == len(parts):
            parts.append([])
            used.append(0)
        parts[index].extend(groups[k])
        used[index] += sizes[k]
    return parts
