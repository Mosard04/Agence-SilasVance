// Reveal-on-scroll for cards/sections (subtle, respects reduced motion)
document.addEventListener("DOMContentLoaded", ()=>{
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(prefersReduced) return;
  const targets = document.querySelectorAll(".card, .quote, .pill-list li");
  targets.forEach(t=>{ t.style.opacity=0; t.style.transform="translateY(14px)"; t.style.transition="opacity .5s ease, transform .5s ease"; });
  const io = new IntersectionObserver((entries)=>{
    entries.forEach(e=>{
      if(e.isIntersecting){
        e.target.style.opacity=1; e.target.style.transform="translateY(0)";
        io.unobserve(e.target);
      }
    });
  }, {threshold:0.15});
  targets.forEach(t=>io.observe(t));
});
