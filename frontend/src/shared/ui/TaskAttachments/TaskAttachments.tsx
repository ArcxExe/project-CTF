import {
  Download,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileCode,
  FileCode2,
  FileImage,
  FileText,
  Link2,
  Paperclip,
} from "lucide-react";
import type { TaskAttachedMaterial } from "@/shared/api/services/challenges";
import { cn } from "@/shared/lib/cn";
import { formatFileSize, formatMaterialCategoryLabel } from "@/shared/types/material";
import { Badge } from "@/shared/ui/Badge/Badge";

export interface TaskAttachmentsProps {
  attachments?: string[] | null;
  attachedMaterials?: TaskAttachedMaterial[] | null;
  onOpenMaterial?: (material: TaskAttachedMaterial) => void;
  className?: string;
}

const ARCHIVE_EXTENSIONS = new Set(["zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar"]);
const CODE_EXTENSIONS = new Set([
  "py",
  "js",
  "ts",
  "tsx",
  "jsx",
  "c",
  "cpp",
  "h",
  "hpp",
  "go",
  "rs",
  "java",
  "rb",
  "sh",
  "bash",
  "sql",
  "json",
  "yaml",
  "yml",
  "xml",
  "css",
  "asm",
  "s",
]);
const TEXT_EXTENSIONS = new Set(["txt", "md", "pdf", "doc", "docx", "csv", "log", "rtf"]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico"]);

// Curated set of explicitly downloadable file extensions.
// Webpage routes like /login or .html/.php are intentionally excluded.
const FILE_EXTENSIONS = new Set([
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "odp",
  "rtf",
  "txt",
  "md",
  "csv",
  "log",
  "zip",
  "tar",
  "gz",
  "tgz",
  "bz2",
  "xz",
  "7z",
  "rar",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "bmp",
  "ico",
  "mp3",
  "wav",
  "ogg",
  "mp4",
  "webm",
  "py",
  "js",
  "ts",
  "tsx",
  "jsx",
  "c",
  "cpp",
  "h",
  "hpp",
  "go",
  "rs",
  "java",
  "rb",
  "sh",
  "bash",
  "sql",
  "json",
  "yaml",
  "yml",
  "xml",
  "css",
  "asm",
  "s",
  "pcap",
  "pcapng",
  "bin",
  "elf",
  "exe",
  "apk",
  "iso",
  "img",
  "dmp",
  "mem",
  "raw",
  "db",
  "sqlite",
  "sqlite3",
  "key",
  "pem",
  "pub",
  "crt",
  "cer",
  "ovpn",
  "conf",
  "cfg",
  "ini",
  "env",
]);

export const isAttachmentUrl = (value: string): boolean =>
  /^https?:\/\//i.test(value) || value.startsWith("/");

const safeDecodeURIComponent = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const formatMaterialCount = (count: number): string => {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) {
    return `${count} материалов`;
  }
  if (last > 1 && last < 5) {
    return `${count} материала`;
  }
  if (last === 1) {
    return `${count} материал`;
  }
  return `${count} материалов`;
};

const extractPathname = (url: string): string => {
  if (/^https?:\/\//i.test(url)) {
    try {
      return new URL(url).pathname;
    } catch {
      // Fall through to manual stripping
    }
  }
  return url.split("#")[0]?.split("?")[0] ?? url;
};

const formatWebsiteDisplay = (url: string): string => {
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      const path = parsed.pathname === "/" ? "" : parsed.pathname;
      return safeDecodeURIComponent(`${parsed.host}${path}`);
    } catch {
      return url;
    }
  }
  return safeDecodeURIComponent(url);
};

export interface ClassifiedAttachmentUrl {
  isFile: boolean;
  label: string;
  filename: string;
  extension: string | null;
  Icon: typeof Link2;
}

export const classifyAttachmentUrl = (url: string): ClassifiedAttachmentUrl => {
  const pathname = extractPathname(url);
  const segments = pathname.split("/").filter(Boolean);
  const lastSegment = segments.length > 0 ? segments[segments.length - 1] : "";
  const decodedSegment = safeDecodeURIComponent(lastSegment);
  const lowerSegment = decodedSegment.toLowerCase();

  let matchedExt = "";
  if (lowerSegment.endsWith(".tar.gz") && lowerSegment.length > ".tar.gz".length) {
    matchedExt = "tar.gz";
  } else {
    const dotIndex = lowerSegment.lastIndexOf(".");
    if (dotIndex > 0 && dotIndex < lowerSegment.length - 1) {
      const candidate = lowerSegment.slice(dotIndex + 1);
      if (FILE_EXTENSIONS.has(candidate)) {
        matchedExt = candidate;
      }
    }
  }

  if (!matchedExt) {
    return {
      isFile: false,
      label: formatWebsiteDisplay(url),
      filename: decodedSegment || url,
      extension: null,
      Icon: Link2,
    };
  }

  let Icon = File;
  if (matchedExt === "tar.gz" || ARCHIVE_EXTENSIONS.has(matchedExt)) {
    Icon = FileArchive;
  } else if (CODE_EXTENSIONS.has(matchedExt)) {
    Icon = FileCode;
  } else if (TEXT_EXTENSIONS.has(matchedExt)) {
    Icon = FileText;
  } else if (IMAGE_EXTENSIONS.has(matchedExt)) {
    Icon = FileImage;
  }

  return {
    isFile: true,
    label: decodedSegment,
    filename: decodedSegment,
    extension: matchedExt.toUpperCase(),
    Icon,
  };
};

const actionButtonClass =
  "inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const TaskAttachments = ({
  attachments,
  attachedMaterials,
  onOpenMaterial,
  className,
}: TaskAttachmentsProps) => {
  const linkItems = attachments ?? [];
  const docItems = attachedMaterials ?? [];
  const totalCount = linkItems.length + docItems.length;

  return (
    <div
      className={cn(
        "grid gap-3 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Paperclip className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>Материалы</span>
        </div>
        {totalCount > 0 && <Badge tone="neutral">{formatMaterialCount(totalCount)}</Badge>}
      </div>

      {totalCount > 0 ? (
        <ul className="grid gap-2">
          {docItems.map((material) => (
            <li
              key={`mat-${material.id}`}
              className="flex min-w-0 flex-wrap items-center gap-3 rounded-sm border border-border bg-card px-3 py-2.5 text-sm transition-colors hover:border-primary/40 sm:flex-nowrap"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary">
                <FileCode2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium text-foreground" title={material.title}>
                    {material.title}
                  </span>
                  <Badge tone="info">{formatMaterialCategoryLabel(material.category)}</Badge>
                </div>
                <div className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                  {material.originalFilename} · MD · {formatFileSize(material.fileSize)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenMaterial?.(material)}
                className={actionButtonClass}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Открыть</span>
              </button>
            </li>
          ))}

          {linkItems.map((att, idx) => {
            if (!isAttachmentUrl(att)) {
              return (
                <li
                  key={`txt-${idx}-${att}`}
                  className="flex min-w-0 items-center gap-3 rounded-sm border border-border bg-card px-3 py-2.5 text-sm"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <span className="min-w-0 flex-1 break-words text-foreground">{att}</span>
                </li>
              );
            }

            const { isFile, label, filename, extension, Icon } = classifyAttachmentUrl(att);

            return (
              <li
                key={`url-${idx}-${att}`}
                className="flex min-w-0 flex-wrap items-center gap-3 rounded-sm border border-border bg-card px-3 py-2.5 text-sm transition-colors hover:border-primary/40 sm:flex-nowrap"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground" title={att}>
                    {label}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {isFile && extension ? extension : "Ссылка на сайт"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={att}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={actionButtonClass}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Перейти</span>
                  </a>
                  {isFile && (
                    <a
                      href={att}
                      download={filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={actionButtonClass}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Скачать</span>
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <span className="text-sm text-muted-foreground">Материалы не прикреплены.</span>
      )}
    </div>
  );
};
