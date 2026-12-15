import {
  FileCode,
  FileSpreadsheet,
  FileText,
  FileArchive,
  Film,
  Presentation,
} from "lucide-react";
export default function FileTypeIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  const [Icon, color] =
    ext === "pdf"
      ? [FileText, "#e35252"]
      : ext?.startsWith("ppt")
        ? [Presentation, "#ea8131"]
        : ext?.startsWith("xls")
          ? [FileSpreadsheet, "#159760"]
          : ext === "zip"
            ? [FileArchive, "#b08b25"]
            : ext === "mp4"
              ? [Film, "#955dd9"]
              : ["js", "py", "cpp", "ts"].includes(ext || "")
                ? [FileCode, "#159994"]
                : [FileText, "#408be4"];
  return <Icon color={color} />;
}
