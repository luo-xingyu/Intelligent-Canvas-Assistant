import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import highlight from "rehype-highlight";

export default function RichContent({
  text,
  onReference,
}: {
  text: string;
  onReference?: (index: number) => void;
}) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, highlight]}
        skipHtml
        components={{
          img: () => null,
          a: ({ href, children }) =>
            onReference && /^#zhike-ref-\d+$/.test(href || "") ? (
              <button
                className="sourceNumber"
                onClick={() => onReference(Number(href!.slice(11)))}
              >
                {children}
              </button>
            ) : (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ),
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
        {onReference
          ? text.replace(/〔(\d+)〕/g, "[〔$1〕](#zhike-ref-$1)")
          : text}
      </Markdown>
    </div>
  );
}
