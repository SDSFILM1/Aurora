const phrases=["In quale tempesta posso offrire una mano oggi?","Trova un momento di silenzio per chi ti sta a cuore.","Quale piccolo gesto di condivisione posso fare oggi?","Quale luce posso portare a chi si sente solo?","Chi rischia di restare indietro nel mio cammino?","Quale parola della lettura posso mettere in pratica?","A chi posso alleggerire un peso oggi?","Qual è il primo passo per andare incontro a qualcuno?","Quale bene posso coltivare con pazienza?","A chi posso offrire un gesto di pace?","Per quale piccola cosa posso dire grazie oggi?","Dove posso ricominciare con speranza?"]
const atlas=new Image(),picture=new Image()
function tile(day,t){
 const n=Math.floor(Date.parse(day+'T00:00:00Z')/86400000)
 let index=t>=0&&t<12?t:Math.floor(n/2)%12
 return (((index%6+6)%6)*2+((n%2+2)%2))
}
function background(){
 const m=$('theme').value,custom=m==='photo'&&L.crop14,card=$('card')
 card.classList.toggle('photo',m==='auto'||!!custom)
 if(m!=='auto'&&!custom){card.style.backgroundImage='';return}
 let url=custom
 if(!url&&atlas.naturalWidth){
 let n=tile(d,data.topic),c=document.createElement('canvas');c.width=512;c.height=256
 c.getContext('2d').drawImage(atlas,n%3*512+6,Math.floor(n/3)*256+6,500,244,0,0,512,256)
 url=c.toDataURL('image/jpeg',.84)
 }
 card.style.backgroundImage=url?'linear-gradient(#071c29a8,#071c29b8),url('+url+')':'linear-gradient(#23444d,#263743)'
}
atlas.onload=()=>{if(d)background()};atlas.src='scene.jpg'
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