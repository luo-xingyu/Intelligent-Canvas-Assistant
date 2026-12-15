import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { useThemeStore } from "../../stores/useThemeStore";
import { useAppStore } from "../../stores/useAppStore";
import { Segmented, Skeleton } from "antd";
import OverviewPage from "../../pages/OverviewPage";
import CoursesPage from "../../pages/CoursesPage";
import SettingsPage from "../../pages/SettingsPage";
export default function AppLayout() {
  const { snapshot, tab, course, failed, ready } = useAppStore();
  return (
    <div className={useThemeStore((s) => s.collapsed) ? "shell slim" : "shell"}>
      <Sidebar />
      <div className="workspace">
        <TopBar />
        <div className="content">
          <div className="stamp" id="stamp" />
          {!ready && !failed && <Skeleton active />}
          {snapshot && tab === 6 && <OverviewPage data={snapshot} />}
          {snapshot && tab === 7 && !course && <CoursesPage />}
          {snapshot && tab === 11 && <SettingsPage data={snapshot} />}
          {(tab === 4 || tab === 5) && (
            <Segmented
              data-testid="campus-tabs"
              value={tab}
              options={[
                { label: "课程录屏", value: 4 },
                { label: "交大云盘", value: 5 },
              ]}
              onChange={(v) => study.route(v)}
            />
          )}
          <section id="view" data-testid="page-content" />
        </div>
      </div>
    </div>
  );
}
