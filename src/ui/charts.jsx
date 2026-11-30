// ─── UI · charts ─────────────────────────────────────────────────────────────
// Sprint R-002.L — première extraction UI structurante du monolithe.
//
// ChartLine / ChartBar / ChartCombo, déplacés depuis Return-v3_57.jsx sans
// aucune modification de comportement, de style, de texte ou de logique de
// rendu (copie verbatim). Choisis comme première frontière parce que
// l'inspection réelle du code (Objectif 8) a montré que c'était, de loin,
// le candidat le plus sûr :
//   - aucun état React (pas de useState/useEffect) ;
//   - aucun hook (pas de useIsMobile/useLocale) ;
//   - aucun composant enfant personnalisé (uniquement du SVG/HTML natif) ;
//   - une seule dépendance externe réelle : les jetons de couleur `C`
//     (7 clés), déplacés dans src/ui/tokens.js pour éviter toute
//     dépendance circulaire avec Return-v3_57.jsx (voir tokens.js) ;
//   - un seul appelant dans tout le monolithe : TabGraphiques (inchangé,
//     continue de les utiliser exactement comme avant, juste importés).
//
// Le Dashboard (candidat par défaut suggéré par le handoff) a été examiné
// et écarté pour ce premier sprint : il est profondément entremêlé avec
// des dizaines de primitives partagées (icônes, Avatar, UserMenu,
// SidebarSystemGroup, hooks i18n/responsive, TabGuide/TabFeedback/
// TabParametres affichés en interne) — l'extraire aurait imposé soit une
// interface énorme et artificielle, soit une extraction en cascade de tout
// le design system, hors périmètre de ce sprint (Objectif 9 : "si une
// extraction impose une interface énorme et artificielle, réduire le
// périmètre ou STOP sur cette extraction").
//
// Composant UI pur : reçoit des données via props, ne connaît ni
// Application, ni Repository, ni localStorage, ni le Financial Engine —
// conforme à l'Objectif 10 (frontière UI/Application).

import { C } from "./tokens.js";

// ─── COMPOSANTS GRAPHIQUES — CHARTE YOURSTONE ─────────────────────────────────
export function ChartLine({
  series,       // [{label, color, values:[{x,y}], dashed}]
  title,
  yLabel,
  yFormat,      // fn(v) => string
  yMin, yMax,   // optionnels — auto si omis
  height=300,
  annotations,  // [{x, label, color}] lignes verticales
  hLines,       // [{y, label, color, dashed}] lignes horizontales
  markers,      // [{x, y, label, color}] points annotés
  ariaLabel,    // Sprint 27 — optionnel : alternative textuelle (role="img" + aria-label) ; absent = rendu historique inchangé
}){
  const W = 680, H = height;
  const PAD = {top:36, right:80, bottom:48, left:72};
  const cw = W-PAD.left-PAD.right;
  const ch = H-PAD.top-PAD.bottom;

  // Collecter tous les points
  const allY = series.flatMap(s=>s.values.map(p=>p.y)).filter(v=>v!=null&&isFinite(v));
  const allX = series[0]?.values.map(p=>p.x)||[];

  if(allY.length===0) return null; // Pas de données valides — ne rien rendre

  const yMin_ = yMin!=null ? yMin : Math.min(0,...allY);
  const yMax_ = yMax!=null ? yMax : Math.max(...allY);
  const yRange = (yMax_-yMin_) || 1;

  const xScale = i => PAD.left + (i/(allX.length-1||1))*cw;
  const yScale = v => PAD.top + ch - ((v-yMin_)/yRange)*ch;

  // Grille Y (5 niveaux)
  const yTicks = Array.from({length:6},(_,i)=>yMin_+(yRange/5)*i);

  // Construire path pour une série
  const buildPath = (vals) =>
    vals.map((p,i)=>`${i===0?"M":"L"}${xScale(i).toFixed(1)},${yScale(p.y).toFixed(1)}`).join(" ");

  return(
    <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"20px 24px",marginBottom:20}}>
      <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:16}}>
        <div style={{width:3,borderRadius:2,background:C.rose,alignSelf:"stretch",minHeight:16,flexShrink:0}}></div>
        <div style={{fontSize:12,fontWeight:700,color:C.noir,lineHeight:1.4}}>{title}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",overflow:"visible"}} xmlns="http://www.w3.org/2000/svg" {...(ariaLabel?{role:"img","aria-label":ariaLabel}:{})}>
        {ariaLabel&&<title>{ariaLabel}</title>}
        {/* Fond */}
        <rect x={PAD.left} y={PAD.top} width={cw} height={ch} fill="white" rx="2"/>

        {/* Grille horizontale */}
        {yTicks.map((v,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(v)} x2={PAD.left+cw} y2={yScale(v)}
              stroke={C.border} strokeWidth="0.5" strokeDasharray="none"/>
            <text x={PAD.left-6} y={yScale(v)+4} textAnchor="end" fontSize="10" fill={C.gris}>
              {yFormat(v)}
            </text>
          </g>
        ))}

        {/* Axes */}
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>
        <line x1={PAD.left} y1={PAD.top+ch} x2={PAD.left+cw} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>

        {/* Labels Y */}
        <text x={14} y={PAD.top+ch/2} textAnchor="middle" fontSize="10" fill={C.gris}
          transform={`rotate(-90,14,${PAD.top+ch/2})`}>{yLabel}</text>

        {/* Labels X */}
        {allX.map((x,i)=>(
          <text key={i} x={xScale(i)} y={PAD.top+ch+18} textAnchor="middle" fontSize="10" fill={C.gris}>{x}</text>
        ))}

        {/* Ligne zéro si applicable */}
        {yMin_<0&&yMax_>0&&(
          <line x1={PAD.left} y1={yScale(0)} x2={PAD.left+cw} y2={yScale(0)}
            stroke={C.noir} strokeWidth="1" strokeDasharray="4,4" opacity="0.4"/>
        )}

        {/* Lignes horizontales (moyennes, seuils) */}
        {(hLines||[]).map((hl,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(hl.y)} x2={PAD.left+cw} y2={yScale(hl.y)}
              stroke={hl.color||C.bleu} strokeWidth="1.2"
              strokeDasharray={hl.dashed?"6,4":"none"} opacity="0.8"/>
            <text x={PAD.left+cw+4} y={yScale(hl.y)+4} fontSize="10" fill={hl.color||C.bleu} fontWeight="600">
              {hl.label}
            </text>
          </g>
        ))}

        {/* Annotations verticales */}
        {(annotations||[]).map((an,i)=>{
          const xi = allX.indexOf(an.x);
          if(xi<0) return null;
          const xp = xScale(xi);
          return(
            <g key={i}>
              <line x1={xp} y1={PAD.top} x2={xp} y2={PAD.top+ch}
                stroke={an.color||C.rose} strokeWidth="1.2" strokeDasharray="4,3" opacity="0.7"/>
            </g>
          );
        })}

        {/* Séries */}
        {series.map((s,si)=>(
          <g key={si}>
            <path d={buildPath(s.values)} fill="none"
              stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
              strokeDasharray={s.dashed?"6,3":"none"}/>
            {s.values.map((p,pi)=>(
              <circle key={pi} cx={xScale(pi)} cy={yScale(p.y)} r="4"
                fill={s.color} stroke="white" strokeWidth="2"/>
            ))}
          </g>
        ))}

        {/* Markers annotés */}
        {(markers||[]).map((mk,i)=>{
          const xi = allX.indexOf(mk.x);
          if(xi<0) return null;
          const xp = xScale(xi);
          const yp = yScale(mk.y);
          return(
            <g key={i}>
              <line x1={xp} y1={PAD.top} x2={xp} y2={PAD.top+ch}
                stroke={mk.color||C.rose} strokeWidth="1" strokeDasharray="4,3"/>
              <circle cx={xp} cy={yp} r="5" fill={mk.color||C.rose} stroke={C.blanc} strokeWidth="1.5"/>
              <text x={xp+8} y={yp-8} fontSize="10" fill={mk.color||C.rose} fontWeight="600">
                {mk.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Légende HTML sous le SVG — plus de superposition avec les données */}
      {(series.filter(s=>s.label).length>0||(hLines||[]).filter(h=>h.legendLabel).length>0)&&(
        <div style={{display:"flex",flexWrap:"wrap",gap:"6px 18px",marginTop:10,paddingTop:10,borderTop:`1px solid ${C.border}`}}>
          {series.filter(s=>s.label).map((s,i)=>(
            <div key={i} style={{display:"flex",alignItems:"center",gap:6}}>
              <svg width="20" height="10" style={{flexShrink:0}}>
                <line x1="0" y1="5" x2="20" y2="5" stroke={s.color} strokeWidth="2"
                  strokeDasharray={s.dashed?"6,3":"none"}/>
                <circle cx="10" cy="5" r="3" fill={s.color} stroke="white" strokeWidth="1.5"/>
              </svg>
              <span style={{fontSize:10,color:C.brun,fontFamily:"'Poppins',sans-serif"}}>{s.label}</span>
            </div>
          ))}
          {(hLines||[]).filter(h=>h.legendLabel).map((hl,i)=>(
            <div key={i} style={{display:"flex",alignItems:"center",gap:6}}>
              <svg width="20" height="10" style={{flexShrink:0}}>
                <line x1="0" y1="5" x2="20" y2="5" stroke={hl.color||C.bleu} strokeWidth="1.5"
                  strokeDasharray="6,3"/>
              </svg>
              <span style={{fontSize:10,color:C.brun,fontFamily:"'Poppins',sans-serif"}}>{hl.legendLabel}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


// ─── GRAPHIQUE À BARRES ───────────────────────────────────────────────────────
export function ChartBar({
  series,   // [{label, color, values:[{x,y}]}]
  title, yLabel, yFormat,
  yMin, yMax,
  height=280,
  hLines,
}){
  const W=680, H=height;
  const PAD={top:36,right:80,bottom:48,left:72};
  const cw=W-PAD.left-PAD.right;
  const ch=H-PAD.top-PAD.bottom;

  const allY  = series.flatMap(s=>s.values.map(p=>p.y)).filter(v=>v!=null&&isFinite(v));
  const labels = series[0]?.values.map(p=>p.x)||[];
  const n      = labels.length;

  if(allY.length===0||n===0) return null;

  const yMin_  = yMin!=null ? yMin : Math.min(0,...allY);
  const yMax_  = yMax!=null ? yMax : Math.max(...allY);
  const yRange = yMax_-yMin_||1;

  const xScale = i => PAD.left+(i/(n-1||1))*cw;
  const yScale = v => PAD.top+ch-((v-yMin_)/yRange)*ch;
  const barW   = Math.max(8, (cw/n)*0.55);
  const yTicks = Array.from({length:6},(_,i)=>yMin_+(yRange/5)*i);

  return(
    <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"20px 24px",marginBottom:20}}>
      <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:16}}>
        <div style={{width:3,borderRadius:2,background:C.rose,alignSelf:"stretch",minHeight:16,flexShrink:0}}></div>
        <div style={{fontSize:12,fontWeight:700,color:C.noir,lineHeight:1.4}}>{title}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",overflow:"visible"}}>
        <rect x={PAD.left} y={PAD.top} width={cw} height={ch} fill="white" rx="2"/>
        {yTicks.map((v,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(v)} x2={PAD.left+cw} y2={yScale(v)}
              stroke={C.border} strokeWidth="0.5" strokeDasharray="none"/>
            <text x={PAD.left-6} y={yScale(v)+4} textAnchor="end" fontSize="10" fill={C.gris}>{yFormat(v)}</text>
          </g>
        ))}
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>
        <line x1={PAD.left} y1={PAD.top+ch} x2={PAD.left+cw} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>
        <text x={14} y={PAD.top+ch/2} textAnchor="middle" fontSize="10" fill={C.gris}
          transform={`rotate(-90,14,${PAD.top+ch/2})`}>{yLabel}</text>
        {labels.map((x,i)=>(
          <text key={i} x={xScale(i)} y={PAD.top+ch+18} textAnchor="middle" fontSize="10" fill={C.gris}>{x}</text>
        ))}
        {/* Ligne zéro */}
        {yMin_<0&&<line x1={PAD.left} y1={yScale(0)} x2={PAD.left+cw} y2={yScale(0)}
          stroke={C.noir} strokeWidth="1" strokeDasharray="4,4" opacity="0.4"/>}
        {/* hLines */}
        {(hLines||[]).map((hl,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(hl.y)} x2={PAD.left+cw} y2={yScale(hl.y)}
              stroke={hl.color||C.rose} strokeWidth="1.2" strokeDasharray="6,3" opacity="0.85"/>
            <text x={PAD.left+cw+4} y={yScale(hl.y)+4} fontSize="10" fill={hl.color||C.rose} fontWeight="600">{hl.label}</text>
          </g>
        ))}
        {/* Barres */}
        {series.map((s,si)=>
          s.values.map((p,pi)=>{
            const x  = xScale(pi)-barW/2;
            const y0 = yScale(0);
            const y1 = yScale(p.y);
            const yBar = Math.min(y0,y1);
            const hBar = Math.abs(y0-y1);
            return(
              <rect key={`${si}-${pi}`} x={x} y={yBar} width={barW} height={hBar}
                fill={s.color} opacity="0.8" rx="2"/>
            );
          })
        )}
        {/* Légende */}
        {series.filter(s=>s.label).map((s,i)=>(
          <g key={i} transform={`translate(${PAD.left+8},${PAD.top+8+i*14})`}>
            <rect x="0" y="1" width="14" height="10" fill={s.color} opacity="0.8" rx="2"/>
            <text x="18" y="9" fontSize="10" fill={C.brun}>{s.label}</text>
          </g>
        ))}
        {(hLines||[]).filter(h=>h.legendLabel).map((hl,i)=>(
          <g key={`hl${i}`} transform={`translate(${PAD.left+8},${PAD.top+8+(series.length+i)*14})`}>
            <line x1="0" y1="5" x2="14" y2="5" stroke={hl.color||C.rose} strokeWidth="1.5" strokeDasharray="6,3"/>
            <text x="18" y="9" fontSize="10" fill={C.brun}>{hl.legendLabel}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ─── GRAPHIQUE COMBO (barres + ligne) ─────────────────────────────────────────
export function ChartCombo({
  barSeries,  // [{label,color,values:[{x,y}]}]
  lineSeries, // [{label,color,values:[{x,y}],dashed}]
  title, yLabel, yFormat,
  yMin, yMax,
  height=300,
  hLines,
}){
  const W=680, H=height;
  const PAD={top:36,right:80,bottom:48,left:72};
  const cw=W-PAD.left-PAD.right;
  const ch=H-PAD.top-PAD.bottom;

  const allY=[...barSeries,...lineSeries].flatMap(s=>s.values.map(p=>p.y)).filter(v=>v!=null&&isFinite(v));
  const labels=barSeries[0]?.values.map(p=>p.x)||[];
  const n=labels.length;

  if(allY.length===0||n===0) return null;

  const yMin_=yMin!=null?yMin:Math.min(0,...allY);
  const yMax_=yMax!=null?yMax:Math.max(...allY);
  const yRange=yMax_-yMin_||1;

  const xScale=i=>PAD.left+(i/(n-1||1))*cw;
  const yScale=v=>PAD.top+ch-((v-yMin_)/yRange)*ch;
  const barW=Math.max(8,(cw/n)*0.5);
  const yTicks=Array.from({length:6},(_,i)=>yMin_+(yRange/5)*i);
  const buildPath=vals=>vals.map((p,i)=>`${i===0?"M":"L"}${xScale(i).toFixed(1)},${yScale(p.y).toFixed(1)}`).join(" ");

  return(
    <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"20px 24px",marginBottom:20}}>
      <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:16}}>
        <div style={{width:3,borderRadius:2,background:C.rose,alignSelf:"stretch",minHeight:16,flexShrink:0}}></div>
        <div style={{fontSize:12,fontWeight:700,color:C.noir,lineHeight:1.4}}>{title}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",overflow:"visible"}}>
        <rect x={PAD.left} y={PAD.top} width={cw} height={ch} fill="white" rx="2"/>
        {yTicks.map((v,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(v)} x2={PAD.left+cw} y2={yScale(v)}
              stroke={C.border} strokeWidth="0.5" strokeDasharray="none"/>
            <text x={PAD.left-6} y={yScale(v)+4} textAnchor="end" fontSize="10" fill={C.gris}>{yFormat(v)}</text>
          </g>
        ))}
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>
        <line x1={PAD.left} y1={PAD.top+ch} x2={PAD.left+cw} y2={PAD.top+ch} stroke="#D4CFC9" strokeWidth="1"/>
        <text x={14} y={PAD.top+ch/2} textAnchor="middle" fontSize="10" fill={C.gris}
          transform={`rotate(-90,14,${PAD.top+ch/2})`}>{yLabel}</text>
        {labels.map((x,i)=>(
          <text key={i} x={xScale(i)} y={PAD.top+ch+18} textAnchor="middle" fontSize="10" fill={C.gris}>{x}</text>
        ))}
        {yMin_<0&&<line x1={PAD.left} y1={yScale(0)} x2={PAD.left+cw} y2={yScale(0)}
          stroke={C.noir} strokeWidth="1" strokeDasharray="4,4" opacity="0.4"/>}
        {(hLines||[]).map((hl,i)=>(
          <g key={i}>
            <line x1={PAD.left} y1={yScale(hl.y)} x2={PAD.left+cw} y2={yScale(hl.y)}
              stroke={hl.color||C.rose} strokeWidth="1.2" strokeDasharray="6,3" opacity="0.85"/>
            <text x={PAD.left+cw+4} y={yScale(hl.y)+4} fontSize="10" fill={hl.color||C.rose} fontWeight="600">{hl.label}</text>
          </g>
        ))}
        {/* Barres */}
        {barSeries.map((s,si)=>s.values.map((p,pi)=>{
          const x=xScale(pi)-barW/2, y0=yScale(0), y1=yScale(p.y);
          return <rect key={`${si}-${pi}`} x={x} y={Math.min(y0,y1)} width={barW} height={Math.abs(y0-y1)} fill={s.color} opacity="0.75" rx="2"/>;
        }))}
        {/* Lignes */}
        {lineSeries.map((s,si)=>(
          <g key={si}>
            <path d={buildPath(s.values)} fill="none" stroke={s.color} strokeWidth="2"
              strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed?"6,3":"none"}/>
            {s.values.map((p,pi)=>(
              <rect key={pi} x={xScale(pi)-3} y={yScale(p.y)-3} width="6" height="6"
                fill={s.color} stroke={C.blanc} strokeWidth="1.2"/>
            ))}
          </g>
        ))}
        {/* Légende */}
        {[...barSeries,...lineSeries].filter(s=>s.label).map((s,i)=>(
          <g key={i} transform={`translate(${PAD.left+8},${PAD.top+8+i*14})`}>
            {i<barSeries.length
              ?<rect x="0" y="1" width="14" height="10" fill={s.color} opacity="0.75" rx="2"/>
              :<><line x1="0" y1="5" x2="14" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed?"6,3":"none"}/>
                 <rect x="4" y="2" width="6" height="6" fill={s.color} stroke={C.blanc} strokeWidth="1"/></>
            }
            <text x="18" y="9" fontSize="10" fill={C.brun}>{s.label}</text>
          </g>
        ))}
        {(hLines||[]).filter(h=>h.legendLabel).map((hl,i)=>(
          <g key={`hl${i}`} transform={`translate(${PAD.left+8},${PAD.top+8+([...barSeries,...lineSeries].length+i)*14})`}>
            <line x1="0" y1="5" x2="14" y2="5" stroke={hl.color||C.rose} strokeWidth="1.5" strokeDasharray="6,3"/>
            <text x="18" y="9" fontSize="10" fill={C.brun}>{hl.legendLabel}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
