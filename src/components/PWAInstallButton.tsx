import React, { useState } from 'react';
import { Download, MonitorSmartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        title="Cài đặt ứng dụng EduCam ra màn hình Desktop"
        className="flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>Cài đặt App</span>
      </button>
    );
  }

  return (
    <>
      <button
        onClick={() => setShowGuide(true)}
        title="Hướng dẫn cài đặt ứng dụng ra màn hình Desktop / Điện thoại"
        className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <MonitorSmartphone className="w-4 h-4 text-sky-400" />
        <span>{isIOS ? 'Cài lên iOS' : 'Cài đặt App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                Cài đặt EduCam & SmartBoard làm ứng dụng độc lập
              </h3>
              <button
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-300 leading-relaxed">
              {isIOS ? (
                <>
                  <p>Để cài đặt trên iPhone / iPad:</p>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-200">
                    <li>Nhấn nút <strong>Chia sẻ (Share)</strong> trên thanh công cụ Safari.</li>
                    <li>Cuộn xuống và chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>
                    Để mở ứng dụng toàn màn hình trên máy tính nối Tivi/Bảng chiếu (ẩn thanh địa chỉ trình duyệt):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-200">
                    <li>Mở ứng dụng trong tab riêng của <strong>Chrome</strong> hoặc <strong>Microsoft Edge</strong>.</li>
                    <li>Nhấn vào biểu tượng <strong>Cài đặt (Install)</strong> nằm ở góc phải thanh địa chỉ trình duyệt.</li>
                    <li>Ứng dụng sẽ tạo biểu tượng ngoài màn hình Desktop để khởi chạy nhanh trong tiết học.</li>
                  </ol>
                </>
              )}
            </div>
            <button
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 transition-colors cursor-pointer"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-12 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Đang mất kết nối mạng — Chế độ ngoại tuyến (Offline)</span>
    </div>
  );
};
