import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Copy,
  Check,
  Maximize2,
  Minimize2,
  RefreshCw,
  ExternalLink,
  QrCode,
  Edit3,
} from 'lucide-react';

interface QRCodeModalProps {
  roomId: string;
  onChangeRoom: (newRoomId: string) => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  roomId,
  onChangeRoom,
  isExpanded,
  onToggleExpand,
}) => {
  const [copied, setCopied] = useState(false);
  const [isEditingRoom, setIsEditingRoom] = useState(false);
  const [customRoomInput, setCustomRoomInput] = useState(roomId);

  const uploadUrl = `${window.location.origin}/upload?room=${encodeURIComponent(roomId)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(uploadUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy
    }
  };

  const handleGenerateNewRoom = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let next = '';
    for (let i = 0; i < 6; i++) {
      next += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCustomRoomInput(next);
    onChangeRoom(next);
  };

  const handleSaveCustomRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customRoomInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length >= 4 && cleaned.length <= 12) {
      onChangeRoom(cleaned);
      setIsEditingRoom(false);
    }
  };

  // Phiên bản phóng to giữa màn hình để học sinh cuối lớp quét mã QR từ xa
  if (isExpanded) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-6">
        <div className="w-full max-w-2xl rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl text-center">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <QrCode className="w-7 h-7 text-sky-400" />
              <div className="text-left">
                <h2 className="text-xl font-bold text-white">
                  Quét mã QR để chụp & gửi bài làm lên bảng
                </h2>
                <p className="text-sm text-slate-400">
                  Học sinh dùng Camera điện thoại hoặc Zalo quét trực tiếp (không cần đăng nhập)
                </p>
              </div>
            </div>
            <button
              onClick={onToggleExpand}
              className="flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Thu gọn</span>
            </button>
          </div>

          <div className="mt-6 flex flex-col md:flex-row items-center justify-center gap-8">
            <div className="rounded-3xl bg-white p-6 shadow-xl border-4 border-sky-400">
              <QRCodeSVG
                value={uploadUrl}
                size={280}
                level="H"
                includeMargin={false}
              />
            </div>

            <div className="flex flex-col items-center md:items-start text-center md:text-left space-y-5">
              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Mã phòng học hiện tại
                </div>
                {isEditingRoom ? (
                  <form onSubmit={handleSaveCustomRoom} className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={customRoomInput}
                      onChange={(e) => setCustomRoomInput(e.target.value.toUpperCase())}
                      maxLength={10}
                      className="w-36 rounded-xl border border-sky-500 bg-slate-950 px-3 py-2 text-2xl font-mono font-bold text-sky-400 uppercase focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 cursor-pointer"
                    >
                      Lưu
                    </button>
                  </form>
                ) : (
                  <div className="mt-1 flex items-center gap-3">
                    <span className="text-5xl font-mono font-extrabold tracking-widest text-sky-400 tabular-nums">
                      {roomId}
                    </span>
                    <button
                      onClick={() => {
                        setCustomRoomInput(roomId);
                        setIsEditingRoom(true);
                      }}
                      title="Đổi mã phòng cố định theo lớp"
                      className="rounded-xl border border-slate-700 bg-slate-800 p-2.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={handleGenerateNewRoom}
                      title="Tạo mã phòng ngẫu nhiên mới"
                      className="rounded-xl border border-slate-700 bg-slate-800 p-2.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="w-full max-w-xs rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 text-left">
                <div className="text-xs text-slate-400">Đường dẫn nộp bài trực tiếp:</div>
                <div className="mt-1 truncate font-mono text-xs text-sky-300">{uploadUrl}</div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={handleCopyLink}
                  className="flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Đã sao chép link' : 'Sao chép link nộp bài'}</span>
                </button>

                <a
                  href={`/upload?room=${encodeURIComponent(roomId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Mở trang Học sinh</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Phiên bản thu gọn hiển thị góc trên thanh công cụ để học sinh vào muộn vẫn thấy mã
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-slate-400">Mã phòng:</span>
        <span className="font-mono text-base font-bold tracking-wider text-sky-400 tabular-nums">
          {roomId}
        </span>
      </div>
      <span className="text-slate-700">·</span>
      <button
        onClick={onToggleExpand}
        className="flex items-center gap-1.5 rounded-lg bg-sky-600/20 border border-sky-500/40 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
      >
        <Maximize2 className="w-3.5 h-3.5" />
        <span>Phóng to QR</span>
      </button>
    </div>
  );
};
