import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Smartphone,
  Tablet,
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

export type RemoteDeviceType = 'phone' | 'ipad';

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
  const [deviceType, setDeviceType] = useState<RemoteDeviceType>('phone');

  if (!isOpen) return null;

  const remoteUrl = `${window.location.origin}/?room=${encodeURIComponent(
    roomId
  )}&pass=${encodeURIComponent(passcode)}&remote=1&device=${deviceType}`;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-3xl border border-amber-500/40 bg-slate-900 p-5 sm:p-7 shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400 shrink-0">
              {deviceType === 'phone' ? (
                <Smartphone className="w-6 h-6" />
              ) : (
                <Tablet className="w-6 h-6" />
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-xl font-bold text-white">
                Điều khiển & Sửa bài từ Thiết bị Giáo viên
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">
                Chọn loại thiết bị cầm tay của bạn để giao diện nút bấm tự động co giãn vừa vặn 100%
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bộ chọn chế độ Thiết bị: Điện thoại vs iPad / Máy tính bảng */}
        <div className="mt-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            1. Chọn thiết bị giáo viên sử dụng để quét mã:
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDeviceType('phone')}
              className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                deviceType === 'phone'
                  ? 'border-amber-400 bg-amber-500/15 text-white shadow-md'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                  deviceType === 'phone'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">Điện thoại (Smartphone)</div>
                <div className="text-[11px] text-slate-400 leading-tight mt-0.5">
                  Thanh công cụ gọn chống tràn, chọn bài bằng ngăn kéo trượt
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDeviceType('ipad')}
              className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                deviceType === 'ipad'
                  ? 'border-sky-400 bg-sky-500/15 text-white shadow-md'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                  deviceType === 'ipad'
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Tablet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">iPad / Máy tính bảng</div>
                <div className="text-[11px] text-slate-400 leading-tight mt-0.5">
                  Nút bấm cảm ứng lớn, tối ưu cho bút Apple Pencil & màn hình rộng
                </div>
              </div>
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col md:flex-row items-center justify-center gap-6">
          {/* Mã QR tự động cập nhật theo loại thiết bị đã chọn */}
          <div className="flex flex-col items-center shrink-0">
            <div
              className={`rounded-3xl bg-white p-4 shadow-xl border-4 ${
                deviceType === 'phone' ? 'border-amber-400' : 'border-sky-400'
              }`}
            >
              <QRCodeSVG value={remoteUrl} size={210} level="M" includeMargin={false} />
            </div>
            <span
              className={`mt-2 flex items-center gap-1.5 text-xs font-bold ${
                deviceType === 'phone' ? 'text-amber-400' : 'text-sky-400'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                Mã QR dành cho {deviceType === 'phone' ? 'Điện thoại Giáo viên' : 'iPad Giáo viên'}
              </span>
            </span>
          </div>

          {/* Cài đặt Passcode & Thông tin kết nối */}
          <div className="flex-1 w-full space-y-3.5 text-left">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Mã phòng lớp học
                </span>
                <span className="font-mono text-base font-extrabold text-sky-400">{roomId}</span>
              </div>

              <div className="mt-2.5 pt-2.5 border-t border-slate-800">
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
                    {showPasscode ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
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
                      className="w-full rounded-xl border border-amber-500 bg-slate-900 px-3 py-1.5 font-mono text-base font-bold text-amber-400 uppercase focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                    >
                      Lưu mã
                    </button>
                  </form>
                ) : (
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-xl font-extrabold tracking-widest text-amber-400 tabular-nums">
                      {showPasscode ? passcode : '••••••'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPassInput(passcode);
                          setIsEditingPass(true);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        Đặt Passcode
                      </button>
                      <button
                        type="button"
                        onClick={handleRandomPasscode}
                        title="Đổi Passcode ngẫu nhiên mới"
                        className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/60 border border-slate-800/90 p-3 text-xs text-slate-300 space-y-1 leading-relaxed">
              {deviceType === 'phone' ? (
                <p>
                  • <strong>Giao diện Điện thoại:</strong> Các thanh công cụ trên/dưới được thu gọn thành thanh trượt ngang mượt mà để <strong>không bao giờ bị tràn hay khuất nút</strong> trên màn hình dọc.
                </p>
              ) : (
                <p>
                  • <strong>Giao diện iPad:</strong> Bố cục bảng rộng rãi với các nút công cụ lớn nhạy cảm ứng, danh sách bài nộp đóng/mở linh hoạt để viết bút cảm ứng thoải mái.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>
                  {copied
                    ? 'Đã sao chép link'
                    : `Sao chép link (${deviceType === 'phone' ? 'Điện thoại' : 'iPad'})`}
                </span>
              </button>

              <a
                href={remoteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở thử giao diện {deviceType === 'phone' ? 'Điện thoại' : 'iPad'}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
