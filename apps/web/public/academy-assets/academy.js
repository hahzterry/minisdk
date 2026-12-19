"use strict";
const checks=[...document.querySelectorAll("[data-check]")],key="livemini-academy-checks-v1";
let saved=[];try{saved=JSON.parse(localStorage.getItem(key)||"[]");if(!Array.isArray(saved))saved=[]}catch{}
function update(){const completed=checks.filter(x=>x.checked).map(x=>x.dataset.check);document.getElementById("progressLabel").textContent=completed.length+" of "+checks.length+" complete";document.getElementById("progressFill").style.width=(completed.length/checks.length*100)+"%";try{localStorage.setItem(key,JSON.stringify(completed))}catch{}}
if(checks.length){checks.forEach(x=>{x.checked=saved.includes(x.dataset.check);x.addEventListener("change",update)});document.getElementById("clearChecks").onclick=()=>{checks.forEach(x=>x.checked=false);update()};update()}
const search=document.getElementById("guideSearch");
if(search){const guides=[...document.querySelectorAll("[data-guide]")];search.addEventListener("input",()=>{const q=search.value.trim().toLowerCase();let count=0;guides.forEach(x=>{x.hidden=!x.textContent.toLowerCase().includes(q);if(!x.hidden)count++});document.getElementById("searchCount").textContent=count?count+" guide"+(count===1?"":"s"):"No matching guides. Try a different term."})}
