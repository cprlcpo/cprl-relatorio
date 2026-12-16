/* Extraction follows the normalization, explicit-label and evidence approach
   of lib/operational.ts in CPR-L / Eleições — Ocorrências, adapted to service reports. */
(function(){
'use strict';
const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function extractServiceText(text,unitNames){
 const lines=text.replace(/\r/g,'').split('\n').map(x=>x.replace(/^[\s*▪️•\-]+/,'').replace(/\*/g,'').trim()).filter(Boolean),candidates=[],warnings=[];
 const tagged=labels=>lines.filter(line=>{const i=line.indexOf(':');return i>0&&labels.map(normalize).includes(normalize(line.slice(0,i)))});
 const capture=(field,labels,convert=x=>x)=>{const hits=tagged(labels);if(!hits.length)return;const values=hits.map(line=>({value:convert(line.slice(line.indexOf(':')+1).trim()),quote:line}));if(values.some(x=>!x.value)||new Set(values.map(x=>x.value)).size!==1){warnings.push('Confira manualmente: '+field+' (valor não reconhecido ou contraditório).');return;}candidates.push({field,...values[0]});};
 const match=(v,opts)=>{const found=opts.filter(x=>normalize(x)===normalize(v));return found.length===1?found[0]:''};
 capture('Data do serviço',['Data do serviço','Data de início do serviço'],v=>{const m=v.match(/^(\d{2})[/.](\d{2})[/.](20\d{2})$/);const value=m?`${m[3]}-${m[2]}-${m[1]}`:v;const date=new Date(value);return /^20\d{2}-\d{2}-\d{2}$/.test(value)&&!isNaN(date)&&date.toISOString().slice(0,10)===value?value:'';});
 capture('Turno',['Turno','Turno de serviço'],v=>match(v,['Diurno — 07h às 19h','Noturno — 19h às 07h','16h às 00h','19h às 03h'])||({diurno:'Diurno — 07h às 19h',noturno:'Noturno — 19h às 07h'})[normalize(v)]||'');
 capture('Função',['Função'],v=>match(v,['Coordenador Regional','Adjunto ao Superior de Dia','Operação Força Leste']));
 for(const [k,label] of (window.CPRL_PRODUTIVIDADE||[]))capture('Produtividade — '+k,['Produtividade — '+k,label],v=>/^\d{1,5}$/.test(v)?v:'');
 capture('Modalidade',['Modalidade','Tipo de serviço'],v=>match(v,['Ordinário','Extraordinário']));
 capture('Unidade',['Unidade','UOPM'],v=>match(v,unitNames));
 const posts=['Cel PM','Ten Cel PM','Maj PM','Cap PM','Ten PM'],grades=['Subten PM','1º Sgt PM','Cb PM','Sd PM'];
 capture('Posto do oficial',['Posto do oficial','Posto do coordenador'],v=>match(v,posts.concat(['Asp Of PM'])));
 capture('Oficial',['Oficial','Nome completo do oficial','Nome do coordenador']);
 capture('Matrícula',['Matrícula','Matrícula do oficial','Matrícula do coordenador'],v=>/^\d{1,15}$/.test(v)?v:'');
 capture('VTR — Prefixo',['VTR — Prefixo','Prefixo da VTR','Prefixo da viatura','VTR']);
 for(const role of ['Motorista','Patrulheiro']){
  capture(role+' — '+(role==='Motorista'?'Graduação':'Posto/graduação'),[role+' — '+(role==='Motorista'?'Graduação':'Posto/graduação'),(role==='Motorista'?'Graduação':'Posto/graduação')+' do '+role.toLowerCase()],v=>match(v,role==='Motorista'?grades:posts.concat(grades,['Asp Of PM'])));
  capture(role+' — Nome',[role+' — Nome','Nome do '+role.toLowerCase()]);capture(role+' — Matrícula',[role+' — Matrícula','Matrícula do '+role.toLowerCase()],v=>/^\d{1,15}$/.test(v)?v:'');
 }
 for(const k of ['Superior de Dia — Posto','Superior de Dia — Nome','Superior de Dia — Matrícula','Superior de Dia — Motorista — Graduação','Superior de Dia — Motorista — Nome','Superior de Dia — Motorista — Matrícula','Superior de Dia — Patrulheiro — Posto/graduação','Superior de Dia — Patrulheiro — Nome','Superior de Dia — Patrulheiro — Matrícula'])capture(k,[k],v=>k.endsWith('Matrícula')?(/^\d{1,15}$/.test(v)?v:''):k.endsWith('Graduação')?match(v,grades):k.endsWith('Posto')?match(v,posts):k.endsWith('Posto/graduação')?match(v,posts.concat(grades,['Asp Of PM'])):v);
 for(const k of ['Conforme a escala','Há patrulheiro','Há pendências','Há Superior de Dia','Superior de Dia — Há patrulheiro'])capture(k,[k],v=>match(v,['Sim','Não']));
 for(const k of ['Ajuste da escala','Pendência','Setor acionado'])capture(k,[k]);
 const categories=[['Alterações administrativas',['Tipo de alteração','Horário','Local / unidade','Militar envolvido — posto/graduação e nome','Descrição objetiva','Providência adotada']],['Comunicação e/ou informação',['Assunto','Local / unidade relacionada','Informação objetiva','Ação realizada']],['Pontos positivos',['Prática ou atuação observada','Unidade / equipe envolvida','Benefício para o serviço','Como repetir ou manter a prática']],['Dificuldades e sugestões',['Dificuldade encontrada','Efeito sobre o serviço','Solução tentada','Sugestão de melhoria']]];
 let category='',record=null;const records=[];
 for(const line of lines){const section=categories.find(([name])=>normalize(line.replace(/:$/,''))===normalize(name));if(section){category=section[0];record=null;continue;}if(!category)continue;const i=line.indexOf(':');if(i<1)continue;const labels=categories.find(([name])=>name===category)[1];const key=labels.find(k=>normalize(k)===normalize(line.slice(0,i)));const value=line.slice(i+1).trim();if(!key||!value)continue;if(!record||record.values[key]){record={category,values:{},quotes:[]};records.push(record);}record.values[key]=value;record.quotes.push(line);}
 if(!candidates.length&&!records.length)warnings.push('Não identifiquei campos com rótulos explícitos. Preencha manualmente; o texto foi mantido.');
 return {candidates,records,warnings};
}
window.CPRLServiceExtraction={extract:extractServiceText};
const tools=document.createElement('div');tools.className='sync-tools';info.before(tools);tools.append(info);const refresh=document.createElement('button');refresh.type='button';refresh.className='secondary';refresh.textContent='Atualizar unidades';tools.append(refresh);refresh.onclick=async()=>{refresh.disabled=true;try{if(await refreshConfiguration())await resumeLoad();}finally{refresh.disabled=false;}};
// An initial connection failure must not prevent loading the intended report after retry.
let restoredId='';const originalRestore=restore;restore=function(report){originalRestore(report);restoredId=report.id;source.value=report.data.fields['Texto original do extrato']||'';};async function resumeLoad(){if(current.id&&restoredId!==current.id){try{current.token=new URLSearchParams(location.hash.replace(/^#/,'' )).get('chave')||'';restore(await call('readReport',current.id,current.token));restoredId=current.id;}catch(e){ready=false;info.textContent=e.message;}}}
setInterval(async()=>{if(!document.hidden&&await refreshConfiguration())await resumeLoad();},60000);
form.querySelectorAll('input[pattern="[0-9]+"]' ).forEach(el=>el.maxLength=15);
form.querySelectorAll('input:not([type=radio]):not([type=date]):not([type=hidden]),textarea').forEach(el=>el.maxLength=4000);
form.querySelectorAll('input[pattern="[0-9]+"]' ).forEach(el=>el.maxLength=15);
function wireFields(){form.querySelectorAll('input,select,textarea').forEach((el,i)=>{if(!el.id)el.id='report-input-'+i;const label=el.parentElement.querySelector(':scope > label');if(label&&!label.contains(el))label.htmlFor=el.id;if(el.tagName==='TEXTAREA'||el.type==='text')el.maxLength=el.pattern==='[0-9]+'?15:4000;});}wireFields();new MutationObserver(wireFields).observe(document.getElementById('blocks'),{childList:true,subtree:true});
const source=document.getElementById('source-text');let extractionText='';const reviewed=new Set();form.addEventListener('change',e=>{if(e.isTrusted&&e.target.name)reviewed.add(e.target.name);});
document.getElementById('next-required').onclick=()=>{const el=[...form.querySelectorAll('[required]')].find(x=>!x.disabled&&!x.checkValidity());if(el){mark(el,true);el.focus();el.scrollIntoView({behavior:'smooth',block:'center'});}else document.getElementById('extraction-results').textContent='Campos obrigatórios preenchidos. Revise o relatório antes de enviar.';};
document.getElementById('extract-text').onclick=()=>{
 const root=document.getElementById('extraction-results');root.replaceChildren();if(!source.value.trim()){root.textContent='Cole um texto para extrair as informações.';source.focus();return;}extractionText=source.value;
 const result=extractServiceText(extractionText,[...document.getElementById('unidades').options].filter(x=>x.value).map(x=>x.value));const selected=[];
 const describe=(title,value,quote,item,disabled=false)=>{const row=document.createElement('label');row.className='extract-row';const input=document.createElement('input');input.type='checkbox';input.checked=!disabled;input.disabled=disabled;const strong=document.createElement('strong');strong.textContent=title+': '+value;const small=document.createElement('small');small.textContent=(disabled?'Já preenchido: será preservado. ':'')+'Trecho: '+quote;row.append(input,strong,small);root.append(row);selected.push({input,item});};
 result.candidates.forEach(item=>{const el=form.elements[item.field];if(!el)return;const filled=reviewed.has(item.field)||(el instanceof RadioNodeList?false:!!el.value.trim());describe(item.field,item.value,item.quote,item,filled);});
 result.records.forEach(item=>describe(item.category,Object.values(item.values).join(' · '),item.quotes.join('\n'),item));
 result.warnings.forEach(w=>{const p=document.createElement('p');p.className='extract-warning';p.textContent=w;root.append(p);});
 if(!selected.length)return;const apply=document.createElement('button');apply.type='button';apply.textContent='Aplicar campos selecionados';apply.style.marginTop='16px';root.append(apply);
 apply.onclick=()=>{if(source.value!==extractionText){root.textContent='O texto mudou. Clique em Extrair informações novamente.';return;}
 const pending=selected.filter(x=>x.input.checked&&!x.input.disabled&&!reviewed.has(x.item.field)).map(x=>x.item);
 // Parents first, so disabled child controls can open before values are applied.
 const order=['Função','Há Superior de Dia','Superior de Dia — Há patrulheiro','Há patrulheiro','Conforme a escala','Há pendências'];pending.sort((a,b)=>(order.includes(a.field)?order.indexOf(a.field):-1)-(order.includes(b.field)?order.indexOf(b.field):-1));
 for(const field of order){const item=pending.find(x=>x.field===field);if(item){const el=form.elements[field];el.value=item.value;const target=el instanceof RadioNodeList?[...el].find(x=>x.value===item.value):el;target?.dispatchEvent(new Event('change',{bubbles:true}));}}
 let applied=0,skipped=0;for(const item of pending){if(item.category){if(reviewed.has(item.category)&&form.elements[item.category].value==='Não'){skipped++;continue;}const c=configs.find(x=>x.title===item.category),section=document.getElementById(c.id);const radio=section.querySelector('input[value="Sim"]');radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));const entries=section.querySelectorAll('.entry');let entry=entries.length===1&&[...entries[0].querySelectorAll('input,select,textarea')].every(el=>!el.value.trim())?entries[0]:null;if(!entry){add(c,section);entry=section.querySelector('.entry:last-child');}entry.querySelectorAll('input,select,textarea').forEach(el=>{const value=item.values[el.name.split(' | ')[1]];if(value!==undefined){if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===value)){skipped++;return;}el.value=value;applied++;}});continue;}
 if(order.includes(item.field)){applied++;continue;}const el=form.elements[item.field];if(el.disabled||(el.value&&el.value.trim())){skipped++;continue;}el.value=item.value;el.dispatchEvent(new Event('input',{bubbles:true}));applied++;}
 syncSuperior();document.getElementById('source-original').value=extractionText;root.textContent=applied+' informação(ões) aplicada(s). '+(skipped?skipped+' campo(s) preservado(s) ou condicionado(s); confira manualmente. ':'')+'Revise os campos obrigatórios e as situações do turno. Nada foi enviado.';form.dispatchEvent(new Event('input',{bubbles:true}));
 };
};
})();
