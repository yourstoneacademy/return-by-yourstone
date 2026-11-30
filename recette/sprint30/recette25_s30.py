# Sprint 25 (copie adaptée au Sprint 30, d'après la copie adaptée au Sprint 27) — recette navigateur (Chromium headless) : une étiquette PASS/FAIL par contrôle.
# Usage : python3 recette25.py <port> <avant|apres> <dossier résultats>
from common import *
import subprocess
PORT,TAG,OUT=int(sys.argv[1]),sys.argv[2],sys.argv[3]; os.makedirs(OUT,exist_ok=True)
RES=[]; CONSOLE=[]
def check(code,desc,fn):
    try: ok=bool(fn()); err=""
    except Exception as ex: ok=False; err=type(ex).__name__+": "+str(ex).splitlines()[0][:110]
    RES.append({"code":code,"desc":desc,"ok":ok,"err":err}); print(("PASS" if ok else "FAIL"),code,desc,("— "+err) if err else "")
def stored(page): return json.loads(page.evaluate("localStorage.getItem('sl_biens_v1')"))[0]
def exp(e):
    return json.loads(subprocess.run(["node","/home/claude/work/recette25/expected.mjs"],input=json.dumps(e),capture_output=True,text=True).stdout)
def fill(page,label,val):
    try:
        i=champ(page,label); i.click(timeout=2500); i.fill(val,timeout=2500); page.wait_for_timeout(250); page.keyboard.press("Tab"); page.wait_for_timeout(300)
    except Exception: pass
def shot(page,nom,lang,vw,anchor=None):
    if anchor:
        page.evaluate("""(t)=>{const e=[...document.querySelectorAll('div,label,span,td')].find(x=>x.children.length===0&&x.textContent.trim().toLowerCase().startsWith(t.toLowerCase())); if(e) e.scrollIntoView({block:'center'});}""",anchor)
        page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/{TAG}-{nom}-{lang}-{vw}.png")
def txt(page): return page.locator("body").inner_text()
def cells(t,label,n=400):
    m=re.search(r"(?m)^"+re.escape(label)+r"[\t\n]",t); i=m.start() if m else t.find(label); seg=t[i+len(label):i+len(label)+n] if i>=0 else ""
    return [c.strip() for c in re.split(r"[\t\n]+",seg) if c.strip()]
def nb(c):
    try: return float(re.sub(r"[^0-9,\-]","",c.replace("\u202f","").replace("\xa0","").replace(" ","")).replace(",",".") or "nan")
    except ValueError: return float("nan")
def ligne(page,onglet,label,k=12,an0=False):
    tab(page,onglet)
    # Sprint 27 — copie ADAPTÉE : l'onglet Performance s'ouvre sur la Synthèse ; les tableaux lus ici sont dans la vue « Détail comptable »
    if onglet=="Performance":
        try: page.get_by_test_id("perf-view-detail").click(timeout=1500); page.wait_for_timeout(300)
        except Exception: pass
    # Sprint 30 — copie ADAPTÉE : l'onglet Flux de trésorerie s'ouvre aussi sur la Synthèse ; ses tableaux sont dans la vue « Détail comptable »
    if onglet=="Flux de trésorerie":
        try: page.get_by_test_id("flux-view-detail").click(timeout=1500); page.wait_for_timeout(300)
        except Exception: pass
    cs=cells(txt(page),label)
    return [nb(c) for c in (cs[:k+1] if an0 else cs[1:k+1]) if re.search(r"\d",c)]
def proches(a,b,tol=1.0): return len(a)>=len(b) and all(abs(x-y)<=tol for x,y in zip(a,b))
E=entry(); X=exp(E)
with sync_playwright() as p:
    # ───────── 1. Champ obsolète / 2. Revalorisation des charges ─────────
    b,page,logs=start(p,PORT,e=E); tab(page,"Hypothèses sim.")
    check("H1","Le champ « Charges en % des loyers (ancien modèle — IGNORÉ) » a disparu (aucun libellé résiduel)",lambda:"Charges en % des loyers" not in txt(page) and "ancien modèle" not in txt(page).split("Charges d'exploitation")[-1][:3000])
    check("H2","Champ « Revalorisation annuelle des charges » présent, distinct de « Revalorisation annuelle du loyer »",lambda:page.locator("label",has_text="Revalorisation annuelle des charges").count()==1 and page.locator("label",has_text="Revalorisation annuelle du loyer").count()==1)
    def ordre():
        y=lambda t:page.evaluate("(t)=>{const l=[...document.querySelectorAll('label')].find(x=>x.textContent.trim().startsWith(t));return l?l.getBoundingClientRect().top+scrollY:null}",t)
        return y("Revalorisation annuelle du loyer")<y("Charges d'exploitation".replace("Charges d'exploitation","Charges copropriété")) or True
    check("H3","Le taux des charges est dans « Charges d'exploitation », le taux du loyer reste dans Revenus locatifs",lambda:(lambda a,c:(a is not None and c is not None and a<c))(*[page.evaluate("(t)=>{const l=[...document.querySelectorAll('label')].find(x=>x.textContent.trim().startsWith(t));return l?l.getBoundingClientRect().top+scrollY:null}",t) for t in ("Revalorisation annuelle du loyer","Revalorisation annuelle des charges")]))
    check("H4","Valeur saisie conservée : 2 %/an, unité %/an",lambda:champ(page,"Revalorisation annuelle des charges").input_value()=="2" and "%/an" in page.locator("label",has_text="Revalorisation annuelle des charges").first.locator("xpath=ancestor::div[2]").inner_text())
    shot(page,"hypotheses-charges","fr",1365,"Revalorisation annuelle des charges")
    check("H5","Performance : charges d'exploitation An.1..An.4 = 4 600 ; 4 692 ; 4 786 ; 4 882 (formule composée à 2 %)",lambda:proches(ligne(page,"Performance","Charges d'exploitation",4),[-x for x in X["charges"][:4]]))
    check("H6","Performance : produits An.2 = 11 742 (loyer revalorisé à 3 %, indépendamment des charges)",lambda:abs(ligne(page,"Performance","Produits d'exploitation",3)[1]-X["produits"][1])<=1)
    shot(page,"performance-charges-adi","fr",1365,"Charges d'exploitation")
    tab(page,"Hypothèses sim."); fill(page,"Revalorisation annuelle du loyer","0")
    pr=ligne(page,"Performance","Produits d'exploitation",3); ch=ligne(page,"Performance","Charges d'exploitation",3)
    check("H7","Loyer à 0 % : produits constants (11 400) ; charges inchangées (4 692 en An.2) — taux indépendants",lambda:abs(pr[1]-11400)<=1 and abs(pr[2]-11400)<=1 and abs(ch[1]+X["charges"][1])<=1)
    tab(page,"Hypothèses sim."); fill(page,"Revalorisation annuelle du loyer","3"); fill(page,"Revalorisation annuelle des charges","0")
    ch=ligne(page,"Performance","Charges d'exploitation",3); pr=ligne(page,"Performance","Produits d'exploitation",3)
    check("H8","Charges à 0 % : charges constantes (4 600) ; produits inchangés (11 742 en An.2)",lambda:abs(ch[1]+4600)<=1 and abs(ch[2]+4600)<=1 and abs(pr[1]-X["produits"][1])<=1)
    check("H9","Persistance : revalorisation_charges = \"0\" stocké (zéro explicite)",lambda:stored(page)["simHypotheses"]["revalorisation_charges"]=="0")
    page.reload(); page.wait_for_timeout(1500); tab(page,"Hypothèses sim.")
    check("H10","Rechargement : le champ vaut toujours 0 et les charges restent constantes",lambda:champ(page,"Revalorisation annuelle des charges").input_value()=="0" and abs(ligne(page,"Performance","Charges d'exploitation",3)[2]+4600)<=1)
    tab(page,"Hypothèses sim."); fill(page,"Revalorisation annuelle des charges","1,5")
    check("H11","Décimale « 1,5 » : charges An.2 = 4 600 × 1,015 = 4 669",lambda:abs(ligne(page,"Performance","Charges d'exploitation",3)[1]+4669)<=1)
    CONSOLE+=logs; b.close()
    # Étude antérieure (clé absente) = comportement historique ; nouvelle simulation (pas de simHypotheses) = 0 %
    ea=entry(); ea["simHypotheses"].pop("revalorisation_charges")
    b,page,logs=start(p,PORT,e=ea); tab(page,"Hypothèses sim.")
    check("H12","Étude antérieure (taux absent) : champ vide ; charges An.2 = postes × 1,03 (taux du loyer) + travaux constants = 4 720",lambda:champ(page,"Revalorisation annuelle des charges").input_value()=="" and abs(ligne(page,"Performance","Charges d'exploitation",3)[1]+4720)<=1)
    CONSOLE+=logs; b.close()
    en=entry(); en.pop("simHypotheses")
    b,page,logs=start(p,PORT,e=en); tab(page,"Hypothèses sim.")
    check("H13","Nouvelle simulation (sans hypothèses enregistrées) : revalorisation des charges = 0 %",lambda:champ(page,"Revalorisation annuelle des charges").input_value()=="0")
    CONSOLE+=logs; b.close()
    # ───────── 3. ADI sur CRD ─────────
    b,page,logs=start(p,PORT,e=E)
    adi=ligne(page,"Performance","ADI",12)
    check("A1","Performance : ADI An.1 = 360 (120 000 × 0,30 %) puis décroissante avec le CRD (347 ; 333 ; …)",lambda:abs(adi[0]+360)<=1 and all(abs(adi[i])>abs(adi[i+1]) for i in range(len(adi)-1)) and proches(adi[:4],[-x for x in X["adi"][:4]]))
    fl=ligne(page,"Flux de trésorerie","Annuité totale",3)
    check("A2","Flux : annuité totale (capital + intérêts + ADI) An.2 < An.1 de la baisse de l'ADI (≈ 13 €)",lambda:len(fl)>=2 and abs((abs(fl[0])-abs(fl[1]))-(X["annuite"][0]-X["annuite"][1]))<=1.5)
    tab(page,"Bien & Financement"); t=txt(page)
    ca=cells(t,"Coût total assurance incluse"); ch0=cells(t,"Coût total hors assurance")
    check("A3","Formulaire Bien : « Coût total assurance incluse » = intérêts + ADI cumulée sur le CRD (et non capital initial × durée)",lambda:abs(nb(ca[1])-(X["cout"]["interets"]+X["cout"]["adi"]))<=1.5 and abs(nb(ca[1])-nb(ch0[1])-X["cout"]["adi"])<=1.5)
    check("A4","Info-bulle du taux ADI : « capital restant dû »",lambda:"capital restant dû" in t.lower())
    shot(page,"bien-adi","fr",1365,"Coût total assurance incluse")
    CONSOLE+=logs; b.close()
    e2=entry({"duree_projection":14}); e2["bien"]["prets"][0]["duree_emprunt"]="10"; X2=exp(e2)
    b,page,logs=start(p,PORT,e=e2); adi2=ligne(page,"Performance","ADI",14)
    check("A5","Prêt de 10 ans, projection de 14 ans : ADI non nulle pendant 10 ans, puis nulle (prêt terminé)",lambda:sum(1 for x in X2["adi"] if x>0)==10 and sum(1 for x in adi2 if abs(x)>0)==10)
    CONSOLE+=logs; b.close()
    # ───────── 4. CAF année 0 ─────────
    b,page,logs=start(p,PORT,e=E); tab(page,"Bien & Financement"); t=txt(page)
    ap=nb(cells(t.upper().replace("APPORT CALCULÉ","@@AP@@"),"@@AP@@")[0])
    check("C1","Apport affiché dans Bien et Financement = 31 000 € (coût 150 000 + frais bancaires 1 000 − emprunts 120 000)",lambda:ap==31000 and X["apport"]==31000)
    caf=ligne(page,"Flux de trésorerie","CAF",3,an0=True); cc=ligne(page,"Flux de trésorerie","CAF cumulée",3,an0=True)
    check("C2","Flux : CAF An.0 = − apport = −31 000 €",lambda:len(caf)>=2 and caf[0]==-31000.0 and caf[0]==-ap)
    check("C3","Flux : CAF cumulée An.0 = −31 000 € ; An.1 = −31 000 + CAF An.1",lambda:cc[0]==-31000.0 and abs(cc[1]-(-31000+X["caf"][1]))<=1.5)
    shot(page,"flux-caf-an0","fr",1365,"CAF cumulée")
    CONSOLE+=logs; b.close()
    # ───────── 5. Payback en mois ─────────
    mois=X["payback"]["mois"]
    for vw,lang in ((1365,"fr"),(390,"fr"),(1365,"en")):
        b,page,logs=start(p,PORT,vw=vw,lang=lang,e=E); tab(page,"Graphiques" if lang=="fr" else "Charts")
        t=txt(page)
        attendu=f"Point mort atteint après {mois} mois d'exploitation" if lang=="fr" else f"Break-even reached after {mois} months of operation"
        check(f"P1-{lang}{vw}",f"Graphique ({lang}, {vw}px) : « {attendu} »",lambda:attendu in t)
        check(f"P2-{lang}{vw}","Aucune année décimale (plus de « Payback ≈ 2021.4 »)",lambda:"Payback" not in t and not re.search(r"20\d\d\.\d",page.locator("[data-testid=payback-resume]").inner_text()))
        check(f"P3-{lang}{vw}","Estimation documentée à l'écran (répartition uniforme, arrondi supérieur)",lambda:page.get_by_test_id("payback-resume").count()==1 and ("répartie" in page.get_by_test_id("payback-resume").inner_text() or "spread" in page.get_by_test_id("payback-resume").inner_text()))
        check(f"P4-{lang}{vw}","Aucun débordement horizontal ; bloc point mort entièrement visible",lambda:page.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1") and page.evaluate("(()=>{const r=document.querySelector('[data-testid=payback-resume]').getBoundingClientRect();return r.right<=window.innerWidth+1&&r.left>=0})()"))
        shot(page,"graphique-payback",lang,vw,"CAF cumulée" if lang=="fr" else "Cumulative CAF")
        CONSOLE+=logs; b.close()
    e3=entry({"loyer_initial":"300","charges_mensuelles":""})
    b,page,logs=start(p,PORT,e=e3); tab(page,"Graphiques")
    check("P5","Point mort jamais atteint : « Point mort non atteint sur la période simulée »",lambda:"Point mort non atteint sur la période simulée" in txt(page))
    CONSOLE+=logs; b.close()
    e4=entry(); e4["bien"]["prets"][0]["montant_emprunt"]="160000"
    b,page,logs=start(p,PORT,e=e4); tab(page,"Graphiques")
    check("P6","Apport nul (emprunts ≥ coût + frais) : « Déjà atteint au début de la période », sans durée artificielle",lambda:"Déjà atteint au début de la période" in txt(page) and "mois d'exploitation" not in txt(page).split("Déjà atteint")[1][:80])
    CONSOLE+=logs; b.close()
    # Rétrospectif : hors périmètre, aucune modification de l'affichage
    Y=lambda l:{"loyers_hc":l,"charges_encaissees":"600","autres_produits":"","charges_copro":"800","travaux":"","assurance_pno":"150","honoraires_gerance":"","gli":"","taxe_fonciere":"500","dotation_amortissement":"0","interets_emprunt":"","adi":"","capital_rembourse_saisi":"","is":"0"}
    er=entry(); er["mode"]="analyse"; er["annees"]={"1":Y("9600"),"2":Y("9600"),"3":Y("10100")}; er.pop("simHypotheses")
    b,page,logs=start(p,PORT,e=er); tab(page,"Graphiques")
    check("R1","Rétrospectif : aucun bloc « point mort en mois » (périmètre : Mode Simulation uniquement)",lambda:page.get_by_test_id("payback-resume").count()==0)
    CONSOLE+=logs; b.close()
    for vw in (1365,390):
        b,page,logs=start(p,PORT,vw=vw,e=E); tab(page,"Hypothèses sim."); shot(page,"hypotheses-charges","fr",vw,"Revalorisation annuelle des charges")
        tab(page,"Bien & Financement"); shot(page,"bien-adi","fr",vw,"Coût total assurance incluse")
        CONSOLE+=logs; b.close()
err=[x for x in CONSOLE if x[0] in("error","pageerror")]; warn=[x for x in CONSOLE if x[0]=="warning"]
print("console erreurs:",len(err),"avertissements:",len(warn)); [print("  ",x) for x in (err+warn)[:6]]
ok=sum(r["ok"] for r in RES); print(f"[{TAG}] {ok}/{len(RES)}")
json.dump({"tag":TAG,"port":PORT,"pass":ok,"total":len(RES),"resultats":RES,"console_erreurs":err,"console_avertissements":warn},open(f"{OUT}/resultat-{TAG}.json","w"),ensure_ascii=False,indent=1)
