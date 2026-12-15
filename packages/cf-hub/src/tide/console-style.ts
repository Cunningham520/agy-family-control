/** Cloud & Tide, web edition. Shared geometry lives in dial-style.ts. */
export const consoleStyle = `
html[data-theme]{--th-serif:Georgia,"Times New Roman","Songti SC","STZhongsong","SimSun",serif;--th-sans:"Segoe UI","Microsoft YaHei",sans-serif;--topbar-h:60px;--rail-w:0px;--th-edge:max(4.4vw,calc((100cqi - 1380px)/2));--th-nav:max(2.8vw,calc((100% - 1540px)/2));--th-focus:#ffdb91;--th-warn:#ffb28f;--r-lg:5px;--r-md:4px;--r-sm:3px;--shadow-card:0 5px 22px #37241009}
html[data-theme=light]{--bg:#f3ecda;--surface:#faf5e9;--elevated:#efe6d3;--elevated-hover:#e4d8c0;--well:#f7efdf;--recess:#eee2c9;--slot-empty:#d9d0bb;--ink:#152e3a;--ink-2:#445358;--ink-meta:#655f53;--ink-on-accent:#fff6e8;--border:#77532735;--border-medium:#77532752;--border-strong:#84603d82;--accent:#19495a;--accent-hover:#25677a;--accent-text:#125468;--accent-soft:#17607914;--accent-border:#1d5b7352;--th-gold:#94602b;--th-curve:#1d586c;--th-grain:repeating-linear-gradient(110deg,#9363290d 0 1px,transparent 1px 4px);--th-line:#91764a4a;--th-tint:#9a3a22}
html[data-theme=dark]{--bg:#0c1e2a;--surface:#102939;--elevated:#173849;--elevated-hover:#214757;--well:#0b222e;--recess:#091b26;--slot-empty:#244456;--ink:#f7ecd6;--ink-2:#c0d1d2;--ink-meta:#a6b8b9;--ink-on-accent:#071c29;--border:#c1d3cf2b;--border-medium:#dfc38d48;--border-strong:#dfc38d78;--accent:#efc486;--accent-hover:#f7d9a5;--accent-text:#f2cc91;--accent-soft:#ddae6019;--accent-border:#e2bd7859;--th-gold:#e8b875;--th-curve:#8ce0dd;--th-grain:repeating-linear-gradient(118deg,#9bd4dc0e 0 1px,transparent 1px 4px);--th-line:#f2d29438;--th-tint:#ffa58a}
html[lang=en]{--th-tools:238px}
body{font-family:var(--th-sans)}
html[data-theme=light] body{background:radial-gradient(ellipse at 93% 75%,#b0ccb954,transparent 50%),radial-gradient(ellipse at 0 10%,#f3c99955,transparent 43%),repeating-linear-gradient(112deg,#96693808 0 1px,transparent 1px 4px),#faf4e6;background-attachment:fixed}
html[data-theme=dark] body{background:radial-gradient(ellipse at 95% 100%,#14545677,transparent 50%),radial-gradient(ellipse at 0 20%,#48253d57,transparent 54%),repeating-linear-gradient(112deg,#9bd4dc06 0 1px,transparent 1px 4px),#0c202c;background-attachment:fixed}
.app-shell{display:block;position:relative}.app-main{container-type:inline-size;margin:0;min-height:calc(100vh - var(--topbar-h))}
.app-rail{position:sticky;inset:0 0 auto;width:100%;height:var(--topbar-h);flex-direction:row;border:0;border-bottom:1px solid #d2b2716e;overflow:visible;z-index:31;padding:0 var(--th-nav);background:repeating-radial-gradient(ellipse at 85% 270%,#f3c67916 0 .7px,transparent 1px 12px),linear-gradient(111deg,#081b2d,#133443 72%,#15263a);color:#f5d797}
.rail-top{display:flex;align-items:center;gap:clamp(18px,3.2vw,58px);flex:1;min-width:0;margin-right:clamp(12px,1.8vw,32px);padding:0}
.rail-brand{padding:0;flex:none;border:0;height:100%;gap:10px}.rail-brand__text,.rail-group-label,.rail-policy{display:none}.th-wordmark{white-space:nowrap;font:600 21px/1 var(--th-serif);letter-spacing:-.03em}
.brand-logo-svg{background:none;filter:none;box-shadow:none;border:none}.rail-emblem{width:34px;height:34px}
.rail-nav{display:flex;flex:1;justify-content:space-between;flex-direction:row;gap:8px;min-width:0;height:100%;align-items:stretch;padding:0;overflow:auto hidden;scrollbar-width:none}
.rail-nav__link{height:100%;flex:none;padding:0 6px;font-size:14.5px;gap:5px;color:#e2eaeb}.rail-nav__left{gap:6px}.rail-nav__link:hover,.rail-nav__link.is-active{background:linear-gradient(0deg,#ad8e4418,transparent 65%);color:#ffdc95}
.rail-nav__link.is-active:before{content:"";height:2px;top:auto;bottom:0;left:0;width:100%;background:linear-gradient(90deg,transparent,#ffda8d,transparent)}.rail-nav__link.is-active:after{content:"";position:absolute;bottom:1px;left:49%;width:6px;height:6px;transform:rotate(45deg);background:#f6d99b;box-shadow:0 0 10px #ffd678}
.rail-count{color:#fff0d1;background:#2d505c;border:1px solid #dcb67961;min-width:17px;height:17px;padding:0 3px;font:11px var(--th-sans)}.rail-count--alert{background:#963d2d}
.telemetry-bar{position:relative;align-self:center;z-index:32;min-height:0;height:var(--topbar-h);margin:0;width:max-content;padding:0;border:0;backdrop-filter:none;background:none;flex:none}
.telemetry-bar__right{gap:6px;flex-wrap:nowrap}.telemetry-bar__right>.btn{display:inline-flex;align-items:center;justify-content:center;border:1px solid #bb935c6b;color:#ffe6b1;background:#09203073;border-radius:3px;cursor:pointer;min-height:30px;padding:4px 9px;font:12.5px var(--th-sans)}
.telemetry-bar__right>.btn:hover{background:#d4a96828;color:#fff}
.topbar-secondary{display:none;position:absolute;inset:calc(100% + 8px) 0 auto auto;width:min(320px,92vw);max-height:calc(100dvh - 80px);overflow:auto;background:var(--surface);border-radius:5px;padding:12px;border:1px solid var(--border-medium);box-shadow:0 14px 40px #0a172e3a;z-index:5}
.topbar-secondary.is-open{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.topbar-secondary .btn{white-space:normal;min-height:34px;background:var(--well)}.topbar-secondary .btn:hover,#th-motion[aria-pressed=true]{color:var(--accent-text);background:var(--accent-soft);border-color:var(--accent-border)}
#th-motion[aria-pressed=true]::after{content:' ✓'}.topbar-secondary>:is(.telemetry-bar__left,.rail-view-switch,.rail-bottom){display:flex;grid-column:1/-1;margin:0;padding:4px 0;gap:6px;flex-wrap:wrap;border:0}.topbar-secondary .rail-vault-btn{display:flex;padding:3px;width:100%;justify-content:center}.topbar-secondary .rail-view-btn{flex:auto}.telemetry-bar__left .mono{overflow-wrap:anywhere}.topbar-secondary .pill{white-space:normal}

/* Continuous canvas & flush alert strips */
.canvas{padding:0 var(--th-edge) 36px;max-width:none;gap:0}.workspace{min-width:0;gap:16px}
.canvas>.banner{margin:0 calc(0px - var(--th-edge));padding:8px var(--th-edge);border:0;border-bottom:1px solid var(--th-line);border-radius:0;font-size:13px}
.canvas>.banner.banner--danger{background:linear-gradient(92deg,#a438221c,#c9643812 58%,#a4382208);color:var(--th-tint)}
html[data-theme=dark] .canvas>.banner.banner--danger{background:linear-gradient(92deg,#9b321d42,#69231a2a 58%,#0c202c)}
.canvas>.banner.banner--warn{background:linear-gradient(92deg,#b67c2e1f,#c9943d0e)}
.master-grid>.th-scene,.th-cover{margin-inline:calc(0px - var(--th-edge))}
#th-dust{pointer-events:none;position:absolute;inset:0;width:100%;height:100%;z-index:-1}
body.th-demo .th-presence:after{content:"演示数据";font:11.5px var(--th-sans);color:#ffda96;white-space:nowrap;border:1px solid #d5b56777;padding:1px 6px;border-radius:3px}html[lang=en] body.th-demo .th-presence:after{content:"Demo"}
.th-heading,.th-presence{display:flex;align-items:center;gap:14px;position:relative;z-index:3;max-width:56%;width:fit-content}
#th-family{display:flex;align-items:center;gap:.35em;min-width:0;background:none;border:0;cursor:pointer;padding:0;font:bold clamp(26px,2.2vw,36px)/1.25 var(--th-serif);letter-spacing:.04em;text-align:left;color:#fff3d6;text-shadow:0 1px 5px #081626}
#th-name{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#th-family::after{content:"";flex:none;width:.18em;height:.18em;border:solid #efcc86;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
#th-role{color:#ffeac7;padding:2px 7px;letter-spacing:.04em;font:12px var(--th-serif);border:2px double #e68b56;border-radius:3px;background:linear-gradient(#992717c0,#8b2617e0),linear-gradient(138deg,#74202c,#e75d2d) center/cover}
.th-presence{margin:0;color:#ebf1ed;font-size:13px;gap:10px;min-height:26px}#th-faces{display:flex;padding-left:6px}#th-faces:empty{display:none}
.th-seals{position:absolute;pointer-events:none}.th-portrait{display:inline-block;width:30px;height:30px;border-radius:50%;flex:none;box-shadow:0 0 0 1px #b18c5159;overflow:hidden}#th-faces .th-portrait{width:24px;height:24px;margin-left:-6px;border:1.5px solid #142b3b}
.th-stage .th-rows{color:#f5ebd2;text-shadow:0 1px 3px #061927}.th-stage .th-row button{text-shadow:inherit}

/* Overview analytical spread */
.th-paper{display:flex;gap:26px;padding:15px 0 14px;margin:0;border-bottom:1px solid var(--th-line)}.th-paper>section{min-width:0;flex:1}#th-trends{flex:1.42;border-right:1px solid var(--th-line);padding-right:26px}.th-line{display:flex;justify-content:space-between;align-items:center;gap:7px;min-height:30px;margin-bottom:8px}
.th-line h2,.panel__title,.auth-card__title,.modal-title{font-family:var(--th-serif);letter-spacing:.035em}.th-line h2{font-size:20px;margin:0;line-height:1.3;display:flex;align-items:center;gap:8px}.th-line h2:before,.panel__title:before{content:"";display:inline-block;height:.95em;aspect-ratio:1;background:var(--th-gold);clip-path:polygon(50% 0,58% 33%,83% 17%,67% 42%,100% 50%,67% 58%,83% 83%,58% 67%,50% 100%,42% 67%,17% 83%,33% 58%,0 50%,33% 42%,17% 17%,42% 33%)}.panel__title:before{height:.82em;margin-right:7px;vertical-align:-.03em}.panel__title-inline .panel__title:before,.keyring-trigger__left .panel__title:before{display:none}
.th-range{display:flex;gap:2px;padding:2px;border:1px solid var(--th-line);border-radius:3px}.th-paper button{color:var(--ink-meta);appearance:none;cursor:pointer;border:none;background:none;font-size:12.5px;padding:4px 10px;border-radius:2px;white-space:nowrap}.th-paper button:hover{color:var(--th-tint)}.th-range [aria-pressed=true],.th-range [aria-pressed=true]:hover{background:var(--accent);color:var(--ink-on-accent)}#th-seats{padding-right:0}
#th-graph{min-height:0}.th-sum{font:600 13.5px/22px var(--th-sans);font-variant-numeric:tabular-nums;color:var(--ink-2)}.th-sum:before{content:"";display:inline-block;width:8px;height:8px;background:var(--th-curve);border-radius:50%;margin-right:7px}.th-figure{margin:7px 0 3px 44px;position:relative;isolation:isolate;height:148px}
.th-figure svg{width:100%;height:100%;overflow:visible}.th-samples{position:absolute;inset:0;display:flex}.th-samples .th-point{flex:1;min-width:0;padding:0;cursor:crosshair}.th-samples .th-point:first-child:not(:only-child),.th-samples .th-point:last-child:not(:only-child){flex:.5}.th-point:hover,.th-point:focus-visible{background:var(--accent-soft)}.th-scale{position:absolute;display:flex;flex-direction:column;justify-content:space-between;align-items:end;right:calc(100% + 10px);height:150px;top:1px;font:11.5px/12px var(--th-sans);color:var(--ink-meta)}.th-axis{margin-left:44px;display:flex;justify-content:space-between;font-size:11.5px;color:var(--ink-meta)}
.th-entry{display:flex;align-items:center;gap:10px;min-height:33px;font-size:13px;border-bottom:1px solid var(--th-line);color:var(--ink-meta)}.th-entry b{color:var(--ink);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.th-entry>span{margin-left:auto;flex:none}.th-entry:last-child{border:0}.th-entry time{font-size:12px;min-width:44px;text-align:right;font-variant-numeric:tabular-nums}.th-online{color:var(--accent-text)}.th-online:before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:#399082;margin:0 5px 1px 0}

/* Woven texture on dialogs & floating overlays, zero stacked card frames on main editorial spreads */
.auth-card,.modal-card,.topbar-secondary{background-image:linear-gradient(color-mix(in srgb,var(--surface) 88%,transparent),color-mix(in srgb,var(--surface) 92%,transparent)),var(--th-grain);background-position:center;background-size:100% 100%,680px auto;box-shadow:none}
.btn--primary{background-image:linear-gradient(125deg,#f7d37618,#b7864a24)}.btn{transition:background .16s,color .16s,border-color .16s,transform .16s;border-radius:3px}.btn:active{transform:translateY(1px)}
.pill{border-radius:3px}
#family-views{padding:8px 0;border-color:var(--th-line);background:transparent;scroll-margin-top:96px}#family-views summary{cursor:pointer;color:var(--accent-text)}#family-views:not([open]){display:none}#th-family:focus-visible{outline-color:#ffcc7e}

/* Sculptural compact section cover frieze */
.th-cover{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(100deg,#0b2539,#134052);height:clamp(74px,6.4vw,108px);padding:0 var(--th-edge);color:#fff1cd;border-bottom:2px solid #d2a264}
.th-cover .th-print{z-index:-2;left:auto;top:50%;transform:translateY(-50%);width:min(100%,1940px);height:auto;min-height:100%;mask-image:linear-gradient(90deg,transparent,#000 22%)}
.th-cover::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#071e32de,transparent 58%),repeating-linear-gradient(115deg,#ecc58010 0 1px,transparent 1px 4px)}
.th-cover h1{display:flex;align-items:center;height:100%;font:600 clamp(24px,2.35vw,38px)/1.3 var(--th-serif);letter-spacing:.1em;margin:0;text-shadow:0 1px 6px #142838}
.th-cover h1:before{content:"";height:.8em;width:4px;border-inline:1px solid #e6b476;margin-right:.38em;transform:skew(-12deg)}body:has(#admin-auth-card:not(.is-hidden)) .rail-nav{visibility:hidden}

/* Atmospheric dual-key auth screen */
html[data-theme] body:has(#admin-auth-card:not(.is-hidden)){background:repeating-radial-gradient(ellipse at 85% 140%,#c699582b 0 1px,transparent 1px 10px) bottom center/100% auto no-repeat,repeating-linear-gradient(118deg,#9bd4dc0e 0 1px,transparent 1px 4px) center/cover fixed,#0b2334}
body:has(#admin-auth-card:not(.is-hidden)) .canvas>.banner{background:linear-gradient(90deg,#0c2639ea,#16384de0);color:#ffeac7;border-bottom:1px solid #d2a26466}
.auth-card{margin:18px auto;padding:20px 24px;border:1px solid #b5925e;box-shadow:0 15px 54px #0719226b;overflow:hidden;gap:11px}
.auth-card__head{background:linear-gradient(90deg,#091f31eb,#10334abc),repeating-radial-gradient(ellipse at 91% 135%,#daab6466 0 1px,transparent 1px 8px) center/cover;border-bottom:1px solid #b18742;color:#ffe6bc;margin:-20px -24px 0;padding:18px 24px}
.auth-card__head .auth-card__sub{color:#e1eaea}.auth-emblem{padding:0}.auth-card__title{color:inherit}
.auth-card .bootstrap-guide{padding:10px 14px;gap:5px;border-radius:3px}.auth-card .kdf-cell{padding:7px 10px;border-radius:3px}
.canvas>:is(.panel,.auth-card){margin-top:18px}

/* Overview 12-column continuous high-density editorial grid */
#sec-overview{display:grid;gap:0 26px;grid-template-columns:repeat(12,minmax(0,1fr));align-items:start}
#sec-overview>:is(.th-scene,.th-ledger,.th-paper,#family-views){grid-column:1/-1;min-width:0}
#sec-overview .th-pools{grid-column:1/8;min-width:0}
#sec-overview #reconciliation-card{grid-column:8/13;min-width:0;border-left:1px solid var(--th-line);padding-left:24px;height:100%}
#sec-overview .master-left,#sec-overview .master-right{display:contents}
#sec-overview .lease-panel{grid-column:1/5;min-width:0;border-bottom:0}
#sec-overview #fair-violations-card{grid-column:5/9;min-width:0;border-left:1px solid var(--th-line);padding-left:22px;border-bottom:0}
#sec-overview #admin-enroll-wrap{grid-column:9/13;min-width:0;border-left:1px solid var(--th-line);padding-left:22px;border-bottom:0}
#sec-overview:has(#admin-enroll-wrap.is-hidden) .lease-panel{grid-column:1/7}
#sec-overview:has(#admin-enroll-wrap.is-hidden) #fair-violations-card{grid-column:7/13}

/* Flush KPI ledger ribbon */
.th-ledger{position:relative;isolation:isolate;padding-block:12px;border-bottom:1px solid var(--th-line)}
.th-ledger:before{content:"";position:absolute;inset:0 calc(0px - var(--th-edge));z-index:-1;background:linear-gradient(101deg,#2586831f,#df8c5922 42%,#e4bc6a2a 68%,#50548518),repeating-radial-gradient(ellipse at 8% 240%,#b2935c14 0 1px,transparent 1px 7px)}
.th-ledger .kpi-list{display:grid;grid-template-columns:1fr 1.2fr 1fr .88fr;gap:0}
.th-ledger .kpi-row{position:relative;display:grid;align-content:space-between;align-items:start;justify-content:start;padding:0 16px 0 clamp(14px,2vw,34px);border:0;min-width:0;gap:3px;--pigment:#18636b}
.th-ledger .kpi-row:first-child{padding-left:0}.th-ledger .kpi-row+.kpi-row{border-left:1px solid var(--th-line)}
.th-ledger .kpi-row:nth-child(2){--pigment:#a13f28}.th-ledger .kpi-row:nth-child(3){--pigment:#8a5319}.th-ledger .kpi-row:last-child{--pigment:#57517b;padding-right:0}
html[data-theme=dark] .th-ledger .kpi-row{--pigment:#8adccc}html[data-theme=dark] .th-ledger .kpi-row:nth-child(2){--pigment:#f99c78}html[data-theme=dark] .th-ledger .kpi-row:nth-child(3){--pigment:#f2ce80}html[data-theme=dark] .th-ledger .kpi-row:last-child{--pigment:#d7bcf0}
.th-ledger .kpi-row__meta{display:contents}.th-ledger .kpi-label{font-weight:600;letter-spacing:.03em;font-size:13.5px}.th-ledger .kpi-hint{order:2;color:var(--ink-2);font-size:12px}
.th-ledger .kpi-value{font:normal clamp(22px,1.85vw,31px)/1.12 var(--th-serif);letter-spacing:-.025em;color:var(--pigment);font-variant-numeric:lining-nums tabular-nums}.th-ledger .kpi-value--danger{color:var(--danger)}

/* Strip legacy boxed shells globally across Overview & ALL secondary sections */
#sec-overview :is(.panel,.panel__head,.panel__body,.pool-group,.chamber,.recon-item),
.workspace>.panel,.workspace>.panel>.panel__head,.workspace>.panel>.panel__body,
.split-5-7>.panel,.split-5-7>.panel>.panel__head,.split-5-7>.panel>.panel__body,
#sec-chat .panel,#sec-chat .panel>.panel__head,#sec-chat .panel>.panel__body,
#sec-notify .panel,#sec-notify .panel>.panel__head,#sec-notify .panel>.panel__body,
#sec-owner .panel,#sec-owner .panel>.panel__head,#sec-owner .panel>.panel__body,
#sec-keyring.panel{border-radius:0;background:none;border:0;box-shadow:none}
#sec-overview .panel__head,.workspace>.panel>.panel__head,.split-5-7>.panel>.panel__head,#sec-chat .panel>.panel__head,#sec-notify .panel>.panel__head,#sec-owner .panel>.panel__head{padding:16px 0 10px;align-items:center;gap:10px}
#sec-overview .panel__body,.workspace>.panel>.panel__body,.split-5-7>.panel>.panel__body,#sec-chat .panel>.panel__body,#sec-notify .panel>.panel__body,#sec-owner .panel>.panel__body{padding:0 0 16px;min-width:0}
#sec-overview .panel{border-bottom:1px solid var(--th-line)}
#sec-overview .panel__title,.workspace .panel__title,#sec-keyring .panel__title{font-size:18.5px;letter-spacing:.03em}
#sec-overview .panel__desc,.workspace .panel__desc{margin-top:3px;font-size:12.5px;line-height:1.55}
.workspace>.panel{min-width:0}.workspace>.panel>.panel__head,#sec-notify .panel>.panel__head,#sec-owner #owner-only-section .panel>.panel__head{padding-top:4px}

/* Refined subpanels (no repetitive heavy rounded boxes) */
.workspace .subpanel,#sec-keyring .subpanel{border-radius:3px;border:1px solid var(--th-line);background:color-mix(in srgb,var(--well) 68%,transparent);box-shadow:none;padding:13px 15px}
.workspace .table-wrap{border-radius:0;box-shadow:none;border:0;border-block:1px solid var(--th-line);background:none}
.workspace tbody tr:nth-child(even){background:#197e7908}.workspace tbody tr:hover{background:var(--accent-soft)}
.workspace thead th{background:color-mix(in srgb,var(--surface) 78%,#4a9190);color:var(--ink);padding:8px 10px;font-size:12px}
.workspace tbody td{padding:9px 10px}

/* Compact high-density Quota Chambers (#qc-windows) */
#sec-overview .th-pools .panel__title-wrap{display:flex;flex-direction:row;align-items:baseline;gap:10px;flex-wrap:wrap}#sec-overview .th-pools .panel__desc{margin:0}
.th-pools .alert-strip{padding:7px 11px;background:linear-gradient(105deg,#41959824,#197a7a08);border:0;border-left:2.5px solid var(--accent-text);border-radius:0;color:var(--accent-text);margin-bottom:6px;font-size:12.5px}
#bucket-gauges{gap:0}
#bucket-gauges .pool-group{display:block;padding:8px 0;border-bottom:1px solid var(--th-line)}
#bucket-gauges .pool-group:last-child{border-bottom:0;padding-bottom:4px}
#bucket-gauges .pool-group__head{display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:10px;padding-bottom:5px;border-bottom:1px solid color-mix(in srgb,var(--th-line) 65%,transparent)}
#bucket-gauges .pool-group__head>div{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
#bucket-gauges .pool-group__title{font:600 16.5px/1.2 var(--th-serif);letter-spacing:.02em;color:var(--accent-text);margin:0}
#bucket-gauges .pool-group__sub{font-size:11.5px;margin:0}
#bucket-gauges [data-pool="3p"] .pool-group__title{color:var(--th-tint)}
#bucket-gauges .chambers-grid{grid-template-columns:minmax(0,1fr);gap:0}
#bucket-gauges .chamber{display:grid;min-width:0;grid-template-columns:minmax(88px,.84fr) minmax(66px,.62fr) minmax(112px,1.12fr) minmax(136px,1.38fr) minmax(88px,.86fr);grid-auto-flow:row;gap:2px 10px;padding:7px 0;align-items:center;line-height:1.35}
#bucket-gauges .chamber+.chamber{border-top:1px dashed var(--th-line)}
#bucket-gauges .chamber__head{grid-column:1;grid-row:1/3;display:flex;flex-direction:column;align-items:start;gap:3px}
#bucket-gauges .chamber__name{font-size:13px;font-weight:600}
#bucket-gauges .chamber__head .btn-row{gap:3px;flex-wrap:wrap}#bucket-gauges .chamber__head .pill{font-size:10.5px;padding:1px 5px}
#bucket-gauges .chamber__metrics{grid-column:2;grid-row:1/3;display:flex;gap:1px;align-items:start;flex-direction:column}#bucket-gauges .big-pct{font:600 20px/1.1 var(--th-serif);font-variant-numeric:lining-nums}#bucket-gauges .big-pct__unit{font-size:11px}#bucket-gauges .used-readout{font-size:11px}
#bucket-gauges .tick-gauge-wrap{grid-column:3;grid-row:1/3;gap:3px;min-width:0}#bucket-gauges .tick-gauge{padding:0;gap:1.5px;background:none;border:0}#bucket-gauges .tick-seg{height:11px;border-radius:1px}#bucket-gauges .tick-scale{font-size:9.5px}
#bucket-gauges .chamber__foot{grid-column:5;grid-row:1/3;align-items:end;flex-direction:column;text-align:right;padding:0;gap:2px;border:0;min-width:0;flex-wrap:wrap;margin:0;font-size:11.5px}
#bucket-gauges .chamber__pace,#bucket-gauges .chamber__eta,#bucket-gauges .chamber>div:not([class]){grid-column:4;display:flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0;margin:0;padding:0;background:none;border:0;font-size:11.5px}
#bucket-gauges .chamber__eta{grid-row:2}#bucket-gauges .chamber__eta:nth-last-child(2):nth-child(4){grid-row:1/3}#bucket-gauges .chamber__pace{grid-row:1}
#sec-overview .credits-strip{background:linear-gradient(90deg,#c9913b1c,transparent);border:0;border-left:2.5px solid var(--th-gold);border-radius:0;margin-top:8px;padding:7px 11px;font-size:12.5px}
#sec-overview .gauge-footnote{margin-top:6px;font-size:11.5px}

/* Streamlined Reconciliation Optical Ruler (zero nested stat cards) */
#reconciliation-card .panel__head{flex-wrap:wrap;gap:6px 10px}
#recon-bars-host{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
#recon-bars-host .recon-item{padding:10px 0 6px;border-top:1px solid var(--th-line);gap:6px}
#recon-bars-host .recon-item:first-child{border-top:0;padding-top:2px}
#reconciliation-card .recon-analysis-strip{border-radius:0;border:0;border-left:3px solid var(--th-tint);padding:7px 10px;font-size:12px;background:color-mix(in srgb,var(--th-tint) 8%,transparent)}
#reconciliation-card .recon-analysis-strip--info{border-left-color:var(--accent-text);background:var(--accent-soft)}
#reconciliation-card .ruler-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;border-block:1px dashed var(--th-line);padding:5px 0;background:none}
#reconciliation-card .ruler-stat-cell{display:flex;flex-direction:column;gap:1px;padding:0 8px;border:0;border-radius:0;background:none}
#reconciliation-card .ruler-stat-cell:first-child{padding-left:0}
#reconciliation-card .ruler-stat-cell+.ruler-stat-cell{border-left:1px solid var(--th-line)}
#reconciliation-card .ruler-stat-cell__label{font-size:11px;color:var(--ink-meta)}
#reconciliation-card .ruler-stat-cell__val{font-size:15px;font-weight:700;color:var(--ink)}
#reconciliation-card .recon-legend{gap:6px 12px;font-size:11.5px}
#reconciliation-card .alert-strip{border-radius:0;border:0;border-left:2px solid var(--th-gold);background:color-mix(in srgb,var(--th-gold) 10%,transparent);padding:6px 9px;font-size:11.5px}

/* Compact 3-column Operations Command Strip */
.lease-panel .lease-card{border:0;border-top:2px solid var(--accent-border);border-radius:0;background:color-mix(in srgb,var(--well) 55%,transparent);padding:10px 12px;gap:8px}
.lease-panel .lease-clock{font:600 22px/1 var(--th-serif);color:var(--accent-text)}
.lease-panel .kv-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;padding-top:4px;border-top:1px dashed var(--th-line)}
.lease-panel .kv-row{flex-direction:column;align-items:flex-start;gap:1px;padding:2px 0;border:0;font-size:12px}
.lease-panel .kv-row__k{font-size:11px;color:var(--ink-meta)}.lease-panel .kv-row__v{font-weight:600;color:var(--ink)}
.lease-panel .slot-item{border-radius:0;border:0;border-top:1px solid var(--th-line);background:none;padding:7px 2px}
.lease-panel .privacy-note-box{border-radius:0;border:0;border-left:2px solid var(--th-line);background:none;padding:4px 9px;font-size:11.5px}

#forensics-summary-host{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;border-block:1px solid var(--th-line);margin-bottom:8px}
#forensics-summary-host .forensics-metric-card{border:0;border-radius:0;background:none;padding:6px 10px;gap:2px}
#forensics-summary-host .forensics-metric-card:nth-child(odd){padding-left:0}
#forensics-summary-host .forensics-metric-card:nth-child(even){border-left:1px solid var(--th-line)}
#forensics-summary-host .forensics-metric-card:nth-child(n+3){border-top:1px solid var(--th-line)}
#forensics-summary-host .forensics-metric-card--alert{background:color-mix(in srgb,var(--th-tint) 9%,transparent);padding-left:8px}
#forensics-summary-host .forensics-metric-card--alert .forensics-metric-card__v{color:var(--th-tint)}
#forensics-summary-host .forensics-metric-card__v{font:600 18px/1.1 var(--th-serif)}
#violations-list .violation-item{border-radius:0;border:0;border-bottom:1px solid var(--th-line);border-left:2.5px solid var(--th-tint);background:color-mix(in srgb,var(--th-tint) 5%,transparent);padding:7px 10px}
#admin-enroll-wrap .enroll-controls-grid{gap:8px}

/* Seats & Permissions: crisp micro-matrix, tabular policy, 2-col device ledger */
#sec-seats .perm-grid{gap:3px;margin-top:4px}
#sec-seats .perm-badge{padding:1px 6px;font-size:11px;border-radius:3px;border-width:1px}
#sec-seats .perm-badge--no{opacity:.62;background:transparent;border-color:var(--th-line)}
#sec-seats .tag-chip{padding:1px 6px;font-size:10.5px;border-radius:3px}
#sec-seats .policy-matrix{display:grid;gap:2px;font-size:11.5px;min-width:168px}
#sec-seats .policy-matrix__row{display:flex;justify-content:space-between;align-items:baseline;gap:8px;white-space:nowrap;color:var(--ink-2)}
#sec-seats .policy-matrix__row--main{color:var(--ink);font-weight:600;padding-bottom:2px;margin-bottom:2px;border-bottom:1px dashed var(--th-line)}
#sec-seats .policy-matrix__k{color:var(--ink-meta);font-size:11px}
#sec-seats .policy-matrix__row--main .policy-matrix__k{color:var(--ink)}
#sec-seats .usage-cell{gap:4px}
#sec-seats .devices-tray{margin-top:16px;padding-top:14px;border-top:1px solid var(--th-line)}
#sec-seats #devices-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px}
#sec-seats #devices-list .device-chip{border-radius:3px;border:1px solid var(--th-line);background:color-mix(in srgb,var(--surface) 74%,transparent);padding:8px 11px;gap:6px;flex-wrap:wrap}
#sec-seats .member-detail-panel{border-radius:0;border:0;border-top:2px solid var(--th-gold);background:color-mix(in srgb,var(--well) 74%,transparent);padding:14px 16px}

/* Democratic Votes: editorial ballot strips */
#sec-votes .vote-card{border-radius:3px;border:0;border-block:1px solid var(--th-line);background:linear-gradient(95deg,color-mix(in srgb,var(--surface) 76%,transparent),transparent);padding:14px 12px;gap:9px}
#sec-votes .vote-card__target{background:none;border:0;border-bottom:1px dashed var(--th-line);border-radius:0;padding:4px 0 7px}
#sec-votes .vote-reason{border:0;border-left:2.5px solid var(--th-gold);border-radius:0;background:color-mix(in srgb,var(--th-gold) 9%,transparent);padding:7px 11px}
#sec-votes .ballot-slot--yes{background:var(--accent)}#sec-votes .ballot-slot--no{background:var(--th-tint)}#sec-votes .ballot-slot--quorum{border-right:2px solid var(--th-gold)}

/* 6-Person E2EE Chat: viewport-filling hairline workspace */
#sec-chat .chat-layout{height:clamp(460px,calc(100vh - 236px),640px);min-height:0;align-items:stretch;border-radius:3px;border:1px solid var(--th-line);background:color-mix(in srgb,var(--surface) 74%,transparent);overflow:hidden}
#sec-chat .chat-sidebar{height:100%;overflow:auto;border-right:1px solid var(--th-line);background:color-mix(in srgb,var(--well) 65%,transparent);padding:8px}
#sec-chat .chat-main{display:flex;flex-direction:column;height:100%;min-height:0}
#sec-chat .chat-messages{flex:1;height:auto;max-height:none;min-height:0;overflow-y:auto}
#sec-chat .chat-room-btn{border-radius:2px;border:0;border-bottom:1px solid var(--th-line);background:none;padding:9px 10px}
#sec-chat .chat-room-btn--active{background:var(--accent-soft);box-shadow:inset 3px 0 var(--th-gold)}
#sec-chat .chat-bubble{border-radius:4px;border:1px solid var(--th-line);background:var(--surface)}
#sec-chat .chat-bubble--mine{background:color-mix(in srgb,var(--accent) 14%,var(--surface));border-color:var(--accent-border)}
#sec-chat .chat-composer{flex:none;border-top:1px solid var(--th-line);background:color-mix(in srgb,var(--well) 70%,transparent);padding:9px 12px}

/* Governance: 3-col advisory ribbon + streamlined hairline member ledger */
#sec-governance .pitfall-card{border-radius:0;border:0;border-left:3px solid var(--th-gold);border-bottom:1px solid var(--th-line);background:linear-gradient(96deg,color-mix(in srgb,var(--th-gold) 12%,transparent),transparent 76%);padding:9px 14px}
#sec-governance .pitfall-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 20px;margin:5px 0 0;padding-left:16px;font-size:12px}
#sec-governance .ledger-member-card{border:0;border-bottom:1px solid var(--th-line);border-radius:0;background:none;padding:6px 0;gap:5px}
#sec-governance .ledger-member-card:last-child{border-bottom:0}
#sec-governance .ledger-member-card__grid{gap:7px}
#sec-governance .ledger-member-card .input--sm{min-height:30px;padding:3px 7px}
#sec-governance .covenant-list{font-size:13px;line-height:1.65;margin:0;padding-left:18px}

/* Notifications & DND: continuous 2-col hairline spread */
#sec-notify{grid-template-columns:1.25fr 1fr;gap:0 28px;align-items:start}
#sec-notify>.panel+.panel{border-left:1px solid var(--th-line);padding-left:28px}
#sec-notify .wh-card{border-radius:0;border:0;border-bottom:1px solid var(--th-line);background:none;padding:10px 0;gap:6px}
#sec-notify .wh-card:first-child{border-top:1px solid var(--th-line)}
#sec-notify .privacy-note-box{border-radius:0;border:0;border-left:2.5px solid var(--accent-border);background:var(--accent-soft);padding:7px 11px;font-size:12px}
#sec-notify .list-item{border-radius:0;border:0;border-block:1px solid var(--th-line);background:none;padding:9px 2px}

/* Owner Insights: unified mineral visualizations & hairline layout */
#sec-owner{gap:16px}
#sec-owner #owner-only-section{grid-template-columns:1.05fr 1fr;gap:0 28px;border-bottom:1px solid var(--th-line);padding-bottom:6px;align-items:start}
#sec-owner #owner-only-section>.panel+.panel{border-left:1px solid var(--th-line);padding-left:28px}
#sec-owner #owner-events-section{border-bottom:1px solid var(--th-line);padding-bottom:8px}
#sec-owner #owner-ops-section{grid-template-columns:1.1fr 1fr;gap:0 28px;border-bottom:1px solid var(--th-line);padding-bottom:6px;align-items:start}
#sec-owner #owner-ops-section>.panel+.panel{border-left:1px solid var(--th-line);padding-left:28px}
#sec-owner .dist-card{border:0;border-bottom:1px solid var(--th-line);border-radius:0;background:none;padding:8px 0;gap:5px}
#sec-owner .dist-card:first-child{padding-top:2px}
#sec-owner .dist-card__chips{font-size:11.5px;gap:6px 12px}
#sec-owner .owner-rank-list{margin-top:8px;padding-top:8px;border-top:1px dashed var(--th-line);display:grid;gap:5px}
#sec-owner .owner-rank-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:600;color:var(--ink-2);padding-bottom:2px}
#sec-owner .owner-rank-row{display:grid;grid-template-columns:minmax(64px,auto) minmax(70px,1fr) auto;align-items:center;gap:10px;font-size:12px}
#sec-owner .owner-rank-name{font-weight:600;color:var(--ink);white-space:nowrap}
#sec-owner .owner-rank-bar{min-width:0}
#sec-owner .owner-rank-val{font-size:11.5px;color:var(--ink-meta);white-space:nowrap}
#sec-owner .swatch--gem{background:#1e8f82}#sec-owner .swatch--tp{background:#2c6ea4}#sec-owner .swatch--other{background:#7a60a8}
#sec-owner .chart-popover{border:0;border-bottom:1px solid var(--th-line);border-radius:0;background:none;padding:3px 0 8px;margin-bottom:4px}
#sec-owner .trend-svg .chart-line{stroke:var(--th-curve);stroke-width:2.2}
#sec-owner .trend-svg .chart-avg-line{stroke:var(--th-tint);stroke-width:1.4;stroke-dasharray:5 4}
#sec-owner .trend-svg .chart-avg-label{fill:var(--th-tint);font-family:var(--th-sans)}
#sec-owner .trend-svg .chart-dot{fill:#ffdb96;stroke:var(--th-curve);stroke-width:1.5}
#sec-owner .trend-svg .chart-dot--active{fill:#ea875e;stroke:var(--ink);stroke-width:1.8}
#sec-owner .trend-svg .chart-bar{fill:var(--th-curve);opacity:.72}#sec-owner .trend-svg .chart-bar--active{fill:var(--th-tint);opacity:1}
#sec-owner .trend-svg .chart-crosshair{stroke:var(--th-gold);stroke-dasharray:3 3}
#sec-owner #pool-calibrations-host .device-chip{border-radius:3px;border:1px solid var(--th-line);background:color-mix(in srgb,var(--well) 60%,transparent);padding:5px 9px}
#sec-owner #integrity-hashes-card .panel__body{display:grid;grid-template-columns:1.25fr 1fr;gap:24px;align-items:start}
#sec-owner #integrity-hashes-card .min-version-bar{margin-top:0;padding-top:0;border-top:0;border-left:1px solid var(--th-line);padding-left:24px}

/* Keyring panel seamless spread */
#sec-keyring .keyring-trigger{padding:12px 0;border-bottom:1px solid var(--th-line);border-radius:0;background:none}
#sec-keyring .keyring-body{padding:14px 0 6px}

/* Responsive breakpoints */
@media(min-width:1800px){html[data-theme]{--th-edge:max(5.5vw,calc((100cqi - 1540px)/2));--th-nav:max(3.6vw,calc((100% - 1660px)/2))}}
@media(max-width:440px){.rail-brand .th-wordmark{display:none}.app-rail{padding-inline:8px}}
@media(max-width:1350px){.rail-nav__link{font-size:13.5px}.rail-nav__left{gap:5px}.rail-top{gap:1.8vw}.rail-nav{gap:3px}.th-wordmark{font-size:19px}.rail-emblem{width:30px;height:30px}}
@media(max-width:1180px){
.app-rail{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:48px 42px;height:90px;gap:0}.rail-top{display:contents}.rail-brand{grid-area:1/1}.rail-nav{grid-area:2/1/3/-1;gap:18px}.telemetry-bar{grid-area:1/2;height:48px}.section-anchor{scroll-margin-top:102px}
#sec-overview .th-pools,#sec-overview #reconciliation-card{grid-column:1/-1;border-left:0;padding-left:0}
#recon-bars-host{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px}
#recon-bars-host .recon-item:nth-child(2){border-top:0;padding-top:2px}
.th-paper{gap:20px}#th-trends{flex:1.35;padding-right:20px}
}
@media(max-width:1080px){
#sec-overview .lease-panel{grid-column:1/7}
#sec-overview #fair-violations-card{grid-column:7/13;border-left:1px solid var(--th-line);padding-left:20px}
#sec-overview #admin-enroll-wrap{grid-column:1/-1;border-left:0;padding-left:0;border-top:1px solid var(--th-line)}
.th-cover .th-print{width:max(100%,900px);right:-5%;min-height:100%}.th-cover:before{background:linear-gradient(90deg,#081d32ed,transparent 67%)}
#sec-governance .pitfall-list{grid-template-columns:minmax(0,1fr)}
#sec-notify,#sec-owner #owner-only-section,#sec-owner #owner-ops-section,#sec-owner #integrity-hashes-card .panel__body{grid-template-columns:minmax(0,1fr);gap:14px}
#sec-notify>.panel+.panel,#sec-owner #owner-only-section>.panel+.panel,#sec-owner #owner-ops-section>.panel+.panel,#sec-owner #integrity-hashes-card .min-version-bar{border-left:0;padding-left:0;border-top:1px solid var(--th-line);padding-top:14px}
}
@media(max-width:930px){
html[data-theme]{--th-edge:3.6vw}.th-paper{flex-direction:column}#th-trends{padding:0 0 18px;border:0;border-bottom:1px solid var(--th-line)}
#recon-bars-host{grid-template-columns:minmax(0,1fr)}
#sec-overview .lease-panel,#sec-overview #fair-violations-card,#sec-overview #admin-enroll-wrap,#sec-overview:has(#admin-enroll-wrap.is-hidden) .lease-panel,#sec-overview:has(#admin-enroll-wrap.is-hidden) #fair-violations-card{grid-column:1/-1;border-left:0;padding-left:0;border-bottom:1px solid var(--th-line)}
#bucket-gauges .chamber{grid-template-columns:1fr .8fr 1.15fr 1fr .88fr;gap:4px 8px}
#sec-seats #devices-list{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:740px){
.th-ledger{padding-block:10px}.th-ledger .kpi-list{grid-template-columns:1fr 1.12fr;gap:12px 0}.th-ledger .kpi-row:nth-child(odd){border:0;padding-left:0}.th-ledger .kpi-row:nth-child(even){padding-right:0}.th-ledger .kpi-value{font-size:clamp(18px,4.8vw,23px)}.th-ledger .kpi-label{font-size:12px}.th-ledger .kpi-hint{font-size:11px}.th-ledger .kpi-row{gap:2px}
.th-paper{padding:14px 0}.th-line h2{font-size:18px}.th-line{margin-bottom:8px}.th-cover{height:clamp(64px,16vw,92px)}.th-cover h1{font-size:22px}.th-cover .th-print{width:145%;right:-6%;height:auto;min-height:100%}
.th-range button{padding:5px 8px}.th-axis{font-size:11px;margin-left:0}.th-scale{font-size:10px;right:calc(100% + 7px)}.th-figure{margin-left:33px}.th-entry{gap:8px}
.th-wordmark{font-size:17px}.rail-emblem{width:26px;height:26px}.rail-brand{gap:6px}.rail-nav__link{padding:0 3px;font-size:13px}.telemetry-bar__right{gap:4px}.telemetry-bar__right>.btn{font-size:12px;padding:4px 6px}.telemetry-bar__right>.btn .btn__label{display:none}.telemetry-bar__right>.btn>.icon-sm{width:15px}
#sec-overview .th-pools .panel__title-wrap{gap:5px}#sec-overview .panel__head{padding:14px 0 8px;flex-wrap:wrap}
#bucket-gauges .chamber{grid-template-columns:1fr .85fr 1.05fr;gap:5px 8px}#bucket-gauges .chamber__head{grid-column:1;grid-row:1}#bucket-gauges .chamber__metrics{grid-column:2;grid-row:1}#bucket-gauges .tick-gauge-wrap{grid-column:1/-1;grid-row:2}#bucket-gauges .chamber__foot{grid-column:3;grid-row:1}#bucket-gauges .chamber__pace,#bucket-gauges .chamber>div:not([class]){grid-column:1/-1;grid-row:3}#bucket-gauges .chamber .chamber__eta,#bucket-gauges .chamber__eta:nth-last-child(2):nth-child(4){grid-column:1/-1;grid-row:4}#bucket-gauges .pool-group__head>div{align-items:start;gap:2px;flex-direction:column}#bucket-gauges .tick-seg{height:8px}
.th-ledger .kpi-value--compact{white-space:normal}
#forensics-summary-host{grid-template-columns:repeat(2,minmax(0,1fr))}
#forensics-summary-host .forensics-metric-card:nth-child(odd){border-left:0;padding-left:0}
#forensics-summary-host .forensics-metric-card:nth-child(n+3){border-top:1px solid var(--th-line)}
#reconciliation-card .ruler-stats{grid-template-columns:minmax(0,1fr);gap:4px}#reconciliation-card .ruler-stat-cell{flex-direction:row;justify-content:space-between;align-items:baseline;padding:2px 0;border-left:0}
#sec-chat .chat-layout{height:auto;min-height:420px}#sec-chat .chat-sidebar{height:auto;max-height:140px;border-right:0;border-bottom:1px solid var(--th-line)}#sec-chat .chat-messages{min-height:280px;max-height:52vh}
}
@media(max-width:410px){.th-wordmark{font-size:15.5px}.th-line h2{font-size:17px}.th-line button{font-size:12px}.th-range button{padding:5px}.th-portrait{width:24px;height:24px}}
@media(max-width:360px){body.th-demo .th-presence{gap:5px}body.th-demo .th-presence:after{font-size:10px;padding:1px 3px}.th-wordmark{font-size:0}.th-wordmark:after{content:"AGY";font-size:16px}.th-axis{font-size:10px}}
@media(prefers-reduced-motion:no-preference){.th-cover:not([hidden]),.topbar-secondary.is-open{animation:th-appear .28s ease-out}.th-entry .th-portrait{transition:transform .28s}.th-entry:hover .th-portrait{transform:rotate(-8deg) scale(1.07)}.th-figure svg{animation:th-draw .34s ease-out}.th-scene:has(canvas:not([hidden])) .th-surf{animation:th-lift 12s ease-in-out infinite alternate;transform-origin:center bottom}.th-scene:has(canvas:not([hidden]))::after{animation:th-float 21s ease-in-out infinite alternate}}
@keyframes th-draw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 -4% 0 0)}}@keyframes th-appear{from{opacity:.35;translate:0 -4px}}@keyframes th-lift{to{transform:scale(1.01,1.03)}}@keyframes th-float{to{translate:-2.5% 1.2%}}
`;
