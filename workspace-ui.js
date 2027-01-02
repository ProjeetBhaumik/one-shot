import {workspaceKey,workspaceKinds,workspaceConfig,readWorkspace,writeWorkspace,makeRecord,updateRecord,possibleDuplicate,parseAIRecords,planResearchImport,selectNewImports,applyResearchUpdates,maxBackupSize,backupWorkspace,restoreWorkspace,workspaceFollowupPrompt,researchWarnings,comparisonCurrencies,compareCosts,careerTaskBrief,jobContextLimit,workspaceImportRecoveryPrompt} from './workspace.js';
import {assistantFor} from './shot-workflows.js';

export function initWorkspace({runWorkflow}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('workspace-dialog'), tabs=byId('workspace-tabs'), list=byId('workspace-list'), editor=byId('workspace-editor'), importPanel=byId('workspace-import-panel');
  const notice=byId('workspace-status'), editorNotice=byId('workspace-editor-status'), importNotice=byId('workspace-import-status'), importText=byId('workspace-import-text');
  const onlyUpdates=byId('workspace-update-only'),importHelp=byId('workspace-import-help'),importHelper=byId('workspace-import-helper'),helperStatus=byId('workspace-helper-status');
  function refreshHelper(){importHelper.value=workspaceImportRecoveryPrompt(kind,{updatesOnly:onlyUpdates.checked});helperStatus.textContent='';}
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
  function clearImport(){pending=null;importText.value='';onlyUpdates.checked=false;importHelp.open=false;refreshHelper();importPanel.hidden=true;importNotice.textContent='';byId('workspace-import-preview').replaceChildren();byId('workspace-import-confirm').disabled=true;}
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
    byId('workspace-job-cv').hidden=byId('workspace-job-application').hidden=kind!=='jobs'||selected.length!==1;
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
    try{records=load().filter(r=>r.kind===kind);}catch(error){showError(notice,error);byId('workspace-count').textContent='';byId('workspace-repeat').hidden=true;byId('workspace-run-new').hidden=true;byId('workspace-run').className='button primary';compare.hidden=true;followupActions.hidden=true;clearFollowup();clearCosts();return;}
    checked=new Set([...checked].filter(id=>records.some(r=>r.id===id)));
    const query=filter.value.trim().toLowerCase();const status=statusFilter.value;
    const needsRecheck=new Set(records.filter(r=>researchWarnings(r).length).map(r=>r.id));
    byId('workspace-recheck-count').textContent='('+needsRecheck.size+')';
    const visible=records.filter(r=>(!recheck.checked||needsRecheck.has(r.id))&&(!status||r.status===status)&&(!query||[r.title,r.source,r.location,r.notes,r.reference,r.cost].some(value=>value.toLowerCase().includes(query))))
      .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    // A filtered-out record must not be silently included in a copied follow-up.
    checked=new Set([...checked].filter(id=>visible.some(r=>r.id===id)));
    byId('workspace-count').textContent=visible.length+' of '+records.length+' saved';
    const canRepeat=kind==='jobs'&&records.length>0;
    byId('workspace-repeat').hidden=!canRepeat;
    byId('workspace-run-new').hidden=!canRepeat;
    byId('workspace-run').className=canRepeat?'button secondary':'button primary';
    if(kind==='jobs')byId('workspace-run').textContent=canRepeat?'Search without tracker':'Find jobs';
    byId('workspace-repeat-note').textContent='Prepares a prompt with '+Math.min(records.length,jobContextLimit)+' of '+records.length+' tracked jobs (applications and outcomes first; role, company, location, reference and status only). Review before sharing with your AI.';
    if(!visible.length)list.append(element('p',records.length?'No entries match these filters.':'Nothing saved yet. Add an entry or import the results from your AI.','muted'));
    for(const record of visible){
      const card=element('article',undefined,'workspace-record');
      const top=element('div',undefined,'workspace-record-top');top.append(element('h3',record.title));
      if(kind==='jobs'){
        const statusSelect=element('select',undefined,'workspace-status-quick');statusSelect.id='workspace-status-'+record.id;
        statusSelect.setAttribute('aria-label','Application status for '+record.title+' at '+record.source);
        options(statusSelect,params().statuses);statusSelect.value=record.status;
        statusSelect.addEventListener('change',()=>{
          if(!editor.hidden||!importPanel.hidden){statusSelect.value=record.status;notice.textContent='Finish or cancel the current form before changing a status.';return;}
          try{
            const next=statusSelect.value;
            writeWorkspace(localStorage,updateRecord(load(),record,{...record,status:next}));
            render();notice.textContent='Application status saved: '+next+'.';
            (byId(statusSelect.id)??statusFilter).focus();
          }catch(error){statusSelect.value=record.status;showError(notice,error);}
        });top.append(statusSelect);
      }else top.append(element('span',record.status,'workspace-state'));
      card.append(top);
      const meta=[record.source,record.location,record.cost].filter(Boolean).join(' · ');if(meta)card.append(element('p',meta,'workspace-meta'));
      if(record.reference)card.append(element('p','Reference: '+record.reference,'workspace-meta'));
      card.append(element('p',record.checkedOn?'Checked date supplied: '+record.checkedOn:'Not independently verified','workspace-meta'));
      const warnings=researchWarnings(record);if(warnings.length)card.append(element('p','Recheck: '+warnings.join(' · '),'workspace-warning'));
      if(record.notes)card.append(element('p',record.notes,'workspace-notes'));
      if(record.researchHistory.length){
        const history=element('details',undefined,'workspace-research-history');
        history.append(element('summary','Research history ('+record.researchHistory.length+')'));
        for(const entry of record.researchHistory.slice().reverse()){
          const row=element('div',undefined,'workspace-research-entry');
          row.append(element('p',[entry.checkedOn||'Date not recorded',entry.cost||'Cost not confirmed'].join(' · '),'workspace-meta'));
          if(entry.evidence)row.append(element('p',entry.evidence,'workspace-notes'));
          if(entry.url){const link=element('a','Source at time of update','text-button');link.href=entry.url;link.target='_blank';link.rel='noopener noreferrer';row.append(link);}
          history.append(row);
        }
        history.append(button('Clear research history',()=>{
          if(!window.confirm('Remove the saved research history for this entry? The current fields and personal notes will remain.'))return;
          try{
            const latest=load();
            if(JSON.stringify(latest.find(r=>r.id===record.id))!==JSON.stringify(record))throw new Error('This record changed. Reopen it first.');
            writeWorkspace(localStorage,latest.map(r=>r.id===record.id?{...r,researchHistory:[],updatedAt:new Date().toISOString()}:r));
            render();notice.textContent='Research history cleared.';
          }catch(error){showError(notice,error);}
        }));
        card.append(history);
      }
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
  function invalidateImport(){pending=null;byId('workspace-import-confirm').disabled=true;byId('workspace-import-preview').replaceChildren();importNotice.textContent='';}
  importText.addEventListener('input',invalidateImport);
  onlyUpdates.addEventListener('change',()=>{invalidateImport();refreshHelper();});
  byId('workspace-copy-helper').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(importHelper.value);helperStatus.textContent='Copied. Paste into the same AI conversation.';}
    catch{importHelper.focus();importHelper.select();helperStatus.textContent='Copy the selected instructions manually.';}
  });
  function readyToSave(){
    byId('workspace-import-confirm').disabled=!pending||(!pending.newSelected.size&&!pending.selected.size);
    if(pending)importNotice.textContent=pending.newSelected.size+' of '+pending.added.length+' new selected, '+pending.selected.size+' of '+pending.plan.updates.length+' research updates selected, '+(pending.plan.skipped.length+(pending.onlyUpdates?pending.plan.added.length:0))+' ineligible/skipped. Updates remain off until selected.';
  }
  function previewImport(){
    invalidateImport();const preview=byId('workspace-import-preview');
    try{
      const parsed=parseAIRecords(kind,importText.value);const plan=planResearchImport(load(),parsed);
      const added=onlyUpdates.checked?[]:plan.added;
      pending={text:importText.value,parsed,plan,added,onlyUpdates:onlyUpdates.checked,selected:new Set(),newSelected:new Set(added.map((_,index)=>index))};
      for(const [index,item] of added.entries()){
        const li=element('li');
        const label=element('label',undefined,'workspace-checkbox');const box=document.createElement('input');box.type='checkbox';box.checked=true;
        label.append(box,element('strong',item.title+(kind==='jobs'?' at '+item.source:'')));li.append(label);
        box.addEventListener('change',()=>{if(!pending)return;if(box.checked)pending.newSelected.add(index);else pending.newSelected.delete(index);readyToSave();});
        li.append(element('span',[item.source,item.location,item.cost,item.reference,item.checkedOn,item.url,item.notes].filter(Boolean).join(' · ')));
        const warnings=researchWarnings(item);if(warnings.length)li.append(element('span','Recheck: '+warnings.join(' · '),'workspace-warning'));preview.append(li);
      }
      for(const {item,match} of plan.updates){
        const li=element('li',undefined,'workspace-update-preview'),label=element('label',undefined,'workspace-checkbox');
        const checkbox=document.createElement('input');checkbox.type='checkbox';
        label.append(checkbox,document.createTextNode('Update '+match.title));li.append(label);
        li.append(element('span',[match.source,match.location,match.reference].filter(Boolean).join(' · ')),element('span','Status stays '+match.status+'; personal notes stay unchanged.'));
        for(const [field,name] of [['cost',params().cost],['checkedOn','Checked date'],['url','Source']]){
          li.append(element('span',name+': '+(match[field]||'Not recorded')+' → '+(item[field]||'Not confirmed')));
        }
        li.append(element('span','New evidence: '+item.notes));
        checkbox.addEventListener('change',()=>{if(!pending)return;if(checkbox.checked)pending.selected.add(match.id);else pending.selected.delete(match.id);readyToSave();});
        preview.append(li);
      }
      for(const {item,reason} of plan.skipped)preview.append(element('li','Skipped: '+item.title+'. '+reason));
      if(onlyUpdates.checked)for(const item of plan.added)preview.append(element('li','Skipped unmatched entry: '+item.title));
      readyToSave();
    }catch(error){showError(importNotice,error);}
  }
  byId('workspace-preview').addEventListener('click',previewImport);
  byId('workspace-import-confirm').addEventListener('click',()=>{
    if(!pending||pending.text!==importText.value||pending.onlyUpdates!==onlyUpdates.checked)return;
    try{
      const records=load(),plan=planResearchImport(records,pending.parsed);
      if(JSON.stringify(plan)!==JSON.stringify(pending.plan)){previewImport();importNotice.textContent='Saved records changed. Review the updated preview before importing.';return;}
      const updated=applyResearchUpdates(records,plan,[...pending.selected]);
      const newRecords=selectNewImports(plan,[...pending.newSelected]).map(item=>makeRecord(kind,item,crypto.randomUUID()));
      const count=pending.selected.size;const skipped=plan.skipped.length+plan.updates.length-count+plan.added.length-newRecords.length;
      writeWorkspace(localStorage,[...updated,...newRecords]);
      clearImport();render();notice.textContent=newRecords.length+' new entries saved, '+count+' research updates applied, '+skipped+' skipped. Existing statuses and personal notes are unchanged.';byId('workspace-import').focus();
    }catch(error){showError(importNotice,error);}
  });
  byId('workspace-followup-import').addEventListener('click',()=>{
    if(!confirmDiscard())return;
    clearEditor();clearImport();clearFollowup();importPanel.hidden=false;onlyUpdates.checked=true;refreshHelper();importText.focus();
  });
  byId('workspace-cost-start').addEventListener('click',()=>{if(!costPanel.hidden){costPanel.querySelector('select')?.focus();}});
  byId('workspace-followup-start').addEventListener('click',()=>{
    try{
      followupText.value=workspaceFollowupPrompt(kind,load().filter(r=>r.kind===kind&&checked.has(r.id)));
      byId('workspace-followup-import').hidden=kind==='cv';
      const assistant=assistantFor(byId('assistant-select').value),link=byId('workspace-followup-open');
      link.href=assistant.href;link.textContent='Copy & open '+assistant.name;followup.hidden=false;followupStatus.textContent='';followupText.focus();
    }catch(error){showError(notice,error);}
  });
  async function copyFollowup(){
    try{await navigator.clipboard.writeText(followupText.value);followupStatus.textContent='Copied. Open your AI and paste the prompt.';}
    catch{followupText.focus();followupText.select();followupStatus.textContent='Copy the selected text manually.';}
  }
  byId('workspace-followup-copy').addEventListener('click',()=>void copyFollowup());
  byId('workspace-followup-open').addEventListener('click',event=>{if(!followupText.value.trim()){event.preventDefault();return;}void copyFollowup();});
  byId('workspace-followup-close').addEventListener('click',()=>{clearFollowup();byId('workspace-followup-start').focus();});
  filter.addEventListener('input',render);statusFilter.addEventListener('change',render);recheck.addEventListener('change',render);
  byId('workspace-export').addEventListener('click',()=>{
    try{const blob=new Blob([backupWorkspace(load())],{type:'application/json'});const url=URL.createObjectURL(blob);const link=element('a');link.href=url;link.download='one-shot-workspace-backup.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice.textContent='Private backup downloaded. Store it safely.';}catch(error){showError(notice,error);}
  });
  const backupInput=byId('workspace-backup-file');byId('workspace-restore').addEventListener('click',()=>backupInput.click());
  backupInput.addEventListener('change',async()=>{
    try{const file=backupInput.files?.[0];if(!file)return;if(file.size>maxBackupSize)throw new Error('Backup exceeds 12 MB.');const text=await file.text();
      const result=restoreWorkspace(load(),text);if(!window.confirm('Restore '+result.added+' entries? Existing IDs will be skipped.'))return;
      writeWorkspace(localStorage,result.records);render();notice.textContent=result.added+' restored; '+result.skipped+' existing IDs skipped.';
    }catch(error){showError(notice,error);}finally{backupInput.value='';}
  });
  function openCareerTask(shotId){
    if(!confirmDiscard())return;
    try{
      const selected=load().filter(r=>r.kind==='jobs'&&checked.has(r.id));
      if(kind!=='jobs'||selected.length!==1)throw new Error('Select exactly one saved job.');
      const brief=careerTaskBrief(selected[0],shotId);
      clearEditor();clearImport();dialog.close();runWorkflow(shotId,brief);
    }catch(error){showError(notice,error);}
  }
  byId('workspace-job-cv').addEventListener('click',()=>openCareerTask('cv-review-ats-audit'));
  byId('workspace-job-application').addEventListener('click',()=>openCareerTask('cover-letter-from-evidence'));
  byId('workspace-run').addEventListener('click',()=>{if(!confirmDiscard())return;const id=params().shot;clearEditor();clearImport();dialog.close();runWorkflow(id);});
  byId('workspace-run-new').addEventListener('click',()=>{if(kind!=='jobs'||!confirmDiscard())return;clearEditor();clearImport();dialog.close();runWorkflow(params().shot,'',{includeTracker:true});});
  byId('workspace-close').addEventListener('click',()=>{if(confirmDiscard())dialog.close();});
  dialog.addEventListener('cancel',event=>{if(!confirmDiscard())event.preventDefault();});
  dialog.addEventListener('close',()=>{clearEditor();clearImport();checked.clear();clearFollowup();clearCosts();followupActions.hidden=true;list.replaceChildren();compare.replaceChildren();notice.textContent='';});
  window.addEventListener('storage',event=>{if(dialog.open&&(event.key===workspaceKey||event.key===null))render();});
  return {open(next=kind,{importResults=false}={}){if(dialog.open&&!confirmDiscard())return;setKind(next);if(!dialog.open)dialog.showModal();if(importResults){importPanel.hidden=false;importText.focus();}}};
}
