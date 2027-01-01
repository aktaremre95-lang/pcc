/* Push-to-talk engine for the JARVIS panel: microphone only between start() and stop(), text made on this device by ses-worker.mjs. No microphone is asked for before the first press.
   sesEngine({worker, model, hint}) -> { state(), get(onProgress), warm(), start(), stop(lang), abort(), free() }; hint = names the owner uses, handed to the model as earlier text */
function sesEngine(o){
  var W=null, wait={}, n=0, prog=null, cap=null, last=null, room=null, idle=0, IDLE=600000, TAIL=250, model=o.model||'iyi';
  function worker(){ if(W) return W; W=new Worker(o.worker,{type:'module'}); W.onmessage=function(e){ var d=e.data; if(d.op==='progress'){ if(prog) prog(d.got,d.all); return; } var w=wait[d.id]; if(!w) return; delete wait[d.id]; if(d.ok) w[0](d); else w[1](new Error(d.why)); }; W.onerror=function(){ fail('konuşma çözücü başlamadı'); }; return W; }
  function fail(why){ var L=wait; wait={}; if(W) W.terminate(); W=null; Object.keys(L).forEach(function(k){ L[k][1](new Error(why)); }); }
  function ask(m,t){ clearTimeout(idle); idle=setTimeout(function(){ if(!cap&&!Object.keys(wait).length) fail(''); },IDLE); return new Promise(function(a,b){ m.id=++n; m.model=model; wait[m.id]=[a,b]; worker().postMessage(m,t||[]); }); }
  function close(c){ if(!c) return; c.on=false; c.tracks.forEach(function(t){ t.stop(); }); try{ c.src&&c.src.disconnect(); c.node&&c.node.disconnect(); }catch(e){} if(room&&!cap) room.then(function(x){ if(!cap) return x.suspend(); }).catch(function(){}); }
  var CODE='registerProcessor("ses",class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage(i[0][0].slice());return true}})';
  /** The place the sound is read in, made before the microphone opens and kept: a first word spoken at once was lost while it was being built. It holds no microphone. */
  function ready(){ if(!room){ var x=new AudioContext({sampleRate:16000}), u=URL.createObjectURL(new Blob([CODE],{type:'text/javascript'})); room=x.audioWorklet.addModule(u).then(function(){ URL.revokeObjectURL(u); return x; }); room.catch(function(){ room=null; try{ x.close(); }catch(e){} }); } return room; }
  return {
    state:function(){ return ask({op:'state'}); },
    get:function(f,at){ prog=f; if(navigator.storage&&navigator.storage.persist) navigator.storage.persist().catch(function(){}); return ask(Object.assign({op:'get'},at)).then(function(r){ prog=null; return r; },function(e){ prog=null; throw e; }); },
    warm:function(){ ready().catch(function(){}); return ask({op:'load'}); },
    start:function(level){
      if(cap) return Promise.resolve(false); var c=cap={on:true,tracks:[],parts:[],len:0}; ask({op:'load'}).catch(function(){});   /* made ready while the owner is still speaking */
      var place=ready().then(function(x){ if(cap===c) x.resume().catch(function(){}); return x; }); place.catch(function(){});
      return navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(function(s){
        c.tracks=s.getTracks(); if(cap!==c||!c.on){ close(c); return false; }
        return place.then(function(x){ if(cap!==c||!c.on){ close(c); return false; }
          c.node=new AudioWorkletNode(x,'ses',{numberOfOutputs:0}); c.node.port.onmessage=function(e){ if(!c.on) return; c.parts.push(e.data); c.len+=e.data.length; if(level){ var m=0,i; for(i=0;i<e.data.length;i++) m=Math.max(m,Math.abs(e.data[i])); level(m); } };
          c.src=x.createMediaStreamSource(s); c.src.connect(c.node); return x.state==='running'?true:x.resume().then(function(){ return true; }); });
      }).catch(function(e){ close(c); if(cap===c) cap=null; throw e; });
    },
    stop:function(lang){ var c=cap; cap=null; if(!c) return Promise.resolve({text:'',ms:0}); last=c; return new Promise(function(a){ setTimeout(a,TAIL); }).then(function(){ var gone=!c.on; close(c); if(last===c) last=null; if(gone) return {text:'',ms:0};   /* the last syllable is often still on its way when the button is let go */ if(c.len<4800) return Promise.resolve({text:'',ms:0,short:true});   /* under 0.3 s nothing was said */
      var a=new Float32Array(c.len), at=0, top=0, i; c.parts.forEach(function(p){ a.set(p,at); at+=p.length; }); c.parts=[]; for(i=0;i<a.length;i++) top=Math.max(top,Math.abs(a[i])); if(top<0.008) return Promise.resolve({text:'',ms:0,quiet:true});   /* silence is never handed to the model: it would invent words */
      var up=Math.min(8,0.7/top); if(up>1.2) for(i=0;i<a.length;i++) a[i]*=up;   /* a quiet voice is brought to the level the model learned with */
      return ask({op:'say',lang:lang,pcm:a,hint:o.hint||''},[a.buffer]).then(function(r){ return {text:r.text,ms:r.ms,where:r.where,sec:c.len/16000}; }); }); },
    abort:function(){ var c=cap; cap=null; close(c); close(last); last=null; },
    free:function(){ this.abort(); fail(''); if(room) room.then(function(x){ x.close(); }).catch(function(){}); room=null; },
    get live(){ return !!cap; }
  };
}
if(typeof module!=='undefined') module.exports=sesEngine;
