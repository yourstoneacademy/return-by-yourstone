# Sprint 30 — outils communs de la recette navigateur (Chromium headless / Playwright). Aucune valeur attendue n'est recalculée ici :
# elles sont LUES à l'écran (tableaux issus de `results`) ou sur la livraison Sprint 29 prise comme référence.
import sys, os, re, json, copy, math
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY, RETRO_REEL
RES = []
def check(i, d, f, info=""):
    try: r = f(); ok = bool(r); det = "" if ok else (str(info) or str(r))[:300]
    except Exception as e: ok = False; det = ("exception : " + str(e) + (" | " + str(info) if info else ""))[:320]
    RES.append({"id": i, "desc": d, "ok": ok, "detail": det}); print(("PASS " if ok else "FAIL ") + i + " " + d + (" -> " + det if det else ""), flush=True)
def entry(base, **sim):
    e = copy.deepcopy(base); e["simHypotheses"] = {**e.get("simHypotheses", {}), **sim}; return e
DETTE_H = dict(duree_projection=20, loyer_initial="900", interets_annee1="4200", capital_annee1="3600")
DETTE = entry(LEGACY, **DETTE_H); DETTE["id"] = "edette"
SANS = entry(LEGACY, duree_projection=20, loyer_initial="900"); SANS["id"] = "esans"
GROS = entry(LEGACY, duree_projection=20, loyer_initial="12000", interets_annee1="52000", capital_annee1="41000"); GROS["id"] = "egros"; GROS["bien"]["prix"] = "2000000"
C12 = entry(LEGACY, **{**DETTE_H, "duree_projection": 12}); C12["id"] = "e12"
C1 = entry(LEGACY, **{**DETTE_H, "duree_projection": 1}); C1["id"] = "e1"
C2 = entry(LEGACY, **{**DETTE_H, "duree_projection": 2}); C2["id"] = "e2"
RETRO = copy.deepcopy(RETRO_REEL); RETRO["id"] = "retro"
STORE = "JSON.stringify(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]).filter(([k])=>k!=='sl_last_save'))"
class Sess:
    def __init__(self, p, port, e, vw=1920, vh=1080, lang="fr", dl=None):
        self.port = port; self.dl = dl
        self.b = p.chromium.launch(); self.ctx = self.b.new_context(viewport={"width": vw, "height": vh}, accept_downloads=True)
        self.pg = self.ctx.new_page(); self.pg.set_default_timeout(9000); self.logs = []; self.api = []
        self.pg.on("console", lambda m: self.logs.append((m.type, m.text[:160])) if m.type in ("error", "warning") else None)
        self.pg.on("pageerror", lambda x: self.logs.append(("pageerror", str(x)[:200])))
        self.pg.on("request", lambda r: self.api.append(r.url) if "api.anthropic.com" in r.url else None)
        self.pg.goto(f"http://127.0.0.1:{port}/")
        es = e if isinstance(e, list) else [e]
        self.pg.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [es, es[0]["id"], lang])
        self.pg.reload(); self.pg.wait_for_timeout(1400)
    def tab(self, labels):
        labels = [labels] if isinstance(labels, str) else labels
        for lab in labels:
            loc = self.pg.get_by_role("button", name=lab, exact=True)
            if loc.count() == 0: loc = self.pg.get_by_text(lab, exact=True)
            if loc.count():
                try: loc.first.click(timeout=3000)
                except Exception:
                    self.pg.get_by_role("button", name=re.compile("Ouvrir le menu|Open menu")).first.click(); self.pg.wait_for_timeout(400); loc.first.click(timeout=3000)
                self.pg.wait_for_timeout(800)
                try: self.pg.get_by_role("button", name=re.compile("Fermer le menu|Close menu")).first.click(timeout=500); self.pg.wait_for_timeout(300)
                except Exception: pass
                return
        raise Exception("onglet introuvable " + str(labels))
    def t(self, tid): return self.pg.get_by_test_id(tid)
    def btn(self): return self.pg.get_by_test_id("export-html-btn")
    def export(self, name):
        with self.pg.expect_download() as d: self.btn().click()
        path = os.path.join(self.dl, name + ".html"); d.value.save_as(path); self.last_name = d.value.suggested_filename; return path
    def close(self): self.b.close()
def norm(s): return re.sub(r"\s+", " ", (s or "").replace("\u202f", " ").replace("\xa0", " ")).strip()
def num(s):
    """Texte d'affichage → nombre ; None pour « — » / vide. Gère « (41 000) », « −618 », « 0.38x↓ », « 2 982 € »."""
    s = norm(s).replace("−", "-").replace("€", "").replace("x", "").replace("✓", "").replace("~", "").replace("↓", "").replace(" ", "")
    if s in ("", "—", "-"): return None
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    try: v = float(s)
    except ValueError: return None
    return -v if neg else v
def norm_cmp(s):
    return norm(s).replace("−", "-").replace("€", "").replace("✓", "").replace("↓", "").replace("~", "").replace(" ", "").lower()
def norm_ids(html):
    ids = []
    for m in re.finditer(r'\bid="([^"]+)"', html):
        if m.group(1) not in ids: ids.append(m.group(1))
    for x in sorted(ids, key=lambda s: -len(s)): html = html.replace(x, f"ID_{ids.index(x)}")
    return re.sub(r"cd[a-z0-9]{5,9}", "ID", html)
JS_TABLES = "(sel)=>[...document.querySelectorAll(sel)].map(t=>[...t.rows].map(r=>[...r.cells].map(c=>c.textContent.replace(/[\\s\\u202f\\u00a0]+/g,' ').trim())))"
JS_LEAVES = """(sel)=>{const root=document.querySelector(sel);const out=[];
 const chk=[...root.children].find(c=>/^(Démarrage guidé|Guided setup)/.test(c.textContent.trim()));   // checklist d'activation : volontairement NON exportée
 const EX='table,select,option,button,svg,script,style,[data-testid=export-html-barre],[data-testid*=checklist]';
 const els=[root,...root.querySelectorAll('*')];
 for(const el of els){ if((chk&&chk.contains(el))||el.closest(EX))continue;
   // texte PROPRE de l'élément (nœuds texte directs concaténés) : insensible à la fusion de nœuds adjacents par la sérialisation HTML
   const t=Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').replace(/[\\s\\u202f\\u00a0]+/g,' ').trim(); if(t)out.push(t);}
 return out;}"""
def live_root(pg):
    pg.evaluate("()=>{const b=document.querySelector('[data-testid=export-html-barre]');b.parentElement.setAttribute('data-rt-live','1')}"); return "[data-rt-live='1']"
def rebuild(export_tables, live):
    p = 0
    for k, L in enumerate(live):
        d = len(L[0]) - 1; g = 1 if d <= 8 else math.ceil(d / 8); grp = export_tables[p:p + g]; p += g
        if len(grp) < g: return False, f"tableau {k} : {len(grp)}/{g} groupes"
        rows = []
        for i in range(len(L)):
            row = list(grp[0][i][:1])
            for t in grp:
                if t[i][0] != grp[0][i][0]: return False, f"tableau {k} ligne {i} : libellé non répété"
                row += t[i][1:]
            rows.append(row)
        if rows != L:
            for i, (a, b) in enumerate(zip(rows, L)):
                if a != b: return False, f"tableau {k} ligne {i} : {a[:5]} ≠ {b[:5]}"
            return False, f"tableau {k} : lignes {len(rows)} ≠ {len(L)}"
    return (p == len(export_tables)), f"{len(export_tables)-p} tableau(x) en trop"
def open_file(p, path, vw=1280, vh=900):
    b = p.chromium.launch(); pg = b.new_context(viewport={"width": vw, "height": vh}).new_page(); info = {"net": [], "logs": []}
    pg.on("request", lambda r: info["net"].append(r.url) if not r.url.startswith(("file:", "data:")) else None)
    pg.on("console", lambda m: info["logs"].append(m.text[:150]) if m.type in ("error", "warning") else None); pg.on("pageerror", lambda x: info["logs"].append(str(x)[:200]))
    pg.goto("file://" + os.path.abspath(path)); pg.wait_for_timeout(400); return b, pg, info
