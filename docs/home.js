{
  const entry=document.getElementById("homeEntry"), audio=document.getElementById("homeAudio");
  const button=document.getElementById("homePlay"), status=document.getElementById("homeAudioStatus");
  entry.hidden=Boolean(new URLSearchParams(location.search).get("q")?.trim());
  function updatePlayer() {
    const active=!audio.paused && !audio.ended;
    button.textContent=active?"停止":"播放";
    button.setAttribute("aria-pressed",String(active));
    button.setAttribute("aria-label",(active?"停止":"播放")+"「豬豬」zyu4 zyu2");
  }
  button.addEventListener("click",()=>{
    status.textContent="";
    if (!audio.paused) {audio.pause();return;}
    audio.currentTime=0;
    audio.play().catch(error=>{if (error.name!=="AbortError") status.textContent="未能播放，请再试一次。";});
  });
  for (const event of ["play","pause","ended"]) audio.addEventListener(event,updatePlayer);
  window.addEventListener("pagehide",()=>audio.pause());
}
