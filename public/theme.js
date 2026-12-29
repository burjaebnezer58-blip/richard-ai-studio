(() => {
  const key='richardStudioTheme';
  const root=document.documentElement;
  let saved='light';
  try{saved=localStorage.getItem(key)||'light';}catch(_){}
  if(saved!=='dark'&&saved!=='light') saved='light';
  root.dataset.theme=saved;
  function mount(){
    if(document.getElementById('themeToggle')) return;
    const btn=document.createElement('button');
    btn.type='button';btn.id='themeToggle';btn.className='theme-toggle';
    btn.setAttribute('aria-label','Switch colour theme');
    const navRight=document.querySelector('.navright');
    const header=document.querySelector('header');
    (navRight||header||document.body).appendChild(btn);
    function paint(){const dark=root.dataset.theme==='dark';btn.textContent=dark?'☀️ Light mode':'🌙 Dark mode';btn.setAttribute('aria-pressed',String(dark));}
    btn.addEventListener('click',()=>{const next=root.dataset.theme==='dark'?'light':'dark';root.dataset.theme=next;try{localStorage.setItem(key,next);}catch(_){}paint();});
    paint();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();