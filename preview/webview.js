"use strict";var GitSubwayWebview=(()=>{var v={rowHeight:40,laneWidth:24},T=5,K=2.5,it=["#5B8DD6","#4DA375","#D0963A","#D9645F","#C47A4E","#8A97A8"];function M(e,n=v){return T+e*n.laneWidth}function Y(e,n=v){return Math.round(n.rowHeight/2)+e*n.rowHeight}function Q(e){return it[e%it.length]}function P(e,n,o,s,a=v,r=i=>Y(i,a)){let i=M(n,a),l=r(e),c=M(s,a),g=r(o);if(i===c)return`M ${i} ${l} L ${c} ${g}`;let p=g-l,d=i,h=l+p/2,f=c,b=l+p/2;return`M ${i} ${l} C ${d} ${h}, ${f} ${b}, ${c} ${g}`}function G(e,n,o,s=v,a=r=>Y(r,s)){let r=M(n,s),i=a(e),l=M(o,s),c=s.rowHeight/2,g=i-c;return`M ${r} ${i} C ${r} ${g}, ${l} ${g}, ${l} ${i} C ${l} ${g}, ${r} ${g}, ${r} ${i}`}function lt(e,n,o=v){return{width:M(n,o)+T+o.laneWidth,height:e*o.rowHeight}}var X=class{hasMore=!1;layout=v;moreButton;bindRowEvents;postToHost;allCommits=[];filteredCommits=[];graphData=null;selectedHash=null;journeySource=null;journeyTarget=null;journeyHashes=new Set;searchQuery="";showExpressOnly=!1;currentEmptyState=null;isDemoMode=!1;svgTrackLayer;stationLayer;metaList;viewport;scrollSpacer;inspectorDrawer;inspectorContent;searchInput;selector;hudBranch;hudStatus;demoTag;exitDemoBtn;soundBtn;countEl;expressBtn;clearFilterBtn;actionButtons=[];syncControls=()=>{};warningBanner;journeyPanel;journeyInfo;emptyStateContainer},t=new X;function m(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}var $=null,Z=!0;function At(){try{if(!$&&typeof window<"u"){let e=window.AudioContext||window.webkitAudioContext;e&&($=new e)}return $&&$.state==="suspended"&&$.resume(),$}catch{return null}}function A(e,n,o,s=0,a=.08){if(!Z)return;let r=At();if(r)try{let i=r.createOscillator(),l=r.createGain(),c=r.currentTime+s;i.type=n,i.frequency.setValueAtTime(e,c),l.gain.setValueAtTime(a,c),l.gain.exponentialRampToValueAtTime(1e-4,c+o),i.connect(l),l.connect(r.destination),i.start(c),i.stop(c+o)}catch{}}function k(){A(440,"sine",.05,0,.04)}function H(){A(587.33,"triangle",.22,0,.09),A(880,"triangle",.35,.16,.08)}function ct(){A(523.25,"triangle",.18,0,.07),A(659.25,"triangle",.18,.12,.07),A(783.99,"triangle",.32,.24,.08)}function dt(){return Z=!Z}var _=class{constructor(n=10){this.overscan=n}window(n,o,s,a,r){return{startRow:Math.max(0,(r?.at(n)??Math.floor(n/s))-this.overscan),endRow:Math.min(a-1,(r?r.at(n+o)+1:Math.ceil((n+o)/s))+this.overscan)}}},j=class{offsets;constructor(n,o){this.offsets=Array.from({length:n+1},(s,a)=>a*o)}top(n){return this.offsets[n]}center(n){return Math.round((this.top(n)+this.top(n+1))/2)}at(n){let o=0,s=this.offsets.length-1;for(;o+1<s;){let a=o+s>>1;this.top(a)<=n?o=a:s=a}return o}measure(n,o){let s=n+o.length,a=this.top(s);for(let i=n;i<s;i++)this.offsets[i+1]=this.top(i)+o[i-n];let r=this.top(s)-a;if(r)for(let i=s+1;i<this.offsets.length;i++)this.offsets[i]+=r}};var Dt=new _,y=new j(0,t.layout.rowHeight),N,pt=0,R=t.layout;function E(){t.filteredCommits=jt(t.allCommits,t.searchQuery,t.showExpressOnly)}function jt(e,n,o=!1){let s=n.toLowerCase().trim();return e.filter(a=>o&&a.stationType==="normal"?!1:s?a.shortHash.toLowerCase().includes(s)||a.hash.toLowerCase().includes(s)||a.subject.toLowerCase().includes(s)||a.authorName.toLowerCase().includes(s)||a.refs.some(r=>r.toLowerCase().includes(s)):!0)}function Bt(){if(!t.countEl)return;let e=t.filteredCommits.length,n=t.allCommits.length;t.countEl.textContent=e===n?`${n} commits`:`${e} of ${n} commits`,t.countEl.hidden=n===0}function gt(e=8){let n=[72,58,81,64,76,52,69,60];return Array.from({length:e},(o,s)=>`<div class="gs-skel"><i style="width:${n[s%n.length]}%"></i><i style="width:${Math.round(n[(s+3)%n.length]/2)}%"></i></div>`).join("")}function x(){if(t.currentEmptyState||(Bt(),t.moreButton.hidden=!t.hasMore||!t.filteredCommits.length,!t.graphData))return;let e=t.filteredCommits;if(e.length===0){let a=t.searchQuery.trim();t.metaList.style.left="0",t.metaList.style.width="100%",t.metaList.innerHTML='<div class="gs-nomatch"><strong>No matching commits</strong>'+(a?`Nothing matches \u201C${m(a)}\u201D.`:"No milestone commits in this range.")+'<br><button class="gs-btn gs-btn--outline" data-action="clear-filter">Clear filters</button></div>',t.svgTrackLayer.style.height="0",t.svgTrackLayer.innerHTML="",t.stationLayer.innerHTML="",t.scrollSpacer.style.height="0";return}let n=t.viewport.clientWidth;if(!n)return;let o=y.at(t.viewport.scrollTop),s=t.viewport.scrollTop-y.top(o);if(N!==e||n!==pt){y=new j(e.length,t.layout.rowHeight),N!==e&&Rt(e),N=e,pt=n;let a=Math.max(1,(t.graphData.svgWidth-2*T)/t.layout.laneWidth);R={...t.layout,laneWidth:Math.min(t.layout.laneWidth,n*.35/a)};let r=Math.ceil(a*R.laneWidth)+2*T;t.svgTrackLayer.style.width=r+"px",t.svgTrackLayer.style.left=t.stationLayer.style.left="12px",t.metaList.style.left=r+12+"px",t.metaList.style.width="auto",t.metaList.style.right="6px"}ut(e,Math.min(o,e.length-1),s)}var B=new Map,W=64;function Rt(e){B.clear();let n=new Map(e.map((o,s)=>[o.hash,s]));e.forEach((o,s)=>{for(let a of o.tracks){let r=n.get(a.parentHash);if(r===void 0)continue;let i={from:s,to:r,track:a};for(let l=Math.floor(s/W);l<=Math.floor(r/W);l++)B.has(l)||B.set(l,[]),B.get(l).push(i)}})}function It(e,n){let o=new Set;for(let s=Math.floor(e/W);s<=Math.floor(n/W);s++)for(let a of B.get(s)??[])a.from<=n&&a.to>=e&&o.add(a);return o}function Vt(e,n,o){let s=[],a=r=>n.center(r);for(let{from:r,to:i,track:l}of e){let c=t.journeyHashes.has(l.childHash)&&t.journeyHashes.has(l.parentHash),g=t.journeyHashes.size&&!c?"0.15":"1",p=c?K+1.5:K,d=l.isStash?G(r,l.fromLane,l.fromLane+1,o,a):P(r,l.fromLane,i,l.toLane,o,a);s.push(`<path d="${d}" stroke="${l.color}" stroke-width="${p}" fill="none" stroke-linecap="round" stroke-dasharray="${l.isStash?"4 3":"none"}" opacity="${g}"/>`)}return s.join("")}function ht(e){return y.center(e)}function ut(e,n=y.at(t.viewport.scrollTop),o=t.viewport.scrollTop-y.top(n)){let s=t.viewport.clientHeight||600,{startRow:a,endRow:r}=Dt.window(y.top(n)+o,s,R.rowHeight,e.length,y),i=e.slice(a,r+1);t.metaList.innerHTML=i.map((d,h)=>{let f=t.journeyHashes.has(d.hash);return Pt(d,h+a,d.hash===t.selectedHash,t.journeyHashes.size>0&&!f,f)}).join("");let l=Array.from(t.metaList.children);y.measure(a,l.map(d=>d.offsetHeight));let c=y.top(e.length);t.moreButton.style.top=c+12+"px",t.scrollSpacer.style.height=c+(t.hasMore?56:0)+"px",t.svgTrackLayer.style.height=c+"px",t.svgTrackLayer.innerHTML=Vt(It(a,r),y,R);let g=[];for(let d=a;d<=r;d++){let h=e[d];if(!h)continue;l[d-a].style.top=y.top(d)+"px";let f=M(h.lane,R),b=y.center(d),S=h.hash===t.selectedHash,V=t.journeyHashes.has(h.hash),O=h.hash===t.journeySource||h.hash===t.journeyTarget,L=t.journeyHashes.size>0&&!V;g.push(Ot(h,d,f,b,S,L,O))}t.stationLayer.innerHTML=g.join("");let p=y.top(n)+o;p!==t.viewport.scrollTop&&(t.viewport.scrollTop=p),t.bindRowEvents()}function Ot(e,n,o,s,a,r,i){let l=e.color,c=a||i?'<circle cx="10" cy="10" r="8.5" fill="none" stroke="var(--gs-text)" stroke-width="1.5"/>':"",g=r?"opacity:.25;":"",p=(d,h="")=>`<svg class="gs-node${h}" data-hash="${e.hash}" data-row="${n}" style="top:${s-10}px;left:${o-10}px;width:20px;height:20px;${g}" xmlns="http://www.w3.org/2000/svg">${c}${d}</svg>`;switch(e.stationType){case"working_tree":return p(`<circle cx="10" cy="10" r="${T+.5}" fill="var(--gs-bg)" stroke="${l}" stroke-width="1.5" stroke-dasharray="3 2.5"/>`," gs-node-wt");case"merge":return p(`<circle cx="10" cy="10" r="${T}" fill="var(--gs-bg)" stroke="${l}" stroke-width="2"/>`);case"branch_tip":return p(`<circle cx="10" cy="10" r="${T+1}" fill="${l}" style="paint-order:stroke" stroke="var(--gs-bg)" stroke-width="2"/><circle cx="10" cy="10" r="2" fill="var(--gs-bg)"/>`);case"stash":return p(`<path d="M10 3.5 16.5 10 10 16.5 3.5 10Z" fill="var(--gs-bg)" stroke="${l}" stroke-width="1.5" stroke-dasharray="3 2"/>`);default:return p(`<circle cx="10" cy="10" r="${T}" fill="${l}" style="paint-order:stroke" stroke="var(--gs-bg)" stroke-width="2"/>`)}}function zt(e){let n=e.startsWith("HEAD"),o=e.startsWith("tag:"),s=e;return n?s=e.replace(/^HEAD\s*->\s*/,"")||"HEAD":o&&(s=e.replace(/^tag:\s*/,"")),`<span class="${"gs-ref"+(n?" gs-ref--head":"")}"${o?' style="border-style:dashed"':""} title="${m(e)}"><span>${m(s)}</span></span>`}function tt(e,n=e.length){let o=e.slice(0,n).map(zt).join(""),s=e.length-n;return s>0?o+`<span class="gs-ref" title="${m(e.slice(n).join(", "))}"><span>+${s}</span></span>`:o}function Pt(e,n,o,s,a){let r=t.layout.rowHeight<32,i=y.top(n),l=["gs-row",r&&"gs-row--compact",o&&"is-selected",a&&!o&&"is-route",s&&"is-dim"].filter(Boolean).join(" "),c=m(e.shortHash),g=m(e.authorName),p=m(e.relativeDate),d=m(e.subject),h=e.refs.length?`<span class="gs-refs">${tt(e.refs,2)}</span>`:"";return`<div class="${l}" role="option" tabindex="0" aria-selected="${o}" data-hash="${e.hash}" data-row="${n}" style="top:${i}px;min-height:${t.layout.rowHeight}px"><div class="gs-row-main">`+(r?`<span class="gs-mono gs-hash">${c}</span>`:"")+`<span class="gs-subject" title="${d}">${d}</span>${r?h:""}</div>`+(r?"":`<div class="gs-row-meta"><span class="gs-mono">${c}</span><span class="gs-author">${g}</span><span class="gs-mono">${p}</span>${h}</div>`)+"</div>"}function mt(){!t.graphData||t.filteredCommits.length===0||t.currentEmptyState||N!==t.filteredCommits||ut(t.filteredCommits)}function bt(e){let n=new Map,o=new Map,s=new Map,a=[],r=new Map;for(let c of e)for(let g of c.parentHashes){let p=r.get(g)??[];p.push(c.hash),r.set(g,p)}let i=new Map,l=0;for(let c=0;c<e.length;c++){let g=e[c];n.set(g.hash,c);let p,d=r.get(g.hash)??[];if(d.length===0)p=ft(a,g.hash);else{let h;for(let f of d){let b=o.get(f);if(b===void 0)continue;let S=e[n.get(f)];if(S&&S.parentHashes[0]===g.hash&&a[b]===f){h=b;break}}h!==void 0?(p=h,a[p]=g.hash):p=ft(a,g.hash);for(let f of d){let b=o.get(f);b!==void 0&&b!==p&&a[b]===f&&(a[b]=void 0)}}o.set(g.hash,p),l=Math.max(l,p),i.has(p)||i.set(p,p%6),s.set(g.hash,i.get(p))}return{rows:n,lanes:o,colors:s,maxLane:l}}function ft(e,n){for(let o=0;o<e.length;o++)if(e[o]===void 0)return e[o]=n,o;return e.push(n),e.length-1}function Gt(e){return e.includes("refs/stash")||e.includes("stash@")}function _t(e,n){return e.hash==="WORKING_TREE"?"working_tree":e.refs.some(Gt)?"stash":e.parentHashes.length>=2?"merge":n?"branch_tip":"normal"}function yt(e,n=v){if(e.length===0)return{commits:[],svgWidth:0,svgHeight:0,totalRows:0};let{rows:o,lanes:s,colors:a,maxLane:r}=bt(e),i=new Set;for(let p of e)if(p.hash!=="WORKING_TREE")for(let d of p.parentHashes)i.add(d);let l=e.map(p=>{let d=o.get(p.hash),h=s.get(p.hash),f=a.get(p.hash),b=Q(f),S=!i.has(p.hash),V=_t(p,S),O=[];for(let L=0;L<p.parentHashes.length;L++){let z=p.parentHashes[L],q=o.get(z),U=s.get(z);if(q===void 0||U===void 0)continue;let at=V==="stash",J;if(at&&L>0){let $t=h+1;J=G(d,h,$t,n)}else J=P(d,h,q,U,n);let St=L===0?f:a.get(z)??f;O.push({childHash:p.hash,parentHash:z,fromLane:h,fromRow:d,toLane:U,toRow:q,pathData:J,color:Q(St),isStash:at&&L>0})}return{...p,row:d,lane:h,color:b,stationType:V,tracks:O}}),{width:c,height:g}=lt(e.length,r,n);return{commits:l,svgWidth:c,svgHeight:g,totalRows:e.length}}function xt(e,n,o){if(n===o){let d=e.find(h=>h.hash===n||h.shortHash===n);return d?{sourceHash:n,targetHash:o,stops:[d],interchanges:[],linesTraversed:[d.color]}:null}let s=new Map;for(let d of e)s.set(d.hash,d),s.set(d.shortHash,d);if(!s.has(n)||!s.has(o))return null;n=s.get(n).hash,o=s.get(o).hash;let a=[n],r=new Map;r.set(n,"");let i=!1;for(let d=0;d<a.length&&!i;d++){let h=a[d],f=s.get(h);if(f){for(let b of f.parentHashes)if(!r.has(b)){if(r.set(b,h),b===o){i=!0;break}a.push(b)}}}if(!i&&!r.has(o))return null;let l=[],c=o;for(;c;){let d=s.get(c);d&&l.push(d),c=r.get(c)??""}l.reverse();let g=l.filter(d=>d.stationType==="merge"),p=[...new Set(l.map(d=>d.color))];return{sourceHash:n,targetHash:o,stops:l,interchanges:g,linesTraversed:p}}var Nt={x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',refresh:'<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',collapse:'<path d="M5 12h14"/>',volumeOn:'<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',volumeOff:'<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',branch:'<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',merge:'<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',commit:'<circle cx="12" cy="12" r="3"/><line x1="3" x2="9" y1="12" y2="12"/><line x1="15" x2="21" y1="12" y2="12"/>',compare:'<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M11 18H8a2 2 0 0 1-2-2V9"/>',copy:'<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',check:'<path d="M20 6 9 17l-5-5"/>',fetch:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',pull:'<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',push:'<path d="m18 9-6-6-6 6"/><path d="M12 3v14"/><path d="M5 21h14"/>',alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',route:'<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',filter:'<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',reset:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',tag:'<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',arrowRight:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',folder:'<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',gitGraph:'<circle cx="5" cy="6" r="3"/><path d="M5 9v6"/><circle cx="5" cy="18" r="3"/><path d="M12 3v18"/><circle cx="19" cy="6" r="3"/><path d="M16 15.7A9 9 0 0 0 19 9"/>'};function u(e,n=16){return`<svg class="gs-icon" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${Nt[e]}</svg>`}function Wt(e,n){return e==="error"?{title:"Couldn\u2019t load history",body:n??"GitSubway failed to read this repository.",primary:"retry"}:e==="empty-repo"?{title:"No commits yet",body:"This repository has no history. Make your first commit and it will appear here.",primary:"retry"}:{title:"No repository found",body:n||"This folder isn\u2019t a Git repository. Initialize one to start tracking history, or browse sample data.",primary:"init"}}function vt(e,n){t.emptyStateContainer.hidden=!1,t.svgTrackLayer.innerHTML="",t.stationLayer.innerHTML="",t.metaList.innerHTML="",t.viewport.scrollTop=0,t.svgTrackLayer.style.height="0",t.scrollSpacer.style.height="0",t.moreButton.hidden=!0;let o=Wt(e,n),s=o.primary==="init"?`<button class="gs-btn gs-btn--primary" data-action="init">${u("plus")}Initialize repository</button>`:`<button class="gs-btn gs-btn--primary" data-action="retry">${u("refresh")}Retry</button>`,a=o.primary==="init"?`<button class="gs-btn" data-action="retry">${u("refresh")}Retry detection</button>`:"";t.emptyStateContainer.innerHTML=`
    <div class="gs-empty-icon">${u("gitGraph",20)}</div>
    <h2>${m(o.title)}</h2>
    <p>${m(o.body)}</p>
    <div class="gs-empty-actions">
      ${s}
      <button class="gs-btn gs-btn--outline" data-action="demo">${u("branch")}View sample history</button>
      ${a}
    </div>`;let r=(i,l)=>t.emptyStateContainer.querySelector(`[data-action="${i}"]`)?.addEventListener("click",l);r("init",()=>{t.postToHost({command:"initRepo"}),H()}),r("demo",()=>{Ft(),H()}),r("retry",()=>t.postToHost({command:"refresh"}))}function F(){t.emptyStateContainer.hidden=!0}function Ft(){t.isDemoMode=!0,t.currentEmptyState=null,F(),t.demoTag.hidden=!1,t.exitDemoBtn.hidden=!1,t.warningBanner.hidden=!0,t.syncControls();let e=qt();t.graphData=e,t.allCommits=e.commits,t.selectedHash=null,t.journeySource=null,t.journeyTarget=null,t.journeyHashes=new Set,t.hudBranch.textContent="main",t.hudStatus.textContent="",E(),x()}function qt(){let e=s=>(s+"a3c5e7f9b1d2468ace02468bdf13579ace02468b").slice(0,40),n=(s,a,r,i,l,c)=>({hash:e(s),shortHash:s,parentHashes:a.map(e),authorName:r,relativeDate:i,refs:l,subject:c}),o=[n("f01a8b9",["e90b8a7","d87c6b5"],"Maya Patel","1 hour ago",["HEAD -> main","origin/main","tag: v2.4.0"],"Release 2.4.0"),n("e90b8a7",["c76b5a4"],"Maya Patel","4 hours ago",[],"docs: document rate limits for the public API"),n("d87c6b5",["b65a4f3"],"Tom\xE1s Herrera","6 hours ago",["hotfix/invoice-rounding"],"fix(billing): round invoice totals half-even to match Stripe"),n("c76b5a4",["a54f3e2","943e2d1"],"Maya Patel","10 hours ago",[],"Merge branch 'feature/saved-filters'"),n("943e2d1",["832d1c0"],"Priya Raman","14 hours ago",["feature/saved-filters"],"feat(search): persist saved filters per workspace"),n("b65a4f3",["a54f3e2"],"Tom\xE1s Herrera","16 hours ago",[],"test(billing): cover proration across plan changes"),n("832d1c0",["721c0b9"],"Priya Raman","18 hours ago",[],"refactor(search): extract query parser into its own module"),n("a54f3e2",["610b9a8","509a8f7"],"Maya Patel","20 hours ago",["tag: v2.3.0"],"Merge branch 'feature/sso'"),n("721c0b9",["610b9a8"],"Priya Raman","1 day ago",[],"feat(search): add facet counts to result headers"),n("509a8f7",["4f8a8f7"],"Daniel Okafor","1 day ago",["feature/sso"],"feat(auth): SAML single sign-on for enterprise orgs"),n("610b9a8",["3e7a8f7"],"Lena Vogel","2 days ago",[],"perf(db): add composite index on events(org_id, created_at)"),n("4f8a8f7",["3e7a8f7"],"Daniel Okafor","2 days ago",[],"feat(auth): add OIDC discovery and metadata caching"),n("3e7a8f7",["2d6a8f7"],"Lena Vogel","3 days ago",[],"chore(deps): bump postgres driver to 8.13"),n("2d6a8f7",[],"Maya Patel","4 days ago",[],"chore: initial project scaffold")];return yt(o,t.layout)}function Ut(e,n){let o=e<760,s=Math.floor(o?n*.65:Math.min(e-420,e*.55));return{bottom:o,min:Math.min(s,o?140:280),max:s}}function wt(e,n){let o=t.inspectorDrawer,s=o.parentElement,a=document.getElementById("drawer-resize"),r=document.getElementById("toggle-details"),i={width:320,height:260};e&&typeof e=="object"&&("width"in e&&typeof e.width=="number"&&(i.width=e.width),"height"in e&&typeof e.height=="number"&&(i.height=e.height));function l(c){let{bottom:g,min:p,max:d}=Ut(s.clientWidth,s.clientHeight),h=g?"height":"width",f=Math.round(Math.max(p,Math.min(d,c??i[h])));c!==void 0&&(i[h]=f),s.classList.toggle("gs-bottom",g),o.style.flexBasis=f+"px",a.setAttribute("aria-orientation",g?"horizontal":"vertical"),a.setAttribute("aria-valuemin",String(p)),a.setAttribute("aria-valuemax",String(d)),a.setAttribute("aria-valuenow",String(f))}l(),new ResizeObserver(()=>l()).observe(s),a.onpointerdown=c=>{c.button===0&&a.setPointerCapture(c.pointerId)},a.onpointermove=c=>{if(!a.hasPointerCapture(c.pointerId))return;let g=s.getBoundingClientRect();l(s.classList.contains("gs-bottom")?g.bottom-c.clientY:g.right-c.clientX)},a.onlostpointercapture=()=>n(i),a.onkeydown=c=>{let[g,p]=s.classList.contains("gs-bottom")?["ArrowUp","ArrowDown"]:["ArrowLeft","ArrowRight"];c.key!==g&&c.key!==p||(c.preventDefault(),c.stopPropagation(),l(Number(a.getAttribute("aria-valuenow"))+(c.key===g?16:-16)),n(i))},r.onclick=()=>{D(o.hidden),o.hidden||t.metaList.querySelector(".is-selected")?.scrollIntoView({block:"nearest"})},document.getElementById("collapse-details").onclick=()=>{D(!1),r.focus()}}function D(e){t.inspectorDrawer.hidden=!e;let n=document.getElementById("toggle-details");n.hidden=!t.selectedHash,n.title=e?"Collapse commit details":"Show commit details",n.setAttribute("aria-label",n.title),n.setAttribute("aria-expanded",String(e))}function et(e){D(!0),t.inspectorContent.scrollTop=0;let n=e.hash==="WORKING_TREE",o=e.parentHashes.length>0,s=e.refs.length?`<div class="gs-refs">${tt(e.refs)}</div>`:"",a=o?`<dt>Parents</dt><dd class="gs-mono">${e.parentHashes.map(i=>m(i.slice(0,7))).join(", ")}</dd>`:"";if(n){t.inspectorContent.innerHTML=`
      <div>
        <h3 class="gs-d-subject">${m(e.subject)}</h3>
      </div>
      <dl class="gs-kv">
        <dt>Status</dt><dd>${m(e.authorName)}</dd>
        <dt>State</dt><dd class="gs-mono">${m(e.relativeDate)}</dd>
        ${a}
      </dl>
      <hr class="gs-hr">
      <div>
        <p class="gs-label">Actions</p>
        <button class="gs-btn gs-btn--primary gs-btn--lg gs-btn--block" data-action="workingDiff">${u("compare")}View working tree changes</button>
      </div>`,t.inspectorContent.querySelector('[data-action="workingDiff"]')?.addEventListener("click",()=>{H(),t.postToHost({command:"diff",hash:"WORKING_TREE"})});return}t.inspectorContent.innerHTML=`
    <div>
      <h3 class="gs-d-subject">${m(e.subject)}</h3>
      ${s?`<div style="margin-top:8px">${s}</div>`:""}
    </div>

    <dl class="gs-kv">
      <dt>Author</dt><dd>${m(e.authorName)}</dd>
      <dt>Date</dt><dd class="gs-mono">${m(e.relativeDate)}</dd>
      <dt>Commit</dt>
      <dd class="gs-sha">
        <code>${m(e.hash)}</code>
        <button class="gs-btn gs-btn--sm" data-action="copySha" title="Copy full SHA" aria-label="Copy full SHA">${u("copy")}</button>
      </dd>
      ${a}
    </dl>

    <hr class="gs-hr">

    <div>
      <p class="gs-label">Actions</p>
      <div class="gs-actions">
        <button class="gs-btn gs-btn--primary gs-btn--lg gs-btn--block gs-span-2" data-action="checkout">${u("commit")}Check out commit</button>
        <button class="gs-btn gs-btn--outline gs-btn--lg" data-action="createBranch">${u("branch")}New branch</button>
        <button class="gs-btn gs-btn--outline gs-btn--lg" data-action="diff" ${o?"":"disabled"}>${u("compare")}View diff</button>
      </div>
    </div>

    <div class="gs-list">
      <button class="gs-btn gs-btn--block" data-action="journeyFrom">${u("route")}Plan route from here</button>
    </div>

    <hr class="gs-hr">

    <div>
      <p class="gs-label">Reset current branch to this commit</p>
      <div class="gs-actions">
        <button class="gs-btn gs-btn--outline" data-action="resetSoft">${u("undo")}Soft reset</button>
        <button class="gs-btn gs-btn--outline gs-btn--danger" data-action="resetHard">${u("reset")}Hard reset</button>
      </div>
    </div>`;let r=(i,l=H)=>{l(),t.postToHost(i)};for(let i of t.inspectorContent.querySelectorAll("button[data-action]"))i.addEventListener("click",()=>{switch(i.dataset.action){case"checkout":r({command:"checkout",hash:e.hash});break;case"createBranch":r({command:"createBranch",hash:e.hash});break;case"diff":o&&r({command:"diff",hash:e.hash,parentHash:e.parentHashes[0]});break;case"resetSoft":r({command:"resetSoft",hash:e.hash});break;case"resetHard":t.postToHost({command:"resetHard",hash:e.hash});break;case"copySha":{navigator.clipboard.writeText(e.hash),k(),i.innerHTML=u("check"),setTimeout(()=>{i.innerHTML=u("copy")},1200);break}case"journeyFrom":t.journeySource=e.hash,t.journeyPanel.hidden=!1,C(`Route start <span class="gs-mono">${m(e.shortHash)}</span>. Alt-click another commit to set the destination.`),k();break}})}function nt(){t.selectedHash=null,D(!1),x()}function C(e){t.journeyInfo.innerHTML=e}function Tt(){if(!t.journeySource||!t.journeyTarget)return;let e=t.allCommits.find(l=>l.hash===t.journeySource),n=t.allCommits.find(l=>l.hash===t.journeyTarget);if(!e||!n)return;let o=`<span class="gs-mono">${m(e.shortHash)}</span>`,s=`<span class="gs-mono">${m(n.shortHash)}</span>`,a=xt(t.allCommits,e.hash,n.hash);if(!a){t.journeyHashes=new Set([t.journeySource,t.journeyTarget]),C(`No path from ${o} to ${s}. Routes follow parent links from newer to older commits.`),x();return}let r=a.stops.map(l=>l.hash);t.journeyHashes=new Set(r);let i=a.interchanges.length;C(`${o} ${u("arrowRight")} ${s} \xB7 <span class="gs-mono">${r.length}</span> commits \xB7 <span class="gs-mono">${i}</span> ${i===1?"branch change":"branch changes"}`),ct(),x()}function st(){t.journeySource=null,t.journeyTarget=null,t.journeyHashes=new Set,t.journeyPanel.hidden=!0,C(""),x()}var kt=`
:root {
  --gs-font: Inter, Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --gs-mono: "Geist Mono", "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace;
  --gs-bg: #09090b;
  --gs-surface: #18181b;
  --gs-hover: #1f1f23;
  --gs-active: #27272a;
  --gs-border: #27272a;
  --gs-border-strong: #3f3f46;
  --gs-text: #fafafa;
  --gs-text-2: #a1a1aa;
  --gs-text-3: #85858f;
  --gs-accent: #3b6edc;
  --gs-accent-hover: #3361c4;
  --gs-accent-fg: #ffffff;
  --gs-danger: #e5736e;
  --gs-warn: #d0963a;
  --gs-radius: 6px;
  --gs-radius-sm: 4px;
}
body.vscode-light,
body.vscode-high-contrast-light {
  --gs-bg: #ffffff;
  --gs-surface: #fafafa;
  --gs-hover: #f4f4f5;
  --gs-active: #e4e4e7;
  --gs-border: #e4e4e7;
  --gs-border-strong: #d4d4d8;
  --gs-text: #18181b;
  --gs-text-2: #52525b;
  --gs-text-3: #71717a;
  --gs-accent: #2f5fc4;
  --gs-accent-hover: #264fa6;
  --gs-danger: #c2413c;
  --gs-warn: #a86c0a;
}
body.vscode-high-contrast,
body.vscode-high-contrast-light {
  --gs-border: var(--vscode-contrastBorder, currentColor);
  --gs-border-strong: var(--vscode-contrastBorder, currentColor);
}

*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
html body {
  padding: 0;
  background: var(--gs-bg);
  color: var(--gs-text);
  font: 400 13px/1.4 var(--gs-font);
  -webkit-font-smoothing: antialiased;
}
[hidden] { display: none !important; }
.gs-mono { font-family: var(--gs-mono); font-variant-numeric: tabular-nums; }
.gs-icon { flex-shrink: 0; display: block; }
.gs-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--gs-border-strong); border: 2px solid var(--gs-bg); border-radius: 4px; }
::-webkit-scrollbar-thumb:hover { background: var(--gs-text-3); }
::-webkit-scrollbar-corner { background: transparent; }

/* \u2500\u2500 Layout \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.gs-root {
  display: flex; flex-direction: column; width: 100%; height: 100%;
  overflow: hidden; background: var(--gs-bg);
  container-type: inline-size; container-name: gs;
}
.gs-header, .gs-filterbar {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border-bottom: 1px solid var(--gs-border); flex-shrink: 0;
}
.gs-header { min-height: 48px; flex-wrap: wrap; }
.gs-spacer { flex: 1; }
.gs-sep { width: 1px; height: 16px; background: var(--gs-border); flex-shrink: 0; }
.gs-group { display: flex; align-items: center; gap: 4px; }
.gs-branch {
  display: inline-flex; align-items: center; gap: 8px; min-width: 0;
  font-size: 13px; font-weight: 500; color: var(--gs-text);
}
.gs-branch .gs-icon { color: var(--gs-text-3); }
.gs-branch-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
.gs-meta { font: 400 12px var(--gs-mono); color: var(--gs-text-3); white-space: nowrap; }
.gs-tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 8px;
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 500 11px var(--gs-font); color: var(--gs-text-2);
}

.gs-banner {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px; min-height: 40px;
  border-bottom: 1px solid var(--gs-border); background: var(--gs-surface);
  font-size: 12px; color: var(--gs-text-2); flex-shrink: 0;
}
.gs-banner .gs-icon { color: var(--gs-text-3); }
.gs-banner--warn .gs-icon { color: var(--gs-warn); }
.gs-banner-text .gs-icon { display: inline-block; vertical-align: middle; }
.gs-banner-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }

.gs-main { display: flex; flex: 1; min-height: 0; position: relative; }
.gs-viewport { flex: 1; min-width: 0; position: relative; min-height: 0; overflow-y: auto; overflow-x: hidden; overflow-anchor: none; scrollbar-gutter: stable; }

/* \u2500\u2500 Controls \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.gs-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 28px; padding: 0 8px; flex-shrink: 0;
  border: 1px solid transparent; border-radius: var(--gs-radius-sm);
  background: transparent; color: var(--gs-text-2);
  font: 500 12px/1 var(--gs-font); white-space: nowrap; cursor: pointer;
  transition: background-color .12s ease, border-color .12s ease, color .12s ease;
}
.gs-btn:hover { background: var(--gs-hover); color: var(--gs-text); }
.gs-btn:active { background: var(--gs-active); }
.gs-btn:focus-visible { outline: 2px solid var(--gs-accent); outline-offset: 1px; }
.gs-btn:disabled { opacity: .4; cursor: not-allowed; pointer-events: none; }
.gs-btn--icon { width: 28px; padding: 0; }
.gs-btn--sm { height: 24px; width: 24px; padding: 0; }
.gs-btn--lg { height: 32px; padding: 0 12px; font-size: 13px; }
.gs-btn--block { width: 100%; justify-content: flex-start; }
.gs-btn--outline { border-color: var(--gs-border-strong); color: var(--gs-text); }
.gs-btn--outline:hover { border-color: var(--gs-text-3); }
.gs-btn--primary { background: var(--gs-accent); border-color: var(--gs-accent); color: var(--gs-accent-fg); }
.gs-btn--primary:hover { background: var(--gs-accent-hover); border-color: var(--gs-accent-hover); color: var(--gs-accent-fg); }
.gs-btn--primary:active { background: var(--gs-accent-hover); }
.gs-btn--danger { color: var(--gs-danger); }
.gs-btn--danger:hover { color: var(--gs-danger); }
.gs-btn[aria-pressed="true"] { background: var(--gs-active); border-color: var(--gs-border-strong); color: var(--gs-text); }
.gs-btn.is-loading { pointer-events: none; color: var(--gs-text-3); }
.gs-btn.is-loading .gs-btn-ico { display: none; }
.gs-btn.is-loading::before {
  content: ""; width: 12px; height: 12px; border-radius: 50%;
  border: 1.5px solid var(--gs-border-strong); border-top-color: var(--gs-text-2);
  animation: gs-spin .7s linear infinite;
}
.gs-btn-ico { display: inline-flex; }

.gs-field { position: relative; flex: 1; min-width: 0; }
.gs-field > .gs-icon { position: absolute; left: 8px; top: 6px; color: var(--gs-text-3); pointer-events: none; }
.gs-field > .gs-btn { position: absolute; right: 2px; top: 2px; }
.gs-input, .gs-select {
  width: 100%; height: 28px; background: var(--gs-bg); color: var(--gs-text);
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 400 13px var(--gs-font); transition: border-color .12s ease;
}
.gs-input { padding: 0 28px 0 28px; }
.gs-select { padding: 0 8px; width: auto; max-width: 200px; }
.gs-input::placeholder { color: var(--gs-text-3); }
.gs-input:hover, .gs-select:hover { border-color: var(--gs-text-3); }
.gs-input:focus, .gs-select:focus { outline: 2px solid var(--gs-accent); outline-offset: -1px; border-color: var(--gs-accent); }

/* \u2500\u2500 Commit rows \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.gs-row {
  position: absolute; left: 0; right: 0; display: flex; flex-direction: column; justify-content: center;
  gap: 2px; padding: 2px 8px; border-radius: var(--gs-radius-sm); cursor: pointer;
  transition: background-color .08s ease, opacity .12s ease;
}
.gs-row:hover { background: var(--gs-hover); }
.gs-row.is-selected { background: var(--gs-active); }
.gs-row.is-route { background: var(--gs-hover); }
.gs-row.is-dim { opacity: .3; }
.gs-row:focus-visible { outline: 2px solid var(--gs-accent); outline-offset: -2px; }
.gs-row-main, .gs-row-meta { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gs-subject {
  flex: 1; min-width: 0; overflow-wrap: anywhere; line-height: 17px;
  font-size: 13px; font-weight: 500; color: var(--gs-text);
}
.gs-row-meta { line-height: 17px; font-size: 12px; color: var(--gs-text-3); white-space: nowrap; overflow: hidden; }
.gs-row-meta .gs-author { overflow: hidden; text-overflow: ellipsis; }
.gs-row-meta .gs-mono { font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
.gs-row--compact .gs-hash { color: var(--gs-text-3); font-size: 12px; }

.gs-refs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.gs-row .gs-refs { flex-wrap: nowrap; min-width: 0; max-width: 48%; margin-left: auto; }
.gs-row .gs-ref { min-width: 0; height: 17px; padding: 0 5px; }
#meta-list { container-type: inline-size; }
@container (max-width: 360px) {
  .gs-row-meta { flex-wrap: wrap; row-gap: 3px; }
  .gs-row-meta .gs-author { flex: 1; min-width: 0; }
  .gs-row-meta .gs-refs { flex-basis: 100%; max-width: 100%; }
}
.gs-row--compact .gs-refs { max-width: 30%; }
.gs-row--compact .gs-row-main { flex-wrap: wrap; }
.gs-row--compact .gs-subject { flex-basis: 50%; }

.gs-ref {
  display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px; max-width: 128px;
  border: 1px solid var(--gs-border-strong); border-radius: var(--gs-radius-sm);
  font: 400 11px/1 var(--gs-mono); color: var(--gs-text-2); white-space: nowrap;
}
.gs-ref > span { overflow: hidden; text-overflow: ellipsis; }
.gs-ref--head { background: var(--gs-active); color: var(--gs-text); }
.gs-ref .gs-icon { color: var(--gs-text-3); }

.gs-node { position: absolute; overflow: visible; cursor: pointer; }
.gs-node-wt { animation: gs-pulse 2s ease-in-out infinite; }

/* \u2500\u2500 Inspector drawer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.gs-drawer {
  position: relative; flex: 0 0 320px; min-height: 0; min-width: 0;
  background: var(--gs-surface); border-left: 1px solid var(--gs-border);
}
.gs-drawer-inner { display: flex; flex-direction: column; height: 100%; }
.gs-resize {
  position: absolute; inset: 0 auto 0 -4px; width: 7px; cursor: col-resize;
  touch-action: none; z-index: 2;
}
.gs-resize::before { content: ""; position: absolute; inset: calc(50% - 16px) 2px; background: var(--gs-border-strong); border-radius: 2px; }
.gs-bottom .gs-resize::before { inset: 2px calc(50% - 16px); }
.gs-resize::after { content: ""; position: absolute; inset: 0 2px; }
.gs-resize:is(:hover, :active, :focus-visible)::after { background: var(--gs-accent); }
.gs-bottom { flex-direction: column; }
.gs-bottom .gs-drawer { border-left: none; border-top: 1px solid var(--gs-border); }
.gs-bottom .gs-resize { inset: -4px 0 auto; width: auto; height: 7px; cursor: row-resize; }
.gs-bottom .gs-resize::after { inset: 2px 0; }
.gs-bottom .gs-drawer-head { height: 36px; }
.gs-bottom .gs-drawer-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); align-content: start; }
.gs-bottom .gs-hr { display: none; }
.gs-drawer-head {
  display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
  height: 48px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--gs-border);
}
.gs-drawer-title { font-size: 12px; font-weight: 600; color: var(--gs-text-2); }
.gs-drawer-body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 16px; }
.gs-d-subject { margin: 0; font-size: 14px; font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
.gs-kv { display: grid; grid-template-columns: 64px 1fr; gap: 8px 12px; margin: 0; font-size: 12px; }
.gs-kv dt { color: var(--gs-text-3); }
.gs-kv dd { margin: 0; min-width: 0; color: var(--gs-text); overflow-wrap: anywhere; }
.gs-sha { display: flex; align-items: flex-start; gap: 4px; }
.gs-sha code { flex: 1; font: 400 12px/16px var(--gs-mono); word-break: break-all; }
.gs-label { margin: 0 0 8px; font-size: 12px; font-weight: 500; color: var(--gs-text-3); }
.gs-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr)); gap: 8px; }
.gs-span-2 { grid-column: 1 / -1; }
.gs-list { display: flex; flex-direction: column; gap: 4px; }
.gs-hr { height: 1px; margin: 0; border: 0; background: var(--gs-border); }

/* \u2500\u2500 Empty, loading and no-match states \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.gs-empty {
  position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column;
  align-items: center; justify-content: center; padding: 32px; text-align: center; background: var(--gs-bg);
}
.gs-empty-icon {
  display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; margin-bottom: 16px;
  border: 1px solid var(--gs-border-strong); border-radius: 8px; color: var(--gs-text-3);
}
.gs-empty h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
.gs-empty p { margin: 0 0 24px; max-width: 360px; font-size: 13px; line-height: 20px; color: var(--gs-text-2); }
.gs-empty-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 240px; }
.gs-empty-actions .gs-btn { height: 32px; font-size: 13px; }

.gs-skel { display: flex; flex-direction: column; justify-content: center; gap: 8px; height: 40px; padding: 0 12px; }
.gs-skel i { display: block; height: 8px; border-radius: 4px; background: var(--gs-active); animation: gs-pulse 1.4s ease-in-out infinite; }
.gs-skel i:last-child { height: 6px; opacity: .7; }
.gs-nomatch { padding: 48px 16px; text-align: center; color: var(--gs-text-2); font-size: 13px; }
.gs-nomatch strong { display: block; margin-bottom: 4px; color: var(--gs-text); font-weight: 600; }
.gs-nomatch .gs-btn { margin-top: 16px; }

@keyframes gs-spin { to { transform: rotate(360deg); } }
@keyframes gs-pulse { 50% { opacity: .45; } }

/* Narrow editors: collapse labelled actions to icon buttons. */
@container gs (max-width: 560px) {
  .gs-btn--act { width: 28px; padding: 0; }
  .gs-btn--act .gs-btn-label { display: none; }
  .gs-branch-name { max-width: 140px; }
  .gs-header { gap: 4px; padding-inline: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;var I=null;try{typeof acquireVsCodeApi=="function"&&(I=acquireVsCodeApi())}catch{I=null}function w(e){t.isDemoMode||I?.postMessage({...e,repo:t.selector.value})}function Lt(){t.bindRowEvents=se,t.postToHost=w,t.syncControls=rt,Kt(),wt(I?.getState(),e=>I?.setState(e)),Yt(),w({command:"ready"})}var Jt=[{id:"fetch",label:"Fetch",title:"Fetch from remote",glyph:"fetch"},{id:"pull",label:"Pull",title:"Pull from remote",glyph:"pull"},{id:"push",label:"Push",title:"Push to remote",glyph:"push"}];function Kt(){let e=document.createElement("style");e.id="gs-styles",e.textContent=kt,document.head.appendChild(e);let n=Jt.map(r=>`<button class="gs-btn gs-btn--act" data-remote="${r.id}" title="${r.title}" aria-label="${r.title}"><span class="gs-btn-ico">${u(r.glyph)}</span><span class="gs-btn-label">${r.label}</span></button>`).join(""),o=document.createElement("div");o.className="gs-root",o.innerHTML=`
    <header class="gs-header">
      <select id="repos" class="gs-select" title="Repository" aria-label="Repository" hidden></select>
      <span class="gs-branch">${u("branch")}<span id="hud-branch" class="gs-branch-name">Loading\u2026</span></span>
      <span id="hud-status" class="gs-meta"></span>
      <span id="demo-tag" class="gs-tag" hidden>Sample data</span>
      <button id="exit-demo-btn" class="gs-btn gs-btn--outline" hidden>Exit sample</button>
      <span class="gs-spacer"></span>
      <div class="gs-group">${n}</div>
      <span class="gs-sep"></span>
      <div class="gs-group">
        <button id="sound-btn" class="gs-btn gs-btn--icon" title="Mute chimes" aria-label="Mute chimes">${u("volumeOn")}</button>
        <button id="toggle-details" class="gs-btn gs-btn--icon" aria-controls="inspector-drawer" hidden>${u("panel")}</button>
        <button id="refresh-btn" class="gs-btn gs-btn--icon" title="Refresh history" aria-label="Refresh history">${u("refresh")}</button>
      </div>
    </header>

    <div class="gs-filterbar">
      <div class="gs-field">
        ${u("search")}
        <input id="search-input" class="gs-input" type="text" spellcheck="false" autocomplete="off"
          placeholder="Filter by message, author, SHA or ref" aria-label="Filter commits">
        <button id="clear-search" class="gs-btn gs-btn--sm" title="Clear filter" aria-label="Clear filter" hidden>${u("x")}</button>
      </div>
      <button id="express-toggle" class="gs-btn gs-btn--outline gs-btn--act" aria-pressed="false"
        title="Show only merges, branch tips and stashes">
        <span class="gs-btn-ico">${u("filter")}</span><span class="gs-btn-label">Milestones</span>
      </button>
      <span id="count" class="gs-meta" aria-live="polite"></span>
    </div>

    <div id="warning-banner" class="gs-banner gs-banner--warn" role="status" hidden></div>
    <div id="journey-panel" class="gs-banner" role="status" hidden>
      ${u("route")}
      <span id="journey-info" class="gs-banner-text"></span>
      <button id="clear-journey" class="gs-btn">Clear route</button>
    </div>

    <div class="gs-main">
      <div id="viewport" class="gs-viewport" aria-busy="false">
        <div id="scroll-spacer" style="position:absolute;top:0;left:0;width:1px"></div>
        <svg id="svg-tracks" style="position:absolute;top:0;left:0;pointer-events:none" aria-hidden="true"></svg>
        <div id="station-layer" style="position:absolute;top:0;left:0"></div>
        <div id="meta-list" role="listbox" aria-label="Commit history" style="position:absolute;top:0"></div>
        <button id="load-more" class="gs-btn gs-btn--outline" style="position:absolute;left:12px" hidden>Load more commits</button>
        <div id="empty-state-container" class="gs-empty" hidden></div>
      </div>
      <aside id="inspector-drawer" class="gs-drawer" aria-label="Commit details" hidden>
        <div id="drawer-resize" class="gs-resize" role="separator" tabindex="0" aria-label="Resize commit details" aria-controls="inspector-content"></div>
        <div class="gs-drawer-inner">
          <div class="gs-drawer-head">
            <span class="gs-drawer-title">Commit details</span>
            <span class="gs-spacer"></span>
            <button id="collapse-details" class="gs-btn gs-btn--sm" title="Collapse details" aria-label="Collapse commit details">${u("collapse")}</button>
            <button id="close-inspector" class="gs-btn gs-btn--sm" title="Close" aria-label="Close commit details">${u("x")}</button>
          </div>
          <div id="inspector-content" class="gs-drawer-body"></div>
        </div>
      </aside>
    </div>`;let s=r=>o.querySelector("#"+r);t.selector=s("repos"),t.hudBranch=s("hud-branch"),t.hudStatus=s("hud-status"),t.demoTag=s("demo-tag"),t.exitDemoBtn=s("exit-demo-btn"),t.soundBtn=s("sound-btn"),t.searchInput=s("search-input"),t.clearFilterBtn=s("clear-search"),t.expressBtn=s("express-toggle"),t.countEl=s("count"),t.warningBanner=s("warning-banner"),t.journeyPanel=s("journey-panel"),t.journeyInfo=s("journey-info"),t.viewport=s("viewport"),t.scrollSpacer=s("scroll-spacer"),t.svgTrackLayer=o.querySelector("#svg-tracks"),t.stationLayer=s("station-layer"),t.metaList=s("meta-list"),t.moreButton=s("load-more"),t.emptyStateContainer=s("empty-state-container"),t.inspectorDrawer=s("inspector-drawer"),t.inspectorContent=s("inspector-content"),t.actionButtons=Array.from(o.querySelectorAll("[data-remote]")),t.selector.onchange=()=>w({command:"selectRepo",path:t.selector.value}),t.exitDemoBtn.addEventListener("click",Mt),s("refresh-btn").addEventListener("click",()=>{t.isDemoMode?Mt():w({command:"refresh"})}),t.soundBtn.addEventListener("click",()=>{let r=dt();t.soundBtn.innerHTML=u(r?"volumeOn":"volumeOff");let i=r?"Mute chimes":"Unmute chimes";t.soundBtn.title=i,t.soundBtn.setAttribute("aria-label",i),r&&k()});for(let r of t.actionButtons)r.addEventListener("click",()=>{t.isDemoMode||!t.selector.value||(r.classList.add("is-loading"),setTimeout(()=>r.classList.remove("is-loading"),15e3),w({command:r.dataset.remote}))});t.searchInput.addEventListener("input",ne),t.clearFilterBtn.addEventListener("click",()=>{t.searchInput.value="",t.searchInput.dispatchEvent(new Event("input")),t.searchInput.focus()}),t.expressBtn.addEventListener("click",()=>{t.viewport.scrollTop=0,t.showExpressOnly=!t.showExpressOnly,t.expressBtn.setAttribute("aria-pressed",String(t.showExpressOnly)),E(),x()}),s("clear-journey").addEventListener("click",st),t.viewport.addEventListener("scroll",mt,{passive:!0}),t.metaList.addEventListener("click",r=>{r.target.closest('[data-action="clear-filter"]')&&(t.searchQuery=t.searchInput.value="",t.clearFilterBtn.hidden=!0,t.showExpressOnly=!1,t.expressBtn.setAttribute("aria-pressed","false"),E(),x())}),t.moreButton.addEventListener("click",()=>{t.moreButton.classList.add("is-loading"),t.moreButton.disabled=!0,w({command:"loadMore"})}),s("close-inspector").addEventListener("click",nt);let a=document.getElementById("app");a?(a.innerHTML="",a.appendChild(o)):document.body.appendChild(o)}function rt(){let e=t.isDemoMode||t.currentEmptyState!==null;for(let n of t.actionButtons)n.disabled=e}function Mt(){t.isDemoMode=!1,t.demoTag.hidden=!0,t.exitDemoBtn.hidden=!0,rt(),w({command:"refresh"})}function Yt(){window.addEventListener("message",Qt),document.addEventListener("keydown",re),new ResizeObserver(()=>{t.graphData&&!t.currentEmptyState&&x()}).observe(t.viewport),window.addEventListener("error",e=>{w({command:"error",message:e.message,filename:e.filename,lineno:e.lineno})})}function Qt(e){let n=e.data;if(!(!n||typeof n!="object"))switch(n.command){case"loadGraph":{if(t.isDemoMode)return;t.hasMore=!!n.hasMore,t.moreButton.disabled=!1,t.moreButton.classList.remove("is-loading"),t.moreButton.hidden=!t.hasMore,t.viewport.setAttribute("aria-busy","false");for(let o of t.actionButtons)o.classList.remove("is-loading");t.selector.value!==(n.activeRepoPath??"")&&(t.viewport.scrollTop=0,t.searchInput.value=t.searchQuery="",t.clearFilterBtn.hidden=!0),t.selectedHash=null,D(!1),t.journeyPanel.hidden=!0,t.selector.replaceChildren(...(n.repos??[]).map(o=>{let s=new Option(o.split(/[\\/]/).filter(Boolean).pop()??o,o);return s.title=o,s})),t.selector.value=n.activeRepoPath??"",t.selector.hidden=t.selector.length<2,t.layout=n.layout??v,Zt(n.data,n.isDegraded,n.warning,n.headBranch,n.aheadBehind,n.emptyState);break}case"updateHUD":Et(n.headBranch,n.aheadBehind);break;case"loading":if(t.isDemoMode)return;ee();break;case"startJourney":typeof n.hash=="string"&&(t.journeySource=n.hash,t.journeyPanel.hidden=!1,C(`Route start <span class="gs-mono">${m(n.hash.slice(0,7))}</span>. Alt-click another commit to set the destination.`));break}}function Xt(e){t.warningBanner.hidden=!e,t.warningBanner.innerHTML=e?`${u("alert")}<span class="gs-banner-text">${m(e)}</span>`:""}function Zt(e,n,o,s,a,r){if(!t.isDemoMode){if(t.currentEmptyState=r??(e.commits.length===0?"no-repo":null),t.graphData=e,t.allCommits=e.commits,t.selectedHash=null,t.journeySource=null,t.journeyTarget=null,t.journeyHashes=new Set,rt(),s?Et(s,a??""):t.currentEmptyState&&(t.hudBranch.textContent="No repository",t.hudStatus.textContent=""),Xt(o&&!t.currentEmptyState?o:void 0),t.currentEmptyState){t.countEl.hidden=!0,vt(t.currentEmptyState,o);return}F(),E(),x()}}function te(e){let n=/↑(\d+)/.exec(e)?.[1],o=/↓(\d+)/.exec(e)?.[1],s=[];return n&&s.push(`${n} ahead`),o&&s.push(`${o} behind`),s.length?s.join(" \xB7 "):e}function Et(e,n){t.hudBranch.textContent=e,t.hudStatus.textContent=te(n)}function ee(){F(),t.viewport.setAttribute("aria-busy","true"),t.metaList.style.left="0",t.metaList.style.width="100%",t.metaList.innerHTML=gt(),t.svgTrackLayer.innerHTML="",t.stationLayer.innerHTML="",t.countEl.hidden=!1,t.countEl.textContent="Loading\u2026"}function ne(e){t.viewport.scrollTop=0,t.searchQuery=e.target.value,t.clearFilterBtn.hidden=t.searchQuery.length===0,E(),x()}function se(){for(let e of t.stationLayer.querySelectorAll("svg[data-hash]"))e.addEventListener("click",ot),e.addEventListener("contextmenu",Ht);for(let e of t.metaList.querySelectorAll(".gs-row"))e.addEventListener("click",ot),e.addEventListener("dblclick",oe),e.addEventListener("contextmenu",Ht),e.addEventListener("keydown",n=>{let o=n.key;(o==="Enter"||o===" ")&&(n.preventDefault(),ot(n),Ct())})}function Ct(){t.selectedHash&&t.metaList.querySelector(`[data-hash="${t.selectedHash}"]`)?.focus({preventScroll:!0})}function ot(e){e.stopPropagation();let n=e.currentTarget.dataset.hash;if(!n)return;let o=t.allCommits.find(s=>s.hash===n);if(o){if(n==="WORKING_TREE"){w({command:"diff",hash:n});return}if(e.altKey){t.journeySource?t.journeyTarget||(t.journeyTarget=n,Tt()):(t.journeySource=n,t.journeyPanel.hidden=!1,C(`Route start <span class="gs-mono">${m(o.shortHash)}</span>. Alt-click another commit to set the destination.`),k());return}k(),t.selectedHash=n,et(o),x(),t.metaList.querySelector(".is-selected")?.scrollIntoView({block:"nearest"})}}function oe(e){e.stopPropagation();let n=e.currentTarget.dataset.hash;if(!n)return;let o=t.allCommits.find(s=>s.hash===n);!o||!o.parentHashes.length||(H(),w({command:"diff",hash:o.hash,parentHash:o.parentHashes[0]}))}function Ht(e){e.preventDefault();let n=e.currentTarget.dataset.hash;n&&(k(),w({command:"contextMenu",hash:n}))}function re(e){if(e.key==="Escape"){nt(),st();return}if(!t.selectedHash||!t.filteredCommits.length||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;let n=t.filteredCommits.findIndex(a=>a.hash===t.selectedHash);if(n===-1)return;let o=e.key==="ArrowDown"?1:e.key==="ArrowUp"?-1:0,s=t.filteredCommits[n+o];!o||!s||(t.selectedHash=s.hash,et(s),x(),ae(n+o),k(),Ct(),e.preventDefault())}function ae(e){let n=ht(e)-t.viewport.clientHeight/2;t.viewport.scrollTo({top:Math.max(0,n),behavior:"smooth"})}typeof window<"u"&&typeof document<"u"&&(document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Lt):Lt());})();
//# sourceMappingURL=webview.js.map
