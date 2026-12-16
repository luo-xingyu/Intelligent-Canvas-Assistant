import { study, storagePanel } from "../features/workspace";
import { CampusContent } from "../features/School";
import { useData } from "./shared";
import { Tabs, Button } from "antd";
import { useAppStore } from "../stores/useAppStore";
export default function CampusPage() {
  const tab = useAppStore((s) => s.tab);
  return (
    <>
      <Tabs
        size="large"
        data-testid="campus-tabs"
        activeKey={String(tab)}
        items={[
          { label: "课程录屏", key: "4" },
          { label: "交大云盘", key: "5" },
        ]}
        onChange={(v) => study.route(Number(v))}
        tabBarExtraContent={
          tab === 5 && (
            <Button onClick={() => storagePanel()}>配置本地同步文件夹</Button>
          )
        }
      />
      <CampusContent key={tab} video={tab === 4} data={useData()} />
    </>
  );
}
