export async function prepareImage(file:File,limit=512) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) throw Error("Выберите PNG, JPEG или WebP");
  if (file.size>8*1024*1024) throw Error("Выберите файл до 8 МБ");
  const image = new Image();
  const url = URL.createObjectURL(file);
  image.src = url;
  try {
    await image.decode().catch(()=>{throw Error("Не удалось прочитать изображение");});
    const scale = Math.min(1,limit/Math.max(image.width,image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(image.width*scale));
    canvas.height = Math.max(1,Math.round(image.height*scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Не удалось обработать изображение");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/png").split(",")[1];
  } finally {URL.revokeObjectURL(url);}
}
