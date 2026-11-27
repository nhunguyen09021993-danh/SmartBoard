/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TeacherView } from './pages/TeacherView';
import { StudentUploadView } from './pages/StudentUploadView';

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          {/* Màn hình Giáo viên (Route: / — Hiển thị trên máy tính kết nối Tivi/Bảng chiếu) */}
          <Route path="/" element={<TeacherView />} />

          {/* Màn hình Học sinh (Route: /upload?room=XXXXXX — Tối ưu cho điện thoại dùng 3G/4G) */}
          <Route path="/upload" element={<StudentUploadView />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
