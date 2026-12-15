/* Local controls for ordinary HTML5 video elements in the official lecture player.
   No request interception, credentials, or media extraction. */
(() => {
  if (
    location.protocol !== "https:" ||
    !["v.sjtu.edu.cn", "oc.sjtu.edu.cn"].includes(location.hostname)
  )
    return;
  let active, panel, storageKey;
  function attach() {
    const video = [...document.querySelectorAll("video")]
      .filter(
        (v) =>
          v.clientWidth > 230 && v.duration > 0 && Number.isFinite(v.duration),
      )
      .sort((a, b) => b.clientWidth - a.clientWidth)[0];
    if (!video || (video === active && panel?.isConnected)) return;
    active = video;
    panel?.remove();
    const key =
      "zhike.lecture." +
      location.pathname +
      "." +
      document.title +
      "." +
      Math.round(video.duration);
    storageKey = key;
    panel = document.createElement("div");
    panel.style.cssText =
      "position:fixed;z-index:2147483600;right:14px;bottom:80px";
    const s = panel.attachShadow({ mode: "closed" });
    s.innerHTML = `<style>section{background:#fff;color:#193744;width:300px;padding:15px;border-radius:13px;box-shadow:0 5px 28px #17344540;font:14px/1.6 sans-serif}button,input,select{margin:3px 0;padding:8px;border:1px solid #ccdcd9;background:white;color:#164939;border-radius:8px;font:14px sans-serif;max-width:100%;box-sizing:border-box}button{cursor:pointer}#open,#add{background:#096b5c;color:white;border:none;padding:10px 14px}#open{float:right}#list{max-height:30vh;overflow:auto}#list button{width:100%;text-align:left}input{width:100%}strong{margin-right:12px}small{display:block}</style>
 <button id="open">知课 · 随堂笔记</button><section hidden><strong>随堂笔记</strong><select><option>1</option><option>1.25</option><option>1.5</option><option>1.75</option><option>2</option></select> 倍　<button id="hide">收起</button>
 <button id="back" hidden></button><input id="note" placeholder="在当前时间点记录重点"><button id="add">添加笔记</button> <button id="copy">复制笔记和字幕</button><input id="filter" placeholder="搜索笔记和播放器字幕"><div id="list"></div><small>仅保存在此设备，点击时间跳转。</small></section>`;
    const $ = (v) => s.querySelector(v);
    const time = (n) => new Date(n * 1000).toISOString().slice(11, 19);
    let saved = JSON.parse(localStorage.getItem(key) || '{"notes":[]}');
    function render() {
      const lines = [...saved.notes];
      for (const track of video.textTracks)
        if (track.cues && ["subtitles", "captions"].includes(track.kind))
          for (const cue of track.cues)
            lines.push([cue.startTime, cue.text || ""]);
      $("#list").replaceChildren();
      for (const [t, v] of lines
        .sort((a, b) => a[0] - b[0])
        .filter((r) => r[1].includes($("#filter").value))
        .slice(0, 350)) {
        const b = document.createElement("button");
        b.textContent = time(t) + "  " + v;
        b.onclick = () => (video.currentTime = t);
        $("#list").append(b);
      }
    }
    if (saved.time > 5 && saved.time < video.duration - 4) {
      const last = saved.time;
      $("#back").hidden = false;
      $("#back").textContent = "继续上次 " + time(last);
      $("#back").onclick = () => (video.currentTime = last);
    }
    $("select").onchange = (e) => (video.playbackRate = Number(e.target.value));
    $("#open").onclick = () => {
      $("section").hidden = false;
      $("#open").hidden = true;
      render();
    };
    $("#hide").onclick = () => {
      $("section").hidden = true;
      $("#open").hidden = false;
    };
    $("#filter").oninput = render;
    $("#add").onclick = () => {
      if (!$("#note").value.trim()) return;
      saved.notes.push([video.currentTime, $("#note").value]);
      localStorage.setItem(key, JSON.stringify(saved));
      $("#note").value = "";
      render();
    };
    $("#copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText($("#list").innerText);
        $("#copy").textContent = "已复制";
      } catch {
        $("#copy").textContent = "请手动复制";
      }
    };
    video.addEventListener("timeupdate", () => {
      if (
        storageKey === key &&
        Math.abs((saved.time || 0) - video.currentTime) > 4
      ) {
        saved.time = video.currentTime;
        localStorage.setItem(key, JSON.stringify(saved));
      }
    });
    document.body.append(panel);
  }
  setInterval(attach, 2200);
})();
