/* ===== BEGIN 08b-photo-ui.js ===== */
/* AnyD 应用模块 · 08b-photo-ui.js — 产品大图灯箱、单卡贴图浮层与全库补图管理弹窗 */
/* ---------- 独立顶层大图放大灯箱 + 多视角切换（按需加载 Tier-2 高清 Blob，关闭自动释放） ---------- */
const LB_STATE={
  open:false, model:'', brand:'', fallbackUrl:'',
  activeId:'', armedId:'', armedLabel:'', aliasPanelOpen:false,
  zoom:1, panX:0, panY:0,
  onChanged:null, onKey:null, onPaste:null, untrap:null, prevFocus:null, loadSeq:0,
};
function closeModelPhotoLightbox(){
  const root=$('#photoLightbox');
  if(LB_STATE.untrap){ try{ LB_STATE.untrap(); }catch{} LB_STATE.untrap=null; }
  if(root){ root.hidden=true; root.innerHTML=''; }
  if(LB_STATE.onKey&&typeof document!=='undefined'&&document.removeEventListener){
    document.removeEventListener('keydown',LB_STATE.onKey);
    LB_STATE.onKey=null;
  }
  if(LB_STATE.onPaste&&typeof document!=='undefined'&&document.removeEventListener){
    document.removeEventListener('paste',LB_STATE.onPaste);
    LB_STATE.onPaste=null;
  }
  LB_STATE.open=false;
  LB_STATE.armedId='';
  LB_STATE.armedLabel='';
  LB_STATE.aliasPanelOpen=false;
  LB_STATE.zoom=1;
  LB_STATE.panX=0;
  LB_STATE.panY=0;
  luRevokePhotoCache();
  const prev=LB_STATE.prevFocus; LB_STATE.prevFocus=null;
  if(prev&&prev.isConnected&&typeof prev.focus==='function'){ try{ prev.focus({preventScroll:true}); }catch{} }
}
function openModelPhotoLightbox(info,opt){
  opt=opt||{};
  const root=$('#photoLightbox');
  if(!root||!info||!info.model) return;
  const opener=document.activeElement||null;
  closeModelPhotoLightbox();
  LB_STATE.prevFocus=opener;
  if(typeof bindFocusTrap==='function') LB_STATE.untrap=bindFocusTrap(root,closeModelPhotoLightbox);
  LB_STATE.open=true;
  LB_STATE.model=String(info.model);
  LB_STATE.brand=String(info.brand||'');
  LB_STATE.fallbackUrl=String(info.fallbackUrl||info.image||'');
  LB_STATE.onChanged=typeof info.onChanged==='function'?info.onChanged:(typeof opt.onChanged==='function'?opt.onChanged:null);
  LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
  LB_STATE.armedId=opt.armViewId||'';
  LB_STATE.armedLabel=opt.armViewLabel||'';
  LB_STATE.aliasPanelOpen=false;
  const initEntry=luGetModelPhotoEntry(LB_STATE.model);
  LB_STATE.activeId=opt.viewId||(initEntry&&initEntry.coverViewId)||(initEntry&&initEntry.views[0]&&initEntry.views[0].id)||'closed';

  const notifyChanged=()=>{
    if(!$('#lineupView')?.hidden) renderLineupTab();
    if(typeof LB_STATE.onChanged==='function'){ try{ LB_STATE.onChanged(); }catch{} }
  };
  const saveViewBlob=async (blob,vid,vlbl,opts)=>{
    if(!blob) return;
    try{
      const normVid=luNormPhotoViewId(vid);
      const rawK=AnyDLineup.normModelKey(LB_STATE.model);
      const isAlias=!!(rawK&&MODEL_PHOTOS[rawK]&&MODEL_PHOTOS[rawK].aliasOf);
      const curEnt=luGetModelPhotoEntry(LB_STATE.model);
      const saveModel=isAlias&&curEnt&&curEnt.model?curEnt.model:LB_STATE.model;
      const saveBrand=isAlias&&curEnt&&curEnt.brand?curEnt.brand:LB_STATE.brand;
      const comp=await luCompressImageBlob(blob,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(saveModel,saveBrand,normVid,luPhotoViewLabel(normVid),comp,Object.assign({source:'lightbox'},opts||{}));
      LB_STATE.activeId=normVid;
      LB_STATE.armedId='';
      LB_STATE.armedLabel='';
      LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
      toast(`已保存「${saveModel} · ${luPhotoViewLabel(normVid)}」${isAlias?'（已同步给全部同系共享型号）':''}`);
      notifyChanged();
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };
  const stepView=dir=>{
    const views=luGetModelPhotoViews(LB_STATE.model);
    if(views.length<2) return;
    const i=Math.max(0,views.findIndex(v=>v.id===LB_STATE.activeId));
    const next=views[(i+dir+views.length)%views.length];
    LB_STATE.activeId=next.id;
    LB_STATE.armedId='';
    LB_STATE.armedLabel='';
    LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
    draw();
  };
  let stageImg=null, zoomReadout=null;
  const applyTransform=()=>{
    if(LB_STATE.zoom<=1){ LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0; }
    if(stageImg){
      stageImg.style.transform=`translate(${Math.round(LB_STATE.panX)}px,${Math.round(LB_STATE.panY)}px) scale(${LB_STATE.zoom})`;
      stageImg.classList.toggle('zoomed',LB_STATE.zoom>1);
    }
    if(zoomReadout) zoomReadout.textContent=Math.round(LB_STATE.zoom*100)+'%';
  };
  const setZoom=z=>{
    LB_STATE.zoom=Math.max(1,Math.min(3,Math.round(z*100)/100));
    applyTransform();
  };

  LB_STATE.onKey=e=>{
    if(!LB_STATE.open) return;
    const t=e.target;
    const editing=t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);
    if(editing) return;
    if(e.key==='ArrowLeft'){ e.preventDefault(); stepView(-1); return; }
    if(e.key==='ArrowRight'){ e.preventDefault(); stepView(1); return; }
    if(e.key==='+'||e.key==='='){ e.preventDefault(); setZoom(LB_STATE.zoom+0.35); return; }
    if(e.key==='-'||e.key==='_'){ e.preventDefault(); setZoom(LB_STATE.zoom-0.35); return; }
    if(e.key==='0'){ e.preventDefault(); setZoom(1); return; }
  };
  LB_STATE.onPaste=e=>{
    if(!LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){
          e.preventDefault();
          const vid=LB_STATE.armedId||LB_STATE.activeId||'closed';
          const vlbl=LB_STATE.armedLabel||luPhotoViewLabel(vid);
          saveViewBlob(f,vid,vlbl);
          return;
        }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('keydown',LB_STATE.onKey);
    document.addEventListener('paste',LB_STATE.onPaste);
  }

  const draw=()=>{
    if(!LB_STATE.open) return;
    root.innerHTML='';
    stageImg=null;
    const entry=luGetModelPhotoEntry(LB_STATE.model);
    const views=entry?entry.views:[];
    const coverId=entry?entry.coverViewId:'closed';
    if(!LB_STATE.armedId&&views.length&&!views.some(v=>v.id===LB_STATE.activeId)){
      LB_STATE.activeId=views[0].id;
    }
    const isArmed=!!LB_STATE.armedId||(!views.length&&!LB_STATE.fallbackUrl);
    const curView=views.find(v=>v.id===LB_STATE.activeId)||null;
    const curIdx=curView?views.indexOf(curView):-1;
    const viewTitle=isArmed
      ?`添加「${LB_STATE.armedLabel||luPhotoViewLabel(LB_STATE.armedId||'closed')}」`
      :(curView?curView.label:'产品实物图');
    const searchQ=LB_STATE.armedId==='open'||(!isArmed&&LB_STATE.activeId==='open')
      ?luSearchPhotoUrl(LB_STATE.brand,LB_STATE.model+' open door')
      :luSearchPhotoUrl(LB_STATE.brand,LB_STATE.model);

    const replaceInp=h('input',{type:'file',accept:'image/*',hidden:true});
    replaceInp.onchange=()=>{
      const f=replaceInp.files&&replaceInp.files[0];
      replaceInp.value='';
      if(!f) return;
      const vid=isArmed?(LB_STATE.armedId||'closed'):(LB_STATE.activeId||'closed');
      const vlbl=isArmed?(LB_STATE.armedLabel||luPhotoViewLabel(vid)):(curView?curView.label:luPhotoViewLabel(vid));
      saveViewBlob(f,vid,vlbl,{asCover:vid===coverId});
    };

    const rawKey=AnyDLineup.normModelKey(LB_STATE.model);
    const rawRec=rawKey&&MODEL_PHOTOS[rawKey];
    const isAliasModel=!!(rawRec&&rawRec.aliasOf);
    const canonModel=(entry&&entry.model)||LB_STATE.model;
    const aliases=entry?luGetPhotoAliasesOf(canonModel):[];
    zoomReadout=h('span',{class:'lb-zoom-val'},Math.round(LB_STATE.zoom*100)+'%');
    const head=h('div',{class:'lb-hd'},
      h('div',{class:'lb-title'},
        h('b',null,`${LB_STATE.brand?LB_STATE.brand+' ':''}${LB_STATE.model}`),
        h('span',{class:'lb-vbadge'},viewTitle),
        views.length>0&&!isArmed?h('span',{class:'lb-cnt'},`${curIdx+1} / ${views.length}`):null,
        isAliasModel?h('span',{class:'lb-alias-from'},`共享自 ${canonModel}`):null,
        isAliasModel?h('button',{type:'button',class:'btn sm ghost',title:'解除与原型号的共享关系，之后可单独配图',onclick:async()=>{
          await luUnbindPhotoAlias(LB_STATE.model);
          toast(`已解除「${LB_STATE.model}」的图库共享`);
          notifyChanged();
          closeModelPhotoLightbox();
        }},'解除共享'):null),
      h('div',{class:'lb-hd-r'},
        !isArmed?h('div',{class:'lb-zoom-bar',role:'group','aria-label':'图片缩放'},
          h('button',{type:'button',class:'btn sm ghost',title:'缩小 (-)',onclick:()=>setZoom(LB_STATE.zoom-0.35)},'−'),
          zoomReadout,
          h('button',{type:'button',class:'btn sm ghost',title:'放大 (+)',onclick:()=>setZoom(LB_STATE.zoom+0.35)},'+'),
          h('button',{type:'button',class:'btn sm ghost',title:'复位 100% (0)',onclick:()=>setZoom(1)},'复位')):null,
        h('button',{type:'button',class:'lb-close',title:'关闭 (Esc)','aria-label':'关闭大图预览',onclick:closeModelPhotoLightbox},'×')));

    const stage=h('div',{class:'lb-stage'});
    if(isArmed){
      const targetVid=LB_STATE.armedId||'closed';
      const targetLbl=LB_STATE.armedLabel||luPhotoViewLabel(targetVid);
      const drop=h('div',{class:'lb-drop-box'},
        h('div',{class:'lb-drop-t'},`添加「${targetLbl}」视角图`),
        h('p',{class:'note'},'拖入图片文件、点击下方选图，或直接按 ⌘/Ctrl+V 粘贴已复制的产品图（自动保留 1280px 高清图）'),
        h('div',{class:'lb-drop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>replaceInp.click()},'选择图片…'),
          h('a',{class:'btn sm ghost',href:searchQ,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
          views.length?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LB_STATE.armedId=''; LB_STATE.armedLabel=''; draw(); }},'返回查看'):null));
      drop.ondragover=e=>{ e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave=()=>drop.classList.remove('over');
      drop.ondrop=e=>{
        e.preventDefault(); drop.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f) saveViewBlob(f,targetVid,targetLbl);
      };
      stage.append(drop);
    }else{
      const imgEl=h('img',{class:'lb-img',alt:`${LB_STATE.model} ${viewTitle}`,draggable:'false'});
      stageImg=imgEl;
      const loadingTip=h('div',{class:'lb-loading'},'正在加载高清图…');
      const immediate=curView&&curView.id===coverId&&entry&&entry.dataUrl?entry.dataUrl:(views.length?null:LB_STATE.fallbackUrl);
      if(immediate){ imgEl.src=immediate; loadingTip.hidden=true; }
      const seq=++LB_STATE.loadSeq;
      if(curView){
        luGetPhotoViewUrl(LB_STATE.model,curView.id).then(url=>{
          if(!LB_STATE.open||seq!==LB_STATE.loadSeq) return;
          if(url){ imgEl.src=url; loadingTip.hidden=true; }
          else if(!imgEl.src){ loadingTip.textContent='未找到该视角高清文件，可点击下方「替换当前图」重新导入'; loadingTip.hidden=false; }
        }).catch(()=>{
          if(LB_STATE.open&&seq===LB_STATE.loadSeq&&!imgEl.src){ loadingTip.textContent='图片加载失败'; loadingTip.hidden=false; }
        });
      }
      let dragging=false, moved=false, sx=0, sy=0, ox=0, oy=0;
      imgEl.onmousedown=e=>{
        if(LB_STATE.zoom<=1) return;
        e.preventDefault();
        dragging=true; moved=false; sx=e.clientX; sy=e.clientY; ox=LB_STATE.panX; oy=LB_STATE.panY;
        imgEl.classList.add('dragging');
      };
      stage.onmousemove=e=>{
        if(!dragging) return;
        const dx=e.clientX-sx, dy=e.clientY-sy;
        if(Math.abs(dx)>3||Math.abs(dy)>3) moved=true;
        LB_STATE.panX=ox+dx; LB_STATE.panY=oy+dy;
        applyTransform();
      };
      const endDrag=()=>{ if(!dragging) return; dragging=false; imgEl.classList.remove('dragging'); };
      stage.onmouseup=endDrag;
      stage.onmouseleave=endDrag;
      imgEl.onclick=e=>{
        e.stopPropagation();
        if(moved){ moved=false; return; }
        setZoom(LB_STATE.zoom>1.05?1:2);
      };
      stage.onwheel=e=>{
        e.preventDefault();
        setZoom(LB_STATE.zoom+((e.deltaY||0)<0?0.25:-0.25));
      };
      stage.ondragover=e=>{ e.preventDefault(); stage.classList.add('over'); };
      stage.ondragleave=()=>stage.classList.remove('over');
      stage.ondrop=e=>{
        e.preventDefault(); stage.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f&&curView) saveViewBlob(f,curView.id,curView.label,{asCover:curView.id===coverId});
      };
      stage.append(loadingTip,imgEl);
      if(views.length>1){
        stage.append(
          h('button',{type:'button',class:'lb-nav prev',title:'上一视角 (←)','aria-label':'上一视角',onclick:e=>{ e.stopPropagation(); stepView(-1); }},'‹'),
          h('button',{type:'button',class:'lb-nav next',title:'下一视角 (→)','aria-label':'下一视角',onclick:e=>{ e.stopPropagation(); stepView(1); }},'›'));
      }
      applyTransform();
    }

    // 底部切换栏：仅保留「关门图 / 开门图」两项
    const existIds=new Set(views.map(v=>v.id));
    const viewTabs=h('div',{class:'lb-views',role:'tablist','aria-label':'关门图与开门图切换'});
    luPhotoViewPresets().forEach(p=>{
      const has=existIds.has(p.id);
      if(has){
        const on=!isArmed&&p.id===LB_STATE.activeId;
        viewTabs.append(h('button',{
          type:'button',
          role:'tab',
          'aria-selected':String(on),
          class:'lb-vtab'+(on?' on':''),
          onclick:()=>{ LB_STATE.activeId=p.id; LB_STATE.armedId=''; LB_STATE.armedLabel=''; LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0; draw(); },
        },p.label));
      }else{
        const armed=isArmed&&LB_STATE.armedId===p.id;
        viewTabs.append(h('button',{
          type:'button',
          class:'lb-vtab ghost'+(armed?' on':''),
          title:`添加「${p.label}」（支持直接 ⌘/Ctrl+V 粘贴）`,
          onclick:()=>{ LB_STATE.armedId=p.id; LB_STATE.armedLabel=p.label; draw(); },
        },`+ ${p.label}`));
      }
    });

    const acts=h('div',{class:'lb-acts'},
      h('span',{class:'lb-hint'},'点击或滚轮缩放 · 关门图 / 开门图切换 · 支持 ⌘/Ctrl+V 贴图'),
      h('span',{class:'sp'}),
      !isArmed&&curView?h('button',{
        type:'button',
        class:'btn sm'+(LB_STATE.aliasPanelOpen?' primary':' ghost'),
        title:'将当前型号的关门图/开门图 0 冗余共享给同品牌同系型号',
        onclick:()=>{ LB_STATE.aliasPanelOpen=!LB_STATE.aliasPanelOpen; draw(); },
      },`🔗 共享同系${aliases.length?` (${aliases.length})`:''}`):null,
      !isArmed?h('button',{type:'button',class:'btn sm',onclick:()=>replaceInp.click()},'替换当前图'):null,
      !isArmed&&curView?h('button',{
        type:'button',
        class:'btn sm danger-ghost',
        onclick:async()=>{
          const lbl=curView.label;
          await luDeleteModelPhotoView(LB_STATE.model,curView.id);
          toast(`已删除「${LB_STATE.model} · ${lbl}」`);
          notifyChanged();
          const left=luGetModelPhotoViews(LB_STATE.model);
          if(!left.length){ closeModelPhotoLightbox(); return; }
          LB_STATE.activeId=left[0].id;
          LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
          draw();
        },
      },'删除此视角'):null,
      h('a',{class:'btn sm ghost',href:searchQ,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'));

    let aliasPanel=null;
    if(LB_STATE.aliasPanelOpen&&entry){
      const sugg=luSuggestPhotoSiblings(canonModel,LB_STATE.brand||entry.brand,10);
      const customInp=h('input',{class:'inp sm lb-alias-inp',placeholder:'输入其他型号名回车直接共享…'});
      const bindManual=async()=>{
        const v=customInp.value.trim();
        if(!v) return;
        const ok=await luBindPhotoAlias(v,LB_STATE.brand||entry.brand,canonModel);
        if(ok){
          customInp.value='';
          toast(`已将「${canonModel}」整套图片共享给「${v}」`);
          notifyChanged();
          draw();
        }else{
          toast('无法共享给同一型号或无效型号名');
        }
      };
      customInp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); bindManual(); } };
      aliasPanel=h('div',{class:'lb-alias-panel'},
        h('div',{class:'lb-alias-row'},
          h('span',{class:'lb-alias-lbl'},`已共享同系 (${aliases.length})：`),
          ...(aliases.length
            ? aliases.map(a=>h('span',{class:'lb-alias-chip'},
                a.model,
                h('button',{type:'button',title:`取消「${a.model}」共享`,onclick:async()=>{
                  await luUnbindPhotoAlias(a.model);
                  toast(`已取消「${a.model}」共享`);
                  notifyChanged();
                  draw();
                }},'×')))
            : [h('span',{class:'note'},'暂无同系共享型号（共享后不复制图片字节，自动同步全部视角）')])),
        sugg.length?h('div',{class:'lb-alias-row'},
          h('span',{class:'lb-alias-lbl'},'推荐同品牌同系：'),
          ...sugg.map(s=>h('button',{
            type:'button',
            class:'lb-alias-sugg',
            title:`${s.brand?s.brand+' ':''}${s.model} · 销量 ${nf0.format(Math.round(s.u||0))} 台（点击一键共享）`,
            onclick:async()=>{
              await luBindPhotoAlias(s.model,s.brand,canonModel);
              toast(`已将「${canonModel}」共享给「${s.model}」`);
              notifyChanged();
              draw();
            },
          },`+ ${s.model}`))):null,
        h('div',{class:'lb-alias-row'},
          customInp,
          h('button',{type:'button',class:'btn sm',onclick:bindManual},'绑定共享')));
    }

    const panel=h('div',{class:'lb-panel'},replaceInp,head,stage,h('div',{class:'lb-ft'},viewTabs,acts,aliasPanel));
    root.onclick=e=>{ if(e.target===root) closeModelPhotoLightbox(); };
    root.append(panel);
  };

  draw();
  root.hidden=false;
}
function luPhotoCountBadge(){ return null; }

/* ---------- 单卡快捷配图浮层（支持 ⌘/Ctrl+V 直接贴图、拖图、选图、一键去搜图） ---------- */
function openLineupCardPhotoPop(anchor,card,lu,onChanged){
  lu=lu||activeLineup();
  const model=card.repModel;
  const brand=card.brand||'';
  const p=openPop(anchor,'wide lu-ph-pop');
  let pasteFn=null;
  const cleanup=()=>{
    if(pasteFn&&typeof document!=='undefined'&&document.removeEventListener){
      document.removeEventListener('paste',pasteFn);
      pasteFn=null;
    }
  };
  const applyBlob=async blob=>{
    if(!blob) return;
    try{
      const comp=await luCompressImageBlob(blob,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhoto(model,brand,comp,{source:'card'});
      toast(`已为「${model}」设置产品实物图`);
      if(!$('#lineupView')?.hidden) renderLineupTab();
      if(typeof onChanged==='function') onChanged();
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };
  pasteFn=e=>{
    if(LB_STATE.open) return;
    const popEl=$('#pop');
    if(!popEl||popEl.hidden){ cleanup(); return; }
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){ e.preventDefault(); applyBlob(f); return; }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('paste',pasteFn);

  const draw=()=>{
    p.innerHTML='';
    const curImg=luGetModelPhoto(model)||card.image||null;
    const vCnt=luGetModelPhotoCount(model);
    const fInp=h('input',{type:'file',accept:'image/*',hidden:true});
    fInp.onchange=()=>{ if(fInp.files&&fInp.files[0]) applyBlob(fInp.files[0]); fInp.value=''; };

    const dropBox=h('div',{class:'lu-ph-mini-drop'},
      curImg
        ? h('img',{src:curImg,alt:model,class:'lu-ph-prev-img'})
        : h('div',{class:'lu-wf-wrap',html:luWireframeSvgHtml(card.wireframe||AnyDLineup.buildWireframeSpec(card),0.74,false)}),
      h('div',{class:'lu-ph-mini-info'},
        h('b',null,curImg?(vCnt>1?'已配关门图与开门图（可进大图切换）':'已配关门图（可替换或补充开门图）'):'尚未配置实物图（当前回退线框图）'),
        h('span',{class:'note'},'把图片拖到这里，或直接按 ⌘/Ctrl + V 粘贴（自动裁白边并覆盖旧图）')));
    dropBox.ondragover=e=>{ e.preventDefault(); dropBox.classList.add('over'); };
    dropBox.ondragleave=()=>dropBox.classList.remove('over');
    dropBox.ondrop=e=>{
      e.preventDefault(); dropBox.classList.remove('over');
      const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
      if(f) applyBlob(f);
    };

    const trimTog=h('button',{
      type:'button',
      class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
      'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
      onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
    },h('i',{class:'lu-tog-st'}),'贴图自动裁白边');

    p.append(
      h('div',{class:'pop-h lu-pp-hd'},
        h('span',null,`产品实物图 · ${brand?brand+' ':''}${model}`),
        h('a',{class:'link lu-ph-search-lnk',href:luSearchPhotoUrl(brand,model),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗')),
      h('div',{class:'pop-b lu-ph-pop-body'},
        fInp,
        dropBox,
        h('div',{class:'lu-ph-pop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>fInp.click()},'选择图片…'),
          curImg?h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); openModelPhotoLightbox({model,brand,fallbackUrl:curImg,onChanged}); }},'🔍 大图 / 关门·开门'):null,
          trimTog,
          h('span',{class:'sp'}),
          curImg?h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
            await luDeleteModelPhoto(model);
            toast(`已清除「${model}」实物图（回退线框图）`);
            if(!$('#lineupView')?.hidden) renderLineupTab();
            if(typeof onChanged==='function') onChanged();
            draw();
          }},'清除实物图'):null)));
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 共享产品实物图库管理弹窗（当前画板 / 全库按品牌补齐 / ⚡ 连续贴图流水线） ---------- */
function openLineupPhotoModal(lu,matrix){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  disposeCharts(box);
  shell.classList.remove('xl','card-sheet','lu-cal-sheet');
  shell.classList.add('lu-photo-sheet');
  box.innerHTML='';

  let activeTab='board'; // 'board' | 'brand' | 'sprint'
  let unmatchedFiles=[];
  let lastSummary='';
  let pasteTarget=null; // {model, brand, viewId?}
  let showAllLib=false;

  // 全库按品牌补齐筛选状态
  let fltMarket='ALL';
  let fltGroup='ALL';
  let fltBrand='ALL';
  let fltScope='cov80'; // 'cov80' | 'cov90' | 'top20' | 'top50'
  let fltNeed='closed'; // 'closed' | 'open' | 'any'
  let brandQuery='';
  let cachedAll=null, cachedAllMkt='';

  // 连续贴图流水线状态
  let sprintIdx=0;
  let sprintMode='both'; // 'both' | 'closed' | 'open'
  let sprintView='closed'; // 'closed' | 'open'
  let sprintDone=0;
  let sprintPinnedModel='';
  let sprintLoadSeq=0;

  const bumpPhotos=()=>{ cachedAll=null; };
  const getAllData=()=>{
    if(!cachedAll||cachedAllMkt!==fltMarket){
      cachedAll=luCollectAllModels({market:fltMarket});
      cachedAllMkt=fltMarket;
    }
    return cachedAll;
  };
  const getBrandFiltered=()=>{
    const allData=getAllData();
    const scopeOpt=fltScope==='cov90'?{scopeMode:'coverage',coverage:0.9}
      :fltScope==='top20'?{scopeMode:'topPerBrand',topPerBrand:20}
      :fltScope==='top50'?{scopeMode:'topPerBrand',topPerBrand:50}
      :{scopeMode:'coverage',coverage:0.8};
    const flt=luFilterLibraryMissing(allData,Object.assign({group:fltGroup,brand:fltBrand,need:fltNeed},scopeOpt));
    return {allData, flt};
  };
  const scopeTag=()=>{
    const parts=[];
    if(fltMarket!=='ALL') parts.push(fltMarket);
    if(fltGroup!=='ALL') parts.push(fltGroup);
    if(fltBrand!=='ALL') parts.push(fltBrand);
    parts.push(fltScope==='cov90'?'前90%销量':(fltScope==='top20'?'每品牌Top20':(fltScope==='top50'?'每品牌Top50':'前80%销量')));
    return parts.join('_')||'全库品牌';
  };
  const sameBrandPhotos=(brand,refModel)=>{
    const bLow=String(brand||'').trim().toLowerCase();
    const refKey=refModel?AnyDLineup.normModelKey(refModel):'';
    const prefLen=(a,b)=>{ let n=0; const lim=Math.min(a.length,b.length); while(n<lim&&a[n]===b[n]) n++; return n; };
    const out=[];
    for(const [k,v] of Object.entries(MODEL_PHOTOS)){
      if(!v||v.aliasOf||!v.dataUrl) continue;
      if(bLow&&String(v.brand||'').trim().toLowerCase()!==bLow) continue;
      out.push({key:k, model:v.model||k, brand:v.brand||'', views:(v.views&&v.views.length)||1, pref:refKey?prefLen(refKey,k):0});
    }
    return out.sort((a,b)=>(b.pref-a.pref)||a.model.localeCompare(b.model));
  };
  const resolveSprintCur=()=>{
    const {allData, flt}=getBrandFiltered();
    if(sprintPinnedModel){
      const hit=allData.models.find(m=>m.model===sprintPinnedModel);
      if(hit){
        const bDir=luSafePhotoFileStem(hit.brand||hit.group||'other');
        const mStem=luSafePhotoFileStem(hit.model);
        return {allData, flt, cur:Object.assign({},hit,{
          closedFile:`${bDir}/${mStem}.jpg`, openFile:`${bDir}/${mStem}_open.jpg`,
          searchClosedUrl:luSearchPhotoUrl(hit.brand,hit.model),
          searchOpenUrl:luSearchPhotoUrl(hit.brand,hit.model+' open door'),
        })};
      }
      sprintPinnedModel='';
    }
    if(!flt.items.length){ sprintIdx=0; return {allData, flt, cur:null}; }
    sprintIdx=Math.max(0,Math.min(flt.items.length-1,sprintIdx));
    return {allData, flt, cur:flt.items[sprintIdx]};
  };
  const pickSprintViewFor=item=>{
    if(sprintMode==='open') return 'open';
    if(sprintMode==='closed') return 'closed';
    return item&&item.hasClosed&&!item.hasOpen?'open':'closed';
  };
  const advanceSprint=delta=>{
    sprintPinnedModel='';
    const {flt}=getBrandFiltered();
    if(!flt.items.length){ sprintIdx=0; sprintView=sprintMode==='open'?'open':'closed'; return; }
    sprintIdx=Math.max(0,Math.min(flt.items.length-1,sprintIdx+delta));
    sprintView=pickSprintViewFor(flt.items[sprintIdx]);
  };
  const applySprintBlob=async (blob,vid)=>{
    if(!blob) return;
    const {cur}=resolveSprintCur();
    if(!cur){ toast('当前队列已全部补齐'); return; }
    const targetVid=vid||sprintView||'closed';
    try{
      const comp=await luCompressImageBlob(blob,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(cur.model,cur.brand,targetVid,luPhotoViewLabel(targetVid),comp,{asCover:targetVid==='closed',source:'sprint'});
      sprintDone++;
      bumpPhotos();
      renderLineupTab();
      const updatedEntry=luGetModelPhotoEntry(cur.model);
      const nowHasOpen=!!(updatedEntry&&updatedEntry.views.some(v=>v.id==='open'));
      if(sprintMode==='both'&&targetVid==='closed'&&!nowHasOpen){
        sprintPinnedModel=cur.model;
        sprintView='open';
        toast(`已保存「${cur.model} · 关门图」→ 请继续粘贴开门图（或按 → 跳过）`);
      }else{
        sprintPinnedModel='';
        const nextFlt=getBrandFiltered().flt;
        const stillSame=nextFlt.items[sprintIdx]&&nextFlt.items[sprintIdx].model===cur.model;
        if(stillSame) sprintIdx=Math.min(Math.max(0,nextFlt.items.length-1),sprintIdx+1);
        else sprintIdx=Math.max(0,Math.min(nextFlt.items.length-1,sprintIdx));
        const nxt=nextFlt.items[sprintIdx]||null;
        sprintView=pickSprintViewFor(nxt);
        toast(nxt?`已保存「${cur.model} · ${luPhotoViewLabel(targetVid)}」→ 下一款「${nxt.model}」`:`已保存「${cur.model}」· 本队列已全部补齐！`);
      }
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };

  const onPaste=async e=>{
    if($('#modal').hidden||LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    let imgFile=null;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){ imgFile=it.getAsFile&&it.getAsFile(); break; }
    }
    if(!imgFile) return;
    if(activeTab==='sprint'){
      e.preventDefault();
      await applySprintBlob(imgFile,sprintView);
      return;
    }
    if(activeTab==='brand'){
      const {flt}=getBrandFiltered();
      const fallback=flt.items[0]?{model:flt.items[0].model,brand:flt.items[0].brand,viewId:(fltNeed==='open'||flt.items[0].hasClosed)?'open':'closed'}:null;
      const target=pasteTarget||fallback;
      if(!target){ toast('当前筛选范围所有型号均已达标'); return; }
      e.preventDefault();
      const vid=target.viewId||'closed';
      const comp=await luCompressImageBlob(imgFile,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(target.model,target.brand,vid,luPhotoViewLabel(vid),comp,{asCover:vid==='closed',source:'paste'});
      toast(`已粘贴「${luPhotoViewLabel(vid)}」给「${target.model}」`);
      pasteTarget=null;
      bumpPhotos();
      renderLineupTab();
      draw();
      return;
    }
    const curMx=luBuildCurrentMatrix(lu).matrix||matrix;
    const target=pasteTarget||luPhotoStats(curMx).missingCards.map(c=>({model:c.repModel,brand:c.brand}))[0];
    if(!target){ toast('当前画板所有型号均已有图，请先点选要替换的型号'); return; }
    e.preventDefault();
    const comp=await luCompressImageBlob(imgFile,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
    await luSetModelPhoto(target.model,target.brand,comp,{source:'paste'});
    toast(`已粘贴实物图给「${target.model}」`);
    pasteTarget=null;
    bumpPhotos();
    renderLineupTab();
    draw();
  };
  const onKey=e=>{
    if($('#modal').hidden||LB_STATE.open||activeTab!=='sprint') return;
    if(e.metaKey||e.ctrlKey||e.altKey) return;
    const t=e.target;
    if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable)) return;
    if(e.key==='ArrowRight'||e.key==='Enter'){ e.preventDefault(); advanceSprint(1); draw(); return; }
    if(e.key==='ArrowLeft'){ e.preventDefault(); advanceSprint(-1); draw(); return; }
  };
  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('paste',onPaste);
    document.addEventListener('keydown',onKey);
  }

  const handleBatch=async files=>{
    if(!files||!files.length) return;
    const res=await luImportPhotoFiles(files,lu,{trimWhite:LU_PHOTO_TRIM_WHITE});
    unmatchedFiles=res.unmatched;
    lastSummary=`本次处理 ${res.total} 张：自动匹配 ${res.matched.length} 款${res.unmatched.length?`，待手动指派 ${res.unmatched.length} 张`:''}`;
    toast(lastSummary);
    bumpPhotos();
    renderLineupTab();
    draw();
  };

  const draw=()=>{
    box.innerHTML='';
    const curMx=luBuildCurrentMatrix(lu).matrix||matrix;
    const stats=luPhotoStats(curMx);
    const {allData, flt}=getBrandFiltered();
    const allPct=allData.totalU>0?Math.round(allData.coveredU/allData.totalU*100):0;
    const hasFolder=typeof WEB!=='undefined'&&WEB&&WEB.fs;
    const canPickDir=typeof window!=='undefined'&&typeof window.showDirectoryPicker==='function';

    const photoDirActs=[];
    if(PHOTO_FS){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:`递归扫描已关联图库「${PHOTO_DIR_NAME}」内所有图片（只读，不修改原文件）`,onclick:async()=>{
          const r=await luSyncPhotosFromFolder({fs:PHOTO_FS,folder:'',sourceRoot:'photoDir',overwrite:true,silent:true});
          lastSummary=`图库「${PHOTO_DIR_NAME}」递归扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增/更新 ${r.added} 款）`;
          toast(lastSummary);
          bumpPhotos();
          renderLineupTab();
          draw();
        }},`📁 ${PHOTO_DIR_NAME||'本地图库'} · 🔄`),
        h('button',{type:'button',class:'btn sm ghost',title:'断开已关联的本地图库文件夹（不删除任何本地文件）',onclick:async()=>{
          await luUnmountPhotoFolder();
          lastSummary='已断开本地图库文件夹关联';
          toast(lastSummary);
          draw();
        }},'断开'));
    }else if(PHOTO_DIR_NEEDS_PERM){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:`恢复对本地图库「${PHOTO_DIR_NAME}」的只读授权并同步`,onclick:async()=>{
          try{
            const r=await luMountPhotoFolder(true);
            lastSummary=`已恢复图库「${r.name}」：扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增 ${r.added} 款）`;
            toast(lastSummary);
            bumpPhotos();
            renderLineupTab();
            draw();
          }catch(e){ if(e&&e.name!=='AbortError') toast('恢复授权失败：'+(e.message||e)); }
        }},`🔓 恢复图库「${PHOTO_DIR_NAME||'本地'}」`),
        h('button',{type:'button',class:'btn sm ghost',title:'取消记住该图库文件夹',onclick:async()=>{ await luUnmountPhotoFolder(); draw(); }},'×'));
    }else if(canPickDir){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:'选择电脑上任意存放产品图的文件夹（只读挂载、不限目录深度、按文件名匹配型号）',onclick:async()=>{
          try{
            const r=await luMountPhotoFolder(false);
            lastSummary=`已关联本地图库「${r.name}」：扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增 ${r.added} 款）`;
            toast(lastSummary);
            bumpPhotos();
            renderLineupTab();
            draw();
          }catch(e){ if(e&&e.name!=='AbortError') toast('关联图库失败：'+(e.message||e)); }
        }},'🔗 关联本地图库'));
    }

    const head=h('div',{class:'lu-cal-hd'},
      h('div',{class:'lu-cal-ht'},
        h('h2',null,'产品实物图库（全局共享 · Web / PNG / PPTX / 报告同步）'),
        h('p',{class:'note'},`本画板 ${stats.boardMatched}/${stats.boardTotal} 款 · 图库累计 ${stats.totalLib} 款（${stats.uniqueSets} 套独立图${stats.aliasCount?` + ${stats.aliasCount} 款同系共享`:''}）· 全库销量覆盖 ${allPct}%`)),
      h('div',{class:'lu-cal-hacts'},
        ...photoDirActs,
        hasFolder?h('button',{type:'button',class:'btn sm',title:`递归扫描 ${LU_PHOTO_FOLDER}/ 及任意层级子文件夹中的图片`,onclick:async()=>{
          const r=await luSyncPhotosFromFolder({overwrite:true});
          lastSummary=`图库递归扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增/更新 ${r.added} 款）`;
          toast(lastSummary);
          bumpPhotos();
          renderLineupTab();
          draw();
        }},'🔄 同步工作文件夹'):null,
        h('button',{type:'button',class:'btn sm primary',onclick:()=>closeModal()},'完成')));

    const tabs=h('div',{class:'lu-ph-tabs',role:'tablist','aria-label':'图库工作模式'},
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='board'),class:'lu-ph-tab'+(activeTab==='board'?' on':''),onclick:()=>{ activeTab='board'; pasteTarget=null; draw(); }},`当前画板 (${stats.boardMatched}/${stats.boardTotal})`),
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='brand'),class:'lu-ph-tab'+(activeTab==='brand'?' on':''),onclick:()=>{ activeTab='brand'; pasteTarget=null; draw(); }},`全库按品牌补齐 (${allPct}%)`),
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='sprint'),class:'lu-ph-tab'+(activeTab==='sprint'?' on':''),onclick:()=>{
        activeTab='sprint';
        pasteTarget=null;
        sprintPinnedModel='';
        sprintView=pickSprintViewFor(flt.items[sprintIdx]||flt.items[0]);
        draw();
      }},`⚡ 连续贴图流水线${flt.items.length?` (${flt.items.length})`:''}`));

    box.append(head, tabs);
    if(lastSummary) box.append(h('div',{class:'lu-ph-banner'},lastSummary));

    // ==================== Tab 1：当前画板 ====================
    if(activeTab==='board'){
      const boardModels=(curMx&&curMx.cards||[]).map(c=>({model:c.repModel,brand:c.brand||''}));
      const dirInp=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true});
      dirInp.setAttribute('webkitdirectory','');
      dirInp.onchange=()=>{ handleBatch(dirInp.files); dirInp.value=''; };

      const filesInp=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true});
      filesInp.onchange=()=>{ handleBatch(filesInp.files); filesInp.value=''; };

      const dropZone=h('div',{class:'lu-ph-drop'},
        h('div',{class:'lu-ph-drop-t'},'拖入整个产品图片包/多层文件夹，或关联本地图库按文件名自动匹配'),
        h('div',{class:'lu-ph-drop-sub'},'默认自动裁切白边并按线框尺寸比例对齐；同型号仅保留「关门图」与「开门图」（_open 识别开门），重导自动覆盖不叠加占缓存'),
        h('div',{class:'lu-ph-drop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>dirInp.click()},'📁 选择图片文件夹'),
          h('button',{type:'button',class:'btn sm',onclick:()=>filesInp.click()},'🖼 批量选择图片'),
          h('button',{
            type:'button',
            class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
            'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
            onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
          },h('i',{class:'lu-tog-st'}),'导入时自动裁白边')));
      dropZone.ondragover=e=>{ e.preventDefault(); dropZone.classList.add('over'); };
      dropZone.ondragleave=()=>dropZone.classList.remove('over');
      dropZone.ondrop=async e=>{
        e.preventDefault(); dropZone.classList.remove('over');
        const files=await luCollectDroppedFiles(e.dataTransfer);
        if(files.length) handleBatch(files);
      };
      box.append(dirInp, filesInp, dropZone);

      if(unmatchedFiles.length){
        const unSec=h('section',{class:'lu-cal-sec'},
          h('h3',null,`待手动指派的 ${unmatchedFiles.length} 张图片（文件名未命中已知型号）`),
          h('div',{class:'lu-ph-unmatched'},...unmatchedFiles.map((uf,idx)=>{
            const sel=h('select',{class:'inp sm'},h('option',{value:''},'选择要绑定的本画板型号…'),
              ...boardModels.map(m=>h('option',{value:m.model},`${m.brand?m.brand+' ':''}${m.model}`)));
            return h('div',{class:'lu-ph-un-row'},
              h('img',{src:uf.dataUrl,alt:uf.file,class:'lu-ph-un-thumb'}),
              h('span',{class:'lu-ph-un-name',title:uf.file},uf.file),
              sel,
              h('button',{type:'button',class:'btn sm primary',onclick:async()=>{
                if(!sel.value){ toast('请先选择一个目标型号'); return; }
                const bm=boardModels.find(x=>x.model===sel.value)||{model:sel.value,brand:''};
                const vInfo=AnyDLineup.detectPhotoView?AnyDLineup.detectPhotoView(uf.file):{viewId:'closed',viewLabel:'关门正面'};
                await luSetModelPhotoView(bm.model,bm.brand,vInfo.viewId,vInfo.viewLabel,uf,{source:'manual'});
                unmatchedFiles.splice(idx,1);
                toast(`已绑定给「${bm.model} · ${vInfo.viewLabel}」`);
                bumpPhotos();
                renderLineupTab();
                draw();
              }},'绑定'));
          })));
        box.append(unSec);
      }

      const missActs=h('div',{class:'lu-ph-miss-acts'},
        h('button',{type:'button',class:'btn sm',onclick:()=>luExportMissingPhotosCsv(lu,curMx)},'⬇ 导出缺图 CSV'),
        h('button',{type:'button',class:'btn sm',onclick:()=>luCopyMissingPhotosJson(lu,curMx)},'📋 复制缺图 JSON（给智小能）'));
      const missSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`当前画板待补图型号（${stats.missingCards.length} 款，按销量排序）`),
          missActs));
      if(!stats.missingCards.length){
        missSec.append(h('div',{class:'lu-ph-empty-ok'},'🎉 当前画板所有主力型号均已配齐产品实物图！'));
      }else{
        const listEl=h('div',{class:'lu-ph-miss-list'});
        stats.missingCards.slice(0,40).forEach(c=>{
          const isPasteOn=pasteTarget&&pasteTarget.model===c.repModel;
          const singleInp=h('input',{type:'file',accept:'image/*',hidden:true});
          singleInp.onchange=async()=>{
            if(!singleInp.files||!singleInp.files[0]) return;
            const comp=await luCompressImageBlob(singleInp.files[0],{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
            await luSetModelPhoto(c.repModel,c.brand,comp,{source:'manual'});
            toast(`已为「${c.repModel}」上传实物图`);
            bumpPhotos();
            renderLineupTab();
            draw();
          };
          listEl.append(h('div',{class:'lu-ph-miss-row'+(isPasteOn?' armed':'')},
            singleInp,
            h('span',{class:'lu-ph-m-brand'},c.brand||'—'),
            h('b',{class:'lu-ph-m-model'},c.repModel),
            h('span',{class:'lu-ph-m-u'},`${nf0.format(Math.round(c.u||0))} 台`),
            h('span',{class:'sp'}),
            h('a',{class:'btn sm ghost',href:luSearchPhotoUrl(c.brand,c.repModel),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
            h('button',{type:'button',class:'btn sm',onclick:()=>singleInp.click()},'选图'),
            h('button',{type:'button',class:'btn sm'+(isPasteOn?' primary':' ghost'),title:'点一下锁定该型号，然后按 ⌘/Ctrl+V 直接粘贴已复制的图片',onclick:()=>{
              pasteTarget=isPasteOn?null:{model:c.repModel,brand:c.brand||''};
              draw();
              if(pasteTarget) toast(`已锁定「${c.repModel}」，现在按 ⌘/Ctrl+V 粘贴图片即可`);
            }},isPasteOn?'等待 Ctrl+V…':'粘贴')));
        });
        if(stats.missingCards.length>40){
          listEl.append(h('div',{class:'lu-ph-more-note'},`还有 ${stats.missingCards.length-40} 款未展开，可点右上角「导出缺图 CSV」查看全量`));
        }
        missSec.append(listEl);
      }
      box.append(missSec);

      const entries=showAllLib
        ? Object.values(MODEL_PHOTOS).filter(v=>v&&!v.aliasOf&&v.dataUrl)
        : (curMx&&curMx.cards||[]).filter(c=>c.image).map(c=>({model:c.repModel,brand:c.brand||'',dataUrl:c.image}));
      if(stats.totalLib>0){
        const galSec=h('section',{class:'lu-cal-sec'},
          h('div',{class:'lu-ph-sec-hd'},
            h('h3',null,showAllLib?`本机全部独立图集（${stats.uniqueSets} 套，覆盖 ${stats.totalLib} 款型号）`:`本画板已配图（${entries.length} 款）`),
            h('div',{class:'lu-ph-miss-acts'},
              h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ showAllLib=!showAllLib; draw(); }},showAllLib?'仅看本画板':`查看全部图库 (${stats.uniqueSets})`),
              h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
                if(typeof confirm==='function'&&!confirm(`确定清空本机全部 ${stats.totalLib} 款型号实物图（含全部视角）吗？`)) return;
                await luClearAllModelPhotos();
                toast('已清空本机型号实物图库');
                bumpPhotos();
                renderLineupTab();
                draw();
              }},'清空图库'))));
        const grid=h('div',{class:'lu-ph-grid'},...entries.map(it=>{
          const alCnt=luGetPhotoAliasesOf(it.model).length;
          return h('div',{class:'lu-ph-tile'},
            h('button',{type:'button',class:'lu-ph-tile-open',title:'点击查看大图、切换关门/开门或共享给同系型号',onclick:()=>openModelPhotoLightbox({model:it.model,brand:it.brand||'',fallbackUrl:it.dataUrl,onChanged:()=>{ bumpPhotos(); draw(); }})},
              h('img',{src:it.dataUrl,alt:it.model}),
              alCnt?h('span',{class:'lu-ph-alias-tag',title:`已同系共享给 ${alCnt} 款型号`},`+${alCnt}共享`):null),
            h('div',{class:'lu-ph-tile-m',title:`${it.brand} ${it.model}`},it.model),
            h('button',{type:'button',class:'lu-ph-tile-del',title:'删除此型号全部图',onclick:async()=>{
              await luDeleteModelPhoto(it.model);
              bumpPhotos();
              renderLineupTab();
              draw();
            }},'×'));
        }));
        galSec.append(grid);
        box.append(galSec);
      }
      return;
    }

    // ==================== Tab 2：全库按品牌补齐 ====================
    if(activeTab==='brand'){
      if(!allData.models.length){
        box.append(h('div',{class:'lu-ph-empty-ok'},'当前未加载含销量的型号数据，请先导入 GfK 原表。'));
        return;
      }
      // 集团进度卡矩阵（前 12 大集团）
      const topGroups=allData.groupStats.slice(0,12);
      const gSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`各集团主力图库进度（${allData.periodLabel||'近12月'} · 全库 ${allData.models.length} 款 · 点击集团卡片筛选）`),
          fltGroup!=='ALL'?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ fltGroup='ALL'; fltBrand='ALL'; draw(); }},'显示全部集团'):null),
        h('div',{class:'lu-ph-ggrid'},...topGroups.map(g=>{
          const pct=Math.round((g.pctU||0)*100);
          const on=fltGroup===g.group;
          return h('button',{
            type:'button',
            class:'lu-ph-gcard'+(on?' on':''),
            onclick:()=>{ fltGroup=on?'ALL':g.group; fltBrand='ALL'; pasteTarget=null; draw(); },
          },
            h('div',{class:'lu-ph-gc-top'},
              h('b',{title:g.group},g.group),
              h('span',{class:'lu-ph-gc-pct'+(pct>=80?' ok':'')},`${pct}%`)),
            h('div',{class:'lu-ph-gbar'},h('i',{class:'lu-ph-gbar-fill',style:`width:${Math.min(100,pct)}%`})),
            h('div',{class:'lu-ph-gc-meta'},`${g.coveredCount}/${g.modelCount} 款${g.openCount?` · 开门 ${g.openCount}`:''}`));
        })));
      box.append(gSec);

      // 筛选与导出工具栏
      const countries=DS&&DS.cols&&DS.cols.COUNTRY?DS.cols.COUNTRY.labels.filter(x=>x&&x!==EMPTY):[];
      const mktSel=countries.length>1?h('select',{class:'inp sm',onchange:e=>{ fltMarket=e.target.value; fltGroup='ALL'; fltBrand='ALL'; draw(); }},
        h('option',{value:'ALL',selected:fltMarket==='ALL'},'全部国家'),
        ...countries.map(c=>h('option',{value:c,selected:fltMarket===c},c))):null;
      const brandOpts=allData.brandStats.filter(b=>fltGroup==='ALL'||b.group===fltGroup);
      const brandSel=h('select',{class:'inp sm',onchange:e=>{ fltBrand=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'ALL',selected:fltBrand==='ALL'},`全部品牌 (${brandOpts.length})`),
        ...brandOpts.slice(0,80).map(b=>h('option',{value:b.brand,selected:fltBrand===b.brand},`${b.brand} (${Math.round(b.pctU*100)}% · ${b.coveredCount}/${b.modelCount})`)));
      const scopeSel=h('select',{class:'inp sm',onchange:e=>{ fltScope=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'cov80',selected:fltScope==='cov80'},'销量前 80%（帕累托主力）'),
        h('option',{value:'cov90',selected:fltScope==='cov90'},'销量前 90%（深度覆盖）'),
        h('option',{value:'top20',selected:fltScope==='top20'},'每品牌 Top 20'),
        h('option',{value:'top50',selected:fltScope==='top50'},'每品牌 Top 50'));
      const needSel=h('select',{class:'inp sm',onchange:e=>{ fltNeed=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'closed',selected:fltNeed==='closed'},'缺关门封面图'),
        h('option',{value:'open',selected:fltNeed==='open'},'缺开门内部图'),
        h('option',{value:'any',selected:fltNeed==='any'},'缺关门或开门图'));

      const bBar=h('div',{class:'lu-ph-bbar'},
        mktSel, brandSel, scopeSel, needSel,
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'btn sm',onclick:()=>luExportBrandMissingCsv(flt.items,scopeTag())},'⬇ 导出 CSV'),
        h('button',{type:'button',class:'btn sm',onclick:()=>luCopyBrandMissingJson(flt.items,scopeTag())},'📋 复制 JSON'),
        h('button',{type:'button',class:'btn sm primary',disabled:!flt.items.length,onclick:()=>{
          activeTab='sprint';
          sprintIdx=0;
          sprintDone=0;
          sprintPinnedModel='';
          sprintMode=fltNeed==='open'?'open':(fltNeed==='any'?'both':'closed');
          sprintView=pickSprintViewFor(flt.items[0]);
          draw();
        }},`⚡ 连续贴图 (${flt.items.length})`));
      box.append(bBar);

      // 目标池覆盖摘要 + 搜索过滤
      const qLower=brandQuery.trim().toLowerCase();
      const shown=qLower?flt.items.filter(m=>`${m.brand} ${m.model} ${m.seg}`.toLowerCase().includes(qLower)):flt.items;
      const targetCovPct=allData.totalU>0?Math.round(flt.targetU/allData.totalU*100):0;
      const donePct=flt.targetU>0?Math.round(flt.coveredU/flt.targetU*100):0;
      const searchInp=h('input',{class:'inp sm lu-ph-bq',value:brandQuery,placeholder:'过滤型号 / 分类…',oninput:e=>{ brandQuery=e.target.value; draw(); }});

      const listSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`目标池 ${flt.targetCount} 款（占全库 ${targetCovPct}% 销量）· 已达标 ${flt.coveredCount} 款（${donePct}%）· 待补 ${flt.items.length} 款`),
          searchInp));
      if(!shown.length){
        listSec.append(h('div',{class:'lu-ph-empty-ok'},flt.items.length?'未匹配到过滤词对应的待补图型号':'🎉 当前筛选范围的目标池已全部达标！可切换至「缺开门内部图」继续补第二视角或放宽至「销量前 90%」。'));
      }else{
        const listEl=h('div',{class:'lu-ph-miss-list tall'});
        const brandPhotoCache=new Map();
        const getBP=(b,m)=>{
          const k=String(b||'').toLowerCase();
          if(!brandPhotoCache.has(k)) brandPhotoCache.set(k,sameBrandPhotos(b,''));
          return brandPhotoCache.get(k);
        };
        shown.slice(0,60).forEach(m=>{
          const targetVid=fltNeed==='open'||m.hasClosed?'open':'closed';
          const isPasteOn=pasteTarget&&pasteTarget.model===m.model;
          const singleInp=h('input',{type:'file',accept:'image/*',hidden:true});
          singleInp.onchange=async()=>{
            if(!singleInp.files||!singleInp.files[0]) return;
            const comp=await luCompressImageBlob(singleInp.files[0],{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
            await luSetModelPhotoView(m.model,m.brand,targetVid,luPhotoViewLabel(targetVid),comp,{asCover:targetVid==='closed',source:'manual'});
            toast(`已为「${m.model}」上传${luPhotoViewLabel(targetVid)}`);
            bumpPhotos();
            renderLineupTab();
            draw();
          };
          const bp=!m.hasClosed?getBP(m.brand,m.model):[];
          const shareSel=bp.length?h('select',{
            class:'inp sm lu-ph-share-sel',
            title:'同外观型号直接复用同品牌已有图集（0 冗余）',
            onchange:async e=>{
              const tm=e.target.value;
              if(!tm) return;
              await luBindPhotoAlias(m.model,m.brand,tm);
              toast(`已将「${tm}」共享给「${m.model}」`);
              bumpPhotos();
              renderLineupTab();
              draw();
            },
          },h('option',{value:''},'共享同系 ▾'),...bp.slice(0,30).map(p=>h('option',{value:p.model},`${p.model}${p.views>1?` (${p.views}图)`:''}`))):null;

          listEl.append(h('div',{class:'lu-ph-miss-row'+(isPasteOn?' armed':'')},
            singleInp,
            h('span',{class:'lu-ph-m-brand'},m.brand||'—'),
            h('b',{class:'lu-ph-m-model'},m.model),
            h('span',{class:'lu-ph-m-pill'+(m.hasClosed?' open':'')},m.hasClosed?'缺开门':'缺关门'),
            h('span',{class:'lu-ph-m-u'},`${nf0.format(m.u)} 台${m.asp?` · €${m.asp}`:''}`),
            h('span',{class:'sp'}),
            shareSel,
            h('a',{class:'btn sm ghost',href:targetVid==='open'?m.searchOpenUrl:m.searchClosedUrl,target:'_blank',rel:'noopener noreferrer'},targetVid==='open'?'搜开门 ↗':'搜图 ↗'),
            h('button',{type:'button',class:'btn sm',onclick:()=>singleInp.click()},'选图'),
            h('button',{type:'button',class:'btn sm'+(isPasteOn?' primary':' ghost'),onclick:()=>{
              pasteTarget=isPasteOn?null:{model:m.model,brand:m.brand,viewId:targetVid};
              draw();
              if(pasteTarget) toast(`已锁定「${m.model} · ${luPhotoViewLabel(targetVid)}」，按 ⌘/Ctrl+V 贴图`);
            }},isPasteOn?'等待 Ctrl+V…':'粘贴')));
        });
        if(shown.length>60){
          listEl.append(h('div',{class:'lu-ph-more-note'},`仅预览前 60 款（共 ${shown.length} 款），可点「⚡ 连续贴图」逐款补齐或「⬇ 导出 CSV」交付外包`));
        }
        listSec.append(listEl);
      }
      box.append(listSec);
      return;
    }

    // ==================== Tab 3：⚡ 连续贴图流水线 ====================
    const {cur}=resolveSprintCur();
    const spHead=h('div',{class:'lu-ph-sp-bar'},
      h('div',{class:'lu-ph-sp-meta'},
        h('b',null,`${fltGroup==='ALL'?'全库':fltGroup}${fltBrand==='ALL'?'':' · '+fltBrand}`),
        h('span',{class:'note'},`本轮已贴 ${sprintDone} 张 · 队列待补 ${flt.items.length} 款`)),
      h('div',{class:'lu-ph-sp-ctrls'},
        h('select',{class:'inp sm',title:'连续贴图流转方式',onchange:e=>{
          sprintMode=e.target.value;
          sprintPinnedModel='';
          sprintView=pickSprintViewFor(cur);
          draw();
        }},
          h('option',{value:'closed',selected:sprintMode==='closed'},'仅补关门图（贴完自动下一款）'),
          h('option',{value:'both',selected:sprintMode==='both'},'关门 + 开门双图（贴完关门自动切开门）'),
          h('option',{value:'open',selected:sprintMode==='open'},'仅补开门图（贴完自动下一款）')),
        h('button',{
          type:'button',
          class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
          'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
          onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
        },h('i',{class:'lu-tog-st'}),'自动裁白边'),
        h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ activeTab='brand'; draw(); }},'调整筛选范围')));
    box.append(spHead);

    if(!cur){
      box.append(h('div',{class:'lu-ph-sp-done'},
        h('div',{class:'lu-ph-sp-done-t'},'🎉 当前筛选队列已全部补齐！'),
        h('p',{class:'note'},`本轮共粘贴 ${sprintDone} 张产品图，均已同步到全部对阵、大盘、报告与导出。`),
        h('button',{type:'button',class:'btn primary',onclick:()=>{ activeTab='brand'; draw(); }},'返回「全库按品牌补齐」切换其他品牌')));
      return;
    }

    const entry=luGetModelPhotoEntry(cur.model);
    const hasClosed=!!(entry&&entry.dataUrl);
    const hasOpen=!!(entry&&entry.views.some(v=>v.id==='open'));
    const curSeq=++sprintLoadSeq;

    const makeSlot=(vid,title,hintUrl,hasPic)=>{
      const armed=sprintView===vid;
      const inp=h('input',{type:'file',accept:'image/*',hidden:true});
      inp.onchange=()=>{ if(inp.files&&inp.files[0]) applySprintBlob(inp.files[0],vid); inp.value=''; };
      const prevEl=hasPic
        ? h('img',{class:'lu-ph-sp-img',alt:`${cur.model} ${title}`,src:vid==='closed'&&entry?entry.dataUrl:''})
        : h('div',{class:'lu-ph-sp-empty'},armed?'👉 当前就绪：直接按 ⌘/Ctrl+V 粘贴图片，或拖入文件':'点此切换至此槽位，再按 ⌘/Ctrl+V 粘贴');
      if(hasPic&&vid!=='closed'){
        luGetPhotoViewUrl(cur.model,vid).then(url=>{
          if(curSeq===sprintLoadSeq&&url) prevEl.src=url;
        }).catch(()=>{});
      }
      const slot=h('div',{class:'lu-ph-sp-slot'+(armed?' armed':'')+(hasPic?' filled':''),onclick:e=>{
        if(e.target.closest('button,a,input')) return;
        sprintView=vid;
        draw();
      }},
        inp,
        h('div',{class:'lu-ph-sp-shd'},
          h('b',null,title),
          h('span',{class:'lu-ph-sp-st'+(hasPic?' ok':(armed?' armed':''))},hasPic?'✓ 已配图':(armed?'等待 Ctrl+V':'未配图'))),
        h('div',{class:'lu-ph-sp-body'},prevEl),
        h('div',{class:'lu-ph-sp-sft'},
          h('a',{class:'btn sm ghost',href:hintUrl,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
          h('button',{type:'button',class:'btn sm',onclick:()=>inp.click()},hasPic?'替换图片':'选择图片…')));
      slot.ondragover=e=>{ e.preventDefault(); slot.classList.add('over'); };
      slot.ondragleave=()=>slot.classList.remove('over');
      slot.ondrop=e=>{
        e.preventDefault(); slot.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f) applySprintBlob(f,vid);
      };
      return slot;
    };

    const bp=sameBrandPhotos(cur.brand,cur.model);
    let shareRow=null;
    if(!hasClosed&&bp.length){
      const shSel=h('select',{class:'inp sm'},...bp.slice(0,40).map(p=>h('option',{value:p.model},`${p.model}${p.views>1?` (${p.views} 视角)`:''}`)));
      shareRow=h('div',{class:'lu-ph-sp-share'},
        h('span',{class:'note'},'同外观型号可免找图直接复用同品牌图集：'),
        shSel,
        h('button',{type:'button',class:'btn sm',onclick:async()=>{
          if(!shSel.value) return;
          await luBindPhotoAlias(cur.model,cur.brand,shSel.value);
          sprintDone++;
          sprintPinnedModel='';
          bumpPhotos();
          renderLineupTab();
          const nextFlt=getBrandFiltered().flt;
          sprintIdx=Math.max(0,Math.min(nextFlt.items.length-1,sprintIdx));
          sprintView=pickSprintViewFor(nextFlt.items[sprintIdx]||null);
          toast(`已将「${shSel.value}」共享给「${cur.model}」→ 下一款`);
          draw();
        }},'🔗 共享并下一款'));
    }

    const spCard=h('div',{class:'lu-ph-sprint'},
      h('div',{class:'lu-ph-sp-cardhd'},
        h('div',{class:'lu-ph-sp-id'},
          h('span',{class:'lu-ph-sp-idx'},`第 ${Math.min(sprintIdx+1,Math.max(1,flt.items.length))} / ${Math.max(1,flt.items.length)} 款`),
          h('strong',null,`${cur.brand?cur.brand+' ':''}${cur.model}`),
          h('span',{class:'note'},`${cur.seg||'未分类'} · ${cur.asp!=null?fmt(cur.asp,'eur0'):'—'} · ${nf0.format(cur.u)} 台`)),
        h('div',{class:'lu-ph-sp-nav'},
          h('button',{type:'button',class:'btn sm ghost',disabled:sprintIdx<=0,onclick:()=>{ advanceSprint(-1); draw(); }},'← 上一款'),
          h('button',{type:'button',class:'btn sm',disabled:flt.items.length<=1,onclick:()=>{ advanceSprint(1); draw(); }},'跳过 / 下一款 →'))),
      h('div',{class:'lu-ph-sp-slots'},
        makeSlot('closed','关门正面（卡片默认封面）',cur.searchClosedUrl,hasClosed),
        makeSlot('open','开门内部（放大看图第二视角）',cur.searchOpenUrl,hasOpen)),
      shareRow,
      h('div',{class:'lu-ph-sp-tip'},'操作提示：浏览器右键「复制图像」后切回这里按 ⌘/Ctrl+V 即可秒存并自动跳下一个槽位/型号；键盘 ← / → 或 Enter 快速切换。'));
    box.append(spCard);
  };

  MODAL_ON_CLOSE=()=>{
    if(typeof document!=='undefined'&&document.removeEventListener){
      document.removeEventListener('paste',onPaste);
      document.removeEventListener('keydown',onKey);
    }
    const s=$('#modal .modal-box');
    if(s) s.classList.remove('lu-photo-sheet');
  };
  draw();
  $('#modal').hidden=false;
}
/* ===== END 08b-photo-ui.js ===== */
