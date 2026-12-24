"""Cache pinned CSL assets outside managed source, then generate offline runtime data."""
import concurrent.futures
import json
import gzip
import base64
import io
import xml.etree.ElementTree as ET
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
PIN = json.loads(Path(__file__).with_name('citations.json').read_text())
CACHE = ROOT / 'node_modules/.cache/extended-markdown/citations'
CACHE.mkdir(parents=True, exist_ok=True)
styles = {'apa': 'apa.csl', 'ieee': 'ieee.csl', 'chicago': 'chicago-notes-bibliography.csl'}
resources = [(name, 'styles', PIN['stylesCommit']) for name in styles.values()]
resources += [(name, 'locales', PIN['localesCommit']) for name in PIN['locales']]

def read(resource):
    name, repo, commit = resource
    path = CACHE / f'{commit}-{name}'
    if not path.is_file():
        url = f'https://raw.githubusercontent.com/citation-style-language/{repo}/{commit}/{name}'
        request = urllib.request.Request(url, headers={'User-Agent': 'Extended-Markdown-data-builder'})
        with urllib.request.urlopen(request, timeout=60) as response:
            contents = response.read().decode('utf-8')
        if not contents.lstrip().startswith('<?xml') or '</' not in contents:
            raise ValueError(f'Invalid CSL asset: {name}')
        path.write_text(contents)
    return name, path.read_text()

with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    contents = dict(pool.map(read, resources))
result = {
    'styles': {key: contents[name] for key, name in styles.items()},
    'locales': {name.removeprefix('locales-').removesuffix('.xml'): contents[name] for name in PIN['locales']},
}
DATA = ROOT / 'src/generated'
DATA.mkdir(exist_ok=True)
payload = json.dumps(result, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
# Keep the compression level and gzip header independent of Python's defaults.
compressed = io.BytesIO()
with gzip.GzipFile(fileobj=compressed, mode='wb', compresslevel=6, mtime=0) as stream:
    stream.write(payload)
(DATA / 'citations-compressed.json').write_text(json.dumps(base64.b64encode(compressed.getvalue()).decode('ascii')) + '\n')
print(f'CSL: {len(styles)} styles, {len(PIN["locales"])} locales (pinned, offline at runtime)')

# Locator labels come from the CSL locale data, including translated short/plural forms.
names = set('book chapter column figure folio issue line note opus page paragraph part section sub-verbo verse volume number'.split())
terms = {}
for language, xml in result['locales'].items():
    labels = {}
    for term in ET.fromstring(xml).iter('{http://purl.org/net/xbiblio/csl}term'):
        name = term.attrib.get('name')
        if name not in names:
            continue
        for value in [term.text, *(child.text for child in term)]:
            if value and value.strip():
                labels[value.strip()] = name
    terms[language] = labels
(DATA / 'citation-terms.json').write_text(json.dumps(terms, ensure_ascii=False, separators=(',', ':')) + '\n')
