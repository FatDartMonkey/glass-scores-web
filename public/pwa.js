'use strict';

(() => {
  const appRoot=document.documentElement;
  appRoot.classList.add('pwa-web');
  const installStyles=document.createElement('link');installStyles.rel='stylesheet';installStyles.href='/pwa-install.css?v=install-ui-v2';document.head.appendChild(installStyles);
  const rosterStyles=document.createElement('link');rosterStyles.rel='stylesheet';rosterStyles.href='/roster-fix.css?v=20261103-3';document.head.appendChild(rosterStyles);
  const matchLayoutStyles=document.createElement('link');matchLayoutStyles.rel='stylesheet';matchLayoutStyles.href='/sport-match-layout.css?v=strict-match-layout-v5';document.head.appendChild(matchLayoutStyles);
  const mojibakeReplacements=[['\u00e2\u2020\u0090','←'],['\u00e2\u2020\u2019','→'],['\u00e2\u2014\u20ac','◀'],['\u00e2\u02dc\u2020','☆'],['\u00e2\u0161\u2122','⚙'],['\u00c3\u2014','×'],['\u00e2\u2020\u0091','↑'],['\u00e2\u2020\u0093','↓'],['\u00e2\u2020\u201d','↔'],['\u00e2\u20ac\u201d','—'],['\u00e2\u20ac\u2013','–'],['\u00e2\u20ac\u00a6','…'],['\u00c2\u00b7','·'],['\u00c2\u00a0',' '],['\u00e2\u0098\u2020','†'],['\u00e2\u0098\u2021','‡']];
  function repairText(value){let result=String(value||'');for(const[bad,good]of mojibakeReplacements)result=result.split(bad).join(good);return result;}
  function repairNode(node){if(!node)return;if(node.nodeType===Node.TEXT_NODE){const repaired=repairText(node.nodeValue);if(repaired!==node.nodeValue)node.nodeValue=repaired;return;}if(node.nodeType!==Node.ELEMENT_NODE&&node.nodeType!==Node.DOCUMENT_FRAGMENT_NODE)return;const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);const nodes=[];let current;while((current=walker.nextNode()))nodes.push(current);for(const textNode of nodes){const repaired=repairText(textNode.nodeValue);if(repaired!==textNode.nodeValue)textNode.nodeValue=repaired;}}
  repairNode(document.documentElement);if(typeof MutationObserver==='function'){const observer=new MutationObserver((records)=>{for(const record of records){for(const node of record.addedNodes)repairNode(node);if(record.type==='characterData')repairNode(record.target);}});observer.observe(document.documentElement,{childList:true,characterData:true,subtree:true});}
  let deferredInstallPrompt=null;
  const standaloneQuery=window.matchMedia?window.matchMedia('(display-mode: standalone)'):null;
  const installButton=()=>document.getElementById('pwaInstallBtn');
  function isStandalone(){return!!(standaloneQuery&&standaloneQuery.matches)||window.navigator.standalone===true;}
  function syncInstalledAppMode(){
    const installed=isStandalone();
    appRoot.classList.toggle('pwa-installed',installed);
    const button=installButton();
    if(button){button.hidden=installed||!deferredInstallPrompt;button.disabled=false;}
  }
  function showInstallHelp(){
    let panel=document.getElementById('pwaInstallHelp');
    if(!panel){
      panel=document.createElement('div');panel.id='pwaInstallHelp';panel.className='pwa-install-help';
      panel.innerHTML='<div class="pwa-install-help-card" role="dialog" aria-modal="true" aria-labelledby="pwaInstallHelpTitle"><button type="button" class="pwa-install-help-close" aria-label="Close">×</button><strong id="pwaInstallHelpTitle">Install Scores and Streams</strong><p class="pwa-install-help-message"></p></div>';
      document.body.append(panel);
      panel.addEventListener('click',e=>{if(e.target===panel||e.target.closest('.pwa-install-help-close'))panel.hidden=true;});
    }
    const message=panel.querySelector('.pwa-install-help-message');
    message.textContent=/android/i.test(navigator.userAgent)
      ? 'In Chrome, tap the ⋮ menu, then choose “Install app” or “Add to Home screen”. If neither option appears, reload this page after the site finishes loading.'
      : 'Open your browser’s Share or menu controls and choose “Add to Home Screen” or “Install”.';
    panel.hidden=false;
  }
  function bindInstallButton(){
    const button=installButton();if(!button||button.dataset.bound)return;
    button.dataset.bound='1';button.hidden=isStandalone()||!deferredInstallPrompt;
    button.addEventListener('click',async()=>{
      if(deferredInstallPrompt){
        const prompt=deferredInstallPrompt;deferredInstallPrompt=null;button.disabled=true;
        try{await prompt.prompt();await prompt.userChoice;}catch(error){console.warn('PWA install prompt failed:',error);}
        button.disabled=false;syncInstalledAppMode();
      }else showInstallHelp();
    });
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();deferredInstallPrompt=event;window.scoresStreamsInstallPrompt=event;
    bindInstallButton();const button=installButton();if(button){button.hidden=isStandalone();button.title='Install Scores and Streams';}
    window.dispatchEvent(new CustomEvent('scores-streams-install-ready'));
  });
  window.addEventListener('appinstalled',()=>{
    deferredInstallPrompt=null;window.scoresStreamsInstallPrompt=null;syncInstalledAppMode();
  });
  syncInstalledAppMode();
  if(standaloneQuery){if(typeof standaloneQuery.addEventListener==='function')standaloneQuery.addEventListener('change',syncInstalledAppMode);else if(typeof standaloneQuery.addListener==='function')standaloneQuery.addListener(syncInstalledAppMode);}
  bindInstallButton();
  async function registerServiceWorker(){
    if(!('serviceWorker'in navigator)||!window.isSecureContext)return null;
    try{
      const registration=await navigator.serviceWorker.register('/service-worker.js?v=50',{scope:'/'});
      await navigator.serviceWorker.ready;
      if(registration.waiting)registration.waiting.postMessage({type:'SKIP_WAITING'});
      registration.update().catch(()=>{});
      return registration;
    }catch(error){console.warn('Service worker could not be registered:',error);return null;}
  }
  function loadScript(src){return new Promise((resolve,reject)=>{const existing=document.querySelector(`script[data-glass-loader="${src}"]`);if(existing){resolve();return;}const script=document.createElement('script');script.src=src;script.defer=true;script.dataset.glassLoader=src;script.onload=()=>resolve();script.onerror=()=>reject(new Error(`Could not load ${src}`));document.head.appendChild(script);});}
  function loadStylesheet(href,id){return new Promise((resolve,reject)=>{if(id&&document.getElementById(id)){resolve();return;}const link=document.createElement('link');link.rel='stylesheet';if(id)link.id=id;link.href=href;link.onload=()=>resolve();link.onerror=()=>reject(new Error(`Could not load ${href}`));document.head.appendChild(link);});}
  async function loadBoxingSystem(){try{await loadStylesheet('/boxing.css?v=boxing-official-headshots-20261103-3','glass-boxing-system-style-v2');await loadScript('/boxing-bridge.js?v=espn-rankings-20261103-1');await loadScript('/boxing.js?v=boxing-official-headshots-20261103-3');}catch(error){console.warn('Boxing system could not be loaded:',error);}}
  async function loadF1System(){try{await loadScript('/f1.js?v=standings-link-20261103-2');}catch(error){console.warn('Formula 1 system could not be loaded:',error);}}
  async function loadF1StreamConsistency(){try{await loadScript('/f1-stream-card-consistency.js?v=f1-card-v2');await loadScript('/f1-match-card.js?v=f1-match-v1');}catch(error){console.warn('F1 legacy card consistency system could not be loaded:',error);}}
  if(document.readyState==='complete')registerServiceWorker();else window.addEventListener('load',registerServiceWorker,{once:true});loadBoxingSystem();loadF1System();loadF1StreamConsistency();

  window.scoresStreamsPwaStatus=async function(){let registration=null,manifest=null,manifestError=null,iconChecks=[];try{if('serviceWorker'in navigator)registration=await navigator.serviceWorker.getRegistration('/');}catch(error){manifestError=String(error)}try{const manifestUrl=document.querySelector('link[rel="manifest"]')?.href;if(manifestUrl){const response=await fetch(manifestUrl,{cache:'no-store'});if(!response.ok)throw new Error('Manifest HTTP '+response.status);manifest=await response.json();for(const icon of(manifest.icons||[])){try{const result=await fetch(new URL(icon.src,manifestUrl),{cache:'no-store'});iconChecks.push({src:icon.src,ok:result.ok,status:result.status,type:result.headers.get('content-type')});}catch(error){iconChecks.push({src:icon.src,ok:false,error:String(error)});}}}}catch(error){manifestError=String(error)}return{secureContext:window.isSecureContext,protocol:location.protocol,standalone:isStandalone(),serviceWorkerSupported:'serviceWorker'in navigator,serviceWorkerRegistered:!!registration,serviceWorkerActive:!!(registration&&registration.active),serviceWorkerControlling:!!navigator.serviceWorker.controller,serviceWorkerScope:registration?.scope||null,serviceWorkerScript:registration?.active?.scriptURL||null,installPromptAvailable:!!deferredInstallPrompt,installButtonPresent:!!installButton(),manifestLoaded:!!manifest,manifestName:manifest?.name||null,manifestDisplay:manifest?.display||null,manifestStartUrl:manifest?.start_url||null,manifestError,iconChecks};};
})();
