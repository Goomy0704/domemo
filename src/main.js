import "./styles.css";

const STORE_NAME = "photo-memo-board-v1";
const board = document.querySelector("#board");
const addButton = document.querySelector("#addButton");
const exportButton = document.querySelector("#exportButton");
const captureLayer = document.querySelector("#captureLayer");
const captureActions = document.querySelector("#captureActions");
const cameraButton = document.querySelector("#cameraButton");
const libraryButton = document.querySelector("#libraryButton");
const cameraInput = document.querySelector("#cameraInput");
const libraryInput = document.querySelector("#libraryInput");
const cropper = document.querySelector("#cropper");
const cropFrame = document.querySelector("#cropFrame");
const cropImage = document.querySelector("#cropImage");
const captionInput = document.querySelector("#captionInput");
const zoomInput = document.querySelector("#zoomInput");
const cancelCrop = document.querySelector("#cancelCrop");
const doneCrop = document.querySelector("#doneCrop");

const editor = document.createElement("form");
editor.className = "editor";
editor.innerHTML = `
  <textarea maxlength="140" autocomplete="off" aria-label="Memo text"></textarea>
  <button type="button" aria-label="Delete memo">×</button>
`;
document.querySelector(".app").append(editor);

const editorInput = editor.querySelector("textarea");
const deleteButton = editor.querySelector("button");

let memos = [];
let selectedId = null;
let cropState = null;
let memoGesture = null;
let lastTap = 0;

function save() {
  localStorage.setItem(STORE_NAME, JSON.stringify(memos));
}

function load() {
  try {
    memos = JSON.parse(localStorage.getItem(STORE_NAME)) || [];
  } catch {
    memos = [];
  }
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function memoTransform(memo) {
  return `translate(${memo.x}px, ${memo.y}px) rotate(${memo.rotation}deg) scale(${memo.scale})`;
}

function render() {
  board.replaceChildren();

  memos.forEach((memo) => {
    const item = document.createElement("article");
    item.className = `memo${memo.id === selectedId ? " selected" : ""}`;
    item.dataset.id = memo.id;
    item.style.width = `${memo.width}px`;
    item.style.transform = memoTransform(memo);
    item.style.zIndex = String(memo.z);

    const image = document.createElement("img");
    image.src = memo.src;
    image.alt = "";

    const caption = document.createElement("div");
    caption.className = "memo-caption";
    caption.textContent = memo.text;
    caption.style.color = memo.textColor;
    caption.style.setProperty(
      "--caption-shadow",
      memo.textColor === "#ffffff" ? "rgba(0, 0, 0, 0.55)" : "rgba(255, 255, 255, 0.42)",
    );

    item.append(image, caption);
    board.append(item);
  });

  const selected = memos.find((memo) => memo.id === selectedId);
  editor.classList.toggle("active", Boolean(selected));
  if (selected) editorInput.value = selected.text || "";
}

function updateMemo(id, patch) {
  memos = memos.map((memo) => (memo.id === id ? { ...memo, ...patch } : memo));
  save();
  render();
}

function selectMemo(id) {
  selectedId = id;
  const topZ = Math.max(0, ...memos.map((memo) => memo.z)) + 1;
  memos = memos.map((memo) => (memo.id === id ? { ...memo, z: topZ } : memo));
  save();
  render();
}

function focusMemoForDrag(id) {
  selectedId = id;
  const topZ = Math.max(0, ...memos.map((memo) => memo.z)) + 1;
  const memo = memos.find((entry) => entry.id === id);
  if (memo) memo.z = topZ;
  save();
}

function openCaptureLayer() {
  const rect = addButton.getBoundingClientRect();
  captureLayer.style.setProperty("--origin-x", `${rect.left + rect.width / 2}px`);
  captureLayer.style.setProperty("--origin-y", `${rect.top + rect.height / 2}px`);
  captureLayer.classList.add("open");
  captureLayer.setAttribute("aria-hidden", "false");
  captureActions.classList.remove("hidden");
  cropper.classList.remove("active");
}

function closeCaptureLayer() {
  captureLayer.classList.remove("open");
  captureLayer.setAttribute("aria-hidden", "true");
  cropActionsReset();
  window.setTimeout(() => {
    cropImage.removeAttribute("src");
  }, 540);
}

function cropActionsReset() {
  cropState = null;
  captureActions.classList.remove("hidden");
  cropper.classList.remove("active");
  captionInput.value = "";
  zoomInput.value = "115";
}

function openFile(input) {
  input.value = "";
  input.click();
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getImageSize(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
}

async function startCrop(file) {
  if (!file) return;
  const src = await readFile(file);
  const size = await getImageSize(src);

  captureActions.classList.add("hidden");
  cropper.classList.add("active");
  cropImage.src = src;

  const frameSize = cropFrame.getBoundingClientRect().width;
  const baseScale = Math.max(frameSize / size.width, frameSize / size.height);
  const initialScale = baseScale * 1.15;
  cropState = {
    src,
    naturalWidth: size.width,
    naturalHeight: size.height,
    frameSize,
    baseScale,
    scale: initialScale,
    x: 0,
    y: 0,
    pointers: new Map(),
    dragStart: null,
  };
  zoomInput.value = "115";
  applyCropTransform();
}

function applyCropTransform() {
  if (!cropState) return;
  cropImage.style.width = `${cropState.naturalWidth}px`;
  cropImage.style.height = `${cropState.naturalHeight}px`;
  cropImage.style.transform = `translate(calc(-50% + ${cropState.x}px), calc(-50% + ${cropState.y}px)) scale(${cropState.scale})`;
}

function setCropZoom(percent) {
  if (!cropState) return;
  const ratio = clamp(percent / 100, 1, 4);
  cropState.scale = cropState.baseScale * ratio;
  normalizeCropOffset();
  applyCropTransform();
}

function normalizeCropOffset() {
  const maxX = Math.max(0, (cropState.naturalWidth * cropState.scale - cropState.frameSize) / 2);
  const maxY = Math.max(0, (cropState.naturalHeight * cropState.scale - cropState.frameSize) / 2);
  cropState.x = clamp(cropState.x, -maxX, maxX);
  cropState.y = clamp(cropState.y, -maxY, maxY);
}

function pointerDistance(points) {
  const [a, b] = points;
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function pointerAngle(points) {
  const [a, b] = points;
  return (Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) * 180) / Math.PI;
}

function midpoint(points) {
  const [a, b] = points;
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

async function createCroppedMemo() {
  if (!cropState) return;

  const outputSize = 900;
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  const image = await loadImage(cropState.src);

  const scaleToOutput = outputSize / cropState.frameSize;
  const drawnW = cropState.naturalWidth * cropState.scale * scaleToOutput;
  const drawnH = cropState.naturalHeight * cropState.scale * scaleToOutput;
  const dx = outputSize / 2 - drawnW / 2 + cropState.x * scaleToOutput;
  const dy = outputSize / 2 - drawnH / 2 + cropState.y * scaleToOutput;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outputSize, outputSize);
  ctx.drawImage(image, dx, dy, drawnW, drawnH);

  const textColor = sampleTextColor(ctx, outputSize);
  const src = canvas.toDataURL("image/jpeg", 0.88);
  const width = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.31, 128, 190);

  const memo = {
    id: uid(),
    src,
    text: captionInput.value.trim(),
    textColor,
    x: window.innerWidth / 2 - width / 2 + (Math.random() - 0.5) * 32,
    y: window.innerHeight / 2 - width / 2 + (Math.random() - 0.5) * 32,
    scale: 1,
    rotation: (Math.random() - 0.5) * 8,
    width,
    z: Math.max(0, ...memos.map((item) => item.z)) + 1,
  };

  memos = [...memos, memo];
  selectedId = memo.id;
  save();
  closeCaptureLayer();
  render();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function sampleTextColor(ctx, size) {
  const sampleY = Math.floor(size * 0.76);
  const sampleH = Math.floor(size * 0.2);
  const imageData = ctx.getImageData(Math.floor(size * 0.12), sampleY, Math.floor(size * 0.76), sampleH);
  let luminance = 0;
  let count = 0;

  for (let i = 0; i < imageData.data.length; i += 16) {
    const r = imageData.data[i];
    const g = imageData.data[i + 1];
    const b = imageData.data[i + 2];
    luminance += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    count += 1;
  }

  return luminance / count > 150 ? "#111111" : "#ffffff";
}

function beginMemoGesture(memo) {
  const points = [...memoGesture.pointers.values()];
  const center = points.length >= 2 ? midpoint(points) : { x: points[0].clientX, y: points[0].clientY };
  memoGesture.start = {
    center,
    distance: points.length >= 2 ? pointerDistance(points) : 0,
    angle: points.length >= 2 ? pointerAngle(points) : 0,
    memoX: memo.x,
    memoY: memo.y,
    scale: memo.scale,
    rotation: memo.rotation,
  };
}

function updateMemoGesture(memo) {
  const points = [...memoGesture.pointers.values()];
  if (!points.length || !memoGesture.start) return;

  const center = points.length >= 2 ? midpoint(points) : { x: points[0].clientX, y: points[0].clientY };
  const dx = center.x - memoGesture.start.center.x;
  const dy = center.y - memoGesture.start.center.y;
  memoGesture.moved = memoGesture.moved || Math.hypot(dx, dy) > 4;

  memo.x = memoGesture.start.memoX + dx;
  memo.y = memoGesture.start.memoY + dy;

  if (points.length >= 2 && memoGesture.start.distance) {
    const nextDistance = pointerDistance(points);
    const nextAngle = pointerAngle(points);
    memo.scale = clamp(memoGesture.start.scale * (nextDistance / memoGesture.start.distance), 0.52, 3.2);
    memo.rotation = memoGesture.start.rotation + nextAngle - memoGesture.start.angle;
    memoGesture.moved = true;
  }
}

function exportBoard() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

  const sorted = [...memos].sort((a, b) => a.z - b.z);
  Promise.all(sorted.map((memo) => loadImage(memo.src))).then((images) => {
    sorted.forEach((memo, index) => drawMemo(ctx, memo, images[index]));
    const link = document.createElement("a");
    link.download = `memo-board-${new Date().toISOString().slice(0, 10)}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  });
}

function drawRoundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  const paragraphs = text.split("\n");

  for (const paragraph of paragraphs) {
    const chars = Array.from(paragraph);
    let line = "";

    for (const char of chars) {
      const next = `${line}${char}`;
      if (ctx.measureText(next).width <= maxWidth || !line) {
        line = next;
      } else {
        lines.push(line);
        line = char.trimStart();
      }

      if (lines.length >= maxLines) break;
    }

    if (lines.length >= maxLines) break;
    lines.push(line);
  }

  return lines.filter(Boolean).slice(0, maxLines);
}

function drawMemo(ctx, memo, image) {
  const size = memo.width;
  ctx.save();
  ctx.translate(memo.x + size / 2, memo.y + size / 2);
  ctx.rotate((memo.rotation * Math.PI) / 180);
  ctx.scale(memo.scale, memo.scale);

  [
    { x: 2, y: 3, blur: 4, alpha: 0.13 },
    { x: 9, y: 12, blur: 22, alpha: 0.11 },
    { x: 22, y: 28, blur: 54, alpha: 0.08 },
  ].forEach((shadow) => {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${shadow.alpha})`;
    ctx.shadowBlur = shadow.blur;
    ctx.shadowOffsetX = shadow.x;
    ctx.shadowOffsetY = shadow.y;
    ctx.fillStyle = "#ffffff";
    drawRoundRect(ctx, -size / 2, -size / 2, size, size, 7);
    ctx.fill();
    ctx.restore();
  });

  drawRoundRect(ctx, -size / 2, -size / 2, size, size, 7);
  ctx.clip();
  ctx.drawImage(image, -size / 2, -size / 2, size, size);

  if (memo.text) {
    const fontSize = Math.max(11, Math.min(15, size * 0.078));
    const lineHeight = fontSize * 1.22;
    const maxLines = Math.floor((size - 24) / lineHeight);
    ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Apple SD Gothic Neo', system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = memo.textColor;
    ctx.shadowColor = memo.textColor === "#ffffff" ? "rgba(0, 0, 0, 0.55)" : "rgba(255, 255, 255, 0.42)";
    ctx.shadowBlur = 8;
    const lines = wrapCanvasText(ctx, memo.text, size - 24, maxLines);
    const startY = size / 2 - 12 - (lines.length - 1) * lineHeight;
    lines.forEach((line, index) => {
      ctx.fillText(line, 0, startY + index * lineHeight, size - 24);
    });
  }

  ctx.restore();
}

addButton.addEventListener("click", openCaptureLayer);
cameraButton.addEventListener("click", () => openFile(cameraInput));
libraryButton.addEventListener("click", () => openFile(libraryInput));
cameraInput.addEventListener("change", (event) => startCrop(event.target.files[0]));
libraryInput.addEventListener("change", (event) => startCrop(event.target.files[0]));
cancelCrop.addEventListener("click", closeCaptureLayer);
doneCrop.addEventListener("click", createCroppedMemo);
exportButton.addEventListener("click", exportBoard);

captureLayer.addEventListener("click", (event) => {
  if (event.target === captureLayer && !cropper.classList.contains("active")) closeCaptureLayer();
});

cropFrame.addEventListener("pointerdown", (event) => {
  if (!cropState) return;
  cropFrame.setPointerCapture(event.pointerId);
  cropState.pointers.set(event.pointerId, event);
  const points = [...cropState.pointers.values()];
  cropState.dragStart = {
    x: cropState.x,
    y: cropState.y,
    clientX: event.clientX,
    clientY: event.clientY,
    distance: points.length === 2 ? pointerDistance(points) : 0,
    midpoint: points.length === 2 ? midpoint(points) : null,
    scale: cropState.scale,
  };
});

cropFrame.addEventListener("pointermove", (event) => {
  if (!cropState || !cropState.pointers.has(event.pointerId)) return;
  cropState.pointers.set(event.pointerId, event);
  const points = [...cropState.pointers.values()];

  if (points.length === 2 && cropState.dragStart?.distance) {
    const nextDistance = pointerDistance(points);
    cropState.scale = clamp(
      cropState.dragStart.scale * (nextDistance / cropState.dragStart.distance),
      cropState.baseScale,
      cropState.baseScale * 4,
    );
  } else if (cropState.dragStart) {
    cropState.x = cropState.dragStart.x + event.clientX - cropState.dragStart.clientX;
    cropState.y = cropState.dragStart.y + event.clientY - cropState.dragStart.clientY;
  }

  normalizeCropOffset();
  applyCropTransform();
});

cropFrame.addEventListener("pointerup", (event) => {
  cropState?.pointers.delete(event.pointerId);
});

cropFrame.addEventListener("pointercancel", (event) => {
  cropState?.pointers.delete(event.pointerId);
});

cropFrame.addEventListener("wheel", (event) => {
  if (!cropState) return;
  event.preventDefault();
  const delta = event.deltaY > 0 ? 0.94 : 1.06;
  cropState.scale = clamp(cropState.scale * delta, cropState.baseScale, cropState.baseScale * 4);
  zoomInput.value = String(Math.round((cropState.scale / cropState.baseScale) * 100));
  normalizeCropOffset();
  applyCropTransform();
});

zoomInput.addEventListener("input", () => {
  setCropZoom(Number(zoomInput.value));
});

board.addEventListener("pointerdown", (event) => {
  const item = event.target.closest(".memo");
  if (!item) {
    selectedId = null;
    render();
    return;
  }

  const memo = memos.find((entry) => entry.id === item.dataset.id);
  if (!memo) return;
  focusMemoForDrag(memo.id);
  item.classList.add("selected");
  item.style.zIndex = String(memo.z);
  item.setPointerCapture(event.pointerId);
  item.classList.add("dragging");
  if (!memoGesture || memoGesture.id !== memo.id) {
    memoGesture = {
      id: memo.id,
      pointers: new Map(),
      moved: false,
      start: null,
    };
  }
  memoGesture.pointers.set(event.pointerId, event);
  beginMemoGesture(memo);
});

board.addEventListener("pointermove", (event) => {
  if (!memoGesture || !memoGesture.pointers.has(event.pointerId)) return;
  memoGesture.pointers.set(event.pointerId, event);
  const memo = memos.find((entry) => entry.id === memoGesture.id);
  if (!memo) return;
  updateMemoGesture(memo);
  const el = board.querySelector(`[data-id="${memo.id}"]`);
  if (el) el.style.transform = memoTransform(memo);
});

board.addEventListener("pointerup", (event) => {
  if (!memoGesture || !memoGesture.pointers.has(event.pointerId)) return;
  const memo = memos.find((entry) => entry.id === memoGesture.id);
  const now = Date.now();
  if (memoGesture.pointers.size === 1 && memo && !memoGesture.moved && now - lastTap < 360) {
    memo.rotation = 0;
    memo.scale = 1;
  }
  lastTap = now;
  memoGesture.pointers.delete(event.pointerId);
  if (memoGesture.pointers.size && memo) beginMemoGesture(memo);
  else memoGesture = null;
  save();
  render();
});

board.addEventListener("pointercancel", (event) => {
  if (!memoGesture || !memoGesture.pointers.has(event.pointerId)) return;
  memoGesture.pointers.delete(event.pointerId);
  if (!memoGesture.pointers.size) memoGesture = null;
});

editor.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!selectedId) return;
  updateMemo(selectedId, { text: editorInput.value.trim() });
});

editorInput.addEventListener("input", () => {
  if (!selectedId) return;
  const memo = memos.find((entry) => entry.id === selectedId);
  if (!memo) return;
  memo.text = editorInput.value;
  const caption = board.querySelector(`[data-id="${memo.id}"] .memo-caption`);
  if (caption) caption.textContent = memo.text;
  save();
});

deleteButton.addEventListener("click", () => {
  if (!selectedId) return;
  memos = memos.filter((memo) => memo.id !== selectedId);
  selectedId = null;
  save();
  render();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

load();
render();
