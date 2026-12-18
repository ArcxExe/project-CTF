import { useEffect, useRef, useState, type PointerEvent } from "react";
import { RotateCcw, ZoomIn } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";

type Position = { x: number; y: number; zoom: number };
type Size = { width: number; height: number };

function constrain(n: number, edge: number, side: number) {
  return Math.min(edge - side / 2, Math.max(side / 2, n));
}

// Keep the same source pixels under the centre when zooming, except at the image edges.
function cropArea(image: Size, position: Position) {
  const side = Math.min(image.width, image.height) / position.zoom;
  const x = constrain(position.x, image.width, side);
  const y = constrain(position.y, image.height, side);
  return { x, y, side };
}

function paint(canvas: HTMLCanvasElement, image: ImageBitmap, position: Position) {
  const { x, y, side } = cropArea(image, position);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#133831";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x - side/2, y - side/2, side, side, 0, 0, canvas.width, canvas.height);
}

export function AvatarCrop({ file, cancel, apply }: {
  file: File; cancel: () => void; apply: (photo: string) => void;
}) {
  const [image, setImage] = useState<ImageBitmap>();
  const [error, setError] = useState(false);
  const [position, setPosition] = useState<Position>({ x: 0, y: 0, zoom: 1 });
  const preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; left: number; top: number; origin: Position }>();

  function centre(img: Size) {
    setPosition({ x: img.width/2, y: img.height/2, zoom: 1 });
  }

  useEffect(() => {
    let active = true;
    let bitmap: ImageBitmap | undefined;
    createImageBitmap(file).then(img => {
      if (!active) return img.close();
      bitmap = img;
      centre(img);
      setImage(img);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; bitmap?.close(); };
  }, [file]);

  useEffect(() => {
    if (image && preview.current) paint(preview.current, image, position);
  }, [image, position]);

  function move(next: Position) {
    if (!image) return;
    const { x, y } = cropArea(image, next);
    setPosition({ x, y, zoom: next.zoom });
  }

  function pan(e: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (!image || start?.id !== e.pointerId) return;
    const scale = cropArea(image, start.origin).side / e.currentTarget.getBoundingClientRect().width;
    move({ ...start.origin, x: start.origin.x + (start.left - e.clientX) * scale,
      y: start.origin.y + (start.top - e.clientY) * scale });
  }

  function confirm() {
    if (!image) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    paint(canvas, image, position);
    apply(canvas.toDataURL("image/jpeg", .9).split(",")[1]);
  }

  return <div className="pk-crop">
    {error ? <p role="alert">Не удалось открыть изображение. Выберите другое фото.</p> : image ? <>
      <p>Перетащите фото или используйте стрелки на клавиатуре.</p>
      <div className="pk-crop-frame">
        <canvas ref={preview} width={480} height={480} tabIndex={0} aria-label="Область аватарки"
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, left: e.clientX, top: e.clientY, origin: position };
          }}
          onPointerMove={pan} onLostPointerCapture={() => { drag.current = undefined; }}
          onKeyDown={e => {
            const dx = Number(e.key === "ArrowLeft") - Number(e.key === "ArrowRight");
            const dy = Number(e.key === "ArrowUp") - Number(e.key === "ArrowDown");
            if (!dx && !dy) return;
            e.preventDefault();
            const step = cropArea(image, position).side / (e.shiftKey ? 10 : 50);
            move({ ...position, x: position.x + dx * step, y: position.y + dy * step });
          }}/>
      </div>
      <div className="pk-zoom">
        <ZoomIn size={18}/>
        <input type="range" min="1" max="5" step=".01" aria-label="Масштаб фото" value={position.zoom}
          onChange={e => move({ ...position, zoom: Number(e.target.value) })}/>
        <output>{Math.round(position.zoom * 100)}%</output>
        <Button type="button" variant="ghost" size="sm" aria-label="Вернуть фото в центр" onClick={() => centre(image)}>
          <RotateCcw size={16}/>
        </Button>
      </div>
    </> : <p>Загружаем фото…</p>}
    <footer>
      <Button type="button" variant="ghost" onClick={cancel}>Отмена</Button>
      <Button type="button" disabled={!image} onClick={confirm}>Применить</Button>
    </footer>
  </div>;
}
