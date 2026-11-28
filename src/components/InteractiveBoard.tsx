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
  Type,
  Bold,
  Italic,
  Underline,
  Sigma,
  Check,
  X,
  GripHorizontal,
} from 'lucide-react';
import { SubmissionRecord } from '../firebase';

export type ToolType =
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'laser'
  | 'line'
  | 'arrow'
  | 'circle'
  | 'rect'
  | 'eraser';

export type FilterMode = 'original' | 'magic' | 'bw';
export type OverlayMode = 'none' | 'grid' | 'oxy';
export type TextBgStyle = 'none' | 'white' | 'yellow';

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
  text?: string;
  fontSize?: number;
  fontBold?: boolean;
  fontItalic?: boolean;
  fontUnderline?: boolean;
  textBg?: TextBgStyle;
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
  { name: 'Xanh lá', value: '#10B981' },
  { name: 'Vàng nổi bật', value: '#EAB308' },
  { name: 'Đen', value: '#0F172A' },
  { name: 'Trắng', value: '#FFFFFF' },
];

const SIZES = [
  { label: 'Mảnh', value: 3 },
  { label: 'Vừa', value: 6 },
  { label: 'Đậm', value: 12 },
];

const TEXT_FONT_SIZES = [
  { label: 'Nhỏ (22)', value: 22 },
  { label: 'Vừa (30)', value: 30 },
  { label: 'Lớn (40)', value: 40 },
  { label: 'Rất lớn (54)', value: 54 },
];

type EquationTabKey = 'math' | 'geo' | 'chem' | 'templates';

const EQUATION_TABS: { key: EquationTabKey; label: string }[] = [
  { key: 'math', label: 'Đại số & Giải tích' },
  { key: 'geo', label: 'Hình học & Lượng giác' },
  { key: 'chem', label: 'Vật lý & Hóa học' },
  { key: 'templates', label: 'Mẫu công thức nhanh' },
];

const EQUATION_SYMBOLS: Record<EquationTabKey, { label: string; insert: string; title?: string }[]> = {
  math: [
    { label: '√(x)', insert: '√()', title: 'Căn bậc hai' },
    { label: '∛(x)', insert: '∛()', title: 'Căn bậc ba' },
    { label: 'x²', insert: '²', title: 'Bình phương' },
    { label: 'x³', insert: '³', title: 'Lập phương' },
    { label: 'xⁿ', insert: 'ⁿ', title: 'Số mũ n' },
    { label: 'a/b', insert: ' / ', title: 'Phân số' },
    { label: '±', insert: ' ± ', title: 'Cộng trừ' },
    { label: '×', insert: ' × ', title: 'Nhân' },
    { label: '÷', insert: ' ÷ ', title: 'Chia' },
    { label: '≠', insert: ' ≠ ', title: 'Khác' },
    { label: '≈', insert: ' ≈ ', title: 'Xấp xỉ' },
    { label: '≤', insert: ' ≤ ', title: 'Nhỏ hơn hoặc bằng' },
    { label: '≥', insert: ' ≥ ', title: 'Lớn hơn hoặc bằng' },
    { label: '⇒', insert: ' ⇒ ', title: 'Suy ra' },
    { label: '⇔', insert: ' ⇔ ', title: 'Tương đương' },
    { label: '∞', insert: '∞', title: 'Vô cực' },
    { label: 'Δ', insert: 'Δ', title: 'Delta' },
    { label: 'π', insert: 'π', title: 'Số Pi' },
    { label: '∑', insert: '∑', title: 'Tổng Sigma' },
    { label: '∫', insert: '∫', title: 'Tích phân' },
    { label: '∈', insert: ' ∈ ', title: 'Thuộc' },
    { label: '∉', insert: ' ∉ ', title: 'Không thuộc' },
    { label: '⊂', insert: ' ⊂ ', title: 'Tập con' },
    { label: '∪', insert: ' ∪ ', title: 'Hợp' },
    { label: '∩', insert: ' ∩ ', title: 'Giao' },
    { label: '∅', insert: '∅', title: 'Tập rỗng' },
    { label: '∀', insert: '∀', title: 'Với mọi' },
    { label: '∃', insert: '∃', title: 'Tồn tại' },
  ],
  geo: [
    { label: '∠', insert: '∠', title: 'Góc' },
    { label: '△', insert: '△', title: 'Tam giác' },
    { label: '⊥', insert: ' ⊥ ', title: 'Vuông góc' },
    { label: '∥', insert: ' ∥ ', title: 'Song song' },
    { label: '°', insert: '°', title: 'Độ' },
    { label: '∼', insert: ' ∼ ', title: 'Đồng dạng' },
    { label: '≅', insert: ' ≅ ', title: 'Bằng nhau (Hình học)' },
    { label: 'AB⃗', insert: 'AB⃗', title: 'Vectơ AB' },
    { label: 'u⃗', insert: 'u⃗', title: 'Vectơ u' },
    { label: 'sin()', insert: 'sin()', title: 'Hàm sin' },
    { label: 'cos()', insert: 'cos()', title: 'Hàm cos' },
    { label: 'tan()', insert: 'tan()', title: 'Hàm tan' },
    { label: 'cot()', insert: 'cot()', title: 'Hàm cot' },
    { label: 'α', insert: 'α', title: 'Alpha' },
    { label: 'β', insert: 'β', title: 'Beta' },
    { label: 'γ', insert: 'γ', title: 'Gamma' },
    { label: 'θ', insert: 'θ', title: 'Theta' },
    { label: 'φ', insert: 'φ', title: 'Phi' },
    { label: 'ω', insert: 'ω', title: 'Omega' },
    { label: 'λ', insert: 'λ', title: 'Lambda' },
  ],
  chem: [
    { label: '₀', insert: '₀', title: 'Chỉ số dưới 0' },
    { label: '₁', insert: '₁', title: 'Chỉ số dưới 1' },
    { label: '₂', insert: '₂', title: 'Chỉ số dưới 2' },
    { label: '₃', insert: '₃', title: 'Chỉ số dưới 3' },
    { label: '₄', insert: '₄', title: 'Chỉ số dưới 4' },
    { label: '₅', insert: '₅', title: 'Chỉ số dưới 5' },
    { label: '₆', insert: '₆', title: 'Chỉ số dưới 6' },
    { label: '₇', insert: '₇', title: 'Chỉ số dưới 7' },
    { label: '₈', insert: '₈', title: 'Chỉ số dưới 8' },
    { label: '₉', insert: '₉', title: 'Chỉ số dưới 9' },
    { label: '⁺', insert: '⁺', title: 'Điện tích dương' },
    { label: '⁻', insert: '⁻', title: 'Điện tích âm' },
    { label: '²⁺', insert: '²⁺', title: 'Ion 2+' },
    { label: '³⁺', insert: '³⁺', title: 'Ion 3+' },
    { label: '²⁻', insert: '²⁻', title: 'Ion 2-' },
    { label: '⟶', insert: ' ⟶ ', title: 'Mũi tên phản ứng' },
    { label: '⇌', insert: ' ⇌ ', title: 'Phản ứng thuận nghịch' },
    { label: '↑', insert: '↑', title: 'Khí bay lên' },
    { label: '↓', insert: '↓', title: 'Kết tủa' },
    { label: 't°', insert: ' (t°) ', title: 'Nhiệt độ' },
    { label: 'Ω', insert: 'Ω', title: 'Ohm (Điện trở)' },
    { label: 'μ', insert: 'μ', title: 'Micro / Hệ số ma sát' },
  ],
  templates: [
    { label: 'Δ = b² - 4ac', insert: 'Δ = b² - 4ac' },
    { label: 'x₁,₂ = (-b ± √Δ) / 2a', insert: 'x₁,₂ = (-b ± √Δ) / (2a)' },
    { label: 'Pytago: a² + b² = c²', insert: 'a² + b² = c²' },
    { label: 'Hệ thức lượng: 1/h² = 1/b² + 1/c²', insert: '1/h² = 1/b² + 1/c²' },
    { label: 'Lượng giác: sin²α + cos²α = 1', insert: 'sin²α + cos²α = 1' },
    { label: 'Vật lý: F = m · a', insert: 'F = m · a' },
    { label: 'Định luật Ôm: I = U / R', insert: 'I = U / R' },
    { label: 'Hóa học: H₂SO₄ + 2NaOH', insert: 'H₂SO₄ + 2NaOH ⟶ Na₂SO₄ + 2H₂O' },
    { label: 'Lời phê: Đúng (10đ)', insert: '✓ Chính xác — 10/10 điểm!' },
    { label: 'Lời phê: Cần chú ý điều kiện', insert: '⚠ Lưu ý: Bổ sung điều kiện xác định!' },
  ],
};

// Chuyển đổi nhanh cú pháp gõ bàn phím (x^2, H_2O, sqrt, ->, <=, >=) sang ký hiệu Toán/Hóa đẹp như Word
function formatQuickMathShorthand(raw: string): string {
  const supMap: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
    '+': '⁺',
    '-': '⁻',
    n: 'ⁿ',
  };
  const subMap: Record<string, string> = {
    '0': '₀',
    '1': '₁',
    '2': '₂',
    '3': '₃',
    '4': '₄',
    '5': '₅',
    '6': '₆',
    '7': '₇',
    '8': '₈',
    '9': '₉',
  };

  return raw
    .replace(/<=>/g, '⇔')
    .replace(/=>/g, '⇒')
    .replace(/->/g, '⟶')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/!=/g, '≠')
    .replace(/\+-/g, '±')
    .replace(/\bsqrt\(/gi, '√(')
    .replace(/\bpi\b/gi, 'π')
    .replace(/\bdelta\b/gi, 'Δ')
    .replace(/\balpha\b/gi, 'α')
    .replace(/\bbeta\b/gi, 'β')
    .replace(/\^([0-9+\-n]+)/g, (_, chars: string) =>
      chars
        .split('')
        .map((c) => supMap[c] || c)
        .join('')
    )
    .replace(/_([0-9]+)/g, (_, chars: string) =>
      chars
        .split('')
        .map((c) => subMap[c] || c)
        .join('')
    );
}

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
  const textInputRef = useRef<HTMLTextAreaElement>(null);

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

  // Trạng thái Trình soạn thảo Chữ & Công thức (Word + Equation)
  const [isTextModalOpen, setIsTextModalOpen] = useState<boolean>(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textTargetPoint, setTextTargetPoint] = useState<Point>({ x: 300, y: 220 });
  const [textDraftContent, setTextDraftContent] = useState<string>('');
  const [textFontSize, setTextFontSize] = useState<number>(30);
  const [textBold, setTextBold] = useState<boolean>(true);
  const [textItalic, setTextItalic] = useState<boolean>(false);
  const [textUnderline, setTextUnderline] = useState<boolean>(false);
  const [textBgStyle, setTextBgStyle] = useState<TextBgStyle>('white');
  const [showEquationPalette, setShowEquationPalette] = useState<boolean>(true);
  const [activeEquationTab, setActiveEquationTab] = useState<EquationTabKey>('math');
  const [editorPanelOffset, setEditorPanelOffset] = useState<Point>({ x: 0, y: 0 });
  const [isDraggingEditorPanel, setIsDraggingEditorPanel] = useState<boolean>(false);
  const [editorDragStart, setEditorDragStart] = useState<Point>({ x: 0, y: 0 });

  // Kéo di chuyển ô chữ đã đặt trên bảng
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const [dragTextOffset, setDragTextOffset] = useState<Point>({ x: 0, y: 0 });
  const [didMoveDraggedText, setDidMoveDraggedText] = useState<boolean>(false);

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

  const getTextStrokeBox = useCallback(
    (stroke: AnnotationStroke): { x: number; y: number; w: number; h: number } => {
      const pos = stroke.points[0] || { x: 0, y: 0 };
      const fSize = stroke.fontSize || 30;
      const lines = (stroke.text || '').split('\n');
      const lineHeight = Math.round(fSize * 1.32);
      const padX = stroke.textBg && stroke.textBg !== 'none' ? Math.round(fSize * 0.45) : 6;
      const padY = stroke.textBg && stroke.textBg !== 'none' ? Math.round(fSize * 0.3) : 6;

      let maxW = fSize * 1.5;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.font = `${stroke.fontItalic ? 'italic ' : ''}${
          stroke.fontBold !== false ? 'bold ' : ''
        }${fSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
        for (const line of lines) {
          const m = ctx.measureText(line || ' ').width;
          if (m > maxW) maxW = m;
        }
        ctx.restore();
      } else {
        for (const line of lines) {
          const approx = line.length * fSize * 0.58;
          if (approx > maxW) maxW = approx;
        }
      }

      const totalH = Math.max(lineHeight, lines.length * lineHeight);
      return {
        x: pos.x - padX,
        y: pos.y - padY,
        w: maxW + padX * 2,
        h: totalH + padY * 2,
      };
    },
    []
  );

  const findTextStrokeAtPoint = useCallback(
    (pt: Point): AnnotationStroke | null => {
      for (let i = currentStrokes.length - 1; i >= 0; i--) {
        const st = currentStrokes[i];
        if (st.tool === 'text' && st.text) {
          const box = getTextStrokeBox(st);
          if (
            pt.x >= box.x - 8 &&
            pt.x <= box.x + box.w + 8 &&
            pt.y >= box.y - 8 &&
            pt.y <= box.y + box.h + 8
          ) {
            return st;
          }
        }
      }
      return null;
    },
    [currentStrokes, getTextStrokeBox]
  );

  const drawSingleStroke = (ctx: CanvasRenderingContext2D, stroke: AnnotationStroke) => {
    if (stroke.points.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.globalAlpha = stroke.opacity;

    if (stroke.tool === 'text' && stroke.text) {
      const pos = stroke.points[0];
      const fSize = stroke.fontSize || 30;
      const lines = stroke.text.split('\n');
      const lineHeight = Math.round(fSize * 1.32);

      ctx.font = `${stroke.fontItalic ? 'italic ' : ''}${
        stroke.fontBold !== false ? 'bold ' : ''
      }${fSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textBaseline = 'top';

      let maxW = 0;
      const lineWidths: number[] = [];
      for (const line of lines) {
        const w = ctx.measureText(line || ' ').width;
        lineWidths.push(w);
        if (w > maxW) maxW = w;
      }
      const totalH = lines.length * lineHeight;

      if (stroke.textBg && stroke.textBg !== 'none') {
        const padX = Math.round(fSize * 0.45);
        const padY = Math.round(fSize * 0.3);
        const bx = pos.x - padX;
        const by = pos.y - padY;
        const bw = maxW + padX * 2;
        const bh = totalH + padY * 2;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 12);
        if (stroke.textBg === 'white') {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.strokeStyle = stroke.color === '#FFFFFF' ? '#0284C7' : stroke.color;
        } else {
          ctx.fillStyle = 'rgba(254, 249, 195, 0.96)';
          ctx.strokeStyle = '#D97706';
        }
        ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      const effectiveTextColor =
        stroke.textBg && stroke.textBg !== 'none' && stroke.color === '#FFFFFF'
          ? '#0F172A'
          : stroke.color;

      ctx.fillStyle = effectiveTextColor;
      for (let i = 0; i < lines.length; i++) {
        const ly = pos.y + i * lineHeight;
        ctx.fillText(lines[i], pos.x, ly);

        if (stroke.fontUnderline && lines[i].trim().length > 0) {
          ctx.beginPath();
          ctx.moveTo(pos.x, ly + fSize + 2);
          ctx.lineTo(pos.x + lineWidths[i], ly + fSize + 2);
          ctx.strokeStyle = effectiveTextColor;
          ctx.lineWidth = Math.max(2, Math.round(fSize / 14));
          ctx.stroke();
        }
      }
    } else if (stroke.tool === 'pen' || stroke.tool === 'highlighter') {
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
      if (stroke.tool === 'text' && stroke.text) {
        const box = getTextStrokeBox(stroke);
        const insideBox =
          pt.x >= box.x - 10 &&
          pt.x <= box.x + box.w + 10 &&
          pt.y >= box.y - 10 &&
          pt.y <= box.y + box.h + 10;
        return !insideBox;
      }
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

  const openTextEditorAt = (pt: Point, existingStroke?: AnnotationStroke) => {
    if (existingStroke) {
      setEditingTextId(existingStroke.id);
      setTextTargetPoint(existingStroke.points[0] || pt);
      setTextDraftContent(existingStroke.text || '');
      setTextFontSize(existingStroke.fontSize || 30);
      setTextBold(existingStroke.fontBold !== false);
      setTextItalic(Boolean(existingStroke.fontItalic));
      setTextUnderline(Boolean(existingStroke.fontUnderline));
      setTextBgStyle(existingStroke.textBg || 'white');
      setStrokeColor(existingStroke.color || '#EF4444');
    } else {
      setEditingTextId(null);
      setTextTargetPoint({
        x: Math.round(Math.max(24, Math.min(pageWidth - 180, pt.x))),
        y: Math.round(Math.max(24, Math.min(pageHeight - 80, pt.y))),
      });
      setTextDraftContent('');
    }
    setIsTextModalOpen(true);
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 50);
  };

  const handleInsertEquationSymbol = (insertText: string) => {
    const el = textInputRef.current;
    if (!el) {
      setTextDraftContent((prev) => prev + insertText);
      return;
    }
    const start = el.selectionStart ?? textDraftContent.length;
    const end = el.selectionEnd ?? textDraftContent.length;
    const nextValue =
      textDraftContent.substring(0, start) + insertText + textDraftContent.substring(end);
    setTextDraftContent(nextValue);

    setTimeout(() => {
      el.focus();
      // Nếu chèn hàm có ngoặc "√()", đặt con trỏ vào giữa ngoặc để gõ số ngay
      const cursorOffset = insertText.endsWith('()')
        ? insertText.length - 1
        : insertText.length;
      el.setSelectionRange(start + cursorOffset, start + cursorOffset);
    }, 20);
  };

  const handleSaveTextAnnotation = () => {
    const formattedText = formatQuickMathShorthand(textDraftContent).trim();
    if (!formattedText) {
      if (editingTextId) {
        const filtered = currentStrokes.filter((s) => s.id !== editingTextId);
        setStrokesMap((prev) => ({ ...prev, [currentBoardId]: filtered }));
        emitSync({ strokes: filtered });
      }
      setIsTextModalOpen(false);
      setEditingTextId(null);
      return;
    }

    if (editingTextId) {
      const updated = currentStrokes.map((st) =>
        st.id === editingTextId
          ? {
              ...st,
              color: strokeColor,
              text: formattedText,
              fontSize: textFontSize,
              fontBold: textBold,
              fontItalic: textItalic,
              fontUnderline: textUnderline,
              textBg: textBgStyle,
            }
          : st
      );
      setStrokesMap((prev) => ({ ...prev, [currentBoardId]: updated }));
      emitSync({ strokes: updated });
    } else {
      const newTextStroke: AnnotationStroke = {
        id: `txt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        tool: 'text',
        color: strokeColor,
        size: strokeSize,
        opacity: 1,
        points: [textTargetPoint],
        text: formattedText,
        fontSize: textFontSize,
        fontBold: textBold,
        fontItalic: textItalic,
        fontUnderline: textUnderline,
        textBg: textBgStyle,
      };
      const nextStrokes = [...currentStrokes, newTextStroke];
      setStrokesMap((prev) => ({ ...prev, [currentBoardId]: nextStrokes }));
      setRedoMap((prev) => ({ ...prev, [currentBoardId]: [] }));
      emitSync({ strokes: nextStrokes });
    }

    setIsTextModalOpen(false);
    setEditingTextId(null);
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

    if (activeTool === 'text') {
      const hitText = findTextStrokeAtPoint(pt);
      if (hitText) {
        const originPt = hitText.points[0] || pt;
        setDraggingTextId(hitText.id);
        setDragTextOffset({ x: pt.x - originPt.x, y: pt.y - originPt.y });
        setDidMoveDraggedText(false);
        setIsPointerDown(true);
        return;
      }
      openTextEditorAt(pt);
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

    if (draggingTextId && isPointerDown) {
      const nextPos = {
        x: Math.round(Math.max(10, Math.min(pageWidth - 40, pt.x - dragTextOffset.x))),
        y: Math.round(Math.max(10, Math.min(pageHeight - 30, pt.y - dragTextOffset.y))),
      };
      setDidMoveDraggedText(true);
      setStrokesMap((prev) => {
        const list = prev[currentBoardId] || [];
        return {
          ...prev,
          [currentBoardId]: list.map((st) =>
            st.id === draggingTextId ? { ...st, points: [nextPos] } : st
          ),
        };
      });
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
    const finishedDraggingTextId = draggingTextId;
    const movedText = didMoveDraggedText;

    setIsPointerDown(false);
    setIsDraggingOxy(false);
    setDraggingTextId(null);
    setDidMoveDraggedText(false);

    if (finishedDraggingTextId) {
      const targetStroke = currentStrokes.find((s) => s.id === finishedDraggingTextId);
      if (!movedText && targetStroke) {
        openTextEditorAt(targetStroke.points[0] || { x: 200, y: 200 }, targetStroke);
      } else {
        emitSync({ strokes: currentStrokes });
      }
      return;
    }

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

        {activeTool === 'text' && (isWhiteboard || submission) && !isTextModalOpen && (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-2xl border border-indigo-500/50 bg-slate-900/95 px-3 py-1.5 text-xs text-indigo-200 shadow-xl">
            <Type className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="whitespace-nowrap">
              {isPhone
                ? 'Chạm vào bảng để gõ chữ/công thức (chạm ô chữ cũ để kéo/sửa)'
                : 'Chạm vào vị trí bất kỳ trên bảng để gõ chữ & công thức • Chạm giữ ô chữ đã có để kéo di chuyển'}
            </span>
            <button
              type="button"
              onClick={() =>
                openTextEditorAt({
                  x: Math.round(pageWidth * 0.25),
                  y: Math.round(pageHeight * 0.25),
                })
              }
              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              + Mở khung soạn chữ
            </button>
          </div>
        )}

        {/* Khung nổi soạn thảo Chữ & Công thức Toán-Lý-Hóa (Nhỏ gọn & Kéo di chuyển tự do) */}
        {isTextModalOpen && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-start sm:items-center justify-center p-2 overflow-hidden">
            <div
              style={{
                transform: `translate(${editorPanelOffset.x}px, ${editorPanelOffset.y}px)`,
              }}
              className="pointer-events-auto flex flex-col w-full max-w-lg max-h-[92%] rounded-2xl border border-indigo-500/50 bg-slate-900/98 shadow-2xl text-slate-100 overflow-hidden"
            >
              {/* Thanh tiêu đề cho phép KÉO DI CHUYỂN khung soạn thảo + Nút Chèn nhanh ngay trên đầu */}
              <div
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDraggingEditorPanel(true);
                  setEditorDragStart({
                    x: e.clientX - editorPanelOffset.x,
                    y: e.clientY - editorPanelOffset.y,
                  });
                }}
                onPointerMove={(e) => {
                  if (!isDraggingEditorPanel) return;
                  setEditorPanelOffset({
                    x: e.clientX - editorDragStart.x,
                    y: e.clientY - editorDragStart.y,
                  });
                }}
                onPointerUp={() => setIsDraggingEditorPanel(false)}
                onPointerCancel={() => setIsDraggingEditorPanel(false)}
                title="Giữ và kéo thanh này để di chuyển bảng công thức sang vị trí khác"
                className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-3 py-2 cursor-move select-none shrink-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <GripHorizontal className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {editingTextId ? 'Sửa chữ & Công thức' : 'Viết chữ & Công thức (Kéo để di chuyển)'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {editingTextId && (
                    <button
                      type="button"
                      onClick={() => {
                        const filtered = currentStrokes.filter((s) => s.id !== editingTextId);
                        setStrokesMap((prev) => ({ ...prev, [currentBoardId]: filtered }));
                        emitSync({ strokes: filtered });
                        setIsTextModalOpen(false);
                        setEditingTextId(null);
                      }}
                      title="Xóa ô chữ này"
                      className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Xóa</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSaveTextAnnotation}
                    className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-md hover:bg-indigo-500 transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingTextId ? 'Cập nhật' : 'Chèn lên bảng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsTextModalOpen(false);
                      setEditingTextId(null);
                    }}
                    title="Đóng khung soạn chữ"
                    className="rounded-lg border border-slate-700 bg-slate-800 p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Nội dung bên trong cuộn gọn gàng */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                {/* Thanh định dạng 1 dòng gọn gàng kiểu Word */}
                <div className="flex items-center gap-1.5 rounded-xl bg-slate-950 px-2 py-1.5 border border-slate-800 overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTextBold((v) => !v)}
                      title="In đậm (Bold)"
                      className={`rounded-md p-1 text-xs font-bold transition-colors cursor-pointer ${
                        textBold
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextItalic((v) => !v)}
                      title="In nghiêng (Italic)"
                      className={`rounded-md p-1 text-xs font-bold transition-colors cursor-pointer ${
                        textItalic
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextUnderline((v) => !v)}
                      title="Gạch chân (Underline)"
                      className={`rounded-md p-1 text-xs font-bold transition-colors cursor-pointer ${
                        textUnderline
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Chọn cỡ chữ gọn */}
                  <div className="flex items-center gap-1 pr-1.5 border-r border-slate-800 shrink-0">
                    {TEXT_FONT_SIZES.map((fs) => (
                      <button
                        key={fs.value}
                        type="button"
                        onClick={() => setTextFontSize(fs.value)}
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          textFontSize === fs.value
                            ? 'bg-slate-800 text-sky-400 border border-sky-500/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {fs.value}
                      </button>
                    ))}
                  </div>

                  {/* Chọn màu chữ */}
                  <div className="flex items-center gap-1 pr-1.5 border-r border-slate-800 shrink-0">
                    {COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setStrokeColor(c.value)}
                        title={`Màu chữ: ${c.name}`}
                        style={{ backgroundColor: c.value }}
                        className={`h-4 w-4 rounded-full border transition-transform cursor-pointer shrink-0 ${
                          strokeColor === c.value
                            ? 'scale-125 ring-2 ring-indigo-400 border-white'
                            : 'border-slate-600 opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Chọn khung nền chữ */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTextBgStyle('white')}
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        textBgStyle === 'white'
                          ? 'bg-white text-slate-950 font-bold'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      Nền trắng
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextBgStyle('yellow')}
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        textBgStyle === 'yellow'
                          ? 'bg-amber-300 text-slate-950 font-bold'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      Nhãn vàng
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextBgStyle('none')}
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        textBgStyle === 'none'
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      Trong suốt
                    </button>
                  </div>
                </div>

                {/* Bảng Công thức Equation thu gọn */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-2">
                  <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowEquationPalette((v) => !v)}
                        title="Ẩn/Hiện bảng ký hiệu công thức"
                        className="flex items-center gap-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[11px] font-extrabold text-indigo-300 hover:bg-indigo-500/25 cursor-pointer shrink-0"
                      >
                        <Sigma className="w-3.5 h-3.5" />
                        <span>{showEquationPalette ? 'Ẩn ký hiệu' : 'Hiện Equation'}</span>
                      </button>
                      {EQUATION_TABS.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setActiveEquationTab(tab.key);
                            setShowEquationPalette(true);
                          }}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            activeEquationTab === tab.key && showEquationPalette
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setTextDraftContent((prev) => formatQuickMathShorthand(prev))
                      }
                      title="Đổi x^2 → x², H_2O → H₂O, sqrt() → √()"
                      className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold text-indigo-300 hover:bg-indigo-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      ✨ ^2→²
                    </button>
                  </div>

                  {showEquationPalette && (
                    <div className="mt-1.5 flex flex-wrap gap-1 max-h-24 overflow-y-auto p-0.5">
                      {EQUATION_SYMBOLS[activeEquationTab].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => handleInsertEquationSymbol(item.insert)}
                          title={item.title || item.insert}
                          className={`rounded-lg border border-slate-800 bg-slate-900 hover:border-indigo-500/60 hover:bg-indigo-500/15 text-slate-100 font-mono transition-colors cursor-pointer ${
                            activeEquationTab === 'templates'
                              ? 'px-2 py-1 text-[11px] font-semibold'
                              : 'px-2 py-1 text-xs font-bold min-w-[32px]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ô nhập chữ & nút Chèn trực tiếp bên dưới */}
                <div>
                  <textarea
                    ref={textInputRef}
                    rows={2}
                    value={textDraftContent}
                    onChange={(e) => setTextDraftContent(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        handleSaveTextAnnotation();
                      }
                    }}
                    placeholder="Gõ chữ, lời phê hoặc công thức (VD: x^2 + 2x + 1 = 0, H_2SO_4)..."
                    style={{
                      fontWeight: textBold ? 700 : 400,
                      fontStyle: textItalic ? 'italic' : 'normal',
                      textDecoration: textUnderline ? 'underline' : 'none',
                    }}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none leading-snug"
                  />

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-400 truncate min-w-0">
                      {textDraftContent.trim().length > 0 ? (
                        <span>
                          Xem trước:{' '}
                          <strong
                            style={{
                              color:
                                textBgStyle !== 'none' && strokeColor === '#FFFFFF'
                                  ? '#38BDF8'
                                  : strokeColor,
                            }}
                            className="font-bold"
                          >
                            {formatQuickMathShorthand(textDraftContent)}
                          </strong>
                        </span>
                      ) : (
                        <span>Mẹo: Kéo thanh tiêu đề trên cùng để di chuyển khung này</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIsTextModalOpen(false);
                          setEditingTextId(null);
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveTextAnnotation}
                        className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-lg hover:bg-indigo-500 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{editingTextId ? 'Cập nhật' : 'Chèn chữ lên bảng'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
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
            onClick={() => {
              setActiveTool('text');
              if (!isTextModalOpen && (isWhiteboard || submission)) {
                openTextEditorAt({
                  x: Math.round(pageWidth * 0.25),
                  y: Math.round(pageHeight * 0.25),
                });
              }
            }}
            title="Viết chữ & Công thức Equation (Toán, Lý, Hóa) như Word"
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTool === 'text'
                ? 'bg-indigo-600 text-white font-bold shadow-xs'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Type className="w-4 h-4 shrink-0" />
            <span>{isPhone ? 'Viết chữ' : 'Viết chữ (Equation)'}</span>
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
