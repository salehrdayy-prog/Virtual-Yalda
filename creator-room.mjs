import { Room, RoomEvent, createLocalTracks } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
const $=id=>document.getElementById(id);
const API=String(window.VIRTUAL_YALDA_API_BASE||"").replace(/\/+$/,"");
const tokenKey="virtual_yalda_token";
let room=null,localTracks=[],micTrack=null,cameraTrack=null,roomId="";
function status(message){$("liveStatus").textContent=message}
function token(){return localStorage.getItem(tokenKey)||""}
function resetButtons(){const connected=!!room;$("connectButton").disabled=connected;$("micButton").disabled=!micTrack;$("cameraButton").disabled=!cameraTrack;$("leaveButton").disabled=!connected}
function addTrack(track){const element=track.attach();if(track.kind==="video"){element.autoplay=true;element.playsInline=true;element.style.width="100%";element.style.height="100%";$("liveStage").replaceChildren(element)}else{$("liveStage").append(element)}}
async function connect(){if(!token()){location.replace("blogger.html");return}if(!API){status("نشانی سرور تنظیم نشده است.");return}$("connectButton").disabled=true;status("در حال دریافت مجوز اتصال از سرور...");
try{const response=await fetch(API+"/api/creator/rooms/"+encodeURIComponent(roomId)+"/livekit-token",{method:"POST",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},body:"{}"});const data=await response.json().catch(()=>({}));if(!response.ok||!data.success)throw new Error(data.message||"دریافت مجوز اتصال ناموفق بود.");$("liveTitle").textContent=data.room.title;$("liveMeta").textContent=(data.room.roomType==="audio"?"اتاق صوتی":"اتاق تصویری")+" · ظرفیت "+data.room.capacity+" نفر";room=new Room({adaptiveStream:true,dynacast:true});room.on(RoomEvent.TrackSubscribed,(track)=>addTrack(track));room.on(RoomEvent.Disconnected,()=>{status("اتصال قطع شد.");room=null;localTracks=[];micTrack=null;cameraTrack=null;resetButtons()});status("در حال اتصال به سرور زنده...");
await room.connect(data.serverUrl,data.token);
localTracks=await createLocalTracks({audio:true,video:data.room.roomType==="video"});
for(const track of localTracks){await room.localParticipant.publishTrack(track);if(track.kind==="audio")micTrack=track;else if(track.kind==="video"){cameraTrack=track;addTrack(track)}}
status("اتصال زنده برقرار شد. میکروفون و دوربین در دسترس هستند.");resetButtons();
}catch(error){status(error.message||"اتصال برقرار نشد.");if(room){await room.disconnect().catch(()=>{});room=null}resetButtons();$("connectButton").disabled=false}}
async function leave(){if(room)await room.disconnect();localTracks.forEach(t=>t.stop());localTracks=[];micTrack=null;cameraTrack=null;room=null;$("liveStage").replaceChildren(Object.assign(document.createElement("p"),{className:"live-note",textContent:"از اتاق خارج شدی."}));status("اتصال قطع شد.");resetButtons()}
$("connectButton").addEventListener("click",connect);$("leaveButton").addEventListener("click",leave);
$("micButton").addEventListener("click",async()=>{if(!micTrack)return;const enabled=!micTrack.isMuted;if(enabled)await micTrack.mute();else await micTrack.unmute();$("micButton").textContent=enabled?"روشن‌کردن میکروفون":"خاموش‌کردن میکروفون"});
$("cameraButton").addEventListener("click",async()=>{if(!cameraTrack)return;const enabled=!cameraTrack.isMuted;if(enabled)await cameraTrack.mute();else await cameraTrack.unmute();$("cameraButton").textContent=enabled?"روشن‌کردن دوربین":"خاموش‌کردن دوربین"});
roomId=new URLSearchParams(location.search).get("room")||"";
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)){status("شناسه اتاق معتبر نیست.");$("connectButton").disabled=true}
if(!token())location.replace("blogger.html");
window.addEventListener("beforeunload",()=>{if(room)room.disconnect()});
