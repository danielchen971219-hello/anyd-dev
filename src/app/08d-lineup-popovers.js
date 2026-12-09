/* ===== BEGIN 08d-lineup-popovers.js ===== */
/* AnyD 应用模块 · 08d-lineup-popovers.js — 价格档、筛选、卡片设置、布局、聚光灯、导出与 3D 浮层 */
/* ---------- 视图 1：二维对阵图 ---------- */
const LU_PRICE_NUMBER=new Intl.NumberFormat('en-US',{maximumFractionDigits:20});
function luBandLabel(band){
  if(!band) return '';
  if(band.lo==null&&band.hi==null) return String(band.label||'');
  if(band.lo==null) return `≤ €${LU_PRICE_NUMBER.format(band.hi)}`;
  if(band.hi==null) return `> €${LU_PRICE_NUMBER.format(band.lo)}`;
  return `€${LU_PRICE_NUMBER.format(band.lo)}–${LU_PRICE_NUMBER.format(band.hi)}`;
}

function luBandInfoBtnLabel(lu,matrix){
  const bi=luBandInfo(lu);
  const head=luRowAxis(lu)==='price'?'价格档信息':'行头信息';
  if(!bi.fields.length) return `${head} · 极简 ▾`;
  return `${head} · ${bi.fields.length}项 ▾`;
}

/* 可自由选择更换的价格档 / 行头信息配置浮层（Web、PNG、PPTX 实时同步） */
function openLineupBandInfoPop(anchor,lu,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide lu-bi-pop');
  const apply=next=>{
    setLuBandInfo(lu,next);
    renderLineupTab();
    draw();
    const cur=$('#luLayoutBtn')||$('#luBandInfoBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const bi=luBandInfo(lu);
    const rowLbl=AnyDLineup.axisLabelOf(luRowAxis(lu));
    if(opt.tabBar) p.append(opt.tabBar('row'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`${rowLbl}信息内容`),
      h('span',{class:'lu-exp-meta'},`已选 ${bi.fields.length}/4 项 · Web/PNG/PPT 同步`)));
    const body=h('div',{class:'pop-b lu-sp-body'});

    // 快捷预设
    const presetRow=h('div',{class:'lu-sp-grp'},
      h('span',{class:'lu-sp-lab'},'快捷方案'),
      h('div',{class:'lu-pp-chips'},...Object.entries(AnyDLineup.BAND_INFO_PRESETS).map(([pid,pr])=>{
        const same=bi.showBar===!!pr.showBar&&bi.fields.length===pr.fields.length&&bi.fields.every((x,i)=>x===pr.fields[i]);
        return h('button',{type:'button',class:'chipb'+(same?' on':''),onclick:()=>apply(pid)},pr.label);
      })));

    // 11 项自由勾选（最多 4 项，点击添加/移除，可按先后顺序排布）
    const fieldGrid=h('div',{class:'lu-bi-fields'});
    AnyDLineup.BAND_INFO_FIELDS.forEach(f=>{
      const idx=bi.fields.indexOf(f.id);
      const on=idx>=0;
      const needEur=(f.id==='mktShareE'||f.id==='mktE'||f.id==='focusShareE'||f.id==='yoyE'||f.id==='asp');
      if(needEur&&DS&&!DS.cols.EUR) return;
      fieldGrid.append(h('button',{
        type:'button',
        class:'lu-bi-chip'+(on?' on':''),
        'aria-pressed':String(on),
        onclick:()=>{
          let next=bi.fields.slice();
          if(on){ next=next.filter(x=>x!==f.id); }
          else{
            if(next.length>=4){ toast('行头信息最多同时展示 4 项，请先取消一项再选'); return; }
            next.push(f.id);
          }
          apply({fields:next, showBar:bi.showBar});
        },
      },
        on?h('em',{class:'lu-bi-ord'},String(idx+1)):h('em',{class:'lu-bi-ord'},'＋'),
        h('span',null,f.label),
        h('small',null,f.sample)));
    });

    const barTog=h('button',{
      type:'button',
      class:'lu-exp-chip'+(bi.showBar?' on':''),
      'aria-pressed':String(!!bi.showBar),
      onclick:()=>apply({fields:bi.fields, showBar:!bi.showBar}),
    },h('i',{class:'lu-tog-st'}),'显示大盘占比进度条');

    body.append(
      presetRow,
      h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'自定义指标（点选增删，数字为展示顺序，最多 4 项）'),
        fieldGrid),
      h('div',{class:'lu-cp-row'},barTog,h('span',{class:'lu-inline-pop-hint'},'仅选额口径时进度条自动切为销额')));

    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'lu-inline-pop-hint'},'点矩阵左上角列头也可随时切换'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>apply(AnyDLineup.DEFAULT_BAND_INFO)},'恢复默认'));
    p.append(body,foot);
    placePop(p,$('#luLayoutBtn')||$('#luBandInfoBtn')||anchor);
  };
  draw();
}

/* 对阵专属独立多维筛选浮层：双标签（品类与品牌 / 产品规格与更多） */
function openLineupFilterPop(anchor,lu){
  const p=openPop(anchor,'wide lu-fp-pop');
  const qMap={};
  let activeTab='basic';
  const initF=normLineupFilters(lu.filters);
  const extraOrder=[...new Set([
    ...Object.keys(initF.extra||{}),
    ...Object.keys(initF.ranges||{}).filter(fk=>!LU_PINNED_FIELD_SET.has(fk)),
  ])];
  const baseMr=withLineupScope(lu,cfg=>modelRank(cfg,[]),{ignoreFilters:true});
  const baseRows=(baseMr&&baseMr.rows)||[];

  const applyFilters=(nextFilters,nextFocus,undoLabel)=>{
    const prevKey=JSON.stringify(normLineupFilters(lu.filters));
    const cleanNext=normLineupFilters(nextFilters);
    const filtersChanged=prevKey!==JSON.stringify(cleanNext);
    luPushUndo(undoLabel||'调整对阵筛选');
    lu.filters=cleanNext;
    if(nextFocus!==undefined) lu.focus=String(nextFocus||'').trim();
    if(filtersChanged){
      luAfterDimensionChange(lu,undoLabel||'已更新对阵筛选');
    }else{
      LINEUP_SEL.clear();
      LINEUP_PK_ORDER=[];
      LINEUP_PK_HIDDEN.clear();
      saveLineups();
      renderLineupTab();
    }
    draw();
    const cur=$('#luFilterBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };

  const countBy=(rows,getter)=>{
    const m=new Map();
    for(const r of rows){
      const k=String(getter(r)||'').trim();
      if(!k||k===EMPTY||k==='other') continue;
      m.set(k,(m.get(k)||0)+(r.u||0));
    }
    return [...m.entries()].sort((a,b)=>b[1]-a[1]);
  };

  const getFieldEntries=fk=>{
    const fd=typeof F==='function'?F(fk):null;
    if(!fd) return [];
    const vs=withLineupScope(lu,cfg=>valueShares(cfg,fk));
    if(!vs||!vs.d) return [];
    const {d,cnt}=vs;
    const rows=[];
    for(let c=0;c<d.labels.length;c++){
      const lab=String(d.labels[c]==null?'':d.labels[c]).trim();
      const u=cnt[c]||0;
      if(!lab||lab===EMPTY||lab===OTHER||lab.toLowerCase()==='other'||!(u>0)) continue;
      rows.push([lab,u,d.rank?d.rank[c]:c]);
    }
    rows.sort(d.ord?(a,b)=>a[2]-b[2]:(a,b)=>b[1]-a[1]);
    return rows.map(([lab,u])=>[lab,u]);
  };

  const draw=(focusFk)=>{
    const prevScroll=$('.lu-fp-body',p)?.scrollTop||0;
    p.innerHTML='';
    const f=normLineupFilters(lu.filters);
    const foc=luEffectiveFocus(lu);
    const curMr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
    const hitModels=(curMr&&curMr.rows.length)||0;
    const hitUnits=(curMr&&curMr.rows.reduce((s,r)=>s+(r.u||0),0))||0;
    const tabCnt=luFilterTabCounts(lu);

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'对阵筛选（独立于分析页）'),
      h('span',{class:'lu-exp-meta'},`命中 ${nf0.format(hitModels)} 款 · ${AnyDLineup.formatUnitsShort(hitUnits)} 台`)));

    const tabs=h('div',{class:'lu-fp-tabs',role:'tablist'},
      h('button',{
        type:'button',role:'tab','data-tab':'basic',
        class:'lu-fp-tab'+(activeTab==='basic'?' on':''),
        onclick:()=>{ activeTab='basic'; draw(); placePop(p,$('#luFilterBtn')||anchor); },
      },'品类与品牌',tabCnt.basic?h('em',{class:'lu-fp-badge'},String(tabCnt.basic)):null),
      h('button',{
        type:'button',role:'tab','data-tab':'spec',
        class:'lu-fp-tab'+(activeTab==='spec'?' on':''),
        onclick:()=>{ activeTab='spec'; draw(); placePop(p,$('#luFilterBtn')||anchor); },
      },'产品规格与更多',tabCnt.spec?h('em',{class:'lu-fp-badge'},String(tabCnt.spec)):null));
    p.append(tabs);

    const body=h('div',{class:'pop-b lu-fp-body'});

    const mkSec=({key,fk,label,entries,displayFn,searchable,removable})=>{
      const isPinned=!!key;
      const selected=new Set(isPinned?(f[key]||[]):(f.extra[fk]||[]));
      const curRange=fk?f.ranges[fk]:null;
      const fd=fk&&typeof F==='function'?F(fk):null;
      const isNum=!!(fd&&fd.kind==='num');
      if(!entries.length&&!selected.size&&!curRange&&!isNum&&!removable) return null;

      const merged=[...entries];
      selected.forEach(v=>{ if(!merged.some(([k])=>k===v)) merged.unshift([v,0]); });
      const qKey=key||fk;
      const qStr=searchable?(qMap[qKey]||'').trim().toLowerCase():'';
      const shown=qStr?merged.filter(([k])=>String(k).toLowerCase().includes(qStr)):merged.slice(0,searchable?18:24);

      const activeBadge=curRange
        ?h('em',{class:'lu-fp-cnt'},luFormatRange(fk,curRange))
        :(selected.size?h('em',{class:'lu-fp-cnt'},`已选 ${selected.size}`):null);

      const clearThis=()=>{
        const nf=normLineupFilters(lu.filters);
        if(isPinned) nf[key]=[];
        else if(fk&&nf.extra) delete nf.extra[fk];
        if(fk&&nf.ranges) delete nf.ranges[fk];
        applyFilters(nf,undefined,`清空${label}筛选`);
      };

      const hd=h('div',{class:'lu-fp-sh'},
        h('span',{class:'lu-sp-lab'},label,activeBadge),
        h('span',{class:'lu-fp-sh-acts'},
          (selected.size||curRange)?h('button',{type:'button',class:'link',onclick:clearThis},'不限'):null,
          removable?h('button',{type:'button',class:'link muted',onclick:()=>{
            const i=extraOrder.indexOf(fk); if(i>=0) extraOrder.splice(i,1);
            if(selected.size||curRange){ clearThis(); } else { draw(); placePop(p,$('#luFilterBtn')||anchor); }
          }},'移除'):null));

      let searchInp=null;
      if(searchable&&merged.length>12){
        searchInp=h('input',{class:'inp sm lu-fp-search','data-fk':qKey,value:qMap[qKey]||'',placeholder:`搜${label}（共 ${merged.length} 项）…`});
        searchInp.oninput=()=>{
          qMap[qKey]=searchInp.value;
          draw(qKey);
        };
      }
      const chips=merged.length?h('div',{class:'lu-fp-chips'},
        h('button',{type:'button',class:'chipb'+(!selected.size&&!curRange?' on':''),onclick:()=>{
          if(!selected.size&&!curRange) return;
          clearThis();
        }},'全部'),
        ...shown.map(([val])=>{
          const on=selected.has(val);
          return h('button',{
            type:'button',
            class:'chipb'+(on?' on':''),
            onclick:()=>{
              const nf=normLineupFilters(lu.filters);
              if(fk&&nf.ranges) delete nf.ranges[fk];
              if(isPinned){
                if(on) nf[key]=nf[key].filter(x=>x!==val);
                else nf[key]=[...nf[key],val];
              }else{
                const curList=nf.extra[fk]||[];
                nf.extra[fk]=on?curList.filter(x=>x!==val):[...curList,val];
                if(!nf.extra[fk].length) delete nf.extra[fk];
              }
              applyFilters(nf,undefined,`${on?'取消':'筛选'}${label}：${displayFn?displayFn(val):val}`);
            },
          },displayFn?displayFn(val):val);
        }),
        !qStr&&merged.length>shown.length?h('span',{class:'lu-inline-pop-hint'},`+${merged.length-shown.length} 项可搜索`):null):null;

      let rangeRow=null;
      if(isNum){
        const dm=typeof numDomain==='function'?numDomain(fk):{count:0};
        const unit=(typeof UNITS_OF!=='undefined'&&UNITS_OF[fk])||'';
        const isPct=!!(fd&&fd.pct);
        const minV=curRange&&curRange.min!=null?(isPct?+(curRange.min*100).toPrecision(6):curRange.min):'';
        const maxV=curRange&&curRange.max!=null?(isPct?+(curRange.max*100).toPrecision(6):curRange.max):'';
        const minInp=h('input',{class:'inp sm',type:'number',inputmode:'decimal',step:'any',placeholder:'最小',value:String(minV),'aria-label':`${label}最小值`});
        const maxInp=h('input',{class:'inp sm',type:'number',inputmode:'decimal',step:'any',placeholder:'最大',value:String(maxV),'aria-label':`${label}最大值`});
        const errEl=h('span',{class:'lu-fp-err',hidden:true});
        const submitRange=()=>{
          const rawMin=minInp.value.trim(), rawMax=maxInp.value.trim();
          const nMin=rawMin===''?null:(isPct?Number(rawMin)/100:Number(rawMin));
          const nMax=rawMax===''?null:(isPct?Number(rawMax)/100:Number(rawMax));
          if((rawMin!==''&&!Number.isFinite(nMin))||(rawMax!==''&&!Number.isFinite(nMax))){
            errEl.textContent='请输入有效数字'; errEl.hidden=false; return;
          }
          const msg=typeof numericRangeError==='function'?numericRangeError(fk,nMin,nMax):'';
          if(msg){ errEl.textContent=msg; errEl.hidden=false; return; }
          errEl.hidden=true;
          const nf=normLineupFilters(lu.filters);
          if(isPinned) nf[key]=[];
          else if(nf.extra) delete nf.extra[fk];
          if(nMin==null&&nMax==null){
            delete nf.ranges[fk];
            applyFilters(nf,undefined,`取消${label}区间`);
          }else{
            nf.ranges[fk]={min:nMin,max:nMax};
            applyFilters(nf,undefined,`筛选${label}：${luFormatRange(fk,{min:nMin,max:nMax})}`);
          }
        };
        [minInp,maxInp].forEach(inp=>{ inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); submitRange(); } }; });
        rangeRow=h('div',{class:'lu-fp-range-wrap'},
          h('div',{class:'lu-fp-range'},
            h('span',{class:'lu-fp-rlab'},'精确区间'),
            minInp,
            h('span',{class:'lu-fp-sep'},'–'),
            maxInp,
            unit?h('span',{class:'lu-fp-unit'},isPct?'%':unit):null,
            h('button',{type:'button',class:'btn sm',onclick:submitRange},'应用'),
            dm.count?h('span',{class:'lu-fp-domain'},`${isPct?+(dm.lo*100).toPrecision(4):dm.lo}–${isPct?+(dm.hi*100).toPrecision(4):dm.hi}`):null),
          errEl);
      }
      return h('div',{class:'lu-fp-grp'},hd,searchInp,chips,rangeRow);
    };

    if(activeTab==='basic'){
      const fbList=countBy(baseRows,r=>String(r.fb||'').toUpperCase());
      const seggRows=f.fb.length?baseRows.filter(r=>f.fb.includes(String(r.fb||'').toUpperCase())):baseRows;
      const seggList=countBy(seggRows,r=>r.segg);
      const segRows=seggRows.filter(r=>!f.segg.length||f.segg.includes(String(r.segg||'')));
      const segList=countBy(segRows,r=>r.seg);
      const grpList=countBy(baseRows,r=>r.group);
      const brandRows=f.group.length?baseRows.filter(r=>f.group.includes(String(r.group||''))):baseRows;
      const brandList=countBy(brandRows,r=>r.brand);
      const fbDisp=v=>v==='FS'?'FS 自由式':v==='BI'?'BI 嵌入式':v;
      const secs=[
        mkSec({key:'fb',label:'自由 / 嵌入',entries:fbList,displayFn:fbDisp,searchable:false}),
        mkSec({key:'segg',label:'分类大类',entries:seggList,searchable:false}),
        mkSec({key:'seg',label:'细分类',entries:segList,searchable:true}),
        mkSec({key:'group',label:'集团',entries:grpList,searchable:true}),
        mkSec({key:'brand',label:'品牌',entries:brandList,searchable:true}),
      ].filter(Boolean);
      body.append(...secs);

      // 独立关注对象（我方高亮 & 价格档我方份额）
      const focPool=[...new Set([...grpList.slice(0,8).map(x=>x[0]), ...brandList.slice(0,6).map(x=>x[0])])];
      if(foc&&!focPool.includes(foc)) focPool.unshift(foc);
      body.append(h('div',{class:'lu-fp-grp'},
        h('div',{class:'lu-fp-sh'},
          h('span',{class:'lu-sp-lab'},'关注对象（我方高亮与行头份额）')),
        h('div',{class:'lu-fp-chips'},
          h('button',{type:'button',class:'chipb'+(!foc?' on':''),onclick:()=>{ if(foc) applyFilters(lu.filters,'','取消关注对象'); }},'自动'),
          ...focPool.slice(0,12).map(val=>h('button',{
            type:'button',
            class:'chipb'+(foc.toLowerCase()===val.toLowerCase()?' on':''),
            onclick:()=>applyFilters(lu.filters,foc.toLowerCase()===val.toLowerCase()?'':val,`关注对象：${val}`),
          },val)))));
    }else{
      for(const [k,lbl,fk] of LU_SPEC_FILTER_KEYS){
        if(typeof F==='function'&&!F(fk)) continue;
        const sec=mkSec({
          key:k,fk,label:lbl,
          entries:getFieldEntries(fk),
          displayFn:fk==='WIDTH'?luWidthBandLabel:null,
          searchable:fk==='LAUNCHY',
        });
        if(sec) body.append(sec);
      }
      for(const fk of extraOrder){
        if(typeof F==='function'&&!F(fk)) continue;
        const fd=F(fk);
        const sec=mkSec({
          fk,label:(fd&&(fd.sl||fd.l))||fk,
          entries:getFieldEntries(fk),
          searchable:true,
          removable:true,
        });
        if(sec) body.append(sec);
      }
      // ＋ 更多字段选择器
      if(typeof FIELDS!=='undefined'&&FIELDS&&typeof FIELDS.values==='function'){
        const used=new Set([...LU_PINNED_FIELD_SET,...LU_EXTRA_SKIP_SET,...extraOrder]);
        const groups=new Map();
        for(const fd of FIELDS.values()){
          if(!fd||fd.hide||used.has(fd.k)) continue;
          const g=fd.g||'其他字段';
          if(!groups.has(g)) groups.set(g,[]);
          groups.get(g).push(fd);
        }
        if(groups.size){
          const sel=h('select',{class:'inp sm lu-fp-add-sel','aria-label':'添加更多筛选字段'},
            h('option',{value:''},'＋ 添加更多字段（颜色 / 材质 / 门数 / 变频 / 0°保鲜…）'));
          const orderList=typeof GROUP_ORDER!=='undefined'?GROUP_ORDER:[...groups.keys()];
          for(const g of [...orderList,...[...groups.keys()].filter(x=>!orderList.includes(x))]){
            const list=groups.get(g);
            if(!list||!list.length) continue;
            const og=h('optgroup',{label:g});
            list.forEach(fd=>og.append(h('option',{value:fd.k},fd.l||fd.sl||fd.k)));
            sel.append(og);
          }
          sel.onchange=()=>{
            const fk=sel.value;
            if(!fk) return;
            if(!extraOrder.includes(fk)) extraOrder.push(fk);
            draw();
            const b=$('.lu-fp-body',p);
            if(b) b.scrollTop=b.scrollHeight;
            placePop(p,$('#luFilterBtn')||anchor);
          };
          body.append(h('div',{class:'lu-fp-add'},sel));
        }
      }
    }

    const hasAny=luFilterCount(lu)>0||!!foc;
    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'lu-inline-pop-hint'},'仅作用于当前对阵，不改动分析页'),
      h('span',{class:'sp'}),
      hasAny?h('button',{type:'button',class:'btn sm ghost',onclick:()=>applyFilters(normLineupFilters(null),'','清空对阵筛选')},'清空筛选'):null,
      h('button',{type:'button',class:'btn sm primary',onclick:closePop},'完成'));
    p.append(body,foot);
    if(prevScroll){ body.scrollTop=prevScroll; }
    if(focusFk){
      const el=$(`.lu-fp-search[data-fk="${focusFk}"]`,p);
      if(el){ el.focus(); const len=el.value.length; try{ el.setSelectionRange(len,len); }catch(_){} }
    }
    placePop(p,$('#luFilterBtn')||anchor);
  };
  draw();
}

/* 对阵页快捷搜索型号并直接加入当前阵容 */
function openLineupSearchPop(anchor,lu){
  lu=lu||activeLineup();
  const p=openPop(anchor,'wide lu-srch-pop');
  let query='';
  let allMarket=false;
  const scopedMr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  const scopedRows=(scopedMr&&scopedMr.rows)||[];
  const scopedSet=new Set(scopedRows.map(r=>r.model));
  let allRowsCache=null;
  const getAllRows=()=>{
    if(!allRowsCache){
      const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]),{ignoreFilters:true});
      allRowsCache=(mr&&mr.rows)||[];
    }
    return allRowsCache;
  };
  const hasFilter=luFilterCount(lu)>0;

  const matchRows=rows=>{
    const q=query.trim().toLowerCase();
    const toks=q?q.split(/\s+/).filter(Boolean):[];
    const list=toks.length?rows.filter(r=>{
      const hay=`${r.model} ${r.brand} ${r.group} ${r.seg} ${r.segg||''} ${r.fb||''} ${r.eec||''} ${r.launch||''}`.toLowerCase();
      return toks.every(t=>hay.includes(t));
    }):rows.slice();
    if(q){
      list.sort((a,b)=>{
        const am=String(a.model||'').toLowerCase(), bm=String(b.model||'').toLowerCase();
        const as=am===q?3:am.startsWith(q)?2:am.includes(q)?1:0;
        const bs=bm===q?3:bm.startsWith(q)?2:bm.includes(q)?1:0;
        return (bs-as)||((a.rankU||9999)-(b.rankU||9999));
      });
    }
    return list;
  };

  const addOrToggleModel=(model,isAdd)=>{
    const curLu=activeLineup();
    luPushUndo((isAdd?'加入型号：':'移出型号：')+model);
    toggleModelInLineup(curLu.id,model,true);
    if(isAdd){
      const outScope=allMarket&&hasFilter&&!scopedSet.has(model);
      toast(outScope?`已加入 ${model}（当前筛选外，调整筛选后显示）`:`已加入 ${model}`);
    }else{
      toast(`已移出 ${model}`);
    }
    draw(true);
    placePop(p,$('#luSearchBtn')||anchor);
  };

  const draw=keepFocus=>{
    const curLu=activeLineup();
    const inSet=new Set(curLu.items.flatMap(it=>it.members));
    const pool=(allMarket||!hasFilter)?(allMarket?getAllRows():scopedRows):scopedRows;
    const hits=matchRows(pool);
    const shown=hits.slice(0,30);

    p.innerHTML='';
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'搜索型号加入对阵'),
      h('span',{class:'lu-exp-meta'},`匹配 ${nf0.format(hits.length)} 款 · 已在阵容 ${inSet.size} 款`)));

    const inp=h('input',{
      id:'luSearchInput',
      class:'inp sm',
      value:query,
      placeholder:'输入型号 / 品牌 / 分类，回车加入首条…',
      'aria-label':'搜索型号',
    });
    inp.oninput=()=>{ query=inp.value; draw(true); };
    inp.onkeydown=e=>{
      if(e.key==='Enter'){
        e.preventDefault();
        const firstNew=hits.find(r=>!inSet.has(r.model));
        if(firstNew) addOrToggleModel(firstNew.model,true);
        else if(hits.length) toast('匹配型号均已在当前对阵中');
      }else if(e.key==='Escape'){
        e.preventDefault();
        closePop();
      }
    };

    const bar=h('div',{class:'lu-srch-bar'},
      inp,
      hasFilter?h('button',{
        type:'button',
        class:'chipb'+(allMarket?' on':''),
        title:'切换仅看当前筛选或全市场型号',
        onclick:()=>{ allMarket=!allMarket; draw(true); },
      },allMarket?'全市场 ✓':'仅当前筛选'):null);

    const list=h('div',{class:'lu-srch-list'});
    if(!shown.length){
      const empty=h('div',{class:'lu-srch-empty'},
        h('span',null,query.trim()?`未找到匹配「${query.trim()}」的型号`:'当前范围暂无可选型号'),
        (!allMarket&&hasFilter&&query.trim())?h('button',{
          type:'button',class:'btn sm',
          onclick:()=>{ allMarket=true; draw(true); },
        },'在全市场中搜索 →'):null);
      list.append(empty);
    }else{
      shown.forEach(r=>{
        const on=inSet.has(r.model);
        const outOfScope=allMarket&&hasFilter&&!scopedSet.has(r.model);
        const specs=[r.brand,r.seg,r.width?`${r.width}cm`:'',r.vol?`${Math.round(r.vol)}L`:'',r.eec||''].filter(Boolean);
        const actBtn=h('button',{
          type:'button',
          class:'btn sm'+(on?' on':' primary'),
          onclick:()=>addOrToggleModel(r.model,!on),
        },on?'✓ 已加入':'＋ 加入');
        list.append(h('div',{class:'lu-srch-row'+(on?' on':'')},
          h('div',{class:'lu-srch-main'},
            h('div',{class:'lu-srch-name'},
              h('b',null,r.model),
              outOfScope?h('span',{class:'lu-srch-out'},'当前筛选外'):null),
            h('div',{class:'lu-srch-sub'},specs.map(s=>h('span',{class:'lu-srch-tag'},s)))),
          h('div',{class:'lu-srch-meta'},
            h('span',null,fmt(r.asp,'eur0')),
            h('span',{class:'muted'},`${AnyDLineup.formatUnitsShort(r.u)} 台`)),
          actBtn));
      });
    }

    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'lu-inline-pop-hint'},'回车加入首条，支持 ⌘/Ctrl+Z 撤销'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>{ closePop(); openLineupPicker(); }},'全量选型表 →'),
      h('button',{type:'button',class:'btn sm primary',onclick:closePop},'完成'));

    p.append(bar,list,foot);
    placePop(p,$('#luSearchBtn')||anchor);
    if(keepFocus!==false){
      const el=$('#luSearchInput',p);
      if(el){ el.focus(); const len=el.value.length; try{ el.setSelectionRange(len,len); }catch(_){} }
    }
  };
  draw(true);
}

function luPriceBtnLabel(lu,matrix){
  const pc=luPriceSpec(lu);
  const total=(matrix&&matrix.bands&&matrix.bands.length)||0;
  if(pc.mode==='step') return `价位 · 每€${LU_PRICE_NUMBER.format(pc.step)} ▾`;
  if(pc.mode==='custom') return `价位 · 自定义 ${total} 档 ▾`;
  if(pc.mode==='ruleset') return `价位 · 口径 ${total} 档 ▾`;
  return `价位 · ${total||11} 档 ▾`;
}

/* 自由价格分档弹出浮层：不占页面纵向空间，按步长或任意分界点自由切分 */
function openLineupPricePop(anchor,lu,mr,matrix,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide');
  const pc=luPriceSpec(lu);
  let tab=pc.mode==='custom'?'custom':'step';
  let curStep=pc.mode==='step'?pc.step:100;
  let curMin=pc.mode==='step'&&pc.min!=null?String(pc.min):'';
  let curMax=pc.mode==='step'&&pc.max!=null?String(pc.max):'';
  let curEdges=pc.mode==='custom'?pc.edges.slice():AnyDLineup.edgesFromBands(matrix&&matrix.bands||AnyDLineup.getPriceBands(pc,RULESET?.priceBands,mr?.rows));

  const applyCfg=(nextCfg,keepOpen)=>{
    lu.priceConfig=normPriceConfig(nextCfg);
    lu.ladder=lu.priceConfig.mode;
    saveLineups();
    renderLineupTab();
    if(keepOpen){
      const nextAnchor=$('#luLayoutBtn')||$('#luPriceBtn')||anchor;
      placePop(p,nextAnchor);
    }
  };

  const draw=()=>{
    p.innerHTML='';
    if(opt.tabBar) p.append(opt.tabBar('price'));
    const seg=h('div',{class:'lu-seg lu-pp-seg'},
      h('button',{type:'button',class:'btn sm'+(tab==='step'?' on':''),onclick:()=>{ tab='step'; draw(); }},'按步长等分'),
      h('button',{type:'button',class:'btn sm'+(tab==='custom'?' on':''),onclick:()=>{ tab='custom'; draw(); }},'自由分界点'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},h('span',null,'价格分档'),seg));

    const body=h('div',{class:'pop-b lu-pp-body'});
    const sampleRows=mr?mr.rows:[];

    if(tab==='step'){
      const curPc=luPriceSpec(lu);
      const quickSteps=[50,100,150,200,250,300];
      const chips=h('div',{class:'lu-pp-chips'},
        ...quickSteps.map(s=>h('button',{type:'button',class:'chipb'+(curPc.mode==='step'&&curPc.step===s?' on':''),onclick:()=>{
          curStep=s;
          applyCfg({mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},true);
          draw();
        }},`€${s}`)));
      const inpStep=h('input',{class:'inp sm',type:'number',min:'10',max:'5000',step:'10',value:String(curStep),placeholder:'100'});
      const inpMin=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMin,placeholder:'自动'});
      const inpMax=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMax,placeholder:'自动'});
      const doStep=()=>{
        const s=Math.max(10,Math.min(5000,Number(inpStep.value)||100));
        curStep=s; curMin=inpMin.value.trim(); curMax=inpMax.value.trim();
        const cfg={mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax};
        applyCfg(cfg,true);
        curEdges=AnyDLineup.edgesFromBands(AnyDLineup.getPriceBands(cfg,RULESET?.priceBands,sampleRows));
        draw();
      };
      [inpStep,inpMin,inpMax].forEach(el=>{ el.onkeydown=e=>{ if(e.key==='Enter') doStep(); }; });
      const previewBands=AnyDLineup.getPriceBands({mode:'step',step:curStep,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},RULESET?.priceBands,sampleRows);

      body.append(
        chips,
        h('div',{class:'lu-pp-grid'},
          h('label',null,h('span',null,'每档跨度 (€)'),inpStep),
          h('label',null,h('span',null,'最低分界 ≤'),inpMin),
          h('label',null,h('span',null,'最高分界 >'),inpMax),
          h('button',{type:'button',class:'btn sm primary',onclick:doStep},'应用')),
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},
            h('span',null,`将生成 ${previewBands.length} 档`),
            h('button',{type:'button',class:'link',onclick:()=>{ curEdges=AnyDLineup.edgesFromBands(previewBands); tab='custom'; draw(); }},'转自由分界微调 →')),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }else{
      const batchInp=h('input',{class:'inp sm',value:curEdges.join(', '),placeholder:'输入分界价，逗号或空格分隔，如 250, 400, 600, 800, 1200'});
      const applyEdges=list=>{
        const clean=AnyDLineup.parsePriceEdges(list);
        if(!clean.length){ toast('请至少输入 1 个大于 0 的价格分界值'); return; }
        curEdges=clean;
        applyCfg({mode:'custom',edges:clean},true);
        draw();
      };
      batchInp.onkeydown=e=>{ if(e.key==='Enter') applyEdges(batchInp.value); };

      const addOne=h('input',{class:'inp sm lu-pp-add-inp',type:'number',min:'1',step:'10',placeholder:'+ 添加分界 (€)'});
      const doAdd=()=>{ const v=+addOne.value; if(!Number.isFinite(v)||v<=0) return; addOne.value=''; applyEdges([...curEdges,v]); };
      addOne.onkeydown=e=>{ if(e.key==='Enter') doAdd(); };

      const edgeChips=h('div',{class:'lu-pp-edge-chips'},
        ...curEdges.map(v=>h('span',{class:'lu-pp-edge'},`€${LU_PRICE_NUMBER.format(v)}`,
          h('button',{type:'button',title:'删除该分界点',onclick:()=>{ const rest=curEdges.filter(x=>x!==v); if(rest.length) applyEdges(rest); else toast('至少保留 1 个分界点'); }},'×'))),
        addOne,
        h('button',{type:'button',class:'btn sm',onclick:doAdd},'加'));

      const previewBands=AnyDLineup.bandsFromEdges(curEdges);
      body.append(
        h('div',{class:'lu-pp-batch'},batchInp,h('button',{type:'button',class:'btn sm primary',onclick:()=>applyEdges(batchInp.value)},'应用')),
        edgeChips,
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},h('span',null,`共 ${previewBands.length} 档（高 → 低）`)),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }

    const hasRulesetBands=!!(RULESET&&RULESET.priceBands&&Array.isArray(RULESET.priceBands.edges)&&RULESET.priceBands.edges.length);
    const curEm=luEmptyRowsMode(lu);
    const emSeg=luMakeTriSlider(LU_EMPTY_MODES,curEm,m=>{
      setLuEmptyRowsMode(lu,m); renderLineupTab(); draw();
      const na=$('#luLayoutBtn')||$('#luPriceBtn')||anchor; if(na&&na.nodeType) POP_ANCHOR=na; placePop(p,na);
    },'空价位行处理','sm');
    const foot=h('div',{class:'pop-f lu-pp-foot'},
      emSeg,
      h('span',{class:'sp'}),
      hasRulesetBands?h('button',{type:'button',class:'link',onclick:()=>{
        const rsEdges=RULESET.priceBands.edges.map(Number).filter(n=>Number.isFinite(n)&&n>0);
        curEdges=rsEdges; tab='custom';
        applyCfg({mode:'ruleset'},true);
        draw();
      }},'沿用口径价位'):null,
      h('button',{type:'button',class:'link',onclick:()=>{
        curStep=100; curMin=''; curMax=''; tab='step';
        applyCfg({mode:'step',step:100,min:null,max:null},true);
        draw();
      }},'自动 €100'));

    p.append(body,foot);
    const liveA=$('#luLayoutBtn')||$('#luPriceBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 可视化拖拽卡片工作台（左：元件与未选字段池；右：所见即所得实时模拟卡，支持拖入/拖出/上下排序/一键点选） */
function luCardBtnLabel(prefs){
  const p=prefs||luCardPrefs();
  const vm=p.visualMode||(p.wireframe?'photo_wf':'none');
  const wfLbl=vm==='none'?'无图':(vm==='wf'?(p.wfTrueScale?'等比线框':'仅线框'):(vm==='photo'?'纯实物图':(p.photoSize==='lg'?'大实物图':'含图')));
  return `卡片 · ${p.fields.length}项${wfLbl}${p.showYoy?'·同比':''} ▾`;
}
function luBuildPreviewSampleCard(lu){
  const fallback={
    id:'sample_card', repModel:'HFR79F18DNMB', displayName:'HFR79F18DNMB', members:['HFR79F18DNMB'],
    brand:'HAIER', group:'Haier', fb:'FS', segg:'MULTI DOOR', seg:'French Door', isFocus:true,
    eec:'C', vol:700, dimsCompact:'905*738*1825', asp:1499, u:9460, e:14180540,
    share:0.042, eshare:0.051, gr:0.184, egr:0.221, shareChg:0.006, eshareChg:0.008, isNew:false,
    launchYm:'2026.7', pidx:112, features:['无霜','0°C','变频'], badge:'量额双首',
    wireframe:AnyDLineup.buildWireframeSpec({segg:'MULTI DOOR',seg:'French Door',fb:'FS',attr:{DOORS:3,DRAWERS:2,WATER:'YES',WIDTH:90.5,HEIGHT:182.5,VOLFRIG:440,VOLFRZ:260}}),
  };
  try{
    const {matrix}=luBuildCurrentMatrix(lu);
    if(matrix&&matrix.cards&&matrix.cards.length){
      const picked=matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol&&c.dimsCompact&&Number.isFinite(c.gr))
        ||matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol)
        ||matrix.cards[0];
      if(picked){
        // 补齐真实卡缺失的展示字段（仅用于模拟预览时能看清每一项效果）
        return Object.assign({},fallback,picked,{
          eec:picked.eec||'C',
          vol:picked.vol||387,
          dimsCompact:picked.dimsCompact||'595*658*2030',
          launchYm:picked.launchYm||'2026.7',
          pidx:Number.isFinite(picked.pidx)?picked.pidx:112,
          features:(picked.features&&picked.features.length)?picked.features:['无霜','变频'],
          gr:Number.isFinite(picked.gr)?picked.gr:0.124,
          egr:Number.isFinite(picked.egr)?picked.egr:0.158,
          shareChg:Number.isFinite(picked.shareChg)?picked.shareChg:0.006,
          eshareChg:Number.isFinite(picked.eshareChg)?picked.eshareChg:0.008,
          wireframe:picked.wireframe||AnyDLineup.buildWireframeSpec(picked),
        });
      }
    }
  }catch{}
  return fallback;
}
function openLineupCardPrefsPop(anchor,lu,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide lu-cs-pop');
  const sampleCard=luBuildPreviewSampleCard(lu);
  let dragKind='', dragId='';
  const apply=(patch)=>{
    hideTip();
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luLayoutBtn')||$('#luCardPrefsBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    if(opt.tabBar) p.append(opt.tabBar('card'));
    const prefs=luCardPrefs();
    const allIds=AnyDLineup.CARD_FIELDS.map(f=>f.id);
    const fMap=new Map(AnyDLineup.CARD_FIELDS.map(f=>[f.id,f]));
    const allOn=prefs.fields.length>=allIds.length;
    const unselected=AnyDLineup.CARD_FIELDS.filter(f=>!prefs.fields.includes(f.id));
    const showBrand=prefs.brandMode!=='hide';
    const isBi=String(sampleCard.fb||'').toUpperCase()==='BI'||!!(sampleCard.wireframe&&sampleCard.wireframe.builtIn);

    const insertFieldAt=(fid,targetId,after)=>{
      if(!fid||fid==='model'||!fMap.has(fid)) return;
      const arr=prefs.fields.filter(x=>x!==fid);
      if(!targetId){ arr.push(fid); apply({fields:arr}); return; }
      let idx=arr.indexOf(targetId);
      if(idx<0){ arr.push(fid); apply({fields:arr}); return; }
      let pos=after?idx+1:idx;
      if(pos<1) pos=1; // 型号固定在首行
      arr.splice(pos,0,fid);
      apply({fields:arr});
    };
    const removeField=fid=>{
      if(!fid||fid==='model') return;
      apply({fields:prefs.fields.filter(x=>x!==fid)});
    };

    // 顶栏
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',{class:'lu-cs-title'},'卡片',h('em',{class:'lu-cs-cnt'},`${prefs.fields.length}/${allIds.length}`)),
      h('div',{class:'lu-cs-hacts'},
        h('button',{type:'button',class:'link',onclick:()=>apply({fields:allOn?AnyDLineup.DEFAULT_CARD_PREFS.fields:allIds})},allOn?'标准 6 项':'全选'),
        h('button',{type:'button',class:'link',onclick:()=>apply(AnyDLineup.DEFAULT_CARD_PREFS)},'恢复默认'))));

    const body=h('div',{class:'pop-b lu-cs-body'});

    // ========== 左栏：元件与未选字段池（支持拖入右侧模拟卡，也接受从右侧拖回移除） ==========
    const pool=h('div',{class:'lu-cs-pool'});
    pool.ondragover=e=>{
      if(dragKind==='active-field'||dragKind==='active-wf'){
        e.preventDefault();
        pool.classList.add('drop-rm');
      }
    };
    pool.ondragleave=e=>{ if(!pool.contains(e.relatedTarget)) pool.classList.remove('drop-rm'); };
    pool.ondrop=e=>{
      e.preventDefault();
      pool.classList.remove('drop-rm');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='active-field') removeField(id);
      else if(k==='active-wf') apply({wireframe:false});
    };

    // 1. 线框图元件（用 div[role=button] 而非 button，确保 Chrome/Edge/Safari 原生 HTML5 拖拽 100% 顺畅）
    const wfChip=h('div',{
      role:'button',
      tabindex:'0',
      class:'lu-cs-chip wf'+(prefs.wireframe?' placed':''),
      draggable:'true',
      onclick:()=>apply({wireframe:!prefs.wireframe}),
      onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); apply({wireframe:!prefs.wireframe}); } },
    },
      h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
      h('span',{class:'lu-cs-wf-ic','aria-hidden':'true'},'▭'),
      h('span',{class:'lu-cs-clab'},'冰箱线框'),
      h('em',{class:'lu-cs-st'},prefs.wireframe?'已在卡中':'＋ 拖入'));
    wfChip.ondragstart=e=>{
      dragKind='pool-wf'; dragId='wireframe';
      e.dataTransfer.setData('text/plain','wireframe');
      e.dataTransfer.setData('text/x-anyd-kind','pool-wf');
      e.dataTransfer.effectAllowed='copyMove';
      wfChip.classList.add('dragging');
      stageCard.classList.add('expect-wf');
    };
    wfChip.ondragend=()=>{ dragKind=''; dragId=''; wfChip.classList.remove('dragging'); stageCard.classList.remove('expect-wf'); };

    const scaleChip=h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(prefs.wireframe&&prefs.wfTrueScale?' on':'')+(prefs.wireframe?'':' sub-dim'),
      'aria-pressed':String(!!(prefs.wireframe&&prefs.wfTrueScale)),
      'data-tip':'按真实宽×高统一标尺缩放并底对齐，直观看出高矮宽窄差',
      onclick:()=>apply({wireframe:true,wfTrueScale:!prefs.wfTrueScale}),
    },h('i',{class:'lu-tog-st'}),'按真实尺寸');

    // 2. 未选字段池（拖拽到右侧卡片精确插行，或单击加入）
    const fieldPoolWrap=h('div',{class:'lu-cs-flist'});
    if(unselected.length){
      unselected.forEach(f=>{
        const hex=AnyDLineup.CARD_TONES[f.tone]||'1D1D1F';
        const chip=h('div',{
          role:'button',
          tabindex:'0',
          class:'lu-cs-chip',
          draggable:'true',
          'data-field-id':f.id,
          onclick:()=>insertFieldAt(f.id,null,true),
          onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); insertFieldAt(f.id,null,true); } },
        },
          h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
          h('i',{class:'lu-cp-dot',style:`background:#${hex}`}),
          h('span',{class:'lu-cs-clab'},f.label),
          h('em',{class:'lu-cs-cex'},f.sample));
        chip.ondragstart=e=>{
          dragKind='pool-field'; dragId=f.id;
          e.dataTransfer.setData('text/plain',f.id);
          e.dataTransfer.setData('text/x-anyd-kind','pool-field');
          e.dataTransfer.effectAllowed='copyMove';
          chip.classList.add('dragging');
          linesWrap.classList.add('expect-drop');
        };
        chip.ondragend=()=>{ dragKind=''; dragId=''; chip.classList.remove('dragging'); linesWrap.classList.remove('expect-drop'); };
        fieldPoolWrap.append(chip);
      });
    }else{
      fieldPoolWrap.append(h('div',{class:'lu-cs-empty'},'全部 11 项已在卡片中，拖回此处可移出'));
    }

    // 3. 左下紧凑效果开关（仅对非直觉的「机会带」保留悬停说明，其余点选立见预览）
    const mkMini=(on,label,patchFn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>apply(patchFn(!on)),
    },h('i',{class:'lu-tog-st'}),label);
    const extrasRow=h('div',{class:'lu-cs-extras'},
      mkMini(prefs.showYoy,'同比变化',v=>({showYoy:v})),
      mkMini(prefs.focusHighlight!==false,'我方高亮',v=>({focusHighlight:v})),
      mkMini(prefs.showOppGaps,'机会带',v=>({showOppGaps:v}),'无卡但市场有销量的空白价位格标注大盘体量'));

    const vmCur=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
    const vmSeg=h('div',{class:'lu-seg sm lu-vm-seg'},
      ...[
        ['photo_wf','实物优先','有实物图展示照片，无图自动回退线框图'],
        ['photo','仅实物','仅展示已配实物图，无图不画线框'],
        ['wf','仅线框','全部统一用结构线框图'],
        ['none','无图','关闭所有左侧产品图'],
      ].map(([id,lbl,tip])=>h('button',{
        type:'button',
        class:'btn sm'+(vmCur===id?' on':''),
        title:tip,
        onclick:()=>apply({visualMode:id, wireframe:id==='photo_wf'||id==='wf'}),
      },lbl)));
    const phSizeChip=h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(prefs.photoSize==='lg'?' on':'')+(vmCur==='wf'||vmCur==='none'?' sub-dim':''),
      'aria-pressed':String(prefs.photoSize==='lg'),
      title:'加大实物图展示槽位（64px），更醒目',
      onclick:()=>apply({photoSize:prefs.photoSize==='lg'?'md':'lg'}),
    },h('i',{class:'lu-tog-st'}),'实物大图');

    pool.append(
      h('div',{class:'lu-cs-sec'},
        h('div',{class:'lu-cs-sec-h'},'产品图示（实物图 / 线框）'),
        vmSeg,
        h('div',{class:'lu-cs-wf-ctl'},wfChip,scaleChip,phSizeChip)),
      h('div',{class:'lu-cs-sec grow'},
        h('div',{class:'lu-cs-sec-h'},'待选字段',h('span',{class:'lu-cs-hint'},unselected.length?`${unselected.length} · 拖入右侧`:'已全选')),
        fieldPoolWrap),
      extrasRow);

    // ========== 右栏：所见即所得实时模拟卡片（直接拖拽排序 / 拖入插行 / 拖出移除） ==========
    const clr=luBrandColor(sampleCard.brand);
    const cardLines=AnyDLineup.buildCardLines(sampleCard,prefs);

    // 左侧线框槽（有图可拖出/点×；无图可拖入/点+）
    let wfSlot;
    if(prefs.wireframe){
      const wfSvg=luWireframeSvgHtml(sampleCard.wireframe||AnyDLineup.buildWireframeSpec(sampleCard),0.72,!!prefs.wfTrueScale);
      wfSlot=h('div',{
        class:'lu-cs-wf-slot on'+(prefs.wfTrueScale?' is-scaled':''),
        draggable:'true',
      },
        h('div',{class:'lu-wf-wrap'+(prefs.wfTrueScale?' is-scaled':''),html:wfSvg}),
        h('button',{type:'button',class:'lu-cs-rm','aria-label':'关闭线框',onclick:e=>{e.stopPropagation();apply({wireframe:false});}},'×'));
      wfSlot.ondragstart=e=>{
        dragKind='active-wf'; dragId='wireframe';
        e.dataTransfer.setData('text/plain','wireframe');
        e.dataTransfer.setData('text/x-anyd-kind','active-wf');
        e.dataTransfer.effectAllowed='move';
        wfSlot.classList.add('dragging');
      };
      wfSlot.ondragend=()=>{ dragKind=''; dragId=''; wfSlot.classList.remove('dragging'); pool.classList.remove('drop-rm'); };
    }else{
      wfSlot=h('button',{
        type:'button',
        class:'lu-cs-wf-slot empty',
        onclick:()=>apply({wireframe:true}),
      },h('span',null,'＋'),h('em',null,'线框'));
    }
    wfSlot.ondragover=e=>{
      if(dragKind==='pool-wf'){ e.preventDefault(); wfSlot.classList.add('drop-in'); }
    };
    wfSlot.ondragleave=()=>wfSlot.classList.remove('drop-in');
    wfSlot.ondrop=e=>{
      e.preventDefault(); wfSlot.classList.remove('drop-in');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      dragKind=''; dragId='';
      if(k==='pool-wf') apply({wireframe:true});
    };

    // 右侧字段行堆栈（每行真实语义色 + 拖拽上下重排 + 拖出移除）
    const linesWrap=h('div',{class:'lu-cs-lines'});
    const clearDropMarks=()=>linesWrap.querySelectorAll('.drop-top,.drop-bot').forEach(el=>el.classList.remove('drop-top','drop-bot'));
    linesWrap.ondragover=e=>{
      if(dragKind==='pool-field'||dragKind==='active-field') e.preventDefault();
    };
    linesWrap.ondrop=e=>{
      if(e.target!==linesWrap) return;
      e.preventDefault(); clearDropMarks();
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='pool-field'||k==='active-field') insertFieldAt(id,null,true);
    };

    cardLines.forEach(ln=>{
      const def=fMap.get(ln.id);
      const locked=!!(def&&def.required);
      const rowEl=h('div',{
        class:`lu-cs-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')+(locked?' lock':''),
        draggable:locked?null:'true',
        'data-field-id':ln.id,
      },
        h('span',{class:'lu-cs-lgrip','aria-hidden':'true'},locked?'':'⋮⋮'),
        h('span',{class:'lu-cs-ltxt'},
          ln.text,
          ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null),
        locked?null:h('button',{type:'button',class:'lu-cs-rm','aria-label':'移出字段',onclick:e=>{e.stopPropagation();removeField(ln.id);}},'×'));

      if(!locked){
        rowEl.ondragstart=e=>{
          dragKind='active-field'; dragId=ln.id;
          e.dataTransfer.setData('text/plain',ln.id);
          e.dataTransfer.setData('text/x-anyd-kind','active-field');
          e.dataTransfer.effectAllowed='move';
          rowEl.classList.add('dragging');
        };
        rowEl.ondragend=()=>{ dragKind=''; dragId=''; rowEl.classList.remove('dragging'); clearDropMarks(); pool.classList.remove('drop-rm'); };
      }
      rowEl.ondragover=e=>{
        if(dragKind!=='pool-field'&&dragKind!=='active-field') return;
        if(dragId===ln.id) return;
        e.preventDefault();
        clearDropMarks();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        rowEl.classList.add(after?'drop-bot':'drop-top');
      };
      rowEl.ondragleave=()=>rowEl.classList.remove('drop-top','drop-bot');
      rowEl.ondrop=e=>{
        e.preventDefault(); e.stopPropagation();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        clearDropMarks();
        const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
        const id=dragId||e.dataTransfer?.getData('text/plain')||'';
        dragKind=''; dragId='';
        if((k==='pool-field'||k==='active-field')&&id!==ln.id) insertFieldAt(id,ln.id,after);
      };
      linesWrap.append(rowEl);
    });

    const stageCard=h('div',{
      class:'lu-cs-card'+(prefs.focusHighlight!==false?' is-focus':''),
      style:`--lu-brand:${clr}`,
    },
      h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
        showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),sampleCard.brand||'HAIER'):null,
        isBi?h('span',{class:'lu-bi-pill'},'BI'):null,
        h('span',{class:'lu-cs-live-tag'},'⋮⋮ 拖拽排序')),
      h('div',{class:'lu-cs-cbody'},wfSlot,linesWrap),
      sampleCard.badge?h('span',{class:'lu-badge'+(sampleCard.badge==='量额双首'?' dual':'')},sampleCard.badge):null);

    // 卡片下方：品牌行三档滑块
    const brandTri=luMakeTriSlider([
      ['auto','自动'],
      ['show','显示'],
      ['hide','隐藏'],
    ],prefs.brandMode,v=>apply({brandMode:v}),'品牌行显示','sm');

    const stage=h('div',{class:'lu-cs-stage'},
      h('div',{class:'lu-cs-canvas'},stageCard),
      h('div',{class:'lu-cs-bar'},
        h('span',{class:'lu-cp-rl'},'品牌'),
        brandTri));

    body.append(h('div',{class:'lu-cs-grid'},pool,stage));
    p.append(body);
    const liveA=$('#luLayoutBtn')||$('#luCardPrefsBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 整合浮层：把「卡片字段」「行头指标」「价格分档」统一收纳到一处三页签设置 */
function openLineupLayoutPop(anchor,lu,mr,matrix,initTab){
  lu=lu||activeLineup();
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const hasPrice=colA==='price'||subA==='price'||rowA==='price';
  let tab=initTab||'card';
  if(tab==='price'&&!hasPrice) tab='row';
  const makeTabBar=cur=>{
    const tabs=[
      ['card','卡片字段'],
      ['row',rowA==='price'?'价格档行头':'行头指标'],
      ...(hasPrice?[['price','价格分档']]:[]),
    ];
    return h('div',{class:'lu-lay-tabs',role:'tablist','aria-label':'对阵样式与分档'},
      ...tabs.map(([id,lbl])=>h('button',{
        type:'button',role:'tab','aria-selected':String(cur===id),
        class:'lu-lay-tab'+(cur===id?' on':''),
        onclick:()=>{
          const live=$('#luLayoutBtn')||anchor;
          const fresh=luBuildCurrentMatrix(lu);
          openLineupLayoutPop(live,lu,fresh.mr||mr,fresh.matrix||matrix,id);
        },
      },lbl)));
  };
  if(tab==='row') openLineupBandInfoPop(anchor,lu,{tabBar:makeTabBar});
  else if(tab==='price') openLineupPricePop(anchor,lu,mr,matrix,{tabBar:makeTabBar});
  else openLineupCardPrefsPop(anchor,lu,{tabBar:makeTabBar});
}

/* 聚焦与多维透视浮层（替代画布顶部双行胶囊墙，实时高亮画布卡片） */
function openLineupSpotlightPop(anchor,lu,brands,visibleLenses,lensSummary,totalCards){
  const p=openPop(anchor,'wide lu-spot-pop');
  const draw=()=>{
    p.innerHTML='';
    const hasFilter=!!(LINEUP_SPOTLIGHT||LINEUP_LENSES.size);
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'聚焦品牌与多维透视'),
      hasFilter?h('button',{type:'button',class:'link',onclick:()=>{
        LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false;
        if(!luPatchSpotlightDom()) renderLineupTab();
        draw();
        const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
      }},'清除全部聚焦'):h('span',{class:'lu-exp-meta'},`共 ${totalCards} 张卡片`)));

    const body=h('div',{class:'pop-b lu-sp-body'});
    if(brands.length>=2){
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'高亮品牌'),
        h('div',{class:'lu-spot'},
          h('button',{type:'button',class:'lu-spot-btn'+(!LINEUP_SPOTLIGHT?' on':''),onclick:()=>{
            LINEUP_SPOTLIGHT=''; if(!luPatchSpotlightDom()) renderLineupTab(); draw();
            const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
          }},'全部'),
          ...brands.slice(0,16).map(([b,n])=>h('button',{
            type:'button',
            class:'lu-spot-btn'+(LINEUP_SPOTLIGHT===b?' on':''),
            style:`--lu-brand:${luBrandColor(b)}`,
            onclick:()=>{
              LINEUP_SPOTLIGHT=LINEUP_SPOTLIGHT===b?'':b;
              if(!luPatchSpotlightDom()) renderLineupTab(); draw();
              const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
            },
          },h('i',{class:'lu-sdot'}),b,h('em',null,String(n)))))));
    }
    if(visibleLenses.length){
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'多维透视镜（可叠加）'),
        h('div',{class:'lu-spot'},
          ...visibleLenses.map(l=>{
            const on=LINEUP_LENSES.has(l.id);
            return h('button',{
              type:'button',
              class:'lu-spot-btn'+(on?' on':''),
              'data-tip':l.tip||null,
              style:`--lu-brand:#${l.hex}`,
              onclick:()=>{
                hideTip();
                if(on) LINEUP_LENSES.delete(l.id);
                else{
                  if(l.group) lensSummary.forEach(o=>{ if(o.group===l.group&&o.id!==l.id) LINEUP_LENSES.delete(o.id); });
                  LINEUP_LENSES.add(l.id);
                }
                if(!luPatchSpotlightDom()) renderLineupTab(); draw();
                const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
              },
            },h('i',{class:'lu-sdot'}),l.label,h('em',null,String(l.count)));
          }))));
    }
    p.append(body);
    placePop(p,$('#luSpotBtn')||anchor);
  };
  draw();
}

/* 右上角蓝色「导出 ▾」统一导出与排版面板（体检 + 预览 + 导出 + 紧凑排版选项，零冗余文字） */
function openLineupExportPop(anchor,lu){
  const p=openPop(anchor,'wide lu-exp-pop');
  const apply=(patch)=>{
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luExportBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const prefs=luCardPrefs();
    const curEm=luEmptyRowsMode(lu);
    const {matrix}=luBuildCurrentMatrix(lu);
    const plan=window.AnyDPPT&&AnyDPPT.planLineupSlides&&matrix.cards.length
      ? AnyDPPT.planLineupSlides(matrix,{title:lu.title.trim()||luDefaultTitle(lu),cardPrefs:prefs,emptyRowsMode:curEm,bandInfo:luBandInfo(lu)})
      : null;

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'导出'),
      h('span',{class:'lu-exp-meta'},`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列`)));

    const body=h('div',{class:'pop-b lu-cp-body'});

    // 1. 实时 PPT 体检 + 画布/分页预览
    if(plan){
      const warn=plan.overflowCards>0||plan.hiddenWfCards>0;
      const isCanvas=plan.fitMode==='canvas';
      const dimTag=isCanvas?`大画布 ${(plan.slideWIn||13.333).toFixed(1)}×${(plan.slideHIn||7.5).toFixed(1)}in`+(plan.canvasScale<0.995?` · 缩${Math.round(plan.canvasScale*100)}%`:''):'';
      const modeTag=isCanvas
        ?`（${dimTag}）`
        :(plan.totalPages===1&&plan.fitMode==='single'
          ?(plan.adaptiveNotes&&plan.adaptiveNotes.length?`（16:9·${plan.adaptiveNotes.slice(0,2).join('/')}）`:'（16:9 单页）')
          :(plan.fitMode==='multi'?'（宽松分页）':''));
      const summary=`PPT ${plan.totalPages} 页${modeTag} · `
        +(plan.overflowCards?`⚠ ${plan.overflowCards} 折叠`:'0 折叠')
        +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 无图`:(prefs.wireframe?' · 含图示':' · 无图'));
      body.append(h('div',{class:'lu-cp-pf'+(warn?' warn':' ok')},
        h('span',{class:'lu-cp-pf-txt'},summary),
        h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); openLineupPptPreviewModal(lu,matrix); }},isCanvas?'👁 画布预览':'👁 16:9 预览')));
    }

    // 2. 主导出动作区
    const actGrid=h('div',{class:'lu-exp-acts'},
      h('button',{type:'button',class:'btn sm primary',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,false); }},uiIcEl('slides',14),'PPT 对阵图'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,true); }},uiIcEl('slides',14),'PPT 对阵 + PK'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,false); }},uiIcEl('image',14),'高清 PNG'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,true); }},uiIcEl('copy',14),'复制图片'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupExcel(lu,matrix); }},uiIcEl('grid',14),'Excel'));
    if(REPORTS.length){
      const curRp=REPORTS.find(r=>r.id===REPORT_SEL)||REPORTS[0];
      actGrid.append(h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); luInsertIntoReport(lu,'both',curRp.id); }},
        `＋ 插入《${curRp.name.slice(0,9)}${curRp.name.length>9?'…':''}》`));
    }
    body.append(actGrid);

    // 3. 紧凑排版与保存选项（默认大画布单页，也可切换 16:9 单页或宽松分页）
    const fitTip='大画布单页（默认）：自动放大画布至最大 56×56 in 锁定清晰卡片，超限则整页等比缩小，永不拆页\n16:9 单页：标准 13.33×7.5 in 宽屏单页自适应\n宽松分页：标准 16:9 按舒适大卡自动横向/纵向拆分为多页';
    const fitSeg=h('div',{class:'lu-seg lu-pp-seg','data-tip':fitTip},
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='canvas'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'canvas'}); }},'大画布单页'),
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='single'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'single'}); }},'16:9 单页'),
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='multi'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'multi'}); }},'宽松分页'));
    const maxTip='PPT / PNG 单个价位格最多展开几张卡\n超出部分折叠为「+N 个系列」';
    const maxSeg=h('div',{class:'lu-seg lu-pp-seg','data-tip':maxTip},
      ...[2,3,4].map(n=>h('button',{
        type:'button',class:'btn sm'+(prefs.pptMaxPerCell===n?' on':''),
        onclick:()=>{ hideTip(); apply({pptMaxPerCell:n}); },
      },`${n} 张`)));
    const mkChip=(on,label,fn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>{ hideTip(); fn(); },
    },h('i',{class:'lu-tog-st'}),label);
    const askOn=exportAskSaveOn();
    body.append(
      h('div',{class:'lu-cp-sec lu-exp-opts'},
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl','data-tip':fitTip},'PPT 版面'),fitSeg),
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl','data-tip':maxTip},'每格卡数'),maxSeg),
        h('div',{class:'lu-exp-chips'},
          mkChip(prefs.pptWeightedCols,'智能列宽',()=>apply({pptWeightedCols:!prefs.pptWeightedCols}),'开启：PPT / PNG 中卡片多的列自动更宽，避免拥挤\n关闭：所有列严格等宽'),
          mkChip(askOn,'另存为',()=>{ setExportAskSave(!askOn); draw(); },'开启：每次导出弹出「另存为」自选目录与改名\n关闭：按时间戳直接保存，不覆盖旧文件'))));

    p.append(body);
    const liveA=$('#luExportBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}
/* 对阵专属独立「市场与日期」弹出浮层（与分析页完全解耦） */
function openLineupScopePop(anchor,lu){
  const p=openPop(anchor,'wide');
  const apply=(keepOpen)=>{
    saveLineups();
    renderLineupTab();
    if(keepOpen) placePop(p,$('#luScopeBtn')||anchor);
  };
  const draw=()=>{
    p.innerHTML='';
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'市场与日期（本对阵独立）'),
      h('span',{class:'lu-exp-meta'},'不改动分析页')));

    const body=h('div',{class:'pop-b lu-sp-body'});
    const effMkt=luEffectiveMarket(lu);
    const effPer=luEffectivePeriod(lu);
    const [lo,hi]=resolvePeriod(effPer);
    const L=lastIdx();

    // 市场选择
    const C=mktCol();
    if(C&&C.labels.length>1){
      const mks=[['ALL','全部市场'],...C.labels.slice().sort(natCmp).map(l=>[l,l])];
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'市场'),
        h('div',{class:'lu-pp-chips'},...mks.map(([v,l])=>h('button',{
          type:'button',
          class:'chipb'+(effMkt===v?' on':''),
          onclick:()=>{ lu.market=v; apply(true); draw(); },
        },l)))));
    }

    // 日期快捷预设 + 精确起止月份
    const presets=[['all','全部'],['mat','近12月'],['ytd','今年'],['lastyear','去年全年'],['l3m','近3月'],['lm','最近1月']];
    const fromSel=h('select',{class:'inp sm',title:'起始月份'});
    const toSel=h('select',{class:'inp sm',title:'结束月份'});
    for(let i=0;i<=L;i++){
      const ym=ymOfA(DS.baseA+i), lb=ymText(ym);
      fromSel.append(h('option',{value:String(ym),selected:i===lo},lb));
      toSel.append(h('option',{value:String(ym),selected:i===hi},lb));
    }
    const applyCustomYM=()=>{
      let a=+fromSel.value, b=+toSel.value;
      if(a>b){ const t=a; a=b; b=t; }
      lu.period={k:'custom',from:a,to:b};
      apply(true); draw();
    };
    fromSel.onchange=applyCustomYM;
    toSel.onchange=applyCustomYM;

    body.append(h('div',{class:'lu-sp-grp'},
      h('span',{class:'lu-sp-lab'},`日期区间（${hi-lo+1} 个月）`),
      h('div',{class:'lu-pp-chips'},...presets.map(([k,l])=>h('button',{
        type:'button',
        class:'chipb'+(effPer&&effPer.k===k?' on':''),
        onclick:()=>{ lu.period={k}; apply(true); draw(); },
      },l))),
      h('div',{class:'lu-sp-range'},fromSel,h('span',null,'至'),toSel)));

    const foot=h('div',{class:'pop-f lu-pp-foot'},
      h('span',{class:'lu-sp-status'},'与分析页完全独立，切换页面互不影响'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>{
        closePop();
        const fb=$('#luFilterBtn'); if(fb) openLineupFilterPop(fb,lu);
      }},'筛选细分类别 →'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 定向对阵配置浮层：轴上直选具体参战对象 + 每格 Top 1–4 + 双口径分母 ---------- */
function openLineupAxisPickPop(anchor,lu,role){
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const axisId=role==='subCol'?subA:(role==='row'?rowA:colA);
  if(!axisId) return;
  const axisLbl=AnyDLineup.axisLabelOf(axisId);
  const roleLbl=role==='subCol'?'列2':(role==='row'?'纵轴':(subA?'列1':'横轴'));
  const cands=withLineupScope(lu,cfg=>{
    const mr=modelRank(cfg,[]);
    if(!mr||!mr.rows.length) return [];
    return AnyDLineup.listAxisValues(mr.rows,axisId,{
      priceConfig:luPriceSpec(lu),
      rulesetBands:RULESET&&RULESET.priceBands,
      focusValue:luEffectiveFocus(lu),
    });
  })||[];

  const p=openPop(anchor,'wide lu-ap-pop');
  const draftSet=new Set(luAxisPicksFor(lu,axisId));
  let draftPer=luSeedRule(lu).perCell;
  let draftRank=luSeedRule(lu).rankBy;
  let draftDenom=luPickDenomMode(lu);
  let qStr='';
  let showAll=false;

  const commit=(fillOnly)=>{
    const picks=[...draftSet];
    const desc=picks.length?`定向对阵 ${axisLbl}（${picks.length} 项 · Top ${draftPer}）`:`重置 ${axisLbl} 为不限（Top ${draftPer}）`;
    luPushUndo(desc);
    lu.axisPicks=normAxisPicks(lu.axisPicks);
    if(picks.length) lu.axisPicks[axisId]=picks;
    else delete lu.axisPicks[axisId];
    lu.seedRule=normSeedRule({perCell:draftPer, rankBy:draftRank});
    lu.pickDenomMode=draftDenom;
    closePop();
    luAutoSeed(draftPer,draftRank,{fillOnly:!!fillOnly, skipUndo:true});
  };

  const pickTopK=k=>{
    draftSet.clear();
    const sorted=axisId==='price'
      ? cands.slice().sort((a,b)=>(b.totalU||0)-(a.totalU||0))
      : cands;
    sorted.slice(0,k).forEach(c=>draftSet.add(c.key));
    draw();
  };

  const draw=()=>{
    p.innerHTML='';
    const merged=[...cands];
    draftSet.forEach(k=>{ if(!merged.some(c=>c.key===k||c.label===k)) merged.unshift({key:k,label:k,totalU:0,count:0}); });
    const qLow=qStr.trim().toLowerCase();
    const shown=qLow
      ? merged.filter(c=>`${c.label} ${c.key} ${c.superGroup||''}`.toLowerCase().includes(qLow))
      : (showAll?merged:merged.slice(0,48));

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`定向对阵 · ${roleLbl}（${axisLbl}）`),
      h('span',{class:'lu-exp-meta'},draftSet.size?`已选 ${draftSet.size} 项`:`不限（共 ${merged.length} 项）`)));

    const quickRow=h('div',{class:'lu-ap-quick'},
      h('button',{type:'button',class:'chipb'+(!draftSet.size?' on':''),onclick:()=>{ draftSet.clear(); draw(); }},'不限'),
      merged.length>=3?h('button',{type:'button',class:'chipb',onclick:()=>pickTopK(3)},'Top 3'):null,
      merged.length>=5?h('button',{type:'button',class:'chipb',onclick:()=>pickTopK(5)},'Top 5'):null,
      merged.length>5?h('button',{type:'button',class:'chipb'+(draftSet.size>=merged.length?' on':''),onclick:()=>{ draftSet.clear(); merged.forEach(c=>draftSet.add(c.key)); draw(); }},`全选 (${merged.length})`):null,
      merged.length>10?(()=>{
        const inp=h('input',{class:'inp sm lu-ap-search',value:qStr,placeholder:`搜索${axisLbl}…`});
        inp.oninput=()=>{ qStr=inp.value; draw(); setTimeout(()=>{ const el=$('.lu-ap-search',p); if(el) el.focus(); },0); };
        return inp;
      })():null);

    const chips=h('div',{class:'lu-ap-chips'},
      ...shown.map(c=>{
        const on=draftSet.has(c.key)||(axisId==='price'&&draftSet.has(c.label));
        const chipLbl=axisId==='fb_segg'&&c.superGroup?`${c.superGroup}·${c.label}`:c.label;
        return h('button',{
          type:'button',
          class:'chipb lu-ap-chip'+(on?' on':''),
          onclick:()=>{
            if(on){ draftSet.delete(c.key); draftSet.delete(c.label); }
            else draftSet.add(c.key);
            draw();
          },
        },chipLbl,c.totalU>0?h('em',{class:'lu-ap-chip-u'},AnyDLineup.formatUnitsShort(c.totalU)):null);
      }),
      !qLow&&!showAll&&merged.length>shown.length?h('button',{type:'button',class:'link',onclick:()=>{ showAll=true; draw(); }},`展开全部 ${merged.length} 项 →`):null);

    const perSeg=h('div',{class:'lu-seg lu-pp-seg'},
      ...[1,2,3,4].map(n=>h('button',{
        type:'button',class:'btn sm'+(draftPer===n?' on':''),
        onclick:()=>{ draftPer=n; draw(); },
      },`Top ${n}`)));
    const rankSeg=h('div',{class:'lu-seg lu-pp-seg'},
      ...[['both','量额综合'],['units','按销量'],['eur','按销售额']].map(([rk,lb])=>h('button',{
        type:'button',class:'btn sm'+(draftRank===rk?' on':''),
        onclick:()=>{ draftRank=rk; draw(); },
      },lb)));

    const denomChip=h('button',{
      type:'button',
      class:'lu-exp-chip'+(draftDenom==='picked'?' on':''),
      'aria-pressed':String(draftDenom==='picked'),
      onclick:()=>{ draftDenom=draftDenom==='picked'?'market':'picked'; draw(); },
    },h('i',{class:'lu-tog-st'}),'仅算所选合计为分母');

    const body=h('div',{class:'pop-b lu-ap-body'},
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},`勾选要同台对阵的${axisLbl}`),
        quickRow,
        chips),
      h('div',{class:'lu-pp-sec lu-ap-rules'},
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl'},'每格头几名'),perSeg),
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl'},'排序依据'),rankSeg)),
      h('div',{class:'lu-pp-sec lu-ap-denom'},
        denomChip,
        h('span',{class:'lu-inline-pop-hint'},draftDenom==='picked'
          ?'当前：大盘占比与份额仅按所选对象合计 = 100% 重算'
          :'默认：保留当前范围真实大盘占比与我方真实份额，仅限定参战列/行')));

    const hasManual=luHasManualEdits(lu);
    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      lu.items.length?h('button',{
        type:'button',class:'btn sm ghost',
        title:hasManual?'保留你手动合并的系列与改名，仅补齐新选对象或空缺格':'保留现有卡片，仅补齐空缺格',
        onclick:()=>commit(true),
      },'仅补齐空缺'):h('span',{class:'lu-inline-pop-hint'},'生成后支持 ⌘/Ctrl+Z 撤销'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm primary',onclick:()=>commit(false)},'生成对阵'));

    p.append(body,foot);
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 三维嵌套列对比浮层（4 组推荐三维预设 + 自定义二级子列） ---------- */
function openLineup3dPop(anchor,lu){
  const p=openPop(anchor,'wide lu-3d-pop');
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const availAxes=AnyDLineup.LINEUP_AXES.filter(a=>a.id!=='eec'||F('EEC'));
  const apply3d=(nextCol,nextSub,nextRow,label)=>{
    luPushUndo(label);
    lu.colAxis=nextCol; lu.axisMode=nextCol; lu.subColAxis=nextSub; lu.rowAxis=nextRow;
    closePop();
    luAfterDimensionChange(lu,`已切换三维：${AnyDLineup.axisLabelOf(nextCol)} × ${AnyDLineup.axisLabelOf(nextSub)} × ${AnyDLineup.axisLabelOf(nextRow)}`,{seedWhenEmpty:true});
  };
  p.innerHTML='';
  const presetCards=AnyDLineup.LINEUP_3D_PRESETS.map(pr=>{
    const on=colA===pr.colAxis&&subA===pr.subColAxis&&rowA===pr.rowAxis;
    return h('button',{
      type:'button',
      class:'lu-3d-preset'+(on?' on':''),
      onclick:()=>apply3d(pr.colAxis,pr.subColAxis,pr.rowAxis,`三维预设：${pr.label}`),
    },
      h('b',null,pr.label),
      h('span',null,pr.desc));
  });
  const subCands=availAxes.filter(a=>{
    if(a.id===colA||a.id===rowA) return false;
    if(a.id==='fb_segg'&&(colA==='fb'||colA==='segg')) return false;
    return true;
  });
  const customChips=subCands.map(a=>h('button',{
    type:'button',
    class:'chipb'+(subA===a.id?' on':''),
    onclick:()=>apply3d(colA,a.id,rowA,`叠加第3维：${a.label}`),
  },a.label));

  p.append(
    h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'三维对比 · 嵌套列维度'),
      h('span',{class:'lu-exp-meta'},'列1 × 列2 × 纵轴')),
    h('div',{class:'pop-b lu-3d-body'},
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},'一键推荐三维视角'),
        h('div',{class:'lu-3d-presets'},...presetCards)),
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},`在当前「${AnyDLineup.axisLabelOf(colA)}」下叠加二级子列`),
        h('div',{class:'lu-fp-chips'},...customChips))),
    h('div',{class:'pop-f lu-pp-foot'},
      h('span',{class:'lu-sp-status'},'自动选品默认 Top 4 主组 × 每组 Top 3 子列（筛选后全展开）'),
      h('span',{class:'sp'}),
      subA?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{
        luPushUndo('收起第3维');
        lu.subColAxis='';
        closePop();
        luAfterDimensionChange(lu,'已恢复二维对阵视图');
      }},'恢复二维'):null));
  placePop(p,anchor);
}
/* ===== END 08d-lineup-popovers.js ===== */
