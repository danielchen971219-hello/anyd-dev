/* ===== BEGIN 09-workspace-boot.js ===== */
/* AnyD 应用模块 · 09-workspace-boot.js — 手工列映射、导入检查、批量预检查、工作文件夹运行时（WEB）、欢迎页、启动与 Excel 公式/来源核对 */
/* ============================== 导入：手动对应列名 / 导入检查 / 标准模板 ============================== */
/* 表头认不出来或缺「月份」「销量」时，弹窗让用户逐列对应；对应关系可以记住，下次同样的表头自动套用 */
const headerSig=cells=>cells.map(c=>String(c==null?'':c).trim()).join('\u0001');
function applyColMap(rows,hr,map){   // map：{列号: 标准列名}
  const head=rows[hr].map((h,i)=>map[i]!=null?map[i]:String(h==null?'':h).trim());
  return [head,...rows.slice(hr+1)];
}
function guessHeaderRow(rows){ let best=0,bc=-1; for(let r=0;r<Math.min(rows.length,10);r++){ const c=(rows[r]||[]).filter(x=>String(x==null?'':x).trim()!=='').length; if(c>bc){ bc=c; best=r; } } return best; }
function openColMapping(t){
  return new Promise(resolve=>{
    const rows=t.rows; let hr=guessHeaderRow(rows);
    const opts=['<option value="">（按原名保留）</option>',...DEFS.map(d=>`<option value="${esc(d.a[0])}">${esc(d.l.replace(/ ?段$/,'').replace(/（原始）|（导入）/,''))} · ${esc(d.a[0])}${d.k==='MONTH'||d.k==='UNITS'?'（必需）':''}</option>`)].join('');
    const box=$('#modalBody'); $('#modal .modal-box').classList.add('xl');
    const draw=()=>{
      const head=(rows[hr]||[]).map(h=>String(h==null?'':h).trim()), ex=[rows[hr+1]||[],rows[hr+2]||[]];
      box.innerHTML=`<h2>「${esc(t.name)}」的表头需要对应一下</h2>
        <p class="note" style="margin:0 0 10px">工作台没认出这张表的列名。请在右侧为每一列选对应的标准字段，<b>至少要选出「月份」和「销量」</b>；选不出的列按原名保留，照样能分析。</p>
        <div class="row" style="padding:0;margin-bottom:8px"><label style="width:auto">表头在第</label><select id="cmRow">${Array.from({length:Math.min(rows.length,10)},(_,i)=>`<option value="${i}"${i===hr?' selected':''}>${i+1} 行</option>`).join('')}</select></div>
        <div class="rules-wrap" style="max-height:52vh"><table class="rules"><thead><tr><th>原列名</th><th>示例值</th><th>对应为</th></tr></thead><tbody>
        ${head.map((h,i)=>`<tr><td>${esc(h||'（空）')}</td><td class="note">${esc([ex[0][i],ex[1][i]].filter(v=>v!=null&&String(v).trim()!=='').join(' / ').slice(0,40))}</td><td><select data-c="${i}">${opts}</select></td></tr>`).join('')}
        </tbody></table></div>
        <div id="cmMsg" class="note" style="min-height:18px;margin:8px 0;color:var(--down)"></div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="display:flex;gap:5px;align-items:center;font-size:12.5px"><input type="checkbox" id="cmRemember" checked>记住这个对应关系（下次同样的表头自动套用）</label><span style="flex:1"></span>
          <button id="cmSkip" class="btn">跳过这张表</button><button id="cmOk" class="btn primary">确定导入</button></div>`;
      head.forEach((h,i)=>{ const d=ALIAS.get(canon(h)); const sel=$(`select[data-c="${i}"]`,box); if(d) sel.value=d.a[0]; });
      $('#cmRow').onchange=e=>{ hr=+e.target.value; draw(); };
      $('#cmSkip').onclick=()=>{ $('#modal').hidden=true; resolve(null); };
      $('#cmOk').onclick=()=>{
        const map={}, used={}; $$('select[data-c]',box).forEach(s=>{ if(s.value){ map[+s.dataset.c]=s.value; used[s.value]=(used[s.value]||0)+1; } });
        const dup=Object.entries(used).filter(([,n])=>n>1).map(([k])=>k);
        const has=k=>Object.values(map).some(v=>ALIAS.get(canon(v))&&ALIAS.get(canon(v)).k===k);
        const miss=[!has('MONTH')&&'月份',!has('UNITS')&&'销量'].filter(Boolean);
        if(miss.length){ $('#cmMsg').textContent=`还没选出：${miss.join('、')}`; return; }
        if(dup.length){ $('#cmMsg').textContent=`这些字段选了不止一次：${dup.join('、')}`; return; }
        if($('#cmRemember').checked){ const all=ls.get('colmaps',{}); all[headerSig(rows[hr])]=map; ls.set('colmaps',all); }
        $('#modal').hidden=true; const outRows=applyColMap(rows,hr,map); Object.defineProperty(outRows,'_colMap',{value:{hr,map},enumerable:false}); resolve(outRows);
      };
    };
    draw(); $('#modal').hidden=false;
  });
}
/* 逐个检查表：认得的直接用；认不出的先看有没有记住的对应关系，没有就弹窗（脚本 / 智小能导入时不弹窗，直接跳过并说明） */
async function resolveTables(tables,interactive){
  const out=[], notes=[], saved=ls.get('colmaps',{});
  const headOf=t=>t.colSheet?t.colSheet.previewRows:t.rows;
  const dets=tables.map(t=>detectTableHeader(t)), anyOk=dets.some(d=>d.ok);   // 已有认得的表时，其余认不出的（说明页、透视页等）直接跳过，不逐张弹窗
  for(const [ti,t] of tables.entries()){
    const det=dets[ti];
    if(det.ok){ out.push(t); continue; }
    if(det.need==='header'||det.need==='required'){
      const hrRows=headOf(t)||[];
      let hit=null; for(let r=0;r<Math.min(hrRows.length,10)&&!hit;r++){ const m=saved[headerSig(hrRows[r]||[])]; if(m) hit={hr:r,map:m}; }
      if(hit){
        out.push(t.colSheet?{name:t.name,colSheet:t.colSheet,colMap:hit}:{name:t.name,rows:applyColMap(t.rows,hit.hr,hit.map)});
        notes.push(`「${t.name}」套用了上次记住的列对应关系`); continue;
      }
      if(interactive&&!anyOk){
        const rows=await pauseOperation(()=>openColMapping(t.colSheet?{name:t.name,rows:hrRows}:t));
        if(rows){
          if(t.colSheet&&rows._colMap){
            out.push({name:t.name,colSheet:t.colSheet,colMap:rows._colMap});
          }else out.push({name:t.name,rows});
        }
        continue;
      }
    }
    out.push(t);   // 交给 buildDataset 记录跳过原因
  }
  return {tables:out,notes};
}
/* 导入检查：每次导入后告诉用户导入了什么、缺什么、有什么问题 */
const FIELD_IMPACT=[
  ['COUNTRY','国家','只当作一个市场处理，不能按市场切换或对比'],
  ['BRAND','品牌','不能按品牌分析，集团也无法补全'],
  ['MODEL','型号','型号榜、型号数、单型号产出不可用'],
  ['EUR','销售额','销售额、均价、份额·额不可用'],
  ['GROUP','集团','不能按集团分析'],
  ['DOORS','门数','「分类」无法按规则现算'],['HEIGHT','高度','「分类」无法按规则现算'],['WIDTH','宽度','「分类」无法按规则现算'],
  ['FREEZPOS','冷冻位置','「分类」无法按规则现算'],['FB','F/B','「分类」无法按规则现算，也不能区分独立式 / 嵌入式'],
  ['PRICE','标价','「单价段」不可用（可用 ASP 段）'],['FIRST','首次活跃月','上市年份、上市月龄不可用'],
];
function buildImportCheck(ds,info){
  const r=ds.report, q=ds.quality, C=ds.cols, files=r.files.slice(info&&info.prevFiles||0);
  const missing=FIELD_IMPACT.filter(([k])=>!C[k]).map(([k,l,why])=>({field:l,impact:why}));
  const segNote=ds.dcols.SEG?(()=>{ return `「分类」按「${RULESET?RULESET.name:''}」用门数 / 高 / 宽 / 冷冻位置 / F-B 现算`; })():(C.CAT1?'缺少算分类用的原始字段，「分类」暂用导入表里的分类1':'没有分类相关字段，「分类」不可用');
  const quality=[];
  { const z=q.zeroUnits-((q.neg&&q.neg.rows)||0); if(z>0) quality.push(`${nf0.format(z)} 行销量为 0 或空（不影响合计）`); }
  q.empty.forEach(([k,v])=>{ if(v>0.2) quality.push(`${({GROUP:'集团',MATERIAL:'材质',COLOR:'颜色',CAT2:'分类2'})[k]||k} 有 ${fmt(v,'pct')} 是空的`+(k==='CAT2'?'（工作台不用这一列，不影响分析）':'')); });
  if(q.divzero) quality.push(`价位段有 ${nf0.format(q.divzero)} 行是错误值（如 #DIV/0!）`);
  if(q.aspMismatch) quality.push(`${nf0.format(q.aspMismatch)} 行 ASP 和「销售额 ÷ 销量」对不上`);
  quality.push(...qualityNotes(q,ds));   // 3.11.0
  const bad=files.filter(f=>f.badMonth).map(f=>`「${f.name}」有 ${nf0.format(f.badMonth)} 行月份认不出来${f.badSample?`（例：「${f.badSample}」）`:''}，已跳过`);
  const added=files.reduce((a,f)=>a+f.rows,0);
  return {ok:added>0,rows:ds.n,added,markets:C.COUNTRY?C.COUNTRY.labels.filter(l=>l!==EMPTY):[],
    months:{from:ymText(ymOfA(ds.baseA)),to:ymText(ymOfA(ds.baseA+ds.span-1))},
    files:files.map(f=>({name:f.name,rows:f.rows,markets:f.markets,from:ymText(f.from),to:ymText(f.to),duplicate:f.dropped||0,badMonth:f.badMonth||0})),
    skipped:r.skipped.slice(info&&info.skippedBefore||0),badMonths:bad,missing,unknown:[...new Set(files.flatMap(f=>f.unknown||[]))],quality,classification:segNote,notes:(info&&info.notes)||[]};
}
function showImportCheck(ck){
  const li=(icon,html)=>`<div class="ck-row"><span class="ck-i ${icon}">${icon==='ok'?'✓':icon==='warn'?'!':'✕'}</span><div>${html}</div></div>`;
  const parts=[];
  if(ck.ok) parts.push(li('ok',`导入 <b>${nf0.format(ck.added)}</b> 行（现在共 ${nf0.format(ck.rows)} 行）· 月份 ${ck.months.from} – ${ck.months.to}${ck.markets.length?` · 市场：${esc(ck.markets.join('、'))}`:''}`));
  else parts.push(li('err','<b>没有导入任何数据</b>，原来的数据没有变化'));
  ck.skipped.forEach(s=>parts.push(li(ck.ok?'warn':'err',esc(s))));
  if(ck.ok&&ck.skipped.some(s=>/表头|月份|销量/.test(s))) parts.push(li('warn','跳过的表如果也是明细数据，请单独导入它，会弹出窗口让你对应列名'));
  ck.badMonths.forEach(s=>parts.push(li('warn',esc(s))));
  ck.files.filter(f=>f.duplicate).forEach(f=>parts.push(li('warn',`「${esc(f.name)}」有 ${nf0.format(f.duplicate)} 行是已导入过的同市场同月数据，已跳过（不会重复计算）`)));
  if(ck.ok){
    const grp=new Map(); ck.missing.forEach(m=>{ const k=m.impact.startsWith('「分类」无法按规则现算')?'「分类」无法按规则现算':m.impact; if(!grp.has(k)) grp.set(k,[]); grp.get(k).push(m.field); });
    grp.forEach((fs,why)=>parts.push(li('warn',`没有${fs.map(f=>`「${esc(f)}」`).join('')}列：${esc(why)}`)));
    parts.push(li(ck.classification.startsWith('「分类」按')?'ok':'warn',esc(ck.classification)));
    const rc=ck.ruleCoverage; if(rc) parts.push(li(rc.uncoveredModels?'warn':'ok',`分类覆盖：${fmt(rc.units,'pct')} 销量 · ${fmt(rc.models,'pct')} ${rc.byModel?'型号':'记录'}${rc.uncoveredModels?`，${nf0.format(rc.uncoveredModels)} 个${rc.byModel?'型号':'记录'}没被规则覆盖，归入「${esc(rc.fallback)}」${RULE_POLICY?'（可点「调整口径」修改为新版本）':''}`:'，全部覆盖'} <button class="btn sm" id="ckRules">查看分类检查</button>${WEB&&RULE_POLICY&&rc.uncoveredModels?' <button class="btn sm" id="ckAdjust">调整口径</button>':''}`));
    ck.quality.forEach((s,idx)=>{
      let act='';
      if(s.includes('集团对照里没有的品牌')) act=` <button class="btn sm ck-q-act" data-qact="rules-group" data-idx="${idx}">去口径补齐集团</button>`;
      else if(s.includes('价位段')&&s.includes('不一致')) act=` <button class="btn sm ck-q-act" data-qact="rules-pband" data-idx="${idx}">去口径核对价位段</button>`;
      else if(s.includes('高度为 0 或空')||s.includes('宽度为 0 或空')) act=` <button class="btn sm ck-q-act" data-qact="explore-dim" data-idx="${idx}">去分析页查看</button>`;
      else if(s.includes('销量为负')) act=` <button class="btn sm ck-q-act" data-qact="explore-neg" data-idx="${idx}">去分析页排查</button>`;
      parts.push(li('warn',esc(s)+act));
    });
    if(ck.unknown.length) parts.push(li('ok',`这些列工作台不认识，已原样保留在字段列表「其他字段」里：${esc(ck.unknown.slice(0,12).join('、'))}${ck.unknown.length>12?` 等 ${ck.unknown.length} 列`:''}`));
  }
  ck.notes.forEach(s=>parts.push(li('ok',esc(s))));
  $('#modal .modal-box').classList.remove('xl');
  let briefHtml='';
  if(ck.ok&&ck.deltaBrief){
    const db=ck.deltaBrief;
    const momTxt=db.momPct!=null?`${db.momPct>=0?'+':''}${(db.momPct*100).toFixed(1)}%`:'—';
    const momCls=db.momPct==null?'':(db.momPct>=0?'up':'down');
    briefHtml=`<div class="imp-brief">
      <div class="imp-brief-hd"><span>⚡ 本期导入增量快报</span><span class="note">${db.isAppend?'增量累积':'全量载入'} · 最新月 ${ymText(db.latestYm)}</span></div>
      <div class="imp-brief-grid">
        <div class="imp-brief-stat"><span>新增月份 / 市场</span><b>${db.addedMonths.length?`+${db.addedMonths.length}月`:'无新增月'}${db.addedMarkets.length?` · +${db.addedMarkets.length}国`:''}</b></div>
        <div class="imp-brief-stat"><span>最新月销量（环比）</span><b class="${momCls}">${nf0.format(db.latestUnits)} (${momTxt})</b></div>
        ${db.topRiser?`<div class="imp-brief-stat"><span>环比涨幅领跑</span><b class="up">${esc(db.topRiser.group)} +${nf0.format(db.topRiser.delta)}</b></div>`:''}
        ${db.topFaller?`<div class="imp-brief-stat"><span>环比跌幅最大</span><b class="down">${esc(db.topFaller.group)} ${nf0.format(db.topFaller.delta)}</b></div>`:''}
        ${db.newlyLanded&&db.newlyLanded.length?`<div class="imp-brief-stat"><span>EPREL 首次登陆</span><b class="up">${db.newlyLanded.length} 款转化</b></div>`:''}
      </div>
      <div class="imp-brief-acts">
        <button type="button" class="btn sm primary" id="ckBriefOv">打开大盘故事板 ↗</button>
        ${db.topRiser?`<button type="button" class="btn sm" id="ckBriefRiser">看 ${esc(db.topRiser.group)} 走势 ↗</button>`:''}
        ${db.newlyLanded&&db.newlyLanded.length?`<button type="button" class="btn sm" id="ckBriefLanded">去新品看已登陆 (${db.newlyLanded.length}) ↗</button>`:''}
      </div>
    </div>`;
  }
  $('#modalBody').innerHTML=`<h2>导入检查</h2>
    ${briefHtml}
    ${ck.files.length?`<table class="u-mb"><thead><tr><th>文件 / 工作表</th><th>行数</th><th>市场</th><th>月份</th></tr></thead><tbody>${ck.files.map(f=>`<tr><td>${esc(f.name)}</td><td>${nf0.format(f.rows)}</td><td>${esc((f.markets||[]).join('、'))}</td><td>${f.from} – ${f.to}</td></tr>`).join('')}</tbody></table>`:''}
    <div class="ck">${parts.join('')}</div>
    <p class="u-flex u-mt"><button class="btn primary" id="ckOk">知道了</button><button class="btn" id="ckTpl">下载标准模板</button></p>`;
  $('#modal').hidden=false;
  $('#ckOk').onclick=closeModal; $('#ckTpl').onclick=downloadTemplate; if($('#ckRules')) $('#ckRules').onclick=openRuleCheck; if($('#ckAdjust')) $('#ckAdjust').onclick=()=>ruleDraft(RULE_POLICY.ruleset);
  if($('#ckBriefOv')) $('#ckBriefOv').onclick=()=>{ closeModal(); setTab('overview'); };
  if($('#ckBriefRiser')&&ck.deltaBrief&&ck.deltaBrief.topRiser) $('#ckBriefRiser').onclick=()=>{ const g=ck.deltaBrief.topRiser.group; closeModal(); navigateWithContext('explore',{brand:g,x:'T_M'}); };
  if($('#ckBriefLanded')) $('#ckBriefLanded').onclick=()=>{ closeModal(); if(typeof NPD_UI!=='undefined'){ NPD_UI.subtab='catalog'; NPD_UI.catStatus='landed'; } setTab('npd'); if(typeof renderNpdTab==='function') renderNpdTab(); };
  $$('.ck-q-act',$('#modalBody')).forEach(btn=>btn.onclick=()=>{
    const act=btn.dataset.qact;
    closeModal();
    if(act==='rules-group'||act==='rules-pband'){
      if(typeof ruleDraft==='function'&&RULESET) ruleDraft(RULE_POLICY?RULE_POLICY.ruleset:RULESET);
      else if(typeof openRulesMenu==='function') openRulesMenu($('#btnRules'));
    }else if(act==='explore-dim'){
      navigateWithContext('explore',{x:F('HEIGHT')?'HEIGHT':F('WIDTH')?'WIDTH':'BRAND'});
    }else if(act==='explore-neg'){
      navigateWithContext('explore',{x:'BRAND'});
      if(typeof setBT==='function') setBT('models');
    }
  });
}
/* 标准模板：GfK 明细的 47 个标准列 + 3 行示例 + 字段说明 */
async function templateWorkbook(){
  await ensureXLSX();
  const ex=genSampleRows(20261009,'示例国家',50000).slice(1,4);
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([HEADER,...ex]),'GfK明细模板');
  const req={MONTH:'必需',UNITS:'必需'}, imp=new Map(FIELD_IMPACT.map(([k,,why])=>[k,why]));
  const rows=[['列名（表头写这个）','中文','是否必需','说明 / 缺了会怎样'],...DEFS.map(d=>[d.a[0],d.l,req[d.k]||(imp.has(d.k)?'建议':'可选'),d.k==='MONTH'?'年月，如 202501、2025-01':d.k==='UNITS'?'销售台数':(imp.get(d.k)?'缺了：'+imp.get(d.k):(FIELD_DESC[d.k]||''))])];
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'字段说明');
  return wb;
}
const TPL_NAME='AnyD_GfK明细标准模板.xlsx';
async function downloadTemplate(){ try{ const wb=await templateWorkbook(); const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'}); await exportOut('template',TPL_NAME,new Blob([buf],{type:XLSX_TYPE}),''); }catch(e){ alert(e.message); } }

/* 整批只读预检查：虚拟推演保存 / 改名 / 主题变更，不执行真实动作。 */
async function validateBatch(commands){
 const errors=[],warnings=[],folders=clone(LIB.folders),items=clone(LIB.items),reports=clone(REPORTS);let cfg=clone(STATE);
 const bad=(i,m)=>errors.push(`第 ${i+1} 步：${m}`);
 const name=(q,arr,what)=>{if(q==null||!String(q).trim())throw new Error(`请说明${what}名称`);const exact=arr.find(x=>x.id===q||x.name===q);if(exact)return exact;const hits=arr.filter(x=>x.name.includes(String(q)));if(hits.length!==1)throw new Error(hits.length?`${what}名称不明确：${q}`:`找不到${what}「${q}」`);return hits[0];};
 const folder=(q,create=false)=>{if(q==null||q===''||q==='未归类')return null;let f=folders.find(f=>f.name===q);if(!f&&create){f={id:'virtual-'+folders.length,name:q};folders.push(f);}if(!f)throw new Error(`找不到主题「${q}」`);return f.id;};
 const market=m=>{if(m&&!['ALL','全部','全部市场'].includes(m)&&!mktCol()?.labels.includes(m))throw new Error(`数据里没有市场「${m}」`);};
 const period=p=>{if(!p)return;if(p.preset&&!['all','lastyear','ytd','ytdp','mat','l3m','lm'].includes(p.preset)&&!/^Y\d{4}$/.test(p.preset))throw new Error('期间预设不正确：'+p.preset);if(!p.preset&&(!parseYM(p.from)||!parseYM(p.to||p.from)))throw new Error('起止月份格式不正确');};
 const spec=sp=>{if(!sp||typeof sp!=='object'||Array.isArray(sp))throw new Error('设置码应为对象');market(sp.market);period(sp.period);if(sp.filters!=null&&!Array.isArray(sp.filters))throw new Error('filters 必须是数组');for(const f of sp.filters||[]){if(f.min!=null&&!Number.isFinite(+f.min)||f.max!=null&&!Number.isFinite(+f.max))throw new Error('区间条件必须是数字');if(f.min!=null&&f.max!=null&&+f.min>+f.max)throw new Error('区间下限不能大于上限');if(f.values!=null&&!Array.isArray(f.values))throw new Error('values 必须是数组');}
  const e=[],s=viewToState(sp,e);if(e.length)throw new Error(e.join('；'));return s;
 };
 for(const [i,c] of commands.entries()){
  try{
   const a=c.action||'setView';if(!['setView','result',...Object.keys(ACTIONS)].includes(a))throw new Error(`未知操作「${a}」`);
   if(commands.length>1&&['importData','importLibrary','setRuleset','previewClassification','applyClassification'].includes(a))throw new Error('导入数据 / 导入分析 / 换分类口径请单独执行，完成后再提交分析批次');
   if(c.period)period(c.period);if(c.market)market(c.market);
   if(a==='setView')cfg=spec(c.spec||{});
   if(a==='saveAnalysis'){const fid=folder(c.folder,true);if(c.view&&!['chart','table','models','图','数据表','型号榜'].includes(c.view))throw new Error('看板显示方式不正确');items.push({id:'virtual-item-'+i,name:String(c.name||'未命名'),folder:fid,cfg:clone(cfg),onBoard:!!c.onBoard});}
   if(['openAnalysis','updateAnalysis','renameAnalysis','moveAnalysis','deleteAnalysis','setOnBoard'].includes(a)){
    const it=c.name?name(c.name,items,'分析'):a==='updateAnalysis'?items.find(x=>x.id===ACTIVE_ITEM):null;if(!it)throw new Error('请说明分析名称');
    if(a==='openAnalysis')cfg=clone(it.cfg);if(a==='updateAnalysis')it.cfg=clone(cfg);
    if(a==='renameAnalysis'){if(!c.newName?.trim())throw new Error('请给出新名称');it.name=c.newName.trim();}
    if(a==='moveAnalysis')it.folder=folder(c.folder,true);if(a==='deleteAnalysis')items.splice(items.indexOf(it),1);
   }
   if(a==='createFolder'){if(!c.name?.trim())throw new Error('主题名称不能为空');folder(c.name.trim(),true);}
   if(['renameFolder','deleteFolder','topicSettings','copyTopic'].includes(a)){
    const fid=folder(c.name);if(!fid)throw new Error('请指定一个已命名主题');const f=folders.find(x=>x.id===fid);
    if(a==='renameFolder'){if(!c.newName?.trim())throw new Error('请给出新名称');f.name=c.newName.trim();}
    if(a==='deleteFolder'){folders.splice(folders.indexOf(f),1);for(let j=items.length-1;j>=0;j--)if(items[j].folder===fid){if(c.withItems)items.splice(j,1);else items[j].folder=null;}}
    if(a==='copyTopic'){const dest=folder(c.newName||f.name+'（副本）',true);for(const x of items.filter(x=>x.folder===fid))items.push({...clone(x),id:'copy-'+i+'-'+x.id,folder:dest});}
    if((c.from||c.to)&&(!parseYM(c.from)||!parseYM(c.to)))throw new Error('主题起止月份不正确');
   }
   if(['showBoard','setBoardPeriod','exportFolder'].includes(a)&&c.folder!=null)folder(c.folder);
   if(a==='setBoardPeriod'&&c.on!==false&&(!parseYM(c.from)||!parseYM(c.to||c.from)))throw new Error('请给出有效起止月份');
   if(a==='exportFile'&&!['png','xlsx','csv','models','library','withData','template'].includes(c.kind||'png'))throw new Error('导出类型不正确');
   if(a==='buildReport'){
    const type=c.type||(c.folder&&!c.sections&&!c.items?'folder':c.sections||c.items?'custom':'full');if(!['full','folder','custom'].includes(type))throw new Error('报告类型不正确');
    if(type==='folder'){const fid=folder(c.folder);if(!items.some(x=>x.folder===fid))throw new Error('这个主题没有分析可生成报告');}
    if(type==='custom'&&!(c.items?.length||c.sections?.length))throw new Error('专题报告需要章节或常用分析');
    for(const n of c.items||[])name(n,items,'分析');for(const section of c.sections||[]){if(section.analysis)name(section.analysis,items,'分析');else if(section.spec)spec(section.spec);else if(!section.cfg)throw new Error('报告章节缺少设置码');}
    if(c.focus)spec({filters:[{field:c.focus.field,values:[c.focus.value]}]});
    const prior=c.title&&reports.find(r=>r.name===c.title);
    if(c.texts!=null||c.summary!=null){if(!prior||!c.sourceToken||c.sourceToken!==prior.sourceToken||prior.dataSig!==dataSig())throw new Error('解读必须带上该报告返回的 sourceToken，且数据与口径保持一致；先生成报告取数');}
    if(c.title&&!prior)reports.push({name:c.title,id:'virtual-report-'+i});
   }
   if(['showReport','exportReport','deleteReport'].includes(a)){const r=name(c.name,reports,'报告');if(a==='deleteReport')reports.splice(reports.indexOf(r),1);}
   if(a==='buildLineup'){
    if(!DS?.cols?.MODEL)throw new Error('当前数据缺少型号（MODEL）列，无法生成对阵图');
    if(c.axisMode&&!['fb_segg','seg','group','brand'].includes(c.axisMode))throw new Error('axisMode 仅支持 fb_segg / seg / group / brand');
    if(c.ladder&&!['standard','entry','ruleset','step','custom'].includes(c.ladder))throw new Error('ladder 仅支持 standard / entry / ruleset / step / custom');
    if(c.emptyRowsMode&&!['trim','hide','all'].includes(c.emptyRowsMode))throw new Error('emptyRowsMode 仅支持 trim / hide / all');
    if(c.cardPreset&&!AnyDLineup.CARD_PRESETS?.[c.cardPreset])throw new Error('cardPreset 仅支持 standard / compete / dense');
    if(c.priceStep!=null&&(!Number.isFinite(+c.priceStep)||+c.priceStep<10))throw new Error('priceStep 须为 ≥ 10 的数字');
    if(c.priceEdges!=null&&(!Array.isArray(c.priceEdges)||!AnyDLineup.parsePriceEdges(c.priceEdges).length))throw new Error('priceEdges 须为正数数组');
    if(c.formats&&(!Array.isArray(c.formats)||c.formats.some(x=>!['pptx','xlsx','png'].includes(x))))throw new Error('对阵导出格式仅支持 pptx / png / xlsx');
   }
   if(a==='exportLineup'){
    if(c.name&&!LINEUPS.some(x=>x.id===c.name||x.name===c.name||x.name.includes(String(c.name))))throw new Error(`找不到对阵阵容「${c.name}」`);
    if(c.emptyRowsMode&&!['trim','hide','all'].includes(c.emptyRowsMode))throw new Error('emptyRowsMode 仅支持 trim / hide / all');
    if(c.cardPreset&&!AnyDLineup.CARD_PRESETS?.[c.cardPreset])throw new Error('cardPreset 仅支持 standard / compete / dense');
    if(c.formats&&(!Array.isArray(c.formats)||c.formats.some(x=>!['pptx','xlsx','png'].includes(x))))throw new Error('对阵导出格式仅支持 pptx / png / xlsx');
   }
   if(c.formats&&!['buildLineup','exportLineup'].includes(a)){
     if(!Array.isArray(c.formats)||c.formats.some(x=>!['html','doc','pptx','onepager','pdf'].includes(x)))throw new Error('文件联动自动导出支持 html / doc / pptx / onepager / pdf（其中 pdf 需桌面端）。');
     if(c.formats.includes('pdf')&&!window.__ANYD_DESKTOP__?.renderHtmlToPdf)throw new Error('自动导出 PDF 需要使用本地 AnyD 桌面版；浏览器版请在报告页点击「存为 PDF」。');
   }
   if(a==='setRuleset'&&WEB){throw new Error('分类口径只能由用户在工作台顶部「口径」里修改并应用为新版本，智小能不能代改');}if(a==='setRuleset'){assertRuleMutable();name(c.name,allRulesets(),'分类口径');}if(WEB&&!projectRulesReady()&&!['importData','result','listRulesets','setTheme'].includes(a))requireProjectRules();
   if(a==='importData'||a==='importLibrary'||a==='importEprel'){const files=a==='importData'||a==='importEprel'?[].concat(c.files||c.file||[]):[c.file];if(!files.length||files.some(x=>!x||/[\\/]/.test(x)||x==='..'))throw new Error('请给出工作空间根目录内的文件名');for(const f of files){try{if(WEB)await WEB.fs.bytes(f);else warnings.push('连接工作文件夹后检查文件：'+f);}catch{throw new Error(`工作空间中读不到「${f}」`);}}warnings.push('文件已找到；具体列名和数据质量在导入时检查。');}
   if(a==='saveNpdConcept'){if(!c.name||!String(c.name).trim())throw new Error('请给出新品立项草案名称（name）');if(!c.seg||!String(c.seg).trim())throw new Error('请给出目标分类（seg）');}
   if(a==='addWatchSite'){if(!c.url||!/^https?:\/\//i.test(String(c.url).trim()))throw new Error('addWatchSite 需要以 http:// 或 https:// 开头的 url');}
   if(a==='ingestWebModels'){if(!(Array.isArray(c.models)&&c.models.length)&&!(typeof c.html==='string'&&c.html.trim())&&!(typeof c.text==='string'&&c.text.trim()))throw new Error('ingestWebModels 需要提供 html、text 或非空 models 数组');}
   if(a==='getPlanContext'&&c.priceEdges!=null&&(!Array.isArray(c.priceEdges)||c.priceEdges.some(n=>!Number.isFinite(+n)||+n<=0)))throw new Error('getPlanContext 的 priceEdges 须为正数数组');
   if(a==='applyPlanInsights'&&!(c.persona||c.conclusions||c.targetBar||c.target27||c.futureLineup||c.issues))throw new Error('applyPlanInsights 需至少提供 persona / conclusions / targetBar / target27 / futureLineup / issues 中任意一项');
  }catch(e){bad(i,e.message);}
 }
 return {ok:errors.length===0,errors,warnings,dataSig:dataSig(),checked:commands.length};
}

/* HTML 项目：主存储、队列、心跳与授权恢复。 */
let WEB_SAVED_HANDLE=null,WEB_CONNECTING=false;
const WEB_HANDLE_KEY=EMB?'anyd-html-export-dir-'+EMB.id:'anyd-html-v3-dir-'+NS;   // 2.9.0：按工作台位置各记各的文件夹
function appSettings(){return {rulePolicy:RULE_POLICY?clone(RULE_POLICY):null,lib:clone(LIB),reports:clone(REPORTS),trash:clone(TRASH),lineups:clone(LINEUPS),lineupActive:LINEUP_ACTIVE,npd:typeof npdPersistState==='function'?npdPersistState():(typeof NPD!=='undefined'?clone(NPD):null),plan:typeof planPersistState==='function'?planPersistState():null,rulesets:clone(RULESETS),ruleset:RULESET&&RULESET.id,hideBuiltin:builtinHidden(),last:clone(STATE),market:CUR_MKT,unit:UNIT,btab:BT,reportSel:REPORT_SEL,boardFolder:BOARD_FOLDER,activeItem:ACTIVE_ITEM,tab:curTab(),importCheck:LAST_CHECK};}
/* 保存出错：任务队列先停住（已执行未保存的那一步留着待补存），轮询和心跳照常，心跳报 error。
   非冲突类错误自动重试 3 次（3、10、30 秒后）；冲突 / 写入权变化不自动重试，需要「重新载入已保存内容」。 */
function webFault(e){if(!WEB)return;const w=WEB,msg=e.message||String(e);if(w.queue)w.queue.blocked=true;if(w.blocked&&w.error===msg)return;w.error=msg;w.blocked=true;w.save='error';updateLinkBtn();
 const conflict=e.code==='CONFLICT'||/写入权|其他页面|冲突/.test(msg);w.retries=w.retries||0;
 if(!conflict&&w.retries<3){const wait=[3000,10000,30000][w.retries++];clearTimeout(w.retryTimer);w.retryTimer=setTimeout(()=>webRetry(true).catch(()=>{}),wait);toast(`保存出错，${wait/1000} 秒后自动重试：${msg}`);}
 else toast((conflict?'已停止写入：':'自动重试未成功，已停止写入：')+msg);}
async function webRetry(auto=false){const w=WEB;if(!w||!w.blocked&&!w.queue?.blocked)return;clearTimeout(w.retryTimer);const before=w.error;w.blocked=false;w.error='';
 try{if(w.queue.pendingCommit)await w.queue.retry();await webFlush(true,true);if(w.queue.blocked)await w.queue.retry();w.retries=0;w.save=w.epoch>w.saved?'dirty':'saved';updateLinkBtn();await webPulse(w).catch(()=>{});toast('已恢复保存');}
 catch(e){w.blocked=true;w.error=before;webFault(e);if(!auto)throw e;}}
function webDirty(data=false){if(!WEB||WEB.restoring)return;WEB.epoch++;if(data)WEB.dataEpoch=WEB.epoch;clearTimeout(WEB.saveTimer);if(WEB.save!=='error')WEB.save='dirty';if(!WEB.busy&&!REPORT_DEPTH&&!WEB.queue?.running)WEB.saveTimer=setTimeout(()=>webFlush().catch(webFault),800);updateFolderBtn();}
function webSettings(){let cached={};if(!WEB){if(!EMB){for(const [k,v] of MEM){try{cached[k]=JSON.parse(v);}catch{}}}else for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(LSP)){try{cached[k.slice(LSP.length)]=JSON.parse(localStorage.getItem(k));}catch{}}}}return Object.assign({},cached,WEB?.settings||{},appSettings());}
function packCache(ds,packed){if(ds&&packed)Object.defineProperty(ds,'_packed',{value:packed,configurable:true,writable:true,enumerable:false});return packed;}
function webSnapshot(){const s={settings:webSettings(),epoch:WEB.epoch};if(WEB.dataEpoch>WEB.dataSaved||!WEB.project.current.payload.dataset)s.data=DS?._packed||packCache(DS,encodeDataset(DS));return s;}
function webSaved(p,s){if(!WEB)return;WEB.saved=Math.max(WEB.saved,s.epoch);if(s.data)WEB.dataSaved=Math.max(WEB.dataSaved,s.epoch);WEB.error='';WEB.retries=0;WEB.save=WEB.epoch>WEB.saved?'dirty':'saved';updateLinkBtn();}
async function webFlush(force=false,retrying=false){const w=WEB;if(!w||w.restoring||w.busy||REPORT_DEPTH||(!force&&w.queue?.running))return;if(!retrying&&(w.blocked||w.queue?.blocked))throw new Error('项目保存异常，请在「工作文件夹」菜单里点「重新保存」');if(w.writing){await w.writing;return webFlush(force,retrying);}if(w.epoch<=w.saved&&w.dataEpoch<=w.dataSaved)return;const snapshot=webSnapshot();w.save='saving';updateFolderBtn();w.writing=w.project.commit(snapshot).then(p=>webSaved(p,snapshot));try{await w.writing;}finally{w.writing=null;}if(w.epoch>w.saved)return webFlush(force,retrying);}
function webCacheSettings(settings){if(!EMB)return;for(const [k,v]of Object.entries(settings)){try{localStorage.setItem(LSP+k,JSON.stringify(v));}catch{}}}
async function webRestore(settings,packed,preDecoded){const w=WEB;w.restoring=true;try{
 w.settings=clone(settings);RULE_POLICY=settings.rulePolicy?clone(settings.rulePolicy):null;webCacheSettings(settings);loadLib();loadReports();loadTrash();loadLineups();if(typeof loadNpd==='function')loadNpd();if(typeof loadPlanDeck==='function')loadPlanDeck();RULESETS=(settings.rulesets||[]).filter(rulesetValid);RULESET=activeRuleset();CUR_MKT=settings.market||'ALL';UNIT=settings.unit==='M'?'M':'auto';BT=settings.btab==='models'?'models':'table';BOARD_FOLDER=settings.boardFolder;REPORT_SEL=settings.reportSel||null;REPORT_LIVE=null;ACTIVE_ITEM=settings.activeItem||null;LAST_CHECK=settings.importCheck||null;
 if(packed){DS=preDecoded||decodePackedDataset(packed.meta,packed.bytes);packCache(DS,packed);prepare(DS);DATA_CONTENT_HASH=await AnyDVersion.data(packed.meta,packed.bytes);if(EMB)idb.set(DSKEY,{n:DS.n,ym:DS.ym,cols:DS.cols,source:DS.source,report:DS.report}).catch(()=>{});}
 const targetTab=settings.tab==='overview'?'overview':settings.tab==='board'?'board':settings.tab==='report'?'report':settings.tab==='lineup'?'lineup':settings.tab==='npd'?'npd':settings.tab==='plan'?'plan':'explore';
 STATE=normCfg(settings.last||clone(DEFAULT));if(settings.theme)document.documentElement.dataset.theme=settings.theme;setLayout(settings.layout||'B');$('#rulesName').textContent=RULESET.name;
 $$('.tab').forEach(b=>b.classList.toggle('on',b.dataset.tab===targetTab));
 $('#explore').hidden=targetTab!=='explore';$('#board').hidden=targetTab!=='board';$('#reportView').hidden=targetTab!=='report';$('#lineupView').hidden=targetTab!=='lineup';$('#overviewView').hidden=targetTab!=='overview';if($('#npdView'))$('#npdView').hidden=targetTab!=='npd';if($('#planView'))$('#planView').hidden=targetTab!=='plan';
 afterDataChange();setBT(BT);updateReportCount();updateLineupCount();setTab(targetTab);
 w.saved=w.epoch;w.dataSaved=w.dataEpoch;
 }finally{w.restoring=false;}}
function decodePackedDataset(meta,bytes){
 const n=meta.n;if(!Number.isInteger(n)||n<1||n>10000000)throw new Error('数据行数不正确');
 const aligned=(bytes.byteOffset&7)===0;
 const buf=aligned?bytes.buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
 const baseOff=aligned?bytes.byteOffset:0;
 const T={i32:Int32Array,i32n:Int32Array,f32:Float32Array,f64:Float64Array,Uint8Array,Uint16Array,Int32Array};
 const view=(e,o)=>{if(!T[e])throw new Error('数据编码不正确');return new T[e](buf,baseOff+o,n);};
 const ymOut=new Int32Array(n);ymOut.set(view('i32',meta.ym.off));
 const ds={n,ym:ymOut,cols:{},source:meta.source,report:meta.report};
 for(const[k,c]of Object.entries(meta.cols)){
  if(c.kind==='cat'){const codes=new Int32Array(n);codes.set(view(c.enc,c.off));ds.cols[k]={kind:'cat',header:c.header,labels:c.labels,codes};}
  else{const v=view(c.enc,c.off),vals=new Float64Array(n);if(c.enc==='i32n'){for(let i=0;i<n;i++){const x=v[i];vals[i]=x===-2147483648?NaN:x;}}else vals.set(v);ds.cols[k]={kind:'num',header:c.header,vals};}
 }
 decodeRaw(ds,meta,view);return ds;
}
async function webExecute(c,t){const w=WEB;await webFlush(true);const before=webSettings(),beforeDS=DS,beforeHash=DATA_CONTENT_HASH;w.busy=true;clearTimeout(w.saveTimer);document.body.classList.add('html-task-running');
 try{
  if(t.dataSig&&t.dataSig!==dataSig()&&!['importData','setRuleset'].includes(c.action))throw new Error('数据或口径已改变，请核对后新建任务');
  const a=c.action||'setView';if(!['importData','result','listRulesets','setTheme'].includes(a))requireProjectRules();BRIDGE.instant=true;let out={id:c.id,action:a,ok:true,at:new Date().toISOString()};
  if(a==='setView')Object.assign(out,applyView(c.spec||{}));else if(a==='result'){}else if(ACTIONS[a])Object.assign(out,await ACTIONS[a](c)||{});else throw new Error('未知操作：'+a);
  BRIDGE.instant=false;if(out.ok===false)throw new Error((out.errors||[]).join('；'));
  if(['setView','result'].includes(a)||VIEW_ACTS.has(a)){Object.assign(out,bridgeResult());if(c.png!==false){const b=await chartBlob();if(b){await bWrite('anyd_chart.png',b);out.png='AnyD联动/anyd_chart.png';}}}
  out.dataSig=dataSig();out.provenance=provenance();w.epoch++;return {result:out,snapshot:webSnapshot()};
 }catch(e){await webRestore(before,encodeDataset(beforeDS));DATA_CONTENT_HASH=beforeHash;throw e;}
 finally{BRIDGE.instant=false;w.busy=false;hideLoading();}
}
async function webPreflight(commands,t){await webFlush(true);if(t.dataSig&&t.dataSig!==dataSig())return {ok:false,errors:['数据或分类口径已改变，请核对后提交新任务'],dataSig:dataSig()};return validateBatch(commands);}
function webBrowserId(){let v=null;try{v=localStorage.getItem('anyd-browser-id');if(!v){v=crypto.randomUUID();localStorage.setItem('anyd-browser-id',v);}}catch{}return v;}
function webToken(){let v=sessionStorage.getItem('anyd-html-owner');if(!v){v=crypto.randomUUID();sessionStorage.setItem('anyd-html-owner',v);}return v;}
function webRequireIdle(w=WEB,ignoreOperation=false){if(w&&(w.busy||w.queue?.running||w.queue?.list().some(t=>t.status==='queued')||!ignoreOperation&&!$('#loading').hidden))throw new Error('当前有导入或分析任务，请完成任务，或在智小能「任务进度」中停止后续步骤，再切换文件夹。');}
async function webPause(w){if(!w)return;clearTimeout(BRIDGE.curT);clearTimeout(BRIDGE.infoT);w.stopped=true;if(w.queue)w.queue.stopped=true;clearInterval(w.timer);clearTimeout(w.retryTimer);clearTimeout(w.saveTimer);w.worker?.terminate();if(w.poll)await w.poll.catch(()=>{});if(w.queue){await w.queue.submitTail;await w.queue.ioTail;}}
async function webRelease(w){if(!w)return;await webPause(w);await w.fs.write('AnyD联动/anyd_heartbeat.json',{version:AnyDVersion.app,runtime:'html',status:'offline',projectId:w.project.current.projectId,at:new Date().toISOString()}).catch(()=>{});await w.lease.release();}
async function webConnect(dir,opt={}){if(WEB_CONNECTING)throw new Error('正在切换工作文件夹，请稍候');webRequireIdle();return withOperation('打开工作文件夹',['读取项目','加载数据','恢复分析与报告','完成连接'],()=>webConnectInner(dir,opt));}
async function webConnectInner(dir,opt={}){
 if(WEB_CONNECTING)throw new Error('正在切换工作文件夹，请稍候');
 const old=WEB,oldIO=BRIDGE.io,oldSavedHandle=WEB_SAVED_HANDLE,oldDemo=DEMO,oldSample=SAMPLE_OK,oldStep=WELCOME_STEP,oldReady=old?.queue?.ready;
 let lease,w,oldSettings,oldData,oldCounters,oldPaused=false,sharedLease=false,activated=false,success=false;
 const demoSettings=!old?webSettings():null,demoData=!old?(DS?._packed||(DS?packCache(DS,encodeDataset(DS)):null)):null;
 WEB_CONNECTING=true;document.body.classList.add('html-project-switching');if(old?.queue)old.queue.ready=false;
 try{
  if(old){await old.queue?.submitTail;webRequireIdle(old,true);if(await old.dir.isSameEntry(dir)){if(!opt.reload){if(opt.mode==='new')throw new Error('这是当前工作文件夹，请选择尚未建立 AnyD 项目的文件夹。');return;}sharedLease=true;}}
  const R=AnyDBrowserRuntime,fs=new R.FolderFS(dir),project=new R.Project(fs);await project.init({readOnly:true});const fresh=project.isNew;
  if(opt.mode==='existing'&&fresh)throw new Error('这个文件夹尚未建立 AnyD 项目。请返回并选择「新建工作文件夹」。');
  if(opt.mode==='new'&&!fresh)throw new Error('这个文件夹已有 AnyD 项目。请使用「打开已有项目」，或选择其他文件夹新建。');
  operationStage(1,'加载「'+dir.name+'」的数据…');await tick();
  const [settings,packed]=fresh?[null,null]:await Promise.all([project.settings(),project.loadData()]);
  const preDecoded=packed?decodePackedDataset(packed.meta,packed.bytes):null;
  const peer=await fs.json('AnyD联动/anyd_heartbeat.json');if(peer?.desktop&&!window.__ANYD_DESKTOP__?.isDesktop&&peer.status!=='offline'&&Date.now()-Date.parse(peer.at)<30000)throw new Error('桌面 App 正在使用这个工作文件夹，请先退出桌面版，或选择其他文件夹。');
  if(sharedLease){if(old.project.current.projectId!==project.current.projectId)throw new Error('磁盘上的项目编号已改变，请先关闭当前文件夹，再重新打开。');lease=old.lease;await lease.check();}
  else{lease=new R.WriterLease(fs,project.current.projectId,webToken(),webBrowserId());await lease.acquire();}
  if(old){if(!opt.discardChanges)await webFlush(true);oldSettings=webSettings();oldData=DS?._packed||packCache(DS,encodeDataset(DS));oldCounters={saved:old.saved,dataSaved:old.dataSaved,save:old.save};oldPaused=true;await webPause(old);webRequireIdle(old,true);}
  const copyData=fresh&&opt.copyData?(DS?._packed||packCache(DS,encodeDataset(DS))):null,embeddedSettings=fresh&&EMB?webSettings():null;project.guard=()=>lease.check();
  w={dir,fs,project,lease,settings:{},epoch:0,saved:0,dataEpoch:0,dataSaved:0,busy:false,restoring:false,blocked:false,error:'',save:'saved',retries:0,tickErrors:0,linkError:'',lastPulse:0,stopped:false};WEB=w;activated=true;BRIDGE.dir=dir;BRIDGE.io=await dir.getDirectoryHandle(LINK_DIR,{create:true});clearTimeout(BRIDGE.curT);
  if(!EMB&&(fresh||!packed)){w.restoring=true;try{await resetFolderState();}finally{w.restoring=false;}}const initialSettings=embeddedSettings||webSettings();await project.persistInitial();
  operationStage(2,fresh?'建立新项目…':'恢复分类口径、看板和报告…');await tick();
  if(!fresh)await webRestore(settings,packed,preDecoded);else{w.settings=initialSettings;if(copyData)await webRestore(initialSettings,copyData);w.epoch=1;w.dataEpoch=1;await webFlush();}
  // 4.0：旧口径补上集团与价位段，保留分类规则和历史版本链；存储层照常验证下一版。
  if(!fresh&&RULE_POLICY&&(!RULE_POLICY.ruleset.groups||!RULE_POLICY.ruleset.priceBands)){
    const prev=clone(RULE_POLICY),rs=clone(prev.ruleset);
    rs.groups=clone(rsGroups(rs));rs.priceBands=clone(rsBands(rs));validateProjectRules(rs);
    RULESET=rs;RULESETS=[clone(rs)];const version=(prev.version||1)+1,hash=ruleHash(),at=new Date().toISOString();
    RULE_POLICY={...prev,ruleset:clone(rs),hash,version,confirmedAt:at,history:[...(prev.history||[{version:prev.version||1,ruleset:prev.ruleset,hash:prev.hash,appliedAt:prev.confirmedAt}]),{version,ruleset:clone(rs),hash,appliedAt:at,note:'升级到 4.0：补充默认集团对照和价位段，保留分类规则'}]};
    w.settings.rulePolicy=clone(RULE_POLICY);if(DS)reclassify();w.epoch++;await webFlush(true);
  }
  w.queue=new R.Queue(project,{execute:webExecute,preflight:webPreflight,onChange:webTaskChanged,onSaved:webSaved,onFault:webFault});await w.queue.init();
  operationStage(3,'保存连接状态并生成索引…');await tick();
  await Promise.all([bWrite('anyd_info.json',window.AnyD.info()),bWrite('anyd_current.json',Object.assign({at:new Date().toISOString()},bridgeResult())),webPulse(w)]);
  if(old&&!sharedLease)await webRelease(old);
  WEB_SAVED_HANDLE=dir;ls.set('hasUsedFolder',true);try{if(window.__ANYD_DESKTOP__?.saveDirHandle)await window.__ANYD_DESKTOP__.saveDirHandle(WEB_HANDLE_KEY,dir);else await idb.set(WEB_HANDLE_KEY,dir);}catch{toast('已打开；当前浏览器无法记住文件夹，下次需重新选择。');}window.__ANYD_DESKTOP__?.notifyWorkspace?.(dir);
  DEMO=false;SAMPLE_OK=false;WELCOME_STEP=null;success=true;
  toast(old&&!sharedLease?`已切换到「${dir.name}」。如需智小能继续操作，请同步切换它的工作文件夹。`:`已打开「${dir.name}」，内容自动保存到文件夹。`);
 }catch(e){
  if(w){await webPause(w);}if(lease&&!sharedLease)await lease.release();
  WEB=old;WEB_SAVED_HANDLE=oldSavedHandle;BRIDGE.dir=old?.dir||null;BRIDGE.io=old?oldIO:null;
  if(old&&activated){try{await webRestore(oldSettings,oldData);Object.assign(old,oldCounters);}catch(restoreError){webFault(restoreError);}}
  else if(!old&&activated){WEB=w;try{await webRestore(demoSettings,demoData);MEM.clear();for(const[k,v]of Object.entries(demoSettings))MEM.set(k,JSON.stringify(v));}finally{WEB=null;}}
  DEMO=oldDemo;SAMPLE_OK=oldSample;WELCOME_STEP=oldStep;
  throw e;
 }finally{
  WEB_CONNECTING=false;document.body.classList.remove('html-project-switching');
  if(success){w.queue.start();webStartPolling(w);bridgeSyncInfo();}
  else if(old){old.stopped=false;if(old.queue){old.queue.stopped=false;old.queue.ready=oldReady;old.queue.pump();}if(oldPaused){webStartPolling(old);bridgeSyncInfo();}}
  updateLinkBtn();
 }
}
/* 3.6.0：任务刚做完、还在收尾保存时（没有排队的任务），稍等几秒再判断是否空闲，不直接报「有任务」 */
async function webSettle(w,ms=3000){const end=Date.now()+ms;while(Date.now()<end&&w&&(w.busy||w.queue?.running)&&!w.queue?.list().some(t=>t.status==='queued'))await new Promise(r=>setTimeout(r,100));}
async function webDisconnect(show=true,discard=false){if(WEB_CONNECTING)throw new Error('正在切换工作文件夹，请稍候');const w=WEB;if(!w)return;await webSettle(w);webRequireIdle(w);if(!discard)await webFlush(true);await webRelease(w);webCacheSettings(webSettings());WEB=null;BRIDGE.dir=null;BRIDGE.io=null;window.__ANYD_DESKTOP__?.notifyWorkspace?.(null);clearTimeout(BRIDGE.curT);DEMO=false;if(!EMB)await resetFolderState();WELCOME_STEP=null;updateLinkBtn();if(show)toast('已关闭当前工作文件夹，已保存的内容仍保留在文件夹里。');}

function webStartPolling(w){const source='let t;onmessage=()=>{clearInterval(t);t=setInterval(()=>postMessage(1),1000)}';try{const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));w.worker=new Worker(url);URL.revokeObjectURL(url);w.worker.onmessage=()=>webTick(w);w.worker.postMessage(1);}catch{w.timer=setInterval(()=>webTick(w),1000);}}
/* 每秒一次：写心跳（每 5 秒）+ 扫描队列。读写偶尔出错不停机，连续 5 次才在按钮上提示；写入权变化才停止写入 */
function webTick(w){if(w.stopped||w.poll||WEB_CONNECTING)return;w.poll=(async()=>{try{if(Date.now()-w.lastPulse>=5000)await webPulse(w);await w.queue.scan();w.tickErrors=0;if(w.linkError){w.linkError='';updateLinkBtn();}}
 catch(e){if(/写入权/.test(e.message))return webFault(e);w.tickErrors++;if(w.tickErrors>=5&&!w.linkError){w.linkError=e.name==='NotAllowedError'?'文件夹授权已失效，请在「工作文件夹 → 故障处理」里点「重新允许访问文件夹」':'读写文件夹出错：'+e.message;updateLinkBtn();}}})().finally(()=>w.poll=null);}
async function webPulse(w){if(w.stopped)return;await w.lease.pulse();w.lastPulse=Date.now();const t=w.queue?.list().find(t=>t.status==='running'),q=w.queue?.stats()||{};const isDesk=!!(window.__ANYD_DESKTOP__?.isDesktop);await w.fs.write('AnyD联动/anyd_heartbeat.json',{version:AnyDVersion.app,runtime:'html',desktop:isDesk,client:isDesk?'desktop':'browser',platform:isDesk?(window.__ANYD_DESKTOP__.platform||undefined):undefined,instanceId:w.lease.token,at:new Date().toISOString(),status:w.blocked||w.queue?.blocked?'error':!projectRulesReady()?'setup':t?'busy':'ready',protocolMajor:4,rulePolicy:projectRulesReady()?'locked':'pending',ruleVersion:projectRulesReady()?(RULE_POLICY.version||1):undefined,ruleName:projectRulesReady()?RULE_POLICY.ruleset.name:undefined,error:w.error||undefined,projectId:w.project.current.projectId,revision:w.project.current.revision,dataSig:dataSig(),taskId:t?.id,completed:t?.completed,total:t?.steps.length,progress:t?.progress,etaSeconds:q.etaSeconds??undefined,queued:q.queued,lastScanAt:q.lastScanAt,rejected:q.rejected,lastRejected:q.lastRejected||undefined,visibility:document.visibilityState,note:document.hidden&&(t||q.queued)?'工作台页面在后台，任务照常执行，可能稍慢；页面不能关闭':undefined});}
/* 任务结束提醒：页面上弹提示；页面在后台时标签标题显示「✓ 任务完成」，切回来后恢复 */
function webNotifyDone(tasks){const w=WEB;if(!w)return;w.seen=w.seen||new Map();const DONE={succeeded:'已完成',failed:'失败',cancelled:'已停止',interrupted:'已中断'};
 for(const t of tasks){const was=w.seen.get(t.id);w.seen.set(t.id,t.status);if(was==='running'&&DONE[t.status]){const msg=`智小能的任务「${t.label||t.id}」${DONE[t.status]}（${t.completed}/${t.steps.length} 步）`;toast(msg);if(document.hidden)w.doneTitle=(t.status==='succeeded'?'✓ 任务完成':'⚠ 任务'+DONE[t.status])+' · AnyD 多维数据分析工作台';}}}
/* 提示的收起状态仅属于本标签页 / 本项目，不写进业务项目文件。 */
let WEB_GUIDE_FLIGHT=null;
function webGuideContext(){
 const w=WEB;if(!w?.queue)return null;
 const tasks=w.queue.list().sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt)),t=tasks.find(x=>x.status==='running')||tasks.find(x=>x.status==='queued')||tasks[0],r=w.queue.rejected[0];
 const rejected=r&&(!t||r.pageTime>(t.updatedAt||t.createdAt))?r:null;
 let issue='',label='',problem='';
 if(w.blocked||w.queue.blocked){label='保存异常';problem=w.error||t?.message||'请查看任务进度并重试保存';issue='save:'+problem;}
 else if(w.linkError){label='连接异常';problem=w.linkError;issue='link:'+problem;}
 else if(rejected){label='指令未接收';problem=rejected.error;issue='rejected:'+rejected.pageTime+':'+problem;}
 else if(t&&['failed','interrupted','expired'].includes(t.status)){label=WEB_STATUS[t.status]||t.status;problem=t.message||'';issue=t.status+':'+problem;}
 if(!t&&!issue)return null;
 if(!label){const waiting=t.status==='succeeded'&&t.steps.some(s=>s.action==='analyzeMarket'&&s.result?.sourceToken&&!s.result?.hasSummary);label=waiting?'分析与报告初稿已保存，待补解读':WEB_STATUS[t.status]||t.status;}
 return {id:rejected?'rejected:'+rejected.file+':'+rejected.pageTime:t?.id||'connection',task:t,rejected,issue,label,problem};
}
function webSaveGuideState(){const w=WEB;if(!w?.guide)return;try{sessionStorage.setItem('anyd-guide:'+w.project.current.projectId,JSON.stringify(w.guide));}catch{}}
function webGuideState(ctx){
 const w=WEB;let state=w.guide;
 if(!state){try{state=JSON.parse(sessionStorage.getItem('anyd-guide:'+w.project.current.projectId));}catch{}if(!state||typeof state!=='object')state={};w.guide=state;}
 let changed=false;
 if(state.id!==ctx.id){state.id=ctx.id;state.collapsed=false;changed=true;}
 // 正常进度 / 完成不会反复展开；新的错误（含解决后再次出错）必须重新提醒。
 if(ctx.issue&&state.issue!==ctx.issue){state.collapsed=false;changed=true;}
 if(state.issue!==ctx.issue){state.issue=ctx.issue;changed=true;}
 if(changed)webSaveGuideState();return state;
}
let WEB_GUIDE_AUTO=0;
function webStopGuideFlight(){if(!WEB_GUIDE_FLIGHT)return;const f=WEB_GUIDE_FLIGHT;WEB_GUIDE_FLIGHT=null;f.animation.cancel();f.node.remove();}
function webCollapseGuide(){
 const ctx=webGuideContext(),box=$('#taskGuide'),button=$('#btnLink');if(!ctx||box.hidden)return;
 const from=box.getBoundingClientRect(),to=button.getBoundingClientRect(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 webStopGuideFlight();const ghost=!reduced&&box.animate?box.cloneNode(true):null;
 webGuideState(ctx).collapsed=true;webSaveGuideState();updateLinkBtn();button.focus({preventScroll:true});
 if(!ghost)return;
 ghost.removeAttribute('id');ghost.removeAttribute('role');ghost.setAttribute('aria-hidden','true');ghost.inert=true;ghost.classList.add('task-guide-flight');
 ghost.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
 Object.assign(ghost.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'});document.body.append(ghost);
 const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2;
 const animation=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx}px,${dy}px) scale(${Math.min(.25,to.width/from.width)},${Math.min(.3,to.height/from.height)})`,opacity:0}],{duration:360,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
 const flight={node:ghost,animation};WEB_GUIDE_FLIGHT=flight;
 animation.finished.then(()=>{ghost.remove();if(WEB_GUIDE_FLIGHT!==flight)return;WEB_GUIDE_FLIGHT=null;button.animate([{transform:'scale(1)'},{transform:'scale(1.06)'},{transform:'scale(1)'}],{duration:200});}).catch(()=>ghost.remove());
}
function webExpandGuide(){
 const ctx=webGuideContext();if(!ctx)return;webStopGuideFlight();webGuideState(ctx).collapsed=false;webSaveGuideState();updateLinkBtn();
 const box=$('#taskGuide');box.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
function webTaskGuide(){
 const box=$('#taskGuide');if(!box)return null;const ctx=webGuideContext();
 if(!ctx){box.hidden=true;webStopGuideFlight();return null;}
 const state=webGuideState(ctx);box.hidden=!!state.collapsed;if(state.collapsed)return {ctx,state};webStopGuideFlight();box.dataset.issue=String(!!ctx.issue);
 const t=ctx.task,name=ctx.rejected?.file||t?.label||t?.id||'智小能连接',target=t?'任务「'+(t.label||t.id)+'」（任务编号：'+t.id+'）':'当前连接或指令问题';
 const hint='如果智小能对话中断或没有回复，在智小能输入「继续」接着做；只想查询状态，输入「查看进度」。';
 const copy=async(text)=>{try{await navigator.clipboard.writeText(text);toast('已复制，请粘贴到智小能对话框');}catch{prompt('复制后粘贴到智小能对话框',text);}};
 /* 3.4.1：任务成功且没有问题时，约 10 秒后自动收进右上角（不抢焦点；焦点在提示条里时不收）。进行中、出错照旧 */
 const done=!!t&&t.status==='succeeded'&&!ctx.issue&&!ctx.rejected;
 box.classList.toggle('task-guide-done',done);
 box.replaceChildren(h('div',{class:'task-guide-text'},h('b',null,ctx.label+' · '+name),ctx.problem?h('span',null,ctx.problem):null,h('span',null,hint)),h('div',{class:'card-actions'},h('button',{class:'btn sm',onclick:webTasks},'查看任务进度'),h('button',{class:'btn sm',onclick:()=>copy('继续'+target+'，先核对已保存结果，再完成剩余步骤，已成功的不要重跑。')},'复制继续用语'),h('button',{class:'btn sm',onclick:()=>copy('查看进度：'+target+'。请读取最新任务状态，告诉我当前阶段和已完成内容。')},'复制进度用语'),h('button',{class:'btn sm task-guide-collapse',title:'收进右上角智小能，可在联动面板中展开任务提示',onclick:webCollapseGuide},'收起 ↗')));
 clearTimeout(WEB_GUIDE_AUTO);
 if(done){ const id=t.id; WEB_GUIDE_AUTO=setTimeout(()=>{ const c=webGuideContext(); if(!c||!c.task||c.task.id!==id||c.task.status!=='succeeded'||c.issue||$('#taskGuide').hidden||$('#taskGuide').contains(document.activeElement)) return; webGuideState(c).collapsed=true; webSaveGuideState(); updateLinkBtn(); },10000); }
 return {ctx,state};
}
function webTaskChanged(tasks){const running=tasks.find(t=>t.status==='running');document.body.classList.toggle('html-task-running',!!running);webNotifyDone(tasks);document.title=running?`执行中 ${running.completed}/${running.steps.length} · AnyD 多维数据分析工作台`:WEB?.doneTitle||'AnyD 多维数据分析工作台';updateLinkBtn();if(!running&&WEB&&WEB.epoch>WEB.saved&&!WEB.blocked&&!WEB.queue?.blocked){clearTimeout(WEB.saveTimer);WEB.saveTimer=setTimeout(()=>webFlush().catch(webFault),800);}if(!$('#modal').hidden&&$('#modalBody').dataset.web==='tasks')webTasks();}
/* 智小能显示联动状态；工作文件夹独立显示名称与保存状态。 */
function linkState(ctx){if(!WEB)return {k:'off',t:'未就绪'};const w=WEB,run=w.queue?.list().find(t=>t.status==='running');if(w.blocked||w.queue?.blocked)return {k:'err',t:'保存异常'};if(w.linkError)return {k:'err',t:'访问异常'};if(!projectRulesReady())return {k:'warn',t:'正在设置口径'};ctx=ctx||webGuideContext();if(ctx?.issue)return {k:ctx.task?.status==='interrupted'?'warn':'err',t:ctx.label};if(run)return {k:'run',t:`执行中 ${run.completed}/${run.steps.length}`};return {k:'ok',t:'联动就绪'};}
const shortName=n=>{n=String(n||'');return n.length>12?n.slice(0,11)+'…':n;};
const folderSaveText=w=>({saved:'已自动保存',dirty:'待保存',saving:'保存中',error:'保存失败'}[w?.save]||'已自动保存');
function updateFolderBtn(){const b=$('#btnFolder');if(!b)return;const w=WEB,name=w?.dir.name;b.dataset.save=w?.save||'none';b.replaceChildren(uiIcEl('folder',14),h('span',{class:'folder-name'},name?shortName(name):WEB_SAVED_HANDLE?'继续访问文件夹':'选择工作文件夹'),w?h('span',{class:'folder-save'},folderSaveText(w)):'',h('span',{'aria-hidden':'true'},'▾'));b.setAttribute('aria-label',name?'工作文件夹：'+name:'选择工作文件夹');b.title=w?'工作文件夹：'+name+'\n'+folderSaveText(w):'选择工作文件夹，或继续访问上次的文件夹';}
function updateLinkBtn(){const b=$('#btnLink');if(!b)return;try{renderOnboard();}catch{}syncWelcome();updateFolderBtn();const guide=webTaskGuide(),st=linkState(guide?.ctx);b.dataset.state=st.k;b.dataset.guide=guide?(guide.state.collapsed?'collapsed':'expanded'):'none';b.replaceChildren(h('span',{class:'dot','aria-hidden':'true'},st.k==='ok'?'✓':''),h('span',null,'智小能 · '+st.t));b.setAttribute('aria-haspopup','dialog');b.title='智小能联动指南与任务进度'+(WEB?'\n工作文件夹：'+WEB.dir.name:'\n请先选择工作文件夹');$('#btnRules').dataset.locked=RULE_POLICY?'true':'false';$('#rulesName').dataset.ver=RULE_POLICY?'第 '+(RULE_POLICY.version||1)+' 版':'';if($('#modalBody').dataset.web==='xiaoneng'){const label=$('#xiaonengState');if(label)label.textContent='智小能 · '+st.t;}}
function folderMenu(anchor){
 const w=WEB,items=[];
 if(!w&&WEB_SAVED_HANDLE)items.push({label:'继续访问上次的文件夹',hint:shortName(WEB_SAVED_HANDLE.name),fn:connectXiaoneng});
 if(w)items.push({note:'分类口径：'+(projectRulesReady()?RULESET.name+' · 第 '+((RULE_POLICY&&RULE_POLICY.version)||1)+' 版':'尚未确认')});
 items.push(['打开其他工作文件夹…',()=>openFolderSwitch(false,'existing')],['新建工作文件夹…',()=>openFolderSwitch(false,'new')]);
 if(w){items.push('-', ['备份与恢复…',webBackups], exportModeMenuItem());if(window.__ANYD_DESKTOP__?.revealInExplorer)items.push([window.__ANYD_DESKTOP__.platform==='darwin'?'在访达中打开文件夹':'在资源管理器中打开文件夹',()=>window.__ANYD_DESKTOP__.revealInExplorer(w.dir)]);if(w.save==='dirty')items.push(['立即保存',()=>webFlush().catch(webFault)]);if(w.blocked||w.queue?.blocked)items.push(['重新保存',()=>webRetry().catch(e=>toast(e.message))]);if(w.linkError)items.push(['重新允许访问文件夹',()=>webReauthorize().catch(e=>toast(e.message))]);items.push('-', ['故障处理…',webTroubleshoot],['关闭当前工作文件夹',()=>webDisconnect().catch(e=>toast(e.message))]);}else{items.push('-', exportModeMenuItem());}
 menu(anchor,{title:w?w.dir.name:'工作文件夹',sub:w?folderSaveText(w):'示例模式 · 改动不保存'},items);
}
function webPanel(kind,title,lead){const body=$('#modalBody');$('#modal .modal-box').classList.remove('xl');body.dataset.web=kind;body.replaceChildren(h('h2',null,title),h('p',{class:'workspace-lead'},lead));$('#modal').hidden=false;return body;}
function webAction(title,description,fn,opt={}){const b=h('button',{class:'workspace-action'+(opt.primary?' primary':''),disabled:!!opt.disabled,onclick:async()=>{b.disabled=true;try{await fn();}catch(e){if(e.name!=='AbortError'){toast(e.message);const body=$('#modalBody');let alert=$('.workspace-error',body);if(!alert){alert=h('p',{class:'notice workspace-error',role:'alert'});body.append(alert);}alert.textContent=e.message;}}finally{if(b.isConnected)b.disabled=!!opt.disabled;}}},h('b',null,title),h('span',null,description));return b;}
function openFolderSwitch(forRules=false,mode=null){
 const body=webPanel('folder-switch',forRules?'使用其他口径':'切换工作文件夹',forRules?'口径跟着工作文件夹走。当前项目可以在「口径」里修改为新版本；要让另一套口径单独成为一个项目，打开它的工作文件夹，或新建一个（可沿用当前原始数据）。':'打开已有项目继续分析，或新建工作文件夹开始一份独立分析。');
 if(WEB)body.append(h('div',{class:'workspace-summary'},h('b',null,'当前：'+WEB.dir.name),h('p',null,'分类口径：'+RULESET.name+(projectRulesReady()?' · 第 '+(RULE_POLICY.version||1)+' 版':' · 待确认'))));
 const choices=h('div',{class:'workspace-choices'});if(mode!=='new')choices.append(webAction('打开已有项目','选择已有 AnyD 项目的工作文件夹，恢复它自己的数据、口径、看板和报告。',()=>chooseFolder('existing'),{primary:mode==='existing'}));
 if(mode!=='existing'){
  const copy=h('input',{type:'checkbox',disabled:!WEB||DS.source.type==='sample'||!!EMB,'aria-label':'沿用当前原始数据'}),newBox=h('div',{class:'workspace-new'});
  newBox.append(webAction('新建项目','选择新建或尚未建立 AnyD 项目的文件夹，然后设置分类口径。',()=>chooseFolder('new',copy.checked),{primary:mode==='new',disabled:!!EMB}),h('label',{class:'workspace-copy'},copy,'沿用当前原始数据'),h('p',{class:'note'},'仅复制数据；常用分析、看板、报告和分类口径重新建立。'));choices.append(newBox);
  if(EMB)body.append(h('p',{class:'notice'},'含数据工作台保留原口径。请使用普通 4.x 工作台新建不同口径的项目。'));
 }
 body.append(choices,h('p',{class:'note'},'切换前会保存当前内容。使用智小能时，请同步切换它的工作文件夹。'));
}
async function chooseFolder(mode,copy=false){const dir=await pickProjectFolder();await webConnect(dir,{mode,copyData:copy});closeModal();syncWelcome();}

const WEB_STATUS={queued:'等待执行',running:'执行中',interrupted:'待恢复',succeeded:'已完成',failed:'失败',cancelled:'已取消',expired:'已过期'};
function webTasks(){if(!WEB)return toast('请先连接项目文件夹');const body=$('#modalBody');$('#modal .modal-box').classList.add('xl');body.dataset.web='tasks';body.innerHTML='<h2>任务进度</h2><p class="note">执行时工作台页面不能关闭；切到后台也会继续，可能稍慢。已完成的步骤会核对执行回执，不会重复创建。停止只取消后续步骤；刷新后点「继续」恢复。如果智小能对话中断，在对话框输入「继续」；只查询状态输入「查看进度」。工作台不会自动检测对话是否中断。</p>';for(const t of WEB.queue.list()){const box=h('div',{class:'desktop-task'},h('b',null,t.label||t.id),h('p',{class:'note'},`${WEB_STATUS[t.status]||t.status} · ${t.completed}/${t.steps.length}${t.status==='running'&&t.stepMs?.length?` · 预计还要 ${Math.max(1,Math.round((t.stepMs.reduce((a,b)=>a+b,0)/t.stepMs.length)*(t.steps.length-t.completed)/1000))} 秒`:''} · ${t.progress||t.message||''}`),t.note?h('p',{class:'note'},t.note):null),acts=h('div',{class:'card-actions'});if(['interrupted','failed','cancelled','expired'].includes(t.status))acts.append(h('button',{class:'btn sm',onclick:()=>WEB.queue.resume(t.id).catch(e=>toast(e.message))},'继续未完成步骤'));if(['running','queued','interrupted'].includes(t.status))acts.append(h('button',{class:'btn sm',onclick:()=>WEB.queue.cancel(t.id).catch(e=>toast(e.message))},'停止后续步骤'));const d=h('details',null,h('summary',null,'查看步骤'));t.steps.forEach(s=>d.append(h('p',{class:'note'},`${s.label||s.id} · ${WEB_STATUS[s.status]||s.status}${s.message?' · '+s.message:''}`)));box.append(acts,d,h('small',{class:'note'},t.id));body.append(box);}if(!WEB.queue.tasks.size)body.append(h('p',{class:'note'},'还没有任务，在智小能中提出分析需求后这里会显示进度。'));const rj=WEB.queue.rejected;if(rj.length){const d=h('details',null,h('summary',null,`最近拒收的指令（${rj.length}）`));rj.forEach(r=>d.append(h('p',{class:'note'},`${r.file}${r.id?' · '+r.id:''} · ${r.error} · ${String(r.pageTime||'').slice(0,19).replace('T',' ')}`)));body.append(d);}$('#modal').hidden=false;}
async function openBackupFile(file){
 if(!file) return;
 if(!WEB){ toast('请先连接工作文件夹，再恢复 .anydhtml 完整备份'); return; }
 const w=WEB;
 try{
  webRequireIdle();
  await withOperation('读取完整备份',['读取文件','校验备份内容'],async()=>{
   const bytes=new Uint8Array(await file.arrayBuffer()),R=AnyDBrowserRuntime;
   operationStage(1,'校验数据、分类口径与备份格式…');await tick();
   const b=JSON.parse(new TextDecoder().decode(await R.gunzip(bytes)));
   if(b.format!=='anyd-html-backup'||b.schema!==1)throw new Error('请选择 AnyD 完整备份文件（.anydhtml）。');
   R.validate(b.project);
   const policy=b.project.payload.settings.rulePolicy;
   if(RULE_POLICY&&(!policy||policy.hash!==RULE_POLICY.hash))throw new Error('备份的分类口径与当前文件夹不同。请先新建工作文件夹，再恢复这份备份。');
   if(b.data)decodePackedDataset(b.data.meta,R.fromBase64(b.data.base64));
   if(WEB!==w)throw new Error('工作文件夹已改变，请重新选择备份。');
   webBackupPreview(w,bytes,b,file.name);
  });
 }catch(e){
  toast(e.message);
  const body=$('#modalBody');
  if(body&&body.dataset.web==='backups'){ let err=$('.workspace-error',body); if(!err){ err=h('p',{class:'notice workspace-error',role:'alert'}); body.append(err); } err.textContent=e.message; }
 }
}
function webBackups(){
 if(!WEB)return openFolderSwitch();const w=WEB,body=webPanel('backups','备份与恢复','为「'+w.dir.name+'」留存一份完整副本，或恢复之前保存的内容。');
 const input=h('input',{id:'backupFile',type:'file',accept:'.anydhtml',hidden:true});input.onchange=async()=>{try{if(!input.files[0])return;await openBackupFile(input.files[0]);}finally{input.value='';}};
 body.append(input,h('div',{class:'workspace-choices'},webAction('下载完整备份','包含原始数据、分类口径、常用分析、看板和报告。可用于留存，或换电脑后恢复。',async()=>{webRequireIdle();const bname=`AnyD_工作文件夹备份_v${AnyDVersion.app}.anydhtml`;let preHandle=null;if(!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){const fh=await pickSaveHandle(bname);if(fh&&fh.cancelled){toast('已取消备份导出');return;}if(fh&&typeof fh.createWritable==='function')preHandle=fh;}return withOperation('下载完整备份',['保存当前项目','打包项目与数据','保存备份文件'],async()=>{await webFlush();if(WEB!==w)throw new Error('工作文件夹已改变，请重新打开备份页面。');operationStage(1,'打包数据、分析与报告…');await tick();const blob=new Blob([await w.project.bundle()],{type:'application/gzip'});operationStage(2,'保存备份文件…');await tick();await exportOut('other',bname,blob,'',{handle:preHandle});toast('完整备份已保存。');});},{primary:true}),webAction('从备份恢复…','选择之前下载的 .anydhtml 文件，先核对备份内容，再确认恢复。',()=>input.click())),h('p',{class:'note'},'给同事直接打开查看，请使用「数据 → 导出带数据的工作台」。备份用于恢复完整工作内容。'));
}
function webBackupPreview(w,bytes,b,name){
 const settings=b.project.payload.settings,body=webPanel('backup-preview','核对备份内容','恢复到当前工作文件夹「'+w.dir.name+'」。');
 const rows=[['备份文件',name],['保存时间',String(b.project.updatedAt||'未知').replace('T',' ').replace('Z',' UTC')],['分类口径',settings.rulePolicy?.ruleset.name||'尚未确认'],['数据行数',nf0.format(b.data?.meta.n||0)],['常用分析',(settings.lib?.items||[]).length+' 条'],['报告',(settings.reports||[]).length+' 份']];
 body.append(h('dl',{class:'workspace-facts'},...rows.flatMap(([k,v])=>[h('dt',null,k),h('dd',null,String(v))])),h('p',{class:'notice'},'确认后将用备份替换当前数据、分类设置、常用分析、看板和报告。当前已保存内容会保留为上一份副本；任务记录仍保留。'),webAction('确认恢复这份备份','已核对以上信息，将备份内容恢复到当前工作文件夹。',async()=>{if(WEB!==w)throw new Error('工作文件夹已改变，请重新选择备份。');webRequireIdle();return withOperation('恢复完整备份',['保存当前内容','恢复项目与数据','核对并完成'],async()=>{await webFlush();operationStage(1,'恢复备份中的数据、分析和报告…');await tick();await w.project.importBundle(bytes);await webRestore(await w.project.settings(),await w.project.loadData());operationStage(2,'核对并保存恢复结果…');await tick();w.epoch++;await webFlush();closeModal();syncWelcome();toast('已从备份恢复。');});},{primary:true}),h('button',{class:'btn',onclick:webBackups},'返回，不恢复'));
}
async function webReauthorize(){if(!WEB)return;webRequireIdle();const dir=WEB.dir,permission=await dir.requestPermission({mode:'readwrite'});if(permission!=='granted')throw new Error('尚未允许访问文件夹，请在浏览器提示中允许编辑。');await webConnect(dir,{reload:true,discardChanges:false});closeModal();}
async function webTroubleshoot(){
 if(!WEB)return;const w=WEB,body=webPanel('troubleshoot','故障处理','只有保存或访问出现问题时才需要使用；正常情况下，内容会自动保存。');
 if(w.blocked||w.queue?.blocked)body.append(h('p',{class:'notice'},w.error||'保存尚未完成。'),webAction('重新保存','重新提交尚未保存的内容；已成功的任务步骤不会重复执行。',()=>webRetry()));
 let permission='prompt';try{permission=await w.dir.queryPermission({mode:'readwrite'});}catch{}if(WEB!==w||body.dataset.web!=='troubleshoot')return;
 if(permission!=='granted'||w.linkError)body.append(webAction('重新允许访问文件夹','浏览器再次询问时，允许编辑当前工作文件夹。',webReauthorize));
 const details=h('details',{class:'workspace-advanced'},h('summary',null,'高级操作'));details.append(webAction('重新载入已保存内容','用于处理保存冲突。将放弃尚未保存的改动，重新读取文件夹中的内容。',async()=>{webRequireIdle();if(!confirm('重新载入文件夹中已保存的内容？尚未保存的改动将被放弃。'))return;await webConnect(w.dir,{reload:true,discardChanges:true});closeModal();}));body.append(details,h('p',{class:'note'},'智小能任务的继续、停止和进度，请到「智小能 → 查看任务进度」。'));
}

/* ============================== 2.9.0：欢迎页 ==============================
   打开工作台先选工作文件夹：设置和数据都存在文件夹里，不依赖浏览器缓存；浏览器只记住「上次是哪个文件夹」。
   不选文件夹 = 示例模式，改动只在内存里，关掉就丢。带数据的工作台（EMB）照旧直接打开。 */
function syncBodyOverlays(){
  const b=document.body; if(!b||!b.classList) return;
  const m=$('#modal'), w=$('#welcome'), i=$('#intro');
  b.classList.toggle('has-modal',!!(m&&!m.hidden));
  b.classList.toggle('has-welcome',!!(w&&!w.hidden));
  b.classList.toggle('has-intro',!!(i&&!i.hidden));
}
function observeBodyOverlays(){
  syncBodyOverlays();
  if(typeof MutationObserver==='undefined') return;
  const ob=new MutationObserver(syncBodyOverlays);
  ['#modal','#welcome','#intro'].forEach(sel=>{ const el=$(sel); if(el) ob.observe(el,{attributes:true,attributeFilter:['hidden']}); });
}
let DEMO=false,SAMPLE_OK=false,WELCOME_STEP='',WELCOME_RENDER_KEY='';
function welcomeContact(){ return h('div',{class:'wl-contact'},h('span',null,'由 ',h('b',null,'陈贇豪'),' 维护 · 20022510'),h('span',null,'有问题，欢迎联系')); }
function setIntroStatus(txt){ const el=$('#introStatus'); if(el) el.textContent=txt; }
/* 品牌开场每个标签页只自动播放一次（2.0s 艺术×科技互动舞台），期间后台分帧预热核心缓存、地图与离线解析器。 */
let INTRO_FINISH=null, INTRO_BOOT_READY=false;
function markIntroBootReady(){
  INTRO_BOOT_READY=true;
  const box=$('#intro');
  if(box&&box.classList.contains('is-waiting')){
    box.classList.remove('is-waiting');
    box.classList.add('is-exiting');
    setTimeout(()=>{ if(INTRO_FINISH) INTRO_FINISH(); },260);
  }
}
function playIntro(replay=false){
 const box=$('#intro');if(!box)return;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const isDesktop=!!(window.__ANYD_DESKTOP__&&window.__ANYD_DESKTOP__.isDesktop);
 let seen=false;try{seen=sessionStorage.getItem('anyd-intro-v6')==='1';sessionStorage.setItem('anyd-intro-v6','1');}catch{}
 if(reduced||(!replay&&(seen||(!isDesktop&&(ls.get('hasUsedFolder',false)||WEB_SAVED_HANDLE))))){ INTRO_BOOT_READY=true; return; }
 if(INTRO_FINISH)INTRO_FINISH();const previous=document.activeElement,skip=$('#introSkip');let timer,waitCap,ptrRaf=0,lx=0,ly=0;
 const key=e=>{if(e.key==='Escape'){e.preventDefault();finish();}else if(e.key==='Tab'){e.preventDefault();skip.focus();}};
 const onMove=e=>{
   lx=e.clientX; ly=e.clientY;
   if(ptrRaf) return;
   ptrRaf=requestAnimationFrame(()=>{
     ptrRaf=0;
     const w=window.innerWidth||1, h=window.innerHeight||1;
     box.style.setProperty('--mx',((lx/w-0.5)*2).toFixed(3));
     box.style.setProperty('--my',((ly/h-0.5)*2).toFixed(3));
     box.style.setProperty('--px',(lx/w*100).toFixed(1)+'%');
     box.style.setProperty('--py',(ly/h*100).toFixed(1)+'%');
   });
 };
 const onDown=e=>{
   if(e.target===skip||skip?.contains?.(e.target)) return;
   const rp=document.createElement('span');
   rp.className='intro-ripple';
   rp.style.left=e.clientX+'px'; rp.style.top=e.clientY+'px';
   box.append(rp);
   setTimeout(()=>rp.remove(),750);
 };
 const finish=()=>{clearTimeout(timer);clearTimeout(waitCap);if(ptrRaf){cancelAnimationFrame(ptrRaf);ptrRaf=0;}box.removeEventListener('pointermove',onMove);box.removeEventListener('pointerdown',onDown);box.querySelectorAll('.intro-ripple').forEach(n=>n.remove());box.style.removeProperty('--mx');box.style.removeProperty('--my');box.style.removeProperty('--px');box.style.removeProperty('--py');box.hidden=true;box.classList.remove('playing','is-waiting','is-exiting');syncBodyOverlays();requestAnimationFrame(()=>{if(typeof resizeTabCharts==='function'&&typeof curActiveTab==='function')resizeTabCharts(curActiveTab());});document.removeEventListener('keydown',key,true);INTRO_FINISH=null;if(document.activeElement===skip&&previous?.isConnected)previous.focus({preventScroll:true});};
 INTRO_FINISH=finish;
 setIntroStatus(replay?'SYSTEM READY · 移动指针或点击体验交互':'初始化多维数据分析引擎…');
 box.classList.remove('playing','is-waiting','is-exiting');box.hidden=false;syncBodyOverlays();void box.offsetWidth;box.classList.add('playing');
 box.addEventListener('pointermove',onMove,{passive:true});
 box.addEventListener('pointerdown',onDown);
 skip.onclick=finish;document.addEventListener('keydown',key,true);
 timer=setTimeout(()=>{
   if(replay||INTRO_BOOT_READY){
     setTimeout(()=>{ if(INTRO_FINISH===finish) finish(); },280);
   }else{
     box.classList.add('is-waiting');
     setIntroStatus('正在完成大盘与离线组件加载…');
     waitCap=setTimeout(()=>{ if(INTRO_FINISH===finish) finish(); },2600);
   }
 },1720);
}
function warmupDuringIntro(){
  const runIdle=fn=>typeof requestIdleCallback==='function'?requestIdleCallback(fn,{timeout:1500}):setTimeout(fn,120);
  const finishWarm=()=>{ setIntroStatus('SYSTEM READY · 工作台已就绪'); markIntroBootReady(); };
  setTimeout(async()=>{
    try{
      if(DS&&DS.n&&!DATA_CONTENT_HASH){
        setIntroStatus('预热数据签名缓存…');
        try{ const packed=DS._packed||packCache(DS,encodeDataset(DS)); DATA_CONTENT_HASH=await AnyDVersion.data(packed.meta,packed.bytes); }catch{}
      }
      finishWarm();
      // 非首屏必需的缓存改为真正空闲时按需预热，且不再同步 eval 1MB SheetJS
      runIdle(()=>{
        try{ if(DS&&DS.n&&typeof modelRank==='function'&&STATE) modelRank(Object.assign({},STATE,{measure:'units'})); }catch{}
        runIdle(()=>{
          try{ if(window.AnyDGeo&&window.echarts) AnyDGeo.ensureEchartsMap(window.echarts,'europe'); }catch{}
          runIdle(()=>{
            try{ if(typeof computeOverviewData==='function'&&DS&&DS.n&&typeof OV_CACHE!=='undefined'&&!OV_CACHE) computeOverviewData(); }catch{}
          });
        });
      });
    }catch{
      finishWarm();
    }
  },0);
}
function syncWelcome(){
  if(EMB) return;
  const bd=$('#dataBadge'); if(bd&&!WEB){ bd.textContent='示例模式 · 改动不保存'; bd.hidden=false; }
  let step='';
  if(WEB_CONNECTING) step=WELCOME_STEP;
  else if(WEB&&!projectRulesReady()){ ensureDefaultRules(); step=DS&&DS.source.type==='sample'&&!SAMPLE_OK&&!ls.get('sampleOk',false)?'nodata':''; }   // 3.6.0：不再单独一步确认口径，默认口径自动设为第 1 版
  else if(WEB) step=DS&&DS.source.type==='sample'&&!SAMPLE_OK&&!ls.get('sampleOk',false)?'nodata':'';   // 选过「先用示例数据看看」就记在文件夹里，不再每次问
  else step=DEMO?'':'start';
  const key=[step,WEB?.dir.name,WEB_SAVED_HANDLE?.name,DS?.source.type,DS?.n,RULESET?.name,projectRulesReady()].join('|');
  if(step===WELCOME_STEP&&key===WELCOME_RENDER_KEY)return;const changed=step!==WELCOME_STEP,previous=WELCOME_STEP;WELCOME_STEP=step;WELCOME_RENDER_KEY=key;renderWelcome();
  if(changed&&previous&&step&&!WEB_CONNECTING&&$('#modal').hidden){const title=$('.wl-title');if(title){title.focus({preventScroll:true});if(innerWidth<=760)title.closest('.wl-main').scrollIntoView({block:'start'});else $('#welcome').scrollTop=0;}}
}
function renderWelcome(){
 const box=$('#welcome');if(!box)return;const step=WELCOME_STEP;
 if(!step){box.hidden=true;box.replaceChildren();return;}
 const index={start:0,nodata:1}[step],hasData=!!WEB&&DS?.source.type==='file';
 const definitions=[{key:'folder',name:'工作文件夹',done:!!WEB,summary:WEB?.dir.name},{key:'data',name:'分析数据',done:hasData,summary:hasData?nf0.format(DS.n)+' 行数据':null}];
 const logo=$('.brand .logo');
 const brandBar=h('div',{class:'wl-single-hd'},logo?logo.cloneNode(true):null,h('div',{class:'wl-single-brand'},h('h1',null,'AnyD'),h('span',null,'GfK 多维数据分析工作台')));
 const progress=h('ol',{class:'wl-progress','aria-label':'项目配置进度'},...definitions.map((d,i)=>{
  const state=d.done?'done':i===index?'current':'pending';
  return h('li',{'data-state':state,'aria-current':i===index?'step':null},h('span',{class:'wl-pdot','aria-hidden':'true'},d.done?'✓':String(i+1)),h('span',{class:'wl-plbl'},d.name),d.summary?h('span',{class:'wl-psum'},d.summary):null);
 }));
 const big=(t,sub,fn,primary)=>h('button',{class:'wl-btn'+(primary?' primary':''),onclick:async()=>{try{await fn();}catch(e){if(e.name!=='AbortError')toast(e.message);}}},h('span',{class:'wl-btn-copy'},h('b',null,t),sub?h('span',null,sub):null),h('span',{class:'wl-btn-arrow','aria-hidden':'true'},'↗'));
 const content=h('section',{class:'wl-main wl-single-body','data-step':step});
 const intro=(title,desc)=>content.append(h('h2',{class:'wl-title',tabindex:'-1'},title),h('p',{class:'wl-lead'},desc));
 if(step==='start'){
  intro(WEB_SAVED_HANDLE?'继续你的分析项目':'选择工作文件夹开始分析','数据、分类口径、看板和报告均保存在本地工作文件夹中；新项目默认采用「'+BUILTIN_RULESET.name+'」口径。');
  const acts=h('div',{class:'wl-acts'});
  if(WEB_SAVED_HANDLE)acts.append(big(`继续上次的文件夹「${WEB_SAVED_HANDLE.name}」`,'读取已保存的数据、口径和分析成果',connectXiaoneng,true));
  acts.append(big(WEB_SAVED_HANDLE?'选择其他文件夹…':'选择工作文件夹…','已有项目直接恢复；空文件夹下一步导入数据',async()=>{const d=await pickProjectFolder();await enterFolder(d);},!WEB_SAVED_HANDLE));
  content.append(acts,h('div',{class:'wl-sub-row'},h('button',{class:'wl-demo-link',onclick:()=>{DEMO=true;syncWelcome();}},'先看示例数据'),h('span',{class:'wl-reassurance'},'示例模式仅内存预览，改动不落盘')));
  if(!window.showDirectoryPicker)content.append(h('p',{class:'wl-warn'},'当前浏览器只能查看示例。要保存项目，请用新版 Edge 或 Chrome 打开。'));
 }else if(step==='nodata'){
  intro('导入 GfK 分析数据','数据会保存到「'+WEB.dir.name+'」，默认使用「'+RULESET.name+(RULE_POLICY?' · 第 '+(RULE_POLICY.version||1)+' 版':'')+'」分类口径。');
  const acts=h('div',{class:'wl-acts'},big('导入 Excel / CSV 数据文件','支持一次选择多个文件，导入后自动进入工作台',()=>$('#fileInput').click(),true));
  content.append(acts,h('div',{class:'wl-sub-row'},h('button',{class:'wl-demo-link',onclick:()=>{SAMPLE_OK=true;ls.set('sampleOk',true);syncWelcome();}},'先用示例数据看看')));
 }
 const card=h('div',{class:'wl-card wl-single','data-step':step,role:'dialog','aria-modal':'true','aria-label':'欢迎使用 AnyD'},
  brandBar,progress,content,
  h('footer',{class:'wl-footer'},welcomeContact(),h('div',{class:'wl-footer-tools'},h('span',{class:'wl-version'},'v'+AnyDVersion.app),h('button',{class:'wl-replay',onclick:()=>playIntro(true)},'重播开场'))));
 box.replaceChildren(card);box.hidden=false;
}
/* 进入一个文件夹：示例模式里的改动不带进去（只在内存里，直接清掉） */
async function enterFolder(dir){
 SAMPLE_OK=false;await webConnect(dir);DEMO=false;syncWelcome();
}
/* 工作文件夹可以独立于 HTML 所在位置；既可打开已有项目，也可新建。 */
async function pickProjectFolder(){if(!window.showDirectoryPicker)throw new Error('请用新版 Edge / Chrome 打开工作台。');return showDirectoryPicker({id:'anyd-html-project',mode:'readwrite'});}

async function webInit(){
 updateLinkBtn();window.addEventListener('beforeunload',e=>{if(WEB&&(WEB.queue?.running||WEB.epoch>WEB.saved)){e.preventDefault();e.returnValue='项目正在保存或执行任务';}});window.addEventListener('pagehide',()=>{if(WEB){WEB.stopped=true;WEB.lease?.release();WEB.worker?.terminate();clearInterval(WEB.timer);}});document.addEventListener('visibilitychange',()=>{if(WEB&&!document.hidden){webTick(WEB);if(WEB.doneTitle){WEB.doneTitle='';document.title='AnyD 多维数据分析工作台';}}});
 try{WEB_SAVED_HANDLE=window.__ANYD_DESKTOP__?.loadDirHandle?await window.__ANYD_DESKTOP__.loadDirHandle(WEB_HANDLE_KEY):await idb.get(WEB_HANDLE_KEY);if(WEB_SAVED_HANDLE){const p=await WEB_SAVED_HANDLE.queryPermission({mode:'readwrite'});if(p==='granted')await webConnect(WEB_SAVED_HANDLE,{auto:true});else updateLinkBtn();}}catch(e){updateLinkBtn();toast('未自动连接：'+(e?.message||e||'存储不可用')+'，请点“恢复连接”检查。');}
}

/* ============================== 启动 ============================== */
async function init(){
  const initialTheme=ls.get('theme',null);if(initialTheme)document.documentElement.dataset.theme=initialTheme;playIntro();
  if(!$('#intro')?.hidden) await new Promise(r=>requestAnimationFrame(r));
  if(EMB&&ls.get('seeded',null)==null){ ls.set('lib',EMB.lib||{folders:[],items:[]}); ls.set('rulesets',EMB.rulesets||[]); if(EMB.ruleset) ls.set('ruleset',EMB.ruleset); if(EMB.reports) ls.set('reports',EMB.reports); if(EMB.hideBuiltin) ls.set('hideBuiltin',true); ls.set('market',EMB.market||'ALL'); if(EMB.state) ls.set('last',EMB.state); if(EMB.rulePolicy)ls.set('rulePolicy',EMB.rulePolicy); ls.set('seeded',1); }
  const th=ls.get('theme',null); if(th) document.documentElement.dataset.theme=th;
  if(typeof syncDesktopTheme==='function') syncDesktopTheme();
  if(typeof loadAppZoom==='function') loadAppZoom();
  setIntroStatus('载入分析库、报告与对阵模型…');
  loadLib(); loadReports(); updateReportCount(); loadTrash(); loadLineups(); if(typeof loadNpd==='function') loadNpd(); if(typeof loadPlanDeck==='function') loadPlanDeck();
  RULESETS=(v=>Array.isArray(v)?v.filter(rulesetValid):[])(ls.get('rulesets',[]));
  CUR_MKT=(v=>typeof v==='string'&&v?v:'ALL')(ls.get('market','ALL'));
  UNIT=ls.get('unit','auto')==='M'?'M':'auto';
  BT=ls.get('btab','table')==='models'?'models':'table';
  RULE_POLICY=EMB?(ls.get('rulePolicy',null)||EMB.rulePolicy||null):null;RULESET=activeRuleset();if(EMB&&!RULE_POLICY){RULE_POLICY={state:'locked',ruleset:clone(RULESET),hash:AnyDVersion.sha256(AnyDVersion.stable(RULESET)),confirmedAt:EMB.exportedAt||null};RULESETS=[clone(RULESET)];}
  $('#rulesName').textContent=RULESET.name;
  if(window.GFK_LAYOUT) $('#layoutSw').hidden=true;
  wire(); observeBodyOverlays(); setLayout(ls.get('layout','B')); setBT(BT);
  let ds=null, autoConnected=false;
  if(window.__ANYD_DESKTOP__?.isDesktop){
    window.__ANYD_DESKTOP__.onWakeup?.(()=>{ if(WEB) webTick(WEB); });
    window.__ANYD_DESKTOP_HOST__={
      getState:()=>({
        connected:!!WEB,
        workspaceName:WEB?.dir?.name||null,
        busy:!!(WEB_CONNECTING||WEB?.busy||WEB?.queue?.running||WEB?.queue?.list?.().some(t=>t.status==='running'||t.status==='queued')),
        dirty:!!(WEB&&WEB.epoch>WEB.saved),
        tab:typeof curTab==='function'?curTab():'explore',
        dataSig:typeof dataSig==='function'?dataSig():'',
        rulePolicy:projectRulesReady()?'locked':'pending',
        status:WEB?(WEB.blocked||WEB.queue?.blocked?'error':!projectRulesReady()?'setup':WEB.busy?'busy':'ready'):'idle',
      }),
      openWorkspace:async req=>{
        try{
          if(WEB_CONNECTING||WEB?.busy||WEB?.queue?.running||WEB?.queue?.list?.().some(t=>t.status==='running'||t.status==='queued')){
            return {ok:false,code:'WORKSPACE_BUSY',error:'当前工作文件夹正在执行导入或分析任务，暂不自动切换'};
          }
          if(WEB&&WEB.epoch>WEB.saved&&!req?.force){
            return {ok:false,code:'WORKSPACE_BUSY',error:'当前工作文件夹有尚未保存的改动，暂不自动切换'};
          }
          const dir=window.__ANYD_DESKTOP__.wrapRoot(req.rootId,req.name);
          await enterFolder(dir);
          return {ok:true,switched:true,workspaceName:dir.name};
        }catch(e){
          return {ok:false,error:e?.message||String(e)};
        }
      },
    };
  }
  if(!EMB){
    try{
      const pendingHandle=window.__ANYD_DESKTOP__?.getPendingWorkspace?await window.__ANYD_DESKTOP__.getPendingWorkspace():null;
      WEB_SAVED_HANDLE=pendingHandle||(window.__ANYD_DESKTOP__?.loadDirHandle?await window.__ANYD_DESKTOP__.loadDirHandle(WEB_HANDLE_KEY):await idb.get(WEB_HANDLE_KEY));
      if(WEB_SAVED_HANDLE){
        const p=await WEB_SAVED_HANDLE.queryPermission({mode:'readwrite'});
        if(p==='granted'){
          setIntroStatus(pendingHandle?`正在连接工作文件夹「${pendingHandle.name}」…`:'正在连接上次工作文件夹…');
          await webConnect(WEB_SAVED_HANDLE,{auto:true});
          autoConnected=!!(WEB&&DS);
        }else updateLinkBtn();
      }
    }catch(e){ updateLinkBtn(); }
  }
  if(!autoConnected){
    if(EMB) try{ const c=await idb.get(DSKEY); if(c&&c.n) ds=c; }catch(e){}
    if(!ds&&EMB){ showLoading('载入随文件附带的数据…'); await tick(); try{ ds=await decodeEmbedded(); }catch(e){ console.error(e); alert('附带数据读取失败：'+e.message+'\n请用新版 Edge / Chrome 打开'); } hideLoading(); }
    if(!ds){ ds=sampleDataset(); }
    DS=ds; prepare(DS);
    let s=null; const m=EMB&&location.hash.match(/#v=(.+)$/); if(m) s=decodeState(m[1]); if(!s) s=ls.get('last',null);
    STATE=s||clone(DEFAULT);
    afterDataChange();
    if(EMB) await webInit();
    else { updateLinkBtn(); window.addEventListener('beforeunload',e=>{if(WEB&&(WEB.queue?.running||WEB.epoch>WEB.saved)){e.preventDefault();e.returnValue='项目正在保存或执行任务';}});window.addEventListener('pagehide',()=>{if(WEB){WEB.stopped=true;WEB.lease?.release();WEB.worker?.terminate();clearInterval(WEB.timer);}});document.addEventListener('visibilitychange',()=>{if(WEB&&!document.hidden){webTick(WEB);if(WEB.doneTitle){WEB.doneTitle='';document.title='AnyD 多维数据分析工作台';}}}); }
  }
  syncWelcome();
  if(typeof syncTabIndicator==='function') requestAnimationFrame(()=>syncTabIndicator(true));
  if(typeof loadModelPhotos==='function'){
    if(typeof curActiveTab==='function'&&curActiveTab()==='lineup') loadModelPhotos().catch(()=>{});
    else setTimeout(()=>{ try{ loadModelPhotos().catch(()=>{}); }catch{} },120);
  }
  warmupDuringIntro();
}
window.GFK4={get chart(){return chart;},get DS(){return DS;},get STATE(){return STATE;},set STATE(v){ STATE=normCfg(v); schedule(); },get market(){return CUR_MKT;},set market(v){ setMarket(v); },
  compute,enrich,modelRank,classifyRows,setLayout,setRuleset,render,get REPORTS(){return REPORTS;},openReportById,setTab,setAppTheme,navigateWithContext,openCommandPalette,openModelDrawer,closeModelDrawer,toggleActiveWorkspaceNav,enterPresent,exitPresent,registerHistAdapter};
Object.assign(window.AnyD=window.AnyD||{},window.GFK4);
/* Excel 公式和条件编辑共用同一表达式。 */
function openFormulaRuleEditor(rs,isNew,opt={}){
 const project=!!(WEB&&RULE_POLICY),ver=RULE_POLICY?.version||0,draft=clone(rs),box=$('#modalBody'),shell=$('#modal .modal-box');shell.classList.add('xl');
 const ro=project?!isNew:!!rs.builtin;
 let output=rs.expressions?.SEGG&&!rs.expressions.SEG?'SEGG':'SEG',mode=opt.mode||'visual',showPreview=!!opt.preview;
 let message='',parsed=null,sourceWorkbook=null,sourceSheet='',sourceFileName='',sourceOutputs={},auditResult=null,auditSignature='';
 const names={SEG:'品类',SEGG:'大类'},label=k=>names[k]||F(k)?.l||DS.cols[k]?.header||k;
 const fields=[...new Set([...Object.keys(DS.cols),...Object.keys(DS.dcols||{}),'SEG','SEGG'])];
 const newExpr=()=>({source:'',mapping:{},ast:null});let edits=clone(draft.expressions||{});
 let history=[JSON.stringify(edits)],historyIndex=0,historyRestore=false;
 function record(){if(historyRestore)return;const now=JSON.stringify(edits);if(history[historyIndex]!==now){history=history.slice(0,historyIndex+1);history.push(now);if(history.length>60)history.shift();historyIndex=history.length-1;}const u=$('[data-history=undo]',box),r=$('[data-history=redo]',box);if(u)u.disabled=historyIndex===0;if(r)r.disabled=historyIndex===history.length-1;}
 function travel(delta){if(historyIndex+delta<0||historyIndex+delta>=history.length)return;historyIndex+=delta;edits=JSON.parse(history[historyIndex]);historyRestore=true;draw();historyRestore=false;}
 function ruleParts(ast){if(ast?.type==='call'&&ast.name==='IFERROR'&&ast.args[0]?.name==='IF'){return {...ruleParts(ast.args[0]),wrapper:ast};}const rules=[];let tail=ast;while(tail?.type==='call'&&tail.name==='IF'){rules.push([tail.args[0],tail.args[1]]);tail=tail.args[2];}return {rules,tail};}
 function changeRules(fn){const m=meta(output),p=ruleParts(m.ast);fn(p.rules);let tail=p.tail;for(const [cond,value]of p.rules.reverse())tail={type:'call',name:'IF',args:[cond,value,tail]};if(p.wrapper){p.wrapper.args[0]=tail;m.ast=p.wrapper;}else m.ast=tail;m.modified=true;draw();}
 function replaceNode(node,value){Object.keys(node).forEach(k=>delete node[k]);Object.assign(node,value);meta(output).modified=true;draw();}

 const meta=k=>edits[k]||(edits[k]=newExpr());
 function sel(value,choices,change){const el=h('select',{class:'inp'});choices.forEach(([v,t])=>el.append(h('option',{value:v},t)));el.value=value;el.onchange=()=>change(el.value);return el;}
 const fieldSelect=(v,fn)=>sel(v,[['','请选择字段'],...fields.map(k=>[k,label(k)])],fn);
 const note=s=>h('p',{class:'note'},s);
 function snapshot(){const out=clone(draft);out.expressions={};for(const[k,v]of Object.entries(edits))if(v.ast)out.expressions[k]=clone(v);if(!Object.keys(out.expressions).length)delete out.expressions;out.groups=clone(draft.groups||RULE_POLICY?.ruleset.groups||DEFAULT_GROUPS);out.priceBands=clone(draft.priceBands||RULE_POLICY?.ruleset.priceBands||DEFAULT_BANDS);return out;}
 const pendingFormula=()=>Object.values(edits).some(e=>e.pending||e.source&&!e.ast);
 function openRelated(tab){
  const resume=next=>{Object.assign(draft,next);draw();};
  openClassicRuleEditor(snapshot(),isNew,{tab,note:opt.note,pendingFormula,
   onRules:tab==='rules'?undefined:resume,
   returnToFormula:tab==='rules'?resume:undefined});
 }
 function check(){const rs=snapshot();AnyDFormula.validate(rs);return classifyRows(DS,rs);}
 function preview(){record();const side=$('#formulaPreview');if(!side||side.parentElement.matches('details:not([open])'))return;side.replaceChildren(h('h3',null,'检查与预览'));
  try{const r=check(),map=new Map(),U=DS.cols.UNITS?.vals;let moved=0,gmoved=0,units=0;const old=classifyRows(DS,RULESET);for(let i=0;i<DS.n;i++){const v=(output==='SEG'?r.labels[r.codes[i]]:r.glabels[r.gcodes[i]]);map.set(v,(map.get(v)||0)+Math.max(0,U?.[i]||0));if(r.labels[r.codes[i]]!==old.labels[old.codes[i]])moved++;if(r.glabels[r.gcodes[i]]!==old.glabels[old.gcodes[i]])gmoved++;units+=Math.max(0,U?.[i]||0);}
   side.append(note(`全量 ${nf0.format(DS.n)} 行 · 分类变化 ${nf0.format(moved)} 行 · 大类变化 ${nf0.format(gmoved)} 行`),note(`计算错误：${r.errors||0}。此处是与当前 AnyD 对比，未验证与来源 Excel 的逐行一致率。`));
   const table=h('table',{class:'formula-dist'});[...map].sort((a,b)=>b[1]-a[1]).forEach(([k,u])=>table.append(h('tr',null,h('td',null,k),h('td',null,units?(u/units*100).toFixed(1)+'%':'—'))));side.append(table);renderSourceAudit(side);renderRecordPicker(side);
  }catch(e){side.append(h('p',{class:'notice',role:'alert'},e.message));}
 }
 function editNode(a,container){if(a.type==='literal'||a.type==='ref'){
 const kind=sel(a.type==='ref'?'field':a.value===null?'blank':typeof a.value==='number'?'number':typeof a.value==='boolean'?'boolean':'text',[['text','文本'],['number','数字'],['field','取字段值'],['blank','空白'],['boolean','逻辑值']],v=>replaceNode(a,v==='field'?{type:'ref',key:'DOORS'}:{type:'literal',value:v==='blank'?null:v==='number'?0:v==='boolean'?true:''}));container.append(kind);
 }if(a.type==='literal'){const input=h('input',{class:'inp',value:a.value??''});input.onchange=()=>{a.value=a.value===null?null:typeof a.value==='boolean'?input.value==='true':typeof a.value==='number'?Number(input.value):input.value;meta(output).modified=true;preview();};container.append(input);return;}
  if(a.type==='ref'){container.append(fieldSelect(a.key||'',v=>{a.key=v;meta(output).modified=true;preview();}));return;}
  if(a.type==='binary'){const row=h('div',{class:'condition-line'});editNode(a.left,row);row.append(sel(a.op,[['=','等于'],['<>','不等于'],['>','大于（不包含）'],['>=','大于等于（包含）'],['<','小于（不包含）'],['<=','小于等于（包含）'],['contains','包含文本'],['in','属于（用 | 分隔）'],['+','加'],['-','减'],['*','乘'],['/','除']],v=>{a.op=v;meta(output).modified=true;preview();}));editNode(a.right,row);container.append(row);return;}
  if(a.type==='unary'){container.append(note(a.op));editNode(a.arg,container);return;}
  const d=h('details',{class:'condition-group',open:true}),sum=h('summary',null,({AND:'全部满足',OR:'任一满足',NOT:'不满足',IF:'条件判断',IFS:'依次判断',ISBLANK:'是否为空白',ISNUMBER:'是否为数字',IFERROR:'错误时返回'}[a.name]||a.name));d.append(sum);
  if(['AND','OR'].includes(a.name))d.append(sel(a.name,[['AND','全部满足'],['OR','任一满足']],v=>{a.name=v;meta(output).modified=true;draw();}));
  a.args.forEach((child,j)=>{const row=h('div',{class:'condition-child'});if(a.name==='IF')row.append(note(['如果','返回','否则'][j]));editNode(child,row);if(['AND','OR'].includes(a.name))row.append(h('button',{class:'link',onclick:()=>{a.args.splice(j,1);meta(output).modified=true;draw();}},'删除条件'));d.append(row);});
  if(['AND','OR'].includes(a.name))d.append(h('button',{class:'btn sm',onclick:()=>{a.args.push({type:'binary',op:'=',left:{type:'ref',key:'DOORS'},right:{type:'literal',value:3}});meta(output).modified=true;draw();}},'＋条件'));if(['AND','OR'].includes(a.name))d.append(h('button',{class:'btn sm',onclick:()=>{a.args.push({type:'call',name:'ISBLANK',args:[{type:'ref',key:'WIDTH'}]});meta(output).modified=true;draw();}},'＋空白判断'),h('button',{class:'btn sm',onclick:()=>{a.args.push({type:'call',name:'NOT',args:[{type:'call',name:'ISBLANK',args:[{type:'ref',key:'WIDTH'}]}]});meta(output).modified=true;draw();}},'＋非空判断'));container.append(d);
 }
 function cards(ast,host){const parts=ruleParts(ast);parts.rules.forEach(([cond,value],index)=>{const card=h('details',{class:'formula-card',draggable:'true'});card.ondragstart=e=>{e.dataTransfer.effectAllowed='move';const data=JSON.stringify({output,index});e.dataTransfer.setData('application/x-anyd-rule',data);e.dataTransfer.setData('text/plain',data);};card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();try{const d=JSON.parse(e.dataTransfer.getData('application/x-anyd-rule')||e.dataTransfer.getData('text/plain'));if(d.output===output&&d.index!==index&&Number.isInteger(d.index))changeRules(r=>{if(d.index<0||d.index>=r.length)throw Error('拖拽规则无效');r.splice(index,0,r.splice(d.index,1)[0]);});}catch{}};
 const handle=h('span',{draggable:'true',class:'rule-drag-handle',title:'拖到其他规则调整顺序'},'↕ 拖动');handle.ondragstart=e=>{card.ondragstart(e);e.stopPropagation();};card.append(h('summary',null,handle,`${index+1}. ${AnyDFormula.describe(cond,label)} → ${AnyDFormula.describe(value,label)}`));const ops=h('div',{class:'formula-actions'});
 for(const [title,fn]of [['上移',r=>{if(index>0)r.splice(index-1,0,r.splice(index,1)[0]);}],['下移',r=>{if(index<r.length-1)r.splice(index+1,0,r.splice(index,1)[0]);}],['复制规则',r=>r.splice(index+1,0,clone(r[index]))],['删除规则',r=>r.splice(index,1)]])ops.append(h('button',{class:'btn sm',onclick:()=>changeRules(fn)},title));card.append(ops);editNode(cond,card);card.append(note('满足时返回'));editNode(value,card);host.append(card);});const last=h('details',{class:'formula-card'});last.append(h('summary',null,'否则 → '+AnyDFormula.describe(parts.tail,label)));editNode(parts.tail,last);host.append(last);}
 function mappingUI(p,area){const m=meta(output);area.replaceChildren();area.append(note('确认公式列对应的业务字段。更换来源时请重新核对，不根据阈值猜字段。'));
  const templates=ls.get('classificationTemplates',{}),templateName=h('input',{class:'inp','aria-label':'模板名称',placeholder:'来源模板名称'});area.append(templateName,h('button',{class:'btn sm',onclick:()=>{const name=templateName.value.trim();if(!name){message='请填写模板名称';$('#formulaMessage').textContent=message;return;}const all=clone(ls.get('classificationTemplates',{}));all[name]={mapping:clone(m.mapping),headers:m.sourceHeaders||'',start:m.sourceStart||'A'};ls.set('classificationTemplates',all);mappingUI(p,area);}},'保存字段模板'));
 area.append(sel('',[['','选择已保存模板'],...Object.keys(templates).map(k=>[k,k])],name=>{if(!name)return;const t=templates[name];if(m.sourceHeaders&&t.headers&&(m.sourceHeaders!==t.headers||m.sourceStart!==t.start)){message='来源列结构已变化，请重新核对字段，未自动套用模板';$('#formulaMessage').textContent=message;return;}m.mapping=clone(t.mapping);mappingUI(p,area);message='已载入模板，请确认对应字段';$('#formulaMessage').textContent=message;}));
 const presets=h('div',{class:'formula-actions'});[['法国字段模板',{E:'CONSTR',F:'DOORS',H:'FREEZPOS',I:'HEIGHT',J:'WIDTH'}],['hitlist 字段模板',{G:'DOORS',H:'FB',L:'FREEZPOS',M:'HEIGHT',N:'WIDTH'}]].forEach(([title,map])=>presets.append(h('button',{class:'btn sm',onclick:()=>{m.mapping={...m.mapping,...map};mappingUI(p,area);}},title)));area.append(presets);
  for(const col of p.columns){const row=h('label',{class:'formula-mapping'},h('b',null,col+' 列'),fieldSelect(m.mapping[col]||'',v=>m.mapping[col]=v));area.append(row);}
  area.append(h('button',{class:'btn primary',onclick:()=>{try{m.ast=AnyDFormula.bind(p.ast,m.mapping);m.modified=false;m.pending=false;check();message='已转换，请核对依据和右侧全量结果。';draw();}catch(e){message=e.message;$('#formulaMessage').textContent=message;}}},'确认字段并转换'));
 }
 function headersToMap(text,start='A'){if(!/^[A-Za-z]{1,3}$/.test(start))throw Error('表头起始列应为 A、B 等列字母');const m=meta(output);if(m.sourceHeaders&&(m.sourceHeaders!==text||m.sourceStart!==start.toUpperCase()))m.mapping={};m.sourceHeaders=text;m.sourceStart=start.toUpperCase();const hdr=text.split(/\r?\n/)[0].split('\t');let off=0;for(const c of start.toUpperCase())off=off*26+c.charCodeAt(0)-64;function col(n){let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
  hdr.forEach((name,i)=>{const clean=name.trim(),known=ALIAS.get(canon(clean));let k=known?.k;if(/^(大品类|分类大类|大类)$/.test(clean))k='SEGG';if(/^(品类|分类)$/.test(clean))k='SEG';if(k)meta(output).mapping[col(off+i)]=k;});}
 function renderSourceAudit(side){if(!auditResult)return;const panel=h('section',{class:'source-audit'}),r=auditResult.report;panel.append(h('h3',null,'来源 Excel 逐行核对'));if(auditSignature!==AnyDVersion.stable(snapshot())){panel.append(note('草稿已变化，请重新核对；下列旧结果不作为当前依据'));side.append(panel);return;}
 panel.append(note(`${sourceFileName} · ${r.sheet}`),h('p',null,`可核对 ${r.comparable} 行，一致 ${r.same}，差异 ${r.different}，缺缓存 ${r.unavailable}`),note(`行一致率：${r.rate===null?'无可核对结果':(r.rate*100).toFixed(2)+'%'}；差异销量 ${r.differentUnits}。${r.comparison}`));
 if(r.diffs.length){panel.append(h('button',{class:'btn sm',onclick:()=>{const rows=[['来源行','型号','销量','Excel 分类','AnyD 分类','Excel 大类','AnyD 大类','原因'],...r.diffs.map(d=>[d.sourceRow,d.model,d.units,d.expected.SEG??'',d.actual.SEG,d.expected.SEGG??'',d.actual.SEGG,d.reason])];const text='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');exportOut('csv','分类逐行核对差异.csv',new Blob([text],{type:'text/csv;charset=utf-8'}),'');}},'导出全部差异'));
 const details=h('div');r.diffs.slice(0,30).forEach(d=>panel.append(h('button',{class:'link',onclick:()=>renderExplanation(details,auditResult.dataset,snapshot(),d.index)},`来源第 ${d.sourceRow} 行 · ${d.model} · ${d.units} 台：${d.expected.SEG??d.expected.SEGG} → ${d.actual.SEG}`)));panel.append(details);}side.append(panel);}
 function renderRecordPicker(side){const panel=h('section',{class:'classification-explain'}),search=h('input',{class:'inp','aria-label':'解释型号或行号',placeholder:'输入型号，或当前数据行号'}),details=h('div');panel.append(h('h3',null,'为什么这样分类'),search,h('button',{class:'btn sm',onclick:()=>{try{const v=search.value.trim();if(!v)throw Error('请输入型号或行号');let rows=[];const C=DS.cols.MODEL;if(C){const wanted=new Set(C.labels.map((x,j)=>x.toUpperCase().includes(v.toUpperCase())?j:-1).filter(j=>j>=0));for(let i=0;i<DS.n&&rows.length<50;i++)if(wanted.has(C.codes[i]))rows.push(i);}if(!rows.length&&/^\d+$/.test(v))rows=[Number(v)-1];if(!rows.length)throw Error('没有匹配型号');const pick=sel(String(rows[0]),rows.map(i=>[String(i),`第 ${i+1} 行 · ${DS.ym?.[i]||''}`]),i=>renderExplanation(details,DS,snapshot(),Number(i)));details.replaceChildren();panel.insertBefore(pick,details);renderExplanation(details,DS,snapshot(),rows[0]);}catch(e){details.textContent=e.message;}}},'解释这条记录'),details);side.append(panel);}
 function draw(){
  const hasExpressions=Object.values(edits).some(e=>e.ast);
  const titleText=mode==='formula'?'Excel 公式与核对':'分类口径';
  box.replaceChildren(h('h2',null,project?`${titleText} · ${ro?'第 '+ver+' 版':'应用后为第 '+(ver+1)+' 版'}`:titleText));
  const tabs=h('div',{class:'rule-tabs',role:'tablist'});
  for(const [key,text] of [['rules','分类'],['groups','集团'],['bands','价位段']]){
   tabs.append(h('button',{class:'rule-tab'+(key==='rules'?' on':''),role:'tab','aria-selected':String(key==='rules'),'data-tab':key,onclick:()=>{if(key!=='rules')openRelated(key);}},text));
  }
  const title=h('input',{class:'inp',value:draft.name,disabled:ro});title.oninput=()=>draft.name=title.value;
  const tools=h('div',{class:'formula-actions'});
  if(mode==='visual')tools.append(h('button',{class:'btn sm',onclick:()=>{mode='formula';draw();}},'Excel 公式与核对…'));
  else if(hasExpressions)tools.append(h('button',{class:'btn sm',onclick:()=>{mode='visual';draw();}},ro?'查看条件':'编辑条件'));
  if(!hasExpressions)tools.append(h('button',{class:'btn sm',onclick:()=>openRelated('rules')},'返回规则表'));
  box.append(tabs,h('div',{class:'rule-toolbar'},h('label',{class:'rule-head'},h('span',null,'口径名称'),title),tools));
  const outputs=h('div',{class:'formula-actions',role:'group','aria-label':'分类结果'});
  for(const k of ['SEG','SEGG'])outputs.append(h('button',{class:'btn '+(output===k?'primary':''),'aria-pressed':String(output===k),onclick:()=>{if(output!==k){output=k;message='';parsed=null;draw();}}},names[k]));
  if(!ro&&mode==='visual')outputs.append(h('button',{class:'btn sm',onclick:()=>travel(-1),disabled:historyIndex===0,'data-history':'undo'},'撤销'),h('button',{class:'btn sm',onclick:()=>travel(1),disabled:historyIndex===history.length-1,'data-history':'redo'},'重做'));
  box.append(outputs);
  const layout=h('div',{class:'formula-layout'+(mode==='visual'?' formula-visual':'')}),main=h('div',{class:'formula-main'}),side=h('aside',{id:'formulaPreview',class:'formula-side'});
  const previewDisclosure=h('details',{class:'rule-table-check',open:showPreview,ontoggle:e=>{showPreview=e.currentTarget.open;if(showPreview)preview();}},h('summary',null,'检查与预览'),side);
  layout.append(main,mode==='formula'?side:previewDisclosure);box.append(layout);
  const m=meta(output);
  const notice=h('p',{id:'formulaMessage',class:'notice',role:'status'},message);
  main.append(notice);
  if(mode==='formula'){
   if(ro){
    main.append(h('h3',null,'Excel 来源公式'),m.source?h('pre',{class:'formula-description'},m.source):note('此结果没有 Excel 来源公式。'));
   }else{
   main.append(h('h3',null,'粘贴 Excel 公式'));
   const input=h('textarea',{class:'formula-input','aria-label':'Excel 分类公式',placeholder:'粘贴 =IF(AND(...),...)',value:m.source||''});input.value=m.source||'';input.oninput=()=>{m.source=input.value;m.pending=true;};main.append(input);
   const header=h('textarea',{class:'formula-headers','aria-label':'来源表头',placeholder:'可选：粘贴来源表头，保留中间空列（Tab 分隔）'}),start=h('input',{class:'inp',value:'A','aria-label':'表头起始列',style:'width:65px'});header.value=m.sourceHeaders||'';start.value=m.sourceStart||'A';main.append(header,h('label',null,'表头起始列 ',start));
   const area=h('div',{class:'formula-map'}),actions=h('div',{class:'formula-actions'});actions.append(h('button',{class:'btn',onclick:()=>{try{parsed=AnyDFormula.parse(input.value);headersToMap(header.value,start.value);mappingUI(parsed,area);message='请核对 '+parsed.columns.length+' 个引用字段';notice.textContent=message;}catch(e){notice.textContent=e.message;}}},'识别公式与字段'));
   const fi=h('input',{type:'file',accept:'.xlsx,.xls',hidden:true,'aria-label':'来源 Excel 文件'});fi.onchange=async()=>{try{await ensureXLSX();sourceWorkbook=XLSX.read(await fi.files[0].arrayBuffer(),{type:'array'});sourceFileName=fi.files[0].name;
 const sheetSelect=sel(sourceWorkbook.SheetNames[0],sourceWorkbook.SheetNames.map(n=>[n,n]),sn=>{try{load(sn);}catch(e){notice.textContent=e.message;}});main.insertBefore(h('label',null,'来源工作表 ',sheetSelect),area);
 function load(sn){sourceSheet=sn;const l=sourceLayout(sourceWorkbook,sn);sourceOutputs={...l.outputs};header.value=l.headers.join('\t');start.value='A';headersToMap(header.value);if(!input.value&&l.outputs[output]){const col=l.outputs[output];for(let r=l.hi+1;r<l.rows.length;r++){const f=l.ws[col+(r+1)]?.f;if(f){input.value='='+f;m.source=input.value;m.pending=true;break;}}}if(input.value){parsed=AnyDFormula.parse(input.value);mappingUI(parsed,area);}
 const controls=h('div',{class:'formula-actions'});for(const k of ['SEG','SEGG'])controls.append(h('label',null,`${names[k]}结果列 `,sel(sourceOutputs[k]||'',[['','不核对'],...l.headers.map((v,j)=>[colRef(j),colRef(j)+' · '+v])],v=>{sourceOutputs[k]=v;})));main.insertBefore(controls,area);
 }
 load(sourceWorkbook.SheetNames[0]);
 }catch(e){notice.textContent=e.message;}};
 actions.append(h('button',{class:'btn',onclick:()=>fi.click()},'选择来源 Excel（可选）'),fi,
 h('button',{class:'btn',onclick:()=>{try{if(!sourceWorkbook)throw Error('请先选择来源 Excel');const found=extractSourceRules(sourceWorkbook,sourceSheet,snapshot(),{mapping:Object.assign({},...Object.values(edits).map(e=>e.mapping||{})),outputs:sourceOutputs});edits=clone(found.ruleset.expressions);check();message='已提取来源表的分类公式；若有不同版本公式会阻止自动导入';draw();}catch(e){notice.textContent=e.message;}}},'提取来源表分类公式'),
 h('button',{class:'btn',onclick:()=>{try{if(!sourceWorkbook)throw Error('请先选择来源 Excel');auditResult=auditSource(sourceWorkbook,sourceSheet,snapshot(),{outputs:sourceOutputs});auditSignature=AnyDVersion.stable(snapshot());preview();}catch(e){notice.textContent=e.message;}}},'逐行核对来源 Excel'));main.append(actions,area);if(m.ast)main.append(note('当前已转换依据'+(m.modified?'（已手动调整）':'')),h('div',{class:'formula-description'},AnyDFormula.describe(m.ast,label)));
   }
  }else if(m.ast){
   if(ro)main.append(h('div',{class:'formula-description'},AnyDFormula.describe(m.ast,label)));
   else{
    cards(m.ast,main);
    main.append(h('button',{class:'btn',onclick:()=>{m.ast={type:'call',name:'IF',args:[{type:'binary',op:'=',left:{type:'ref',key:'DOORS'},right:{type:'literal',value:3}},{type:'literal',value:'新分类'},m.ast]};m.modified=true;draw();}},'＋在前面新增规则'));
   }
  }else main.append(note(`${names[output]}按规则表计算。`),h('button',{class:'btn',onclick:()=>openRelated('rules')},ro?'查看规则表':'编辑规则表'));
  const foot=h('div',{class:'formula-foot'});
  foot.append(h('button',{class:'btn',onclick:closeModal},'关闭'));
  if(ro){
   if(project)foot.append(h('button',{class:'btn primary',onclick:()=>ruleDraft(RULE_POLICY.ruleset)},'复制并修改'));
  }else{
   foot.append(h('button',{class:'btn',onclick:()=>{if(pendingFormula()){notice.textContent='请先识别并转换公式';return;}ls.set('classificationDraft',snapshot());toast('已保存口径草稿，尚未生效');}},'保存草稿'),
    h('button',{class:'btn',onclick:()=>{const saved=ls.get('classificationDraft',null);if(saved)openFormulaRuleEditor(saved,true,{...opt,mode:'formula'});else toast('没有已保存的分类草稿');}},'恢复草稿'));
   const apply=h('button',{class:'btn primary',disabled:!project,onclick:async()=>{try{if(pendingFormula())throw Error('请先识别并转换公式');const rs=snapshot();check();apply.disabled=true;await applyProjectRules(rs,{note:opt.note||''});}catch(e){apply.disabled=false;notice.textContent=e.message;}}},`应用为第 ${ver+1} 版`);
   foot.append(apply);
  }
  box.append(foot);$('#modal').hidden=false;preview();
 }
 draw();
}


function readTypedSheet(ws){
 const data=Array.isArray(ws)?ws:(ws&&Array.isArray(ws['!data'])?ws['!data']:null);
 if(data){
  const rg=ws['!ref']?XLSX.utils.decode_range(ws['!ref']):{e:{r:data.length-1,c:0}};
  const maxR=Math.max(rg.e.r,data.length-1),rows=new Array(maxR+1);
  let maxC=rg.e.c;
  for(let i=0;i<=maxR;i++){const dr=data[i];if(dr&&dr.length-1>maxC)maxC=dr.length-1;}
  for(let i=0;i<=maxR;i++){
   const dr=data[i],row=new Array(maxC+1);
   for(let j=0;j<=maxC;j++){
    const c=dr&&dr[j];
    row[j]=!c||c.t==='z'?null:c.t==='e'?{error:c.w||String(c.v)}:c.f&&c.v===undefined?{error:'公式缺少缓存结果'}:c.v===undefined?null:c.v;
   }
   rows[i]=row;
  }
  return rows;
 }
 const rg=XLSX.utils.decode_range(ws['!ref']||'A1'),rows=[];
 for(let i=0;i<=rg.e.r;i++){const row=[];for(let j=0;j<=rg.e.c;j++){const c=ws[XLSX.utils.encode_cell({r:i,c:j})];row.push(!c||c.t==='z'?null:c.t==='e'?{error:c.w||String(c.v)}:c.f&&c.v===undefined?{error:'公式缺少缓存结果'}:c.v===undefined?null:c.v);}rows.push(row);}return rows;
}
function decodeRaw(ds,meta,view){for(const[k,c]of Object.entries(meta.cols))if(c.raw){const codes=new Int32Array(ds.n);codes.set(view('i32',c.raw.off));ds.cols[k].raw={labels:c.raw.labels,codes};}}
/* 4.2：来源识别、逐行核对、解释以及协同草稿。 */
function sourceLayout(wb,sheet){
 if(!wb.Sheets[sheet])throw Error('找不到来源工作表 '+sheet);const ws=wb.Sheets[sheet],rows=readTypedSheet(ws);
 const hi=rows.findIndex(r=>r.filter(x=>typeof x==='string'&&(ALIAS.has(canon(x))||/^(大品类|品类|分类|分类大类|大类)$/.test(x.trim()))).length>=3);if(hi<0)throw Error('未识别表头，请提供有字段名的来源表');
 const headers=rows[hi].map(x=>String(x??'')),mapping={},outputs={};headers.forEach((v,j)=>{const col=colRef(j),k=ALIAS.get(canon(v))?.k;if(k)mapping[col]=k;if(/^(大品类|分类大类|大类)$/.test(v.trim())){mapping[col]='SEGG';outputs.SEGG=col;}if(/^(品类|分类|分类1)$/.test(v.trim())){mapping[col]='SEG';outputs.SEG=col;}});return {ws,rows,headers,hi,mapping,outputs};
}
function extractSourceRules(wb,sheet,base,options={}){
 const layout=sourceLayout(wb,sheet),rs=clone(base),mapping={...layout.mapping,...options.mapping},outputs={...layout.outputs,...options.outputs};rs.expressions={...rs.expressions};let found=0;const variants={};
 for(const key of ['SEG','SEGG']){const col=outputs[key];if(!col)continue;const formulas=new Map();for(let r=layout.hi+1;r<layout.rows.length;r++){const cell=layout.ws[col+(r+1)];if(!cell?.f)continue;const parsed=AnyDFormula.parse(cell.f),ast=AnyDFormula.bind(parsed.ast,mapping),sig=AnyDVersion.stable(ast);if(!formulas.has(sig))formulas.set(sig,{source:'='+cell.f,mapping:clone(mapping),ast,sourceSheet:sheet,sourceColumn:col,sourceHeaders:layout.headers.join('\t'),sourceStart:'A'});}
  variants[key]=formulas.size;if(!formulas.size)throw Error(`${sheet} 的${key==='SEG'?'分类':'大类'}只有结果，没有可识别公式；请明确提供该公式`);if(formulas.size>1)throw Error(`${sheet} 的${key==='SEG'?'分类':'大类'}存在 ${formulas.size} 套不同公式，请明确选择对应期间或统一公式后再导入`);if(formulas.size===1){rs.expressions[key]=[...formulas.values()][0];found++;}}
 if(!found)throw Error('没有找到分类公式。只有结果值的表不能反推出原始口径，请粘贴公式或指定结果列');AnyDFormula.validate(rs);return {ruleset:rs,layout,outputs,mapping,variants};
}
function sourceDataset(layout,mapping){
 const keys={};for(const[col,key]of Object.entries(mapping))if(!['SEG','SEGG','MONTH'].includes(key))keys[key]=XLSX.utils.decode_col(col);
 const body=[];for(let r=layout.hi+1;r<layout.rows.length;r++){const row=layout.rows[r];const mi=keys.MODEL;if(mi!=null?!row[mi]:!row.some(v=>v!==null&&v!==''))continue;body.push({index:r,values:row});}
 const ds={n:body.length,cols:{},dcols:{},ym:new Int32Array(body.length),source:{type:'source-audit'}};
 for(const[k,j]of Object.entries(keys)){const def=F(k),num=def?.kind==='num';const c=num?{kind:'num',header:layout.headers[j],vals:[]}:{kind:'cat',header:layout.headers[j],labels:[],dict:new Map(),codes:[]};for(const r of body)pushV(c,r.values[j]);ds.cols[k]=num?{...c,vals:Float64Array.from(c.vals)}:{...c,codes:Int32Array.from(c.codes)};c.raw&&(ds.cols[k].raw={labels:c.raw.labels,codes:Int32Array.from(c.raw.codes)});delete ds.cols[k].dict;}
 if(!ds.cols.UNITS)ds.cols.UNITS={kind:'num',vals:new Float64Array(ds.n)};return {ds,body};
}
function auditSource(wb,sheet,rs,options={}){
 const layout=sourceLayout(wb,sheet),mapping={...layout.mapping,...Object.assign({},...Object.values(rs.expressions||{}).map(x=>x.mapping||{})),...options.mapping},outputs={...layout.outputs,...options.outputs};
 const {ds,body}=sourceDataset(layout,mapping);if(!ds.n)throw Error('来源表没有可核对的明细行');if(!Object.values(outputs).some(Boolean))throw Error('请选择来源分类或大类结果列');const required=Object.values(outputs).filter(Boolean).length;const result=classifyRows(ds,rs),diffs=[];let comparable=0,same=0,unavailable=0,totalUnits=0,diffUnits=0;
 for(let i=0;i<ds.n;i++){const expected={},actual={SEG:result.labels[result.codes[i]],SEGG:result.glabels[result.gcodes[i]]};let valid=false,bad=false;for(const key of ['SEG','SEGG']){const col=outputs[key];if(!col)continue;const c=layout.ws[col+(body[i].index+1)];if(!c||c.t==='e'||c.v===undefined){unavailable++;continue;}valid=true;expected[key]=c.v==null||c.v===''?'(空)':String(c.v);if(expected[key]!==actual[key])bad=true;}
  if(!valid||Object.keys(expected).length!==required)continue;comparable++;const u=ds.cols.UNITS.vals[i]||0;totalUnits+=u;if(bad){diffUnits+=u;diffs.push({sourceRow:body[i].index+1,index:i,model:ds.cols.MODEL?.labels[ds.cols.MODEL.codes[i]]||'',units:u,expected,actual,reason:classificationDifferenceReason(ds,rs,i,expected,actual)});}else same++;}
 return {report:{sheet,rows:ds.n,comparable,same,different:diffs.length,unavailable,rate:comparable?same/comparable:null,totalUnits,differentUnits:diffUnits,calculationErrors:result.errors||0,comparison:'使用来源表原始输入重新分类，与该表已保存结果逐行比较；未重算 Excel，旧缓存可能需要先在 Excel 重算',diffs},dataset:ds};
}

function classificationDifferenceReason(ds,rs,row,expected,actual){const ex=explainClassification(ds,rs,row);const parts=[];for(const k of Object.keys(expected))if(expected[k]!==actual[k]){const hit=ex.trace.filter(t=>t.output===k&&t.value===true&&!t.condition.startsWith('IFERROR')).at(-1);parts.push(`${k==='SEG'?'分类':'大类'}：Excel 保存“${expected[k]}”，按${hit?'条件 '+hit.condition:'兜底/返回表达式'}得到“${actual[k]}”`);}const states=ex.inputs.filter(x=>!['数值','文本','逻辑值'].includes(x.state)).map(x=>x.field+'='+x.state);if(states.length)parts.push('原始输入：'+states.join('、'));return parts.join('；');}
function explainClassification(ds,rs,index){
 if(!Number.isInteger(index)||index<0||index>=ds.n)throw Error('记录行号超出范围');const one={n:1,cols:{},dcols:{},ym:new Int32Array([ds.ym?.[index]||0])};for(const section of ['cols','dcols'])for(const[k,c]of Object.entries(ds[section]||{})){one[section][k]=c.kind==='num'?{...c,vals:new Float64Array([c.vals[index]])}:{...c,codes:new Int32Array([c.codes[index]])};if(c.raw)one[section][k].raw={labels:c.raw.labels,codes:new Int32Array([c.raw.codes[index]])};}
 const legacy=legacyClassifyRows(one,rs),trace=[],inputs={},memo={},active=new Set();
 const get=k=>()=>{if(Object.prototype.hasOwnProperty.call(memo,k))return memo[k];if(rs.expressions?.[k]){if(active.has(k))throw Error('循环引用');active.add(k);const v=evaluate(rs.expressions[k].ast,k);active.delete(k);memo[k]=v;return v;}if(k==='SEG')return legacy.labels[legacy.codes[0]];if(k==='SEGG')return legacy.glabels[legacy.gcodes[0]];const c=one.cols[k]||one.dcols[k];if(!c)throw Error('没有字段 '+k);let value=AnyDRaw.get(c,0);if(!c.raw&&k==='DOORS'&&/^\d+(\.\d+)?$/.test(String(value)))value=Number(value);inputs[k]={field:F(k)?.l||k,value,state:one.cols[k]?AnyDRaw.state(c,0):'计算字段'};if(value&&typeof value==='object'&&value.error)value={formulaError:value.error};return value;};
 function evaluate(a,output){if(a.type==='call'&&a.name==='IFERROR'){const v=evaluate(a.args[0],output);trace.push({output,condition:'IFERROR：主表达式是否出错',value:!!AnyDFormula.isErr(v)});return AnyDFormula.isErr(v)?evaluate(a.args[1],output):v;}if(a.type==='call'&&a.name==='IF'){const v=AnyDFormula.compile(a.args[0],get)(0);trace.push({output,condition:AnyDFormula.describe(a.args[0],k=>F(k)?.l||k),value:v});return AnyDFormula.isErr(v)?v:evaluate(a.args[v?1:2],output);}if(a.type==='call'&&a.name==='IFS'){for(let j=0;j<a.args.length;j+=2){const v=AnyDFormula.compile(a.args[j],get)(0);trace.push({output,condition:AnyDFormula.describe(a.args[j],k=>F(k)?.l||k),value:v});if(AnyDFormula.isErr(v))return v;if(v)return evaluate(a.args[j+1],output);}return {formulaError:'IFS未命中'};}return AnyDFormula.compile(a,get)(0);}
 const results={};for(const k of ['SEG','SEGG'])results[k]=get(k)(0);
 if(!rs.expressions){for(let j=0;j<rs.rules.length;j++){const rule=rs.rules[j],a=legacyClassifyRows(one,{...rs,rules:[rule],fallback:'__未命中__'}),hit=a.labels[a.codes[0]]!=='__未命中__';trace.push({output:'SEG/SEGG',condition:ruleText(rule),value:hit,result:rule.label});if(hit)break;}for(const k of [...RULE_NUM,...RULE_SET].map(x=>x[0]))if(one.cols[k])get(k)();}
 return {row:index+1,model:one.cols.MODEL?.labels[one.cols.MODEL.codes[0]]||'',results,inputs:Object.values(inputs),trace};
}
function renderExplanation(host,ds,rs,row){host.replaceChildren();try{const ex=explainClassification(ds,rs,row);host.append(h('h4',null,`第 ${ex.row} 行 · ${ex.model}`),h('p',null,`分类：${String(ex.results.SEG)} · 大类：${String(ex.results.SEGG)}`));const table=h('table',{class:'formula-dist'});ex.inputs.forEach(v=>table.append(h('tr',null,h('td',null,v.field),h('td',null,v.value===null?'空白':JSON.stringify(v.value)),h('td',null,v.state))));host.append(table);ex.trace.forEach((t,i)=>host.append(h('p',{class:'note'},`${i+1}. ${t.condition} → ${AnyDFormula.isErr(t.value)?'错误':t.value?'满足':'不满足'}${t.result?'：'+t.result:''}`)));}catch(e){host.append(h('p',{class:'notice'},e.message));}}
function classificationPreviewSummary(rs){AnyDFormula.validate(rs);const a=classifyRows(DS,RULESET),b=classifyRows(DS,rs),counts={rows:DS.n,changedClassification:0,changedGroup:0,calculationErrors:b.errors||0};for(let i=0;i<DS.n;i++){if(a.labels[a.codes[i]]!==b.labels[b.codes[i]])counts.changedClassification++;if(a.glabels[a.gcodes[i]]!==b.glabels[b.gcodes[i]])counts.changedGroup++;}return counts;}
function makeClassificationDraft(rs,sourceAudit=null){validateProjectRules(rs);classificationPreviewSummary(rs);const base={projectId:WEB.project.current.projectId,dataHash:DATA_CONTENT_HASH,ruleHash:ruleHash()};const draftId=AnyDVersion.sha256(AnyDVersion.stable({base,rs}));const drafts=clone(ls.get('classificationDrafts',{}));drafts[draftId]={draftId,base,ruleset:clone(rs),createdAt:new Date().toISOString(),sourceAudit:sourceAudit?{...sourceAudit,diffs:sourceAudit.diffs.slice(0,100)}:null};ls.set('classificationDrafts',drafts);return {draftId,base,summary:classificationPreviewSummary(rs),sourceAudit};}
ACTIONS.previewClassification=async c=>{
 if(!WEB)throw Error('请连接工作文件夹');const rs=clone(RULE_POLICY.ruleset);rs.name=c.name||rs.name;delete rs.builtin;let next=rs,audit=null;
 if(c.file){await ensureXLSX();const wb=XLSX.read(await WEB.fs.bytes(c.file),{type:'array'});let sheet=c.sheet;if(!sheet){const candidates=wb.SheetNames.filter(n=>{try{return Object.keys(sourceLayout(wb,n).outputs).length;}catch{return false;}});if(candidates.length!==1)throw Error('请明确来源工作表（候选：'+candidates.join('、')+'）');sheet=candidates[0];}const found=extractSourceRules(wb,sheet,next,{mapping:c.mapping,outputs:c.outputs});next=found.ruleset;audit=auditSource(wb,sheet,next,{mapping:c.mapping,outputs:c.outputs}).report;
 }else{if(!c.formulas||!Object.keys(c.formulas).length)throw Error('请提供来源 Excel 路径或 formulas');next.expressions={...next.expressions};for(const[k,f]of Object.entries(c.formulas)){if(!['SEG','SEGG'].includes(k))throw Error('分类结果只能是 SEG / SEGG');const src=typeof f==='string'?f:f.source,map=typeof f==='string'?c.mapping:f.mapping||c.mapping;next.expressions[k]={source:src,mapping:clone(map||{}),ast:AnyDFormula.bind(AnyDFormula.parse(src).ast,map||{})};}}
 const saved=makeClassificationDraft(next,audit);const files=[];if(audit?.diffs.length){const path='AnyD导出/口径核对/'+saved.draftId.slice(0,16)+'_分类差异.csv';const rows=[['来源行','型号','销量','Excel分类','AnyD分类','Excel大类','AnyD大类','原因'],...audit.diffs.map(d=>[d.sourceRow,d.model,d.units,d.expected.SEG??'',d.actual.SEG,d.expected.SEGG??'',d.actual.SEGG,d.reason])];await WEB.fs.write(path,'\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n'));files.push(path);}return {...saved,files,message:'分类草稿已保存，尚未生效。用户明确要求应用后，使用 draftId 提交 applyClassification。'};
};
ACTIONS.applyClassification=c=>{
 if(c.confirmed!==true)throw Error('请先获得用户明确应用指令，再提交 confirmed:true');const drafts=clone(ls.get('classificationDrafts',{})),d=drafts[c.draftId];if(!d)throw Error('找不到已预览草稿');if(d.appliedHash){if(d.appliedHash===ruleHash())return {message:'此草稿已应用',version:RULE_POLICY.version};throw Error('草稿已应用且口径再次变化，请重新预览');}
 if(d.base.projectId!==WEB.project.current.projectId||d.base.dataHash!==DATA_CONTENT_HASH||d.base.ruleHash!==ruleHash())throw Error('预览后的数据或口径已变化，请重新预览');validateProjectRules(d.ruleset);const rs=clone(d.ruleset);rs.groups=clone(RULE_POLICY.ruleset.groups||DEFAULT_GROUPS);rs.priceBands=clone(RULE_POLICY.ruleset.priceBands||DEFAULT_BANDS);classificationPreviewSummary(rs);
 const prev=clone(RULE_POLICY),version=(prev.version||1)+1,at=new Date().toISOString(),hash=AnyDVersion.sha256(AnyDVersion.stable(rs));RULESET=rs;RULESETS=[clone(rs)];RULE_POLICY={...prev,ruleset:clone(rs),hash,version,confirmedAt:at,history:[...(prev.history||[{version:prev.version||1,hash:prev.hash,ruleset:prev.ruleset,appliedAt:prev.confirmedAt}]),{version,hash,ruleset:clone(rs),appliedAt:at,note:'智小能：按已确认草稿应用'}]};WEB.settings.rulePolicy=clone(RULE_POLICY);ls.set('rulesets',RULESETS);ls.set('ruleset',rs.id);d.appliedHash=hash;d.appliedVersion=version;drafts[c.draftId]=d;ls.set('classificationDrafts',drafts);reclassify();dropStaleFilters();$('#rulesName').textContent=rs.name;REPORT_LIVE=null;schedule();return {message:'已应用分类草稿并保留集团和价位段',version,ruleHash:hash};
};
ACTIONS.explainClassification=c=>explainClassification(DS,RULESET,Number(c.row)-1);
init().catch(e=>{console.error(e);alert('启动失败：'+e.message);});
/* ===== END 09-workspace-boot.js ===== */
