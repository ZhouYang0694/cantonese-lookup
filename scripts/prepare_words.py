"""Reconcile the licensed official Words.hk CSV with the parser edition and sense index.
Usage: python3 scripts/prepare_words.py OFFICIAL.csv.gz OLD.csv OLD-DICT.json MANDARIN.tsv
The other source collections already present in docs/assets/core.gz are preserved.
"""
import argparse
import csv
import gzip
import hashlib
import io
import json
import re
from pathlib import Path
from assets import read_packed, write_packed as store_asset

ASSETS = Path(__file__).resolve().parents[1] / "docs/assets"
DATA_URL = "https://words.hk/faiman/request_data/"

def csv_rows(path):
    data = path.read_bytes()
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    return {r[0]:r for r in csv.reader(io.StringIO(data.decode("utf-8-sig"))) if len(r)>=6 and r[0].isdigit()}

def body_parts(row):
    header, _, body = row[2].partition("\n")
    return header, re.split(r"(?m)^----[ \t]*\r?$",body)

def paragraphs(block):
    # Preserve multiline definitions, bilingual examples and punctuation. Strip dictionary link markers.
    fields = {}
    lang = None
    for line in block.strip().splitlines():
        field = re.match(r"^([a-z]{3}|量詞):(.*)$",line)
        if field:
            lang = field[1]
            fields.setdefault(lang,[]).append(field[2].strip())
        elif lang and line.strip():
            fields[lang][-1] += "\n" + line.strip()
    return {k:[re.sub(r"#(?=[^\s#])","",s).strip() for s in v if s.strip()] for k,v in fields.items()}

def definition(block):
    pieces = re.split(r"(?im)^<eg>\s*$", block.replace("<explanation>","").strip())
    meaning = paragraphs(pieces[0]); examples = []
    for ex in pieces[1:]:
        langs = paragraphs(ex); item = {}
        for lang in ("yue","zho","eng","lzh"):
            text = "\n".join(langs.get(lang,[]))
            if not text: continue
            parts = re.fullmatch(r"(.*)\s+\(([a-zA-Z0-9\s.,'’!?\-]+)\)",text,re.S)
            reading = None
            if parts and re.search(r"[a-z]+[1-6]",parts[2]): text,reading=parts[1].strip(),parts[2]
            atoms = [["T",text]]
            item[lang] = [atoms,reading] if lang != "eng" else atoms
        if item: examples.append(item)
    def lines(lang):
        return [[["T",part]] for part in meaning.get(lang,[])]
    return {"yue":lines("yue"),"eng":lines("eng"),"egs":examples}

def convert(row):
    header, blocks = body_parts(row)
    if not header.startswith("(pos:"): return None
    tags = {}
    for key,value in re.findall(r"\(([^():]+):([^)]*)\)",header):
        tags.setdefault(key,[]).append(value.strip())
    variants = []
    for field in row[1].split(","):
        word,*readings = field.strip().split(":")
        if word: variants.append({"w":word,"readings":[r.strip().lower() for r in readings]})
    meanings = [definition(block) for block in blocks]
    if not variants or not any(d["yue"] or d["eng"] for d in meanings): return None
    return {"id":int(row[0]),"variants":variants,"poses":tags.get("pos",[]),"labels":tags.get("label",[]),
            "sims":tags.get("sim",[]),"ants":tags.get("ant",[]),"defs":meanings,"published":row[5].strip()=="已公開"}

def sense_alignment(before, after):
    # The index attaches to a sense, not to its position. A unique unchanged gloss
    # in either language can survive edits to examples or to the other translation.
    def keys(block):
        head=re.split(r"(?im)^<eg>\s*$",block,1)[0].replace("<explanation>","")
        langs=paragraphs(head)
        return {(lang," ".join(" ".join(langs.get(lang,[])).split()).casefold())
                for lang in ("yue","eng") if langs.get(lang)}
    old=[keys(b) for b in before]; new=[keys(b) for b in after]
    mapping={}
    for i,block in enumerate(before):
        identical=[j for j,other in enumerate(after) if block.strip()==other.strip()]
        if len(identical)==1:
            mapping[i]=identical[0];continue
        candidates=set()
        for key in old[i]:
            hits=[j for j,fields in enumerate(new) if key in fields]
            if len(hits)==1 and sum(key in fields for fields in old)==1: candidates.add(hits[0])
        if len(candidates)==1: mapping[i]=next(iter(candidates))
    return {i:j for i,j in mapping.items() if list(mapping.values()).count(j)==1}


def write_packed(name, value):
    raw=json.dumps(value,ensure_ascii=False,separators=(",",":")).encode()
    store_asset(ASSETS, name, raw)

def reconcile(official, original, parsed, reverse):
    current, prior = csv_rows(official), csv_rows(original)
    old = json.loads(parsed.read_text())
    entries, mapping = {}, {}
    unchanged=0
    for ident,row in current.items():
        previous=prior.get(ident)
        if previous and ident in old and previous[1:4]==row[1:4]:
            entry=old[ident]
            entry["published"]=row[5].strip()=="已公開"
            mapping[ident]={i:i for i in range(len(entry["defs"]))}
            unchanged+=1
        else:
            entry=convert(row)
            if entry is None: continue
            if previous and ident in old:
                old_blocks=[b.strip() for b in body_parts(previous)[1]]
                new_blocks=[b.strip() for b in body_parts(row)[1]]
                mapping[ident]=sense_alignment(old_blocks,new_blocks)
        entries[ident]=entry
    rows = reverse.read_text().splitlines()
    index = [rows[0]]
    for line in rows[1:]:
        fields=line.split("\t")
        if len(fields)!=4: continue
        new_i=mapping.get(fields[0],{}).get(int(fields[1]))
        if new_i is not None:
            fields[1]=str(new_i); index.append("\t".join(fields))
    core=json.loads(read_packed(ASSETS, "core.gz"))
    core["hkCount"]=len(entries);core["hkMandarin"]="\n".join(index)+"\n"
    write_packed("words-hk.gz",entries);write_packed("core.gz",core)
    report={"issuer":DATA_URL,"source_sha256":hashlib.sha256(official.read_bytes()).hexdigest(),
        "source_rows":len(current),"entries_with_definitions":len(entries),"unchanged_parsed_records":unchanged,
        "records_parsed_from_official_text":len(entries)-unchanged,"aligned_reverse_index_rows":len(index)-1}
    (ASSETS/"words-hk-edition.json").write_text(json.dumps(report,indent=2)+"\n")
    from lookup_assets import lookup_directory
    lookup_directory()
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("official","original","parsed","reverse"):p.add_argument(name,type=Path)
    reconcile(**vars(p.parse_args()))
