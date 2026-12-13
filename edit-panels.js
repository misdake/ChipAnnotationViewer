"use strict";(self.webpackChunkchip_annotation_viewer=self.webpackChunkchip_annotation_viewer||[]).push([[457],{7584(t,e,i){var s=i(7349),n=i(20),o=i(3466),a=i(1499),l=(i(6262),i(1780),i(7252),i(7905)),r=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let c=class extends s.WF{constructor(){super(...arguments),this.label="",this.mode="physical",this.unit=(0,l.us)(),this.unsubscribeUnit=null,this.toggleUnit=()=>{const t="mm"===this.unit?"um":"mm";(0,l.j2)(t),this.unit=t,this.requestUpdate()}}connectedCallback(){super.connectedCallback(),this.unit=(0,l.us)(),this.unsubscribeUnit=(0,l.R0)(t=>{this.unit!==t&&(this.unit=t,this.requestUpdate())})}disconnectedCallback(){this.unsubscribeUnit&&(this.unsubscribeUnit(),this.unsubscribeUnit=null),super.disconnectedCallback()}render(){if("px"===this.mode){const t=this.label?`${this.label} in pixels`:"Size in pixels";return s.qy`
                <div class="sizeRow">
                    ${this.label?s.qy`<label>${this.label}</label>`:s.qy``}
                    <number-input
                        .value=${this.value}
                        .min=${0}
                        .stepUnit=${"px"}
                        .compact=${!0}
                        .inputWidth=${64}
                        .emptyFallback=${"min"}
                        .ariaLabelText=${t}
                        .onChange=${t=>{var e;return null===(e=this.onChange)||void 0===e?void 0:e.call(this,t)}}
                    ></number-input>
                    <label>px</label>
                </div>
            `}const t=(0,l.ou)(this.unit),e=this.label?`${this.label} in ${t}`:`Size in ${t}`;return s.qy`
            <div class="sizeRow">
                ${this.label?s.qy`<label>${this.label}</label>`:s.qy``}
                <number-input
                    .value=${this.value}
                    .min=${0}
                    .physicalUnit=${this.unit}
                    .compact=${!0}
                    .inputWidth=${76}
                    .emptyFallback=${"min"}
                    .ariaLabelText=${e}
                    .onChange=${t=>{var e;return null===(e=this.onChange)||void 0===e?void 0:e.call(this,t)}}
                ></number-input>
                <button
                    class="unitToggleButton"
                    type="button"
                    title="Click to switch mm / μm (or type e.g. 50um / 0.5mm directly)"
                    aria-label="Toggle size unit between mm and μm"
                    @click=${this.toggleUnit}
                >${t}</button>
            </div>
        `}};c.styles=s.AH`
        :host {
            display: block;
        }

        .sizeRow {
            display: flex;
            align-items: center;
            flex-wrap: nowrap;
            gap: 6px;
            margin: 6px 0 0 0;
        }

        label {
            color: #94a3b8;
            font-size: 11.5px;
            white-space: nowrap;
        }

        .unitToggleButton {
            padding: 2px 6px;
            border: 1px solid #334155;
            border-radius: 4px;
            background: #1e293b;
            color: #cbd5e1;
            font-family: inherit;
            font-size: 11px;
            line-height: 1.2;
            white-space: nowrap;
            cursor: pointer;
            transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
        }

        .unitToggleButton:hover {
            border-color: #60a5fa;
            background: #273549;
            color: #f8fafc;
        }

        .unitToggleButton:focus {
            outline: none;
            border-color: #3b82f6;
        }
    `,r([(0,s.MZ)()],c.prototype,"value",void 0),r([(0,s.MZ)()],c.prototype,"label",void 0),r([(0,s.MZ)()],c.prototype,"mode",void 0),r([(0,s.MZ)()],c.prototype,"onChange",void 0),c=r([(0,s.EM)("size-input")],c);var h=i(1338);function d(t,e,i=(t,e)=>t===e){if(0===t.length)return;const s=e(t[0]);for(const n of t)if(!i(e(n),s))return;return e(t[0])}function p(t,e){if(0===t.length)return"none";const i=e(t[0]);for(const s of t)if(e(s)!==i)return"some";return i?"all":"none"}var u=i(4348),b=i(8798);class v{static confirm(t){return new Promise(e=>{b.V.open({title:"Confirm Delete",ariaLabel:"Confirm deletion",primaryText:"Delete",primaryClassName:"deleteAnnotationSubmit",body:s.qy`
                    <p class="deleteAnnotationWarning">Delete <strong>${t}</strong>?</p>
                    <p class="deleteAnnotationTarget">This removes the selected item from the current annotation.</p>
                `,onSubmit:()=>{e(!0)},onCancel:()=>{e(!1)}})})}}var g=i(4125),y=i(3042),f=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let m=class extends s.WF{constructor(){super(...arguments),this.polylines=[],this.linkedDrawables=[],this.showActions=!0,this.showTransformActions=!0,this.showMeasurement=!0,this.measurementOnly=!1,this.maskMode=!1,this.ownerChipName="",this.strokeChangedByUser=!1,this.fillChangedByUser=!1,this.measurementLabel="Length",this.measurementValue="",this.measurementTimer=null,this.unsubscribeUnit=null,this.unsubscribeHistory=null,this.onStyleCheck=t=>{void 0!==t.stroke&&(this.strokeChangedByUser=!0),void 0!==t.fill&&(this.fillChangedByUser=!0),g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.style",e=>{for(const i of e)void 0!==t.fill&&(i.style.fill=t.fill),void 0!==t.stroke&&(i.style.stroke=t.stroke),void 0!==t.closed&&(i.style.closed=t.closed)}),this.requestUpdate()},this.onLineWidthInput=t=>{g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.size",e=>{for(const i of e)i.style.lineWidth=t},g.Qb.mergeKey("polyline.size",this.polylines)),this.requestUpdate()}}deletePolyline(){g.Qb.removeDrawables(this.canvas,this.polylines,this.maskMode?"mask.delete":"polyline.delete")}confirmDeletePolyline(){const t=this.maskMode?1===this.polylines.length?"this mask":`${this.polylines.length} masks`:1===this.polylines.length?"this polyline":`${this.polylines.length} polylines`;v.confirm(t).then(t=>{t&&this.deletePolyline()})}copyPolyline(){const t=this.canvas.getActiveProjection().sizeToLocal(o.A.cssPx(20));g.Qb.cloneDrawables(this.canvas,this.polylines,t,t,this.maskMode?"mask.clone":"polyline.clone")}connectedCallback(){super.connectedCallback(),this.unsubscribeUnit=(0,l.R0)(()=>{this.showMeasurement&&this.calculateMeasurement()}),this.unsubscribeHistory=g.Qb.subscribe(()=>{this.showMeasurement&&(null!==this.measurementTimer&&window.clearTimeout(this.measurementTimer),this.measurementTimer=window.setTimeout(()=>{this.measurementTimer=null,this.calculateMeasurement()},600))})}disconnectedCallback(){var t;null===(t=this.unsubscribeUnit)||void 0===t||t.call(this),this.unsubscribeHistory&&this.unsubscribeHistory(),null!==this.measurementTimer&&window.clearTimeout(this.measurementTimer),super.disconnectedCallback()}calculateMeasurement(){var t,e,i,s;const n=(null===(t=this.canvas)||void 0===t?void 0:t.getNodes())||[],o=(0,y.Ng)(n).hasPhysicalScale(),a=(0,l.us)(),r=o?(0,l.ou)(a):"pixels",c=r+"²",h=o?(0,l.k)(1,a):1/((null===(e=n[0])||void 0===e?void 0:e.chipScale.mmPerPixel)||1);let d=0,p=0,u=!1,b=!1;for(const t of this.polylines){const e=h*(t.isMask&&null!==(s=null===(i=this.canvas.findNodeById(t.maskOwnerId))||void 0===i?void 0:i.transform.scale)&&void 0!==s?s:1);t.style.fill?(d+=t.calculator.area()*e*e,u=!0):(p+=t.calculator.length()*e,b=!0)}const v=t=>(0,l.Im)(t,5);this.measurementLabel=u&&b?"Area / Length":u?"Area":"Length",this.measurementValue=[u?`${v(d)} ${c}`:"",b?`${v(p)} ${r}`:""].filter(Boolean).join(" / ")}getTransformTargets(){return this.linkedDrawables&&this.linkedDrawables.length>0?this.linkedDrawables:this.polylines}getSelectionCenter(){const t=this.getTransformTargets();if(!t||0===t.length)return;const e=u.F.combineAll(t.map(t=>t.aabb()));return{x:e.centerX,y:e.centerY}}transformSelection(t){const e=this.getSelectionCenter();e&&g.Qb.mutateDrawables(this.canvas,this.getTransformTargets(),`selection.${t}`,i=>{k(this.canvas,i,t,e.x,e.y)})}rotateCCW(){this.transformSelection("rotateCCW")}rotateCW(){this.transformSelection("rotateCW")}flipX(){this.transformSelection("flipX")}flipY(){this.transformSelection("flipY")}getFillState(){return p(this.polylines,t=>t.style.fill)}getStrokeState(){return p(this.polylines,t=>t.style.stroke)}getClosedState(){return p(this.polylines,t=>t.style.closed)}getStrokeRgb(){return d(this.polylines,t=>(0,a.Ny)(t.style.strokeColor))}getStrokeAlpha(){return d(this.polylines,t=>(0,a.Qq)(t.style.strokeColor))}getFillRgb(){return d(this.polylines,t=>(0,a.Ny)(t.style.fillColor))}getFillAlpha(){return d(this.polylines,t=>(0,a.Qq)(t.style.fillColor))}getLineWidth(){return d(this.polylines,t=>t.style.lineWidth,(t,e)=>Math.abs(t-e)<=1e-6)}updated(t){t.has("polylines")&&(this.strokeChangedByUser=!1,this.fillChangedByUser=!1),this.showMeasurement&&(t.has("polylines")||t.has("showMeasurement"))&&this.calculateMeasurement()}render(){if(this.measurementOnly)return s.qy`
                ${this.extraActions?s.qy`<div class="toolButtonRow">${this.extraActions}</div>`:s.qy``}
                ${this.showMeasurement?s.qy`
                    <div id="polylineAreaContainer" class="polylineMeasurement">
                        <span>${this.measurementLabel}</span>
                        <strong id="polylineTextArea">${this.measurementValue}</strong>
                    </div>`:s.qy``}`;const t=this.getStrokeState(),e=this.getFillState(),i="none"!==t,n="none"!==e,o=this.maskMode?"Delete Mask":"Delete Polyline",a=this.maskMode?"Clone Mask":"Clone Polyline",l=this.showActions?s.qy`
                <button class="iconButton deleteIconButton" @click=${()=>this.confirmDeletePolyline()} title=${o} aria-label=${o}>${h.fy}</button>
                <button class="iconButton" @click=${()=>this.copyPolyline()} title=${a} aria-label=${a}>${h.Tq}</button>
            `:s.qy``,r=this.maskMode&&this.ownerChipName?s.qy`<button class="maskOwnerBreadcrumb" type="button" @click=${()=>{var t;return null===(t=this.onBackToChip)||void 0===t?void 0:t.call(this)}} title="Return to chip properties">← Chip: ${this.ownerChipName}</button>`:s.qy``;return s.qy`
            ${r}
            ${this.showActions||this.showTransformActions||this.extraActions?s.qy`<div class="toolButtonRow">
                ${l}
                ${this.showTransformActions?s.qy`
                    <button class="iconButton" @click=${()=>this.rotateCCW()} title="Rotate CCW">${h.Ex}</button>
                    <button class="iconButton" @click=${()=>this.rotateCW()} title="Rotate CW">${h.dk}</button>
                    <button class="iconButton" @click=${()=>this.flipX()} title="Flip X">${h.Z7}</button>
                    <button class="iconButton" @click=${()=>this.flipY()} title="Flip Y">${h.Cs}</button>
                `:s.qy``}
                ${this.extraActions||s.qy``}
            </div>`:s.qy``}
            ${this.showMeasurement?s.qy`<div id="polylineAreaContainer" class="polylineMeasurement">
                <span>${this.measurementLabel}</span>
                <strong id="polylineTextArea">${this.measurementValue}</strong>
            </div>`:s.qy``}
            ${this.maskMode?s.qy``:s.qy`
            <div class="editorConfigSection${i?"":" collapsed"}${this.strokeChangedByUser?"":" noAnimation"}">
                <div class="configColorHeader">
                    <span class="configColorPrimary editorConfigTitle">
                        <tristate-checkbox
                            .state="${t}"
                            .onChange="${t=>this.onStyleCheck({stroke:"all"===t})}"
                        ></tristate-checkbox>
                        <span>Stroke</span>
                    </span>
                    <span class="configColorHeaderControls">
                        <tristate-checkbox
                            .state="${this.getClosedState()}"
                            label="Closed"
                            .onChange="${t=>this.onStyleCheck({closed:"all"===t})}"
                        ></tristate-checkbox>
                    </span>
                </div>
                <coloralpha-element
                    .currentRgb=${this.getStrokeRgb()}
                    .currentAlpha=${this.getStrokeAlpha()}
                    .setRgb=${t=>{g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.strokeColor",e=>{for(const i of e)i.style.setStrokeColor(t,void 0)},g.Qb.mergeKey("polyline.strokeColor",this.polylines))}}
                    .setAlpha=${t=>{g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.strokeAlpha",e=>{for(const i of e)i.style.setStrokeColor(void 0,t)},g.Qb.mergeKey("polyline.strokeAlpha",this.polylines))}}
                ></coloralpha-element>
                <size-input
                    .mode=${"px"}
                    .label=${"Width"}
                    .value=${this.getLineWidth()}
                    .onChange=${this.onLineWidthInput}
                ></size-input>
            </div>
            <div class="editorConfigSection${n?"":" collapsed"}${this.fillChangedByUser?"":" noAnimation"}">
                <div class="configColorHeader">
                    <span class="configColorPrimary editorConfigTitle">
                        <tristate-checkbox
                            .state="${e}"
                            .onChange="${t=>this.onStyleCheck({fill:"all"===t})}"
                        ></tristate-checkbox>
                        <span>Fill</span>
                    </span>
                </div>
                <coloralpha-element
                    .currentRgb=${this.getFillRgb()}
                    .currentAlpha=${this.getFillAlpha()}
                    .setRgb=${t=>{g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.fillColor",e=>{for(const i of e)i.style.setFillColor(t,void 0)},g.Qb.mergeKey("polyline.fillColor",this.polylines))}}
                    .setAlpha=${t=>{g.Qb.mutateDrawables(this.canvas,this.polylines,"polyline.fillAlpha",e=>{for(const i of e)i.style.setFillColor(void 0,t)},g.Qb.mergeKey("polyline.fillAlpha",this.polylines))}}
                ></coloralpha-element>
            </div>
            `}

        `}createRenderRoot(){return this}};function k(t,e,i,s,o){for(const a of e){if(a instanceof n.pP&&a.isMask){const e=(a.maskOwnerId?t.findNodeById(a.maskOwnerId):null)||t.getActiveNode();if(e){const t=!(1&~e.transform.rotation),n=!!e.transform.flipX;"rotateCCW"===i?n?a.rotateCW(s,o):a.rotateCCW(s,o):"rotateCW"===i?n?a.rotateCCW(s,o):a.rotateCW(s,o):"flipX"===i?t?a.flipY(o):a.flipX(s):t?a.flipX(s):a.flipY(o);continue}}"rotateCCW"===i?a.rotateCCW(s,o):"rotateCW"===i?a.rotateCW(s,o):"flipX"===i?a.flipX(s):a.flipY(o)}}f([(0,s.MZ)()],m.prototype,"polylines",void 0),f([(0,s.MZ)()],m.prototype,"linkedDrawables",void 0),f([(0,s.MZ)({type:Boolean})],m.prototype,"showActions",void 0),f([(0,s.MZ)({type:Boolean})],m.prototype,"showTransformActions",void 0),f([(0,s.MZ)({type:Boolean})],m.prototype,"showMeasurement",void 0),f([(0,s.MZ)({type:Boolean})],m.prototype,"measurementOnly",void 0),f([(0,s.MZ)({type:Boolean})],m.prototype,"maskMode",void 0),f([(0,s.MZ)()],m.prototype,"ownerChipName",void 0),f([(0,s.MZ)()],m.prototype,"onBackToChip",void 0),f([(0,s.MZ)()],m.prototype,"extraActions",void 0),f([(0,s.MZ)()],m.prototype,"canvas",void 0),f([(0,s.MZ)()],m.prototype,"chipContent",void 0),f([(0,s.MZ)()],m.prototype,"measurementLabel",void 0),f([(0,s.MZ)()],m.prototype,"measurementValue",void 0),m=f([(0,s.EM)("polylineedit-element")],m);var $=i(1871),x=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let C=class extends s.WF{constructor(){super(...arguments),this.value=null,this.placeholder="-"}isEmpty(){return null===this.value||void 0===this.value}handleInput(t){const e=t.target.value;this.value=e,this.onChange&&this.onChange(e)}render(){const t=this.isEmpty()?"":String(this.value);return s.qy`
            <input
                type="text"
                class="${this.isEmpty()?"empty":""}"
                .value="${t}"
                placeholder="${this.placeholder}"
                @input="${this.handleInput}"
            >
        `}createRenderRoot(){return this}};x([(0,s.MZ)()],C.prototype,"value",void 0),x([(0,s.MZ)()],C.prototype,"placeholder",void 0),x([(0,s.MZ)()],C.prototype,"onChange",void 0),C=x([(0,s.EM)("text-input")],C);var w=i(5015),R=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};const M=[{value:0,label:"0°",area:"rot0",deg:0},{value:1,label:"90°",area:"rot90",deg:90},{value:2,label:"180°",area:"rot180",deg:180},{value:3,label:"270°",area:"rot270",deg:-90}];let A=class extends s.WF{constructor(){super(...arguments),this.texts=[],this.showActions=!0,this.unsubscribeHistory=null,this.editText=t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.content",e=>{for(const i of e){const e=this.linkMarkupOf(i.text);i.text=e?t+e:t}},g.Qb.mergeKey("text.content",this.texts)),this.requestUpdate()},this.setMultiline=t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.multiline",e=>{for(const i of e)i.multiline=t}),this.requestUpdate()},this.linkInputOpen=!1,this.linkError="",this.toggleLinkInput=()=>{this.linkInputOpen=!this.linkInputOpen,this.linkError="",this.requestUpdate(),this.linkInputOpen&&this.updateComplete.then(()=>{const t=this.querySelector("input.linkUrlInput");t&&t.focus()})},this.applyLink=t=>{const e=t.trim();let i="";if(e&&(i=this.parseLinkUrl(e),!i))return this.linkError="Not a link to this viewer (expected a chip/annotation link)",void this.requestUpdate();const s=i;g.Qb.mutateDrawables(this.canvas,this.texts,"text.content",t=>{for(const e of t){const t=this.stripLinkMarkup(e.text);e.text=t+s}}),this.linkInputOpen=!1,this.linkError="",this.requestUpdate()},this.onLinkInputKeydown=t=>{!t.ctrlKey&&!t.metaKey||"s"!==t.key.toLowerCase()?("Enter"===t.key?(this.applyLink(t.target.value),t.preventDefault()):"Escape"===t.key&&(this.toggleLinkInput(),t.preventDefault()),t.stopPropagation()):this.applyLink(t.target.value)},this.onFontSizeInput=t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.size",e=>{for(const i of e)i.fontSize=t},g.Qb.mergeKey("text.size",this.texts)),this.requestUpdate()},this.setRotation=t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.rotation",e=>{for(const i of e)i.rotation=t}),this.requestUpdate()},this.setAnchor=t=>{const e=this.canvas?this.canvas.getActiveProjection():void 0,i=this.canvas?this.canvas.env.renderer:void 0;g.Qb.mutateDrawables(this.canvas,this.texts,"text.anchor",s=>{for(const n of s)n.setAnchorPreserveBounds(t,e,i)}),this.requestUpdate()}}connectedCallback(){super.connectedCallback(),this.unsubscribeHistory=g.Qb.subscribe(()=>{this.requestUpdate()})}disconnectedCallback(){this.unsubscribeHistory&&(this.unsubscribeHistory(),this.unsubscribeHistory=null),super.disconnectedCallback()}deleteText(){g.Qb.removeDrawables(this.canvas,this.texts,"text.delete")}confirmDeleteText(){const t=1===this.texts.length?"this text":`${this.texts.length} texts`;v.confirm(t).then(t=>{t&&this.deleteText()})}copyText(){const t=this.canvas.getActiveProjection().sizeToLocal(o.A.cssPx(20));g.Qb.cloneDrawables(this.canvas,this.texts,t,t,"text.clone")}getText(){return d(this.texts,t=>this.stripLinkMarkup(t.text))}getLink(){return d(this.texts,t=>t.link||"")}getLinkBadgeLabel(){const t=d(this.texts,t=>this.linkMarkupOf(t.text));if(!t)return"";const e=$.G.CHIP_LINK_REGEX.exec(t);if(e)return e[1];const i=$.G.ANNOTATION_LINK_REGEX.exec(t);return i?`${i[2]} · #${i[3]}`:""}getMultiline(){return!0===d(this.texts,t=>t.multiline)}getRgb(){return d(this.texts,t=>(0,a.Ny)(t.color))}getAlpha(){return d(this.texts,t=>(0,a.Qq)(t.color))}getFontSize(){return d(this.texts,t=>t.fontSize,(t,e)=>Math.abs(t-e)<=1e-6)}getRotation(){return d(this.texts,t=>t.rotation)}getAnchor(){return d(this.texts,t=>t.anchor)}stripLinkMarkup(t){const e=this.linkMarkupOf(t);return e?t.replace(e,"").replace(/\s+$/,""):t}linkMarkupOf(t){const e=$.G.CHIP_LINK_REGEX.exec(t)||$.G.ANNOTATION_LINK_REGEX.exec(t);return e?e[0]:""}parseLinkUrl(t){let e;try{e=new URL(t.trim())}catch(t){return null}if(e.origin!==window.location.origin||e.pathname!==window.location.pathname)return null;const i=e.searchParams.get("chip")||e.searchParams.get("map");if(!i||!/^\w+$/.test(i))return null;const s=parseInt(e.searchParams.get("annotation")||"0",10);if(s>0)return`@annotation[${i}](${s})`;const n=parseInt(e.searchParams.get("commentId")||"0",10);return n>0?`@comment[${i}](${n})`:`@chip[${i}]`}render(){const t=this.getMultiline(),e=this.getText()||"",i=this.getLink()||"",n=this.getRotation(),o=this.getAnchor(),a=this.showActions||this.extraActions?s.qy`
                <div class="toolButtonRow">
                    ${this.showActions?s.qy`
                        <button class="iconButton deleteIconButton" @click=${()=>this.confirmDeleteText()} title="Delete Text" aria-label="Delete Text">${h.fy}</button>
                        <button class="iconButton" @click=${()=>this.copyText()} title="Clone Text" aria-label="Clone Text">${h.Tq}</button>
                    `:s.qy``}
                    ${this.extraActions||s.qy``}
                </div>
            `:s.qy``;return s.qy`
            ${a}

            <div class="editorConfigSection">
                <div class="configColorHeader">
                    <span class="editorConfigTitle">Text</span>
                    <span class="configColorHeaderControls">
                        ${i?s.qy`
                            <span class="linkBadge" @click=${this.toggleLinkInput} title=${i}>
                                ${h.wP}<span class="linkBadgeLabel">${this.getLinkBadgeLabel()}</span>
                                <span class="linkBadgeRemove" title="Remove link" @click=${t=>{t.stopPropagation(),this.applyLink("")}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></span>
                            </span>
                        `:s.qy`
                            <button class="linkBadgeAdd" @click=${this.toggleLinkInput} title="Add link">${h.wP}<span>link</span></button>
                        `}
                        <tristate-checkbox
                            .state=${t?"all":"none"}
                            label="Multiline"
                            .onChange=${t=>this.setMultiline("all"===t)}
                        ></tristate-checkbox>
                    </span>
                </div>
                ${this.linkInputOpen?s.qy`
                    <div class="linkUrlRow">
                        <input
                            class="linkUrlInput"
                            type="text"
                            placeholder="Paste a viewer link"
                            title="Paste a link to this viewer, e.g. ?chip=Fiji&annotation=12 — recognized as @chip/@annotation (@comment is supported for legacy links only). Submit with an empty value to remove the link."
                            .value=${i}
                            @keydown=${this.onLinkInputKeydown}
                        />
                        <button class="linkConfirmButton" title="Apply link" aria-label="Apply link" @click=${()=>{const t=this.querySelector("input.linkUrlInput");t&&this.applyLink(t.value)}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="4,12 10,18 20,6"/></svg></button>
                    </div>
                    ${this.linkError?s.qy`<div style="color: var(--error-color, #d33); font-size: 12px; margin-top: 4px;">${this.linkError}</div>`:""}
                `:""}
                <div style="margin-top: 6px;">
                    ${t?s.qy`
                            <textarea
                                rows="3"
                                .value=${e}
                                @input="${t=>this.editText(t.target.value)}"
                            ></textarea>
                        `:s.qy`
                            <text-input
                                .value=${e}
                                .placeholder=${"-"}
                                .onChange=${t=>this.editText(t)}
                            ></text-input>
                        `}
                </div>
            </div>

            <div class="editorConfigSection">
                <div class="editorConfigTitle">Text Color</div>
                <coloralpha-element
                    .currentRgb=${this.getRgb()}
                    .currentAlpha=${this.getAlpha()}
                    .setRgb=${t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.color",e=>{for(const i of e)i.setColorAlpha(t,void 0)},g.Qb.mergeKey("text.color",this.texts))}}
                    .setAlpha=${t=>{g.Qb.mutateDrawables(this.canvas,this.texts,"text.alpha",e=>{for(const i of e)i.setColorAlpha(void 0,t)},g.Qb.mergeKey("text.alpha",this.texts))}} 
                ></coloralpha-element>
            </div>

            <div class="editorConfigSection">
                <div class="editorConfigTitle">Size</div>
                <size-input
                    .value=${this.getFontSize()}
                    .onChange=${this.onFontSizeInput}
                ></size-input>
            </div>

            <div class="editorConfigSection">
                <div class="textLayoutSplit">
                    <div class="textLayoutBlock textLayoutBlockRotate">
                        <div class="editorConfigTitle">Rotate</div>
                        <div class="textRotatePad" role="group" aria-label="Text rotation">
                            ${M.map(t=>{const e=n===t.value;return s.qy`
                                    <button
                                        type="button"
                                        class="textRotateBtn textRotateBtn-${t.area} ${e?"active":""}"
                                        aria-label="Rotate ${t.label}"
                                        aria-pressed=${e?"true":"false"}
                                        title="Rotate ${t.label}"
                                        @click=${()=>this.setRotation(t.value)}
                                    ><span class="textRotateLabel" style="transform: rotate(${t.deg}deg)">${t.label}</span></button>
                                `})}
                        </div>
                    </div>
                    <div class="textLayoutBlock textLayoutBlockAnchor" title="Anchor point (pivot for rotation, resizing, and multiline alignment)">
                        <div class="editorConfigTitle">Anchor</div>
                        <div class="textAnchorGrid" role="group" aria-label="Text anchor">
                            ${w.D_.map(t=>{const e=o===t.value;return s.qy`
                                    <button
                                        type="button"
                                        class="textAnchorCell ${e?"active":""}"
                                        aria-label=${t.label}
                                        aria-pressed=${e?"true":"false"}
                                        title=${t.label}
                                        @click=${()=>this.setAnchor(t.value)}
                                    >
                                        <span class="textAnchorDot"></span>
                                    </button>
                                `})}
                        </div>
                    </div>
                </div>
            </div>
        `}createRenderRoot(){return this}};R([(0,s.MZ)()],A.prototype,"texts",void 0),R([(0,s.MZ)()],A.prototype,"canvas",void 0),R([(0,s.MZ)({type:Boolean})],A.prototype,"showActions",void 0),R([(0,s.MZ)()],A.prototype,"extraActions",void 0),A=R([(0,s.EM)("textedit-element")],A);var B=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let q=class extends s.WF{constructor(){super(...arguments),this.drawables=[]}confirmDelete(){v.confirm(`${this.drawables.length} selected items`).then(t=>{t&&g.Qb.removeDrawables(this.canvas,this.drawables,"selection.delete")})}cloneSelection(){const t=this.canvas.getActiveProjection().sizeToLocal(o.A.cssPx(20));g.Qb.cloneDrawables(this.canvas,this.drawables,t,t,"selection.clone")}transform(t){if(!this.drawables.length)return;const e=u.F.combineAll(this.drawables.map(t=>t.aabb())),i=e.centerX,s=e.centerY;g.Qb.mutateDrawables(this.canvas,this.drawables,`selection.${t}`,e=>{k(this.canvas,e,t,i,s)})}render(){return s.qy`
            <div class="toolButtonRow">
                <button class="iconButton deleteIconButton" @click=${()=>this.confirmDelete()} title="Delete Selection" aria-label="Delete Selection">${h.fy}</button>
                <button class="iconButton" @click=${()=>this.cloneSelection()} title="Clone Selection" aria-label="Clone Selection">${h.Tq}</button>
                <button class="iconButton" @click=${()=>this.transform("rotateCCW")} title="Rotate CCW">${h.Ex}</button>
                <button class="iconButton" @click=${()=>this.transform("rotateCW")} title="Rotate CW">${h.dk}</button>
                <button class="iconButton" @click=${()=>this.transform("flipX")} title="Flip X">${h.Z7}</button>
                <button class="iconButton" @click=${()=>this.transform("flipY")} title="Flip Y">${h.Cs}</button>
                ${this.extraActions||s.qy``}
            </div>
        `}createRenderRoot(){return this}};B([(0,s.MZ)()],q.prototype,"drawables",void 0),B([(0,s.MZ)()],q.prototype,"canvas",void 0),B([(0,s.MZ)()],q.prototype,"extraActions",void 0),q=B([(0,s.EM)("multipleedit-element")],q);var E=i(1730),S=i(7122),L=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};function I(t){return Math.round(100*t)/100+" mm"}let T=class extends s.WF{constructor(){super(...arguments),this.unsubscribeHistory=null,this.unsubscribeSelect=null}connectedCallback(){super.connectedCallback(),this.unsubscribeHistory=g.Qb.subscribe(()=>{this.requestUpdate()}),this.unsubscribeSelect=S.L.register(()=>this.requestUpdate(),()=>this.requestUpdate())}disconnectedCallback(){this.unsubscribeHistory&&(this.unsubscribeHistory(),this.unsubscribeHistory=null),this.unsubscribeSelect&&(this.unsubscribeSelect(),this.unsubscribeSelect=null),super.disconnectedCallback()}rotateChip(t){this.canvas&&this.node&&(g.Qb.rotateChip(this.canvas,this.node,t),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}flipChip(t){this.canvas&&this.node&&(g.Qb.flipChip(this.canvas,this.node,t),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}resetOrientation(){this.canvas&&this.node&&(g.Qb.resetChipOrientation(this.canvas,this.node),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}focusChip(){this.canvas&&this.node&&(this.canvas.focusWorldAABB(this.node.getEffectiveWorldAABB()||this.node.getWorldAABB()),this.canvas.getElement().focus({preventScroll:!0}))}removeChip(){if(!this.canvas||!this.node||!this.canvas.canRemoveChipNode(this.node))return;const t=this.node.chip.listname||this.node.chip.name;v.confirm(t).then(t=>{t&&this.canvas&&this.node&&g.Qb.removeChipNode(this.canvas,this.node)})}toggleFixed(t){this.canvas&&this.node&&(g.Qb.setChipFixed(this.canvas,this.node,t),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}toggleListed(t){this.canvas&&this.node&&(g.Qb.setChipListed(this.canvas,this.node,t),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}resetPosition(){this.canvas&&this.node&&!this.node.fixed&&(g.Qb.resetChipPosition(this.canvas,this.node),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}setScale(t){this.canvas&&this.node&&!this.node.fixed&&(g.Qb.setChipScale(this.canvas,this.node,t),this.requestUpdate())}resetScale(){this.canvas&&this.node&&!this.node.fixed&&(g.Qb.resetChipScale(this.canvas,this.node),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}selectMask(t){this.canvas&&this.node&&t&&(this.canvas.setActiveNode(this.node),S.L.select(S.l.POLYLINE,t),this.canvas.getElement().focus({preventScroll:!0}))}deleteMask(t){this.canvas&&t&&(g.Qb.removeDrawables(this.canvas,[t],"mask.delete"),this.requestUpdate())}render(){if(!this.node)return s.qy``;const{chip:t,chipScale:e,transform:i}=this.node,n=!!this.node.fixed,o=!!this.canvas&&this.canvas.canRemoveChipNode(this.node),a=!1!==this.node.listed,l=!!this.canvas&&this.canvas.canSetChipListed(this.node,!1),r=a&&!l,c=i.rotation,d=i.flipX,p=!(1&~c),u=p?e.heightMm:e.widthMm,b=p?e.widthMm:e.heightMm,v=p?t.height:t.width,g=p?t.width:t.height,y=this.node.getWorldAABB(),f=Math.abs(y.x1)<=1e-4&&Math.abs(y.y1)<=1e-4,m=i.scale,k=Math.abs(m-1)>E.XI,$=u*m,x=b*m,C=`${90*c}°${d?" · Mirrored":""}`,w=`${Math.round(100*y.x1)/100}, ${Math.round(100*y.y1)/100} mm`;return s.qy`
            <div class="toolButtonRow chipToolButtonRow">
                <button class="iconButton" type="button" title="Rotate chip 90° CCW" aria-label="Rotate chip 90° CCW"
                    ?disabled=${n}
                    @click=${()=>this.rotateChip(-1)}>${h.Ex}</button>
                <button class="iconButton" type="button" title="Rotate chip 90° CW" aria-label="Rotate chip 90° CW"
                    ?disabled=${n}
                    @click=${()=>this.rotateChip(1)}>${h.dk}</button>
                <button class="iconButton" type="button" title="Flip X" aria-label="Flip X"
                    ?disabled=${n}
                    @click=${()=>this.flipChip("x")}>${h.Z7}</button>
                <button class="iconButton" type="button" title="Flip Y" aria-label="Flip Y"
                    ?disabled=${n}
                    @click=${()=>this.flipChip("y")}>${h.Cs}</button>
                <button class="iconButton chipResetRotationButton" type="button" title="Reset rotation and mirror" aria-label="Reset rotation and mirror"
                    ?disabled=${n||0===c&&!d}
                    @click=${()=>this.resetOrientation()}>0°</button>
                <button class="iconButton selectionFocusButton" type="button" title="Focus chip" aria-label="Focus chip"
                    @click=${()=>this.focusChip()}>${h.GR}</button>
                <button class="iconButton deleteIconButton" type="button"
                    ?disabled=${!o}
                    title=${o?"Remove chip from canvas":"Cannot remove the last chip"}
                    aria-label="Remove chip from canvas"
                    @click=${()=>this.removeChip()}>${h.fy}</button>
            </div>
            <div class="chipEditInfo">
                <div class="chipEditRow">
                    <span class="chipEditLabel">Chip</span>
                    <strong class="chipEditValue" title=${t.listname||t.name}>${t.listname||t.name}</strong>
                </div>
                ${e.isPhysical?s.qy`
                    <div class="chipEditRow" title=${k?`Scaled die size (original: ${I(u)} × ${I(b)})`:""}>
                        <span class="chipEditLabel">Die Size</span>
                        <strong class="chipEditValue">${I($)} × ${I(x)}</strong>
                    </div>
                `:s.qy``}
                <div class="chipEditRow">
                    <span class="chipEditLabel">Image</span>
                    <strong class="chipEditValue">${v} × ${g} px</strong>
                </div>
                <div class="chipEditRow">
                    <span class="chipEditLabel">Orientation</span>
                    <strong class="chipEditValue">${C}</strong>
                </div>
                <div class="chipEditRow">
                    <span class="chipEditLabel">Position</span>
                    <span class="chipEditValueWithAction">
                        <strong class="chipEditValue">${w}</strong>
                        <button
                            class="chipInlineResetBtn"
                            type="button"
                            title="Reset position to origin (0, 0)"
                            aria-label="Reset position to origin"
                            ?disabled=${n||f}
                            @click=${()=>this.resetPosition()}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                                <path d="M3 3v5h5"/>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="chipEditRow" title="Scale multiplier anchored at visible top-left (for aligning dieshots across process nodes)">
                    <span class="chipEditLabel">Scale</span>
                    <span class="chipEditValueWithAction">
                        <number-input
                            .value=${m}
                            .min=${E.Rp}
                            .max=${E.dq}
                            .stepUnit=${"scale"}
                            .sigFigs=${4}
                            .compact=${!0}
                            .inputWidth=${58}
                            .emptyFallback=${"revert"}
                            .disabled=${n}
                            .ariaLabelText=${"Chip scale multiplier"}
                            .onChange=${t=>this.setScale(t)}
                        ></number-input>
                        <span class="chipScaleSuffix">×</span>
                        <button
                            class="chipInlineResetBtn"
                            type="button"
                            title="Reset scale to 1×"
                            aria-label="Reset scale to 1x"
                            ?disabled=${n||!k}
                            @click=${()=>this.resetScale()}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                                <path d="M3 3v5h5"/>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="chipEditRow" title="Lock chip position and orientation">
                    <span class="chipEditLabel">Fixed</span>
                    <tristate-checkbox
                        .state=${n?"all":"none"}
                        .onChange=${t=>this.toggleFixed("all"===t)}
                    ></tristate-checkbox>
                </div>
                <div class="chipEditRow" title=${r?"Show this annotation when browsing this chip (Chip -> Annotation list). At least one chip must remain listed.":"Show this annotation when browsing this chip (Chip -> Annotation list)"}>
                    <span class="chipEditLabel">Listed</span>
                    <tristate-checkbox
                        .state=${a?"all":"none"}
                        .disabled=${r}
                        .onChange=${t=>this.toggleListed("all"===t)}
                    ></tristate-checkbox>
                </div>
            </div>
            <div class="chipMasksSection">
                <div class="chipMasksHeader">
                    <span>Masks (${this.node.masks.length})</span>
                    <span class="chipMasksAddActions">
                        <button class="chipMaskAddBtn" type="button" title="Add mask polygon (4)" aria-label="Add mask polygon"
                            @click=${()=>{var t;return null===(t=this.onCreateMaskPolyline)||void 0===t?void 0:t.call(this,this.node)}}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 18 5-11 6 4 5-7"/></svg>
                        </button>
                        <button class="chipMaskAddBtn" type="button" title="Add mask rectangle (5)" aria-label="Add mask rectangle"
                            @click=${()=>{var t;return null===(t=this.onCreateMaskRect)||void 0===t?void 0:t.call(this,this.node)}}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="1"/></svg>
                        </button>
                    </span>
                </div>
                ${0===this.node.masks.length?s.qy`
                    <div class="chipMasksEmpty">No masks (full chip visible)</div>
                `:s.qy`
                    <div class="chipMasksList">
                        ${this.node.masks.map((t,e)=>s.qy`
                            <div class="chipMaskRow">
                                <button class="chipMaskSelectBtn" type="button" @click=${()=>this.selectMask(t)}>
                                    Mask ${e+1}
                                </button>
                                <button class="chipMaskDeleteBtn" type="button" title="Delete Mask" aria-label="Delete Mask"
                                    @click=${()=>this.deleteMask(t)}>${h.fy}</button>
                            </div>
                        `)}
                    </div>
                `}
            </div>
        `}createRenderRoot(){return this}};L([(0,s.MZ)()],T.prototype,"node",void 0),L([(0,s.MZ)()],T.prototype,"canvas",void 0),L([(0,s.MZ)()],T.prototype,"onCreateMaskPolyline",void 0),L([(0,s.MZ)()],T.prototype,"onCreateMaskRect",void 0),T=L([(0,s.EM)("chipedit-element")],T);var D=i(1278),P=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};const U=s.qy`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>`;let O=class extends s.WF{constructor(){super(...arguments),this.focusedChipId=null,this.dragChipId=null,this.dropTargetId=null,this.dropPlaceAfter=!1,this.unsubscribeHistory=null,this.unsubscribeSelect=null}connectedCallback(){super.connectedCallback(),this.unsubscribeHistory=g.Qb.subscribe(()=>this.requestUpdate()),this.unsubscribeSelect=S.L.register(()=>this.requestUpdate(),()=>this.requestUpdate())}disconnectedCallback(){this.unsubscribeHistory&&(this.unsubscribeHistory(),this.unsubscribeHistory=null),this.unsubscribeSelect&&(this.unsubscribeSelect(),this.unsubscribeSelect=null),super.disconnectedCallback()}selectChip(t){this.canvas&&t&&(this.canvas.setActiveNode(t),S.L.select(S.l.CHIP,t),this.canvas.getElement().focus({preventScroll:!0}))}clearDragState(){(this.dragChipId||this.dropTargetId)&&(this.dragChipId=null,this.dropTargetId=null,this.dropPlaceAfter=!1,this.requestUpdate())}onRowDragStart(t,e){this.dragChipId=e.id,this.dropTargetId=null,this.dropPlaceAfter=!1,t.dataTransfer&&(t.dataTransfer.effectAllowed="move",t.dataTransfer.setData("text/plain",e.id)),this.requestUpdate()}onRowDragOver(t,e){if(!this.dragChipId||this.dragChipId===e.id)return;t.preventDefault(),t.dataTransfer&&(t.dataTransfer.dropEffect="move");const i=t.currentTarget.getBoundingClientRect(),s=t.clientY>i.top+i.height/2;this.dropTargetId===e.id&&this.dropPlaceAfter===s||(this.dropTargetId=e.id,this.dropPlaceAfter=s,this.requestUpdate())}onRowDragLeave(t,e){if(this.dropTargetId!==e.id)return;const i=t.relatedTarget,s=t.currentTarget;i&&s.contains(i)||(this.dropTargetId=null,this.dropPlaceAfter=!1,this.requestUpdate())}onRowDrop(t,e,i){var s;t.preventDefault();const n=this.dragChipId||(null===(s=t.dataTransfer)||void 0===s?void 0:s.getData("text/plain"))||null,o=this.dropPlaceAfter;if(this.dragChipId=null,this.dropTargetId=null,this.dropPlaceAfter=!1,!this.canvas||!n||n===e.id)return void this.requestUpdate();const a=i.findIndex(t=>t.id===n),l=i.findIndex(t=>t.id===e.id),r=(0,D.c)(i.length,a,l,o);if(null!==r){const t=i[a];g.Qb.reorderChipNode(this.canvas,t,r)}this.requestUpdate()}render(){const t=this.canvas?this.canvas.getNodes():[];if(0===t.length)return s.qy``;const e=t.slice().reverse(),i=e.length>1,n=i?"Drag to reorder":this.focusedChipId?"":"Click a chip to edit / mask";return s.qy`
            <div class="chipListSection">
                <div class="chipListHeader">
                    <span>Chips (${t.length})</span>
                    ${n?s.qy`<span class="chipListHint">${n}</span>`:s.qy``}
                </div>
                <div class="chipListItems">
                    ${e.map(t=>{const n=t.id===this.focusedChipId,o=t.chip.listname||t.chip.name,a=t.hasHiddenMaskClip(),r=Math.abs(t.transform.scale-1)>E.XI,c=this.dragChipId===t.id,h=this.dropTargetId===t.id?this.dropPlaceAfter?"drop-after":"drop-before":"";return s.qy`
                            <button
                                class="chipListRow ${n?"active":""} ${i?"draggable":""} ${c?"dragging":""} ${h}"
                                type="button"
                                draggable=${i?"true":"false"}
                                title=${i?`${o} (drag to change Z-order)`:o}
                                @click=${()=>this.selectChip(t)}
                                @dragstart=${i?e=>this.onRowDragStart(e,t):null}
                                @dragover=${i?e=>this.onRowDragOver(e,t):null}
                                @dragleave=${i?e=>this.onRowDragLeave(e,t):null}
                                @drop=${i?i=>this.onRowDrop(i,t,e):null}
                                @dragend=${i?()=>this.clearDragState():null}>
                                <span class="chipListRowMain">
                                    ${i?s.qy`<span class="chipListGrip" aria-hidden="true">${U}</span>`:s.qy``}
                                    <span class="chipListName">${o}</span>
                                </span>
                                <span class="chipListBadges">
                                    ${t.listed?s.qy``:s.qy`<span class="chipListBadge" title="Hidden from this chip's annotation list (Chip -> Annotation lookup skips this chip)">Unlisted</span>`}
                                    ${r?s.qy`<span class="chipListBadge" title="Chip scale multiplier">${(0,l.Im)(t.transform.scale,3)}×</span>`:s.qy``}
                                    ${t.masks.length>0?s.qy`<span class="chipListBadge">${t.masks.length} ${1===t.masks.length?"Mask":"Masks"}</span>`:s.qy``}
                                    ${t.fixed?s.qy`<span class="chipListBadge">Fixed</span>`:s.qy``}
                                    ${a?s.qy`<span class="chipListBadge warn" title="Enabled masks lie outside this chip">Hidden</span>`:s.qy``}
                                </span>
                            </button>
                        `})}
                </div>
            </div>
        `}createRenderRoot(){return this}};P([(0,s.MZ)()],O.prototype,"canvas",void 0),P([(0,s.MZ)()],O.prototype,"focusedChipId",void 0),O=P([(0,s.EM)("chiplist-element")],O);var F=i(3238);function Q(t){return String(Math.round(100*t)/100)}class W extends s.WF{constructor(){super(...arguments),this.lastRectKey="",this.syncFromCanvas=()=>{const t=this.frame,e=t?[t.x1,t.y1,t.x2,t.y2].map(t=>t.toFixed(4)).join(","):"";e!==this.lastRectKey&&(this.lastRectKey=e,this.requestUpdate())}}get frame(){var t,e;return this.isExport?null===(t=this.canvas)||void 0===t?void 0:t.getExportRect():null===(e=this.canvas)||void 0===e?void 0:e.getCameraRect()}connectedCallback(){super.connectedCallback(),this.unsubscribeHistory=g.Qb.subscribe(this.syncFromCanvas),this.observeCanvas()}updated(t){t.has("canvas")&&this.observeCanvas()}disconnectedCallback(){var t,e;null===(t=this.unsubscribeHistory)||void 0===t||t.call(this),null===(e=this.unsubscribeRender)||void 0===e||e.call(this),super.disconnectedCallback()}observeCanvas(){var t,e;null===(t=this.unsubscribeRender)||void 0===t||t.call(this),this.isConnected&&(this.unsubscribeRender=null===(e=this.canvas)||void 0===e?void 0:e.registerAfterRender(this.syncFromCanvas))}setFromCurrentView(){var t;const e=null===(t=this.canvas)||void 0===t?void 0:t.getVisibleWorldAABB();if(!e)return;const i=(0,F.Ky)(e);this.isExport?g.Qb.setExportView(this.canvas,i,"exportView.setFromView"):g.Qb.setCamera(this.canvas,i,"camera.setFromView"),this.canvas.getElement().focus({preventScroll:!0})}renderFrameInfo(t){const e=t.x2-t.x1,i=t.y2-t.y1,n=i>0?Math.round(e/i*100)/100:0;return s.qy`
            <div class="chipEditInfo">
                <div class="chipEditRow">
                    <span class="chipEditLabel">Frame</span>
                    <strong class="chipEditValue">${Q(e)} × ${Q(i)} mm</strong>
                </div>
                <div class="chipEditRow">
                    <span class="chipEditLabel">Aspect</span>
                    <strong class="chipEditValue">${n} : 1</strong>
                </div>
                <div class="chipEditRow">
                    <span class="chipEditLabel">Origin</span>
                    <strong class="chipEditValue">${Q(t.x1)}, ${Q(t.y1)} mm</strong>
                </div>
            </div>
        `}createRenderRoot(){return this}}!function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);o>3&&a&&Object.defineProperty(e,i,a)}([(0,s.MZ)()],W.prototype,"canvas",void 0);let V=class extends W{constructor(){super(...arguments),this.isExport=!1}previewCamera(){this.canvas&&(this.canvas.focusCamera(),this.canvas.getElement().focus({preventScroll:!0}))}clearCamera(){this.canvas&&(g.Qb.setCamera(this.canvas,null,"camera.clear"),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}render(){const t=this.frame,e=!!t;return s.qy`
            <div class="toolButtonRow cameraActionRow">
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    title="Set initial view to current viewport"
                    @click=${()=>this.setFromCurrentView()}
                >Current View</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!e}
                    title="Preview initial view"
                    @click=${()=>this.previewCamera()}
                >Preview</button>
                <button
                    class="iconButton deleteIconButton"
                    type="button"
                    ?disabled=${!e}
                    title="Clear initial view"
                    aria-label="Clear initial view"
                    @click=${()=>this.clearCamera()}
                >${h.fy}</button>
            </div>
            ${e?this.renderFrameInfo(t):s.qy`
                <div class="cameraEmptyHint">Drag on the canvas to draw an initial view frame, or click Current View.</div>
            `}
        `}};V=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a}([(0,s.EM)("cameraedit-element")],V);var Z=i(7500),j=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let H=class extends W{constructor(){super(...arguments),this.isExport=!0}setFromInitialView(){if(!this.canvas)return;const t=this.canvas.getCameraRect();t&&(g.Qb.setExportView(this.canvas,t,"exportView.setFromInitialView"),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}fitContentBounds(){if(!this.canvas)return;const t=this.canvas.getExportContentWorldAABB();if(!t)return;const e=(0,Z.aQ)((0,F.Ky)(t),Z.KD);g.Qb.setExportView(this.canvas,e,"exportView.fitContent"),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate()}previewExportRect(){this.canvas&&(this.canvas.focusExportRect(),this.canvas.getElement().focus({preventScroll:!0}))}clearExportRect(){this.canvas&&(g.Qb.setExportView(this.canvas,null,"exportView.clear"),S.L.deselect(S.l.EXPORT_VIEW),this.canvas.getElement().focus({preventScroll:!0}),this.requestUpdate())}render(){const t=this.frame,e=!!t,i=!(!this.canvas||!this.canvas.getCameraRect()),n=!!(this.canvas&&this.canvas.getNodes().length>0)||!!(this.canvas&&this.canvas.env.polylines.length+this.canvas.env.texts.length>0);return s.qy`
            <button
                class="exportViewPrimaryBtn"
                type="button"
                ?disabled=${!e}
                title=${e?"Configure resolution, layers, and export image":"Define an Export View frame first"}
                @click=${()=>{var t;return null===(t=this.onOpenExportDialog)||void 0===t?void 0:t.call(this)}}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
                <span>Export Image...</span>
            </button>
            <div class="toolButtonRow cameraActionRow exportViewActionRow">
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    title="Set export view to current viewport"
                    @click=${()=>this.setFromCurrentView()}
                >Current View</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!i}
                    title=${i?"Copy frame from Initial View":"No Initial View defined"}
                    @click=${()=>this.setFromInitialView()}
                >Initial</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!n}
                    title="Fit Export View to chips and annotations (+0.5 mm)"
                    @click=${()=>this.fitContentBounds()}
                >Fit</button>
                <button
                    class="configButton cameraActionButton"
                    type="button"
                    ?disabled=${!e}
                    title="Zoom viewport to Export View"
                    @click=${()=>this.previewExportRect()}
                >Preview</button>
                <button
                    class="iconButton deleteIconButton"
                    type="button"
                    ?disabled=${!e}
                    title="Clear Export View"
                    aria-label="Clear Export View"
                    @click=${()=>this.clearExportRect()}
                >${h.fy}</button>
            </div>
            ${e?this.renderFrameInfo(t):s.qy`
                <div class="cameraEmptyHint">Drag on the canvas to draw an export frame, or click Fit / Current View.</div>
            `}
        `}};j([(0,s.MZ)()],H.prototype,"onOpenExportDialog",void 0),H=j([(0,s.EM)("exportviewedit-element")],H)},1780(t,e,i){var s=i(7349),n=function(t,e,i,s){var n,o=arguments.length,a=o<3?e:null===s?s=Object.getOwnPropertyDescriptor(e,i):s;if("object"==typeof Reflect&&"function"==typeof Reflect.decorate)a=Reflect.decorate(t,e,i,s);else for(var l=t.length-1;l>=0;l--)(n=t[l])&&(a=(o<3?n(a):o>3?n(e,i,a):n(e,i))||a);return o>3&&a&&Object.defineProperty(e,i,a),a};let o=class extends s.WF{updated(){var t,e;this.tabIndex=this.disabled?-1:0,this.setAttribute("role","checkbox"),this.setAttribute("aria-checked","some"===this.state?"mixed":String("all"===this.state)),this.setAttribute("aria-disabled",String(this.disabled));const i=this.label||(null===(e=null===(t=this.previousElementSibling)||void 0===t?void 0:t.textContent)||void 0===e?void 0:e.trim());i&&this.setAttribute("aria-label",i)}constructor(){super(),this.state="none",this.label="",this.disabled=!1,this.addEventListener("keydown",t=>{" "!==t.key&&"Enter"!==t.key||(t.preventDefault(),t.stopPropagation(),t.repeat||this.toggle())})}toggle(){if(this.disabled)return;const t="all"===this.state?"none":"all";this.onChange?this.onChange(t):this.state=t}getSvg(){return"none"===this.state?s.qy``:"some"===this.state?s.qy`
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
        `}};o.styles=s.AH`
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
    `,n([(0,s.MZ)()],o.prototype,"state",void 0),n([(0,s.MZ)()],o.prototype,"label",void 0),n([(0,s.MZ)()],o.prototype,"onChange",void 0),n([(0,s.MZ)({type:Boolean,reflect:!0})],o.prototype,"disabled",void 0),o=n([(0,s.EM)("tristate-checkbox")],o)}}]);