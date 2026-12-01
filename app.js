(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const editor = $('editor'), fileInput = $('fileInput'), statusBox = $('status');
  const MAX_BYTES = 50 * 1024 * 1024, SESSION_KEY = 'wordcount.session.v1';
  let toastTimer, saveTimer;
  const fmt = n => new Intl.NumberFormat().format(n);
  function notify(message, error=false){statusBox.textContent=message;statusBox.style.background=error?'#9e3945':'';statusBox.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>statusBox.classList.remove('show'),3600)}
  const SENT_RE=/[^.!?。！？]+(?:(?:[.!?]+(?=\s|$|["'”’)\]])|[。！？]+)|$)/gu;
  function getStats(text){
    const trimmed=text.trim();
    if(!trimmed)return {words:0,chars:text.length,charsNoSpace:0,sentences:0,paragraphs:0,unique:0,avg:0,longest:0,headingCount:0};
    const words=(trimmed.match(/\S+/gu)||[]).length;
    let sentences=0,longest=0;
    for(const m of trimmed.matchAll(SENT_RE)){const n=(m[0].match(/\S+/gu)||[]).length;if(!m[0].trim()||!n)continue;sentences++;if(n>longest)longest=n;}
    const paragraphs=trimmed.split(/\n\s*\n+/u).filter(p=>p.trim()).length;
    const unique=new Set((trimmed.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)||[]).map(w=>w.toLocaleLowerCase())).size;
    const headingCount=(text.match(/^\s{0,3}#{1,6}\s+.+$/gm)||[]).length;
    const chars=text.length-(text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)||[]).length;
    return {words,chars,charsNoSpace:(text.match(/\S/gu)||[]).length,sentences,paragraphs,unique,avg:sentences?words/sentences:0,longest,headingCount};
  }
  function fmtTime(words,wpm){if(!words)return '0 min';const sec=Math.round(words/wpm*60);return sec<60?`${sec} sec`:`${Math.round(sec/60)} min`;}
  let renderTimer;
  function render(){
    clearTimeout(renderTimer);
    // Large documents: debounce analysis so typing and pasting stay responsive.
    if(editor.value.length>300000){renderTimer=setTimeout(renderNow,200);$('saveState').textContent='Updating…';return;}
    renderNow();
  }
  function renderNow(){
    const t=editor.value,s=getStats(t);
    $('words').textContent=fmt(s.words);$('chars').textContent=fmt(s.chars);$('charsNoSpace').textContent=fmt(s.charsNoSpace);$('sentences').textContent=fmt(s.sentences);$('paragraphs').textContent=fmt(s.paragraphs);$('unique').textContent=fmt(s.unique);$('avgSentence').textContent=s.avg.toFixed(1);$('reading').textContent=fmtTime(s.words,200);$('speaking').textContent=fmtTime(s.words,130);$('longest').textContent=`${fmt(s.longest)} words`;$('headings').textContent=fmt(s.headingCount);$('cursorInfo').textContent=`${fmt(s.chars)} characters`;
    clearTimeout(saveTimer);$('saveState').textContent='Saving…';saveTimer=setTimeout(()=>{try{sessionStorage.setItem(SESSION_KEY,JSON.stringify({text:t,name:$('docName').value,updated:Date.now()}));$('saveState').textContent='Session saved'}catch(e){try{sessionStorage.removeItem(SESSION_KEY)}catch{}$('saveState').textContent='Too large to keep for this session';}},180);
  }
  function setDocument(text,name){editor.value=text;$('docName').value=name||'Untitled document';render();editor.focus();}
  function cleanName(){return ($('docName').value.trim()||'document').replace(/[\\/:*?"<>|]+/g,'-').slice(0,90)}
  function download(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
  const LIBS={pdf:['/vendor/pdf.min.js','pdfjsLib'],docx:['/vendor/mammoth.browser.min.js','mammoth'],'docx-export':['/vendor/docx.umd.js','docx'],'pdf-export':['/vendor/jspdf.umd.min.js','jspdf']};
  const loading={};
  function ensureLib(kind){
    const [src,glob]=LIBS[kind];if(window[glob])return Promise.resolve();
    return loading[kind]||(loading[kind]=new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=src;el.onload=resolve;el.onerror=()=>{delete loading[kind];reject(new Error('Could not load the document library. Reload the page and try again.'));};document.head.appendChild(el);}));
  }
  // Remove characters that are illegal in XML/DOCX or garble output; normalise line endings.
  const cleanText=t=>t.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'');
  function friendlyError(err,ext){
    const n=err&&err.name,m=(err&&err.message)||'';
    if(n==='PasswordException')return 'This PDF is password-protected. Remove the password and try again.';
    if(n==='InvalidPDFException'||n==='MissingPDFException'||n==='FormatError')return 'This PDF appears to be damaged or is not a valid PDF.';
    if(ext==='docx'&&/zip|central directory|end of|corrupt|Can't find/i.test(m))return 'This DOCX appears to be damaged or is not a valid Word document.';
    if(err instanceof RangeError||/memory|allocation|quota/i.test(m))return 'This file is too large for your device’s available memory. Try a smaller file or close other tabs.';
    return m&&/library/.test(m)?m:'Could not read this file. It may be damaged or unsupported.';
  }
  async function importFile(file){
    if(!file)return;if(file.size>MAX_BYTES){notify('That file exceeds the 50 MB import limit.',true);fileInput.value='';return;}
    const ext=(file.name.split('.').pop()||'').toLowerCase();if(!['pdf','docx','txt','md'].includes(ext)){notify('Unsupported format. Choose PDF, DOCX, TXT, or MD.',true);fileInput.value='';return;}
    if(editor.value.trim()&&!confirm('Importing will replace the text currently in the editor. Continue?')){fileInput.value='';return;}
    $('importBtn').disabled=true;$('importBtn').textContent='Importing…';
    try{
      let text='';
      if(ext==='txt'||ext==='md'){text=await file.text();}
      else if(ext==='docx'){
        await ensureLib('docx');const result=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});text=result.value.replace(/\n{3,}/g,'\n\n');
        if(!text.trim())notify('No text was found in this DOCX file.',true);
      }else{
        await ensureLib('pdf');const pdfjs=window.pdfjsLib;pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.js';
        const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;
        const pages=[];
        try{
          for(let i=1;i<=pdf.numPages;i++){
            $('importBtn').textContent=`Importing ${i}/${pdf.numPages}…`;
            const page=await pdf.getPage(i);const content=await page.getTextContent();let out='';
            for(const item of content.items){out+=item.str;out+=item.hasEOL?'\n':(item.str&&!/\s$/.test(item.str)?' ':'');}
            pages.push(out.replace(/[ \t]+\n/g,'\n').trim());page.cleanup();
          }
        }finally{pdf.destroy();}
        text=pages.join('\n\n');if(!text.trim())notify('This PDF appears to contain no selectable text. Scanned PDFs need OCR.',true);
      }
      text=cleanText(text);
      setDocument(text,file.name.replace(/\.[^.]+$/,''));if(text.trim())notify(`Imported ${file.name} · ${fmt(text.length)} characters extracted.`);
    }catch(err){console.error(err);notify(friendlyError(err,ext),true);}
    finally{$('importBtn').disabled=false;$('importBtn').textContent='＋ Import file';fileInput.value='';}
  }
  async function exportAs(type){
    const text=cleanText(editor.value),name=cleanName();if(!text.trim()){notify('There is no text to export yet.',true);return;}
    try{
      if(type==='txt'||type==='md'){download(new Blob([text],{type:type==='md'?'text/markdown;charset=utf-8':'text/plain;charset=utf-8'}),`${name}.${type}`);}
      else if(type==='docx'){
        await ensureLib('docx');const {Document,Packer,Paragraph}=window.docx;const paragraphs=text.split('\n').map(line=>new Paragraph({children:[new window.docx.TextRun(line.replace(/\t/g,'    '))]}));const doc=new Document({sections:[{properties:{},children:paragraphs}]});download(await Packer.toBlob(doc),`${name}.docx`);
      }else if(type==='pdf'){
        if(/[^\u0009\u000A\u0020-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u2122]/.test(text)){notify('PDF export supports Latin text only. Use DOCX export for other scripts.',true);return;}
        await ensureLib('pdf-export');const {jsPDF}=window.jspdf;const pdf=new jsPDF({unit:'pt',format:'a4'});const margin=48,width=pdf.internal.pageSize.getWidth()-margin*2,lineHeight=17;let y=margin;pdf.setFont('helvetica','normal');pdf.setFontSize(11);
        for(const paragraph of text.replace(/\t/g,'    ').split('\n')){const lines=pdf.splitTextToSize(paragraph||' ',width);for(const line of lines){if(y>pdf.internal.pageSize.getHeight()-margin){pdf.addPage();y=margin;}pdf.text(line,margin,y);y+=lineHeight;}y+=5;}pdf.save(`${name}.pdf`);
      }
      $('exportMenu').hidden=true;notify(`Exported ${name}.${type}`);
    }catch(err){console.error(err);notify(err.message||'Export failed. Please try again.',true);}
  }
  editor.addEventListener('input',render);$('docName').addEventListener('input',render);
  $('importBtn').addEventListener('click',()=>fileInput.click());fileInput.addEventListener('change',e=>importFile(e.target.files[0]));
  $('exportBtn').addEventListener('click',e=>{e.stopPropagation();$('exportMenu').hidden=!$('exportMenu').hidden;});document.querySelectorAll('[data-export]').forEach(b=>b.addEventListener('click',()=>exportAs(b.dataset.export)));document.addEventListener('click',e=>{if(!e.target.closest('.export-wrap'))$('exportMenu').hidden=true;});
  $('copyBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(editor.value);notify('Document copied to clipboard.');}catch{editor.select();document.execCommand('copy');notify('Document copied to clipboard.');}});
  $('clearBtn').addEventListener('click',()=>{if(!editor.value)return;if(confirm('Clear all writing in this document?')){setDocument('',$('docName').value);notify('Editor cleared.');}});
  function applyTheme(dark){document.body.classList.toggle('dark',dark);$('themeBtn').textContent=dark?'☼':'◐';const m=document.querySelector('meta[name=theme-color]');if(m)m.content=dark?'#14171d':'#f7f8fa';}
  $('themeBtn').addEventListener('click',()=>applyTheme(!document.body.classList.contains('dark')));
  applyTheme(!!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches));
  try{const saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');if(saved&&typeof saved.text==='string'){setDocument(saved.text,saved.name);notify('Restored this tab’s writing session.');}else render();}catch{render();}
  if('serviceWorker' in navigator && location.protocol.startsWith('http'))window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
})();
