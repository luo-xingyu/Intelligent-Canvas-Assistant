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
          <div hidden id="stamp" />
          {!ready && !failed && <Skeleton active />}
          {snapshot && tab === 6 && <OverviewPage data={snapshot} />}
          {snapshot && tab === 7 && !course && <CoursesPage />}
          {snapshot && tab === 11 && <SettingsPage data={snapshot} />}
          {snapshot && tab === 0 && <AssignmentsPage />}
          {snapshot && tab === 2 && <FilesPage />}
          {snapshot && tab === 7 && course && <CourseDetailPage key={course} />}
          {snapshot && tab === 8 && <CalendarPage />}
          {snapshot && tab === 3 && <AssistantPage />}
          {snapshot && [4, 5].includes(tab) && <CampusPage />}
          <QuickLookModal />
          <NotificationDrawer />
          <section id="view" data-testid="page-content" />
        </div>
      </div>
    </div>
  );
}
