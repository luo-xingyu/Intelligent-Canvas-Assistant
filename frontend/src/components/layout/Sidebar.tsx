import { useActiveCloud } from "../../features/CloudTransfers";
import { useActiveArchives } from "../../features/Archive";
import { connections } from "../../features/workspace";
import {
  LayoutDashboard,
  BookOpen,
  ClipboardList,
  CalendarDays,
  FolderOpen,
  MessagesSquare,
  School,
  Settings2,
  PanelLeft,
  Download,
  Moon,
  Sun,
  Monitor,
} from "lucide-react";
import { Progress } from "antd";
import { Link } from "react-router-dom";
import { paths, titles } from "../../bridge";
import { useThemeStore, change } from "../../stores/useThemeStore";
import { useAppStore } from "../../stores/useAppStore";
import { refresh, useTransferStore } from "../../stores/useTransferStore";
const links = [
  [6, LayoutDashboard],
  [7, BookOpen],
  [0, ClipboardList],
  [2, FolderOpen],
  [8, CalendarDays],
  [3, MessagesSquare],
  [4, School],
] as const;
export default function Sidebar() {
  const { tab, snapshot, ready } = useAppStore(),
    { collapsed, mode } = useThemeStore();
  const count =
    useActiveCloud() +
    useActiveArchives() +
    useTransferStore(
      (s) => s.rows.filter((r) => ["等待", "传输中"].includes(r.status)).length,
    );
  const rows = useTransferStore((s) => s.rows);
  const total = rows.reduce((a, x) => a + (x.total || 0), 0);
  const bytes = rows.reduce((a, x) => a + (x.bytes || 0), 0);
  const pending = Object.values(snapshot?.items || {}).filter(
    (i) => i.kind === "a" && !i.submitted,
  ).length;
  const Mode = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  return (
    <div className="sidebar">
      <div className="logoRow">
        <img width="32" src="/static/zhike.svg" alt="" />
        <b>知课</b>
        <button
          id="collapse"
          title={collapsed ? "展开侧栏" : "折叠侧栏"}
          aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
          data-testid="collapse"
          onClick={() => change({ collapsed: !collapsed })}
        >
          <PanelLeft />
        </button>
      </div>
      <div className="links">
        {links.map(([i, Icon]) => (
          <Link
            key={i}
            id={"nav" + i}
            title={titles[i]}
            aria-label={
              i === 0 && pending
                ? `${titles[i]}（${pending} 项未交）`
                : titles[i]
            }
            data-testid={"nav-" + paths[i]}
            aria-current={
              tab === i || (i === 4 && tab === 5) ? "page" : undefined
            }
            to={"/" + paths[i]}
          >
            <Icon />
            <span>{titles[i]}</span>
            {i === 0 && pending > 0 && <em>{pending}</em>}
          </Link>
        ))}
      </div>
      <div className="foot">
        <button
          data-testid="transfers"
          disabled={!ready}
          title="任务中心 · 传输队列"
          onClick={() => {
            useAppStore.setState({ drawer: "transfers" });
            void refresh();
          }}
        >
          {count ? (
            <Progress
              type="circle"
              size={22}
              showInfo={false}
              percent={total ? Math.min(100, (100 * bytes) / total) : 0}
            />
          ) : (
            <Download />
          )}
          <span>任务中心 {count || ""}</span>
        </button>
        <button
          data-testid="theme-toggle"
          title="切换外观"
          onClick={() =>
            change({
              mode:
                document.documentElement.dataset.theme === "dark"
                  ? "light"
                  : "dark",
            })
          }
        >
          <Mode />
          <span>
            {{ light: "浅色模式", dark: "深色模式", system: "跟随系统" }[mode]}
          </span>
        </button>
        <Link
          data-testid="nav-settings"
          id="settingsLink"
          to="/settings"
          aria-current={tab === 11 ? "page" : undefined}
          title="设置"
          aria-label="设置"
        >
          <Settings2 />
          <span>设置</span>
        </Link>
        <button
          id="mode"
          data-testid="connection"
          title={
            (snapshot?.live ? "已连接" : "演示模式") +
            " · " +
            (snapshot?.model || "")
          }
          aria-label={snapshot?.live ? "已连接" : "演示模式"}
          disabled={!snapshot}
          onClick={() => connections()}
        >
          {snapshot?.live
            ? "● 已连接 · " +
              Object.keys(snapshot.courses || {}).length +
              " 门课"
            : "● 演示模式"}
        </button>
      </div>
    </div>
  );
}
