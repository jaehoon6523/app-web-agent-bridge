"""Verify a provider copy against its official digest and the supplied wire."""
from pathlib import Path
import re, hashlib, json, string, sys
from collections import Counter
wire, copy = (Path(x).read_bytes() for x in sys.argv[1:3])
sha=lambda b: hashlib.sha256(b).hexdigest()
wire_sha,copy_sha = sys.argv[3:5] if len(sys.argv)>3 else (
    'ba55500786a5681f4ba22d72ee93ee75f7186acef15798bb08677d23dd37794e',
    'bb162906cf69322516186fe9296ae47eaf46683561f9b506688228672d3d5cdb')
assert sha(copy)==copy_sha
assert sha(wire)==wire_sha
w,c=wire.decode(),copy.decode()
links=0
def unlink(m):
    global links
    assert m[1]==m[2]
    links+=1
    return m[1]
c=re.sub(r'\[(https://chatgpt\.com/[^\]\n]*)\]\((https://chatgpt\.com/[^)\n]*)\)',unlink,c)
spaces=c.count('&#x20;')
c=c.replace('&#x20;',' ')
i=j=0
escapes=Counter()
while i<len(w) and j<len(c):
    if w[i]==c[j]:
        i+=1;j+=1
    elif c[j]=='\\' and j+1<len(c) and c[j+1]==w[i] and w[i] in string.punctuation:
        escapes[w[i]]+=1;j+=1
    else:
        raise ValueError(f'Unexplained difference at {i}, {j}')
assert i==len(w) and j==len(c)
print(json.dumps({'wireBytes':len(wire),'wireSha256':sha(wire),'copyBytes':len(copy),'copySha256':sha(copy),
 'exactAfterReversibleFormatting':True,'autolinks':links,'spaceEntities':spaces,
 'markdownEscapes':sum(escapes.values()),'escapedPunctuation':dict(escapes)},ensure_ascii=False))
