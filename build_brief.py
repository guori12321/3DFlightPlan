"""Build the optional public-use airport index from matching FAA NASR / d-TPP cycles."""
import csv
import gzip
import io
import json
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

cycle = '26_Nov_2026'
tpp = '2612'


def download(url):
    return subprocess.check_output(['curl', '-fsSL', url])


def archive(name):
    base = 'https://nfdc.faa.gov/webContent/28DaySub/extra/'
    return zipfile.ZipFile(io.BytesIO(download(f'{base}{cycle}_{name}_CSV.zip')))


def rows(z, name):
    with z.open(name+'.csv') as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding='latin1'))


airports = {}
with archive('APT') as z:
    for r in rows(z, 'APT_BASE'):
        if r['FACILITY_USE_CODE'] != 'PU' or r['ARPT_STATUS'] != 'O' or r['SITE_TYPE_CODE'] != 'A':
            continue
        if not (-125 <= float(r['LONG_DECIMAL'] or 0) <= -66 and 24 <= float(r['LAT_DECIMAL'] or 0) <= 50):
            continue
        key = r['ARPT_ID']
        airports[key] = dict(id=r['ICAO_ID'] or key, name=r['ARPT_NAME'], state=r['STATE_CODE'],
                             fuel=r['FUEL_TYPES'], tie=r['TRNS_STRG_TIE_FLAG'] == 'Y',
                             hangar=r['TRNS_STRG_HGR_FLAG'] == 'Y', rw=[], com=[], tower=r["TWR_TYPE_CODE"],
                             fee=r["LNDG_FEE_FLAG"], tpa=r["TPA"], ends={}, surface={})
    for r in rows(z, 'APT_RWY'):
        a = airports.get(r['ARPT_ID'])
        if a and r['RWY_LEN'] and r['RWY_WIDTH']:
            a['rw'].append([r['RWY_ID'], r['RWY_LEN'], r['RWY_WIDTH']])

            a['surface'][r['RWY_ID']] = r['SURFACE_TYPE_CODE']
    for r in rows(z, 'APT_RWY_END'):
        a = airports.get(r['ARPT_ID'])
        if a and r['RWY_END_ID'][:1].isdigit():
            a['ends'][r['RWY_END_ID']] = {k: r[col] for k, col in (
                ('displaced', 'DISPLACED_THR_LEN'), ('lda', 'LNDG_DIST_AVBL'),
                ('slope', 'RWY_GRAD'), ('grade', 'RWY_GRAD_DIRECTION'),
                ('aid', 'VGSI_CODE'), ('angle', 'VISUAL_GLIDE_PATH_ANGLE')) if r[col]}
    for r in rows(z, 'APT_RMK'):
        a = airports.get(r['ARPT_ID'])
        if not a:
            continue
        note = ' '.join(r['REMARK'].split())
        for key, pattern in [('noise', r'NOISE|NS ABT|AVOID (?:FLT|FLIGHT|OVERFL)'),
                             ('wind', r'SHEAR|LLWS|DOWNDRAFT|DOWN DRAFT|VARYING WIND|MICROBURST'),
                             ('service', r'TIE.?DOWN|PRKNG FEE|PARKING FEE|TRANSIENT PARK|TRNSNT PRK|SELF SERV|SELF-SERV|LDG FEE|LANDING FEE'),
                             ('limits', r'VASI|PAPI|\bTPA\b|PREF(?:ERRED)? (?:RY|RWY)')]:
            if re.search(pattern, note):
                a.setdefault(key, []).append(note)

with archive('FRQ') as z:
    for r in rows(z, 'FRQ'):
        a = airports.get(r['SERVICED_FACILITY'])
        if not a or a['state'] != r['SERVICED_STATE']:
            continue
        use, freq = r['FREQ_USE'], r['FREQ']
        if not freq.replace('.', '', 1).isdigit() or not 118 <= float(freq) < 137:
            continue
        if r['SERVICED_SITE_TYPE'] != 'AIRPORT' and not re.search('AWOS|ASOS', use):
            continue
        if not re.search(r'ATIS|AWOS|ASOS|CTAF|UNICOM|LCL/|GND/|CD/|APCH|DEP/|RCAG|CLASS [BC]', use):
            continue
        call = r['PRIMARY_APPROACH_RADIO_CALL'] if re.search('APCH|DEP/|RCAG|CLASS', use) else ''
        row = [use, freq, r['SECTORIZATION'], call, r['REMARK']]
        if row not in a['com']:
            a['com'].append(row)

root = ET.fromstring(download(f'https://aeronav.faa.gov/d-tpp/{tpp}/xml_data/d-tpp_Metafile.xml'))
assert root.get('cycle') == tpp
for field in root.iter('airport_name'):
    a = airports.get(field.get('apt_ident'))
    if not a or (field.get('icao_ident') and field.get('icao_ident') != a['id']):
        continue
    for chart in field.findall('record'):
        pdf = chart.findtext('pdf_name', '')
        if chart.findtext('chart_code') == 'APD' and re.fullmatch(r'[A-Z0-9]+\.PDF', pdf):
            a['diagram'] = pdf

assert len(airports) > 4000 and airports['RHV']['com'] and airports['O69']['tie']
payload = dict(cycle=cycle, tpp=tpp, airports=airports)
data = json.dumps(payload, separators=(',', ':'), sort_keys=True).encode()
Path(__file__).with_name('brief.gz').write_bytes(gzip.compress(data, mtime=0))
print(len(airports), 'public airports;', sum('diagram' in a for a in airports.values()), 'FAA diagrams')
