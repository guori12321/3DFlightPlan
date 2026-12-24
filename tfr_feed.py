"""Read FAA graphical TFR polygons only. No flight plan, user data or credentials."""
from datetime import datetime, timezone
import json
import math
import subprocess
import sys

URL = ('https://tfr.faa.gov/geoserver/TFR/ows?service=WFS&version=1.0.0&'
       'request=GetFeature&typeName=TFR:V_TFR_LOC&outputFormat=application/json')

def extract(data, now):
    stamp = datetime.fromisoformat(data['timeStamp'].replace('Z','+00:00'))
    if not -300 <= (now-stamp).total_seconds() <= 3600:
        raise ValueError('Unexpected source timestamp')
    features = data['features']
    if not features or len(features) != data['totalFeatures'] or len(features) != data['numberMatched']:
        raise ValueError('Empty or incomplete response')
    if data['crs']['properties']['name'].split(':')[-1] not in ('4269','4326'):
        raise ValueError('Unexpected CRS')
    result = []
    for f in features:
        g, p = f['geometry'], f['properties']
        if g['type'] not in ('Polygon','MultiPolygon'):
            raise ValueError('Non-polygon TFR')
        polygons = [g['coordinates']] if g['type']=='Polygon' else g['coordinates']
        if not polygons or any(not poly for poly in polygons):
            raise ValueError('Empty TFR')
        for poly in polygons:
            for ring in poly:
                if len(ring)<4 or ring[0]!=ring[-1]:
                    raise ValueError('Incomplete ring')
                for x,y in ring:
                    if not (math.isfinite(x) and math.isfinite(y) and abs(x)<=180 and abs(y)<=90):
                        raise ValueError('Bad coordinate')
        name = str(p['NOTAM_KEY'])[:100]+' · '+str(p.get('TITLE') or p.get('LEGAL') or '')[:250]
        result.append(dict(type='Feature',properties=dict(NAME=name,kind='TFR'),geometry=g))
    return dict(timeStamp=data['timeStamp'],count=len(result),features=result)

if __name__=='__main__':
    raw = subprocess.check_output(['curl','--fail','--silent','--show-error','--max-time','40',
                                   '--max-filesize','10000000','--retry','2',URL])
    json.dump(extract(json.loads(raw),datetime.now(timezone.utc)),sys.stdout,allow_nan=False,separators=(',',':'))
