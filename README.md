# Bàn dựng video

App dựng video ngắn 20–60 giây ngay trên điện thoại và máy tính: chọn video, chọn mẫu, sửa chữ, lồng tiếng AI tiếng Việt (cả bằng chính giọng anh), nhạc nền tự sáng tác, xuất MP4.

Mở app: https://bevuvu.github.io/ban-dung-video/

## Có gì mới (12/2026)
- **Mẫu “Ăn gì quay đó” – bỏ clip vào là ra**: chọn các clip nấu ăn quay trong ngày → chọn mẫu → gõ tên món. App tự xếp clip theo giờ quay, bỏ đoạn đứng yên, tăng tốc vừa phải, mở bằng món đã xong kèm tên món, chuyển cảnh mượt, kết “Ăn thôi! 😋”, rất ít chữ, không lồng tiếng.
- **Nhạc nền bằng đàn thật, 6 kiểu mới**: Vui nhộn bắt tai (violin/cello gảy, glockenspiel, ukulele, huýt sáo), Marimba nhiệt đới, Rón rén tinh nghịch, Jazz quán ăn, Lofi piano thư giãn, Nhẹ nhàng trong trẻo (piano, đàn hạc). Câu nhạc chủ đề viết sẵn, lặp lại dễ nhớ; kết tròn về hợp âm chủ đúng lúc video hết. Mẫu có thể gắn nhiều kiểu nhạc: mỗi video tự chọn một kiểu, bấm “Đổi bài khác” là sang kiểu khác.
- **Cắt ghép mượt hơn**: tốc độ tua nhanh tự chọn sao cho mỗi khung xuất ứng đúng số nguyên khung gốc (video 60 hình/giây: 1,5x, 2x…), lấy đúng khung gần nhất nên không còn giật cục; điểm vào cảnh dời tới lúc tay ngừng; mẫu nấu ăn chỉ dùng chuyển cảnh hòa tan êm; cảnh cuối thong thả 1x, không trùng hình với cảnh mở đầu.
- **Nhạc tự nhỏ lại chỗ có tiếng nấu** (xèo xèo, dao thớt, đổ sốt…) và **tự cân tiếng gốc** các clip to đều, không chói — bật/tắt ở mục Âm thanh.
- **Chuyển cảnh mượt bằng card đồ họa**: 11 kiểu (hòa tan, hòa mờ, lia máy có nhòe chuyển động, trượt, phóng vào, phóng xuyên, quét, mở tròn, lóe sáng phim, nhiễu số…). Cảnh sau chạy liên tục trong lúc chuyển, không còn đứng hình; tiếng hai cảnh đan chéo nhau.
- **Tự chọn chuyển cảnh theo nội dung**: máy quay lia hướng nào thì chuyển cảnh lia theo hướng đó; hai cảnh khác hẳn nhau thì hòa mờ; cảnh sáng bừng thì lóe sáng phim.
- **Nhạc nền tự sáng tác** (6 kiểu: lofi, piano tâm trạng, bán hàng sôi động, công nghệ, vui tươi mộc mạc, điện ảnh): viết đúng độ dài video, phách rơi vào chỗ chuyển cảnh, hợp âm cuối ngân đúng lúc video hết. Không dùng nhạc của ai nên không lo bản quyền.
- **Tiếng chuyển cảnh tự động** (vút, lao vào, lấp lánh, nhiễu số…) đặt trúng giữa mỗi lần chuyển.
- **Xuất từng khung hình** (WebCodecs): không giật, không rớt khung, âm thanh chuẩn −14 LUFS, đỉnh −1 dBFS. Máy cũ tự chuyển về cách ghi trực tiếp.
- **Phòng thu giọng của anh**: thu câu mẫu ngay trong app, tự kiểm tra rè/nhỏ/ồn, xuất bộ dữ liệu để huấn luyện giọng riêng.

## Lồng tiếng bằng giọng của anh
Trong ô **Lồng tiếng AI** bấm **🎙 Phòng thu giọng của anh**, thu các câu mẫu (càng nhiều càng giống), rồi chọn một trong 3 cách:

| Cách | Cần gì | Ưu điểm | Lưu ý |
|---|---|---|---|
| 1. Huấn luyện giọng riêng (Piper) | 10–40 phút thu giọng, chạy sổ [HuanLuyenGiong.ipynb](https://colab.research.google.com/github/Bevuvu/ban-dung-video/blob/main/huan-luyen-giong/HuanLuyenGiong.ipynb) trên Google Colab (GPU miễn phí) | Miễn phí, đọc không giới hạn, chạy ngay trong app kể cả không có mạng, trên cả iPhone | Giống giọng ở mức khá; mất 2–4 giờ máy chạy một lần |
| 2. ElevenLabs | 1–2 phút thu giọng + khóa API (gói Starter 5 USD/tháng có quyền thương mại) | Giống giọng nhất, có cảm xúc | Cần mạng, tính phí theo số chữ |
| 3. VieNeu-TTS trên máy tính | Cài VieNeu-TTS (miễn phí) trên máy Windows, 1 câu mẫu 3–8 giây | Miễn phí, nhân bản tức thì, tiếng Việt rất tự nhiên | Chỉ chạy khi máy tính bật máy chủ VieNeu |

## Cài lên iPhone
1. Mở link trên bằng **Safari**.
2. Bấm nút **Chia sẻ** (ô vuông có mũi tên) → **Thêm vào MH chính** → **Thêm**.
3. Mở app từ biểu tượng "Bàn dựng" trên màn hình chính.

## Cài lên máy tính Windows
1. Mở link trên bằng **Microsoft Edge** (hoặc Chrome).
2. Bấm biểu tượng **Cài đặt ứng dụng** ở thanh địa chỉ (hoặc menu ··· → Ứng dụng → Cài đặt trang này dưới dạng ứng dụng).

## Thành phần bên thứ ba
- Giọng đọc: Piper (rhasspy/piper-voices, giọng vi_VN vais1000, CC BY 4.0), chạy bằng ONNX Runtime Web (MIT) và piper-phonemize/espeak-ng (GPL-3.0).
- Xuất video: [Mediabunny](https://mediabunny.dev) (MPL-2.0), `lib/mediabunny.min.js`; bộ mã hóa AAC dự phòng `@mediabunny/aac-encoder` (MPL-2.0, dùng FFmpeg LGPL — xem `lib/licenses-aac-encoder/`).
- Chuyển cảnh, nhạc nền, hiệu ứng âm thanh: tự viết trong `chuyencanh.js`, `nhac.js` — dùng tự do trong video.
- Tiếng đàn thật trong `nhac/mau/` (piano, đàn hạc, glockenspiel, marimba, xylophone, violin/cello gảy, shaker, claves): trích từ [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) của Versilian Studios, giấy phép **CC0 1.0** (dùng tự do kể cả thương mại, không cần ghi công). Đã cắt ngắn, lọc ù và nén MP3.
- Nhạc nhẹ có sẵn: tự tạo, dùng tự do trong video.
