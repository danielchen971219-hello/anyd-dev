/* ===== BEGIN 08e-lineup-export-bridge.js ===== */
/* AnyD 应用模块 · 08e-lineup-export-bridge.js — PPTX/PNG/Excel/报告导出与智小能对阵指令 */
/* ---------- 导出 PPTX / 高清 PNG / 剪贴板 / Excel ---------- */
async function exportLineupPptx(lu,matrix,includePk,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.buildLineupPptxBlob){ toast('PPTX 导出模块未加载'); return null; }
  const title=lu.title.trim()||luDefaultTitle(lu);
  const pkTable=includePk?AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,orderIds:LINEUP_PK_ORDER,diffOnly:LINEUP_PK_DIFF,maxCards:6}):null;
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const res=AnyDPPT.buildLineupPptxBlob(matrix,{
    title, period:luPeriodText(lu), market:luMarketText(lu), scope:luScopeText(lu), version:AnyDVersion.app, pkTable,
    cardPrefs:prefs, emptyRowsMode:em, bandInfo:luBandInfo(lu),
  });
  return exportOut('report',`${title}.pptx`,res.blob,'产品对阵');
}

/* 零依赖 2x Canvas 渲染高清对阵图（与 PPT 分页规划与 Web 语义色完全一致，支持实物图与线框图混排） */
async function renderLineupPngBlob(lu,matrix,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides) return null;
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em,bandInfo:luBandInfo(lu)});
  if(!plan.pages.length) return null;

  const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
  const allowPhoto=vm==='photo_wf'||vm==='photo';
  const allowWf=vm==='photo_wf'||vm==='wf';
  const imgMap=new Map();
  if(allowPhoto&&typeof Image!=='undefined'){
    const urls=[...new Set((matrix&&matrix.cards||[]).map(c=>c.image).filter(Boolean))];
    await Promise.all(urls.map(u=>new Promise(res=>{
      const im=new Image();
      im.onload=()=>{ imgMap.set(u,im); res(); };
      im.onerror=()=>res();
      im.src=u;
    })));
  }

  const slideWIn=plan.slideWIn||13.3333;
  const slideHIn=plan.slideHIn||7.5;
  const maxDimIn=Math.max(slideWIn,slideHIn*plan.pages.length);
  const pxPerIn=Math.min(100,Math.max(40,Math.floor(2400/Math.max(13.3333,maxDimIn))));
  const scale=maxDimIn*pxPerIn>2400?1.5:2;
  const slideW=Math.round(slideWIn*pxPerIn);
  const slideH=Math.round(slideHIn*pxPerIn);
  const gapSlides=24;
  const totalH=plan.pages.length*slideH+(plan.pages.length-1)*gapSlides;

  const canvas=document.createElement('canvas');
  canvas.width=slideW*scale;
  canvas.height=totalH*scale;
  const ctx=canvas.getContext('2d');
  if(!ctx) return null;
  ctx.scale(scale,scale);
  ctx.fillStyle='#e2e8f0';
  ctx.fillRect(0,0,slideW,totalH);

  const ff='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const rrect=(x,y,w,h,r)=>{
    const rad=Math.min(r,w/2,h/2);
    ctx.beginPath();
    ctx.moveTo(x+rad,y);ctx.arcTo(x+w,y,x+w,y+h,rad);ctx.arcTo(x+w,y+h,x,y+h,rad);ctx.arcTo(x,y+h,x,y,rad);ctx.arcTo(x,y,x+w,y,rad);ctx.closePath();
  };
  const clipText=(txt,maxW,font)=>{
    ctx.font=font;
    const s=String(txt||'');
    if(ctx.measureText(s).width<=maxW) return s;
    let lo=0,hi=s.length;
    while(lo<hi){ const mid=(lo+hi+1)>>1; if(ctx.measureText(s.slice(0,mid)+'…').width<=maxW) lo=mid; else hi=mid-1; }
    return s.slice(0,Math.max(1,lo))+'…';
  };
  const drawWf=(spec,bx,by,bw,bh,trueScale)=>{
    if(!spec||bw<4||bh<8) return;
    const {isBi,ox,oy,ow,oh,topH,fx,fy,fw,fh,floorY}=AnyDLineup.computeWireframeBox(spec,bx,by,bw,bh,!!trueScale);
    const slim=ow<24;
    ctx.save();
    if(trueScale){
      const flW=Math.min(bw,Math.max(ow+4,bw*0.86));
      const flX=bx+(bw-flW)/2;
      ctx.beginPath();
      ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=1;
      ctx.moveTo(flX,floorY); ctx.lineTo(flX+flW,floorY); ctx.stroke();
    }
    if(isBi){
      ctx.fillStyle='#e2e8f0'; ctx.strokeStyle='#94a3b8'; ctx.lineWidth=slim?0.8:1.1;
      rrect(ox,oy,ow,oh,3); ctx.fill(); ctx.stroke();
      const tH=Math.max(2.5,topH||oh*0.085);
      ctx.fillStyle='#cbd5e1'; rrect(ox+0.8,oy+0.8,Math.max(4,ow-1.6),tH,1.5); ctx.fill();
    }
    ctx.fillStyle='#ffffff';
    ctx.strokeStyle='#1e293b';
    ctx.lineWidth=slim?1.1:1.5;
    rrect(fx,fy,fw,fh,2.2); ctx.fill(); ctx.stroke();
    (spec.lines||[]).forEach(l=>{
      ctx.beginPath();
      ctx.lineWidth=(slim?1.0:1.4)*(l.w||1);
      ctx.moveTo(fx+l.x1*fw,fy+l.y1*fh);
      ctx.lineTo(fx+l.x2*fw,fy+l.y2*fh);
      ctx.stroke();
    });
    (spec.rects||[]).forEach(r=>{
      ctx.save();
      ctx.fillStyle='#f8fafc';
      ctx.strokeStyle='#475569';
      ctx.lineWidth=slim?0.7:0.9;
      if(r.dashed) ctx.setLineDash([2,2]);
      ctx.fillRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.strokeRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.restore();
    });
    ctx.restore();
  };

  const metaTop=[luPeriodText(lu),luMarketText(lu)].filter(Boolean).join(' · ')||'GfK 零售监测';
  const metaSub=`${matrix.cols.length} 列 · ${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`;
  const scopeNote=`口径：${luScopeText(lu)}`;

  plan.pages.forEach((pg,si)=>{
    const oy=si*(slideH+gapSlides);
    const px=v=>v*pxPerIn;
    const py=v=>oy+v*pxPerIn;
    const pgSc=pg.canvasScale!=null&&pg.canvasScale>0?pg.canvasScale:1;
    const fSc=(pxPerIn/100)*pgSc;
    const pgSlideHIn=pg.slideHIn||slideHIn;
    const totalW=pg.totalW||12.85;
    const rightX=pg.leftX+totalW;
    const titleY=pg.titleY!=null?pg.titleY:0.11;
    const titleH=pg.titleH!=null?pg.titleH:0.46;
    const titleFsPx=Math.max(6,Math.round((pg.titleFs||15.5)*1.29*(pxPerIn/100)));
    const topRuleY=pg.topRuleY!=null?pg.topRuleY:0.60;
    const footY=pg.footY!=null?pg.footY:7.14;
    const pad=pg.pad!=null?pg.pad:0.032;
    const gapX=pg.gapX!=null?pg.gapX:0.032;
    const gapY=pg.gapY!=null?pg.gapY:0.028;
    const density=pg.density||'normal';
    const rowHs=pg.rowHs&&pg.rowHs.length===pg.rows.length?pg.rowHs:pg.rows.map(()=>pg.rowH);
    const rowYs=pg.rowYs&&pg.rowYs.length===pg.rows.length?pg.rowYs:pg.rows.map((_,i)=>pg.bodyTop+i*pg.rowH);

    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,oy,slideW,slideH);

    // 标题栏（随版面密度与画布比例自适应）
    const pageTitle=plan.pages.length>1?`${titleBase}（${si+1}/${plan.pages.length}）`:titleBase;
    ctx.fillStyle='#1d1d1f';
    ctx.font=`700 ${titleFsPx}px ${ff}`;
    ctx.textAlign='left'; ctx.textBaseline='middle';
    ctx.fillText(clipText(pageTitle,px(totalW*0.64),ctx.font),px(pg.leftX),py(titleY+titleH/2));
    ctx.textAlign='right';
    ctx.fillStyle='#334155'; ctx.font=`600 ${Math.max(5,(density==='ultra'?9.5:density==='dense'?10.5:11.5)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(metaTop,px(rightX),py(titleY+titleH*0.32));
    ctx.fillStyle='#64748b'; ctx.font=`500 ${Math.max(4.5,(density==='ultra'?8.5:density==='dense'?9.2:10)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(metaSub,px(rightX),py(titleY+titleH*0.74));
    ctx.fillStyle='#015aaa';
    ctx.fillRect(px(pg.leftX),py(topRuleY),px(totalW),Math.max(1,2*fSc));

    // 左上角
    ctx.fillStyle='#f1f5f9'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
    ctx.fillRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.strokeRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 ${pg.yColW<0.80?9.2:11}px ${ff}`;
    const cornerH=pg.superH+pg.colHeadH;
    const showCornerSub=cornerH>=0.42;
    ctx.fillText(clipText(plan.rowAxisLabel||'价格档',px(pg.yColW-0.06),ctx.font),px(pg.leftX+pg.yColW/2),py(pg.gridTop+cornerH/2-(showCornerSub?0.07:0)));
    if(showCornerSub){
      ctx.fillStyle='#64748b'; ctx.font=`500 ${pg.yColW<0.80?7.2:9}px ${ff}`;
      ctx.fillText(clipText(AnyDLineup.bandInfoSubtitle(plan.bandInfo,plan.rowAxis),px(pg.yColW-0.06),ctx.font),px(pg.leftX+pg.yColW/2),py(pg.gridTop+cornerH/2+0.08));
    }

    // 双层一级表头（FS/BI 蓝紫；3D 多分组采用柔和四色交替 + 分组占比）
    const sgPal=[['#e9f1fb','#015aaa'],['#e6f4f1','#0f766e'],['#efebf9','#4f4698'],['#fef3c7','#b45309']];
    if(pg.hasSuper){
      let cur=0;
      const sgFs=density==='ultra'?9.5:density==='dense'?10.5:11.5;
      pg.sgs.forEach((g,gi)=>{
        let sw=0; for(let k=0;k<g.span;k++) sw+=pg.colWs[cur+k]||0;
        const gx=pg.colXs[cur];
        const [bg,fg]=g.label==='自由式'?['#e9f1fb','#015aaa']:g.label==='嵌入式'?['#efebf9','#4f4698']:plan.subColAxis?sgPal[(g.toneIdx!=null?g.toneIdx:gi)%4]:['#f1f5f9','#334155'];
        const sgTxt=(plan.subColAxis&&g.shareU>0.004&&sw>=1.45)?`${g.label||'其他'} · ${(g.shareU*100).toFixed(0)}%`:(g.label||'其他');
        ctx.fillStyle=bg;
        ctx.fillRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.strokeRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.fillStyle=fg;
        ctx.font=`700 ${sgFs}px ${ff}`; ctx.textAlign='center';
        ctx.fillText(clipText(sgTxt,px(sw-0.08),ctx.font),px(gx+sw/2),py(pg.gridTop+pg.superH/2));
        cur+=g.span;
      });
    }

    // 列标题 + 覆盖率进度条（明确标清占盘/占选份额与覆盖率，窄列自动简写）
    pg.cols.forEach((c,ci)=>{
      const cx=pg.colXs[ci], cw=pg.colWs[ci], cy=pg.gridTop+pg.superH;
      const cov=Math.max(0,Math.min(100,(c.coverageU||0)*100));
      const lblFs=cw<0.85?8.8:cw<1.10?9.8:11.5;
      const statFs=cw<0.85?7.0:cw<1.10?8.0:9.5;
      const covTxt=AnyDLineup.formatColStatLabel(c,matrix,{mode:'export',colWidthIn:cw});
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
      ctx.fillRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.strokeRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 ${lblFs}px ${ff}`;
      ctx.fillText(clipText(c.label,px(cw-0.06),ctx.font),px(cx+cw/2),py(cy+pg.colHeadH*0.30));
      ctx.fillStyle='#64748b'; ctx.font=`500 ${statFs}px ${ff}`;
      ctx.fillText(clipText(covTxt,px(cw-0.05),ctx.font),px(cx+cw/2),py(cy+pg.colHeadH*0.64));
      const bp=Math.min(0.14,cw*0.11), bw=Math.max(0.18,cw-bp*2);
      const barOff=pg.colHeadH<0.36?0.052:0.08;
      const barPxH=pg.colHeadH<0.36?2.6:3.5;
      ctx.fillStyle='#e2e8f0'; rrect(px(cx+bp),py(cy+pg.colHeadH-barOff),px(bw),barPxH,2); ctx.fill();
      if(cov>0.5){ ctx.fillStyle='#015aaa'; rrect(px(cx+bp),py(cy+pg.colHeadH-barOff),px(Math.max(0.03,bw*cov/100)),barPxH,2); ctx.fill(); }
    });

    // 行与卡片（使用弹性行高 rowHs / rowYs + 同行双指标合并渲染）
    pg.rows.forEach((row,ri)=>{
      const ry=rowYs[ri], rhCur=rowHs[ri];
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.7;
      ctx.fillRect(px(pg.leftX),py(ry),px(pg.yColW),px(rhCur));
      ctx.strokeRect(px(pg.leftX),py(ry),px(pg.yColW),px(rhCur));
      const rh=AnyDLineup.buildRowHeaderLines(row,plan,plan.bandInfo);
      const maxInfo=rhCur>=0.72?3:rhCur>=0.52?2:rhCur>=0.36?1:0;
      const rhLines=rh.lines.slice(0,maxInfo);
      const hasInfo=rhLines.length>0||(rh.showBar&&rhCur>=0.40);
      ctx.textAlign='center'; ctx.textBaseline='middle';
      const cxY=px(pg.leftX+pg.yColW/2);
      const bLblFs=rhCur<0.34?8.0:rhCur<0.52?9.0:pg.yColW<0.80?9.4:10.5;
      const bSubFs=rhCur<0.46?6.6:rhCur<0.58?7.4:8.4;
      if(hasInfo){
        const stepIn=rhLines.length>=3?Math.min(0.135,(rhCur-0.16)/3.6):Math.min(0.145,(rhCur-0.14)/Math.max(1.5,rhLines.length+0.8));
        const topOff=rhCur<0.44?0.10:(rhLines.length>=3?0.12:(rhLines.length===2?0.15:0.18));
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 ${bLblFs}px ${ff}`;
        ctx.fillText(clipText(row.band.label,px(pg.yColW-0.06),ctx.font),cxY,py(ry+topOff));
        rhLines.forEach((ln,li)=>{
          ctx.fillStyle='#'+(ln.colorHex||'64748b');
          ctx.font=`${ln.bold?'700':'500'} ${bSubFs}px ${ff}`;
          ctx.fillText(clipText(ln.text,px(pg.yColW-0.06),ctx.font),cxY,py(ry+topOff+(li+1)*stepIn));
        });
        if(rh.showBar&&rhCur>=0.40){
          const bp=Math.min(0.06,pg.yColW*0.08), bw=Math.max(0.18,pg.yColW-bp*2), by=ry+rhCur-(rhCur<0.48?0.055:0.078);
          const rel=rh.barRel||0;
          const bPxH=rhCur<0.48?2.6:3.5;
          ctx.fillStyle='#e2e8f0'; rrect(px(pg.leftX+bp),py(by),px(bw),bPxH,2); ctx.fill();
          if(rel>0.01){
            const mw=Math.max(0.03,bw*rel);
            ctx.fillStyle=rh.isKey?'#60a5fa':'#93c5fd'; rrect(px(pg.leftX+bp),py(by),px(mw),bPxH,2); ctx.fill();
            if(plan.focusLabel&&rh.barFocusRatio>0.01){
              const fw=Math.max(0.02,mw*Math.max(0,Math.min(1,rh.barFocusRatio)));
              ctx.fillStyle='#015aaa'; rrect(px(pg.leftX+bp),py(by),px(fw),bPxH,2); ctx.fill();
            }
          }
        }
      }else{
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 ${bLblFs}px ${ff}`;
        ctx.fillText(clipText(row.band.label,px(pg.yColW-0.06),ctx.font),cxY,py(ry+rhCur/2));
      }

      pg.cols.forEach((c,ci)=>{
        const cx=pg.colXs[ci], cw=pg.colWs[ci];
        const cp=pg.cellPlans[ri][ci];
        const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
        ctx.fillStyle=oppOn?'#fffbeb':(ri%2===1?'#f8fafc':'#ffffff');
        ctx.strokeStyle='#e2e8f0'; ctx.lineWidth=0.6;
        ctx.fillRect(px(cx),py(ry),px(cw),px(rhCur));
        ctx.strokeRect(px(cx),py(ry),px(cw),px(rhCur));
        if(oppOn){
          ctx.textAlign='center';
          if(rhCur<0.34){
            ctx.fillStyle='#b45309'; ctx.font=`700 8px ${ff}`;
            ctx.fillText(clipText(`机会 ${AnyDLineup.formatUnitsShort(cp.mktU)}`,px(cw-0.06),ctx.font),px(cx+cw/2),py(ry+rhCur/2));
          }else{
            ctx.fillStyle='#b45309'; ctx.font=`700 9px ${ff}`;
            ctx.fillText('机会带',px(cx+cw/2),py(ry+rhCur/2-0.065));
            ctx.fillStyle='#92400e'; ctx.font=`500 8.5px ${ff}`;
            ctx.fillText(`大盘 ${AnyDLineup.formatUnitsShort(cp.mktU)}`,px(cx+cw/2),py(ry+rhCur/2+0.075));
          }
          return;
        }
        if(!cp.cards.length) return;
        const {visible,folded,colsInCell,rowsInCell,slotW,slotH}=cp;
        const blockW=colsInCell*slotW+Math.max(0,colsInCell-1)*gapX;
        const blockH=rowsInCell*slotH+Math.max(0,rowsInCell-1)*gapY;
        const startX=cx+pad+Math.max(0,(cw-pad*2-blockW)/2);
        const startY=ry+pad+Math.max(0,(rhCur-pad*2-blockH)/2);
        visible.forEach((card,ki)=>{
          const gc=ki%colsInCell, gr=Math.floor(ki/colsInCell);
          const sx=startX+gc*(slotW+gapX), sy=startY+gr*(slotH+gapY);
          const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
          const bClr=luBrandColor(card.brand);
          // 透明无外框风格：关注品牌仅用左侧细强调线，保持与透明底 PPT 一致
          if(isFocus){
            ctx.fillStyle=bClr;
            rrect(px(sx),py(sy+0.015),Math.max(2,px(0.026)),Math.max(6,px(slotH-0.03)),1.5); ctx.fill();
          }

          const photoImg=allowPhoto&&card.image?imgMap.get(card.image):null;
          const hasPhoto=!!photoImg;
          const hasWf=!hasPhoto&&allowWf;
          const visualW=hasPhoto
            ?Math.min((prefs.photoSize==='lg'?0.68:0.58)*pgSc,Math.min(slotW*0.38,Math.max(0.04*pgSc,slotW*(prefs.photoSize==='lg'?0.34:0.29))))
            :(hasWf?Math.min(0.54*pgSc,Math.min(slotW*0.34,Math.max(0.04*pgSc,slotW*0.27))):0);
          if(hasPhoto){
            const bx=px(sx+0.008*pgSc), by=py(sy+0.008*pgSc), bw=px(Math.max(0.02,visualW-0.014*pgSc)), bh=px(Math.max(0.03,slotH-0.016*pgSc));
            const wfSpec=card.wireframe||AnyDLineup.buildWireframeSpec(card);
            const wfBox=AnyDLineup.computeWireframeBox(wfSpec,bx,by,bw,bh,!!prefs.wfTrueScale);
            if(prefs.wfTrueScale){
              const flW=Math.min(bw,Math.max(wfBox.fw+4,bw*0.86));
              const flX=bx+(bw-flW)/2;
              ctx.save();
              ctx.beginPath(); ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=1;
              ctx.moveTo(flX,wfBox.floorY); ctx.lineTo(flX+flW,wfBox.floorY); ctx.stroke();
              ctx.restore();
            }
            const iw=photoImg.naturalWidth||photoImg.width||1, ih=photoImg.naturalHeight||photoImg.height||1;
            const sc=Math.min(wfBox.fw/iw,wfBox.fh/ih);
            const dw=iw*sc, dh=ih*sc;
            const dy=prefs.wfTrueScale?(wfBox.fy+wfBox.fh-dh):(wfBox.fy+(wfBox.fh-dh)/2);
            ctx.drawImage(photoImg,wfBox.fx+(wfBox.fw-dw)/2,dy,dw,dh);
          }else if(hasWf){
            drawWf(card.wireframe||AnyDLineup.buildWireframeSpec(card),px(sx+0.008*pgSc),py(sy+0.008*pgSc),px(Math.max(0.02,visualW-0.014*pgSc)),px(Math.max(0.03,slotH-0.016*pgSc)),!!prefs.wfTrueScale);
          }

          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          if(isBi&&slotW>=0.64&&slotH>=0.36){
            const bw2=slotW<0.90?16:20, bh2=slotH<0.44?11:13;
            ctx.fillStyle='#efebf9';
            rrect(px(sx+slotW)-bw2-2,py(sy)+2,bw2,bh2,3); ctx.fill();
            ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillStyle='#4f4698'; ctx.font=`700 ${slotH<0.44?6.2:7.2}px ${ff}`;
            ctx.fillText('BI',px(sx+slotW)-bw2/2-2,py(sy)+2+bh2/2);
          }

          const tx=px(sx+0.014+visualW), tw=Math.max(24,px(slotW-0.024-visualW));
          const rawLines=AnyDLineup.buildCardLines(card,prefs);
          const badgeTxt=slotW<1.05
            ?(card.badge==='量额双首'?'★双首':card.badge==='销量第1'?'★量#1':card.badge==='销额第1'?'★额#1':'')
            :(card.badge==='量额双首'?'★量额双首':card.badge==='销量第1'?'★量#1':card.badge==='销额第1'?'★额#1':'');
          const hasTop=plan.showBrand||!!badgeTxt;
          const maxBodyRows=Math.max(2,(cp.maxCardLines||rawLines.length+(hasTop?1:0))-(hasTop?1:0));
          const vRows=AnyDLineup.compactCardLines
            ?AnyDLineup.compactCardLines(rawLines,{compact:!!cp.compactMode,maxLines:maxBodyRows,slotW})
            :rawLines.map(ln=>({parts:[ln],isModel:ln.id==='model'}));
          const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
          const allItems=[
            ...(hasTop?[{parts:[{text:`${plan.showBrand?(card.brand||''):''}${badgeTxt?(plan.showBrand?' ':'')+badgeTxt:''}`,color:bClr,bold:true,small:true}],isModel:false}]:[]),
            ...vRows.map(vr=>({
              isModel:!!vr.isModel,
              parts:vr.parts.map(ln=>({text:ln.text,delta:ln.delta||'',deltaDir:ln.deltaDir||'',color:'#'+(ln.hex||'1d1d1f'),bold:!!ln.bold,small:!!ln.small})),
            })),
          ];
          const availPx=Math.max(12,px(slotH-0.02));
          const pitch=availPx/Math.max(1,allItems.length);
          const maxFsByW=slotW>=1.55?10.5:slotW>=1.05?9.2:slotW>=0.82?8.0:7.2;
          const baseFs=Math.max(4.0,Math.min(maxFsByW,pitch*0.80));
          const startY=py(sy+slotH/2)-((allItems.length-1)*pitch)/2;
          ctx.textAlign='left'; ctx.textBaseline='middle';
          allItems.forEach((rowIt,li)=>{
            const yPos=startY+li*pitch;
            if(rowIt.parts.length===1){
              const it=rowIt.parts[0];
              const fs=rowIt.isModel?Math.min(maxFsByW+1.0,Math.max(4.4,baseFs*1.08)):(it.small?Math.max(4.0,baseFs*0.88):baseFs);
              ctx.font=`${it.bold?'700':'500'} ${fs.toFixed(1)}px ${ff}`;
              if(it.delta){
                const dStr=` (${it.delta})`;
                const mainW=ctx.measureText(it.text).width;
                ctx.fillStyle=it.color;
                ctx.fillText(clipText(it.text,Math.max(20,tw-22),ctx.font),tx,yPos);
                ctx.font=`700 ${Math.max(4.0,fs*0.88).toFixed(1)}px ${ff}`;
                ctx.fillStyle=dltClr(it.deltaDir);
                ctx.fillText(dStr,tx+Math.min(mainW,Math.max(20,tw-22)),yPos);
              }else{
                ctx.fillStyle=it.color;
                ctx.fillText(clipText(it.text,tw,ctx.font),tx,yPos);
              }
            }else{
              // 同行双指标逐段着色绘制（最低可压至 4.0px ≈ 3pt）
              let fs=Math.max(4.0,baseFs*0.92);
              const joined=rowIt.parts.map(p=>p.text+(p.delta?`(${p.delta})`:'')).join(' · ');
              ctx.font=`600 ${fs.toFixed(1)}px ${ff}`;
              const measured=ctx.measureText(joined).width;
              if(measured>tw&&measured>0) fs=Math.max(4.0,fs*(tw/measured)*0.97);
              let curX=tx;
              rowIt.parts.forEach((p,pi)=>{
                if(curX>=tx+tw-4) return;
                if(pi>0){
                  ctx.font=`500 ${fs.toFixed(1)}px ${ff}`;
                  ctx.fillStyle='#94a3b8';
                  const sep=' · ';
                  ctx.fillText(sep,curX,yPos);
                  curX+=ctx.measureText(sep).width;
                }
                ctx.font=`${p.bold?'700':'500'} ${fs.toFixed(1)}px ${ff}`;
                ctx.fillStyle=p.color;
                const remW=Math.max(8,tx+tw-curX);
                const tClip=clipText(p.text,remW,ctx.font);
                ctx.fillText(tClip,curX,yPos);
                curX+=ctx.measureText(tClip).width;
                if(p.delta&&curX<tx+tw-12){
                  const dStr=`(${p.delta})`;
                  ctx.font=`700 ${Math.max(4.0,fs*0.88).toFixed(1)}px ${ff}`;
                  ctx.fillStyle=dltClr(p.deltaDir);
                  ctx.fillText(dStr,curX,yPos);
                  curX+=ctx.measureText(dStr).width;
                }
              });
            }
          });
        });

        if(folded.length){
          const fi=visible.length, gc=fi%colsInCell, gr=Math.floor(fi/colsInCell);
          const ox=startX+gc*(slotW+gapX), oy2=startY+gr*(slotH+gapY);
          ctx.fillStyle='#eff6ff';
          rrect(px(ox),py(oy2),px(slotW),px(slotH),3.5); ctx.fill();
          ctx.textAlign='center'; ctx.fillStyle='#015aaa'; ctx.font=`700 ${slotH<0.30?6.5:slotH<0.36?7.5:9.0}px ${ff}`;
          ctx.fillText(`+${folded.length} 系列`,px(ox+slotW/2),py(oy2+slotH/2-(slotH>=0.34?0.065:0)));
          if(slotH>=0.34&&folded[0]){
            ctx.fillStyle='#475569'; ctx.font=`500 ${slotH<0.40?5.6:7.0}px ${ff}`;
            ctx.fillText(clipText(`${folded[0].displayName} €${Math.round(folded[0].asp||0)}`,px(slotW-0.05),ctx.font),px(ox+slotW/2),py(oy2+slotH/2+0.075));
          }
        }
      });
    });

    // 3D 一级分组边界竖线
    if(pg.hasSuper&&plan.subColAxis){
      let cur=0;
      pg.sgs.forEach((g,gi)=>{
        if(gi>0){
          const gx=pg.colXs[cur];
          ctx.fillStyle='#94a3b8';
          ctx.fillRect(px(gx)-1,py(pg.gridTop),2,py(pg.bodyBottom)-py(pg.gridTop));
        }
        cur+=g.span;
      });
    }

    // 页脚
    const footMidY=Math.min(pgSlideHIn-0.10*pgSc,footY+0.11*pgSc);
    ctx.textAlign='left'; ctx.fillStyle='#64748b'; ctx.font=`500 ${Math.max(4.5,(density==='ultra'?8.2:9.5)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(clipText(scopeNote,px(totalW-2.4*pgSc),ctx.font),px(pg.leftX),py(footMidY));
    ctx.textAlign='right';
    ctx.fillText(`AnyD v${AnyDVersion.app} · ${pg.pageNo} / ${pg.totalPages}`,px(rightX),py(footMidY));
  });

  return new Promise(resolve=>{
    if(canvas.toBlob) canvas.toBlob(b=>resolve(b),'image/png');
    else resolve(null);
  });
}

async function exportLineupPng(lu,matrix,copyOnly){
  const title=lu.title.trim()||luDefaultTitle(lu);
  let preHandle=null;
  if(!copyOnly&&!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(`${title}.png`);
    if(fh&&fh.cancelled){ toast('已取消保存'); return null; }
    if(fh&&typeof fh.createWritable==='function') preHandle=fh;
  }
  const blob=await renderLineupPngBlob(lu,matrix);
  if(!blob){ toast('当前没有可导出的对阵画布'); return null; }
  if(copyOnly){
    try{
      if(navigator.clipboard&&typeof ClipboardItem!=='undefined'){
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        toast('已复制高清对阵图到剪贴板，可直接粘贴到企微 / PPT');
        return true;
      }
    }catch(e){}
    toast('当前浏览器不支持直接写剪贴板，已自动保存为高清 PNG');
  }
  return exportOut('chart',`${title}.png`,blob,'产品对阵',{handle:preHandle});
}

/* 16:9 PPT 分页缩略预览弹窗（复用 AnyDPPT.planLineupSlides，导出前零惊喜核对） */
function openLineupPptPreviewModal(lu,matrix){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides){ toast('PPT 分页规划模块未加载'); return; }
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=luCardPrefs();
  const em=luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em,bandInfo:luBandInfo(lu)});

  const modal=$('#modal');
  const box=$('#modalBody');
  const inner=$('.modal-box',modal);
  if(inner){ inner.classList.remove('compact'); inner.classList.add('xl'); }
  box.innerHTML='';

  const statTone=(plan.overflowCards>0||plan.hiddenWfCards>0)?'warn':'ok';
  const isCanvas=plan.fitMode==='canvas';
  const canvasDim=isCanvas?`${(plan.slideWIn||13.333).toFixed(1)}×${(plan.slideHIn||7.5).toFixed(1)} in`+(plan.canvasScale<0.995?` · 等比缩 ${Math.round(plan.canvasScale*100)}%`:''):'';
  const fitTag=isCanvas
    ?`（大画布单页 · ${canvasDim}）`
    :(plan.totalPages===1&&plan.fitMode==='single'
      ?`（16:9 单页${plan.adaptiveNotes&&plan.adaptiveNotes.length?' · '+plan.adaptiveNotes.slice(0,2).join('/'):''}）`
      :(plan.fitMode==='multi'?'（宽松分页）':''));
  const statText=`共 ${plan.totalPages} 页${isCanvas?'大画布':' 16:9'} PPT${fitTag} · ${plan.totalCards} 张卡`
    +(plan.twoRowCells?` · ${plan.twoRowCells} 格多行排布`:'')
    +(plan.overflowCards?` · ⚠ ${plan.overflowCards} 张折入 +N 摘要`:' · 0 折叠')
    +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 张窄槽无图`:(prefs.wireframe?' · 图示全保留':''));

  const head=h('div',{class:'lu-pv-hd'},
    h('div',{class:'lu-pv-hl'},
      h('h3',null,`${isCanvas?'PPT 大画布预览':'PPT 16:9 分页预览'} · ${titleBase}`),
      h('div',{class:'lu-pv-stat '+statTone},statText)),
    h('div',{class:'lu-pv-acts'},
      h('button',{type:'button',class:'btn sm',onclick:()=>exportLineupPng(lu,matrix,false)},'导出高清图 (.png)'),
      h('button',{type:'button',class:'btn sm primary',onclick:()=>exportLineupPptx(lu,matrix,false)},'⬇ 导出此版 PPT')));

  const grid=h('div',{class:'lu-pv-grid'});
  if(!plan.pages.length){
    grid.append(h('div',{class:'empty'},'当前阵容暂无可预览的卡片'));
  }else{
    plan.pages.forEach(pg=>{
      const totW=pg.totalW||12.85;
      const yPct=(pg.yColW/totW*100).toFixed(2);
      const colPcts=pg.colWs.map(w=>(w/totW*100).toFixed(2));
      const pgW=pg.slideWIn||plan.slideWIn||13.3333;
      const pgH=pg.slideHIn||plan.slideHIn||7.5;
      const ar=Math.max(0.55,Math.min(3.6,pgW/Math.max(1,pgH)));
      const slideCanvas=h('div',{class:'lu-pv-canvas',style:`aspect-ratio:${ar.toFixed(3)}`});
      slideCanvas.append(h('div',{class:'lu-pv-stitle'},
        h('b',null,plan.pages.length>1?`${titleBase}（${pg.pageNo}/${pg.totalPages}）`:titleBase),
        h('span',null,`${pg.cols.length} 列 × ${pg.rows.length} 档${isCanvas?` · ${pgW.toFixed(1)}×${pgH.toFixed(1)} in`:''}`)));

      const tbl=h('div',{class:'lu-pv-tbl'});
      if(pg.hasSuper){
        const sgRow=h('div',{class:'lu-pv-row sg'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},''));
        let cur=0;
        pg.sgs.forEach((g,gi)=>{
          let w=0; for(let k=0;k<g.span;k++) w+=pg.colWs[cur+k]||0;
          const sgCls=g.label==='自由式'?'fs':g.label==='嵌入式'?'bi':(plan.subColAxis?`t${(g.toneIdx!=null?g.toneIdx:gi)%4}`:'ot');
          const gsep=gi>0&&plan.subColAxis?' gsep':'';
          const sgTxt=(plan.subColAxis&&g.shareU>0.004)?`${g.label||'其他'} · ${(g.shareU*100).toFixed(0)}%`:(g.label||'其他');
          sgRow.append(h('div',{class:`lu-pv-sg ${sgCls}${gsep}`,style:`width:${(w/totW*100).toFixed(2)}%`},sgTxt));
          cur+=g.span;
        });
        tbl.append(sgRow);
      }
      const chRow=h('div',{class:'lu-pv-row ch'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},matrix.rowAxisLabel||'价格档'));
      pg.cols.forEach((c,ci)=>chRow.append(h('div',{class:'lu-pv-ch'+(c.groupStart&&plan.subColAxis?' gsep':''),style:`width:${colPcts[ci]}%`},c.label)));
      tbl.append(chRow);

      const body=h('div',{class:'lu-pv-body'});
      pg.rows.forEach((row,ri)=>{
        const rFlex=(pg.rowHs&&pg.rowHs[ri]!=null)?pg.rowHs[ri]:(pg.rowH||1);
        const rEl=h('div',{class:'lu-pv-row body',style:`flex:${rFlex.toFixed(3)} 0 0`},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},row.band.label));
        pg.cols.forEach((c,ci)=>{
          const cp=pg.cellPlans[ri][ci];
          const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
          const cellEl=h('div',{class:'lu-pv-cell'+(oppOn?' opp':'')+(c.groupStart&&plan.subColAxis?' gsep':''),style:`width:${colPcts[ci]}%;grid-template-columns:repeat(${cp.colsInCell},minmax(0,1fr))`});
          if(oppOn){
            cellEl.append(h('span',{class:'lu-pv-opp'},`机会 ${AnyDLineup.formatUnitsShort(cp.mktU)}`));
          }else{
            cp.visible.forEach(card=>{
              const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
              cellEl.append(h('div',{class:'lu-pv-card'+(isFocus?' focus':''),title:`${card.brand} ${card.displayName}`},
                cp.canWf?h('i',{class:'lu-pv-wf'}):null,
                h('span',null,card.displayName)));
            });
            if(cp.folded.length){
              cellEl.append(h('div',{class:'lu-pv-more',title:cp.folded.map(x=>x.displayName).join(', ')},`+${cp.folded.length}`));
            }
          }
          rEl.append(cellEl);
        });
        body.append(rEl);
      });
      tbl.append(body);
      slideCanvas.append(tbl);

      const pageNote=`第 ${pg.pageNo}/${pg.totalPages} 页 · ${pg.rows[0].band.label}～${pg.rows[pg.rows.length-1].band.label}`
        +(pg.overflowCards?` · ⚠ 折叠 ${pg.overflowCards} 张`:'')
        +(pg.hiddenWfCards?` · ${pg.hiddenWfCards} 张窄槽无图`:'');
      grid.append(h('div',{class:'lu-pv-item'},slideCanvas,h('div',{class:'lu-pv-cap'+(pg.overflowCards||pg.hiddenWfCards?' warn':'')},pageNote)));
    });
  }

  box.append(head,grid);
  modal.hidden=false;
}
async function exportLineupExcel(lu,matrix){
  await ensureXLSX();
  const title=lu.title.trim()||luDefaultTitle(lu);
  const sgHdr=matrix.subColAxis?(matrix.colAxisLabel||'列1分组'):'列分组';
  const colHdr=matrix.subColAxis?(matrix.subColAxisLabel||'列2子列'):(matrix.colAxisLabel||'列名称');
  const rows=[[sgHdr,colHdr,matrix.rowAxisLabel||'价位段','品牌','集团','系列名称','成员型号数','成员明细','徽章','均价€','销量','销售额€','容积L','能效','尺寸(mm)','上市时间','核心配置']];
  matrix.rows.forEach(r=>{
    r.cells.forEach((cell,ci)=>{
      const col=matrix.cols[ci];
      cell.cards.forEach(c=>{
        rows.push([col.superGroup||'', col.label, r.band.label, c.brand, c.group, c.displayName, c.members.length, c.members.join(' / '), c.badge||'',
          Number.isFinite(c.asp)?Math.round(c.asp):'', Math.round(c.u||0), Number.isFinite(c.e)?Math.round(c.e):'', c.vol||'', c.eec||'', c.dims||'', c.launchYm||'', (c.features||[]).join('/')]);
      });
    });
  });
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb,ws,'产品阵容对阵');
  const buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  return exportOut('table',`${title}.xlsx`,new Blob([buf],{type:XLSX_TYPE}),'产品对阵');
}

/* ---------- 报告嵌入渲染器（HTML / Word / 报告页复用，与 Web / PPT 所见即所得） ---------- */
function luMatrixHtml(matrix,cardPrefs){
  if(!matrix||!matrix.cols||!matrix.cols.length) return '<p class="note">（暂无对阵数据）</p>';
  const prefs=AnyDLineup.normCardPrefs(cardPrefs||luCardPrefs());
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const hasSuper=matrix.superGroups&&matrix.superGroups.length>0;
  const is3d=!!matrix.subColAxis;
  const sgPal=[['#e9f1fb','#015aaa'],['#e6f4f1','#0f766e'],['#efebf9','#4f4698'],['#fef3c7','#b45309']];
  const rowHeadLbl=matrix.rowAxisLabel||'价格档 EUR';
  const sgRow=hasSuper?`<tr><th rowspan="2" style="background:#f1f5f9;text-align:center;min-width:74px">${esc(rowHeadLbl)}</th>${matrix.superGroups.map((g,gi)=>{
    const [bg,fg]=g.label==='自由式'?['#e9f1fb','#015aaa']:g.label==='嵌入式'?['#efebf9','#4f4698']:is3d?sgPal[(g.toneIdx!=null?g.toneIdx:gi)%4]:['#f1f5f9','#334155'];
    const sep=(gi>0&&is3d)?';border-left:2px solid #94a3b8':'';
    const pct=(is3d&&g.shareU>0.004)?` <span style="font-weight:500;opacity:.8">· ${(g.shareU*100).toFixed(0)}%</span>`:'';
    return `<th colspan="${g.span}" style="background:${bg};color:${fg};text-align:center${sep}">${esc(g.label||'其他')}${pct}</th>`;
  }).join('')}</tr>`:'';
  const shareTag=(matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks)?'占选':'占盘';
  const colRow=`<tr>${hasSuper?'':`<th style="background:#f1f5f9;text-align:center">${esc(rowHeadLbl)}</th>`}${matrix.cols.map(c=>`<th style="background:#f8fafc;color:#1d1d1f;text-align:center${c.groupStart&&is3d?';border-left:2px solid #94a3b8':''}"><div>${esc(c.label)}</div><div style="font-size:10px;font-weight:400;color:#64748b">${nf0.format(Math.round(c.totalU))}台 · ${shareTag}${((c.shareU||0)*100).toFixed(1)}% · 覆盖${((c.coverageU||0)*100).toFixed(1)}%</div></th>`).join('')}</tr>`;
  const bodyRows=matrix.rows.map(r=>{
    const rh=AnyDLineup.buildRowHeaderLines(r,matrix,matrix.bandInfo);
    const rhHtml=rh.lines.map(ln=>`<div style="font-size:9.5px;font-weight:${ln.bold?'700':'400'};color:#${ln.colorHex||'64748b'};margin-top:2px">${esc(ln.text)}</div>`).join('');
    return `<tr><th style="background:#f8fafc;text-align:center;white-space:nowrap"><div>${esc(r.band.label)}</div>${rhHtml}</th>${r.cells.map((cell,ci)=>{
    const sepStyle=(is3d&&matrix.cols[ci]&&matrix.cols[ci].groupStart)?'border-left:2px solid #94a3b8;':'';
    if(!cell.cards.length){
      if(prefs.showOppGaps&&cell.mktU>0) return `<td style="${sepStyle}background:#fffbeb;text-align:center;vertical-align:middle;padding:4px"><div style="font-size:10px;font-weight:700;color:#b45309">机会带</div><div style="font-size:9.5px;color:#92400e">大盘 ${esc(AnyDLineup.formatUnitsShort(cell.mktU))}</div></td>`;
      return sepStyle?`<td style="${sepStyle}"></td>`:'<td></td>';
    }
    const items=cell.cards.map(c=>{
      const clr=luBrandColor(c.brand);
      const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&c.isFocus);
      const lines=AnyDLineup.buildCardLines(c,prefs);
      const isBi=String(c.fb||'').toUpperCase()==='BI'||!!(c.wireframe&&c.wireframe.builtIn);
      const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
      const allowPhoto=vm==='photo_wf'||vm==='photo';
      const allowWf=vm==='photo_wf'||vm==='wf';
      const phW=prefs.photoSize==='lg'?70:54, phH=prefs.photoSize==='lg'?96:80;
      const wfScaleRep=prefs.photoSize==='lg'?0.86:0.72;
      const wfHtml=(allowPhoto&&c.image)
        ?`<div style="flex:none;width:${phW}px;display:flex;align-items:center;justify-content:center"><img src="${c.image}" alt="${esc(c.displayName)}" style="width:100%;height:100%;max-height:${phH}px;object-fit:contain;border-radius:4px"></div>`
        :(allowWf?`<div style="flex:none;width:${phW}px;color:#1e293b;display:flex;align-items:${prefs.wfTrueScale?'flex-end':'center'};justify-content:center">${luWireframeSvgHtml(c.wireframe||AnyDLineup.buildWireframeSpec(c),wfScaleRep,!!prefs.wfTrueScale)}</div>`:'');
      const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
      const linesHtml=lines.map(ln=>`<div style="font-size:${ln.id==='model'?'11.5px':ln.small?'9.5px':'10.5px'};font-weight:${ln.bold?'700':'500'};color:#${ln.hex};line-height:1.28">${esc(ln.text)}${ln.delta?` <span style="font-size:9.5px;font-weight:700;color:${dltClr(ln.deltaDir)}">(${esc(ln.delta)})</span>`:''}</div>`).join('');
      return `<div style="border:1px solid ${isFocus?clr:'#cbd5e1'};border-radius:7px;padding:5px 7px;margin:2px 0;background:${isFocus?'#f0f7ff':'#fff'};text-align:left">
        ${showBrand||c.badge||isBi?`<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:9.5px;font-weight:700;color:${clr};margin-bottom:2px"><span>${showBrand?esc(c.brand):''}${c.badge?`${showBrand?' ':''}<span style="color:#9a6200">★${esc(c.badge)}</span>`:''}</span>${isBi?'<span style="font-size:8.5px;padding:1px 4px;border-radius:3px;background:#efebf9;color:#4f4698;border:1px solid #d8cff2">BI</span>':''}</div>`:''}
        <div style="display:flex;gap:6px;align-items:stretch">${wfHtml}<div style="min-width:0;flex:1">${linesHtml}</div></div>
      </div>`;
    }).join('');
    return `<td style="${sepStyle}vertical-align:top;padding:3px">${items}</td>`;
  }).join('')}</tr>`;
  }).join('');
  return `<div class="report-table"><table class="data lu-rep-tbl"><thead>${sgRow}${colRow}</thead><tbody>${bodyRows}</tbody></table></div>`;
}
function luPkHtml(pk){
  if(!pk||!pk.cards||pk.cards.length<2) return '<p class="note">（至少需要 2 个系列才能生成参数 PK 表）</p>';
  const head=`<tr><th style="text-align:left">对比维度</th>${pk.cards.map((c,i)=>`<th style="text-align:left;border-top:3px solid ${luBrandColor(c.brand)}">${esc(c.brand)} ${esc(c.displayName)}${i===0?'（基准）':''}</th>`).join('')}</tr>`;
  let lastGrp='';
  const rows=[];
  pk.rows.forEach(r=>{
    if(r.group&&r.group!==lastGrp){ lastGrp=r.group; rows.push(`<tr><td colspan="${pk.cards.length+1}" style="background:#f1f5f9;font-weight:700;color:#015aaa;text-align:left">${esc(r.group)}</td></tr>`); }
    rows.push(`<tr${r.diff?' style="background:#fffdf5"':''}><th style="text-align:left;font-weight:600">${esc(r.label)}</th>${r.vals.map((v,i)=>`<td style="text-align:left;${i===0?'font-weight:600;background:#f4f8fd;':''}${v==='✓ 有'?'color:#0b7a35;font-weight:600;':v==='–'?'color:#8a8882;':''}">${esc(v)}</td>`).join('')}</tr>`);
  });
  return `<div class="report-table"><table class="data lu-rep-pk"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function luBuildReportSections(lu,mode){
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有命中型号`);
  const title=lu.title.trim()||lu.name||luDefaultTitle(lu);
  const period=luPeriodText(lu), market=luMarketText(lu), scope=luScopeText(lu);
  const topCol=matrix.cols.slice().sort((a,b)=>(b.totalU||0)-(a.totalU||0))[0];
  const topCard=matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0))[0];
  const facts=[
    `本阵容共覆盖 ${matrix.cols.length} 列、${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`,
    ...(topCol?[`最大体量列为「${topCol.label}」（${nf0.format(Math.round(topCol.totalU))} 台，${matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks?'占所选':'占盘'} ${((topCol.shareU||0)*100).toFixed(1)}%，展出覆盖 ${((topCol.coverageU||0)*100).toFixed(1)}%）`]:[]),
    ...(topCard?[`主销代表系列为 ${topCard.brand} ${topCard.displayName}（均价 €${Math.round(topCard.asp||0)}，销量 ${nf0.format(Math.round(topCard.u||0))} 台）`]:[]),
  ];
  const out=[];
  if(mode==='matrix'||mode==='both'){
    out.push({
      title:`${title} · 二维对阵图`, chapter:'产品阵容与对阵', kind:'lineupMatrix', lineupId:lu.id,
      period, market, scope, facts, text:'', lineupMatrix:clone(matrix),
      cardPrefs:luCardPrefs(), emptyRowsMode:luEmptyRowsMode(lu),
    });
  }
  if(mode==='pk'||mode==='both'){
    const pk=AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,diffOnly:false,maxCards:6});
    if(pk){
      out.push({
        title:`${title} · 核心型号参数 PK`, chapter:'产品阵容与对阵', kind:'lineupPk', lineupId:lu.id,
        period, market, scope,
        facts:[`以 ${pk.cards[0].brand} ${pk.cards[0].displayName} 为基准，横向对比 ${pk.cards.length} 个主力系列的均价、销量、尺寸容积与核心配置`],
        text:'', pkTable:clone(pk),
      });
    }
  }
  return out;
}
function luInsertIntoReport(lu,mode,reportId){
  const r=REPORTS.find(x=>x.id===reportId)||REPORTS[0];
  if(!r){ toast('请先在顶部「报告」页生成一份报告'); return; }
  if(!r.frozen){ toast('该历史报告不支持插入，请先按最新数据生成新版'); return; }
  let secs; try{ secs=luBuildReportSections(lu,mode); }catch(e){ toast(e.message); return; }
  if(typeof reportPushUndo==='function') reportPushUndo(r,'插入对阵章节');
  if(r.type==='strategy'&&r.frozen.strategy){
    r.frozen.strategy.lineupSections=(r.frozen.strategy.lineupSections||[]).concat(secs);
    r.updatedAt=new Date().toISOString();
    saveReports();
    if(REPORT_LIVE&&REPORT_LIVE.id===r.id) REPORT_LIVE=null;
    toast(`已插入 ${secs.length} 节到策略报告《${r.name}》第 09 章`);
    if(curTab()==='report') openReportById(r.id);
    return;
  }
  r.frozen.sections=r.frozen.sections||[];
  r.snap=r.snap||[];
  secs.forEach(s=>{
    r.frozen.sections.push(s);
    r.snap.push({title:s.title,chapter:s.chapter,kind:s.kind,lineupId:s.lineupId,lineupMatrix:s.lineupMatrix,pkTable:s.pkTable,cardPrefs:s.cardPrefs,emptyRowsMode:s.emptyRowsMode,period:s.period,market:s.market,scope:s.scope,facts:s.facts});
  });
  r.updatedAt=new Date().toISOString();
  saveReports();
  if(REPORT_LIVE&&REPORT_LIVE.id===r.id) REPORT_LIVE=null;
  toast(`已插入 ${secs.length} 节到报告《${r.name}》，导出 PPT / HTML / Word 时将一并输出`);
  if(curTab()==='report') openReportById(r.id);
}
/* ============================== 智小能联动：对阵指令（buildLineup / listLineups / exportLineup） ============================== */
function luFindByName(q){
  const s=String(q||'').trim();
  if(!s) return activeLineup();
  const hit=LINEUPS.find(x=>x.id===s||x.name===s)||LINEUPS.find(x=>x.name.includes(s));
  if(!hit) throw new Error(`找不到对阵阵容「${s}」，现有：${LINEUPS.map(x=>x.name).join('、')||'无'}`);
  return hit;
}
ACTIONS.listLineups=()=>({
  lineups:LINEUPS.map(x=>({id:x.id,name:x.name,title:x.title,axisMode:luColAxis(x),colAxis:luColAxis(x),subColAxis:luSubColAxis(x),rowAxis:luRowAxis(x),market:luEffectiveMarket(x),ladder:x.ladder,seriesCount:x.items.length,updatedAt:x.updatedAt})),
  active:LINEUP_ACTIVE,
});
ACTIONS.buildLineup=async c=>{
  if(!DS||!DS.cols||!DS.cols.MODEL) throw new Error('当前数据缺少型号（MODEL）列，无法生成对阵图');
  c=c||{};
  // 1. 构建完全独立的对阵口径（绝不改动分析页 STATE / CUR_MKT）
  let nextFilters=normLineupFilters(c.filters);
  const pinnedMap={
    FB:'fb', 'F/B':'fb', '自由/嵌入':'fb',
    SEGG:'segg', '分类大类':'segg', '大类':'segg',
    SEG:'seg', '分类':'seg', '细分类':'seg',
    GROUPF:'group', GROUP:'group', '集团':'group',
    BRAND:'brand', '品牌':'brand',
    EEC:'eec', '能效等级':'eec', '能效':'eec',
    WIDTH:'width', '宽度':'width',
    HEIGHT:'height', '高度段':'height', '高度':'height',
    VOL:'vol', '总容积段':'vol', '总容积':'vol', '容积':'vol',
    NOFROST:'nofrost', '无霜':'nofrost',
    MOUNT:'mount', '嵌入式安装方式':'mount', '安装方式':'mount',
    LAUNCHY:'launchy', '上市年份':'launchy',
  };
  const pinnedFieldMap={eec:'EEC',width:'WIDTH',height:'HEIGHT',vol:'VOL',nofrost:'NOFROST',mount:'MOUNT',launchy:'LAUNCHY'};
  const resolveExtraKey=rawKey=>{
    if(typeof FIELDS==='undefined'||!FIELDS) return '';
    if(FIELDS.has(rawKey)) return rawKey;
    for(const fd of FIELDS.values()){
      if(fd&&((fd.l&&fd.l.toUpperCase()===rawKey)||(fd.sl&&fd.sl.toUpperCase()===rawKey))) return fd.k;
    }
    return '';
  };
  const mapScopeField=(fKey,vals,rangeSpec)=>{
    const raw=String(fKey||'').trim();
    const k=raw.toUpperCase();
    const pKey=pinnedMap[k]||pinnedMap[raw];
    const fk=pKey?(pinnedFieldMap[pKey]||k):resolveExtraKey(k);
    if(rangeSpec&&(rangeSpec.min!=null||rangeSpec.max!=null)&&fk){
      nextFilters.ranges[fk]={min:rangeSpec.min==null?null:+rangeSpec.min,max:rangeSpec.max==null?null:+rangeSpec.max};
      return;
    }
    const list=[].concat(vals||[]).map(v=>String(v||'').trim()).filter(Boolean);
    if(!list.length) return;
    if(pKey) nextFilters[pKey]=[...new Set([...nextFilters[pKey],...list])];
    else if(fk&&!LU_PINNED_FIELD_SET.has(fk)&&!LU_EXTRA_SKIP_SET.has(fk)){
      nextFilters.extra[fk]=[...new Set([...(nextFilters.extra[fk]||[]),...list])];
    }
  };
  if(Array.isArray(c.scope)) c.scope.forEach(f=>f&&mapScopeField(f.field||f.key,f.values,(f.min!=null||f.max!=null)?{min:f.min,max:f.max}:null));
  if(Array.isArray(c.fb)&&c.fb.length) mapScopeField('FB',c.fb);
  if(Array.isArray(c.segg)&&c.segg.length) mapScopeField('SEGG',c.segg);
  if(Array.isArray(c.seg)&&c.seg.length) mapScopeField('SEG',c.seg);
  if(Array.isArray(c.groups)&&c.groups.length) mapScopeField('GROUPF',c.groups);
  if(Array.isArray(c.brands)&&c.brands.length) mapScopeField('BRAND',c.brands);
  nextFilters=normLineupFilters(nextFilters);

  const nextMarket=(()=>{
    if(!c.market||c.market==='ALL'||c.market==='全部'||c.market==='全部市场') return 'ALL';
    const C=mktCol();
    if(C&&C.labels.includes(String(c.market))) return String(c.market);
    throw new Error(`找不到市场「${c.market}」，可选：${C?C.labels.join('、'):'无'}`);
  })();
  const nextPeriod=(()=>{
    if(!c.period) return (DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
    if(typeof c.period==='string') return {k:c.period};
    if(c.period.preset) return {k:c.period.preset};
    if(c.period.from){ const a=parseYM(c.period.from), b=parseYM(c.period.to||c.period.from); if(a&&b) return {k:'custom',from:Math.min(a,b),to:Math.max(a,b)}; }
    if(c.period.k) return clone(c.period);
    return {k:'lastyear'};
  })();
  const nextFocus=typeof c.focus==='string'?c.focus.trim():(c.focus&&c.focus.value?String(c.focus.value).trim():'');

  // 2. 新建或覆盖同名阵容
  const validAxes=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
  const p3d=c.preset3d?AnyDLineup.LINEUP_3D_PRESETS.find(p=>p.id===c.preset3d):null;
  const wantCol=c.colAxis||c.axisMode||(p3d&&p3d.colAxis);
  const colAxis=validAxes.has(wantCol)?wantCol:(nextFilters.brand.length?'brand':nextFilters.group.length?'group':'fb_segg');
  let rowAxis=validAxes.has(c.rowAxis)?c.rowAxis:(p3d?p3d.rowAxis:'price');
  if(rowAxis===colAxis) rowAxis=colAxis==='price'?'group':'price';
  let subColAxis=validAxes.has(c.subColAxis)?c.subColAxis:(p3d?p3d.subColAxis:'');
  if(subColAxis===colAxis||subColAxis===rowAxis) subColAxis='';

  let priceCfg;
  if(Array.isArray(c.priceEdges)&&c.priceEdges.length) priceCfg={mode:'custom',edges:AnyDLineup.parsePriceEdges(c.priceEdges)};
  else if(c.priceStep!=null&&Number.isFinite(+c.priceStep)&&+c.priceStep>=10) priceCfg={mode:'step',step:+c.priceStep,min:c.priceMin??null,max:c.priceMax??null};
  else if(['standard','entry','ruleset'].includes(c.ladder)) priceCfg={mode:c.ladder};
  else priceCfg={mode:'step',step:100,min:null,max:null};

  const name=String(c.name||c.title||`${nextMarket==='ALL'?'全市场':nextMarket}产品对阵`).trim();
  let lu=LINEUPS.find(x=>x.name===name);
  if(!lu){ lu=makeDefaultLineup(name); LINEUPS.push(lu); }
  lu.title=String(c.title||name).trim();
  lu.market=nextMarket;
  lu.period=nextPeriod;
  lu.filters=nextFilters;
  lu.focus=nextFocus;
  lu.axisMode=colAxis;
  lu.colAxis=colAxis;
  lu.subColAxis=subColAxis;
  lu.rowAxis=rowAxis;
  const nextAxisPicks=normAxisPicks(c.axisPicks);
  if(Array.isArray(c.pickCols)&&c.pickCols.length) nextAxisPicks[colAxis]=[...new Set(c.pickCols.map(String).filter(Boolean))];
  if(subColAxis&&Array.isArray(c.pickSubCols)&&c.pickSubCols.length) nextAxisPicks[subColAxis]=[...new Set(c.pickSubCols.map(String).filter(Boolean))];
  if(Array.isArray(c.pickRows)&&c.pickRows.length) nextAxisPicks[rowAxis]=[...new Set(c.pickRows.map(String).filter(Boolean))];
  lu.axisPicks=nextAxisPicks;
  lu.pickDenomMode=c.pickDenomMode==='picked'?'picked':'market';
  const seedPer=Math.max(1,Math.min(4,Number(c.perCell)||1));
  const seedRank=['units','eur','both'].includes(c.rankBy)?c.rankBy:'both';
  lu.seedRule=normSeedRule({perCell:seedPer, rankBy:seedRank});
  if(c.bandInfo) lu.bandInfo=AnyDLineup.normBandInfo(c.bandInfo);
  lu.priceConfig=normPriceConfig(priceCfg);
  lu.ladder=lu.priceConfig.mode;
  lu.hideEmptyRows=c.hideEmptyRows!==false;
  lu.emptyRowsMode=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:(c.hideEmptyRows===false?'all':'trim');
  LINEUP_ACTIVE=lu.id;
  LINEUP_SEL.clear();
  LINEUP_PK_HIDDEN.clear();

  // 3. 选型：显式 series / models 或自动每格 Top K（严格在 lu 独立作用域内计算）
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length) throw new Error(`当前筛选范围（${luScopeText(lu)}）内没有符合条件的型号`);
  if(Array.isArray(c.series)&&c.series.length){
    lu.items=c.series.filter(s=>s&&Array.isArray(s.members)&&s.members.length).map(s=>({id:'it_'+uid(),members:s.members.map(String),name:String(s.name||'')}));
  }else if(Array.isArray(c.models)&&c.models.length){
    lu.items=[...new Set(c.models.map(String))].map(m=>({id:'it_'+uid(),members:[m],name:''}));
  }else{
    const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
      axisMode:colAxis, colAxis, subColAxis, rowAxis, ladder:lu.ladder, priceConfig:lu.priceConfig, rulesetBands:RULESET&&RULESET.priceBands,
      pickColKeys:luAxisPicksFor(lu,colAxis), pickSubKeys:subColAxis?luAxisPicksFor(lu,subColAxis):[], pickRowKeys:luAxisPicksFor(lu,rowAxis),
      hasSuperFilter:luAxisFiltered(lu,colAxis), hasSubFilter:subColAxis?luAxisFiltered(lu,subColAxis):false,
      perCell:seedPer,
      rankBy:seedRank,
      focusValue:nextFocus,
    });
    lu.items=picked.map(p=>({id:'it_'+uid(),members:p.members,name:''}));
  }
  saveLineups();

  const {matrix}=luBuildCurrentMatrix(lu);
  const baseOverride=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overridePrefs=(c.fitMode&&['canvas','single','multi'].includes(c.fitMode))
    ?AnyDLineup.normCardPrefs(Object.assign({},baseOverride||luCardPrefs(),{pptFitMode:c.fitMode}))
    :baseOverride;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:luEmptyRowsMode(lu);
  const pptPlan=window.AnyDPPT&&AnyDPPT.planLineupSlides?AnyDPPT.planLineupSlides(matrix,{
    title:lu.title,cardPrefs:overridePrefs||luCardPrefs(),emptyRowsMode:overrideEm,bandInfo:luBandInfo(lu),
    fitMode:c.fitMode,maxColsPerSlide:c.maxColsPerSlide,
  }):null;
  const files=[];
  const formats=Array.isArray(c.formats)?c.formats:(c.export===true?['pptx']:[]);
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  if(c.show!==false) setTab('lineup'); else if(!$('#lineupView')?.hidden) renderLineupTab();
  bridgeSyncInfo();
  return {
    lineupId:lu.id, name:lu.name, title:lu.title, axisMode:colAxis, colAxis, subColAxis, rowAxis,
    axisPicks:lu.axisPicks, seedRule:lu.seedRule, pickDenomMode:lu.pickDenomMode,
    bandInfo:luBandInfo(lu), ladder:lu.ladder, emptyRowsMode:overrideEm,
    scope:luScopeText(lu), cols:matrix.cols.map(col=>({label:col.label,superGroup:col.superGroup,totalU:Math.round(col.totalU),coveragePct:+(col.coverageU*100).toFixed(1),series:col.cards.length})),
    seriesCount:matrix.seriesCount, memberCount:matrix.memberCount,
    pptPlan:pptPlan?{totalPages:pptPlan.totalPages,fitMode:pptPlan.fitMode,density:pptPlan.density,slideWIn:pptPlan.slideWIn,slideHIn:pptPlan.slideHIn,canvasScale:pptPlan.canvasScale,adaptedToSingle:pptPlan.adaptedToSingle,adaptiveNotes:pptPlan.adaptiveNotes,overflowCards:pptPlan.overflowCards,hiddenWfCards:pptPlan.hiddenWfCards}:null,
    topSeries:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,12).map(x=>({brand:x.brand,name:x.displayName,asp:Math.round(x.asp||0),units:Math.round(x.u||0),vol:x.vol,eec:x.eec,badge:x.badge})),
    files,
  };
};
ACTIONS.exportLineup=async c=>{
  const lu=luFindByName(c.name);
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有数据可导出`);
  const overridePrefs=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:null;
  const formats=Array.isArray(c.formats)&&c.formats.length?c.formats:['pptx'];
  const files=[];
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  return {name:lu.name,title:lu.title||lu.name,seriesCount:matrix.seriesCount,files};
};
ACTIONS.listMissingPhotos=c=>{
  c=c||{};
  if(c.scope==='all'){
    const allData=luCollectAllModels({market:c.market||'ALL',period:c.period||null});
    const res=luFilterLibraryMissing(allData,{
      group:c.group||'ALL',
      brand:c.brand||'ALL',
      scopeMode:c.topPerBrand?'topPerBrand':'coverage',
      coverage:c.coverage!=null?c.coverage:0.8,
      topPerBrand:c.topPerBrand||20,
      need:c.need||'closed',
    });
    const stats=luPhotoStats(null);
    return {
      scope:'all',
      folder:LU_PHOTO_FOLDER,
      period:allData.periodLabel,
      libraryTotal:stats.totalLib,
      uniqueSets:stats.uniqueSets,
      aliasCount:stats.aliasCount,
      targetCount:res.targetCount,
      coveredCount:res.coveredCount,
      missingCount:res.items.length,
      groupStats:allData.groupStats.slice(0,20),
      brandStats:allData.brandStats.slice(0,40),
      missing:res.items,
    };
  }
  const lu=luFindByName(c.name);
  const {matrix}=luBuildCurrentMatrix(lu);
  const stats=luPhotoStats(matrix);
  const missing=luBuildMissingPhotosList(matrix);
  return {
    scope:'board',
    lineup:lu.name,
    folder:LU_PHOTO_FOLDER,
    boardTotal:stats.boardTotal,
    boardMatched:stats.boardMatched,
    libraryTotal:stats.totalLib,
    uniqueSets:stats.uniqueSets,
    aliasCount:stats.aliasCount,
    missingCount:missing.length,
    missing,
  };
};
ACTIONS.importLineupPhotos=async c=>{
  const res=await luSyncPhotosFromFolder({folder:(c&&c.folder)||LU_PHOTO_FOLDER, overwrite:!!(c&&c.overwrite), silent:true});
  if(!$('#lineupView')?.hidden) renderLineupTab();
  return Object.assign({folder:(c&&c.folder)||LU_PHOTO_FOLDER, libraryTotal:Object.keys(MODEL_PHOTOS).length}, res);
};
/* ===== END 08e-lineup-export-bridge.js ===== */
