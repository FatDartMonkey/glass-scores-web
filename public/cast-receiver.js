'use strict';
(() => {
  const NS='urn:x-cast:com.scoresandstreams.multiview';
  const grid=document.getElementById('grid'), status=document.getElementById('status'), empty=document.getElementById('empty');
  let players=[];
  function stopPlayers(){players.forEach(p=>{try{if(p.hls)p.hls.destroy();if(p.dash)p.dash.reset();if(p.video){p.video.pause();p.video.removeAttribute('src');p.video.load();}}catch(_){}});players=[];grid.replaceChildren();}
  function safeText(value){return String(value==null?'':value).slice(0,180);}
  function addPlayer(item,index){
    const tile=document.createElement('section');tile.className='tile';
    const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.controls=true;video.muted=index!==0;video.preload='auto';
    const label=document.createElement('div');label.className='label';label.textContent=safeText(item.title)||'Live game';
    const note=document.createElement('div');note.className='tileStatus';note.textContent='Connecting…';
    tile.append(video,label,note);grid.append(tile);
    const player={video,hls:null,dash:null};players.push(player);
    video.addEventListener('playing',()=>{note.hidden=true;});
    video.addEventListener('error',()=>{note.hidden=false;note.textContent='This stream could not play on the TV.';});
    const url=String(item.url||'');const type=String(item.mimeType||'').toLowerCase();
    if(!/^https?:\/\//i.test(url)){note.textContent='Invalid stream URL';return;}
    if(type.includes('mpegurl')||/\.m3u8(?:$|[?#])/i.test(url)){
      if(window.Hls&&window.Hls.isSupported()){
        const hls=new window.Hls({enableWorker:true,lowLatencyMode:false,maxBufferLength:20,maxMaxBufferLength:40});
        player.hls=hls;hls.on(window.Hls.Events.ERROR,(_e,data)=>{if(data&&data.fatal){note.hidden=false;note.textContent='Stream connection interrupted.';}});
        hls.loadSource(url);hls.attachMedia(video);
      }else if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=url;}
      else note.textContent='HLS is not supported by this TV.';
    }else if(type.includes('dash')||/\.mpd(?:$|[?#])/i.test(url)){
      if(window.dashjs&&window.dashjs.MediaPlayer){const dash=window.dashjs.MediaPlayer().create();player.dash=dash;dash.initialize(video,url,true);}
      else note.textContent='DASH playback is unavailable.';
    }else{video.src=url;}
    video.play().catch(()=>{note.hidden=false;note.textContent='Press play on this screen if playback does not start.';});
  }
  function loadGrid(payload){
    const items=Array.isArray(payload&&payload.games)?payload.games.slice(0,4):[];
    if(!items.length){status.textContent='No games were sent';return;}
    stopPlayers();empty.hidden=true;
    grid.style.gridTemplateColumns=items.length===1?'1fr':'repeat(2,minmax(0,1fr))';
    grid.style.gridTemplateRows=items.length<=2?'1fr':'repeat(2,minmax(0,1fr))';
    items.forEach(addPlayer);
    status.textContent='Playing '+items.length+' game'+(items.length===1?'':'s')+' simultaneously';
  }
  try{
    const context=cast.framework.CastReceiverContext.getInstance();
    context.addCustomMessageListener(NS,event=>{
      const data=event&&event.data;
      if(data&&data.type==='LOAD_GRID')loadGrid(data);
      else if(data&&data.type==='STOP_GRID'){stopPlayers();empty.hidden=false;status.textContent='Waiting for MultiView…';}
    });
    context.start({disableIdleTimeout:true});
    status.textContent='Connected · Waiting for games';
  }catch(error){status.textContent='Receiver failed to start';console.error('[cast-receiver]',error);}
})();