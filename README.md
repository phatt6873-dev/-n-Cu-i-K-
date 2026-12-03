# MARIO PIXEL — Gaming Web Portal

> **Tiểu Luận Môn Lập Trình Web**  
> **Sinh viên thực hiện:** Trần Thanh Phát  
> **MSSV:** 241A010063  
> **Lớp học phần:** 261INT440707  
> **Giảng viên hướng dẫn:** TS. Nguyễn Quang Tấn  
> **Trường:** Trường Đại học Văn Hiến (VHU)  
> **Website triển khai:** https://thanhphat241a010063.site/  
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
  - Đăng ký / Đăng nhập gọn nhẹ bằng Email & Mật khẩu qua **Firebase Authentication** đồng bộ đa thiết bị (tự động dự phòng bằng `localStorage` mã hóa SHA-256 + Salt với Web Crypto API khi không cấu hình Firebase).
  - Quên mật khẩu hỗ trợ gửi **link đặt lại mật khẩu qua Firebase Authentication** ở chế độ Cloud, và hỗ trợ gửi **mã OTP 6 số qua EmailJS** (`js/core/EmailConfig.js`) ở chế độ dự phòng cục bộ.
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
│   ├── author-phat.jpg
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

## 4. Tích hợp Dịch vụ Đám mây & Email
- **Firebase Authentication & Cloud Firestore (`js/core/FirebaseReviews.js`, `firestore.rules`):** Đã cấu hình sẵn dự án `mario-pixel-portal` để đồng bộ tài khoản, tiến độ màn chơi, 6 thành tựu (`/users/{uid}`) và đánh giá thời gian thực (`/reviews/{reviewId}`). Khi chưa cấu hình Firebase hoặc mất mạng, hệ thống tự động dự phòng bằng `localStorage`.
- **Trang Liên hệ & Trang Đánh giá (`js/core/EmailConfig.js`):** Tự động gửi email thông báo về `phatt6873@gmail.com` qua FormSubmit AJAX.
- **EmailJS OTP dự phòng (`js/core/EmailConfig.js`):** Đã tích hợp sẵn cấu hình EmailJS phục vụ gửi mã OTP 6 số khi vận hành ở chế độ xác thực cục bộ.
