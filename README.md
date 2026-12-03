# MARIO PIXEL — Gaming Web Portal

> **Bài Tập Cuối Kỳ Môn Lập Trình Web**  
> **Sinh viên thực hiện:** Trần Thanh Phát  
> **MSSV:** 241A010063  
> **Trường:** Trường Đại học Văn Hiến  
> **Email:** phatt6873@gmail.com  
> **Điện thoại:** 0789431903

---

## 1. Giới thiệu Dự án
**MARIO PIXEL** là cổng web game 2D theo phong cách **Pixel Art × EndGam Gaming Template**, được xây dựng hoàn toàn bằng **HTML5, CSS3 và JavaScript ES6+ Modules** thuần (không sử dụng thư viện hay framework ngoài).

### Các chức năng chính
- **Trang chủ (`#home`):** Giao diện phong cách EndGam kết hợp phông chữ Pixel hỗ trợ đầy đủ tiếng Việt (`Pixelify Sans` & `Press Start 2P`), thanh điều hướng nổi kèm menu hover xổ xuống, Hero nghệ thuật Vương quốc Nấm hoàng hôn tím – hồng neon và ảnh động Mario pixel.
- **Trang Game (`#games`):** Danh sách 4 màn chơi (**World 1-1: Đồng cỏ Nấm**, **World 1-2: Hang ngầm Bí ẩn**, **World 1-3: Lâu đài Dung nham**, **Speedrun 1-1: Thử thách 90s**) với ảnh chụp trực tiếp từ bản đồ thật trong Game Engine, bộ lọc chế độ chơi, thông tin **Phân loại Trò chơi** chuẩn Super Mario và **Đội hình Nhân vật** (Mario, Luigi, Toad có sprite pixel riêng).
- **Màn hình Gameplay (`#play`):**
  - Lõi vật lý 60 FPS chuẩn Super Mario Bros. (NES): chạy đà nhảy cao, trượt phanh, ngồi xuống ở dạng Lớn, húc khối `?`/Gạch, Nấm lớn, Hoa lửa, Sao bất tử, Goomba, Rùa Koopa, tuột cột cờ & lâu đài cuối màn.
  - **Menu Game đầy đủ chức năng (`☰ Menu Game` / phím `P` hoặc `Esc`):** Tiếp tục, Chơi lại, Toàn màn hình, Phím tắt, Chọn màn nhanh, Đổi nhân vật trực tiếp (Mario / Luigi / Toad), và chỉnh âm lượng Nhạc nền (BGM) / Hiệu ứng (SFX).
  - Âm thanh tổng hợp 8-bit bằng **Web Audio API** và bộ điều khiển cảm ứng cho thiết bị di động.
- **Trang Thành tựu (`#achievements`):** Theo dõi vòng tròn tiến độ hoàn thành, thanh mở khóa 3 Thế giới và hệ thống 6 huy hiệu thành tựu tự động mở khóa.
- **Trang Đánh giá (`#reviews`):** Cho phép người chơi đã đăng nhập chấm 1–5 sao, viết nhận xét và tự quản lý đánh giá của mình.
- **Tài khoản & Hồ sơ (`#profile`):**
  - Đăng ký / Đăng nhập gọn nhẹ bằng Email & Mật khẩu (mã hóa SHA-256 + Salt bằng Web Crypto API).
  - Quên mật khẩu hỗ trợ gửi mã OTP 6 số về email người dùng (tích hợp EmailJS trong `js/core/EmailConfig.js`, có chế độ hộp thư demo khi chạy offline).
  - Thống kê Trò chơi, tùy chỉnh Avatar, Nhân vật, Đổi mật khẩu và sao lưu/khôi phục JSON.
- **Trang Liên hệ (`#contact`):** Thông tin sinh viên thực hiện và biểu mẫu liên hệ gửi trực tiếp về Gmail `phatt6873@gmail.com` qua FormSubmit AJAX.

---

## 2. Cấu trúc Thư mục
```text
mario-web-portal/
├── index.html
├── firestore.rules
├── README.md
├── assets/
│   ├── mario-sway.gif
│   ├── hero-mario-bg1.jpg
│   ├── promo-mario-bg.jpg
│   ├── featured-mario-bg.jpg
│   └── icons/
├── css/
│   ├── variables.css
│   ├── layout.css
│   ├── components.css
│   └── game.css
└── js/
    ├── main.js
    ├── core/
    │   ├── AudioManager.js
    │   ├── Auth.js
    │   ├── EmailConfig.js
    │   ├── EventBus.js
    │   ├── FirebaseReviews.js
    │   └── Storage.js
    ├── game/
    │   ├── Engine.js
    │   ├── Entities.js
    │   ├── Levels.js
    │   └── Particles.js
    └── ui/
        └── UIManager.js
```

---

## 3. Hướng dẫn Chạy Dự án
Vì dự án sử dụng JavaScript **ES6 Modules** (`type="module"`), hãy mở thư mục `mario-web-portal` qua một máy chủ tĩnh cục bộ (không mở trực tiếp bằng `file://`):

- **Cách 1 (Khuyên dùng — VS Code):** Mở thư mục `mario-web-portal` trong VS Code → nhấp chuột phải vào `index.html` → chọn **Open with Live Server**.
- **Cách 2 (Node.js):** Chạy `npx serve .` trong thư mục `mario-web-portal` rồi mở đường dẫn hiển thị trên trình duyệt.

## 4. Kích hoạt Gửi Email Thật & Đồng bộ Đánh giá Cloud (Firebase Firestore)
- **Trang Liên hệ & Trang Đánh giá:** Cả 2 mục đều tự động gửi email thật về `phatt6873@gmail.com` qua FormSubmit AJAX. Lần đầu có người gửi tin nhắn hoặc đánh giá, mở hộp thư `phatt6873@gmail.com` và bấm **Activate Form** (chỉ 1 lần duy nhất).
- **Mã OTP Quên mật khẩu:** Đã tích hợp EmailJS trong `js/core/EmailConfig.js` để gửi mã xác nhận 6 số về đúng email của từng người dùng.
- **Đồng bộ Đánh giá chung mọi người chơi (Firebase Firestore miễn phí):** Mở `js/core/FirebaseReviews.js` và dán thông tin `FIREBASE_CONFIG` từ Firebase Console, đồng thời dán nội dung file `firestore.rules` vào mục **Firestore Database → Rules** để bảo vệ dữ liệu. Khi chưa cấu hình Firebase, trang `#reviews` tự động chạy an toàn ở chế độ cục bộ (`localStorage`).
