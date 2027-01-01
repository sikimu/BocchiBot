'use strict';
// Share only text reviewed in the editor, never prefetches or the full session.
function createSharing(panel){
  const $=id=>document.getElementById(id);
  async function copyText(field,status){
    try{
      await navigator.clipboard.writeText(field.value);
      status.textContent='コピーしました。';
    }catch{
      field.focus();
      field.select();
      status.textContent='選択した文章をコピーしてください。';
    }
  }
  $('copy').onclick=()=>copyText($('history'),$('copied'));
  $('copyExcerpt').onclick=()=>copyText($('excerpt'),$('shareStatus'));
  function updateDraft(){
    const text=$('excerpt').value.trim();
    // Exact for generated kana. Edited URLs and emoji can count differently on X.
    let weight=0;
    for(const c of text.normalize('NFC')){
      weight+=/[\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]/u.test(c)?1:2;
    }
    $('length').textContent='長さの目安 '+weight+' / 280（日本語は1文字で2）'+
      (weight>280?'　長い場合は短く編集してください。':'');
    $('length').className=weight>280?'long':'';
    $('tweet').disabled=$('copyExcerpt').disabled=!text;
    $('shareStatus').textContent='';
  }
  $('excerpt').oninput=updateDraft;
  $('clip').onclick=()=>{
    const history=$('history');
    const selection=history.value.slice(history.selectionStart,history.selectionEnd).trim();
    const draft=$('excerpt');
    draft.value=selection||history.value.split('\n').at(-1);
    $('shareBox').hidden=false;
    updateDraft();
    draft.focus();
  };
  $('tweet').onclick=()=>{
    const text=$('excerpt').value.trim();
    if(!text)return;
    const query=new URLSearchParams({text});
    window.open('https://x.com/intent/tweet?'+query,'_blank','noopener,noreferrer');
    $('shareStatus').textContent='開かない場合は、下書きをコピーしてXに貼り付けてください。';
  };
  function clearDraft(){
    $('shareBox').hidden=true;
    $('excerpt').value='';
    $('shareStatus').textContent='';
  }
  $('dismiss').onclick=()=>{
    clearDraft();
    $('clip').focus();
  };
  let latestHistory='';
  function showLatest(){
    const history=$('history');
    history.value=latestHistory;
    history.selectionStart=history.selectionEnd=latestHistory.length;
    history.scrollTop=history.scrollHeight;
    $('refreshHistory').hidden=true;
    $('copied').textContent='';
  }
  $('refreshHistory').onclick=showLatest;
  function update(text){
    const history=$('history');
    latestHistory=text;
    // Preserve selections and scrolled-back text even when old parts roll off.
    if(panel.open&&(document.activeElement===history||
        history.selectionStart!==history.selectionEnd||!$('refreshHistory').hidden||
        history.scrollTop+history.clientHeight<history.scrollHeight-2)){
      $('refreshHistory').hidden=false;
    }else showLatest();
  }
  function reset(){
    latestHistory='';
    showLatest();
    clearDraft();
  }
  return {update,reset,showLatest};
}
