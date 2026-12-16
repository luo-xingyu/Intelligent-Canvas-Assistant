import { sync, dock } from "../../features/workspace";
import { Bell, Search, Sparkles, GraduationCap, RefreshCw } from "lucide-react";
import { Badge, Tooltip } from "antd";
import { Link } from "react-router-dom";
import { set, useAppStore } from "../../stores/useAppStore";
import { titles } from "../../bridge";
import { date } from "../../pages/shared";
import { useUnread } from "../overlays/NotificationDrawer";
export default function TopBar() {
  const { ready, course, tab, snapshot, syncing } = useAppStore(),
    { count, read } = useUnread();
  return (
    <div className="top">
      <div>
        <strong id="title">
          {tab === 7 && course ? (
            <>
              <Link to="/courses">我的课程</Link> / {course}
            </>
          ) : (
            titles[tab]
          )}
        </strong>
        <small id="today">
          {new Date().toLocaleDateString("zh-CN", {
            month: "long",
            day: "numeric",
            weekday: "long",
          })}
        </small>
      </div>
      <div className="tools">
        <button
          disabled={!ready}
          className="find"
          data-testid="search"
          onClick={() => set({ palette: true })}
        >
          <Search />
          <span>搜索课程、作业、资料</span>
          <kbd>Ctrl K</kbd>
        </button>
        <Link id="nav9" data-testid="grades" title="成绩与反馈" to="/grades">
          <GraduationCap />
        </Link>
        <Badge count={count} size="small">
          <button
            id="nav1"
            data-testid="updates"
            title="通知与待办"
            onClick={read}
          >
            <Bell />
          </button>
        </Badge>
        <Tooltip title={"上次同步：" + date(snapshot?.synced)}>
          <button
            disabled={!ready || syncing}
            id="syncButton"
            data-testid="sync"
            onClick={() => sync()}
          >
            <RefreshCw className={syncing ? "rotate" : ""} />
            {syncing ? "同步中" : "同步"}
          </button>
        </Tooltip>
        <button
          className="accent"
          disabled={!ready}
          data-testid="mentor"
          onClick={() => dock()}
        >
          <Sparkles />
          <span>问 AI</span>
        </button>
      </div>
    </div>
  );
}
