# Domain, e-mail és élő oldal ellenőrzése (élesítéskor és a napi figyelőben).
#   python3 eszkozok/domain_ellenorzes.py pelda.hu             → teljes lista: OK / FIGYELJ / HIBA
#   python3 eszkozok/domain_ellenorzes.py pelda.hu --figyelo   → csak az élő oldal (napi GitHub Action); HIBA esetén 1-es kóddal lép ki
# Mit néz:
#  - az oldal válaszol-e HTTPS-en (200), a http és a www ide irányít-e át, az SSL-tanúsítvány hány nap múlva jár le
#  - sitemap.xml, robots.txt, llms.txt elérhető-e (a Google és az AI-keresők ezekből dolgoznak)
#  - e-mail: MX, SPF, DMARC, DKIM (gyakori szelektorok). Enélkül az űrlap-értesítés és a cég levelei spambe mehetnek.
# A DNS-t HTTPS-en kérdezi (dns.google, tartalék: cloudflare-dns.com), így GitHub Actionben és bármilyen gépen fut.
import datetime
import json
import socket
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

args = [a for a in sys.argv[1:] if not a.startswith('--')]
FIGYELO = '--figyelo' in sys.argv
if len(args) != 1:
    sys.exit('használat: python3 eszkozok/domain_ellenorzes.py <domain> [--figyelo]')
D = args[0].lower().removeprefix('https://').removeprefix('http://').strip('/').removeprefix('www.')
res = []  # (szint, szöveg)


def r(level, msg):
    res.append((level, msg))


def dns(name, typ):
    for url in (f'https://dns.google/resolve?name={urllib.parse.quote(name)}&type={typ}',
                f'https://cloudflare-dns.com/dns-query?name={urllib.parse.quote(name)}&type={typ}'):
        try:
            req = urllib.request.Request(url, headers={'accept': 'application/dns-json', 'user-agent': 'domain-ellenorzes'})
            j = json.load(urllib.request.urlopen(req, timeout=10))
            return [a.get('data', '').strip('"').replace('" "', '') for a in j.get('Answer', []) or []]
        except (urllib.error.URLError, TimeoutError, ValueError, OSError):
            continue
    return None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def head(url, follow=True):
    op = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    try:
        resp = op.open(urllib.request.Request(url, headers={'user-agent': 'Mozilla/5.0 (domain-ellenorzes)'}), timeout=15)
        return resp.status, resp.geturl(), resp.read(300000).decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('location') or url, ''
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return None, str(e), ''


def cert_days(host):
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((host, 443), timeout=10) as s, ctx.wrap_socket(s, server_hostname=host) as t:
            exp = datetime.datetime.strptime(t.getpeercert()['notAfter'], '%b %d %H:%M:%S %Y %Z')
            return (exp - datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)).days
    except (OSError, ssl.SSLError, KeyError, ValueError):
        return None


# ---------------------------------------------------------------- élő oldal
st, final, body = head(f'https://{D}/')
if st == 200:
    r('OK', f'https://{D}/ válaszol (200)')
    if 'noindex' in body.split('</head>')[0]:
        r('HIBA', 'a főoldalon noindex van: a Google nem veszi fel (futtasd: python3 eszkozok/elesites.py ' + D + ')')
else:
    r('HIBA', f'https://{D}/ nem válaszol rendesen: {st} {final}')
days = cert_days(D)
if days is None:
    r('HIBA', 'az SSL-tanúsítvány nem olvasható')
elif days < 14:
    r('HIBA', f'az SSL-tanúsítvány {days} nap múlva lejár')
else:
    r('OK', f'SSL rendben, még {days} napig érvényes (a Netlify magától megújítja)')
for path, need in (('sitemap.xml', '<urlset'), ('robots.txt', 'Sitemap:'), ('llms.txt', '# ')):
    s2, _, b2 = head(f'https://{D}/{path}')
    if s2 == 200 and need in b2:
        r('OK', f'/{path} elérhető')
    else:
        r('HIBA' if FIGYELO else 'FIGYELJ', f'/{path} hiányzik vagy hibás ({s2})')
if not FIGYELO:
    s3, loc, _ = head(f'http://{D}/', follow=False)
    r('OK' if s3 in (301, 308) and str(loc).startswith('https://') else 'FIGYELJ', f'http → https átirányítás: {s3} {loc}')
    s4, loc4, _ = head(f'https://www.{D}/', follow=False)
    r('OK' if s4 in (301, 308) and D in str(loc4) and 'www.' not in str(loc4) else 'FIGYELJ',
      f'www → {D} átirányítás: {s4} {loc4} (a Netlifyn a www-t is add hozzá a domainhez)')

# ---------------------------------------------------------------- e-mail (csak a teljes ellenőrzésnél)
if not FIGYELO:
    mx = dns(D, 'MX')
    if mx is None:
        r('FIGYELJ', 'a DNS nem kérdezhető innen (hálózat): futtasd máshol, vagy a GitHub Actionben')
    else:
        txt = dns(D, 'TXT') or []
        spf = [t for t in txt if t.lower().startswith('v=spf1')]
        dmarc = [t for t in (dns('_dmarc.' + D, 'TXT') or []) if t.lower().startswith('v=dmarc1')]
        dkim = [s for s in ('google', 'default', 'selector1', 'selector2', 'k1', 'mail', 'dkim', 's1', 's2', 'mxvault')
                if any('p=' in t for t in (dns(f'{s}._domainkey.{D}', 'TXT') or []))]
        if not mx:
            # a domainről nem megy levél (pl. gmail-es cím): ilyenkor a hamisítás ellen "senki nem küldhet" SPF + szigorú DMARC kell
            r('OK', 'nincs MX: a domainre nem érkezik levél (a cég e-mailje máshol van)')
            if spf and spf[0].replace(' ', '').lower() == 'v=spf1-all':
                r('OK', 'SPF: v=spf1 -all (a domain nevében senki nem küldhet levelet)')
            else:
                r('FIGYELJ', 'levél nélküli domain: a hamisítás ellen tedd be a DNS-be: TXT @ "v=spf1 -all"' + (f' (most: {spf[0][:60]})' if spf else ''))
            if not (dmarc and 'p=reject' in dmarc[0].lower()):
                r('FIGYELJ', 'levél nélküli domain: TXT _dmarc "v=DMARC1; p=reject;" (ne lehessen a domain nevében csaló levelet küldeni)')
            else:
                r('OK', 'DMARC: ' + dmarc[0][:90])
        else:
            r('OK', 'MX: ' + ', '.join(m.split()[-1] for m in mx[:3]))
            if len(spf) == 1:
                r('OK', 'SPF: ' + spf[0][:90])
            else:
                r('HIBA', f'{len(spf)} db SPF rekord (pontosan 1 kell): a levelek spambe mehetnek. A tárhely/levelező súgója megadja a pontos sort.')
            if dmarc:
                r('OK' if 'p=none' not in dmarc[0].lower() else 'FIGYELJ', 'DMARC: ' + dmarc[0][:90] + ('' if 'p=none' not in dmarc[0].lower() else ' (p=none csak figyel; ha minden levél átmegy, szigoríts p=quarantine-re)'))
            else:
                r('HIBA', 'nincs DMARC rekord (_dmarc TXT). Kezdőnek: v=DMARC1; p=none; rua=mailto:<cég e-mail>')
            r('OK' if dkim else 'FIGYELJ', 'DKIM: ' + (', '.join(dkim) if dkim else 'gyakori szelektoron nem találtam; a levelező felületén kapcsold be, és ellenőrizd egy próbalevéllel (mail-tester.com)'))

for lv, msg in res:
    print(f'{lv:7} {msg}')
bad = [m for lv, m in res if lv == 'HIBA']
print(f'\n{D}: {len(bad)} hiba, {sum(1 for lv, _ in res if lv == "FIGYELJ")} figyelmeztetés')
sys.exit(1 if bad and FIGYELO else 0)
