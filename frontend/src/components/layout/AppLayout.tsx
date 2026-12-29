import StudyTabs from "../../features/StudyTabs";
import { connections, useNotice } from "../../features/workspace";
import { Dialogs, Updates, Grades } from "../../features/Dialogs";
import NotificationDrawer from "../overlays/NotificationDrawer";
import QuickLookModal from "../common/QuickLookModal";
import CampusPage from "../../pages/CampusPage";
import AssistantPage from "../../pages/AssistantPage";
import CourseDetailPage from "../../pages/CourseDetailPage";
import CalendarPage from "../../pages/CalendarPage";
import AssignmentsPage from "../../pages/AssignmentsPage";
import FilesPage from "../../pages/FilesPage";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { useThemeStore } from "../../stores/useThemeStore";
import { useAppStore } from "../../stores/useAppStore";
import { Skeleton } from "antd";
import { useLocation } from "react-router-dom";
import OverviewPage from "../../pages/OverviewPage";
import CoursesPage from "../../pages/CoursesPage";
import SettingsPage from "../../pages/SettingsPage";
export default function AppLayout() {
  const notice = useNotice((s) => s.text);
  const { snapshot, tab, course, failed, ready } = useAppStore();
  const settings = useLocation().pathname === "/settings";
  return (
    <div className={useThemeStore((s) => s.collapsed) ? "shell slim" : "shell"}>
      <Sidebar />
      <div className="workspace">
        <TopBar />
        <div className="content">
          {snapshot?.offline && (
            <div className="demoNote">
              离线阅读 · 仅显示上次同步的数据。联网后点击同步。
            </div>
          )}
          {notice && (
            <div id="toast" role="status">
              {notice}
            </div>
          )}
          {ready && snapshot && <StudyTabs key={snapshot.profile} />}
          {!ready && !failed && !settings && <Skeleton active />}
          {snapshot && tab === 6 && <OverviewPage data={snapshot} />}
          {snapshot && tab === 7 && !course && <CoursesPage />}
          {settings && <SettingsPage data={snapshot} />}
          {snapshot && tab === 0 && <AssignmentsPage />}
          {snapshot && tab === 2 && <FilesPage key={snapshot.profile} />}
          {snapshot && tab === 7 && course && <CourseDetailPage key={course} />}
          {snapshot && tab === 8 && <CalendarPage />}
          {snapshot && tab === 3 && <AssistantPage />}
          {snapshot && [4, 5].includes(tab) && <CampusPage />}
          <QuickLookModal />
          <NotificationDrawer />
          <Dialogs />
          {snapshot && tab === 1 && <Updates />}
          {snapshot && tab === 9 && <Grades />}
          {failed && !settings && (
            <div className="sheet">
              无法读取课程{" "}
              <button onClick={() => connections()}>检查 Canvas 设置</button>{" "}
              <button onClick={() => location.reload()}>重试</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
