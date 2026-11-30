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
// Sprint 30 — extensions OPTIONNELLES (sans elles le rendu est strictement celui du Sprint 29) : `barSeries` (barres, ex. FTDi), `hLines` (lignes
// horizontales de référence : seuil, moyenne), `dashed` sur une série (trait pointillé). Utilisées par la Synthèse de l'onglet Flux de trésorerie
// (graphiques CAF / FTDi et DSCR annuel). Toujours aucune donnée financière calculée ici : positions, échelles et légende seulement.
import { useEffect, useRef, useState } from "react";
import { C } from "./tokens.js";
import { graduations } from "./chartScale.js";
import { useLargeurExport } from "./exportHtmlBridge.jsx";   // Sprint 29 : rendu hors écran de l'export HTML

const FONT = "'Poppins','Segoe UI',Arial,sans-serif";

export function ChartDashboard({
  title, subtitle, series, yFormat, yMin, yMax, height = 300,
  selectedX, selectedLabel,           // année analysée : x (libellé de catégorie) + pastille
  markers,                            // [{x, y, label, color}] repères (point mort…)
  barSeries,                          // Sprint 30 : [{label, color, values:[{x,y}]}] barres (même axe X que `series`)
  hLines,                             // Sprint 30 : [{y, color, label, legendLabel, dashed}] lignes horizontales de référence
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

  const hasBars = !!(barSeries && barSeries.length);
  const allY = [...series, ...(hasBars ? barSeries : [])].flatMap((s) => s.values.map((p) => p.y)).filter((v) => v != null && isFinite(v));
  const allX = (series[0] || (hasBars ? barSeries[0] : null))?.values.map((p) => p.x) || [];
  if (allY.length === 0) return null;

  const lo = yMin != null ? yMin : Math.min(0, ...allY);
  const hi = yMax != null ? yMax : Math.max(...allY);
  const ticks = graduations(lo, hi, W < 480 ? 4 : 5);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1], yRange = (y1 - y0) || 1;
  const labelsY = ticks.map((v) => yFormat(v));
  const H = height;
  const PAD = { top: selectedLabel ? 30 : 14, right: (hLines || []).some((h) => h.label != null) ? 40 : 14, bottom: 28, left: Math.max(40, 12 + Math.max(...labelsY.map((l) => String(l).length)) * 6.4) };
  const cw = Math.max(40, W - PAD.left - PAD.right), ch = H - PAD.top - PAD.bottom;
  const n = allX.length;
  // Barres : demi-largeur de barre réservée de chaque côté (la 1re et la dernière barre ne débordent pas sur l'axe) ; sans barres, inset = 0 (formules du Sprint 29).
  const bw = hasBars ? Math.max(3, Math.min(26, (cw / Math.max(1, n)) * 0.55)) : 0;
  const inset = hasBars ? bw / 2 + 2 : 0;
  const cwI = cw - 2 * inset;
  const xs = (i) => PAD.left + inset + (n > 1 ? (i / (n - 1)) * cwI : cwI / 2);
  const ys = (v) => PAD.top + ch - ((v - y0) / yRange) * ch;
  const pas = n > 1 ? cwI / (n - 1) : cwI;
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
  // Légende : séries (courbes) puis barres puis lignes de référence ; sans barres ni lignes de référence = les séries seules (Sprint 29).
  const legende = [
    ...series.map((s) => ({ label: s.label, color: s.color, type: s.dashed ? "dash" : "line" })),
    ...(hasBars ? barSeries.map((b) => ({ label: b.label, color: b.color, type: "bar" })) : []),
    ...(hLines || []).filter((h) => h.legendLabel).map((h) => ({ label: h.legendLabel, color: h.color, type: "dash" })),
  ];

  return (
    <div data-testid={testId} style={{ background: C.blanc, border: `1px solid ${C.border}`, borderRadius: 10, padding: `18px ${margeLaterale} 14px`, marginBottom: 20, boxShadow: "0 1px 3px rgba(28,25,23,0.05)", fontFamily: FONT }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: "6px 16px", marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.noir, lineHeight: 1.35 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11.5, color: C.gris, marginTop: 2, lineHeight: 1.4 }}>{subtitle}</div>}
        </div>
        {legende.length > 1 && (
          <ul aria-hidden="true" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
            {legende.map((s, i) => (
              <li key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.brun }}>
                {s.type === "bar"
                  ? <span style={{ width: 10, height: 10, borderRadius: 2, background: s.color, display: "inline-block" }} />
                  : s.type === "dash"
                    ? <span style={{ width: 14, height: 0, borderTop: `2px dashed ${s.color}`, display: "inline-block" }} />
                    : <span style={{ width: 14, height: 3, borderRadius: 2, background: s.color, display: "inline-block" }} />}{s.label}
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
          {/* Barres (Sprint 30) : de la ligne de base (zéro) à la valeur ; l'année analysée est pleine et cerclée */}
          {hasBars && barSeries.map((b, bi) => {
            const k = barSeries.length, w = bw / k;
            return (
              <g key={`bar${bi}`}>
                {b.values.map((p, i) => {
                  if (p.y == null || !isFinite(p.y)) return null;
                  const sel = i === iSel;
                  const yb = ys(Math.max(y0, Math.min(y1, 0))), yv = ys(p.y);
                  const top = Math.min(yb, yv), h = Math.max(Math.abs(yv - yb), p.y === 0 ? 0 : 1);
                  return <rect key={i} data-testid="chart-bar" x={xs(i) - bw / 2 + bi * w} y={top} width={Math.max(1, w - (k > 1 ? 1 : 0))} height={h} rx={1.5} fill={b.color} opacity={sel ? 1 : 0.78} stroke={sel ? C.noir : "none"} strokeWidth={sel ? 1.25 : 0} />;
                })}
              </g>
            );
          })}
          {/* Lignes horizontales de référence (Sprint 30) : seuil, moyenne… */}
          {(hLines || []).map((h, i) => (h.y == null || !isFinite(h.y) || h.y < y0 || h.y > y1) ? null : (
            <g key={`hl${i}`} data-testid="chart-hline">
              <line x1={PAD.left} y1={ys(h.y)} x2={PAD.left + cw} y2={ys(h.y)} stroke={h.color} strokeWidth="1.5" strokeDasharray={h.dashed === false ? undefined : "5,4"} />
              {h.label != null && <text x={PAD.left + cw + 5} y={ys(h.y) + 3.5} textAnchor="start" fontSize="10.5" fontWeight="600" fill={h.color} style={{ fontVariantNumeric: "tabular-nums" }}>{h.label}</text>}
            </g>
          ))}
          {/* Axe X : années civiles (étiquettes espacées selon la largeur ; l'année analysée est toujours étiquetée) */}
          {allX.map((x, i) => (i === iSel || (i % saut === 0 && (iSel < 0 || Math.abs(i - iSel) * pas >= 40))) ? (
            <text key={i} x={xs(i)} y={PAD.top + ch + 17} textAnchor="middle" fontSize="10.5" fill={i === iSel ? C.noir : C.gris} fontWeight={i === iSel ? 700 : 400}>{x}</text>
          ) : null)}
          {/* Ligne verticale de l'année analysée */}
          {iSel >= 0 && <line x1={xs(iSel)} y1={PAD.top} x2={xs(iSel)} y2={PAD.top + ch} stroke={C.or} strokeWidth="1.5" strokeDasharray="3,3" />}
          {/* Séries */}
          {series.map((s, si) => (
            <g key={si}>
              <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "6,4" : undefined} />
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
