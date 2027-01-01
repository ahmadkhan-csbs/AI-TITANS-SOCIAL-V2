import {download} from "./session.js";
import {t} from "./locale.js";

const $ = id=>document.getElementById(id);
const canvas = $("mediaCanvas");
const ctx = canvas.getContext("2d");
const clip = $("clip");
const input = $("sourceMedia");
let url, source, frame;
const message = text => $("mediaMessage").textContent = text;
const amount = id => Number($(id).value)/100;

function paint() {
    if (!source) return;
    const w = source.videoWidth || source.naturalWidth;
    const h = source.videoHeight || source.naturalHeight;
    const ratio = Number($("ratio").value);
    const max = source === clip ? 1280 : 1920;
    const width = Math.round(Math.min(max,1080*ratio)/2)*2;
    const height = Math.round(Math.min(max,width/ratio)/2)*2;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    const scale = Math.max(width/w,height/h)*amount("zoom");
    ctx.save();
    ctx.fillStyle = "#101523";
    ctx.fillRect(0,0,width,height);
    ctx.filter = "brightness("+amount("brightness")+") contrast("+amount("contrast")+")";
    ctx.drawImage(source,(width-w*scale)*amount("panX"),(height-h*scale)*amount("panY"),w*scale,h*scale);
    ctx.restore();
    const text = $("overlay").value.trim();
    if (text) {
        const font = Math.round(width*.055);
        ctx.fillStyle = "#091023cd";
        ctx.fillRect(0,height-font*2.4,width,font*2.4);
        ctx.fillStyle = "white";
        ctx.font = "bold "+font+"px system-ui";
        ctx.textAlign = "center";
        ctx.fillText(text,width/2,height-font*.85,width*.9);
    }
}
function tick() {
    paint();
    if (!clip.paused && !clip.ended) frame = requestAnimationFrame(tick);
}
clip.onplay = () => {cancelAnimationFrame(frame); tick();};
clip.onseeked = paint;
$("edits").oninput = paint;
$("clipFrom").onchange = () => {clip.currentTime = Number($("clipFrom").value);};
function clear() {
    source = null;
    cancelAnimationFrame(frame);
    clip.pause();
    clip.removeAttribute("src");
    clip.load();
    if (url) URL.revokeObjectURL(url);
    $("edits").hidden = true;
    $("mediaSlot").textContent = t("Photo or video required","फ़ोटो या वीडियो ज़रूरी है");
    message("");
}
$("clearMedia").onclick = () => {clear();input.value = "";};
input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    clear();
    const src = url = URL.createObjectURL(file);
    const video = file.type.startsWith("video/");
    const media = video ? clip : new Image();
    try {
        if (video) {
            await new Promise((resolve,reject) => {
                clip.onloadeddata = resolve;
                clip.onerror = reject;
                clip.src = src;
            });
            if (!Number.isFinite(clip.duration)) throw new Error();
            $("clipFrom").value = 0;
            $("clipTo").value = Math.min(60,clip.duration).toFixed(2);
        } else {
            media.src = src;
            await media.decode();
        }
        if (url !== src) return;
        source = media;
        clip.hidden = $("trim").hidden = !video;
        $("edits").hidden = false;
        paint();
        if (video) message(t("Export up to 60 seconds in real time. Keep this tab visible.","60 सेकंड तक निर्यात करें। टैब खुला रखें।"));
    } catch {
        if (url === src) message(t("This browser could not load that file.","यह फ़ाइल नहीं खुल सकी।"));
    }
};

async function record() {
    const from = $("clipFrom").valueAsNumber;
    const to = $("clipTo").valueAsNumber;
    if (!(from >= 0 && to > from && to <= clip.duration + .01 && to-from <= 60)) {
        throw new Error(t("Choose a valid range up to 60 seconds.","60 सेकंड तक की सही समय सीमा चुनें।"));
    }
    if (!window.MediaRecorder || !clip.captureStream || !canvas.captureStream || !MediaRecorder.isTypeSupported("video/webm")) {
        throw new Error(t("Use desktop Chrome for WebM video export.","वीडियो के लिए डेस्कटॉप Chrome इस्तेमाल करें।"));
    }
    clip.pause();
    clip.controls = false;
    clip.playbackRate = 1;
    clip.currentTime = from;
    if (clip.seeking) await new Promise(resolve=>clip.addEventListener("seeked",resolve,{once:true}));
    paint();
    const stream = canvas.captureStream(30);
    const tracks = clip.captureStream();
    for (const track of tracks.getAudioTracks()) stream.addTrack(track);
    let timer, recorder;
    try {
        recorder = new MediaRecorder(stream,{mimeType:"video/webm"});
        const chunks = [];
        await new Promise((resolve,reject)=>{
            recorder.ondataavailable = event => {if (event.data.size) chunks.push(event.data);};
            recorder.onstop = resolve;
            recorder.onerror = () => reject(new Error(t("Recording failed.","रिकॉर्डिंग नहीं हुई।")));
            recorder.start();
            const deadline = Date.now()+70000;
            timer = setInterval(()=>{
                if (document.hidden || Date.now()>deadline) return reject(new Error(t("Keep this tab open during export.","निर्यात के समय टैब खुला रखें।")));
                if ((clip.currentTime >= to || clip.ended) && recorder.state === "recording") recorder.stop();
            },25);
            clip.play().catch(reject);
        });
        if (!chunks.length) throw new Error(t("Video export failed.","वीडियो एक्सपोर्ट नहीं हुआ।"));
        return new Blob(chunks,{type:"video/webm"});
    } finally {
        clearInterval(timer);
        clip.pause();
        if (recorder?.state === "recording") recorder.stop();
        for (const track of [...stream.getTracks(),...tracks.getTracks()]) track.stop();
    }
}
$("exportMedia").onclick = async () => {
    input.disabled = $("edits").disabled = true;
    message(t("Exporting…","निर्यात हो रहा है…"));
    try {
        paint();
        const video = source === clip;
        const file = video ? await record() : await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
        if (!file) throw new Error(t("Could not export file.","फ़ाइल एक्सपोर्ट नहीं हुई।"));
        download(video ? "post.webm" : "post.png",file,file.type);
        message(t("Download started. Review before posting.","डाउनलोड शुरू हुआ। पोस्ट करने से पहले जाँचें।"));
    } catch (error) {message(error.message);}
    finally {
        input.disabled = $("edits").disabled = false;
        clip.controls = true;
    }
};
