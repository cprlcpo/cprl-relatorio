/* CPR-L: PDF generated locally from the last confirmed saved report. */
(function () {
  'use strict';
  let fontFiles;
  async function create(report) {
    const { PDFDocument, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    if(!fontFiles)fontFiles=Promise.all(['Regular','Bold'].map(async weight=>{const response=await fetch('fonts/LiberationSans-'+weight+'.ttf');if(!response.ok)throw new Error('Fonte indisponível');return response.arrayBuffer();})).catch(error=>{fontFiles=null;throw error;});
    const files=await fontFiles;
    const regular = await doc.embedFont(files[0],{subset:true});
    const bold = await doc.embedFont(files[1],{subset:true});
    const coffee = rgb(29/255,36/255,33/255), khaki = rgb(130/255,108/255,55/255), ink = rgb(44/255,54/255,49/255), pale = rgb(245/255,244/255,239/255);
    const width=595.28, height=841.89, margin=44, content=width-2*margin, bottom=58;
    let page, y, pages=[];
    const characters=new Set(regular.getCharacterSet());
    const clean = value => Array.from(String(value ?? '').normalize('NFC')).map(c => {
      if(c==='\t')return '    ';
      if(c==='\n'||c==='\r')return c;
      if(c.charCodeAt(0)<32)return ''; 
      return characters.has(c.codePointAt(0))?c:'?';
    }).join('');
    const draw=(text,x,at,size=10,font=regular,color=ink)=>page.drawText(clean(text),{x,y:at,size,font,color});
    const wrap=(value,size=10,font=regular,max=content)=>{
      const lines=[];
      for(const paragraph of clean(value).replace(/\r/g,'').split('\n')){
        let line='';
        for(const word of paragraph.split(/\s+/).filter(Boolean)){
          if(font.widthOfTextAtSize(line?line+' '+word:word,size)<=max){line=line?line+' '+word:word;continue;}
          if(line){lines.push(line);line='';}
          let chunk='';
          for(const c of word){if(chunk&&font.widthOfTextAtSize(chunk+c,size)>max){lines.push(chunk);chunk='';}chunk+=c;}
          line=chunk;
        }
        lines.push(line);
      }
      return lines;
    };
    const fmtData=t=>{try{const d=new Date(t);if(isNaN(d))return '';const o={timeZone:'America/Bahia'};return d.toLocaleDateString('pt-BR',o)+' às '+d.toLocaleTimeString('pt-BR',{...o,hour:'2-digit',minute:'2-digit'});}catch(e){return '';}};
    const env=report.envio||{};
    const envioTxt=env.por?('Enviado por: '+env.por+(env.matricula?' · Matrícula '+env.matricula:'')+(env.em?' — em '+fmtData(env.em):'')):'';
    const envioLinhas=envioTxt?[envioTxt].concat(env.versao>1&&env.atualizado_em?['Última atualização: '+fmtData(env.atualizado_em)+(env.editado_por?' — por '+env.editado_por:'')+' (versão '+env.versao+')']:[]):[];
    function newPage(){
      page=doc.addPage([width,height]);pages.push(page);
      page.drawRectangle({x:0,y:height-98,width,height:98,color:coffee});
      draw('POLÍCIA MILITAR DA BAHIA',margin,height-31,10,bold,rgb(1,1,1));
      draw('COMANDO DE POLICIAMENTO DA REGIÃO LESTE',margin,height-49,11,bold,rgb(1,1,1));
      draw('CPR-L  |  Região Maria Quitéria',margin,height-69,10,regular,rgb(.88,.85,.77));
      draw('RELATÓRIO DE SERVIÇO',margin,height-124,17,bold,coffee);
      const protocol=wrap('Protocolo: '+report.id+'  |  Versão: '+report.version,8,regular);
      y=height-142;protocol.forEach(line=>{draw(line,margin,y,8,regular,khaki);y-=11;});
      if(envioTxt){y-=3;page.drawRectangle({x:margin,y:y-6-(envioLinhas.length-1)*12,width:content,height:18+(envioLinhas.length-1)*12,color:pale});envioLinhas.forEach((line,i)=>{draw(line,margin+8,y,9,i?regular:bold,coffee);y-=12;});y-=6;}
      y-=17;
    }
    function ensure(space){if(y-space<bottom)newPage();}
    function section(title){ensure(115);page.drawRectangle({x:margin,y:y-7,width:content,height:24,color:pale});draw(title.toUpperCase(),margin+9,y+1,10,bold,coffee);y-=32;}
    function field(label,value){
      if(value===undefined||value===null||String(value).trim()==='')return;
      const labelLines=wrap(label.toUpperCase(),8,bold), lines=wrap(value,10);
      ensure(labelLines.length*11+Math.min(lines.length,4)*14+12);
      labelLines.forEach(line=>{draw(line,margin,y,8,bold,khaki);y-=11;});
      lines.forEach((line,i)=>{if(y-14<bottom){newPage();draw(label.toUpperCase()+' (CONTINUAÇÃO)',margin,y,8,bold,khaki);y-=13;}draw(line,margin,y);y-=14;});y-=9;
    }
    function person(title,rank,name,registration){field(title,[rank,name].filter(Boolean).join(' ')+' | Matrícula: '+(registration||''));}
    const f=report.data.fields, records=report.data.records||{};
    function patrolMembers(prefix=''){
      if(f[prefix+'Há patrulheiro']!=='Sim')return;
      const indices=[1,...Object.keys(f).flatMap(key=>{const match=key.match(new RegExp('^'+prefix+'Patrulheiro (\\d+) — Nome$'));return match?[Number(match[1])]:[];})].sort((a,b)=>a-b);
      indices.forEach(i=>{const key=prefix+'Patrulheiro'+(i===1?'':' '+i)+' — ';person('Patrulheiro '+i,f[key+'Posto/graduação'],f[key+'Nome'],f[key+'Matrícula']);});
    }
    newPage();section('Identificação do serviço');
    field('Data do serviço',(f['Data do serviço']||'').split('-').reverse().join('/'));
    ['Turno','Função','Modalidade','Unidade'].forEach(k=>field(k,f[k]));
    person('Oficial responsável',f['Posto do oficial'],f.Oficial,f['Matrícula']);
    if(f['Função']!=='Operação Força Leste')field('Há Superior de Dia',f['Há Superior de Dia']||(f['Função']==='Adjunto ao Superior de Dia'?'Sim':'Não'));
    if(f['Há Superior de Dia']==='Sim'||f['Função']==='Adjunto ao Superior de Dia'){
      section('Superior de Dia');
      person('Superior de Dia',f['Superior de Dia — Posto'],f['Superior de Dia — Nome'],f['Superior de Dia — Matrícula']);
      if(f['Superior de Dia — VTR — Prefixo'])field('VTR do Superior de Dia — Prefixo',f['Superior de Dia — VTR — Prefixo']);
      if(f['Superior de Dia — Motorista — Nome']){person('Motorista',f['Superior de Dia — Motorista — Graduação'],f['Superior de Dia — Motorista — Nome'],f['Superior de Dia — Motorista — Matrícula']);patrolMembers('Superior de Dia — ');}
    }
    section('Guarnição e assunção');
    field('VTR — Prefixo',f['VTR — Prefixo']);
    person('Motorista',f['Motorista — Graduação'],f['Motorista — Nome'],f['Motorista — Matrícula']);
    patrolMembers();
    field('Serviço assumido conforme a escala?',f['Conforme a escala']);
    if(f['Conforme a escala']==='Não')field('Ajuste da escala',f['Ajuste da escala']);
    if(f['Função']==='Operação Força Leste'){
      section('Produtividade');
      const PROD=window.CPRL_PRODUTIVIDADE||[['Intervenções (total)','Quantidade de intervenções no total'],['Notificações extraídas','Quantidade de notificações extraídas'],['Pessoas abordadas','Quantidade de pessoas abordadas'],['Equipamentos sonoros apreendidos','Quantidade de apreensões de equipamento sonoro'],['Pessoas conduzidas à Delegacia','Quantidade de pessoas conduzidas à Delegacia'],['TCOs lavrados','Quantidade de TCOs lavrados'],['Armas de fogo apreendidas','Quantidade de apreensão de arma de fogo'],['Apreensões de droga','Quantidade de apreensão de droga']];
      PROD.forEach(([k,label])=>field(label,f['Produtividade — '+k]||'0'));
      const tcos=Object.keys(f).filter(k=>/^TCO \d+ — Nº da ocorrência$/.test(k)).sort((a,b)=>parseInt(a.slice(4))-parseInt(b.slice(4))).map(k=>'TCO '+parseInt(k.slice(4))+': '+f[k]);
      if(tcos.length)field('Números das ocorrências dos TCOs',tcos.join('\n'));
    }
    for(const title of ['Alterações administrativas','Comunicação e/ou informação','Pontos positivos','Dificuldades e sugestões']){
      section(title);
      const rows=f[title]==='Sim'?(records[title]||[]):[];
      if(!rows.length)field('Registro','Sem registro.');
      rows.forEach((row,i)=>{ensure(60);draw('Registro '+(i+1),margin,y,10,bold,coffee);y-=21;Object.entries(row).forEach(([k,v])=>field(k,v));});
    }
    if(f['Função']!=='Operação Força Leste'){
    section('Pendências ao encerrar o turno');
    if(f['Há pendências']==='Sim'){field('Pendência',f['Pendência']);field('Setor ou unidade acionada',f['Setor acionado']);}else field('Situação','Sem pendências.');
    }
    pages.forEach((p,i)=>{page=p;page.drawLine({start:{x:margin,y:42},end:{x:width-margin,y:42},thickness:.5,color:khaki});draw('CPR-L | Relatório de serviço'+(env.por?' · Enviado por '+env.por+(env.em?' em '+fmtData(env.em):''):''),margin,28,8,regular,khaki);const label='Página '+(i+1)+' de '+pages.length;draw(label,width-margin-regular.widthOfTextAtSize(label,8),28,8,regular,khaki);});
    doc.setTitle('CPR-L | Relatório de serviço | '+f['Data do serviço']);doc.setAuthor('Comando de Policiamento da Região Leste');doc.setSubject('Relatório de serviço - protocolo '+report.id);
    return doc.save();
  }
  window.CPRLReportPdf={create};
})();
