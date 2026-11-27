import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';

interface TeacherRemoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  passcode: string;
  onChangePasscode: (newPasscode: string) => void;
}

export const TeacherRemoteModal: React.FC<TeacherRemoteModalProps> = ({
  isOpen,
  onClose,
  roomId,
  passcode,
  onChangePasscode,
}) => {
  const [customPassInput, setCustomPassInput] = useState(passcode);
  const [isEditingPass, setIsEditingPass] = useState(false);
  const [showPasscode, setShowPasscode] = useState(true);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const remoteUrl = `${window.location.origin}/?room=${encodeURIComponent(
    roomId
  )}&pass=${encodeURIComponent(passcode)}&remote=1`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleSavePasscode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customPassInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length >= 4 && cleaned.length <= 12) {
      onChangePasscode(cleaned);
      setIsEditingPass(false);
    }
  };

  const handleRandomPasscode = () => {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let next = '';
    for (let i = 0; i < 6; i++) {
      next += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCustomPassInput(next);
    onChangePasscode(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4">
      <div className="w-full max-w-2xl rounded-3xl border border-amber-500/40 bg-slate-900 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                <span>Điều khiển & Sửa bài từ Điện thoại Giáo viên</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">
                Quét mã QR này để cầm điện thoại di chuyển quanh lớp và chấm chữa bài trực tiếp lên Tivi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 flex flex-col md:flex-row items-center justify-center gap-8">
          {/* Mã QR dành riêng cho Giáo viên (chứa cả roomId và Passcode) */}
          <div className="flex flex-col items-center">
            <div className="rounded-3xl bg-white p-5 shadow-xl border-4 border-amber-400">
              <QRCodeSVG value={remoteUrl} size={230} level="M" includeMargin={false} />
            </div>
            <span className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-amber-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Mã QR bảo mật chỉ dành cho Giáo viên</span>
            </span>
          </div>

          {/* Cài đặt Passcode & Thông tin kết nối */}
          <div className="flex-1 w-full space-y-4 text-left">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Mã phòng lớp học
                </span>
                <span className="font-mono text-lg font-extrabold text-sky-400">{roomId}</span>
              </div>

              <div className="mt-3 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Passcode Giáo viên (4–12 ký tự)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPasscode((v) => !v)}
                    className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    {showPasscode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPasscode ? 'Ẩn mã' : 'Hiện mã'}</span>
                  </button>
                </div>

                {isEditingPass ? (
                  <form onSubmit={handleSavePasscode} className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={customPassInput}
                      onChange={(e) => setCustomPassInput(e.target.value.toUpperCase())}
                      maxLength={12}
                      placeholder="VD: GV2026"
                      className="w-full rounded-xl border border-amber-500 bg-slate-900 px-3 py-2 font-mono text-lg font-bold text-amber-400 uppercase focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                    >
                      Lưu mã
                    </button>
                  </form>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-2xl font-extrabold tracking-widest text-amber-400 tabular-nums">
                      {showPasscode ? passcode : '••••••'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPassInput(passcode);
                          setIsEditingPass(true);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        Đặt Passcode
                      </button>
                      <button
                        type="button"
                        onClick={handleRandomPasscode}
                        title="Đổi Passcode ngẫu nhiên mới"
                        className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/60 border border-slate-800/90 p-3.5 text-xs text-slate-300 space-y-1.5 leading-relaxed">
              <p className="font-semibold text-white">Cách hoạt động đồng bộ 2 chiều:</p>
              <p>
                • Máy tính bật chế độ <strong>"Chiếu màn hình"</strong> lên Tivi/Máy chiếu cho học sinh quan sát.
              </p>
              <p>
                • Giáo viên dùng điện thoại quét mã QR này: mọi thao tác <strong>chọn bài, phóng to, lọc màu, khoanh đỏ, chỉ tia Laser, bật trục Oxy</strong> trên điện thoại sẽ hiển thị tức thì lên màn hình máy tính.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Đã sao chép link Giáo viên' : 'Sao chép link Điều khiển'}</span>
              </button>

              <a
                href={remoteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Mở thử tab Điện thoại GV</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
