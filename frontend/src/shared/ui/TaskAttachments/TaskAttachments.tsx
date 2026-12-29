import {
  Download,
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileText,
  Link2,
  Paperclip,
} from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";

export interface TaskAttachmentsProps {
  attachments?: string[] | null;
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
  "php",
  "sh",
  "bash",
  "sql",
  "json",
  "yaml",
  "yml",
  "xml",
  "html",
  "css",
  "asm",
  "s",
]);
const TEXT_EXTENSIONS = new Set(["txt", "md", "pdf", "doc", "docx", "csv", "log", "rtf"]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico"]);

const isAttachmentUrl = (value: string): boolean =>
  /^https?:\/\//i.test(value) || value.startsWith("/");

const safeDecodeURIComponent = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const formatFileCount = (count: number): string => {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) {
    return `${count} файлов`;
  }
  if (last > 1 && last < 5) {
    return `${count} файла`;
  }
  if (last === 1) {
    return `${count} файл`;
  }
  return `${count} файлов`;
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

const parseAttachmentMeta = (url: string) => {
  const pathname = extractPathname(url);
  const segments = pathname.split("/").filter(Boolean);
  const rawName = segments.length > 0 ? segments[segments.length - 1] : url;
  const filename = safeDecodeURIComponent(rawName);

  const dotIndex = filename.lastIndexOf(".");
  const rawExt = dotIndex > 0 ? filename.slice(dotIndex + 1) : "";
  const hasExtension = /^[a-zA-Z0-9]{1,10}$/.test(rawExt);
  const extension = hasExtension ? rawExt.toUpperCase() : null;
  const extLower = hasExtension ? rawExt.toLowerCase() : "";

  let Icon = Link2;
  if (hasExtension) {
    if (ARCHIVE_EXTENSIONS.has(extLower)) {
      Icon = FileArchive;
    } else if (CODE_EXTENSIONS.has(extLower)) {
      Icon = FileCode;
    } else if (TEXT_EXTENSIONS.has(extLower)) {
      Icon = FileText;
    } else if (IMAGE_EXTENSIONS.has(extLower)) {
      Icon = FileImage;
    } else {
      Icon = File;
    }
  }

  return { filename, extension, Icon };
};

export const TaskAttachments = ({ attachments, className }: TaskAttachmentsProps) => {
  const items = attachments ?? [];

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
        {items.length > 0 && <Badge tone="neutral">{formatFileCount(items.length)}</Badge>}
      </div>

      {items.length > 0 ? (
        <ul className="grid gap-2">
          {items.map((att, idx) => {
            if (!isAttachmentUrl(att)) {
              return (
                <li
                  key={`${idx}-${att}`}
                  className="flex min-w-0 items-center gap-3 rounded-sm border border-border bg-card px-3 py-2.5 text-sm"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <span className="min-w-0 flex-1 break-words text-foreground">{att}</span>
                </li>
              );
            }

            const { filename, extension, Icon } = parseAttachmentMeta(att);

            return (
              <li
                key={`${idx}-${att}`}
                className="flex min-w-0 items-center gap-3 rounded-sm border border-border bg-card px-3 py-2.5 text-sm transition-colors hover:border-primary/40"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className="truncate font-medium text-foreground"
                    title={filename}
                  >
                    {filename}
                  </div>
                  {extension && (
                    <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {extension}
                    </div>
                  )}
                </div>
                <a
                  href={att}
                  download={filename}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Скачать</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <span className="text-sm text-muted-foreground">
          Дополнительные файлы не прикреплены.
        </span>
      )}
    </div>
  );
};
