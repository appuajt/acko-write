"""Pulls every Use / Avoid example out of the published style guide.

    curl -sL <site url> -o /tmp/site.html && python3 scripts/extract-guide-examples.py /tmp/site.html

Writes docs/guide-examples.json: the guide's own ground truth for what is right
(Use) and what is wrong (Avoid), with the section and rule each one belongs to.
"""
import html, json, re, sys

page = open(sys.argv[1], encoding="utf8").read()
# Bold, italics and links sit inside a sentence, so removing them must not leave
# a gap ("due by 15 Jun" + "." must not become "15 Jun .").
INLINE = r"</?(?:strong|b|em|i|u|code|mark|a|span\s+class=\"hl[^\"]*\")(?:\s[^>]*)?>"
clean = lambda t: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(INLINE, "", t, flags=re.I)))).strip()

out = []
for sec in re.finditer(r'<section class="content-section" id="section-([^"]+)">(.*?)</section>', page, re.S):
    section, body = sec.groups()
    for block in re.finditer(r'<div class="rule-block">(.*?)(?=<div class="divider">|$)', body, re.S):
        chunk = block.group(1)
        heading = re.search(r'class="rule-heading">(.*?)</div>', chunk, re.S)
        rule = clean(heading.group(1)) if heading else ""
        for ex in re.finditer(r'<div class="example (use|avoid)">(.*?)</div>', chunk, re.S):
            kind, inner = ex.groups()
            text = re.search(r'class="ex-text">(.*?)</span>', inner, re.S)
            if not text:
                continue
            for piece in re.split(r"\s+·\s+", clean(text.group(1))):
                if piece:
                    out.append({"section": section, "rule": rule, "kind": kind, "text": piece})

json.dump(out, open("docs/guide-examples.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(len(out), "examples;", sum(e["kind"] == "use" for e in out), "use,", sum(e["kind"] == "avoid" for e in out), "avoid")
