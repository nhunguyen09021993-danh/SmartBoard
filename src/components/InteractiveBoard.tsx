import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Maximize,
  Pen,
  Highlighter,
  Sparkles,
  Minus,
  MoveUpRight,
  Circle,
  Square,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Grid,
  Axis3d,
  Download,
  Hand,
  SunMedium,
  Contrast,
  Image as ImageIcon,
} from 'lucide-react';
import { SubmissionRecord } from '../firebase';

export type ToolType =
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'laser'
  | 'line'
  | 'arrow'
  | 'circle'
  | 'rect'
  | 'eraser';

export type FilterMode = 'original' | 'magic' | 'bw';
export type OverlayMode = 'none' | 'grid' | 'oxy';

export interface Point {
  x: number;
  y: number;
}

export interface AnnotationStroke {
  id: string;
  tool: Exclude<ToolType, 'pan' | 'laser'>;
  color: string;
  size: number;
  opacity: number;
  points: Point[];
}

export interface LaserTrailPoint {
  x: number;
  y: number;
  timestamp: number;
}

export interface SharedBoardItemState {
  strokes: AnnotationStroke[];
  rotation: number;
  filterMode: FilterMode;
  overlayMode: OverlayMode;
  oxyOrigin: Point;
  viewRatio?: {
    zoomFactor: number; // Tỉ lệ phóng so với mức fitToScreen chuẩn (1 = Vừa khung)
    panNormX: number;   // Độ lệch tâm X chuẩn hóa theo pageWidth
    panNormY: number;   // Độ lệch tâm Y chuẩn hóa theo pageHeight
  };
  laserPoints?: LaserTrailPoint[];
}

interface InteractiveBoardProps {
  submission: SubmissionRecord | null;
  isWhiteboard?: boolean;
  boardTitle?: string;
  onOpenQR?: () => void;
  onLoadSample?: (type: 'math' | 'science') => void;
  sharedState?: SharedBoardItemState;
  onSyncState?: (boardKey: string, nextState: SharedBoardItemState) => void;
  deviceMode?: 'desktop' | 'phone' | 'ipad';
}

const COLORS = [
  { name: 'Đỏ sửa bài', value: '#EF4444' },
  { name: 'Xanh dương', value: '#3B82F6' },
  { name: 'Vàng nổi bật', value: '#EAB308' },
  { name: 'Đen', value: '#0F172A' },
  { name: 'Trắng', value: '#FFFFFF' },
];

const SIZES = [
  { label: 'Mảnh', value: 3 },
  { label: 'Vừa', value: 6 },
  { label: 'Đậm', value: 12 },
];

export const InteractiveBoard: React.FC<InteractiveBoardProps> = ({
  submission,
  isWhiteboard = false,
  boardTitle,
  onOpenQR,
  onLoadSample,
  sharedState,
  onSyncState,
  deviceMode = 'desktop',
}) => {
  const isPhone = deviceMode === 'phone';
  const isIpad = deviceMode === 'ipad';
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const filteredCanvasCacheRef = useRef<{
    original: HTMLCanvasElement | null;
    magic: HTMLCanvasElement | null;
    bw: HTMLCanvasElement | null;
  }>({ original: null, magic: null, bw: null });

  // Trạng thái biến đổi khung nhìn (Zoom, Pan, Xoay)
  const [scale, setScale] = useState<number>(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState<number>(0);
  const [filterMode, setFilterMode] = useState<FilterMode>('magic');

  // Bộ công cụ bảng thông minh
  const [activeTool, setActiveTool] = useState<ToolType>('pen');
  const [strokeColor, setStrokeColor] = useState<string>('#EF4444');
  const [strokeSize, setStrokeSize] = useState<number>(6);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('none');

  // Gốc tọa độ Oxy
  const [oxyOrigin, setOxyOrigin] = useState<Point>({ x: 640, y: 450 });
  const [isDraggingOxy, setIsDraggingOxy] = useState<boolean>(false);

  // Lịch sử nét vẽ theo từng bài nộp
  const [strokesMap, setStrokesMap] = useState<Record<string, AnnotationStroke[]>>({});
  const [redoMap, setRedoMap] = useState<Record<string, AnnotationStroke[]>>({});

  const currentBoardId = isWhiteboard ? 'whiteboard-main' : submission?.id || 'empty';
  const currentStrokes = strokesMap[currentBoardId] || [];
  const currentRedo = redoMap[currentBoardId] || [];

  const [isPointerDown, setIsPointerDown] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<Point>({ x: 0, y: 0 });
  const [draftStroke, setDraftStroke] = useState<AnnotationStroke | null>(null);
  const laserPointsRef = useRef<LaserTrailPoint[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const lastLaserSyncRef = useRef<number>(0);

  const pageWidth = isWhiteboard ? 1400 : loadedImage?.naturalWidth || 1280;
  const pageHeight = isWhiteboard ? 960 : loadedImage?.naturalHeight || 900;

  // Tính mức scale chuẩn khi vừa màn hình (baseFitScale) của thiết bị hiện tại
  const getBaseFitScale = useCallback(
    (customW?: number, customH?: number, customRot?: number): number => {
      const container = containerRef.current;
      if (!container) return 1;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw === 0 || ch === 0) return 1;

      const rot = customRot !== undefined ? customRot : rotation;
      const isSideways = rot % 180 !== 0;
      const rawW = customW || pageWidth;
      const rawH = customH || pageHeight;

      const effectiveW = isSideways ? rawH : rawW;
      const effectiveH = isSideways ? rawW : rawH;

      const padding = 32;
      const scaleX = (cw - padding) / effectiveW;
      const scaleY = (ch - padding) / effectiveH;
      return Math.max(0.15, Math.min(scaleX, scaleY, 1.8));
    },
    [pageWidth, pageHeight, rotation]
  );

  // Phát tín hiệu đồng bộ sang thiết bị kia (Máy tính <-> Điện thoại Giáo viên)
  const emitSync = useCallback(
    (overrides?: Partial<SharedBoardItemState>, customScale?: number, customOffset?: Point) => {
      if (!onSyncState || currentBoardId === 'empty') return;
      const container = containerRef.current;
      const cw = container?.clientWidth || 1000;
      const ch = container?.clientHeight || 700;

      const targetRot = overrides?.rotation !== undefined ? overrides.rotation : rotation;
      const baseScale = getBaseFitScale(pageWidth, pageHeight, targetRot);
      const activeScale = customScale !== undefined ? customScale : scale;
      const activeOffset = customOffset !== undefined ? customOffset : offset;

      const zoomFactor = Number((activeScale / Math.max(0.05, baseScale)).toFixed(3));
      const panNormX = Number(((activeOffset.x - cw / 2) / (pageWidth * activeScale)).toFixed(4));
      const panNormY = Number(((activeOffset.y - ch / 2) / (pageHeight * activeScale)).toFixed(4));

      const nextState: SharedBoardItemState = {
        strokes: overrides?.strokes !== undefined ? overrides.strokes : currentStrokes,
        rotation: targetRot,
        filterMode: overrides?.filterMode !== undefined ? overrides.filterMode : filterMode,
        overlayMode: overrides?.overlayMode !== undefined ? overrides.overlayMode : overlayMode,
        oxyOrigin: overrides?.oxyOrigin !== undefined ? overrides.oxyOrigin : oxyOrigin,
        viewRatio: overrides?.viewRatio || {
          zoomFactor,
          panNormX,
          panNormY,
        },
        laserPoints:
          overrides?.laserPoints !== undefined
            ? overrides.laserPoints
            : laserPointsRef.current.slice(-20),
      };

      onSyncState(currentBoardId, nextState);
    },
    [
      onSyncState,
      currentBoardId,
      rotation,
      getBaseFitScale,
      pageWidth,
      pageHeight,
      scale,
      offset,
      currentStrokes,
      filterMode,
      overlayMode,
      oxyOrigin,
    ]
  );

  // Nhận dữ liệu đồng bộ thời gian thực từ thiết bị kia (khi giáo viên thao tác trên điện thoại)
  useEffect(() => {
    if (!sharedState || isPointerDown || currentBoardId === 'empty') return;

    setStrokesMap((prev) => ({
      ...prev,
      [currentBoardId]: sharedState.strokes || [],
    }));
    setRotation(sharedState.rotation || 0);
    setFilterMode(sharedState.filterMode || 'magic');
    setOverlayMode(sharedState.overlayMode || 'none');
    if (sharedState.oxyOrigin) {
      setOxyOrigin(sharedState.oxyOrigin);
    }
    if (sharedState.laserPoints && sharedState.laserPoints.length > 0) {
      laserPointsRef.current = sharedState.laserPoints;
    }

    if (sharedState.viewRatio && containerRef.current) {
      const cw = containerRef.current.clientWidth;
      const ch = containerRef.current.clientHeight;
      if (cw > 0 && ch > 0) {
        const baseScale = getBaseFitScale(pageWidth, pageHeight, sharedState.rotation || 0);
        const targetScale = Math.max(0.2, Math.min(4.5, baseScale * sharedState.viewRatio.zoomFactor));
        const targetOffsetX = cw / 2 + sharedState.viewRatio.panNormX * pageWidth * targetScale;
        const targetOffsetY = ch / 2 + sharedState.viewRatio.panNormY * pageHeight * targetScale;
        setScale(targetScale);
        setOffset({ x: targetOffsetX, y: targetOffsetY });
      }
    }
  }, [sharedState, currentBoardId, getBaseFitScale, pageWidth, pageHeight]);

  // Khởi tạo bộ lọc xử lý hình ảnh giữ màu sắc (Magic Color & High-Contrast B&W)
  const buildFilteredCanvases = useCallback((img: HTMLImageElement) => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;

    const origCanvas = document.createElement('canvas');
    origCanvas.width = w;
    origCanvas.height = h;
    const origCtx = origCanvas.getContext('2d')!;
    origCtx.drawImage(img, 0, 0);

    const magicCanvas = document.createElement('canvas');
    magicCanvas.width = w;
    magicCanvas.height = h;
    const magicCtx = magicCanvas.getContext('2d')!;
    magicCtx.drawImage(img, 0, 0);

    const bwCanvas = document.createElement('canvas');
    bwCanvas.width = w;
    bwCanvas.height = h;
    const bwCtx = bwCanvas.getContext('2d')!;
    bwCtx.drawImage(img, 0, 0);

    try {
      const imgData = origCtx.getImageData(0, 0, w, h);
      const src = imgData.data;

      const magicData = magicCtx.createImageData(w, h);
      const mDst = magicData.data;

      const bwData = bwCtx.createImageData(w, h);
      const bDst = bwData.data;

      for (let i = 0; i < src.length; i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        const a = src[i + 3];

        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const chroma = maxC - minC;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        if (chroma < 32 && luma > 148) {
          const boost = Math.min(255, luma * 1.28 + 24);
          const blend = Math.min(1, (luma - 148) / 65);
          mDst[i] = Math.min(255, r * (1 - blend) + boost * blend);
          mDst[i + 1] = Math.min(255, g * (1 - blend) + boost * blend);
          mDst[i + 2] = Math.min(255, b * (1 - blend) + boost * blend);
          mDst[i + 3] = a;
        } else {
          const contrastFactor = 1.18;
          mDst[i] = Math.max(0, Math.min(255, (r - 128) * contrastFactor + 132));
          mDst[i + 1] = Math.max(0, Math.min(255, (g - 128) * contrastFactor + 132));
          mDst[i + 2] = Math.max(0, Math.min(255, (b - 128) * contrastFactor + 132));
          mDst[i + 3] = a;
        }

        let gray = (luma - 140) * 1.85 + 140;
        if (gray > 210) gray = 255;
        if (gray < 45) gray = gray * 0.6;
        const clampedGray = Math.max(0, Math.min(255, gray));
        bDst[i] = clampedGray;
        bDst[i + 1] = clampedGray;
        bDst[i + 2] = clampedGray;
        bDst[i + 3] = a;
      }

      magicCtx.putImageData(magicData, 0, 0);
      bwCtx.putImageData(bwData, 0, 0);
    } catch {
      magicCtx.filter = 'brightness(1.14) contrast(1.26) saturate(1.18)';
      magicCtx.drawImage(img, 0, 0);
      bwCtx.filter = 'grayscale(1) contrast(1.75) brightness(1.12)';
      bwCtx.drawImage(img, 0, 0);
    }

    filteredCanvasCacheRef.current = {
      original: origCanvas,
      magic: magicCanvas,
      bw: bwCanvas,
    };
  }, []);

  // Căn chỉnh bài làm vừa khít khung nhìn (Reset View 1 chạm)
  const fitToScreen = useCallback(
    (
      customImgWidth?: number,
      customImgHeight?: number,
      customRot?: number,
      shouldBroadcast: boolean = false
    ) => {
      const container = containerRef.current;
      if (!container) return;

      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw === 0 || ch === 0) return;

      const rot = customRot !== undefined ? customRot : rotation;
      const nextScale = getBaseFitScale(customImgWidth, customImgHeight, rot);
      const nextOffset = { x: cw / 2, y: ch / 2 };

      setScale(nextScale);
      setOffset(nextOffset);

      if (shouldBroadcast) {
        emitSync(
          {
            rotation: rot,
            viewRatio: { zoomFactor: 1, panNormX: 0, panNormY: 0 },
          },
          nextScale,
          nextOffset
        );
      }
    },
    [rotation, getBaseFitScale, emitSync]
  );

  // Tự động căn lại vừa khung khi bật/tắt chế độ "Chiếu màn hình" làm thay đổi kích thước vùng nhìn
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      if (sharedState?.viewRatio) {
        const cw = container.clientWidth;
        const ch = container.clientHeight;
        const baseScale = getBaseFitScale(pageWidth, pageHeight, rotation);
        const targetScale = Math.max(0.2, Math.min(4.5, baseScale * sharedState.viewRatio.zoomFactor));
        setScale(targetScale);
        setOffset({
          x: cw / 2 + sharedState.viewRatio.panNormX * pageWidth * targetScale,
          y: ch / 2 + sharedState.viewRatio.panNormY * pageHeight * targetScale,
        });
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [getBaseFitScale, pageWidth, pageHeight, rotation, sharedState?.viewRatio]);

  // Tải ảnh khi giáo viên chọn bài nộp mới
  useEffect(() => {
    if (isWhiteboard) {
      setLoadedImage(null);
      setRotation(sharedState?.rotation || 0);
      setOxyOrigin(sharedState?.oxyOrigin || { x: 700, y: 480 });
      setTimeout(() => fitToScreen(1400, 960, sharedState?.rotation || 0, false), 30);
      return;
    }

    if (!submission?.imageUrl) {
      setLoadedImage(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      buildFilteredCanvases(img);
      setLoadedImage(img);
      const initRot = sharedState?.rotation || 0;
      setRotation(initRot);
      setOxyOrigin(
        sharedState?.oxyOrigin || {
          x: Math.round(img.naturalWidth / 2),
          y: Math.round(img.naturalHeight / 2),
        }
      );
      setTimeout(() => {
        if (sharedState?.viewRatio && containerRef.current) {
          const cw = containerRef.current.clientWidth;
          const ch = containerRef.current.clientHeight;
          const baseScale = getBaseFitScale(img.naturalWidth, img.naturalHeight, initRot);
          const targetScale = baseScale * sharedState.viewRatio.zoomFactor;
          setScale(targetScale);
          setOffset({
            x: cw / 2 + sharedState.viewRatio.panNormX * img.naturalWidth * targetScale,
            y: ch / 2 + sharedState.viewRatio.panNormY * img.naturalHeight * targetScale,
          });
        } else {
          fitToScreen(img.naturalWidth, img.naturalHeight, initRot, false);
        }
      }, 30);
    };
    img.src = submission.imageUrl;
  }, [submission?.id, submission?.imageUrl, isWhiteboard, buildFilteredCanvases]);

  // Chuyển đổi tọa độ chuột/chạm sang tọa độ điểm trên trang bài làm
  const screenToPageCoords = useCallback(
    (clientX: number, clientY: number): Point => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;

      const dx = (sx - offset.x) / scale;
      const dy = (sy - offset.y) / scale;

      const rad = (-rotation * Math.PI) / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

      return {
        x: rx + pageWidth / 2,
        y: ry + pageHeight / 2,
      };
    },
    [offset, scale, rotation, pageWidth, pageHeight]
  );

  const drawSingleStroke = (ctx: CanvasRenderingContext2D, stroke: AnnotationStroke) => {
    if (stroke.points.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.globalAlpha = stroke.opacity;

    if (stroke.tool === 'pen' || stroke.tool === 'highlighter') {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      if (stroke.points.length === 1) {
        ctx.lineTo(stroke.points[0].x + 0.5, stroke.points[0].y + 0.5);
      }
      ctx.stroke();
    } else if (stroke.tool === 'line' && stroke.points.length >= 2) {
      const start = stroke.points[0];
      const end = stroke.points[stroke.points.length - 1];
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    } else if (stroke.tool === 'arrow' && stroke.points.length >= 2) {
      const start = stroke.points[0];
      const end = stroke.points[stroke.points.length - 1];
      const headLength = Math.max(16, stroke.size * 3.2);
      const angle = Math.atan2(end.y - start.y, end.x - start.x);

      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(
        end.x - headLength * Math.cos(angle - Math.PI / 6),
        end.y - headLength * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(
        end.x - headLength * Math.cos(angle + Math.PI / 6),
        end.y - headLength * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    } else if (stroke.tool === 'rect' && stroke.points.length >= 2) {
      const start = stroke.points[0];
      const end = stroke.points[stroke.points.length - 1];
      ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
    } else if (stroke.tool === 'circle' && stroke.points.length >= 2) {
      const start = stroke.points[0];
      const end = stroke.points[stroke.points.length - 1];
      const cx = (start.x + end.x) / 2;
      const cy = (start.y + end.y) / 2;
      const rx = Math.abs(end.x - start.x) / 2;
      const ry = Math.abs(end.y - start.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawOverlay = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (overlayMode === 'none') return;

    ctx.save();
    const step = 50;

    if (overlayMode === 'grid' || overlayMode === 'oxy') {
      ctx.strokeStyle =
        overlayMode === 'grid' ? 'rgba(14, 165, 233, 0.28)' : 'rgba(14, 165, 233, 0.2)';
      ctx.lineWidth = 1;

      const startX = overlayMode === 'oxy' ? oxyOrigin.x % step : 0;
      const startY = overlayMode === 'oxy' ? oxyOrigin.y % step : 0;

      for (let x = startX; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = startY; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    if (overlayMode === 'oxy') {
      const ox = oxyOrigin.x;
      const oy = oxyOrigin.y;

      ctx.strokeStyle = '#0284C7';
      ctx.fillStyle = '#0284C7';
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.moveTo(0, oy);
      ctx.lineTo(w, oy);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w - 4, oy);
      ctx.lineTo(w - 18, oy - 7);
      ctx.lineTo(w - 18, oy + 7);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(ox, h);
      ctx.lineTo(ox, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ox, 4);
      ctx.lineTo(ox - 7, 18);
      ctx.lineTo(ox + 7, 18);
      ctx.closePath();
      ctx.fill();

      ctx.font = 'bold 14px "IBM Plex Mono", monospace';
      for (let i = -25; i <= 25; i++) {
        if (i === 0) continue;
        const tx = ox + i * step;
        if (tx > 20 && tx < w - 25) {
          ctx.beginPath();
          ctx.moveTo(tx, oy - 5);
          ctx.lineTo(tx, oy + 5);
          ctx.stroke();
          ctx.fillText(String(i), tx - 6, oy + 22);
        }
        const ty = oy - i * step;
        if (ty > 25 && ty < h - 20) {
          ctx.beginPath();
          ctx.moveTo(ox - 5, ty);
          ctx.lineTo(ox + 5, ty);
          ctx.stroke();
          ctx.fillText(String(i), ox + 10, ty + 5);
        }
      }

      ctx.font = 'bold 20px "IBM Plex Mono", monospace';
      ctx.fillText('x', w - 26, oy - 14);
      ctx.fillText('y', ox + 14, 24);
      ctx.fillText('O', ox - 24, oy + 24);

      ctx.beginPath();
      ctx.arc(ox, oy, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#38BDF8';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }

    ctx.restore();
  };

  useEffect(() => {
    let isMounted = true;

    const renderLoop = () => {
      if (!isMounted) return;
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        if (canvas.width !== container.clientWidth || canvas.height !== container.clientHeight) {
          canvas.width = container.clientWidth;
          canvas.height = container.clientHeight;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          if (isWhiteboard || loadedImage) {
            ctx.save();
            ctx.translate(offset.x, offset.y);
            ctx.scale(scale, scale);
            ctx.rotate((rotation * Math.PI) / 180);
            ctx.translate(-pageWidth / 2, -pageHeight / 2);

            if (isWhiteboard) {
              ctx.fillStyle = '#FFFFFF';
              ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
              ctx.shadowBlur = 24;
              ctx.fillRect(0, 0, pageWidth, pageHeight);
              ctx.shadowBlur = 0;
            } else if (loadedImage) {
              const cached = filteredCanvasCacheRef.current[filterMode];
              ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
              ctx.shadowBlur = 24;
              if (cached) {
                ctx.drawImage(cached, 0, 0, pageWidth, pageHeight);
              } else {
                ctx.drawImage(loadedImage, 0, 0, pageWidth, pageHeight);
              }
              ctx.shadowBlur = 0;
            }

            drawOverlay(ctx, pageWidth, pageHeight);

            for (const stroke of currentStrokes) {
              drawSingleStroke(ctx, stroke);
            }

            if (draftStroke) {
              drawSingleStroke(ctx, draftStroke);
            }

            const now = Date.now();
            laserPointsRef.current = laserPointsRef.current.filter(
              (pt) => now - pt.timestamp < 2000
            );
            const pts = laserPointsRef.current;
            if (pts.length > 1) {
              for (let i = 1; i < pts.length; i++) {
                const age = now - pts[i].timestamp;
                const alpha = Math.max(0, 1 - age / 2000);
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
                ctx.lineTo(pts[i].x, pts[i].y);
                ctx.strokeStyle = `rgba(244, 63, 94, ${alpha})`;
                ctx.lineWidth = 10;
                ctx.lineCap = 'round';
                ctx.shadowColor = '#F43F5E';
                ctx.shadowBlur = 16;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
                ctx.lineTo(pts[i].x, pts[i].y);
                ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
                ctx.lineWidth = 3.5;
                ctx.stroke();
                ctx.restore();
              }
            }

            ctx.restore();
          }
        }
      }
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);
    return () => {
      isMounted = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [
    isWhiteboard,
    loadedImage,
    offset,
    scale,
    rotation,
    pageWidth,
    pageHeight,
    filterMode,
    overlayMode,
    oxyOrigin,
    currentStrokes,
    draftStroke,
  ]);

  const eraseStrokeAtPoint = (pt: Point) => {
    const threshold = 18;
    const remaining = currentStrokes.filter((stroke) => {
      return !stroke.points.some(
        (sp) => Math.hypot(sp.x - pt.x, sp.y - pt.y) <= threshold + stroke.size
      );
    });

    if (remaining.length !== currentStrokes.length) {
      setStrokesMap((prev) => ({
        ...prev,
        [currentBoardId]: remaining,
      }));
      emitSync({ strokes: remaining });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isWhiteboard && !loadedImage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = screenToPageCoords(e.clientX, e.clientY);

    if (
      overlayMode === 'oxy' &&
      Math.hypot(pt.x - oxyOrigin.x, pt.y - oxyOrigin.y) < 28 / Math.max(0.4, scale)
    ) {
      setIsDraggingOxy(true);
      setIsPointerDown(true);
      return;
    }

    setIsPointerDown(true);

    if (activeTool === 'pan' || e.button === 1) {
      setPanStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
      return;
    }

    if (activeTool === 'laser') {
      laserPointsRef.current.push({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        timestamp: Date.now(),
      });
      return;
    }

    if (activeTool === 'eraser') {
      eraseStrokeAtPoint(pt);
      return;
    }

    const isHighlighter = activeTool === 'highlighter';
    const newStroke: AnnotationStroke = {
      id: `${Date.now()}-${Math.random()}`,
      tool: activeTool,
      color: isHighlighter ? '#EAB308' : strokeColor,
      size: isHighlighter ? strokeSize * 3.5 : strokeSize,
      opacity: isHighlighter ? 0.4 : 1,
      points: [{ x: Math.round(pt.x), y: Math.round(pt.y) }],
    };
    setDraftStroke(newStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isWhiteboard && !loadedImage) return;
    const pt = screenToPageCoords(e.clientX, e.clientY);

    if (isDraggingOxy && isPointerDown) {
      const nextOrigin = {
        x: Math.round(Math.max(20, Math.min(pageWidth - 20, pt.x))),
        y: Math.round(Math.max(20, Math.min(pageHeight - 20, pt.y))),
      };
      setOxyOrigin(nextOrigin);
      return;
    }

    if (activeTool === 'laser' && isPointerDown) {
      laserPointsRef.current.push({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        timestamp: Date.now(),
      });
      const now = Date.now();
      if (now - lastLaserSyncRef.current > 180) {
        lastLaserSyncRef.current = now;
        emitSync({ laserPoints: laserPointsRef.current.slice(-18) });
      }
      return;
    }

    if (!isPointerDown) return;

    if (activeTool === 'pan') {
      setOffset({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
      return;
    }

    if (activeTool === 'eraser') {
      eraseStrokeAtPoint(pt);
      return;
    }

    if (draftStroke) {
      const roundedPt = { x: Math.round(pt.x), y: Math.round(pt.y) };
      if (draftStroke.tool === 'pen' || draftStroke.tool === 'highlighter') {
        setDraftStroke({
          ...draftStroke,
          points: [...draftStroke.points, roundedPt],
        });
      } else {
        setDraftStroke({
          ...draftStroke,
          points: [draftStroke.points[0], roundedPt],
        });
      }
    }
  };

  const handlePointerUp = () => {
    const wasDraggingOxy = isDraggingOxy;
    const wasPanning = isPointerDown && activeTool === 'pan';

    setIsPointerDown(false);
    setIsDraggingOxy(false);

    if (wasDraggingOxy) {
      emitSync({ oxyOrigin });
    } else if (wasPanning) {
      emitSync();
    }

    if (draftStroke) {
      const nextStrokes = [...currentStrokes, draftStroke];
      setStrokesMap((prev) => ({
        ...prev,
        [currentBoardId]: nextStrokes,
      }));
      setRedoMap((prev) => ({
        ...prev,
        [currentBoardId]: [],
      }));
      setDraftStroke(null);
      emitSync({ strokes: nextStrokes });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!isWhiteboard && !loadedImage) return;
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.max(0.25, Math.min(4.5, scale * zoomFactor));

    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const nextOffset = {
      x: mouseX - ((mouseX - offset.x) / scale) * nextScale,
      y: mouseY - ((mouseY - offset.y) / scale) * nextScale,
    };

    setOffset(nextOffset);
    setScale(nextScale);
    emitSync(undefined, nextScale, nextOffset);
  };

  const handleZoomStep = (factor: number) => {
    const nextScale = Math.max(0.25, Math.min(4.5, scale * factor));
    setScale(nextScale);
    emitSync(undefined, nextScale, offset);
  };

  const handleUndo = () => {
    if (currentStrokes.length === 0) return;
    const last = currentStrokes[currentStrokes.length - 1];
    const nextStrokes = currentStrokes.slice(0, -1);
    setStrokesMap((prev) => ({
      ...prev,
      [currentBoardId]: nextStrokes,
    }));
    setRedoMap((prev) => ({
      ...prev,
      [currentBoardId]: [...currentRedo, last],
    }));
    emitSync({ strokes: nextStrokes });
  };

  const handleRedo = () => {
    if (currentRedo.length === 0) return;
    const next = currentRedo[currentRedo.length - 1];
    const nextStrokes = [...currentStrokes, next];
    setRedoMap((prev) => ({
      ...prev,
      [currentBoardId]: currentRedo.slice(0, -1),
    }));
    setStrokesMap((prev) => ({
      ...prev,
      [currentBoardId]: nextStrokes,
    }));
    emitSync({ strokes: nextStrokes });
  };

  const handleClearStrokes = () => {
    if (currentStrokes.length === 0) return;
    setStrokesMap((prev) => ({
      ...prev,
      [currentBoardId]: [],
    }));
    setRedoMap((prev) => ({
      ...prev,
      [currentBoardId]: [],
    }));
    emitSync({ strokes: [] });
  };

  const handleRotate = (delta: number) => {
    const nextRot = (rotation + delta + 360) % 360;
    setRotation(nextRot);
    fitToScreen(pageWidth, pageHeight, nextRot, true);
  };

  const handleSelectFilter = (mode: FilterMode) => {
    setFilterMode(mode);
    emitSync({ filterMode: mode });
  };

  const handleToggleOverlay = (target: OverlayMode) => {
    const nextMode = overlayMode === target ? 'none' : target;
    setOverlayMode(nextMode);
    emitSync({ overlayMode: nextMode });
  };

  const handleExportAnnotatedPNG = () => {
    if (!isWhiteboard && !loadedImage) return;

    const isSideways = rotation % 180 !== 0;
    const outW = isSideways ? pageHeight : pageWidth;
    const outH = isSideways ? pageWidth : pageHeight;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = outW;
    exportCanvas.height = outH;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-pageWidth / 2, -pageHeight / 2);

    if (isWhiteboard) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageWidth, pageHeight);
    } else if (loadedImage) {
      const cached = filteredCanvasCacheRef.current[filterMode];
      if (cached) {
        ctx.drawImage(cached, 0, 0, pageWidth, pageHeight);
      } else {
        ctx.drawImage(loadedImage, 0, 0, pageWidth, pageHeight);
      }
    }

    drawOverlay(ctx, pageWidth, pageHeight);
    for (const stroke of currentStrokes) {
      drawSingleStroke(ctx, stroke);
    }
    ctx.restore();

    const dataUrl = exportCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    const cleanGroupName = isWhiteboard
      ? 'Bang-Trang-Giao-Vien'
      : (submission?.groupName || 'Bai-Lam').replace(/\s+/g, '-');
    link.download = `Da-Chua_${cleanGroupName}_${new Date()
      .toLocaleTimeString('vi-VN')
      .replace(/:/g, '-')}.png`;
    link.href = dataUrl;
    link.click();
  };

  return (
    <div className="flex flex-col h-full w-full bg-slate-950 overflow-hidden select-none">
      {/* Thanh công cụ Bảng tương tác phía trên — Tự động cuộn ngang mượt mà trên Điện thoại/iPad để không mất nút */}
      <div
        className={`flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 shrink-0 overflow-x-auto no-scrollbar ${
          isPhone ? 'px-2 py-1.5' : isIpad ? 'px-3 py-2' : 'flex-wrap px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {boardTitle && !isPhone && (
            <div className="flex items-center gap-2 pr-2 border-r border-slate-800 shrink-0">
              <span className="text-xs font-bold text-sky-400 truncate max-w-[140px]">
                {boardTitle}
              </span>
            </div>
          )}

          {!isWhiteboard && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 shrink-0">
              <button
                onClick={() => handleSelectFilter('original')}
                title="Ảnh gốc: Giữ nguyên 100% màu sắc vật thể, mẫu vật, hình vẽ"
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterMode === 'original'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{isPhone ? 'Gốc' : 'Ảnh gốc'}</span>
              </button>
              <button
                onClick={() => handleSelectFilter('magic')}
                title="Tài liệu giữ màu (Mặc định): Khử bóng mờ, làm trắng giấy, giữ nguyên màu mực & vật thể"
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterMode === 'magic'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <SunMedium className="w-3.5 h-3.5 shrink-0" />
                <span>{isPhone ? 'Rõ nét' : 'Giữ màu rõ nét'}</span>
              </button>
              <button
                onClick={() => handleSelectFilter('bw')}
                title="Trắng đen tương phản cao: Dành cho bài viết bút chì mờ"
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filterMode === 'bw'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Contrast className="w-3.5 h-3.5 shrink-0" />
                <span>{isPhone ? 'Đen trắng' : 'Trắng đen'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 shrink-0">
            {!isWhiteboard && (
              <>
                <button
                  onClick={() => handleRotate(-90)}
                  title="Xoay trái 90°"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleRotate(90)}
                  title="Xoay phải 90°"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              onClick={() => handleZoomStep(0.85)}
              title="Thu nhỏ (-)"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-1 font-mono text-xs font-bold text-slate-300 tabular-nums shrink-0">
              {Math.round(scale * 100)}%
            </span>
            <button
              onClick={() => handleZoomStep(1.15)}
              title="Phóng to (+)"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => fitToScreen(undefined, undefined, undefined, true)}
              title="Vừa màn hình (Reset View)"
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize className="w-3.5 h-3.5" />
              <span>{isPhone ? 'Vừa' : 'Vừa khung'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 shrink-0">
            <button
              onClick={() => handleToggleOverlay('grid')}
              title="Bật/Tắt Lưới ô vuông"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                overlayMode === 'grid'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>{isPhone ? 'Lưới' : 'Lưới ô'}</span>
            </button>
            <button
              onClick={() => handleToggleOverlay('oxy')}
              title="Bật/Tắt Hệ trục tọa độ Oxy (có thể kéo tâm O đè lên bài học sinh)"
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                overlayMode === 'oxy'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Axis3d className="w-3.5 h-3.5" />
              <span>Oxy</span>
            </button>
          </div>

          <button
            onClick={handleExportAnnotatedPNG}
            disabled={!isWhiteboard && !loadedImage}
            title="Gộp ảnh bài làm cùng toàn bộ nét bút sửa bài của giáo viên và tải về máy (.png)"
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-500 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isPhone ? 'Lưu ảnh' : 'Lưu ảnh đã chữa'}</span>
          </button>
        </div>
      </div>

      {/* Vùng Canvas chính */}
      <div ref={containerRef} className="relative flex-1 w-full h-full overflow-hidden bg-slate-950">
        {!isWhiteboard && !submission ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 sm:p-8 text-center">
            <div className="w-full max-w-lg rounded-3xl border border-slate-800/90 bg-slate-900/70 p-6 sm:p-8 shadow-2xl">
              <div className="mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-sky-500/10 border border-sky-500/30 text-sky-400">
                <ImageIcon className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <h3 className="mt-3 sm:mt-4 text-base sm:text-xl font-bold text-white">
                Chưa có bài làm nào đang chọn trên bảng
              </h3>
              <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-slate-400 leading-relaxed">
                Hãy mở danh sách bài nộp ở góc trên bên trái để chọn bài, mở mã QR cho học sinh quét nộp bài, hoặc nạp bài mẫu để thử bảng.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {onOpenQR && (
                  <button
                    onClick={onOpenQR}
                    className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-sky-500 transition-colors cursor-pointer"
                  >
                    Hiển thị Mã QR lớp học
                  </button>
                )}
                {onLoadSample && (
                  <>
                    <button
                      onClick={() => onLoadSample('math')}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
                    >
                      + Bài mẫu Hình học
                    </button>
                    <button
                      onClick={() => onLoadSample('science')}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
                    >
                      + Bài mẫu Sinh/Hóa
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`w-full h-full touch-none ${
              activeTool === 'pan'
                ? isPointerDown
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-crosshair'
            }`}
          />
        )}

        {overlayMode === 'oxy' && (isWhiteboard || submission) && (
          <div className="pointer-events-none absolute top-2 left-2 rounded-xl bg-slate-900/90 border border-sky-500/40 px-2.5 py-1 text-[11px] text-sky-300 shadow-lg">
            Kéo chấm tròn xanh tại gốc <strong>O(0,0)</strong> để đặt lên hình vẽ
          </div>
        )}
      </div>

      {/* Thanh công cụ vẽ và chú thích dưới đáy bảng — Cuộn ngang mượt mà trên Điện thoại/iPad để không bị khuất nút */}
      <div
        className={`flex items-center gap-2 border-t border-slate-800 bg-slate-900/95 shrink-0 overflow-x-auto no-scrollbar ${
          isPhone
            ? 'justify-start px-2 py-1.5'
            : isIpad
            ? 'justify-between px-3 py-2'
            : 'flex-wrap justify-center px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1 rounded-2xl bg-slate-950 p-1 border border-slate-800 shrink-0">
          <button
            onClick={() => setActiveTool('pan')}
            title="Kéo di chuyển bảng (Pan)"
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'pan'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Hand className="w-4 h-4 shrink-0" />
            <span>{isPhone ? 'Kéo' : 'Kéo bảng'}</span>
          </button>

          <button
            onClick={() => setActiveTool('pen')}
            title="Bút vẽ tự do (Pen) — Khoanh lỗi sai, viết lời phê"
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'pen'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Pen className="w-4 h-4 shrink-0" />
            <span>{isPhone ? 'Bút' : 'Bút viết'}</span>
          </button>

          <button
            onClick={() => setActiveTool('highlighter')}
            title="Bút dạ quang (Highlighter) — Tô nổi bật ý chính"
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'highlighter'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Highlighter className="w-4 h-4 shrink-0" />
            <span>{isPhone ? 'Dạ quang' : 'Dạ quang'}</span>
          </button>

          <button
            onClick={() => setActiveTool('laser')}
            title="Con trỏ Laser — Tạo vệt sáng đỏ theo chuột và tự biến mất sau 2 giây"
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'laser'
                ? 'bg-rose-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Laser</span>
          </button>

          <button
            onClick={() => setActiveTool('line')}
            title="Vẽ đường thẳng"
            className={`rounded-xl p-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTool === 'line'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Minus className="w-4 h-4" />
          </button>

          <button
            onClick={() => setActiveTool('arrow')}
            title="Vẽ mũi tên chỉ dẫn"
            className={`rounded-xl p-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTool === 'arrow'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <MoveUpRight className="w-4 h-4" />
          </button>

          <button
            onClick={() => setActiveTool('circle')}
            title="Vẽ hình tròn / Elip"
            className={`rounded-xl p-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTool === 'circle'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Circle className="w-4 h-4" />
          </button>

          <button
            onClick={() => setActiveTool('rect')}
            title="Vẽ hình chữ nhật"
            className={`rounded-xl p-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTool === 'rect'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Square className="w-4 h-4" />
          </button>

          <button
            onClick={() => setActiveTool('eraser')}
            title="Tẩy nét vẽ (Eraser)"
            className={`flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'eraser'
                ? 'bg-rose-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Eraser className="w-4 h-4 shrink-0" />
            <span>Tẩy</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 rounded-2xl bg-slate-950 px-2.5 py-1.5 border border-slate-800 shrink-0">
          {COLORS.map((c) => (
            <button
              key={c.value}
              onClick={() => {
                setStrokeColor(c.value);
                if (activeTool === 'pan' || activeTool === 'eraser' || activeTool === 'laser') {
                  setActiveTool('pen');
                }
              }}
              title={c.name}
              style={{ backgroundColor: c.value }}
              className={`h-6 w-6 rounded-full border transition-transform cursor-pointer shrink-0 ${
                strokeColor === c.value && activeTool !== 'highlighter'
                  ? 'scale-125 ring-2 ring-sky-400 border-white'
                  : 'border-slate-600 opacity-80 hover:opacity-100'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-2xl bg-slate-950 p-1 border border-slate-800 shrink-0">
          {SIZES.map((sz) => (
            <button
              key={sz.value}
              onClick={() => setStrokeSize(sz.value)}
              className={`rounded-xl px-2 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                strokeSize === sz.value
                  ? 'bg-slate-800 text-sky-400 border border-sky-500/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {sz.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-2xl bg-slate-950 p-1 border border-slate-800 shrink-0">
          <button
            onClick={handleUndo}
            disabled={currentStrokes.length === 0}
            title="Hoàn tác (Undo)"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 cursor-pointer shrink-0"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={currentRedo.length === 0}
            title="Làm lại (Redo)"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 cursor-pointer shrink-0"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleClearStrokes}
            disabled={currentStrokes.length === 0}
            title="Xóa toàn bộ nét vẽ trên bài hiện tại"
            className="flex items-center gap-1 rounded-xl px-2 py-1 text-xs font-semibold text-rose-400 hover:bg-rose-500/15 disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>{isPhone ? 'Xóa' : 'Xóa nét'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
