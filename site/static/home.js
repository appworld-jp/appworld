/* Home page: the band of apps (pre-rendered by build.py, the list written twice) drifts left by itself and loops.
   It stops while the pointer is over it or a finger or mouse holds it; a swipe or a mouse drag moves it;
   a tap or click opens the app (a drag does not). Nothing moves for people who ask for less motion. */
(function(){
  const track=document.getElementById("track");
  if(!track)return;
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let hover=false,held=false,resumeAt=0,last=0,pos=track.scrollLeft;
  let sx=0,sl=0,moved=0,mouse=false;
  const half=()=>track.scrollWidth/2;
  const pause=ms=>{resumeAt=performance.now()+ms;};

  track.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse")hover=true;});
  track.addEventListener("pointerleave",()=>{hover=false;});
  track.addEventListener("pointerdown",e=>{held=true;moved=0;sx=e.clientX;sl=track.scrollLeft;mouse=e.pointerType==="mouse";if(mouse)track.classList.add("dragging");});
  addEventListener("pointermove",e=>{if(!held||!mouse)return;const dx=e.clientX-sx;moved=Math.max(moved,Math.abs(dx));track.scrollLeft=sl-dx;});
  addEventListener("pointerup",()=>{if(!held)return;held=false;track.classList.remove("dragging");pause(1500);});
  addEventListener("pointercancel",()=>{held=false;track.classList.remove("dragging");pause(1500);});
  track.addEventListener("click",e=>{if(moved>6){e.preventDefault();moved=0;}},true);
  track.addEventListener("dragstart",e=>e.preventDefault());
  // a finger swipe scrolls natively; wait a moment after it before drifting again
  track.addEventListener("touchstart",()=>pause(2500),{passive:true});
  track.addEventListener("wheel",()=>pause(1500),{passive:true});
  // keyboard: a focused link inside stops the drift so it stays in view
  track.addEventListener("focusin",()=>{hover=true;});
  track.addEventListener("focusout",()=>{hover=false;});
  // keep the loop seamless when someone scrolls by hand past either end
  track.addEventListener("scroll",()=>{const h=half();if(h<=0)return;if(track.scrollLeft>=h)track.scrollLeft-=h;else if(track.scrollLeft<=0&&!reduce)track.scrollLeft+=h;if(Math.abs(track.scrollLeft-pos)>2)pos=track.scrollLeft;},{passive:true});

  if(reduce)return;
  function step(t){
    requestAnimationFrame(step);
    const dt=last?Math.min(t-last,50):0;last=t;
    if(hover||held||t<resumeAt||document.hidden)return;
    pos+=dt*0.04;            // about 40 px a second
    const h=half();if(h>0&&pos>=h)pos-=h;
    track.scrollLeft=pos;
  }
  requestAnimationFrame(step);
})();
