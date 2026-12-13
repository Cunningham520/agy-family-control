/** Shared instrument geometry. Each surface supplies its own type, ink and artwork. */
export const dialStyle = `
.th-print{display:block;position:absolute;pointer-events:none;inset:0;width:100%;height:100%}
.th-scene{position:relative;isolation:isolate;overflow:hidden;color:#fff2d4;background:radial-gradient(ellipse at 85% 95%,#176875,transparent 50%),radial-gradient(ellipse at 5% 30%,#123850,transparent 46%),linear-gradient(140deg,#081b2a,#102944 59%,#291c34);border-bottom:2px solid #c28e4e}
.th-scene::before,.th-scene::after{content:"";inset:0;position:absolute;pointer-events:none;z-index:-1}
.th-scene::before{background:repeating-radial-gradient(ellipse at 75% 55%,#efc98411,transparent .9px 9px),repeating-linear-gradient(108deg,#98bdb412 0,transparent 1px 4px)}
.th-scene::after{background:radial-gradient(circle,#ffd597 0 .6px,transparent 1.2px) 7px 8px/113px 71px,radial-gradient(circle,#ffdd9c 0 .85px,transparent 1px) 0 0/87px 117px;opacity:.53}
.th-surf{position:absolute;pointer-events:none;bottom:-1px;left:0;right:0;height:68%;z-index:2}
.th-dial{aspect-ratio:1;position:relative;display:grid;place-items:center;isolation:isolate;container-type:inline-size;flex:none;color:#f2c982}
.th-sky,.th-face{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.th-sky{width:268%;height:134%;left:-84%;top:-17%;z-index:-2;mask-image:linear-gradient(to right,transparent 8%,#000 24%,#000 84%,transparent)}
.th-dial::before{content:"";position:absolute;inset:7%;border-radius:50%;background:radial-gradient(ellipse at center,#102a3ddd 44%,#184453c2),repeating-conic-gradient(#102238 0deg 1deg,#204359 1deg 1.8deg);box-shadow:0 0 0 3px #0f243c80,0 0 36px #061a3580;z-index:-1}
.th-live{stroke:#facf84}.th-low .th-live{stroke:#ffa07c}.th-low .th-period{color:#ffbd9f}
.th-read,.th-amount,button.th-name{display:flex;align-items:center;justify-content:center;appearance:none;cursor:pointer;position:relative;background:none;border:0;padding:0;margin:0;color:inherit;font-family:var(--th-serif);box-sizing:border-box;line-height:1.15}
.th-read{width:64%;height:64%;border-radius:50%;text-align:center;color:#ffedc6}
.th-read>*{position:absolute}.th-name{display:flex;align-items:center;gap:.4em;white-space:nowrap;line-height:1.2}
.th-read .th-name{top:12%;font:normal 5.7cqw/1.2 var(--th-serif);letter-spacing:.01em}
.th-name:before{content:"";width:1em;height:1em;flex:none;background:linear-gradient(140deg,#ffd1ab 6%,#b2c8fc 42%,#3cbeca 90%);clip-path:polygon(50% 0,60% 27%,73% 40%,100% 50%,73% 60%,60% 73%,50% 100%,40% 73%,27% 60%,0 50%,27% 40%,40% 27%)}
.th-model-1:before{background:repeating-conic-gradient(from 5deg,#ef9369 0 15deg,transparent 15deg 30deg);border-radius:50%}
.th-number{font:normal 20.5cqw/1 var(--th-serif);letter-spacing:-.05em;top:26%;white-space:nowrap;font-variant-numeric:lining-nums}.th-number.th-long{font-size:16.5cqw;top:29%}
.th-number small{font-size:.46em;margin-left:.1em;letter-spacing:0}.th-period,.th-reset{font:normal 4.1cqw/1.4 var(--th-sans);top:62%;letter-spacing:.05em;color:#f2f4ef;white-space:nowrap}.th-reset{top:91%;font-size:3.6cqw;letter-spacing:0;color:#ffda97}
.th-rows{position:relative;z-index:3}.th-row{display:grid;grid-template-columns:1.38fr 1fr 1fr;align-items:center;gap:7%;min-height:64px;border-top:1px solid #d2c49c52}
.th-keys{color:#d3e2e0;min-height:35px;letter-spacing:.075em;font:13px var(--th-sans);border:0}
.th-row button{justify-content:flex-start;min-height:42px;font-size:22px;transition:color .18s}
.th-row .th-amount{display:block;text-align:left;font-size:26px;white-space:nowrap;font-variant-numeric:lining-nums tabular-nums}
.th-amount small{font-size:.65em;margin-left:1px}.th-amount svg{display:block;width:100%;height:6px;margin-top:4px;color:#8cccd9}.th-row:last-child svg{color:#ed906b}
.th-row:has([aria-pressed=true]) button.th-name,.th-row .th-amount[aria-pressed=true],.th-amount[aria-pressed=true] svg,.th-row button:hover,.th-read:hover{color:var(--th-focus,#ffdb91)}
.th-warn{font:12px var(--th-sans);color:var(--th-warn,#ffb28f);margin-left:4px}.th-read:focus-visible,.th-row button:focus-visible{outline:2px solid #e4a352;outline-offset:3px}
@media(prefers-reduced-motion:no-preference){.th-live{transition:stroke-dashoffset .54s cubic-bezier(.18,.75,.22,1),stroke .21s}.th-needle{transition:transform .54s cubic-bezier(.18,.75,.22,1)}}
@media(forced-colors:active){.th-surf,.th-sky{display:none}.th-read,.th-row button,.th-read span{color:ButtonText}.th-row [aria-pressed=true]{outline:1px solid Highlight}}
`;
