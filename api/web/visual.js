const phrases=["In quale tempesta posso offrire una mano oggi?","Trova un momento di silenzio per chi ti sta a cuore.","Quale piccolo gesto di condivisione posso fare oggi?","Quale luce posso portare a chi si sente solo?","Chi rischia di restare indietro nel mio cammino?","Quale parola della lettura posso mettere in pratica?","A chi posso alleggerire un peso oggi?","Qual è il primo passo per andare incontro a qualcuno?","Quale bene posso coltivare con pazienza?","A chi posso offrire un gesto di pace?","Per quale piccola cosa posso dire grazie oggi?","Dove posso ricominciare con speranza?"]
const picture=new Image(),atlas=new Image()
const scenicNames=['La barca','Gli ulivi','Il pane','La notte stellata','Il gregge','La lampada','La croce','Il cammino','La vigna','La colomba','I gigli','Il giardino']
function tile(day,t){
 const n=Math.floor(Date.parse(day+'T00:00:00Z')/86400000)
 const index=Number.isInteger(t)&&t>=0&&t<12?t:0
 return ((n+2*index)%12+12)%12
}
let scenePath='scene.jpg'
function paintScene(el,n){
 el.style.backgroundImage='url("'+scenePath+'")'
 el.style.backgroundSize='300% 400%'
 el.style.backgroundPosition=(n%3*50)+'% '+(Math.floor(n/3)*100/3)+'%'
}
const miniatures=scenicNames.map((name,i)=>{
 const el=document.createElement('span')
 el.title=name;el.setAttribute('role','img');el.setAttribute('aria-label',name)
 paintScene(el,i);$('sceneGrid').append(el);return el
})
function background(){
 const m=$('theme').value,custom=m==='photo'&&L.crop14,card=$('card'),layer=$('sceneLayer')
 card.classList.toggle('photo',m==='auto'||!!custom)
 $('gallery').hidden=m!=='auto'
 if(m==='auto'){
 const n=tile(d,data.topic)
 paintScene(layer,n)
 $('sceneName').textContent='Sfondo della data scelta — '+scenicNames[n]
 miniatures.forEach((v,i)=>v.classList.toggle('selected',n===i))
 }else if(custom){
 layer.style.backgroundImage='url("'+custom+'")'
 layer.style.backgroundSize='cover';layer.style.backgroundPosition='center'
 }else layer.style.backgroundImage='none'
}
atlas.onload=()=>{$('sceneStatus').textContent='';if(d)background()}
atlas.onerror=()=>{$('sceneStatus').textContent='Immagini non disponibili. Premi Aggiorna sfondo per riprovare.'}
atlas.src=scenePath
function syncWidget(){
 if(A)A.style($('theme').value,$('mode').value,$('show').checked,$('big').checked)
}
$('syncScene').onclick=()=>{
 if(!A)scenePath='scene.jpg?refresh='+Date.now()
 miniatures.forEach(paintScene);atlas.src=scenePath
 background();syncWidget();$('card').scrollIntoView({block:'center'})
}
function crop(){
 const box=$('crop'),ctx=box.getContext('2d'),w=picture.naturalWidth,h=picture.naturalHeight
 if(!w)return
 const factor=Math.max(800/w,400/h)*Number($('zoom').value),x=(800-w*factor)*$('cx').value/100,y=(400-h*factor)*$('cy').value/100
 ctx.fillStyle='#193e42';ctx.fillRect(0,0,800,400);ctx.drawImage(picture,x,y,w*factor,h*factor)
}
for(let id of ['cx','cy','zoom'])$(id).oninput=crop
picture.onload=()=>{$('cropper').hidden=false;$('cx').value=$('cy').value=50;$('zoom').value=1;crop();$('cropper').scrollIntoView()}
picture.onerror=()=>$('photoMsg').textContent='Seleziona un’immagine JPEG, PNG o WebP.'
$('photoFile').onchange=()=>{
 const f=$('photoFile').files[0];if(!f)return
 if(f.size>20*1024*1024){$('photoMsg').textContent='Scegli una foto sotto i 20 MB.';return}
 let reader=new FileReader();reader.onload=()=>picture.src=reader.result;reader.readAsDataURL(f)
}
$('usePhoto').onclick=()=>{
 try{let uri=$('crop').toDataURL('image/jpeg',.83)
 L.crop14=uri;if(A)A.photo(uri.split(',')[1]);$('cropper').hidden=true;$('theme').value='photo';$('theme').onchange();$('card').scrollIntoView()
 }catch{$('photoMsg').textContent='Spazio insufficiente per salvare la foto.'}
}
$('removePhoto').onclick=()=>{delete L.crop14;if(A)A.photo('');$('theme').value='auto';$('theme').onchange();$('photoFile').value='';$('cropper').hidden=true}
$('cancelCrop').onclick=()=>{$('cropper').hidden=true;$('photoFile').value=''}
function clearOld(){
 for(let k of Object.keys(L)){
 if(/^\d{4}-\d\d-\d\d$/.test(k))delete L[k]
 if(/^note\d{4}-\d\d-\d\d$/.test(k)){
 const time='saved'+k
 if(!L[time])L[time]=Date.now()
 if(+L[time]<=Date.now()-60*86400000){delete L[k];delete L[time];if(k==='note'+d)$('note').value=''}
 }
 }
}
clearOld();setInterval(clearOld,3600000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)clearOld()})

load(now())
syncWidget()
