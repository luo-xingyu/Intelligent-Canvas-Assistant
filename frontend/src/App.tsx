import { usePrompt } from "./features/confirmAction";
import { closeBox, useDialog } from "./features/workspace";
import { ArchiveMonitor } from "./features/Archive";
import { study, tell } from "./features/workspace";
import { useEffect, useLayoutEffect, useState } from "react";
import { ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { useLocation, useNavigate } from "react-router-dom";
import { start, route } from "./bridge";
import { foreground, buildAntdTheme } from "./theme/buildAntdTheme";
import { useAppStore } from "./stores/useAppStore";
import { useThemeStore } from "./stores/useThemeStore";
import AppLayout from "./components/layout/AppLayout";
import CommandPalette from "./components/common/CommandPalette";
import MentorDrawer from "./components/overlays/MentorDrawer";
import TransferDrawer from "./components/overlays/TransferDrawer";
import ConfirmActionModal from "./components/overlays/ConfirmActionModal";
import OnboardingModal from "./components/overlays/OnboardingModal";
import UpdateModal from "./components/overlays/UpdateModal";
const media = matchMedia("(prefers-color-scheme: dark)");
export default function App() {
  const a = useThemeStore(),
    [system, systemChanged] = useState(media.matches),
    dark = a.mode === "system" ? system : a.mode === "dark";
  const config = buildAntdTheme(a, dark);
  const navigate = useNavigate(),
    { pathname } = useLocation(),
    ready = useAppStore((s) => s.ready);
  useEffect(() => {
    const listen = () => systemChanged(media.matches);
    media.addEventListener("change", listen);
    return () => media.removeEventListener("change", listen);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? "dark" : "light";
    root.dataset.density = a.density;
    root.style.backgroundColor = "var(--bg-canvas)";
    root.style.setProperty("--accent", config.token!.colorPrimary!);
    root.style.setProperty(
      "--on-accent",
      foreground(config.token!.colorPrimary!),
    );
    root.style.fontSize = a.font + "px";
  }, [a, dark]);
  useEffect(() => start(navigate), []);
  useLayoutEffect(
    () => () => {
      usePrompt.getState().current?.finish(false);
      if (useDialog.getState().kind) closeBox();
    },
    [pathname],
  );
  useEffect(() => {
    if (!ready) return;
    const token = pathname.match(/^\/review[=/](.+)/)?.[1];
    if (token) {
      study.review(token).catch((e) => tell(e.message));
      return;
    }
    const i = route(pathname),
      name = pathname.startsWith("/courses/")
        ? decodeURIComponent(pathname.slice(9))
        : "";
    const state = useAppStore.getState();
    if (i !== state.tab || (i === 7 && name !== state.course))
      study.route(i, name);
  }, [pathname, ready]);
  return (
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      locale={zhCN}
      theme={config}
      componentSize={a.density === "compact" ? "small" : "middle"}
    >
      <AppLayout />
      {ready && <ArchiveMonitor />}
      <CommandPalette />
      <TransferDrawer />
      <MentorDrawer />
      <ConfirmActionModal />
      <OnboardingModal />
      <UpdateModal />
    </ConfigProvider>
  );
}
