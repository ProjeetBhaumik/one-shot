import {workspaceKey,workspaceKinds,workspaceConfig,readWorkspace,writeWorkspace,makeRecord,updateRecord,possibleDuplicate,parseAIRecords,planImport,backupWorkspace,restoreWorkspace,workspaceFollowupPrompt,researchWarnings,comparisonCurrencies,compareCosts} from './workspace.js';
import {assistantFor} from './shot-workflows.js';

export function initWorkspace({runWorkflow}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('workspace-dialog'), tabs=byId('workspace-tabs'), list=byId('workspace-list'), editor=byId('workspace-editor'), importPanel=byId('workspace-import-panel');
  const notice=byId('workspace-status'), editorNotice=byId('workspace-editor-status'), importNotice=byId('workspace-import-status'), importText=byId('workspace-import-text');
  const filter=byId('workspace-filter'), statusFilter=byId('workspace-status-filter'), compare=byId('workspace-compare');
  const recheck=byId('workspace-recheck'),recheckLabel=byId('workspace-recheck-label');
  const followup=byId('workspace-followup-panel'),followupActions=byId('workspace-followup-actions'),followupText=byId('workspace-followup-text'),followupStatus=byId('workspace-followup-status');
  function clearFollowup(){followup.hidden=true;followupText.value='';followupStatus.textContent='';}
  let kind='jobs', editing=null, pending=null, checked=new Set();
  const costPanel=byId('workspace-cost-panel');
  let costState=null;
  function clearCosts(){costState=null;costPanel.hidden=true;costPanel.replaceChildren();byId('workspace-cost-start').hidden=true;}
  const params=()=>workspaceConfig(kind);
  function element(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
  function button(text,action,cls='text-button'){const el=element('button',text,cls);el.type='button';el.addEventListener('click',action);return el;}
  function load(){return readWorkspace(localStorage);}
  function showError(target,error){target.textContent=error instanceof Error?error.message:'Workspace unavailable.';}
  function clearEditor(){editing=null;editor.reset();editor.hidden=true;editorNotice.textContent='';}
  function clearImport(){pending=null;importText.value='';importPanel.hidden=true;importNotice.textContent='';byId('workspace-import-preview').replaceChildren();byId('workspace-import-confirm').disabled=true;}
  function confirmDiscard(){return (editor.hidden&&importPanel.hidden)||window.confirm('Discard the unsaved workspace form?');}
  function options(select,values,all=false){select.replaceChildren(...(all?['All statuses',...values]:values).map(value=>new Option(value,all&&value==='All statuses'?'':value)));}
  function setKind(next){
    if(!workspaceConfig(next))return;
    kind=next;checked=new Set();clearCosts();filter.value='';recheck.checked=false;recheckLabel.hidden=kind==='cv';clearEditor();clearImport();notice.textContent='';
    const c=params();
    byId('workspace-kind-title').textContent=c.label;
    byId('workspace-run').textContent=kind==='jobs'?'Find more jobs':kind==='cv'?'Run a CV review':kind==='shopping'?'Research products':'Find holidays';
    for(const key of ['title','source','location','cost','reference']){
      byId('workspace-label-'+key).textContent=c[key]??'';
      editor.elements[key].closest('label').hidden=!c[key];
    }
    editor.elements.source.required=kind==='jobs';
    options(editor.elements.status,c.statuses);options(statusFilter,c.statuses,true);
    tabs.replaceChildren(...workspaceKinds.map(value=>{
      const tab=button(workspaceConfig(value).label,()=>{if(value!==kind&&confirmDiscard()){setKind(value);tabs.querySelector('[aria-pressed="true"]').focus();}},'filter');
      tab.setAttribute('aria-pressed',String(value===kind));return tab;
    }));
    render();
  }
  function startEdit(record=null){
    if(!confirmDiscard())return;
    clearImport();editor.reset();editing=record;
    for(const field of ['title','source','location','cost','reference','url','checkedOn','notes','status'])editor.elements[field].value=record?.[field]??(field==='status'?'Saved':'');
    editor.hidden=false;byId('workspace-edit-title').textContent=record?'Edit saved entry':'Add an entry';editorNotice.textContent='';editor.elements.title.focus();
  }
  function remove(record){
    if(!window.confirm('Remove this record from your browser?'))return;
    try{const latest=load();if(JSON.stringify(latest.find(r=>r.id===record.id))!==JSON.stringify(record))throw new Error('This record changed. Reopen it before deleting.');
      writeWorkspace(localStorage,latest.filter(r=>r.id!==record.id));checked.delete(record.id);if(editing?.id===record.id)clearEditor();render();notice.textContent='Entry removed.';}
    catch(error){showError(notice,error);}
  }
  function renderComparison(records){
    const selected=records.filter(r=>checked.has(r.id));clearFollowup();followupActions.hidden=!selected.length;byId('workspace-selected-count').textContent=selected.length+' selected';compare.hidden=selected.length<2;compare.replaceChildren();
    renderCosts(selected);
    if(compare.hidden)return;
    compare.append(element('h3','Compare selected entries'));
    const table=element('table',undefined,'workspace-comparison-table'), head=element('thead'), header=element('tr');header.append(element('th','Detail'));
    selected.forEach(r=>{const th=element('th',r.title);th.scope='col';header.append(th);});head.append(header);table.append(head);
    const body=element('tbody');const c=params();
    for(const [key,label] of [['source',c.source],['location',c.location],['cost',c.cost],['status','Status'],['checkedOn','Checked date'],['notes','Evidence and notes']]){
      if(!label)continue;const row=element('tr');const th=element('th',label);th.scope='row';row.append(th);selected.forEach(r=>row.append(element('td',r[key]||'Not recorded')));body.append(row);
    }table.append(body);const wrap=element('div',undefined,'workspace-table-wrap');wrap.append(table);compare.append(wrap);
  }
  function renderCosts(selected){
    if(!['shopping','travel'].includes(kind)||!selected.length){clearCosts();return;}
    // Retain entries only while the exact selection and source records remain unchanged.
    const signature=JSON.stringify(selected);
    if(costState?.signature===signature)return;
    clearCosts();costState={signature};costPanel.hidden=false;byId('workspace-cost-start').hidden=false;
    costPanel.append(element('h3','Compare all-in costs'),
      element('p','Enter prices in one currency for the same quantity, dates and inclusions. Include mandatory fees, taxes and delivery or transfers in extras. Use 0 only when none apply. This worksheet is temporary, not saved or sent to AI.','muted'));
    const controls=element('div',undefined,'workspace-cost-controls');
    const currencyLabel=element('label','Common currency'),currency=element('select');
    currency.append(new Option('Choose currency',''),...comparisonCurrencies.map(code=>new Option(code,code)));
    currencyLabel.append(currency);controls.append(currencyLabel);
    function moneyInput(label,container){
      const holder=element('label',label),input=element('input');
      input.type='text';input.inputMode='decimal';input.maxLength=11;input.placeholder='0.00';input.autocomplete='off';
      holder.append(input);container.append(holder);return input;
    }
    const budget=moneyInput('Total budget (optional)',controls);costPanel.append(controls);
    const cards=element('div',undefined,'workspace-cost-cards');
    const entries=selected.map(record=>{
      const card=element('section',undefined,'workspace-cost-card');
      card.append(element('h4',record.title),element('p','Saved price: '+(record.cost||'Not recorded'),'workspace-meta'));
      const fields=element('div',undefined,'workspace-cost-fields');
      const base=moneyInput('Listed price',fields),extras=moneyInput('Additional costs',fields),discount=moneyInput('Discounts',fields);
      card.append(fields);const result=element('p','Enter the amounts.','workspace-cost-result');card.append(result);cards.append(card);
      return {base,extras,discount,result};
    });
    costPanel.append(cards);
    const status=element('p','','workspace-cost-status');status.setAttribute('role','status');costPanel.append(status);
    function calculate(){
      entries.forEach(entry=>{entry.result.textContent='Enter the amounts.';});
      status.textContent='';
      if(!currency.value){status.textContent='Choose a common currency first.';return;}
      try{
        const {rows,complete}=compareCosts(currency.value,budget.value,entries.map(({base,extras,discount})=>({base:base.value,extras:extras.value,discount:discount.value})));
        const format=value=>new Intl.NumberFormat(undefined,{style:'currency',currency:currency.value}).format(value/100);
        rows.forEach((row,i)=>{
          if(row.error){entries[i].result.textContent=row.error;return;}
          const parts=['All-in total: '+format(row.total)];
          if(row.headroom!==null)parts.push(row.headroom<0?format(-row.headroom)+' over budget':format(row.headroom)+' under budget');
          if(complete&&rows.length>1)parts.push(row.difference===0?(rows.filter(candidate=>candidate.difference===0).length>1?'Joint lowest cost':'Lowest cost'):'+'+format(row.difference)+' vs lowest');
          entries[i].result.textContent=parts.join(' · ');
        });
        if(!complete)status.textContent='Complete every option before comparing lowest cost.';
        else status.textContent='Based only on your inputs. Check terms, availability and like-for-like inclusions before deciding.';
      }catch(error){showError(status,error);}
    }
    for(const input of [currency,budget,...entries.flatMap(({base,extras,discount})=>[base,extras,discount])])input.addEventListener('input',calculate);
    calculate();
  }
  function render(){
    list.replaceChildren();let records;
    try{records=load().filter(r=>r.kind===kind);}catch(error){showError(notice,error);byId('workspace-count').textContent='';compare.hidden=true;followupActions.hidden=true;clearFollowup();clearCosts();return;}
    checked=new Set([...checked].filter(id=>records.some(r=>r.id===id)));
    const query=filter.value.trim().toLowerCase();const status=statusFilter.value;
    const needsRecheck=new Set(records.filter(r=>researchWarnings(r).length).map(r=>r.id));
    byId('workspace-recheck-count').textContent='('+needsRecheck.size+')';
    const visible=records.filter(r=>(!recheck.checked||needsRecheck.has(r.id))&&(!status||r.status===status)&&(!query||[r.title,r.source,r.location,r.notes,r.reference,r.cost].some(value=>value.toLowerCase().includes(query))))
      .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    // A filtered-out record must not be silently included in a copied follow-up.
    checked=new Set([...checked].filter(id=>visible.some(r=>r.id===id)));
    byId('workspace-count').textContent=visible.length+' of '+records.length+' saved';
    if(!visible.length)list.append(element('p',records.length?'No entries match these filters.':'Nothing saved yet. Add an entry or import the results from your AI.','muted'));
    for(const record of visible){
      const card=element('article',undefined,'workspace-record');
      const top=element('div',undefined,'workspace-record-top');top.append(element('h3',record.title),element('span',record.status,'workspace-state'));card.append(top);
      const meta=[record.source,record.location,record.cost].filter(Boolean).join(' · ');if(meta)card.append(element('p',meta,'workspace-meta'));
      if(record.reference)card.append(element('p','Reference: '+record.reference,'workspace-meta'));
      card.append(element('p',record.checkedOn?'Checked date supplied: '+record.checkedOn:'Not independently verified','workspace-meta'));
      const warnings=researchWarnings(record);if(warnings.length)card.append(element('p','Recheck: '+warnings.join(' · '),'workspace-warning'));
      if(record.notes)card.append(element('p',record.notes,'workspace-notes'));
      const actions=element('div',undefined,'workspace-record-actions');
      if(record.url){const link=element('a','Open source','text-button');link.href=record.url;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);}
      actions.append(button('Edit',()=>startEdit(record)),button('Remove',()=>remove(record)));
      const label=element('label',undefined,'workspace-select');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=checked.has(record.id);checkbox.setAttribute('aria-label','Select '+record.title);label.append(checkbox,document.createTextNode('Select'));
      checkbox.addEventListener('change',()=>{
        if(checkbox.checked&&checked.size>=4){checkbox.checked=false;notice.textContent='Select up to four entries.';return;}
        if(checkbox.checked)checked.add(record.id);else checked.delete(record.id);renderComparison(records);
      });actions.append(label);card.append(actions);list.append(card);
    }
    renderComparison(records);
  }
  editor.addEventListener('submit',event=>{
    event.preventDefault();editorNotice.textContent='';
    try{
      const raw=Object.fromEntries(new FormData(editor));const records=load();
      const entry=makeRecord(kind,raw,editing?.id??crypto.randomUUID());
      const duplicate=records.find(r=>r.id!==editing?.id&&possibleDuplicate(r,entry));
      if(duplicate&&!window.confirm('Possible duplicate: '+duplicate.title+'. Save as a separate entry anyway?'))return;
      const updated=editing?updateRecord(records,editing,raw):[...records,entry];writeWorkspace(localStorage,updated);
      clearEditor();render();notice.textContent='Entry saved on this browser.';byId('workspace-add').focus();
    }catch(error){showError(editorNotice,error);}
  });
  byId('workspace-add').addEventListener('click',()=>startEdit());
  byId('workspace-editor-cancel').addEventListener('click',()=>{clearEditor();byId('workspace-add').focus();});
  byId('workspace-import').addEventListener('click',()=>{if(!confirmDiscard())return;clearEditor();clearImport();importPanel.hidden=false;importText.focus();});
  byId('workspace-import-cancel').addEventListener('click',()=>{clearImport();byId('workspace-import').focus();});
  importText.addEventListener('input',()=>{pending=null;byId('workspace-import-confirm').disabled=true;byId('workspace-import-preview').replaceChildren();importNotice.textContent='';});
  function previewImport(){
    pending=null;byId('workspace-import-confirm').disabled=true;const preview=byId('workspace-import-preview');preview.replaceChildren();
    try{
      const parsed=parseAIRecords(kind,importText.value);const plan=planImport(load(),parsed);pending={text:importText.value,parsed,plan};
      importNotice.textContent=plan.added.length+' new, '+plan.duplicates.length+' possible duplicates skipped. Check each entry before saving.';
      for(const item of plan.added){const li=element('li');li.append(element('strong',item.title),element('span',[item.source,item.location,item.cost,item.reference,item.checkedOn,item.url,item.notes].filter(Boolean).join(' · ')));const warnings=researchWarnings(item);if(warnings.length)li.append(element('span','Recheck: '+warnings.join(' · '),'workspace-warning'));preview.append(li);}
      for(const {item,match} of plan.duplicates)preview.append(element('li','Skipped possible duplicate: '+item.title+' / '+match.title));
      byId('workspace-import-confirm').disabled=!plan.added.length;
    }catch(error){showError(importNotice,error);}
  }
  byId('workspace-preview').addEventListener('click',previewImport);
  byId('workspace-import-confirm').addEventListener('click',()=>{
    if(!pending||pending.text!==importText.value)return;
    try{
      const records=load(),plan=planImport(records,pending.parsed);
      if(JSON.stringify(plan)!==JSON.stringify(pending.plan)){previewImport();importNotice.textContent='Saved records changed. Review the updated preview before importing.';return;}
      const newRecords=plan.added.map(item=>makeRecord(kind,item,crypto.randomUUID()));writeWorkspace(localStorage,[...records,...newRecords]);
      clearImport();render();notice.textContent=newRecords.length+' entries saved. '+plan.duplicates.length+' possible duplicates skipped; imported entries are marked Saved.';byId('workspace-import').focus();
    }catch(error){showError(importNotice,error);}
  });
  byId('workspace-cost-start').addEventListener('click',()=>{if(!costPanel.hidden){costPanel.querySelector('select')?.focus();}});
  byId('workspace-followup-start').addEventListener('click',()=>{
    try{
      followupText.value=workspaceFollowupPrompt(kind,load().filter(r=>r.kind===kind&&checked.has(r.id)));
      const assistant=assistantFor(byId('assistant-select').value),link=byId('workspace-followup-open');
      link.href=assistant.href;link.textContent='Open '+assistant.name;followup.hidden=false;followupStatus.textContent='';followupText.focus();
    }catch(error){showError(notice,error);}
  });
  byId('workspace-followup-copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(followupText.value);followupStatus.textContent='Copied. Open your AI and paste the prompt.';}
    catch{followupText.focus();followupText.select();followupStatus.textContent='Copy the selected text manually.';}
  });
  byId('workspace-followup-close').addEventListener('click',()=>{clearFollowup();byId('workspace-followup-start').focus();});
  filter.addEventListener('input',render);statusFilter.addEventListener('change',render);recheck.addEventListener('change',render);
  byId('workspace-export').addEventListener('click',()=>{
    try{const blob=new Blob([backupWorkspace(load())],{type:'application/json'});const url=URL.createObjectURL(blob);const link=element('a');link.href=url;link.download='one-shot-workspace-backup.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice.textContent='Private backup downloaded. Store it safely.';}catch(error){showError(notice,error);}
  });
  const backupInput=byId('workspace-backup-file');byId('workspace-restore').addEventListener('click',()=>backupInput.click());
  backupInput.addEventListener('change',async()=>{
    try{const file=backupInput.files?.[0];if(!file)return;if(file.size>2000000)throw new Error('Backup exceeds 2 MB.');const text=await file.text();
      const result=restoreWorkspace(load(),text);if(!window.confirm('Restore '+result.added+' entries? Existing IDs will be skipped.'))return;
      writeWorkspace(localStorage,result.records);render();notice.textContent=result.added+' restored; '+result.skipped+' existing IDs skipped.';
    }catch(error){showError(notice,error);}finally{backupInput.value='';}
  });
  byId('workspace-run').addEventListener('click',()=>{if(!confirmDiscard())return;const id=params().shot;clearEditor();clearImport();dialog.close();runWorkflow(id);});
  byId('workspace-close').addEventListener('click',()=>{if(confirmDiscard())dialog.close();});
  dialog.addEventListener('cancel',event=>{if(!confirmDiscard())event.preventDefault();});
  dialog.addEventListener('close',()=>{clearEditor();clearImport();checked.clear();clearFollowup();clearCosts();followupActions.hidden=true;list.replaceChildren();compare.replaceChildren();notice.textContent='';});
  window.addEventListener('storage',event=>{if(dialog.open&&(event.key===workspaceKey||event.key===null))render();});
  return {open(next=kind){setKind(next);if(!dialog.open)dialog.showModal();}};
}
