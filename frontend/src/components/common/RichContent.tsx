import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import highlight from "rehype-highlight";

export default function RichContent({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, highlight]}
        skipHtml
        components={{
          img: () => null,
          pre: ({ children }) => (
            <div className="codeSample">
              <button
                onClick={(e) =>
                  navigator.clipboard.writeText(
                    e.currentTarget.nextElementSibling?.textContent || "",
                  )
                }
              >
                复制代码
              </button>
              <pre>{children}</pre>
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
