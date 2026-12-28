  let voiceWorker, voiceSequence=0, outputContext;
  let workerAvailable=typeof Worker==="function";
  const voiceJobs=new Map(), referenceCache=new Map();
  const voiceLabels={"hk-recordings":"香港真人音节拼读 · 粵音資料集叢","gb-neural":"英式神经语音 · Piper Cori",
    "jyutping-synthesis":"预制粤拼合成音","gb-device":"设备英式语音"};
  function audioMethod(state,methods) {
    const named=methods.map(m=>voiceLabels[m]).join(" ＋ ");
    state.button.title=named;
    state.button.dataset.audioMethod=methods.join(" ");
    state.button.dispatchEvent(new CustomEvent("audiosource",{detail:named}));
  }
  function audioSourceNote(button,initial) {
    const note=node("p","meta",initial);
    button.addEventListener("audiosource",e=>{note.textContent="本次试听使用"+e.detail+"。";});
    return note;
  }
  function speechRequest(params) {
    if (!workerAvailable) return Promise.reject(Error("这个浏览器暂时不支持音频工作线程"));
    if (!voiceWorker) {
      voiceWorker=new Worker("./voice.js");
      voiceWorker.onmessage=({data})=>{
        const job=voiceJobs.get(data.id);
        if (!job) return;
        voiceJobs.delete(data.id);
        if (data.error) job.reject(Error(data.error)); else job.resolve(data.result);
      };
      voiceWorker.onerror=()=>{
        for (const job of voiceJobs.values()) job.reject(Error("语音模块未能载入"));
        voiceJobs.clear(); voiceWorker.terminate(); voiceWorker=null;
      };
    }
    const id=++voiceSequence;
    return new Promise((resolve,reject)=>{
      voiceJobs.set(id,{resolve,reject}); voiceWorker.postMessage({id,...params});
    });
  }
  function referenceFor(word) {
    if (!referenceCache.has(word)) {
      if (referenceCache.size>=384) referenceCache.delete(referenceCache.keys().next().value);
      const job=speechRequest({word});
      referenceCache.set(word,job);
      job.catch(()=>{if (referenceCache.get(word)===job) referenceCache.delete(word);});
    }
    return referenceCache.get(word);
  }
  function releaseAudio(state) {
    if (state.deviceSpeech) {state.deviceSpeech.onend=null; state.deviceSpeech.onerror=null; window.speechSynthesis?.cancel();}
    if (state.audio) {
      state.audio.onended=state.audio.onerror=state.audio.onplaying=state.audio.onwaiting=state.audio.onstalled=null;
      state.audio.pause();state.audio.removeAttribute("src");state.audio.load();state.audio=null;
    }
    if (state.blob) {URL.revokeObjectURL(state.blob);state.blob=null;}
    if (state.source) {
      state.source.onended=null;
      try {state.source.stop();} catch { /* It may have already ended. */ }
      state.source.disconnect();state.source=null;
    }
  }
  function pronunciationButton(word,reading) {
    const button=withGlass(node("button","play"));
    button.type="button";
    button.setAttribute("aria-pressed","false");
    button.setAttribute("aria-label","播放「"+word+"」"+reading);
    // Keep the accessible name out of the grid so the icon is its only item.
    const icon=node("span","speaker-icon");
    icon.setAttribute("aria-hidden","true");
    button.append(icon);
    return button;
  }
  function stopAudio() {
    if (!playing) return;
    const old=playing;playing=null;
    releaseAudio(old);
    resumeDraw();
    old.button.setAttribute("aria-label",old.button.getAttribute("aria-label").replace(/^停止/,"播放"));old.button.setAttribute("aria-pressed","false");old.message.textContent="";
  }
  function startAudio(button,message,parts) {
    const same=playing?.button===button;
    stopAudio();if (same) return;
    const state={button,message};playing=state;
    button.setAttribute("aria-label",button.getAttribute("aria-label").replace(/^播放/,"停止"));button.setAttribute("aria-pressed","true");
    // Unlock output during the click, before awaiting synthesis or a remote audio failure.
    const AudioOutput=window.AudioContext || window.webkitAudioContext;
    let ready;
    try {
      if (AudioOutput) {outputContext ||= new AudioOutput();ready=outputContext.resume().then(()=>true,()=>false);}
    } catch { /* The WAV player can still work without Web Audio. */ }
    const ended=()=>{if (playing===state) stopAudio();};
    let local=false;
    const useLocal=async()=>{
      if (state!==playing || local) return;
      local=true;releaseAudio(state);message.textContent="正在准备读音…";
      try {
        const wave=!await ready;
        if (state!==playing) return;
        const result=await speechRequest({parts,wave});
        if (state!==playing) return;
        audioMethod(state,result.methods);
        if (wave) {
          state.blob=URL.createObjectURL(new Blob([result.wave],{type:"audio/wav"}));
          const player=state.audio=new Audio(state.blob);
          player.onended=ended;player.onerror=failed;
          await player.play();
        } else {
          const buffer=outputContext.createBuffer(1,result.samples.length,result.sampleRate);
          const channel=buffer.getChannelData(0);
          for (let i=0;i<channel.length;i++) channel[i]=result.samples[i]/32768;
          const source=state.source=outputContext.createBufferSource();
          source.buffer=buffer;source.connect(outputContext.destination);
          source.onended=ended;source.start();
        }
        if (state===playing) message.textContent="";
      } catch {
        if (state!==playing) return;
        if (parts.every(part=>part.language==="en") && window.speechSynthesis) {
          const voice=speechSynthesis.getVoices().find(v=>/^en[-_]GB/i.test(v.lang));
          if (voice) {
            const utterance=state.deviceSpeech=new SpeechSynthesisUtterance(parts.map(p=>p.text).join(" "));
            utterance.voice=voice;utterance.lang="en-GB";utterance.onend=ended;utterance.onerror=failed;
            audioMethod(state,["gb-device"]);message.textContent="";speechSynthesis.speak(utterance);return;
          }
        }
        failed();
      }
    };
    function failed() {
      if (state!==playing) return;
      stopAudio();message.textContent="未能启动音频播放，请再点一次播放。";
    }
    useLocal();
  }
  function play(button,message,word,reading) {
    startAudio(button,message,[{language:"yue",text:reading}]);
  }
  function referenceView(card,box,message) {
    const area=node("div","reference-reading");
    area.hidden=true;box.append(area);
    let task,plan,error;
    const signal=currentSearch?.signal;
    function display() {
      if (signal?.aborted || area.hidden) return;
      area.replaceChildren();
      if (!plan) {area.append(node("span","meta",error || "正在准备参考读音…"));return;}
      const bar=node("div","reading");
      const label={english:"英语（英音）",mixed:"粤英分读",cantonese:"粤语估读"}[plan.kind];
      const button=pronunciationButton(card.word,label+" "+plan.display);
      button.addEventListener("click",()=>startAudio(button,message,plan.parts));
      const detail=node("div","");
      if (plan.kind!=="english") detail.append(node("p","meta","中文部分按词形自动注粤拼，多音字和专名需结合语境。"),
        external(["ToJyutping 自动注音","https://github.com/CanCLID/to-jyutping"]));
      if (plan.kind!=="cantonese") detail.append(node("p","meta","英文参考音使用英式音标。音表未收录的拼写按字母名读出，并注明逐字母。"),
        external(["Piper · 英式 Cori 语音","https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/cori/medium/MODEL_CARD"]));
      if (plan.kind!=="english") detail.append(external(["香港音节录音 · 粵音資料集叢","https://github.com/jyutnet/jyutnet-cantonese-syllables"]));
      detail.append(audioSourceNote(button,"播放后可在这里查看本次试听的音源。"));
      const trigger=node("button","reading-source","自动注音");
      bar.append(node("span","field",label),node("code","",plan.display),button,disclosure("reading","参考读音来源",trigger,detail));
      area.append(bar);
    }
    return needed=>{
      if (!needed || (!workerAvailable && !document.head)) {
        if (playing && area.contains(playing.button)) stopAudio();
        if (activeTip && area.contains(activeTip.wrap)) closeTip();
        area.hidden=true;return;
      }
      const wasHidden=area.hidden;area.hidden=false;
      if (task) {if (wasHidden) display();return;}
      display();
      task=referenceFor(card.word).then(result=>{
        if (signal?.aborted) return;
        plan=result;card.soundReference=result;display();
      },()=>{error="这个写法暂未取得可靠的参考读音。";display();});
    };
  }
