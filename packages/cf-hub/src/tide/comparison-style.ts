/** High-density model comparison. The web chart and the plugin share only the dial. */
export const comparisonStyle = `
#sec-overview .th-stage{--disk:clamp(242px,18.8vw,288px);margin:auto;width:calc(100% - var(--th-edge) * 2);position:relative;height:auto;min-height:330px;padding:16px 0 46px;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:6px 20px}
#sec-overview .th-stage .th-heading{max-width:min(42vw,600px);gap:10px}
#sec-overview #th-family{font-size:clamp(24px,2.05vw,34px)}
#sec-overview #th-role{writing-mode:horizontal-tb;letter-spacing:.03em;padding:2px 6px;font-size:12px}
#sec-overview .th-presence{max-width:none;margin:0;gap:10px;font-size:13px}
#sec-overview #th-faces .th-portrait{width:24px;height:24px}
#th-meter{grid-column:1/-1;min-width:0}
#th-meter .th-dial{position:absolute;width:var(--disk);left:auto;right:1.8%;top:43%;transform:translateY(-50%);z-index:3;filter:drop-shadow(0 8px 26px #05132099)}
#th-meter .th-sky{width:225%;left:-62.5%;mask-image:linear-gradient(to right,transparent 18%,black 40%,black 84%,transparent)}
#sec-overview .th-scene .th-surf{height:clamp(74px,7.2vw,112px);z-index:1;pointer-events:none;opacity:.92}

.qc-chart{--mint:#46c4b3;--unknown:#e8b471;--ocean:#224a6a;position:relative;z-index:3;width:calc(100% - var(--disk) - 5.5%);font:13px/1.35 var(--th-sans);font-variant-numeric:tabular-nums;color:#dbe8e7}
.qc-line{display:grid;grid-template-columns:168px minmax(88px,1fr) 50px 72px 92px 80px;align-items:center;gap:11px;width:100%;text-align:right;padding:0 9px 0 11px}
.qc-chart button.qc-line{border-top:1px solid #9fc7d731;min-height:40px;font:inherit;background:#071c2a70;border-radius:0;transition:background .15s,color .15s}
.qc-chart button.qc-line:is(:hover,:focus-visible){background:#3a6a785c;color:#fff}
.qc-chart button[aria-pressed=true]{background:linear-gradient(90deg,#b5893c46,#926c311a 68%,transparent),#0f2738;box-shadow:inset 3px 0 #ffcf80;color:#ffdf9e}
.qc-chart button.qc-line:focus-visible{outline:2px solid #ffda91;outline-offset:0}
.qc-chart button.qc-line[data-window='gemini-weekly']{border-top:1px solid #e2c17f8c}
.qc-key,.qc-insight,.qc-key>span,.qc-mean,.qc-trend-stats,.qc-peak,.qc-members-legend,.qc-floor-key{display:flex;align-items:center;gap:6px}
.qc-key{gap:16px;color:#d8eae9;flex-wrap:wrap;font-size:12px;min-height:22px}
.qc-key>span:before{content:'';display:inline-block;height:8px;width:16px;background:var(--mint);border-radius:1px}
.qc-key .qc-diff:before{background:repeating-linear-gradient(122deg,#ffa579 0 2px,#bd4629 2px 5px)}
.qc-key .qc-plain:before{background:var(--unknown)}.qc-key .qc-left:before{background:var(--ocean);border:1px solid #6c95a6}
.qc-key .qc-pace:before{background:#ffdf8e;height:12px;width:2px;box-shadow:0 -4px 0 1px #ffdf8e}
.qc-head{height:25px;color:#b7ced3;font-size:11.5px}.qc-line>span:first-child{text-align:left}
.qc-axis{display:flex;align-items:center;justify-content:space-between;font-size:11px}
.qc-label{display:flex;align-items:center;gap:9px}.qc-period{width:44px;font-size:12px}.qc-label .th-name{font:600 15.5px var(--th-serif)}.qc-label .th-name:before{width:.84em;height:.84em}
.qc-chart .qc-rem{display:inline-flex;align-items:center;justify-content:flex-end;gap:5px;font-size:17.5px;font-family:var(--th-serif);font-variant-numeric:lining-nums tabular-nums;line-height:1;font-weight:bold}
.qc-tier-pip{width:7px;height:7px;border-radius:50%;flex:none;background:#47c79a}
.qc-tier-pip[data-tier=L2]{background:#55b8e8}.qc-tier-pip[data-tier=L3]{background:#f2c45a}.qc-tier-pip[data-tier=L4]{background:#f29049}.qc-tier-pip[data-tier=L5]{background:#f26b6b}.qc-tier-pip[data-tier=L6]{background:#e14768}
.qc-chart .qc-bar{overflow:visible;height:20px;margin:0;min-width:0}.qc-used{font-size:13px;font-variant-numeric:tabular-nums}.qc-head .qc-used{font-size:inherit}.qc-reported{fill:var(--mint)}.qc-unknown{fill:var(--unknown)}.qc-base{fill:#2c3f4d}.qc-remaining{fill:var(--ocean)}
.qc-delta{font-size:13.5px;font-weight:600}.qc-delta[data-tone=hot]{color:#ffa683}.qc-delta[data-tone=cool]{color:#80d6c2}
.qc-insight{padding-top:9px;gap:0;color:#d8eaef;flex-wrap:wrap;row-gap:4px;font-size:12.5px;text-shadow:0 1px 3px #081428}
.qc-insight>span+span{border-left:1px solid #b9aa865b;padding-left:12px;margin-left:12px}.qc-selected{font-weight:600;color:#ffda92}.qc-burn{color:#b9ebe2}.qc-gap-note{color:#ffa482;font-weight:600}

#qc-windows,#reconciliation-card{scroll-margin-top:96px}
.th-ledger button.kpi-row{appearance:none;background:none;color:var(--ink);text-align:left;cursor:pointer;font-family:inherit;gap:2px;border-radius:0}
.th-ledger button.kpi-row:hover .kpi-label{color:var(--accent-text);text-decoration:underline;text-underline-offset:4px}
.th-ledger button.kpi-row:focus-visible{outline:2px solid var(--th-gold);outline-offset:3px}
.th-ledger .kpi-label:after{content:' ↗';font:12.5px/1 var(--th-sans);color:var(--th-gold)}

/* Trend stats + Policy-referenced member attribution */
.qc-summary,.qc-members-title{display:flex;align-items:center;justify-content:space-between;min-height:24px;gap:8px;font-variant-numeric:tabular-nums}
.qc-trend-stats{gap:14px;flex-wrap:wrap}
.qc-peak,.qc-mean,.qc-members-title{font-size:12px;color:var(--ink-2)}
.qc-peak:before{content:'';width:7px;height:7px;border-radius:50%;background:var(--th-gold)}
.qc-mean:before{content:'';width:16px;border-top:2px dashed var(--th-tint)}
.qc-members-legend{gap:12px;font-size:11.5px;color:var(--ink-meta)}
.qc-floor-key:before{content:'';width:12px;height:8px;border-radius:1px;background:var(--accent-soft);border-left:2px solid var(--th-gold);border-right:1px dashed var(--ink-meta)}
.th-paper .th-entry{min-height:31px;font-size:13px;gap:9px}.th-paper .th-entry b{min-width:0;flex:1}
.th-paper .th-entry .th-portrait{width:23px;height:23px}.th-paper .th-entry time{font-size:12px;min-width:44px}
.qc-member-bar,.qc-gap-bar{width:26%;flex:none;overflow:visible}
.qc-policy-cap{fill:var(--accent-soft);stroke:var(--accent-border);stroke-width:.5}
.qc-member-fill{fill:var(--th-curve)}.qc-member-fill--over{fill:var(--th-tint)}
.qc-policy-floor{stroke:var(--th-gold);stroke-width:1.8}.qc-policy-burst{stroke:var(--ink-meta);stroke-width:1;stroke-dasharray:2 1.5;opacity:.75}
.qc-share,.qc-gap-share{width:46px;font-size:13px;text-align:right;color:var(--accent-text);font-variant-numeric:tabular-nums}
.qc-pool-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 9px;margin-bottom:6px;border-left:2.5px solid var(--th-gold);background:color-mix(in srgb,var(--th-gold) 9%,transparent);font-size:11.5px;color:var(--ink-2)}
.qc-pool-summary__text{min-width:0;flex:1;line-height:1.45}
.qc-pool-summary__btn{padding:2px 7px !important;font-size:11px !important;border:1px solid var(--accent-border) !important;color:var(--accent-text) !important;border-radius:3px}
.qc-share-stack{display:flex;flex-direction:column;align-items:flex-end;line-height:1.25;min-width:104px;font-variant-numeric:tabular-nums;margin-left:0 !important}
.qc-pool-pct{font-size:12.5px;color:var(--accent-text);white-space:nowrap}
.qc-personal-pct{font-size:10.5px;color:var(--ink-meta);white-space:nowrap}
.qc-personal-pct .qc-share{width:auto;font-size:inherit;color:var(--ink-2);font-weight:600;text-align:inherit}
.qc-share-empty{font-size:12.5px;color:var(--ink-meta)}
.qc-excluded-tag{font-size:11px;color:var(--ink-meta);border:1px dashed var(--th-line);padding:1px 5px;border-radius:3px;white-space:nowrap}
.th-entry.th-entry--recon{min-height:26px !important;padding:5px 8px;margin-inline:0;background:color-mix(in srgb,var(--accent) 6%,transparent);border-top:1px dashed var(--th-line);border-radius:3px}
.th-paper .th-entry .qc-recon-eq{font-size:11.5px;color:var(--ink-2);margin-left:0 !important;white-space:normal !important;min-width:0;flex:1;line-height:1.4;font-variant-numeric:tabular-nums}
.th-entry--gap{background:color-mix(in srgb,var(--th-tint) 7%,transparent);padding-inline:6px;margin-inline:-6px;border-top:1px dashed var(--th-line)}
.qc-gap-mark{width:23px;height:23px;border-radius:50%;flex:none;background:repeating-linear-gradient(122deg,#ffa579 0 2px,#bd4629 2px 5px);border:1px solid #d69d5c88}
.qc-gap-tag{font-size:12px;color:var(--th-tint)}.qc-gap-share{color:var(--th-tint)}.qc-gap-total{font-size:11.5px;min-width:44px;text-align:right;color:var(--ink-meta);white-space:nowrap}

@media(min-width:981px) and (max-width:1250px){
.qc-line{grid-template-columns:146px minmax(75px,1fr) 48px 64px 86px 70px;gap:8px;padding-inline:7px}
.qc-label .th-name{font-size:14px}.qc-label{gap:4px}.qc-chart{font-size:12px;width:calc(100% - var(--disk) - 2.5%)}
#th-meter .th-dial{right:0}.qc-head{font-size:11px}.qc-key{gap:12px}.qc-chart .qc-rem{font-size:15.5px}.qc-insight>span+span{margin-left:7px;padding-left:7px}
}
@media(max-width:980px){
#sec-overview .th-stage{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;min-height:0;padding:14px 0 40px}#th-meter{width:100%;display:flex;flex-direction:column;gap:6px}
#th-meter .th-dial{top:auto;right:auto;transform:none;width:auto;margin:0;align-self:start;position:relative;aspect-ratio:auto;z-index:2;container-type:normal;filter:none}
#th-meter .th-dial:before,#th-meter .th-face,#th-meter .th-sky{display:none}
#th-meter .th-read{display:flex;gap:7px;width:auto;height:auto;font:14px/1.45 var(--th-sans);border-radius:0;text-align:left}
#th-meter .th-read>*{position:static;font:inherit;letter-spacing:normal}#th-meter .th-read .th-number{font-weight:bold;font-size:17px}#th-meter .th-number small{font-size:.8em}#th-meter .th-read .th-reset{font-size:12px}
#th-meter .th-read:after{content:'⇄';color:#ffdc96}#th-meter .qc-selected{display:none}.qc-insight>span:nth-child(2){padding-left:0;margin:0;border:0}
.qc-chart{width:100%}.qc-line{grid-template-columns:168px minmax(90px,1fr) 46px 66px 86px 76px;gap:8px}
#sec-overview .th-scene .th-surf{height:68px;bottom:0}.th-paper #th-trends{padding-right:0;padding-bottom:13px}#sec-overview .th-paper{gap:12px}
#sec-overview .th-entry{min-height:33px}.qc-member-bar,.qc-gap-bar{width:29%}
}
@media(max-width:740px){
#sec-overview .th-stage{gap:5px;padding:12px 0 34px}#sec-overview .th-stage .th-heading{max-width:100%;margin:0}#sec-overview .th-presence{font-size:12px;gap:7px;margin:0;width:100%;justify-content:flex-start}#sec-overview #th-family{font-size:22px}
#th-meter{margin-top:4px}#th-meter .th-read{font-size:12px;gap:5px;flex-wrap:wrap}#th-meter .th-read .th-number{font-size:15px}#th-meter .th-read .th-reset{font-size:11px}
.qc-key{gap:5px 10px;font-size:11px}.qc-key>span{gap:4px}.qc-key>span:before{width:11px;height:7px}.qc-key .qc-pace:before{height:9px}.qc-key .qc-pace{padding-left:2px}
.qc-line{grid-template-columns:1fr 56px 62px 68px;column-gap:5px;row-gap:1px;padding:3px 5px 3px 8px;line-height:1.3}
.qc-line .qc-used{display:none}.qc-line .qc-bar,.qc-line .qc-axis{grid-column:1/-1;grid-row:2}.qc-line .qc-bar{height:19px}.qc-head{height:auto;font-size:11px}
.qc-head>span:nth-child(5){font-size:0}.qc-head>span:nth-child(5):after{content:'比均速 (点)';font-size:11px}html[lang=en] .qc-head>span:nth-child(5):after{content:'Δ (pp)'}
.qc-chart button.qc-line{font-size:11px;min-height:46px}.qc-label .th-name{font:600 13px/1.3 var(--th-serif)}.qc-label .th-name:before{display:none}.qc-label{gap:3px}.qc-period{font-size:11px;width:35px;flex:none}.qc-chart .qc-rem{font-size:15px}.qc-tier-pip{width:6px;height:6px}.qc-delta{font-size:12px}
.qc-insight{font-size:12px;padding:6px 0 0;row-gap:3px}.qc-insight>span+span{margin-left:6px;padding-left:6px}.qc-insight>span:last-child{flex-basis:100%;border:0;margin:0;padding:0}
.th-paper .th-sum{font-size:12px}.qc-summary{flex-wrap:wrap;gap:2px 6px}.qc-mean,.qc-peak{font-size:11px}.qc-mean:before{width:12px}.qc-floor-key{display:none}.th-paper .th-figure{height:124px}.th-paper .th-scale{height:125px}.th-paper .th-entry{gap:6px}.qc-member-bar,.qc-gap-bar{width:19%}.qc-share,.qc-gap-share{width:38px;font-size:12px}.qc-share-stack{min-width:74px}.qc-pool-pct{font-size:11.5px}.qc-personal-pct{font-size:10px}
}
@media(max-width:375px){.qc-line{grid-template-columns:1fr 48px 47px 58px;column-gap:4px;padding-inline:5px}.qc-label .th-name{font-size:12px}.qc-tier-pip{display:none}.qc-insight{font-size:11px}.qc-head>span:nth-child(5):after{content:"比均速"}.qc-reset{white-space:normal}.qc-chart .qc-rem{font-size:13px}.qc-key{gap:3px 7px}.qc-member-bar,.qc-gap-bar{width:12%}.qc-share-stack{min-width:0;max-width:96px}.qc-personal-pct{white-space:normal;text-align:right}.qc-recon-eq{white-space:normal;font-size:11px}.th-ledger .kpi-label:after{display:none}#th-meter .th-read .th-reset{display:none}}
@media(forced-colors:active){.qc-key>span:before,.qc-bar{forced-color-adjust:none}.qc-chart button[aria-pressed=true]{outline:2px solid Highlight}}
`;
