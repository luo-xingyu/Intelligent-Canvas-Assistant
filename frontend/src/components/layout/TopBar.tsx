import { Bell, Search, Sparkles, GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import { set, useAppStore } from "../../stores/useAppStore";
export default function TopBar() {
  const { ready, course, tab } = useAppStore();
  return (
    <div className="top">
      <strong id="title" />
      {tab === 7 && course && <span className="crumb"> / {course}</span>}
      <span hidden id="today" />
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
        <Link id="nav1" data-testid="updates" title="通知与待办" to="/updates">
          <Bell />
        </Link>
        <button
          disabled={!ready}
          id="syncButton"
          data-testid="sync"
          onClick={() => sync()}
        >
          同步
        </button>
        <button
          className="accent"
          disabled={!ready}
          data-testid="mentor"
          onClick={() => dock()}
        >
          <Sparkles />
          <span>随课问 AI</span>
        </button>
      </div>
    </div>
  );
}
