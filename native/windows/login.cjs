// WSL child: isolated browser context; only the parent receives the session via stdout.
const { chromium } = require(process.argv[2]);
const [site, url, base] = process.argv.slice(3);
const send = (value) => process.stdout.write(JSON.stringify(value) + "\n");
async function run() {
  let browser;
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      browser = await chromium.launch({
        channel,
        headless: site === "scan",
        chromiumSandbox: true,
        timeout: 12000,
      });
      break;
    } catch {}
  }
  if (!browser) throw Error();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.bringToFront();
    send("open");
    if (site === "probe" || site === "scan") return;
    let finish, personal, quota;
    const done = new Promise((resolve) => {
      finish = resolve;
    });
    browser.on("disconnected", () => finish(null));
    context.on("response", async (response) => {
      if (!response.ok()) return;
      try {
        const u = new URL(response.url());
        if (
          site === "pan" &&
          u.origin === "https://pan.sjtu.edu.cn" &&
          u.pathname === "/user/v1/space/1"
        ) {
          const usage = await response.json();
          if (usage.hasPersonalSpace && Number(usage.capacity) > 0) {
            quota = Number(usage.capacity);
            if (personal) finish({ ...personal, quota });
          }
        } else if (
          site === "pan" &&
          u.origin === "https://pan.sjtu.edu.cn" &&
          u.pathname === "/user/v1/space/1/personal"
        ) {
          const info = await response.json();
          if (info.libraryId && info.spaceId && info.accessToken) {
            personal = info;
            if (quota) finish({ ...info, quota });
            else setTimeout(() => finish(info), 2500).unref();
          }
        } else if (site === "video" && response.url().startsWith(base)) {
          const token = await response.request().headerValue("jwt-token");
          if (token) finish(token);
        }
      } catch {}
    });
    context.on("page", (p) => p.on("close", check));
    function check() {
      if (!context.pages().length) finish(null);
    }
    page.on("close", check);
    const timer = setTimeout(() => finish(null), 420000);
    try {
      await page.goto(url, { waitUntil: "commit", timeout: 60000 });
      send("loaded");
      if (process.argv[6] === "verify") {
        await page.waitForTimeout(4500);
        send({ host: new URL(page.url()).hostname, title: await page.title() });
        return;
      }
      send(await done);
    } finally {
      clearTimeout(timer);
    }
  } finally {
    await browser.close();
  }
}
run().catch(() => {
  process.exitCode = 1;
});
