// The campus uploader handles authentication, destination, conflicts and transfer.
(() => {
  if (location.origin !== "https://pan.sjtu.edu.cn") return false;
  window.__zhikeStop?.();
  const channel = window.chrome.webview;
  let pending;
  const stop = () => {
    clearTimeout(expiry);
    channel.removeEventListener("message", receive);
    window.removeEventListener("click", select, true);
    pending = null;
  };
  const select = (event) => {
    const input = event.target;
    if (
      !pending ||
      !(input instanceof HTMLInputElement) ||
      input.type !== "file" ||
      input.webkitdirectory
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const transfer = new DataTransfer();
    transfer.items.add(pending);
    stop();
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    channel.postMessage("sent");
  };
  const receive = async (e) => {
    if (e.data !== "zhike-file" || !e.additionalObjects?.length) return;
    try {
      pending = await e.additionalObjects[0].getFile();
      window.addEventListener("click", select, true);
      channel.postMessage("ready");
    } catch {
      stop();
      channel.postMessage("error");
    }
  };
  const expiry = setTimeout(stop, 120000);
  window.__zhikeStop = stop;
  channel.addEventListener("message", receive);
  return true;
})();
