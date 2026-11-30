// FIXTURE DE TEST (Sprint 30) — copie VERBATIM de src/ui/chartsDashboard.jsx du Sprint 29 (seuls les chemins d'import sont ajustés). Sert à prouver que les appels sans `barSeries` / `hLines` / `dashed` produisent exactement le même rendu qu'avant.
// ─── UI · chartsDashboard ───────────────────────────────────────────────────
// Sprint 28 — variante « tableau de bord » du graphique en courbes, UTILISÉE UNIQUEMENT par :
//   • la vue Synthèse de l'onglet Performance (EBE / Résultat net / CAF ; CAF cumulée / payback) ;
//   • le graphique CAF cumulée de l'onglet Graphiques.
// `ChartLine` (charts.jsx) est INCHANGÉ : les autres graphiques de l'onglet Graphiques gardent leur rendu.
// Composant présentationnel pur : aucune donnée financière calculée ici (échelles, graduations et positions uniquement).
//   • largeur mesurée (ResizeObserver) → lisible du mobile (320 px) au grand écran, sans défilement horizontal ni viewBox figé ;
//   • grille horizontale discrète, graduations « arrondies », ligne zéro, légende en en-tête, points maîtrisés ;
//   • année analysée : bande + ligne verticale + points pleins + pastille d'étiquette ; repères (point mort) en pastille ;
//   • alternative textuelle : role="img" + aria-label + <title>.
import { useEffect, useRef, useState } from "react";
import { C } from "../../tokens.js";
import { graduations } from "../../chartScale.js";
import { useLargeurExport } from "../../exportHtmlBridge.jsx";   // Sprint 29 : rendu hors écran de l'export HTML

const FONT = "'Poppins','Segoe UI',Arial,sans-serif";

export function ChartDashboard({
  title, subtitle, series, yFormat, yMin, yMax, height = 300,
  selectedX, selectedLabel,           // année analysée : x (libellé de catégorie) + pastille
  markers,                            // [{x, y, label, color}] repères (point mort…)
  ariaLabel, footer, testId, area,    // area : remplit entre la 1re série et zéro (vert au-dessus, rose en dessous)
}) {
  const ref = useRef(null);
  const [W, setW] = useState(680);
  // Sprint 29 : en export HTML, marge latérale fixe « bureau » (le clamp en `vw` dépendrait de la fenêtre de l'utilisateur) → largeur mesurée identique quel que soit l'écran.
  const margeLaterale = useLargeurExport() !== null ? "20px" : "clamp(10px, 3vw, 20px)";
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const maj = (w) => { if (w > 0) setW(Math.round(w)); };
    maj(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((es) => { for (const e of es) maj(e.contentRect.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const allY = series.flatMap((s) => s.values.map((p) => p.y)).filter((v) => v != null && isFinite(v));
  const allX = series[0]?.values.map((p) => p.x) || [];
  if (allY.length === 0) return null;

  const lo = yMin != null ? yMin : Math.min(0, ...allY);
  const hi = yMax != null ? yMax : Math.max(...allY);
  const ticks = graduations(lo, hi, W < 480 ? 4 : 5);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1], yRange = (y1 - y0) || 1;
  const labelsY = ticks.map((v) => yFormat(v));
  const H = height;
  const PAD = { top: selectedLabel ? 30 : 14, right: 14, bottom: 28, left: Math.max(40, 12 + Math.max(...labelsY.map((l) => String(l).length)) * 6.4) };
  const cw = Math.max(40, W - PAD.left - PAD.right), ch = H - PAD.top - PAD.bottom;
  const n = allX.length;
  const xs = (i) => PAD.left + (n > 1 ? (i / (n - 1)) * cw : cw / 2);
  const ys = (v) => PAD.top + ch - ((v - y0) / yRange) * ch;
  const pas = n > 1 ? cw / (n - 1) : cw;
  const saut = Math.max(1, Math.ceil(40 / pas));
  const iSel = selectedX != null ? allX.indexOf(selectedX) : -1;
  const path = (vals) => vals.map((p, i) => `${i === 0 ? "M" : "L"}${xs(i).toFixed(1)},${ys(p.y).toFixed(1)}`).join(" ");
  const zeroVisible = y0 < 0 && y1 > 0;
  const uid = useRef("cd" + Math.random().toString(36).slice(2, 8)).current;
  const s0 = series[0];
  const aire = area && s0
    ? `${path(s0.values)} L${xs(s0.values.length - 1).toFixed(1)},${ys(Math.max(y0, Math.min(y1, 0))).toFixed(1)} L${xs(0).toFixed(1)},${ys(Math.max(y0, Math.min(y1, 0))).toFixed(1)} Z`
    : null;
  const yz = ys(Math.max(y0, Math.min(y1, 0)));

  return (
    <div data-testid={testId} style={{ background: C.blanc, border: `1px solid ${C.border}`, borderRadius: 10, padding: `18px ${margeLaterale} 14px`, marginBottom: 20, boxShadow: "0 1px 3px rgba(28,25,23,0.05)", fontFamily: FONT }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "6px 16px", marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.noir, lineHeight: 1.35 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11.5, color: C.gris, marginTop: 2, lineHeight: 1.4 }}>{subtitle}</div>}
        </div>
        {series.length > 1 && (
          <ul aria-hidden="true" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
            {series.map((s, i) => (
              <li key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.brun }}>
                <span style={{ width: 14, height: 3, borderRadius: 2, background: s.color, display: "inline-block" }} />{s.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div ref={ref} style={{ width: "100%" }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", maxWidth: "100%", overflow: "visible" }} xmlns="http://www.w3.org/2000/svg"
          {...(ariaLabel ? { role: "img", "aria-label": ariaLabel } : {})}>
          {ariaLabel && <title>{ariaLabel}</title>}
          {aire && (
            <defs>
              <clipPath id={`${uid}-pos`}><rect x={PAD.left} y={PAD.top} width={cw} height={Math.max(0, yz - PAD.top)} /></clipPath>
              <clipPath id={`${uid}-neg`}><rect x={PAD.left} y={yz} width={cw} height={Math.max(0, PAD.top + ch - yz)} /></clipPath>
            </defs>
          )}
          {/* Bande de l'année analysée */}
          {iSel >= 0 && n > 1 && (
            <rect data-testid="chart-selection-band" x={xs(iSel) - pas / 2} y={PAD.top} width={pas} height={ch} fill={C.or} opacity="0.13" />
          )}
          {/* Grille horizontale discrète + graduations */}
          {ticks.map((v, i) => (
            <g key={i}>
              <line x1={PAD.left} y1={ys(v)} x2={PAD.left + cw} y2={ys(v)} stroke={C.border} strokeWidth="1" opacity={i === 0 ? 1 : 0.8} />
              <text x={PAD.left - 8} y={ys(v) + 3.5} textAnchor="end" fontSize="10.5" fill={C.gris} style={{ fontVariantNumeric: "tabular-nums" }}>{labelsY[i]}</text>
            </g>
          ))}
          {zeroVisible && <line x1={PAD.left} y1={ys(0)} x2={PAD.left + cw} y2={ys(0)} stroke={C.noir} strokeWidth="1" opacity="0.45" strokeDasharray="4,3" />}
          {/* Aire (cumul) */}
          {aire && (
            <g>
              <path d={aire} fill={C.vert} opacity="0.12" clipPath={`url(#${uid}-pos)`} />
              <path d={aire} fill={C.rose} opacity="0.12" clipPath={`url(#${uid}-neg)`} />
            </g>
          )}
          {/* Axe X : années civiles (étiquettes espacées selon la largeur ; l'année analysée est toujours étiquetée) */}
          {allX.map((x, i) => (i === iSel || (i % saut === 0 && (iSel < 0 || Math.abs(i - iSel) * pas >= 40))) ? (
            <text key={i} x={xs(i)} y={PAD.top + ch + 17} textAnchor="middle" fontSize="10.5" fill={i === iSel ? C.noir : C.gris} fontWeight={i === iSel ? 700 : 400}>{x}</text>
          ) : null)}
          {/* Ligne verticale de l'année analysée */}
          {iSel >= 0 && <line x1={xs(iSel)} y1={PAD.top} x2={xs(iSel)} y2={PAD.top + ch} stroke={C.or} strokeWidth="1.5" strokeDasharray="3,3" />}
          {/* Séries */}
          {series.map((s, si) => (
            <g key={si}>
              <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((p, i) => {
                if (p.y == null || !isFinite(p.y)) return null;
                const sel = i === iSel;
                if (!sel && n > 12 && i !== n - 1) return null;
                return <circle key={i} cx={xs(i)} cy={ys(p.y)} r={sel ? 5 : 3} fill={sel ? s.color : C.blanc} stroke={s.color} strokeWidth={sel ? 2 : 1.75} />;
              })}
            </g>
          ))}
          {/* Pastille de l'année analysée */}
          {iSel >= 0 && selectedLabel && (() => {
            const w = selectedLabel.length * 6.2 + 16;
            const x = Math.min(Math.max(xs(iSel) - w / 2, PAD.left - 4), W - w - 2);
            return (
              <g data-testid="chart-selection-tag">
                <rect x={x} y={4} width={w} height={18} rx={9} fill={C.noir} />
                <text x={x + w / 2} y={16.5} textAnchor="middle" fontSize="10.5" fontWeight="600" fill={C.blanc}>{selectedLabel}</text>
              </g>
            );
          })()}
          {/* Repères annotés (point mort) */}
          {(markers || []).map((m, i) => {
            const xi = allX.indexOf(m.x);
            if (xi < 0) return null;
            const px = xs(xi), py = ys(m.y);
            const w = String(m.label).length * 6 + 16;
            const gauche = px + w + 8 > W;
            const bx = gauche ? px - w - 8 : px + 8;
            const by = py - 28 < PAD.top ? py + 10 : py - 28;
            return (
              <g key={i} data-testid="chart-marker">
                <circle cx={px} cy={py} r={6} fill={C.blanc} stroke={m.color || C.rose} strokeWidth="2.25" />
                <rect x={bx} y={by} width={w} height={18} rx={9} fill={m.color || C.rose} />
                <text x={bx + w / 2} y={by + 12.5} textAnchor="middle" fontSize="10.5" fontWeight="600" fill={C.blanc}>{m.label}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {footer}
    </div>
  );
}
