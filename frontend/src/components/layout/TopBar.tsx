import { sync, dock } from "../../features/workspace";
import { useState } from "react";
import {
  Bell,
  Search,
  Sparkles,
  GraduationCap,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { Badge, Button, Popover, Tooltip } from "antd";
import { Link, useNavigate } from "react-router-dom";
import { set, useAppStore } from "../../stores/useAppStore";
import { titles } from "../../bridge";
import { date } from "../../pages/shared";
import { useUnread } from "../overlays/NotificationDrawer";
export default function TopBar() {
  const { ready, course, tab, snapshot, syncing } = useAppStore(),
    { count, read } = useUnread();
  const today = new Date();
  const navigate = useNavigate();
  const [accountOpen, setAccountOpen] = useState(false);
  const account = snapshot?.live
    ? snapshot.accountName || "账号名称不可用"
    : snapshot
      ? "演示课程"
      : "未连接";
  return (
    <div className="top">
      <div>
        <strong id="title" title={tab === 7 && course ? course : titles[tab]}>
          {tab === 7 && course ? (
            <>
              <span className="crumb">
                <Link to="/courses">我的课程</Link> /{" "}
              </span>
              {course}
            </>
          ) : (
            titles[tab]
          )}
        </strong>
        <small id="today">
          {today.getMonth() + 1}/{today.getDate()} 周
          {"日一二三四五六"[today.getDay()]}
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
          <span>成绩</span>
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
        <Popover
          placement="bottomRight"
          trigger={["hover", "click"]}
          open={accountOpen}
          onOpenChange={setAccountOpen}
          mouseLeaveDelay={0.2}
          content={
            <div data-testid="account-popover">
              <p>当前账号：{account}</p>
              <Button
                size="small"
                onClick={() => {
                  setAccountOpen(false);
                  navigate("/settings?section=canvas");
                }}
              >
                切换账号
              </Button>
            </div>
          }
        >
          <button
            type="button"
            aria-label="Canvas账号"
            aria-expanded={accountOpen}
            data-testid="switch-account"
          >
            <UserRound />
          </button>
        </Popover>
      </div>
    </div>
  );
}
