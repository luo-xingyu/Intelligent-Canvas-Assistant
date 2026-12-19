import { todo, study, dock } from "../../features/workspace";
import { Drawer, Button, Empty } from "antd";
import { useAppStore, set } from "../../stores/useAppStore";
import { date, pref } from "../../pages/shared";
export function useUnread() {
  const data = useAppStore((s) => s.snapshot),
    key = "zhike.read." + data?.profile;
  const seen = pref<string[]>(key, []);
  const ids = data?.news?.map((n) => n.id + "@" + n.at) || [];
  return {
    count: ids.filter((id) => !seen.includes(id)).length,
    read() {
      localStorage.setItem(key, JSON.stringify(ids));
      set({ notifications: true });
    },
  };
}
export default function NotificationDrawer() {
  const { snapshot: data, notifications, article } = useAppStore();
  if (!data) return null;
  const x = article ? data.items[article] : undefined;
  return (
    <>
      <Drawer
        title="通知与待办"
        width={450}
        open={notifications}
        onClose={() => set({ notifications: false })}
        data-testid="notifications"
      >
        {data.news?.slice(0, 50).map((n, i) => {
          const x = data.items[n.id];
          return (
            x && (
              <section key={i} className="resource">
                <span>
                  <b>{x.name}</b>
                  <small>
                    {x.course} · {date(n.at)}
                  </small>
                  <Button type="link" onClick={() => set({ article: x.id })}>
                    阅读原文
                  </Button>
                  {x.kind === "n" && (
                    <Button onClick={() => todo(x.id)}>加入待办</Button>
                  )}
                </span>
              </section>
            )
          );
        })}
        {!data.news?.length && <Empty description="暂无新动态" />}
        <h3>待办</h3>
        {!Object.keys(data.todos).length && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无待办" />
        )}
        {Object.values(data.todos).map((t) => (
          <p key={t.id}>
            {t.name} · {t.time}
          </p>
        ))}
        <Button
          onClick={() => {
            set({ notifications: false });
            study.route(1);
          }}
        >
          全部动态与待办
        </Button>
      </Drawer>
      <Drawer
        title={x?.name}
        width={540}
        open={!!x}
        onClose={() => set({ article: undefined })}
        data-testid="announcement"
      >
        {x && (
          <>
            <small>{x.course}</small>
            <p style={{ whiteSpace: "pre-wrap" }}>{x.body}</p>
            <div className="flow">
              {x.kind === "n" && (
                <Button
                  onClick={() => {
                    set({ article: undefined });
                    todo(x.id);
                  }}
                >
                  加入待办
                </Button>
              )}
              <Button
                onClick={() => {
                  set({ article: undefined });
                  dock([x.id]);
                }}
              >
                问 AI
              </Button>
              {x.url?.startsWith("https://") && (
                <a href={x.url} target="_blank" rel="noreferrer">
                  Canvas 原文 ↗
                </a>
              )}
            </div>
          </>
        )}
      </Drawer>
    </>
  );
}
