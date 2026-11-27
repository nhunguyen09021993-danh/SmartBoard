/**
 * Nén ảnh và xoay ảnh phía trình duyệt (Client-side Compression)
 * - Chiều rộng tối đa: maxWidth (mặc định 1920px Full HD)
 * - Chất lượng JPEG: quality (mặc định 0.85, giữ nguyên dải màu sắc và độ nét chữ)
 * - Hỗ trợ xoay ảnh 0, 90, 180, 270 độ
 */
export async function compressAndRotateImage(
  fileOrDataUrl: File | string,
  rotationDegrees: number = 0,
  maxWidth: number = 1920,
  quality: number = 0.85
): Promise<{
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeKB: number;
}> {
  const img = await loadImageElement(fileOrDataUrl);

  const normalizedRot = ((rotationDegrees % 360) + 360) % 360;
  const isSideways = normalizedRot === 90 || normalizedRot === 270;

  const sourceWidth = isSideways ? img.naturalHeight : img.naturalWidth;
  const sourceHeight = isSideways ? img.naturalWidth : img.naturalHeight;

  let targetWidth = sourceWidth;
  let targetHeight = sourceHeight;

  if (targetWidth > maxWidth) {
    const ratio = maxWidth / targetWidth;
    targetWidth = Math.round(targetWidth * ratio);
    targetHeight = Math.round(targetHeight * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas 2D.');
  }

  // Nền trắng chuẩn phòng trường hợp ảnh PNG trong suốt
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  ctx.save();
  ctx.translate(targetWidth / 2, targetHeight / 2);
  ctx.rotate((normalizedRot * Math.PI) / 180);

  const drawWidth = isSideways ? targetHeight : targetWidth;
  const drawHeight = isSideways ? targetWidth : targetHeight;

  ctx.drawImage(img, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();

  let currentQuality = quality;
  let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);

  // Đảm bảo kích thước chuỗi DataURL luôn nằm dưới ngưỡng giới hạn 900KB của Firestore
  // nếu người dùng dùng chế độ dự phòng không cần Storage bucket
  while (dataUrl.length > 860000 && currentQuality > 0.5) {
    currentQuality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Không thể nén ảnh sang định dạng JPEG.'));
      },
      'image/jpeg',
      currentQuality
    );
  });

  return {
    blob,
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    sizeKB: Math.round(blob.size / 1024),
  };
}

function loadImageElement(fileOrDataUrl: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    if (typeof fileOrDataUrl === 'string') {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      img.src = fileOrDataUrl;
    } else {
      const objectUrl = URL.createObjectURL(fileOrDataUrl);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('File ảnh không hợp lệ hoặc bị lỗi.'));
      };
      img.src = objectUrl;
    }
  });
}

/**
 * Tạo ảnh mẫu bài làm học sinh (Hình học & Hóa học/Sinh học có màu sắc)
 * giúp giáo viên có thể trải nghiệm thử ngay tính năng bảng tương tác trên lớp.
 */
export function generateSampleStudentWorksheet(type: 'math' | 'science'): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 900;
  const ctx = canvas.getContext('2d')!;

  // Nền giấy vở học sinh hơi ngả màu ánh đèn lớp học để thấy rõ hiệu quả Magic Color
  ctx.fillStyle = '#F3F1EB';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Kẻ dòng vở học sinh
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  for (let y = 100; y < canvas.height; y += 42) {
    ctx.beginPath();
    ctx.moveTo(60, y);
    ctx.lineTo(canvas.width - 60, y);
    ctx.stroke();
  }

  // Lề đỏ dọc
  ctx.strokeStyle = '#FDA4AF';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(140, 0);
  ctx.lineTo(140, canvas.height);
  ctx.stroke();

  if (type === 'math') {
    // Tiêu đề bài làm
    ctx.fillStyle = '#1E3A8A';
    ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('NHÓM 1 — BÀI TẬP HÌNH HỌC & HÀM SỐ', 170, 88);

    // Bút nhớ dòng vàng (Highlighter)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.fillRect(168, 110, 560, 38);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Câu 1: Cho tam giác ABC vuông tại A, đường cao AH.', 175, 136);

    // Lời giải mực xanh
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Ta có: AB = 6 cm, AC = 8 cm', 175, 218);
    ctx.fillText('Áp dụng định lý Pythagore trong ΔABC vuông tại A:', 175, 260);
    ctx.font = 'bold 26px "IBM Plex Mono", monospace';
    ctx.fillText('BC² = AB² + AC² = 6² + 8² = 36 + 64 = 100', 200, 302);
    ctx.fillText('=> BC = 10 (cm)', 200, 344);

    // Chỗ cố tình làm sai để giáo viên khoanh đỏ sửa bài
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Hệ thức lượng tính đường cao AH:', 175, 428);
    ctx.font = 'bold 26px "IBM Plex Mono", monospace';
    ctx.fillText('AH = (AB + AC) / BC = (6 + 8) / 10 = 1.4 (cm)', 200, 470);

    // Vẽ hình minh họa tam giác bằng bút màu
    ctx.save();
    ctx.translate(760, 220);
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(60, 260); // B
    ctx.lineTo(380, 260); // C
    ctx.lineTo(175, 80); // A
    ctx.closePath();
    ctx.stroke();

    // Đường cao AH màu cam
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(175, 80);
    ctx.lineTo(175, 260);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('A', 165, 65);
    ctx.fillText('B', 35, 270);
    ctx.fillText('C', 395, 270);
    ctx.fillText('H', 168, 292);
    ctx.restore();
  } else {
    ctx.fillStyle = '#065F46';
    ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('NHÓM 2 — QUAN SÁT MẪU VẬT & SƠ ĐỒ TẾ BÀO', 170, 88);

    ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.fillRect(168, 110, 620, 38);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Thí nghiệm: Quá trình quang hợp và vận chuyển mạch gỗ - mạch rây', 175, 136);

    ctx.fillStyle = '#1D4ED8';
    ctx.font = '24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('1. Mạch gỗ (Xylem): Vận chuyển nước và muối khoáng từ rễ lên lá.', 175, 218);
    ctx.fillText('2. Mạch rây (Phloem): Vận chuyển chất hữu cơ từ lá xuống cơ quan dự trữ.', 175, 260);
    ctx.fillText('3. Phương trình tổng quát quang hợp:', 175, 344);
    ctx.font = 'bold 26px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#047857';
    ctx.fillText('6CO₂ + 6H₂O  --(Ánh sáng / Diệp lục)-->  C₆H₁₂O₆ + 6O₂↑', 200, 386);

    // Hình vẽ sơ đồ lá cây có màu sắc
    ctx.save();
    ctx.translate(420, 480);
    ctx.fillStyle = '#22C55E';
    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(200, 110, 180, 90, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gân lá
    ctx.strokeStyle = '#DCFCE7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, 110);
    ctx.lineTo(380, 110);
    ctx.stroke();
    ctx.restore();
  }

  return canvas.toDataURL('image/jpeg', 0.85);
}
