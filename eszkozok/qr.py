# Asztali QR-kód az étlaphoz (vagy bármilyen címhez), nyomtatható SVG-ben.
#   pip install qrcode            (egyszer)
#   python3 eszkozok/qr.py                    → az oldal.json domainje (vagy netlify címe) + /#etlap
#   python3 eszkozok/qr.py https://pelda.hu/#etlap qr-asztal
# Kimenet: forras/qr/<nev>.svg (nem a site/-ba: nyomdába megy, nem az oldalra). Vektoros, bármekkorára nagyítható.
# Tipp: a QR mindig a weboldal étlapjára mutasson, ne PDF-re: így az ár egy helyen változik (étlap, QR, Google ugyanazt mutatja).
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
try:
    import qrcode
    import qrcode.image.svg
except ImportError:
    sys.exit('hiányzik a qrcode csomag: pip install qrcode')
cfg = json.loads((ROOT / 'oldal.json').read_text())
args = [a for a in sys.argv[1:]]
if args:
    url = args[0]
else:
    base = ('https://' + cfg['domain']) if cfg.get('domain') else cfg.get('netlify', '').rstrip('/')
    if not base:
        sys.exit('nincs domain és netlify cím az oldal.json-ban: add meg a címet paraméterként')
    url = base + '/#etlap'
name = args[1] if len(args) > 1 else 'qr-etlap'
out = ROOT / 'forras' / 'qr' / f'{name}.svg'
out.parent.mkdir(parents=True, exist_ok=True)
q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=4)
q.add_data(url)
q.make(fit=True)
q.make_image(image_factory=qrcode.image.svg.SvgPathImage).save(str(out))
print('kész:', out.relative_to(ROOT), '→', url)
