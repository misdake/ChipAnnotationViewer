"use strict";(self.webpackChunkchip_annotation_viewer=self.webpackChunkchip_annotation_viewer||[]).push([[590],{5425(t,e,i){i.r(e),i.d(e,{ExportDialogElement:()=>C});var s=i(7349),o=i(7500);class n{constructor(t,e,i){this.worker=t,this.signal=e,this.write=i,this.pending=null,this.error=null,this.writes=Promise.resolve(),this.chunks=[],this.bytesWritten=0,this.cancel=()=>this.fail(new DOMException("Export aborted","AbortError")),t.onmessage=t=>this.receive(t.data),t.onerror=t=>this.fail(new Error(t.message||"Encoder failed")),t.onmessageerror=()=>this.fail(new Error("Invalid encoder message")),null==e||e.addEventListener("abort",this.cancel),(null==e?void 0:e.aborted)&&this.cancel()}fail(t){var e;this.error||(this.error=t,null===(e=this.pending)||void 0===e||e.reject(t),this.pending=null)}receive(t){if(this.error)return;if("error"===t.type)return this.fail(new Error(t.message||"Encoder failed"));if("chunk"===t.type&&t.buffer){const e=t.buffer;return this.bytesWritten+=e.byteLength,void(this.write?this.writes=this.writes.then(async()=>{this.error||await this.write(new Uint8Array(e))}).catch(t=>this.fail(t)):this.chunks.push(e))}const e=this.pending;e&&e.reply===t.type&&this.writes.then(()=>{this.pending===e&&(this.pending=null,e.resolve())})}send(t,e,i=[]){return this.error?Promise.reject(this.error):this.pending?Promise.reject(new Error("Encoder busy")):new Promise((s,o)=>{this.pending={reply:e,resolve:s,reject:o},this.worker.postMessage(t,i)})}blob(t){return new Blob(this.chunks,{type:t})}dispose(){var t;null===(t=this.signal)||void 0===t||t.removeEventListener("abort",this.cancel),this.cancel(),this.worker.terminate()}}var r=i(7318),a=i(1801),l=i(5930),c=i(3077),h=i(3042),d=i(4123),p=i(6364),g=i(4348),u=i(1499),m=i(4447);class f{constructor(){this.stripsBySrc=new Map}recordUsage(t,e,i){const s=Math.max(0,Math.floor(e)),o=Math.max(s,Math.floor(i));let n=this.stripsBySrc.get(t);if(n){for(let t=s;t<=o;t++)n.indexOf(t)<0&&n.push(t);n.sort((t,e)=>t-e)}else{n=[];for(let t=s;t<=o;t++)n.push(t);this.stripsBySrc.set(t,n)}}get totalTiles(){return this.stripsBySrc.size}isNeededInStrip(t,e){const i=this.stripsBySrc.get(t);return!!i&&i.indexOf(e)>=0}getNextStripAfter(t,e){const i=this.stripsBySrc.get(t);if(!i||0===i.length)return 1/0;for(let t=0;t<i.length;t++)if(i[t]>e)return i[t];return 1/0}}class v{constructor(t){this.owned=new Map,this.inFlight=new Map,this.ownedBytes=0,this.disposed=!1,this.drawing=new Set,this.schedule=t.schedule,this.maxBytes=Math.max(0,t.maxBytes),this.getBorrowed=t.getBorrowed,this.fetchTile=t.fetchTile}get currentOwnedBytes(){return this.ownedBytes}get ownedCount(){return this.owned.size}async acquire(t,e,i){if(this.disposed||(null==i?void 0:i.aborted))throw new DOMException("Export aborted","AbortError");const s=this.getBorrowed?this.getBorrowed(t):null;if(s)return{resource:s,borrowed:!0};if(this.drawing.add(t),this.owned.has(t)){const e=this.owned.get(t);return e.resource?{resource:e.resource,borrowed:!1}:null}let o=this.inFlight.get(t);o||(o=this.fetchTile(t,i).then(s=>{var o;if(this.inFlight.delete(t),this.disposed||(null==i?void 0:i.aborted))throw null===(o=null==s?void 0:s.close)||void 0===o||o.call(s),new DOMException("Export aborted","AbortError");return this.storeOwned(t,null!=s?s:null,e),null!=s?s:null}).catch(e=>{throw this.inFlight.delete(t),e}),this.inFlight.set(t,o));const n=await o;if(this.disposed||(null==i?void 0:i.aborted))throw new DOMException("Export aborted","AbortError");return n?{resource:n,borrowed:!1}:null}storeOwned(t,e,i){if(this.owned.has(t))return;const s=e?Math.max(1,Math.round(e.width||1))*Math.max(1,Math.round(e.height||1))*4:0;this.owned.set(t,{resource:e,weightBytes:s}),this.ownedBytes+=s,this.evictOverBudget(i)}releaseBatch(t){this.drawing.clear(),this.evictOverBudget(t)}evictOverBudget(t){if(!(this.ownedBytes<=this.maxBytes))for(;this.ownedBytes>this.maxBytes;){let e=null,i=-1;for(const[s,o]of this.owned){if(this.drawing.has(s)||o.weightBytes<=0)continue;const n=this.schedule.getNextStripAfter(s,t);if(n>i&&(i=n,e=s,n===1/0))break}if(!e)break;this.evictEntry(e)}}evictEntry(t){const e=this.owned.get(t);if(e&&(this.owned.delete(t),this.ownedBytes=Math.max(0,this.ownedBytes-e.weightBytes),e.resource&&"function"==typeof e.resource.close))try{e.resource.close()}catch{}}releaseAfterStrip(t){this.drawing.clear();const e=[];for(const i of this.owned.keys())this.schedule.getNextStripAfter(i,t)===1/0&&e.push(i);for(const t of e)this.evictEntry(t)}dispose(){this.disposed=!0,this.drawing.clear();for(const t of this.owned.values())if(t.resource&&"function"==typeof t.resource.close)try{t.resource.close()}catch{}this.owned.clear(),this.inFlight.clear(),this.ownedBytes=0}}async function y(t,e){if(null==e?void 0:e.aborted)throw new DOMException("Export aborted","AbortError");if("function"==typeof fetch&&"function"==typeof createImageBitmap)try{const i=await fetch(t,{mode:"cors",signal:e});if(!i.ok)return null;const s=await i.blob();if(null==e?void 0:e.aborted)throw new DOMException("Export aborted","AbortError");const o=await createImageBitmap(s);if(null==e?void 0:e.aborted)throw o.close(),new DOMException("Export aborted","AbortError");return{image:o,width:o.width,height:o.height,close:()=>o.close()}}catch(t){if(t instanceof DOMException&&"AbortError"===t.name)throw t}return function(t,e){return(null==e?void 0:e.aborted)?Promise.reject(new DOMException("Export aborted","AbortError")):new Promise((i,s)=>{const o=new Image;o.crossOrigin="anonymous",o.decoding="async";let n=!1;const r=()=>{n||(n=!0,a(),o.src="",s(new DOMException("Export aborted","AbortError")))},a=()=>{o.onload=null,o.onerror=null,e&&e.removeEventListener("abort",r)};e&&e.addEventListener("abort",r,{once:!0}),o.onload=()=>{if(n)return;const t=()=>{n||(n=!0,a(),i({image:o,width:o.naturalWidth||o.width,height:o.naturalHeight||o.height}))};"function"==typeof o.decode?o.decode().then(t,()=>{n||(n=!0,a(),i(null))}):t()},o.onerror=()=>{n||(n=!0,a(),i(null))},o.src=t})}(t,e)}async function x(t,e,i,s){if(0===t.length)return;let o=0;const n=Math.min(Math.max(1,e),t.length),r=Array.from({length:n},async()=>{for(;o<t.length;){if(null==s?void 0:s.aborted)throw new DOMException("Export aborted","AbortError");const e=t[o++];await i(e)}});await Promise.all(r)}function b(t,e,i,s,o,n,r,a,l,c,h,d){if(!(l<=0||c<=0||o<=0||n<=0)){if(t.save(),d)switch(h){case 1:t.translate(r+l,a+c),t.rotate(Math.PI/2),t.scale(-1,1),t.drawImage(e,i,s,o,n,0,0,c,l);break;case 2:t.translate(r,a+c),t.rotate(Math.PI),t.scale(-1,1),t.drawImage(e,i,s,o,n,0,0,l,c);break;case 3:t.translate(r,a),t.rotate(-Math.PI/2),t.scale(-1,1),t.drawImage(e,i,s,o,n,0,0,c,l);break;default:t.translate(r+l,a),t.scale(-1,1),t.drawImage(e,i,s,o,n,0,0,l,c)}else switch(h){case 1:t.translate(r+l,a),t.rotate(Math.PI/2),t.drawImage(e,i,s,o,n,0,0,c,l);break;case 2:t.translate(r+l,a+c),t.rotate(Math.PI),t.drawImage(e,i,s,o,n,0,0,l,c);break;case 3:t.translate(r,a+c),t.rotate(-Math.PI/2),t.drawImage(e,i,s,o,n,0,0,c,l);break;default:t.drawImage(e,i,s,o,n,r,a,l,c)}t.restore()}}function w(t,e,i,s,o,n,r,a){if(!r||!n.enabled||n.layer!==a)return;const l=e.getScale(),c=e.toScreen(0,0),h=e.toLocal(0,0),d=e.toLocal(i,s),p=Math.min(h.x,d.x),g=Math.max(h.x,d.x),u=Math.min(h.y,d.y),m=Math.max(h.y,d.y);if(![p,g,u,m].every(Number.isFinite))return;const f=Math.floor(p/r.majorStepMm),v=Math.ceil(g/r.majorStepMm),y=Math.floor(u/r.majorStepMm),x=Math.ceil(m/r.majorStepMm),b=Math.max(256,Math.ceil(Math.max(i,s)/16));if(v-f>b||x-y>b)return;const w=Math.max(.05,Math.min(1,n.opacity)),M=w*r.majorAlphaFactor,S=w*r.minorAlphaFactor,$=Math.max(1,Math.round(o)),k=Math.max(1,Math.round(.6*o)),P=(t,e)=>{const i=Math.round(t);return 1&~e?i:i+.5},E=null!==r.minorStepMm&&S>.005;let C=0,B=-1,D=0,T=-1;E&&null!==r.minorStepMm&&(C=Math.floor(p/r.minorStepMm),B=Math.ceil(g/r.minorStepMm),D=Math.floor(u/r.minorStepMm),T=Math.ceil(m/r.minorStepMm));const A=Math.max(512,Math.ceil(Math.max(i,s)/4)),j=E&&B-C<=A&&T-D<=A;if(t.save(),"solid"===n.style||"dashed"===n.style){const e=Math.max(8,Math.round(12*o)),a=Math.max(6,Math.round(8*o));if(j&&null!==r.minorStepMm){if(t.strokeStyle=n.color,t.globalAlpha=S,t.lineWidth=k,"dashed"===n.style){const e=.6*a;t.setLineDash([e,a-e]),t.lineDashOffset=-c.y}t.beginPath();for(let e=C;e<=B;e++){if(e%r.subdivisions===0)continue;const i=P(c.x+e*r.minorStepMm*l,k);t.moveTo(i,0),t.lineTo(i,s)}t.stroke(),"dashed"===n.style&&(t.lineDashOffset=-c.x),t.beginPath();for(let e=D;e<=T;e++){if(e%r.subdivisions===0)continue;const s=P(c.y+e*r.minorStepMm*l,k);t.moveTo(0,s),t.lineTo(i,s)}t.stroke()}if(t.strokeStyle=n.color,t.globalAlpha=M,t.lineWidth=$,"dashed"===n.style){const i=.6*e;t.setLineDash([i,e-i]),t.lineDashOffset=-c.y}t.beginPath();for(let e=f;e<=v;e++){const i=P(c.x+e*r.majorStepMm*l,$);t.moveTo(i,0),t.lineTo(i,s)}t.stroke(),"dashed"===n.style&&(t.lineDashOffset=-c.x),t.beginPath();for(let e=y;e<=x;e++){const s=P(c.y+e*r.majorStepMm*l,$);t.moveTo(0,s),t.lineTo(i,s)}t.stroke()}else{t.fillStyle=n.color;const e=j?(B-C+1)*(T-D+1):0,a=Math.max(3500,Math.ceil(i*s/64));if(j&&null!==r.minorStepMm&&e<=a){t.globalAlpha=S;const e=.5*k;for(let i=C;i<=B;i++){const s=i%r.subdivisions===0,o=P(c.x+i*r.minorStepMm*l,k);for(let i=D;i<=T;i++){if(s&&i%r.subdivisions===0)continue;const n=P(c.y+i*r.minorStepMm*l,k);t.fillRect(o-e,n-e,k,k)}}}t.globalAlpha=M;const h=Math.max(2,Math.round(2.5*o)),d=.5*$;for(let e=f;e<=v;e++){const i=P(c.x+e*r.majorStepMm*l,$);for(let e=y;e<=x;e++){const s=P(c.y+e*r.majorStepMm*l,$);t.fillRect(i-h,s-d,2*h,$),t.fillRect(i-d,s-h,$,2*h)}}}t.restore()}function M(t,e,i,s,o,n,r,a,l){const c=Math.round(12*r),h=Math.round(7*r),d=Math.round(5*r),p=Math.round(11*r),g=Math.round(3*r),u=Math.round(7*r),m=Math.max(1.5,Math.round(2*r)),f=Math.max(12,Math.round(l));t.save(),t.font=`600 ${p}px Arial, sans-serif`;const v=Math.ceil(t.measureText(a).width),y=Math.max(f,v)+2*h,x=2*d+p+g+u,b=c,w=e-c-x;if(b<0||w<0||b+y<i||b>i+o||w+x<s||w>s+n)return void t.restore();t.translate(-i,-s);const M=Math.round(8*r);t.fillStyle="rgba(15, 23, 42, 0.84)",t.strokeStyle="rgba(148, 163, 184, 0.42)",t.lineWidth=Math.max(1,Math.round(r)),t.beginPath(),t.roundRect(b,w,y,x,M),t.fill(),t.stroke(),t.fillStyle="#f1f5f9",t.textAlign="center",t.textBaseline="top",t.fillText(a,b+y/2,w+d);const S=b+(y-f)/2,$=w+x-d,k=$-u;t.fillStyle="#e2e8f0",t.fillRect(S,k,m,u),t.fillRect(S+f-m,k,m,u),t.fillRect(S,$-m,f,m),t.restore()}function S(t,e,i){if(0===e.length)return;const s=i.toScreen(e[0].x,e[0].y);t.moveTo(s.x,s.y);for(let s=1;s<e.length;s++){const o=i.toScreen(e[s].x,e[s].y);t.lineTo(o.x,o.y)}t.closePath()}var $=i(1730),k=i(8275),P=(i(1780),function(t,e,i,s){var o,n=arguments.length,r=n<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)r=Reflect.decorate(t,e,i,s);else for(var a=t.length-1;a>=0;a--)(o=t[a])&&(r=(n<3?o(r):n>3?o(e,i,r):o(e,i))||r);return n>3&&r&&Object.defineProperty(e,i,r),r});function E(t){return""+Math.round(100*t)/100}let C=class extends s.WF{constructor(){super(...arguments),this.exportTitle="",this.open=!1,this.densityUnit="mm",this.pxPerMm=100,this.densityInputDraft="100",this.format="jpeg",this.jpegQuality=92,this.pngTransparent=!1,this.includeAnnotations=!0,this.includeGrid=!1,this.includeScaleBar=!0,this.exporting=!1,this.progress=null,this.errorMessage="",this.abortController=null,this.onWindowKeyDown=t=>{this.open&&!this.exporting&&"Escape"===t.key&&(t.preventDefault(),this.closeDialog())}}connectedCallback(){super.connectedCallback(),window.addEventListener("keydown",this.onWindowKeyDown)}disconnectedCallback(){window.removeEventListener("keydown",this.onWindowKeyDown),this.abortController&&(this.abortController.abort(),this.abortController=null),super.disconnectedCallback()}updated(t){super.updated(t),t.has("open")&&this.open&&this.initializeFromCanvas()}getSingleChipMmPerPixel(){if(!this.canvas)return 0;const t=this.canvas.getNodes();return"single-chip"!==(0,h.Ng)(t).mode||1!==t.length?0:t[0].chipScale.mmPerPixel*t[0].transform.scale}initializeFromCanvas(){if(!this.canvas)return;const t=this.canvas.getExportRect(),e=this.canvas.getNodes(),i=this.canvas.getViewSettings(),s=(0,h.Ng)(e),n=this.getSingleChipMmPerPixel(),r=e.some(t=>Math.abs(t.transform.scale-1)>$.XI);this.densityUnit=n>0?"ratio":"mm";const a=(0,o.qb)(e,t);this.pxPerMm=a,this.densityInputDraft=(0,o.vM)(a,this.densityUnit,n),this.includeAnnotations=!0,this.includeGrid=!!i.grid.enabled,this.includeScaleBar=!!i.scaleBar.enabled&&s.hasPhysicalScale()&&!r,this.errorMessage="",this.progress=null,this.exporting=!1}closeDialog(){var t;this.exporting||null===(t=this.onClose)||void 0===t||t.call(this)}setDensityUnit(t){if(this.densityUnit===t||this.exporting)return;const e=this.getSingleChipMmPerPixel();("ratio"!==t||e>0)&&(this.densityUnit=t,this.densityInputDraft=(0,o.vM)(this.pxPerMm,t,e))}applyPxPerMm(t){!Number.isFinite(t)||t<=0||(this.pxPerMm=t,this.densityInputDraft=(0,o.vM)(t,this.densityUnit,this.getSingleChipMmPerPixel()),this.errorMessage="")}onDensityInput(t){this.densityInputDraft=t;const e=Number(t);if(Number.isFinite(e)&&!(e<=0)){if("ratio"===this.densityUnit){const t=this.getSingleChipMmPerPixel();t>0&&(this.pxPerMm=(0,o.mQ)(t,e))}else this.pxPerMm="in"===this.densityUnit?(0,o.ad)(e):e;this.errorMessage=""}}onDensityBlur(){this.densityInputDraft=(0,o.vM)(this.pxPerMm,this.densityUnit,this.getSingleChipMmPerPixel())}cancelRunningExport(){this.abortController&&this.abortController.abort()}async startExport(){var t,e,s,$,P;if(!this.canvas||this.exporting)return;const E=this.canvas.getExportRect();if(!E)return;const C=(0,o.VO)(E,this.pxPerMm);if(C.width<1||C.height<1||C.width>o.zC||C.height>o.zC)return;const B=this.canvas.getNodes(),D=(null===(e=null===(t=this.canvas.getActiveNode())||void 0===t?void 0:t.chip)||void 0===e?void 0:e.listname)||(null===($=null===(s=this.canvas.getActiveNode())||void 0===s?void 0:s.chip)||void 0===$?void 0:$.name)||"",T=(this.exportTitle||D||"chip-export").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,"_")||"chip-export",A="png"===this.format?"png":"jpg",j=`${T}_${C.width}x${C.height}.${A}`;this.abortController=new AbortController,this.exporting=!0,this.errorMessage="",this.progress={phase:"picking",downloadedTiles:0,totalTiles:0,completedStrips:0,totalStrips:1,message:"Preparing export..."};try{const t=await async function(t){var e,s,$,k;const P=(0,o.VO)(t.rect,t.pxPerMm);(0,o.cd)(P.width,P.height);const E=P.width,C=P.height,B=t.pxPerMm,D=(0,o.eQ)(E,C),{maxTileWidth:T,stripHeight:A}=(0,o.O8)(E,C),j=(0,o.Ty)(E,C,T,A),L=t.signal,R=new c.r1;R.set(B,-t.rect.x1*B,-t.rect.y1*B,E,C,0,!1);const O=new Map(t.nodes.map(t=>[t,t.getMaskGeometry()])),I=(t,e,i,s,o,n)=>{const r=new c.r1,a=new c.r1;t.composeProjections(e,i,s,r,a);const{polygons:h,bounds:p}=O.get(t),u=h.length>0;if(!p)return null;const m=t.transform.localAABBToWorld(p);if(!e.localAABBInScreen(m))return null;const f=(0,d.GH)(a,t.chip.width,t.chip.height);if(f.width<=0||f.height<=0)return null;const v=(0,c.ob)(a.getZoom(),t.chip.maxLevel),y=t.chip.levels[v];if(!y||y.xMax<=0||y.yMax<=0)return null;const x=t.chip.tileSize*Math.pow(2,v),b=t.chip.baseUrl?t.chip.baseUrl.replace(/\/+$/,""):"";(0,d.tU)(a,y.xMax,x,!0,o),(0,d.tU)(a,y.yMax,x,!1,n);const w=[],M=x*t.chipScale.mmPerPixel,S=a.toLocal(-1,-1),$=a.toLocal(i+1,s+1),k=(0,l.n$)(new g.F(S.x,S.y,$.x,$.y),x,y.xMax,y.yMax);if(!k)return null;for(let e=k.iMin;e<=k.iMax;e++)for(let r=k.jMin;r<=k.jMax;r++){if(u){const i=new g.F(e*M,r*M,Math.min(t.chipScale.widthMm,(e+1)*M),Math.min(t.chipScale.heightMm,(r+1)*M));if(!(0,l.nf)(i,h))continue}const c=(0,d.KY)(o,n,e,r,a.rotation);(0,d.lB)(c,i,s,0)&&w.push({i:e,j:r,src:`${b}/${v}/${e}_${r}.jpg`,destLeft:c.left,destTop:c.top,destWidth:c.width,destHeight:c.height})}return 0===w.length?null:{chipProj:r,tileProj:a,clipRect:f,zoom:v,baseFolder:b,preparedMasks:h,hasMasks:u,visibleJobs:w}},q=[],F=[],N=new f;for(const e of t.nodes){const t=I(e,R,E,C,q,F);if(t)for(const e of t.visibleJobs){const t=Math.max(0,Math.min(j.length-1,Math.floor(e.destTop/A))),i=Math.max(t,Math.min(j.length-1,Math.floor((e.destTop+e.destHeight-1e-6)/A)));N.recordUsage(e.src,t,i)}}const U=new Set;let W=N.totalTiles;const z=(e,i,s)=>{var o;null===(o=t.onProgress)||void 0===o||o.call(t,{phase:e,downloadedTiles:U.size,totalTiles:Math.max(W,U.size),completedStrips:i,totalStrips:j.length,message:s})},Z=(0,p.Iu)(),G=Math.min(33554432,(0,m.L)().maxBytes),H=new v({schedule:N,maxBytes:G,getBorrowed:t=>{const e=Z.getCached(t);return e&&e.loaded&&e.img?{image:e.img,width:e.img.naturalWidth||e.img.width,height:e.img.naturalHeight||e.img.height}:null},fetchTile:y}),Q=t.viewSettings.grid,V=t.includeGrid?(0,r.LF)(B,1,Q):null,_=t.includeScaleBar&&t.nodes.length>0&&(0,h.Ng)(t.nodes).hasPhysicalScale()?(0,r.zb)(B,D,128):null,J=document.createElement("canvas");let X=null;const K=window;if("function"==typeof K.showSaveFilePicker){z("picking",0,"Choosing save location...");try{const e=await K.showSaveFilePicker({suggestedName:t.fileName,types:(Y=t.format,"png"===Y?[{description:"PNG Image",accept:{"image/png":[".png"]}}]:[{description:"JPEG Image",accept:{"image/jpeg":[".jpg",".jpeg"]}}])});X=await e.createWritable()}catch(t){if(t instanceof DOMException&&"AbortError"===t.name)return{cancelled:!0,width:E,height:C,bytesWritten:0,usedFileStream:!1};X=null}}var Y;if(null==L?void 0:L.aborted)throw(null==X?void 0:X.abort)&&await X.abort().catch(()=>{}),new DOMException("Export aborted","AbortError");let tt=null;try{const r=J.getContext("2d",{willReadFrequently:!0});if(!r)throw new Error("Failed to create offscreen 2D canvas context");tt=new n(new Worker(new URL(i.p+i.u(926),i.b)),L,X?t=>X.write(t):void 0),await tt.send({type:"init",format:t.format,width:E,height:C,quality:t.quality,pxPerMm:B,transparent:"png"===t.format&&t.transparent},"ready");const l=new c.r1,h=[],d=[];for(let i=0;i<j.length;i++){if(null==L?void 0:L.aborted)throw new DOMException("Export aborted","AbortError");const n=j[i];z("rendering",i,`Rendering strip ${i+1} / ${j.length} (${E} × ${C})`);const c=4*E*n.height,p=1===n.tiles.length,g=p?null:new Uint8Array(c);let m=null;for(const f of n.tiles){if(null==L?void 0:L.aborted)throw new DOMException("Export aborted","AbortError");const v=f.width,y=n.height;J.width===v&&J.height===y||(J.width=v,J.height=y),l.set(B,-t.rect.x1*B-f.x,-t.rect.y1*B-n.y,v,y,0,!1),"png"===t.format&&t.transparent?r.clearRect(0,0,v,y):(r.fillStyle=t.viewSettings.backgroundColor||"#000000",r.fillRect(0,0,v,y)),t.includeGrid&&V&&w(r,l,v,y,1,Q,V,"background");for(const o of t.nodes){const t=I(o,l,v,y,h,d);if(!t)continue;const{chipProj:n,tileProj:a,clipRect:c,zoom:p,baseFolder:g,preparedMasks:u,hasMasks:m,visibleJobs:f}=t;if(r.save(),r.beginPath(),r.rect(c.left,c.top,c.width,c.height),r.clip(),m){r.beginPath();for(const t of u)S(r,t.points,n);r.clip("nonzero")}const w=Math.max(1,Math.floor(G/(4*o.chip.tileSize**2)));for(let t=0;t<f.length;t+=w){const n=f.slice(t,t+w),l=new Map,c=Array.from(new Set(n.map(t=>t.src)));await x(c,6,async t=>{const e=U.has(t),s=await H.acquire(t,i,L);s&&l.set(t,{tile:s.resource}),e||(U.add(t),U.size>W&&(W=U.size),z("downloading",i,`Downloading tiles (${U.size} / ${W})`))},L);const h=n.filter(t=>!l.has(t.src));h.length>0&&await x(h,4,async t=>{for(let e=1;p+e<=o.chip.maxLevel;e++){const s=p+e,n=Math.pow(2,e),r=Math.floor(t.i/n),a=Math.floor(t.j/n),c=`${g}/${s}/${r}_${a}.jpg`,h=await H.acquire(c,i,L);if(h){const e=o.chip.tileSize/n;l.set(t.src,{tile:h.resource,cropX:(t.i-r*n)*e,cropY:(t.j-a*n)*e,cropW:e,cropH:e});break}}},L);for(const t of n){const i=l.get(t.src);if(!i)continue;const o=i.tile,n=null!==(e=i.cropX)&&void 0!==e?e:0,c=null!==(s=i.cropY)&&void 0!==s?s:0,h=Math.min(null!==($=i.cropW)&&void 0!==$?$:o.width,o.width-n),d=Math.min(null!==(k=i.cropH)&&void 0!==k?k:o.height,o.height-c);h<=0||d<=0||b(r,o.image,n,c,h,d,t.destLeft,t.destTop,t.destWidth,t.destHeight,a.rotation,a.flipX)}H.releaseBatch(i)}r.restore()}if(t.includeAnnotations){const e=l.toLocal(0,0),i=l.toLocal(v,y),s=Math.min(e.x,i.x),n=Math.max(e.x,i.x),c=Math.min(e.y,i.y),h=Math.max(e.y,i.y);for(const e of t.polylines){const t=e.getPoints();if(0===t.length)continue;const i=Math.max(0,e.style.lineWidth),o=l.sizeToLocal(i+4),a=e.getLocalAABB();if(a.x2+o<s||a.x1-o>n||a.y2+o<c||a.y1-o>h)continue;r.save(),r.beginPath();const d=l.toScreen(t[0].x,t[0].y);r.moveTo(d.x,d.y);for(let e=1;e<t.length;e++){const i=l.toScreen(t[e].x,t[e].y);r.lineTo(i.x,i.y)}e.style.closed&&t.length>=3&&r.closePath(),e.style.fill&&(0,u.Qq)(e.style.fillColor)>0&&(r.fillStyle=e.style.fillString,r.fill()),e.style.stroke&&(0,u.Qq)(e.style.strokeColor)>0&&i>0&&(r.strokeStyle=e.style.strokeString,r.lineWidth=i,r.lineJoin="round",r.lineCap="round",r.stroke()),r.restore()}for(const e of t.texts){const t=(0,u.Qq)(e.color)/255;if(t<=0)continue;const i=e.fontSize*B;if(i<3)continue;const d=(0,a.Xs)(e.displayText);r.save(),r.font=`${i}px Arial`;let p=0;for(const t of d){const e=r.measureText(t);e.width>p&&(p=e.width)}const g=i*d.length,m=(.5*p+.5*i)/B,f=(.5*g+.5*i)/B;if(e.x+m<s||e.x-m>n||e.y+f<c||e.y-f>h){r.restore();continue}const v=l.toScreen(e.x,e.y),y=.92*Math.pow(t,1.5),x=(0,o.Fo)(i);r.translate(v.x,v.y),0!==l.getRotation()&&r.rotate((0,a.fH)(l.getRotation())),r.textAlign="center",r.textBaseline="middle",r.lineJoin="round",r.miterLimit=2;const b=-(d.length-1)*i*.5;for(let t=0;t<d.length;t++){const s=b+t*i;y>.001&&x>0&&(r.strokeStyle=`rgba(0, 0, 0, ${y})`,r.lineWidth=x,r.strokeText(d[t],0,s)),r.fillStyle=e.colorString,r.fillText(d[t],0,s)}if(e.link){const t=.5*g;r.strokeStyle=e.colorString,r.lineWidth=2,r.beginPath(),r.moveTo(.5*-p,t),r.lineTo(.5*p,t),r.stroke()}r.restore()}}t.includeGrid&&V&&w(r,l,v,y,1,Q,V,"foreground"),_&&M(r,C,f.x,n.y,v,y,D,_.label,_.widthCssPx*D);const P=r.getImageData(0,0,v,y).data;if(p)m=0===P.byteOffset&&P.byteLength===c?P.buffer:P.slice().buffer;else{const t=4*v,e=4*E,i=4*f.x;for(let s=0;s<y;s++){const o=s*t;g.set(P.subarray(o,o+t),s*e+i)}}}H.releaseAfterStrip(i);const f=m||g.buffer;await tt.send({type:"strip",rgba:f,rows:n.height},"ack",[f]),z("encoding",i+1,`Encoded strip ${i+1} / ${j.length}`)}if(z("saving",j.length,"Finalizing image file..."),await tt.send({type:"finish"},"done"),null==L?void 0:L.aborted)throw new DOMException("Export aborted","AbortError");if(X)await X.close();else{const e="png"===t.format?"image/png":"image/jpeg";!function(t,e){const i=URL.createObjectURL(t),s=document.createElement("a");s.href=i,s.download=e,s.style.display="none",document.body.appendChild(s),s.click(),setTimeout(()=>{document.body.removeChild(s),URL.revokeObjectURL(i)},1e3)}(tt.blob(e),t.fileName)}return{cancelled:!1,width:E,height:C,bytesWritten:tt.bytesWritten,usedFileStream:!!X}}catch(t){throw(null==X?void 0:X.abort)&&await X.abort(t).catch(()=>{}),t}finally{H.dispose(),null==tt||tt.dispose(),J.width=0,J.height=0}}({rect:E,pxPerMm:this.pxPerMm,format:this.format,quality:this.jpegQuality,transparent:"png"===this.format&&this.pngTransparent,includeAnnotations:this.includeAnnotations,includeGrid:this.includeGrid,includeScaleBar:this.includeScaleBar,fileName:j,nodes:B,polylines:this.canvas.env.polylines||[],texts:this.canvas.env.texts||[],viewSettings:this.canvas.getViewSettings(),signal:this.abortController.signal,onProgress:t=>{this.progress=t}});if(t.cancelled)return this.exporting=!1,void(this.progress=null);const e=Math.max(.1,Math.round(t.bytesWritten/1048576*10)/10);(0,k.T)(`Exported ${t.width} × ${t.height} (${e} MB)`,"copied"),this.exporting=!1,this.progress=null,null===(P=this.onClose)||void 0===P||P.call(this)}catch(t){t instanceof DOMException&&"AbortError"===t.name?this.errorMessage="Export cancelled.":this.errorMessage=t instanceof Error?t.message:String(t)}finally{this.abortController=null,this.exporting=!1,this.progress=null}}render(){if(!this.open||!this.canvas)return s.qy``;const t=this.canvas.getExportRect(),e=this.canvas.getNodes(),i=(0,h.Ng)(e),n="single-chip"===i.mode&&1===e.length,r=n?e[0]:null,a=r?r.chipScale.mmPerPixel*r.transform.scale:0,l=n?(0,o.C)(a,this.pxPerMm):0,c=e.length>0&&i.hasPhysicalScale(),d=e.some(t=>Math.abs(t.transform.scale-1)>$.XI),p=(0,o.VO)(t,this.pxPerMm),g=p.width>o.zC||p.height>o.zC,u=!t||p.width<1||p.height<1||g,m=!g&&p.megapixels>=o.dh,f=(0,o.gr)(e,t),v=n&&a>0,y="ratio"!==this.densityUnit||v?this.densityUnit:"mm",x="ratio"===y?[]:(0,o.Me)(f,y),b=this.pxPerMm>1.015*f,w=Math.round((0,o.OV)(this.pxPerMm)),M=Math.round(100*this.pxPerMm)/100,S=Math.round(100*f)/100,k=Math.round((0,o.OV)(f)),P=this.progress&&this.progress.totalTiles>0?Math.min(100,Math.round(this.progress.downloadedTiles/this.progress.totalTiles*100)):this.progress&&"picking"!==this.progress.phase?100:0,C=this.progress&&this.progress.totalStrips>0?Math.min(100,Math.round(this.progress.completedStrips/this.progress.totalStrips*100)):0;return s.qy`
            <div class="advanced-chip-overlay export-dialog-overlay">
                <button class="advanced-chip-backdrop" type="button" aria-label="Close export dialog"
                    ?disabled=${this.exporting}
                    @click=${()=>this.closeDialog()}></button>
                <section class="advanced-chip-modal export-dialog-modal" role="dialog" aria-modal="true" aria-labelledby="exportModalTitle">
                    <header>
                        <div>
                            <h2 id="exportModalTitle">Export Image</h2>
                            <p>${t?`Export View: ${E(p.widthMm)} × ${E(p.heightMm)} mm`:"No Export View selected"}</p>
                        </div>
                        <button
                            class="advanced-chip-close"
                            type="button"
                            ?disabled=${this.exporting}
                            aria-label="Close export dialog"
                            @click=${()=>this.closeDialog()}
                        >×</button>
                    </header>

                    <div class="export-dialog-body">
                        <div class="export-resolution-banner ${g?"error":m?"warn":""}">
                            <div class="viewSettingsControlRow">
                                <span class="viewSettingsSubLabel">Output Resolution</span>
                                <strong class="export-res-value">
                                    ${p.width>0?`${p.width.toLocaleString()} × ${p.height.toLocaleString()} px`:"—"}
                                </strong>
                            </div>
                            <div class="export-res-meta">
                                <span>${p.megapixels>0?`${p.megapixels.toFixed(1)} MP`:"0 MP"}</span>
                                <span>${M} px/mm · ${w.toLocaleString()} DPI</span>
                                ${n?s.qy`<span>Scale ${(0,o.pR)(l)}</span>`:s.qy``}
                            </div>
                        </div>

                        ${g?s.qy`
                            <div class="appModalStatus appModalStatus-error">
                                Dimension exceeds maximum limit (${o.zC.toLocaleString()} px per side). Lower density to export.
                            </div>
                        `:m?s.qy`
                            <div class="viewSettingsHint">
                                Large image (${p.megapixels.toFixed(0)} MP): exported via tiled streaming; Chromium browsers can save directly to disk.
                            </div>
                        `:s.qy``}

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Pixel Density</span>
                                <div class="viewSettingsSegmented" role="group" aria-label="Density unit">
                                    <button
                                        class="${"mm"===y?"active":""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${()=>this.setDensityUnit("mm")}
                                    >px/mm</button>
                                    <button
                                        class="${"in"===y?"active":""}"
                                        type="button"
                                        title="Pixels per inch (DPI)"
                                        ?disabled=${this.exporting}
                                        @click=${()=>this.setDensityUnit("in")}
                                    >DPI</button>
                                    ${v?s.qy`
                                        <button
                                            class="${"ratio"===y?"active":""}"
                                            type="button"
                                            title="Scale relative to native source image pixels"
                                            ?disabled=${this.exporting}
                                            @click=${()=>this.setDensityUnit("ratio")}
                                        >Ratio</button>
                                    `:s.qy``}
                                </div>
                            </div>
                            <div class="viewSettingsGridControls">
                                <div class="viewSettingsFixedInputRow">
                                    <input
                                        type="number"
                                        min="0.0001"
                                        step="any"
                                        ?disabled=${this.exporting}
                                        .value=${this.densityInputDraft}
                                        @input=${t=>this.onDensityInput(t.target.value)}
                                        @blur=${()=>this.onDensityBlur()}
                                    />
                                    <span>${"ratio"===y?"×":"in"===y?"px/in":"px/mm"}</span>
                                </div>
                                <div class="viewSettingsChipGroup">
                                    ${"ratio"===y?o.Nd.map(t=>{const e=l>0&&Math.abs(l-t)/t<.015,i=(0,o.pR)(t);return s.qy`
                                            <button
                                                class="viewSettingsStepChip ${e?"active":""}"
                                                type="button"
                                                title=${1===t?"Native source image resolution (1:1)":`Set image ratio to ${i}`}
                                                ?disabled=${this.exporting}
                                                @click=${()=>this.applyPxPerMm((0,o.mQ)(a,t))}
                                            >${i}${1===t?" (Max)":""}</button>
                                        `}):x.map(t=>{const e=Math.abs(this.pxPerMm-t.pxPerMm)/Math.max(1e-6,t.pxPerMm)<.01,i="in"===y?"DPI":"px/mm",o=t.value.toLocaleString(void 0,{maximumFractionDigits:2});return s.qy`
                                            <button
                                                class="viewSettingsStepChip ${e?"active":""}"
                                                type="button"
                                                title=${t.isNativeMax?"Highest native source chip density (soft ceiling)":`Set density to ${o} ${i}`}
                                                ?disabled=${this.exporting}
                                                @click=${()=>this.applyPxPerMm(t.pxPerMm)}
                                            >${o} ${i}${t.isNativeMax?" (Max)":""}</button>
                                        `})}
                                </div>
                                ${b?s.qy`
                                    <div class="viewSettingsHint">
                                        Exceeds native source density (${S.toLocaleString()} px/mm · ${k.toLocaleString()} DPI); pixels will be upscaled.
                                    </div>
                                `:s.qy``}
                            </div>
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Format</span>
                                <div class="viewSettingsSegmented" role="group" aria-label="Image format">
                                    <button
                                        class="${"jpeg"===this.format?"active":""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${()=>{this.format="jpeg"}}
                                    >JPEG</button>
                                    <button
                                        class="${"png"===this.format?"active":""}"
                                        type="button"
                                        ?disabled=${this.exporting}
                                        @click=${()=>{this.format="png"}}
                                    >PNG</button>
                                </div>
                            </div>
                            ${"jpeg"===this.format?s.qy`
                                <div class="viewSettingsControlRow export-quality-row">
                                    <span class="viewSettingsSubLabel">Quality</span>
                                    <input
                                        type="range"
                                        min="60"
                                        max="100"
                                        step="1"
                                        ?disabled=${this.exporting}
                                        .value=${String(this.jpegQuality)}
                                        @input=${t=>{this.jpegQuality=Number(t.target.value)}}
                                    />
                                    <strong>${this.jpegQuality}%</strong>
                                </div>
                            `:s.qy`
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Transparent background</span>
                                    <tristate-checkbox
                                        .state=${this.pngTransparent?"all":"none"}
                                        .disabled=${this.exporting}
                                        .onChange=${t=>{this.pngTransparent="all"===t}}
                                    ></tristate-checkbox>
                                </div>
                            `}
                        </div>

                        <div class="viewSettingsSection">
                            <div class="viewSettingsHeaderRow">
                                <span class="viewSettingsTitle">Layers</span>
                            </div>
                            <div class="viewSettingsGridControls">
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Annotations (polylines &amp; labels)</span>
                                    <tristate-checkbox
                                        .state=${this.includeAnnotations?"all":"none"}
                                        .disabled=${this.exporting}
                                        .onChange=${t=>{this.includeAnnotations="all"===t}}
                                    ></tristate-checkbox>
                                </div>
                                <div class="viewSettingsControlRow">
                                    <span class="viewSettingsSubLabel">Physical Grid</span>
                                    <tristate-checkbox
                                        .state=${this.includeGrid?"all":"none"}
                                        .disabled=${this.exporting}
                                        .onChange=${t=>{this.includeGrid="all"===t}}
                                    ></tristate-checkbox>
                                </div>
                                <div class="viewSettingsControlRow" title=${c?"Render bottom-left physical scale bar":"Physical die size is required to render a scale bar"}>
                                    <span class="viewSettingsSubLabel">Physical Scale Bar</span>
                                    <tristate-checkbox
                                        .state=${this.includeScaleBar?"all":"none"}
                                        .disabled=${this.exporting||!c}
                                        .onChange=${t=>{this.includeScaleBar="all"===t}}
                                    ></tristate-checkbox>
                                </div>
                                ${d&&c?s.qy`
                                    <div class="viewSettingsHint">
                                        Some chips are scaled; physical scale bar reflects 1× world units only.
                                    </div>
                                `:s.qy``}
                            </div>
                        </div>

                        ${this.exporting&&this.progress?s.qy`
                            <div class="export-progress-box">
                                <div class="export-progress-item">
                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Download</span>
                                        <span class="export-progress-meta">
                                            ${this.progress.totalTiles>0?`${this.progress.downloadedTiles} / ${this.progress.totalTiles} tiles`:"picking"===this.progress.phase?"Waiting...":"No tiles"}
                                        </span>
                                        <strong>${P}%</strong>
                                    </div>
                                    <div class="export-progress-track">
                                        <div class="export-progress-fill download" style="width: ${P}%"></div>
                                    </div>
                                </div>
                                <div class="export-progress-item">
                                    <div class="viewSettingsControlRow">
                                        <span class="viewSettingsSubLabel">Render &amp; Encode</span>
                                        <span class="export-progress-meta">${this.progress.completedStrips} / ${this.progress.totalStrips} strips</span>
                                        <strong>${C}%</strong>
                                    </div>
                                    <div class="export-progress-track">
                                        <div class="export-progress-fill render" style="width: ${C}%"></div>
                                    </div>
                                </div>
                            </div>
                        `:s.qy``}

                        ${this.errorMessage?s.qy`
                            <div class="appModalStatus appModalStatus-error">${this.errorMessage}</div>
                        `:s.qy``}
                    </div>

                    <footer>
                        <span>${p.width>0?`${p.width.toLocaleString()} × ${p.height.toLocaleString()} px`:""}</span>
                        ${this.exporting?s.qy`
                            <button class="configButton" type="button" @click=${()=>this.cancelRunningExport()}>Cancel Export</button>
                        `:s.qy`
                            <button class="configButton" type="button" @click=${()=>this.closeDialog()}>Close</button>
                            <button
                                class="configButton export-submit-btn"
                                type="button"
                                ?disabled=${u}
                                @click=${()=>{this.startExport()}}
                            >Export ${this.format.toUpperCase()}</button>
                        `}
                    </footer>
                </section>
            </div>
        `}createRenderRoot(){return this}};P([(0,s.MZ)()],C.prototype,"canvas",void 0),P([(0,s.MZ)()],C.prototype,"exportTitle",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"open",void 0),P([(0,s.MZ)()],C.prototype,"onClose",void 0),P([(0,s.MZ)()],C.prototype,"densityUnit",void 0),P([(0,s.MZ)({type:Number})],C.prototype,"pxPerMm",void 0),P([(0,s.MZ)()],C.prototype,"densityInputDraft",void 0),P([(0,s.MZ)()],C.prototype,"format",void 0),P([(0,s.MZ)({type:Number})],C.prototype,"jpegQuality",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"pngTransparent",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"includeAnnotations",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"includeGrid",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"includeScaleBar",void 0),P([(0,s.MZ)({type:Boolean})],C.prototype,"exporting",void 0),P([(0,s.MZ)()],C.prototype,"progress",void 0),P([(0,s.MZ)()],C.prototype,"errorMessage",void 0),C=P([(0,s.EM)("export-dialog-element")],C)},1780(t,e,i){var s=i(7349),o=function(t,e,i,s){var o,n=arguments.length,r=n<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)r=Reflect.decorate(t,e,i,s);else for(var a=t.length-1;a>=0;a--)(o=t[a])&&(r=(n<3?o(r):n>3?o(e,i,r):o(e,i))||r);return n>3&&r&&Object.defineProperty(e,i,r),r};let n=class extends s.WF{updated(){var t,e;this.tabIndex=this.disabled?-1:0,this.setAttribute("role","checkbox"),this.setAttribute("aria-checked","some"===this.state?"mixed":String("all"===this.state)),this.setAttribute("aria-disabled",String(this.disabled));const i=this.label||(null===(e=null===(t=this.previousElementSibling)||void 0===t?void 0:t.textContent)||void 0===e?void 0:e.trim());i&&this.setAttribute("aria-label",i)}constructor(){super(),this.state="none",this.label="",this.disabled=!1,this.addEventListener("keydown",t=>{" "!==t.key&&"Enter"!==t.key||(t.preventDefault(),t.stopPropagation(),t.repeat||this.toggle())})}toggle(){if(this.disabled)return;const t="all"===this.state?"none":"all";this.onChange?this.onChange(t):this.state=t}getSvg(){return"none"===this.state?s.qy``:"some"===this.state?s.qy`
                <svg viewBox="0 0 14 14">
                    <line x1="3" y1="7" x2="11" y2="7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>
            `:s.qy`
                <svg viewBox="0 0 24 24">
                    <polyline points="4,12 10,18 20,6" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            `}render(){const t=this.disabled?"tsc-disabled":"";return s.qy`
            <span class="tsc-box ${"none"!==this.state?"tsc-checked":""} ${t}"
                aria-disabled=${this.disabled?"true":"false"}
                @click=${()=>this.toggle()}>
                ${this.getSvg()}
            </span>
            ${this.label?s.qy`<span class="tsc-label ${t}" @click=${()=>this.toggle()}>${this.label}</span>`:""}
        `}};n.styles=s.AH`
        :host {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            cursor: pointer;
            user-select: none;
        }

        .tsc-box {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: 11px;
            height: 11px;
            border: 1px solid #666;
            border-radius: 2px;
            background: #fff;
            transition: all 0.2s;
        }

        :host(:hover) .tsc-box {
            border-color: #333;
        }

        .tsc-box svg {
            width: 11px;
            height: 11px;
            vertical-align: top;
        }

        .tsc-box.tsc-checked {
            background: #4a90d9;
            border-color: #4a90d9;
        }

        .tsc-label {
            display: inline-flex;
            align-items: center;
            white-space: nowrap;
            font-size: 12px;
            line-height: 16px;
            font-weight: 400;
        }

        :host([disabled]) {
            cursor: not-allowed;
        }

        .tsc-disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }
    `,o([(0,s.MZ)()],n.prototype,"state",void 0),o([(0,s.MZ)()],n.prototype,"label",void 0),o([(0,s.MZ)()],n.prototype,"onChange",void 0),o([(0,s.MZ)({type:Boolean,reflect:!0})],n.prototype,"disabled",void 0),n=o([(0,s.EM)("tristate-checkbox")],n)}}]);