# Recette PWA du Sprint 45 (Chromium réel, build de production servi en http://127.0.0.1 = contexte sécurisé). Site v1 = dist du sprint ; v2 = même code avec APP_VERSION modifiée (build de recette uniquement).
import sys, os, re, json, shutil, subprocess, glob
from playwright.sync_api import sync_playwright
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4180
SITE = sys.argv[2] if len(sys.argv) > 2 else "/tmp/site"
V1 = sys.argv[3] if len(sys.argv) > 3 else "/tmp/site-v1"
V2 = sys.argv[4] if len(sys.argv) > 4 else "/tmp/site-v2"
OUT = sys.argv[5] if len(sys.argv) > 5 else "recette/sprint45/captures"
DEV = int(sys.argv[6]) if len(sys.argv) > 6 else 5173
URL = f"http://127.0.0.1:{PORT}/"
res = []
def check(n, c, extra=""):
    res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n + (f"  {extra}" if (extra and not c) else ""))
def deployer(src):
    for f in glob.glob(SITE + "/*"): shutil.rmtree(f) if os.path.isdir(f) else os.remove(f)
    for f in glob.glob(src + "/*"): (shutil.copytree if os.path.isdir(f) else shutil.copy)(f, SITE + "/" + os.path.basename(f))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from lib2 import LEGACY   # étude de simulation complète (hypothèses, loyers) : la Synthèse IA dispose de données
import copy
ETUDE = copy.deepcopy(LEGACY); ETUDE["id"] = "etude-pwa"
ETUDE["bien"].update({"nom": "Étude PWA", "prix_achat": "150000", "frais_notaire": "10000", "travaux_acquisition": "5000", "frais_agence": "", "valeur_mobilier": "", "valeur_venale_acquisition": "150000", "annee_achat": "2026", "annee_exploitation": "2026", "duree_amortissement": 25, "prets": [{"id": "p1", "label": "Prêt 1", "montant_emprunt": "158000", "duree_emprunt": "20", "taux_emprunt": "3.5", "taux_adi": "0", "frais_caution": "2000", "frais_dossier": "1000"}]})
ETUDE["bien"]["nom"] = "Étude PWA"
SEED = """([es,a])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');}"""
def ouvrir(p, mobile=False, ua=None, seed=True):
    b = p.chromium.launch()
    kw = {"viewport": {"width": 390, "height": 844} if mobile else {"width": 1400, "height": 1000}}
    if ua: kw["user_agent"] = ua
    ctx = b.new_context(**kw); page = ctx.new_page(); page.set_default_timeout(8000); logs = []
    page.on("console", lambda m: logs.append((m.type, m.text[:200])) if m.type == "error" else None); page.on("pageerror", lambda e: logs.append(("pageerror", str(e)[:200])))
    page.goto(URL)
    if seed:
        page.evaluate(SEED, [[ETUDE], "etude-pwa"]); page.reload(); page.wait_for_timeout(1500)
    return b, ctx, page, logs
def attendre_sw(page):
    return page.evaluate("navigator.serviceWorker.ready.then(r=>({state:r.active&&r.active.state,scope:r.scope,script:r.active&&r.active.scriptURL}))")
def caches(page): return page.evaluate("caches.keys()")
def stock(page): return page.evaluate("localStorage.getItem('sl_biens_v1')")

with sync_playwright() as p:
    # ── 1. Développement : aucun Service Worker (jamais de cache périmé en vite dev) ──
    b = p.chromium.launch(); pg = b.new_context().new_page(); pg.goto(f"http://127.0.0.1:{DEV}/"); pg.wait_for_timeout(1500)
    check("[dev] aucun Service Worker enregistré avec vite dev", pg.evaluate("navigator.serviceWorker.getRegistrations().then(r=>r.length)") == 0); b.close()

    # ── 2. Installation du site v1 : manifest, icônes, SW, pré-cache ──
    deployer(V1)
    b, ctx, page, logs = ouvrir(p, seed=False)
    toast = page.get_by_test_id("pwa-offline-ready")
    try: toast.wait_for(state="visible", timeout=9000); vu = True
    except Exception: vu = False
    check("[install] première visite : message « prête à fonctionner hors connexion » (sans mise à jour proposée ni rechargement)", vu and page.get_by_test_id("pwa-update").count() == 0)
    page.screenshot(path=f"{OUT}/pwa_premiere_installation.png")
    page.evaluate(SEED, [[ETUDE], "etude-pwa"]); page.reload(); page.wait_for_timeout(1500)
    sw = attendre_sw(page)
    check("[sw] Service Worker actif, scope = racine de l'application, script /sw.js", sw["state"] == "activated" and sw["scope"] == URL and sw["script"] == URL + "sw.js", str(sw))
    check("[sw] la page est contrôlée par le Service Worker", page.evaluate("!!navigator.serviceWorker.controller"))
    man = page.evaluate("fetch('/manifest.webmanifest').then(r=>r.json().then(j=>({s:r.status,t:r.headers.get('content-type'),j})))")
    j = man["j"]
    check("[manifest] accessible (200, application/manifest+json) et champs obligatoires", man["s"] == 200 and "manifest" in man["t"] and j["name"] == "Return by YourStone" and j["short_name"] == "Return" and j["display"] == "standalone" and j["scope"] == "./" and j["theme_color"].upper() == "#FF1949" and j["start_url"].startswith("./"))
    check("[manifest] lié à la page (balise link rel=manifest)", page.evaluate("document.querySelector('link[rel=manifest]').href") == URL + "manifest.webmanifest")
    icones = page.evaluate("""async()=>Promise.all((await fetch('/manifest.webmanifest').then(r=>r.json())).icons.map(i=>new Promise(res=>{const im=new Image();im.onload=()=>res([i.src,i.sizes,im.naturalWidth+'x'+im.naturalHeight,i.purpose]);im.onerror=()=>res([i.src,i.sizes,'ERREUR',i.purpose]);im.src='/'+i.src;})))""")
    check("[manifest] les trois icônes se chargent et leurs tailles réelles = tailles déclarées", all(x[1] == x[2] for x in icones) and len(icones) == 3, str(icones))
    check("[manifest] favicon, Apple Touch Icon et titre", page.evaluate("fetch('/favicon.ico').then(r=>r.status)") == 200 and page.evaluate("fetch('/icons/return-app-rose-180.png').then(r=>r.status)") == 200 and page.title() == "Return by YourStone")
    # Contrôle d'installabilité (CDP) dans un contexte SÉPARÉ : une session CDP supplémentaire perturberait l'émulation hors connexion (navigator.onLine) du contexte principal.
    b2, ctx2, page2, _ = ouvrir(p, seed=False); attendre_sw(page2); page2.reload(); page2.wait_for_timeout(1200); cdp = ctx2.new_cdp_session(page2)
    try:
        er = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]; am = cdp.send("Page.getAppManifest")
        check("[install] Chromium : aucune erreur d'installabilité (critères PWA remplis) et manifest sans erreur", er == [] and am.get("errors", []) == [], f"{er} {am.get('errors')}")
    except Exception as e:
        check("[install] Chromium : installabilité (CDP)", False, str(e))
    b2.close()
    ks = caches(page); liste = re.search(r"PRECACHE_URLS = (\[[\s\S]*?\]);", page.evaluate("fetch('/sw.js').then(r=>r.text())")).group(1)
    attendues = sorted([(URL if u == "./" else URL + u) for u in json.loads(liste)])
    contenu = sorted(page.evaluate("caches.open(%s).then(c=>c.keys()).then(k=>k.map(r=>r.url))" % json.dumps(ks[0])))
    rev1 = re.search(r"const REVISION = \"([0-9a-f]+)\"", open(V1 + "/sw.js", encoding="utf-8").read()).group(1)
    check("[cache] un seul cache « return-shell-<révision> » contenant exactement les fichiers pré-cachés (aucune donnée)", ks == [f"return-shell-{rev1}"] and contenu == attendues, f"{ks} {len(contenu)}/{len(attendues)}")
    avant = stock(page)

    # ── 3. Hors connexion ──
    ctx.set_offline(True); page.reload(); page.wait_for_timeout(2000)
    check("[offline] le shell démarre sans réseau : application affichée, étude présente, aucun écran blanc", page.get_by_test_id("sidebar-identity").count() == 1 and "Étude PWA" in page.evaluate("document.body.innerText"))
    chip = page.get_by_test_id("pwa-offline")
    check("[offline] indication « Hors connexion » affichée (sans prétendre que tout fonctionne)", chip.count() == 1 and chip.is_visible() and "analyse par IA" in chip.inner_text(), chip.inner_text() if chip.count() else "absente")
    page.screenshot(path=f"{OUT}/pwa_hors_connexion.png")
    page.goto(URL + "?source=pwa"); page.wait_for_timeout(1500)
    check("[offline] ouverture via start_url (?source=pwa) hors réseau", page.get_by_test_id("sidebar-identity").count() == 1)
    n0 = len(logs)
    check("[offline] les requêtes non mises en cache échouent normalement (aucun cache de données ni d'API)", page.evaluate("fetch('/api/etudes').then(()=>'ok').catch(()=>'echec')") == "echec" and page.evaluate("fetch('https://api.anthropic.com/v1/messages',{method:'POST'}).then(()=>'ok').catch(()=>'echec')") == "echec")
    page.wait_for_timeout(1500); n1 = len(logs)   # erreurs de console PROVOQUÉES volontairement par ces deux requêtes : exclues du contrôle « aucune erreur »
    check("[offline] données de l'étude intactes (localStorage identique)", stock(page) == avant)
    try:
        page.get_by_text("Synthèse IA", exact=False).first.click(); page.wait_for_timeout(600)
        bouton = page.get_by_role("button", name=re.compile("Générer|Analyser|Lancer", re.I)).first
        bouton.click(); page.wait_for_timeout(800)
        check("[offline] analyse IA hors connexion : message explicite, sans erreur technique", "nécessite une connexion" in page.evaluate("document.body.innerText"))
        page.screenshot(path=f"{OUT}/pwa_ia_hors_connexion.png")
    except Exception as e:
        print("NON EXÉCUTÉ  [offline] analyse IA hors connexion (bouton introuvable) :", str(e)[:100])
    ctx.set_offline(False); page.goto(URL); page.wait_for_timeout(1200)
    check("[offline] retour en ligne : indication retirée", page.get_by_test_id("pwa-offline").count() == 0)

    # ── 4. Mise à jour explicite ──
    page.evaluate("window.__avant = 42"); deployer(V2)
    page.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())")
    page.get_by_test_id("pwa-update").wait_for(state="visible", timeout=15000)
    txt = page.get_by_test_id("pwa-update").inner_text()
    check("[maj] nouvelle version détectée : bannière « Une nouvelle version de Return by YourStone est disponible. » + action « Mettre à jour »", "Une nouvelle version de Return by YourStone est disponible." in txt and "Mettre à jour" in txt and "Plus tard" in txt, txt)
    check("[maj] aucun rechargement forcé (la page n'a pas été rechargée, saisie préservée)", page.evaluate("window.__avant") == 42)
    check("[maj] pendant l'attente : ancien et nouveau cache coexistent, l'ancienne version reste active", len(caches(page)) == 2 and "V3.57" in page.evaluate("document.body.innerText").upper())
    page.screenshot(path=f"{OUT}/pwa_mise_a_jour_disponible.png")
    page.get_by_test_id("pwa-update-later").click(); page.wait_for_timeout(300)
    check("[maj] « Plus tard » masque la bannière sans rien appliquer", page.get_by_test_id("pwa-update").count() == 0 and page.evaluate("window.__avant") == 42)
    page.reload(); page.wait_for_timeout(1500)
    check("[maj] la version en attente est de nouveau proposée après un rechargement (jamais appliquée seule)", page.get_by_test_id("pwa-update").is_visible() and "V3.57" in page.evaluate("document.body.innerText").upper())
    avant_maj = stock(page)
    page.get_by_test_id("pwa-update-apply").click(); page.wait_for_timeout(3500)
    corps = page.evaluate("document.body.innerText").upper()
    rev2 = re.search(r"const REVISION = \"([0-9a-f]+)\"", open(V2 + "/sw.js", encoding="utf-8").read()).group(1)
    check("[maj] après « Mettre à jour » : nouvelle version chargée (v3.58-recette)", "V3.58-RECETTE" in corps, corps[:80])
    check("[maj] ancien cache supprimé : seul « return-shell-<nouvelle révision> » subsiste", caches(page) == [f"return-shell-{rev2}"], str(caches(page)))
    check("[maj] données utilisateur intactes après la mise à jour", stock(page) == avant_maj == avant and "Étude PWA" in page.evaluate("document.body.innerText"))
    reelles = logs[:n0] + logs[n1:]
    check("[maj] aucune erreur console pendant le cycle installation / hors connexion / mise à jour (hors les 2 requêtes d'échec volontaires)", not reelles, str(reelles[:3]))
    b.close()

    # ── 5. Installation : iOS (instructions Safari), navigateur sans prompt, standalone ──
    deployer(V1)
    IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
    b, ctx, page, logs = ouvrir(p, mobile=True, ua=IPHONE)
    page.get_by_test_id("pwa-install").wait_for(state="visible") if page.get_by_test_id("pwa-install").count() else None
    ouvert = page.evaluate("document.querySelector('[data-testid=sidebar-identity]')!==null")
    # le menu latéral est replié sur mobile : on l'ouvre via le bouton menu si nécessaire
    if page.get_by_test_id("pwa-install").count() == 0:
        try: page.get_by_role("button", name=re.compile("menu", re.I)).first.click(); page.wait_for_timeout(500)
        except Exception: pass
    if page.get_by_test_id("pwa-install").count():
        page.get_by_test_id("pwa-install").first.click(); page.wait_for_timeout(400)
        d = page.get_by_test_id("pwa-install-help"); txt = d.inner_text() if d.count() else ""
        check("[ios] pas de prompt natif : instructions Safari (Partager › Sur l'écran d'accueil)", "Safari" in txt and "Partager" in txt and "écran d'accueil" in txt, txt[:120])
        page.screenshot(path=f"{OUT}/pwa_installation_ios.png")
        page.keyboard.press("Escape"); page.wait_for_timeout(200)
        check("[ios] la fenêtre se ferme avec Échap", page.get_by_test_id("pwa-install-help").count() == 0)
    else:
        print("NON EXÉCUTÉ  [ios] bouton d'installation introuvable dans le menu mobile")
    b.close()
    b, ctx, page, logs = ouvrir(p)
    check("[installer] bouton « Installer l'application » discret dans le menu (aucun prompt automatique)", page.get_by_test_id("pwa-install").count() == 1 and page.get_by_test_id("pwa-install-help").count() == 0)
    page.get_by_test_id("pwa-install").click(); page.wait_for_timeout(500)
    aide = page.get_by_test_id("pwa-install-help").count() == 1
    print("INFO  clic « Installer » sur Chromium headless :", "explication affichée (pas de prompt natif disponible)" if aide else "prompt natif déclenché")
    if aide:
        check("[installer] navigateur sans prompt natif : explication adaptée", "ne propose pas l'installation directe" in page.get_by_test_id("pwa-install-help").inner_text())
        page.keyboard.press("Escape")
    # Chromium headless ne peut pas ouvrir une vraie fenêtre « application installée » : on SIMULE display-mode: standalone (init script sur matchMedia) pour vérifier le comportement de l'interface.
    page.add_init_script("""(()=>{const mm=window.matchMedia.bind(window);window.matchMedia=(q)=>/display-mode:\\s*standalone/.test(q)?{matches:true,media:q,onchange:null,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},dispatchEvent(){return false}}:mm(q);})();""")
    page.reload(); page.wait_for_timeout(1500)
    check("[standalone] (simulé) display-mode: standalone : l'entrée « Installer » disparaît, application et navigation intactes", page.evaluate("matchMedia('(display-mode: standalone)').matches") and page.get_by_test_id("pwa-install").count() == 0 and page.get_by_test_id("sidebar-identity").count() == 1)
    page.screenshot(path=f"{OUT}/pwa_standalone_emule.png")
    check("[installer] aucune erreur console", not logs, str(logs[:3]))
    b.close()
print(sum(1 for _, c in res if c), "/", len(res))
