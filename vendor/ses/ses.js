/* Push-to-talk engine for the JARVIS panel: microphone only between start() and stop(), text made on this device by ses-worker.mjs. No microphone is asked for before the first press.
   sesEngine({worker, model}) -> { state(), get(onProgress), warm(), start(), stop(lang), abort(), free() } */
function sesEngine(o){
  var W=null, wait={}, n=0, prog=null, cap=null, idle=0, IDLE=600000, model=o.model||'iyi';
  function worker(){ if(W) return W; W=new Worker(o.worker,{type:'module'}); W.onmessage=function(e){ var d=e.data; if(d.op==='progress'){ if(prog) prog(d.got,d.all); return; } var w=wait[d.id]; if(!w) return; delete wait[d.id]; if(d.ok) w[0](d); else w[1](new Error(d.why)); }; W.onerror=function(){ fail('konuşma çözücü başlamadı'); }; return W; }
  function fail(why){ var L=wait; wait={}; if(W) W.terminate(); W=null; Object.keys(L).forEach(function(k){ L[k][1](new Error(why)); }); }
  function ask(m,t){ clearTimeout(idle); idle=setTimeout(function(){ if(!cap&&!Object.keys(wait).length) fail(''); },IDLE); return new Promise(function(a,b){ m.id=++n; m.model=model; wait[m.id]=[a,b]; worker().postMessage(m,t||[]); }); }
  function close(c){ if(!c) return; c.on=false; c.tracks.forEach(function(t){ t.stop(); }); try{ c.node&&c.node.disconnect(); c.ctx.close(); }catch(e){} }
  var CODE='registerProcessor("ses",class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage(i[0][0].slice());return true}})';
  return {
    state:function(){ return ask({op:'state'}); },
    get:function(f,at){ prog=f; if(navigator.storage&&navigator.storage.persist) navigator.storage.persist().catch(function(){}); return ask(Object.assign({op:'get'},at)).then(function(r){ prog=null; return r; },function(e){ prog=null; throw e; }); },
    warm:function(){ return ask({op:'load'}); },
    start:function(level){
      if(cap) return Promise.resolve(false); var c=cap={on:true,tracks:[],parts:[],len:0};
      return navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(function(s){
        c.tracks=s.getTracks(); if(cap!==c||!c.on){ close(c); return false; }
        c.ctx=new AudioContext({sampleRate:16000}); var u=URL.createObjectURL(new Blob([CODE],{type:'text/javascript'}));
        return c.ctx.audioWorklet.addModule(u).then(function(){ URL.revokeObjectURL(u); if(cap!==c||!c.on){ close(c); return false; }
          c.node=new AudioWorkletNode(c.ctx,'ses',{numberOfOutputs:0}); c.node.port.onmessage=function(e){ if(!c.on) return; c.parts.push(e.data); c.len+=e.data.length; if(level){ var m=0,i; for(i=0;i<e.data.length;i++) m=Math.max(m,Math.abs(e.data[i])); level(m); } };
          c.ctx.createMediaStreamSource(s).connect(c.node); return true; });
      }).catch(function(e){ close(c); if(cap===c) cap=null; throw e; });
    },
    stop:function(lang){ var c=cap; cap=null; if(!c) return Promise.resolve({text:'',ms:0}); close(c); if(c.len<4800) return Promise.resolve({text:'',ms:0,short:true});   /* under 0.3 s nothing was said */
      var a=new Float32Array(c.len), at=0, top=0, i; c.parts.forEach(function(p){ a.set(p,at); at+=p.length; }); c.parts=[]; for(i=0;i<a.length;i++) top=Math.max(top,Math.abs(a[i])); if(top<0.008) return Promise.resolve({text:'',ms:0,quiet:true});   /* silence is never handed to the model: it would invent words */
      return ask({op:'say',lang:lang,pcm:a},[a.buffer]).then(function(r){ return {text:r.text,ms:r.ms,where:r.where,sec:c.len/16000}; }); },
    abort:function(){ var c=cap; cap=null; close(c); },
    free:function(){ this.abort(); fail(''); },
    get live(){ return !!cap; }
  };
}
if(typeof module!=='undefined') module.exports=sesEngine;
