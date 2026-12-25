"""Download missing pinned standards inputs, then generate runtime tables.
Use --refresh to reacquire inputs. Cached builds require no network access.
"""
import json
from io import BytesIO
import tarfile
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'node_modules/.cache/extended-markdown'
CLDR_VERSION = '49'
CLDR_JSON_VERSION = '49.0.0'
UNICODE_VERSION = '18.0.0'

def download(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'ExtendedMarkdown-data-builder'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()

def fetch(url):
    return download(url).decode('utf-8')

cldr = f'https://raw.githubusercontent.com/unicode-org/cldr/release-{CLDR_VERSION}/'
files = {f'cldr/{name}': cldr + path for name, path in {
    'numberingSystems.xml': 'common/supplemental/numberingSystems.xml',
    'likelySubtags.xml': 'common/supplemental/likelySubtags.xml',
    'scriptMetadata.txt': 'common/properties/scriptMetadata.txt',
    'LICENSE': 'LICENSE',
    **{name+'.xml': 'common/rbnf/'+name+'.xml' for name in ('root','zh','zh_Hant','ja')}
}.items()}
for name in ('Scripts.txt','PropertyValueAliases.txt'):
    files['unicode/'+name] = f'https://www.unicode.org/Public/{UNICODE_VERSION}/ucd/'+name

locale_path = 'cldr/locale-numbering.json'
locale_url = f'https://registry.npmjs.org/cldr-numbers-full/-/cldr-numbers-full-{CLDR_JSON_VERSION}.tgz'
sources = {**files, locale_path: locale_url}
stamp = CACHE / 'sources.json'
inputs = [CACHE / path for path in sources]
cached_sources = json.loads(stamp.read_text()) if stamp.is_file() else {}
if '--refresh' in sys.argv or cached_sources != sources or not all(path.is_file() for path in inputs):
    print('Downloading pinned standards into node_modules/.cache/extended-markdown.', flush=True)
    for path, url in files.items():
        destination = CACHE/path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(fetch(url), encoding='utf-8')
    # Read the exact Unicode-published package without installing or vendoring it.
    records = {}
    with tarfile.open(fileobj=BytesIO(download(locale_url)), mode='r:gz') as archive:
        for entry in archive:
            match = re.fullmatch(r'package/main/([^/]+)/numbers.json', entry.name)
            if match:
                name = match[1]
                numbers = json.load(archive.extractfile(entry))['main'][name]['numbers']
                records[name] = {'default': numbers['defaultNumberingSystem'], **numbers.get('otherNumberingSystems', {})}
    if not records:
        raise ValueError('CLDR locale package contains no numbering preferences')
    (CACHE / locale_path).write_text(json.dumps(dict(sorted(records.items())), ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
    stamp.write_text(json.dumps(sources, indent=2)+'\n', encoding='utf-8')

DATA = ROOT / 'src/generated'
DATA.mkdir(exist_ok=True)

def write(name, value):
    (DATA / name).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')

cldr = CACHE / 'cldr'
write('locales.json', json.loads((cldr / 'locale-numbering.json').read_text()))
systems = {n.attrib['id']: {k: v for k, v in n.attrib.items() if k != 'id'}
           for n in ET.parse(cldr / 'numberingSystems.xml').iter('numberingSystem')}
assert all(len(v['digits']) == 10 for v in systems.values() if v['type'] == 'numeric')
write('numbering.json', systems)

# Read the normative RBNF text rather than the deprecated redundant XML rules.
rbnf = {
    locale: {
        group.attrib['type']: (group.findtext('rbnfRules') or '').strip()
        for group in ET.parse(cldr / f'{locale}.xml').iter('rulesetGrouping')
    }
    for locale in ('root', 'zh', 'zh_Hant', 'ja')
}
write('rbnf.json', rbnf)

aliases = {}
for line in (CACHE / 'unicode/PropertyValueAliases.txt').read_text().splitlines():
    fields = [f.strip() for f in line.split('#')[0].split(';')]
    if len(fields) >= 3 and fields[0] == 'sc':
        aliases[fields[2]] = fields[1]
ranges = []
for line in (CACHE / 'unicode/Scripts.txt').read_text().splitlines():
    fields = [f.strip() for f in line.split('#')[0].split(';')]
    if len(fields) != 2:
        continue
    span = fields[0].split('..')
    ranges.append([int(span[0], 16), int(span[-1], 16), aliases[fields[1]]])
write('scripts.json', sorted(ranges))
metadata = {}
for line in (cldr / 'scriptMetadata.txt').read_text().splitlines():
    fields = [f.strip() for f in line.split('#')[0].split(';')]
    if len(fields) > 6:
        metadata[fields[0]] = {'rtl': fields[6] == 'YES'}
write('script-metadata.json', metadata)
likely = {n.attrib['from'].replace('_', '-'): n.attrib['to'].replace('_', '-')
          for n in ET.parse(cldr / 'likelySubtags.xml').iter('likelySubtag')}

# Find the numbering systems that prose in each script can mean. Finding them at start-up took
# most of the time that the plugin needs to load.
preferences = json.loads((cldr / 'locale-numbering.json').read_text())
script_at = {point: script for first, last, script in ranges for point in range(first, last + 1)}
native, common = {}, {}
for locale, maximized in likely.items():
    language, script = maximized.split('-')[:2]
    known = next((preferences[key] for key in (locale, f'{language}-{script}', locale.split('-')[0])
                  if key in preferences), None)
    system = known and known.get('native', known['default'])
    if locale.startswith('und') or 'digits' not in systems.get(system, {}):
        continue
    digits = {script_at.get(ord(digit), 'Zyyy') for digit in systems[system]['digits']}
    # A locale's digits from an unrelated script do not establish a convention
    # for transliterated prose. Common-script decimal digits remain applicable.
    if digits <= {'Zyyy', 'Zinh'}:
        common.setdefault(script, set()).add(system)
    # Generic Latin fallbacks in a minority locale are not evidence that prose in
    # another script uses Latin digits. Competing native digit sets (Arab, for
    # example) remain ambiguous and require language metadata.
    if script in digits or (script == 'Latn' and system == 'latn'):
        native.setdefault(script, set()).add(system)
write('script-systems.json', {script: sorted(ids) for script, ids in sorted({**common, **native}.items())})
print(f'CLDR {CLDR_VERSION}: {len(systems)} systems; Unicode {UNICODE_VERSION}: {len(ranges)} script ranges')
