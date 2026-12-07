import{zipSync as A,strToU8 as E}from"./browser-BzBbrBKd-v43.js";const T="http://schemas.openxmlformats.org/spreadsheetml/2006/main",C="http://schemas.openxmlformats.org/officeDocument/2006/relationships",O='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',N=r=>r.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),P=`<styleSheet xmlns="${T}">
  <fonts count="4">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FF173D6B"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><b/><sz val="15"/><color rgb="FF173D6B"/><name val="Arial"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDF2F8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF245DA7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
    <border>${["left","right","top","bottom"].map(r=>`<${r} style="thin"><color rgb="FFCBD5E1"/></${r}>`).join("")}<diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    ${[[0,0,0,0,"left"],[0,0,1,0,"left"],[1,2,1,0,"left"],[2,3,1,0,"center"],[3,0,0,0,"center"],[0,0,1,2,"right"],[1,2,1,2,"right"]].map(([r,f,h,d,x])=>`<xf xfId="0" fontId="${r}" fillId="${f}" borderId="${h}" numFmtId="${d}" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${x}" vertical="center" wrapText="1"/></xf>`).join("")}
  </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`,j=r=>{var v;const f=document.createElement("div");f.innerHTML=r;const h=f.querySelector(".purchase-order-template");if(!h)throw new Error("未找到采购单模板");const d=[14,15,18,12,25,11,9,13,14,14,14,19],x=d.length,u=[],y=[],$=(e,t)=>`${String.fromCharCode(65+e)}${t}`,b=(e,t=20)=>{const s=u.length+1;let l=0,c="";for(const{text:m,span:n,style:o,numeric:F}of e){const a=$(l,s),p=m.replace(/[,，¥￥\s]/g,"");if(c+=F&&/^[-+]?\d+(?:\.\d+)?$/.test(p)?`<c r="${a}" s="${o}"><v>${Number(p)}</v></c>`:`<c r="${a}" s="${o}" t="inlineStr"><is><t xml:space="preserve">${N(m)}</t></is></c>`,n>1){y.push(`${a}:${$(l+n-1,s)}`);for(let i=1;i<n;i+=1)c+=`<c r="${$(l+i,s)}" s="${o}"/>`}l+=n}u.push(`<row r="${s}" ht="${t}" customHeight="1">${c}</row>`)},g=e=>{var t;return((t=e.textContent)==null?void 0:t.replace(/\s+/g," ").trim())||""};for(const e of Array.from(h.children))if(e.matches(".purchase-company-header"))e.querySelectorAll("h1,h2,p").forEach(t=>b([{text:g(t),span:x,style:t.matches("h1")?4:0}]));else if(e instanceof HTMLTableElement)for(const t of Array.from(e.rows)){const s=e.matches(".purchase-detail-table"),l=(v=t.parentElement)==null?void 0:v.tagName,c=s?Array.from(t.cells,o=>o.colSpan):t.cells.length===2?[2,10]:t.cells.length===4?t.cells[1].colSpan===3?[2,6,2,2]:[2,4,2,4]:Array.from(t.cells,o=>o.colSpan*2),m=Array.from(t.cells,(o,F)=>{const a=g(o),p=o.dataset.variableLabel||"",i=s&&(l==="TFOOT"&&o.tagName==="TD"&&/\d/.test(a)||l==="TBODY"&&/^(数量|总价|单价)$/.test(p));return{text:a,span:c[F],numeric:i,style:l==="THEAD"?3:i?l==="TFOOT"?6:p==="数量"?1:5:o.tagName==="TH"?2:1}}),n=Math.max(0,...m.map(o=>o.text.length));b(m,n>65?Math.max(32,Math.ceil(n/75)*15+8):l==="THEAD"?30:20)}else g(e)&&b([{text:g(e),span:x,style:e.matches(".purchase-order-title")?4:2}],24);const S=`<worksheet xmlns="${T}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="20"/>
    <cols>${d.map((e,t)=>`<col min="${t+1}" max="${t+1}" width="${e}" customWidth="1"/>`).join("")}</cols>
    <sheetData>${u.join("")}</sheetData>
    <mergeCells count="${y.length}">${y.map(e=>`<mergeCell ref="${e}"/>`).join("")}</mergeCells>
    <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0" footer="0"/>
    <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
  </worksheet>`,k=e=>`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${e}</Relationships>`,w=(e,t,s)=>`<Relationship Id="rId${e}" Type="${C}/${t}" Target="${s}"/>`,I=`<workbook xmlns="${T}" xmlns:r="${C}"><sheets><sheet name="采购单" sheetId="1" r:id="rId1"/></sheets></workbook>`,D={"[Content_Types].xml":`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,"_rels/.rels":k(w(1,"officeDocument","xl/workbook.xml")),"xl/workbook.xml":I,"xl/_rels/workbook.xml.rels":k(w(1,"worksheet","worksheets/sheet1.xml")+w(2,"styles","styles.xml")),"xl/worksheets/sheet1.xml":S,"xl/styles.xml":P};return A(Object.fromEntries(Object.entries(D).map(([e,t])=>[e,E(O+t)])))};export{j as buildPurchaseXlsx};
