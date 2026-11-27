# EduCam & SmartBoard — Máy chiếu vật thể & Bảng tương tác thông minh

Ứng dụng Web PWA phục vụ giảng dạy trực quan trong lớp học: biến điện thoại của học sinh/giáo viên thành **Máy chiếu vật thể không dây** và màn hình Tivi/Máy chiếu thành **Bảng tương tác thông minh 60fps**.

---

## 1. Đẩy mã nguồn lên GitHub

Bạn có thể xuất trực tiếp từ thanh công cụ phía trên (**Export to GitHub** / **Download ZIP**) hoặc chạy các lệnh Git sau trên máy tính của bạn:

```bash
# 1. Giải nén thư mục dự án và mở Terminal tại thư mục đó
git init
git add .
git commit -m "Initial commit: EduCam & SmartBoard PWA"

# 2. Tạo một Repository mới trên https://github.com/new (ví dụ: educam-smartboard)
git branch -M main
git remote add origin https://github.com/<TEN_GITHUB_CUA_BAN>/educam-smartboard.git
git push -u origin main
```

---

## 2. Triển khai miễn phí lên Vercel (Tự động CI/CD từ GitHub)

Dự án đã được cấu hình sẵn file `vercel.json` để hỗ trợ định tuyến SPA cho cả màn hình Giáo viên (`/`) và màn hình Học sinh (`/upload?room=XXXXXX`).

1. Truy cập [https://vercel.com](https://vercel.com) và đăng nhập bằng tài khoản **GitHub** của bạn.
2. Nhấn **Add New...** → **Project** → Chọn kho lưu trữ `educam-smartboard` vừa đẩy lên và bấm **Import**.
3. Tại mục **Build and Output Settings**, Vercel sẽ tự động nhận diện **Framework Preset: Vite**:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. *(Tùy chọn)* Về cơ sở dữ liệu Firebase:
   - **Cách 1 (Chạy ngay lập tức, không cần cài đặt thêm):** Giữ nguyên file `firebase-applet-config.json` có sẵn trong mã nguồn và nhấn **Deploy** — ứng dụng trên Vercel sẽ hoạt động ngay với cơ sở dữ liệu Cloud Firestore đã được khởi tạo sẵn.
   - **Cách 2 (Dùng tài khoản Firebase riêng của bạn):** Nếu muốn chuyển sang dự án Firebase cá nhân tại [console.firebase.google.com](https://console.firebase.google.com), bạn chỉ cần mở mục **Environment Variables** trên Vercel và điền các biến `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APP_ID` (theo mẫu trong `.env.example`), đồng thời copy nội dung file `firestore.rules` và `storage.rules` vào mục **Rules** trên Firebase Console.
5. Nhấn **Deploy**. Sau khoảng 45 giây, Vercel sẽ cấp cho bạn tên miền miễn phí `https://<ten-du-an>.vercel.app`.

---

## 3. Quy trình phát triển tiếp theo (GitHub ↔ Vercel)

Khi đã kết nối GitHub với Vercel:
- Mỗi khi bạn chỉnh sửa giao diện hoặc tính năng trên máy tính (`npm run dev` để kiểm tra tại `http://localhost:3000`), bạn chỉ cần chạy:
  ```bash
  git add .
  git commit -m "Cap nhat tinh nang moi"
  git push
  ```
- Vercel sẽ tự động nhận diện bản cập nhật trên nhánh `main` của GitHub và build lại phiên bản mới nhất lên tên miền chính thức mà không cần thao tác thủ công.
