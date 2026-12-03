/**
 * @file EmailConfig.js
 * @description Gửi email THẬT từ Frontend:
 * - Form Liên hệ: gửi trực tiếp về phatt6873@gmail.com qua FormSubmit AJAX (miễn phí, không cần cấu hình key).
 * - Mã OTP Quên mật khẩu: gửi qua EmailJS REST API khi đã điền 3 mã cấu hình (có chế độ demo dự phòng).
 */

export const OWNER_EMAIL = 'phatt6873@gmail.com';

export const EMAILJS_CONFIG = {
  publicKey: '2LEWusVCvQQ5WyWVo',
  serviceId: 'service_12fl9gi',
  templateId: 'template_u974dz9'
};

export function isEmailJSConfigured() {
  return Boolean(
    EMAILJS_CONFIG.publicKey.trim() &&
    EMAILJS_CONFIG.serviceId.trim() &&
    EMAILJS_CONFIG.templateId.trim()
  );
}

/**
 * Gửi tin nhắn từ trang Liên hệ về thẳng Gmail thật của Trần Thanh Phát (phatt6873@gmail.com)
 * bằng FormSubmit AJAX API (miễn phí, không cần backend).
 * Lưu ý: Lần gửi đầu tiên, FormSubmit gửi 1 email kích hoạt tới phatt6873@gmail.com — bấm "Activate Form" 1 lần duy nhất.
 * @param {{ name: string, email: string, subject: string, message: string }} payload
 */
export async function sendContactEmail({ name, email, subject, message }) {
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(OWNER_EMAIL)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        name,
        email,
        _replyto: email,
        _subject: `[MARIO PIXEL] ${subject}`,
        message,
        _captcha: 'false',
        _template: 'table'
      })
    });

    const data = await res.json().catch(() => ({}));
    const msgStr = typeof data.message === 'string' ? data.message : '';
    const needsActivation = msgStr.toLowerCase().includes('activat');

    if (needsActivation) {
      return {
        ok: true,
        needsActivation: true
      };
    }

    if (!res.ok || data.success === 'false' || data.success === false) {
      return {
        ok: false,
        error: msgStr || 'Không gửi được email lúc này. Vui lòng thử lại sau ít phút.'
      };
    }

    return {
      ok: true,
      needsActivation: false
    };
  } catch {
    return {
      ok: false,
      error: 'Không kết nối được máy chủ gửi mail. Vui lòng kiểm tra kết nối mạng và thử lại.'
    };
  }
}

/**
 * Tự động gửi thông báo Đánh giá mới của người chơi về thẳng Gmail thật (phatt6873@gmail.com)
 * qua FormSubmit AJAX API (dùng chung kích hoạt 1 lần với trang Liên hệ).
 * @param {{ playerName: string, username: string, userEmail?: string, rating: number, comment: string, date: string }} payload
 */
export async function sendReviewEmail({ playerName, username, userEmail = '', rating, comment, date }) {
  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  try {
    const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(OWNER_EMAIL)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        'Người đánh giá': `${playerName} (@${username})`,
        'Email người chơi': userEmail || 'Không cung cấp',
        'Số sao': `${stars} (${rating}/5)`,
        'Nội dung đánh giá': comment,
        'Ngày gửi': date,
        _replyto: userEmail || OWNER_EMAIL,
        _subject: `[MARIO PIXEL] Đánh giá mới ${rating}/5 sao từ ${playerName}`,
        _captcha: 'false',
        _template: 'table'
      })
    });

    const data = await res.json().catch(() => ({}));
    const msgStr = typeof data.message === 'string' ? data.message : '';
    const needsActivation = msgStr.toLowerCase().includes('activat');

    if (needsActivation) {
      return { ok: true, needsActivation: true };
    }
    if (!res.ok || data.success === 'false' || data.success === false) {
      return { ok: false, error: msgStr || 'Không gửi được email đánh giá.' };
    }
    return {
      ok: true,
      needsActivation: false
    };
  } catch {
    return { ok: false, error: 'Lỗi mạng khi gửi email đánh giá.' };
  }
}

/**
 * Gửi mã OTP 6 số về email người dùng qua EmailJS REST API (có chế độ demo khi chưa điền key).
 * @param {{ toEmail: string, toName: string, otpCode: string }} payload
 */
export async function sendOtpEmail({ toEmail, toName, otpCode }) {
  if (!isEmailJSConfigured()) {
    return { ok: true, sentReal: false, demoCode: otpCode };
  }

  const expiresTime = new Date(Date.now() + 5 * 60 * 1000).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit'
  });

  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: EMAILJS_CONFIG.serviceId.trim(),
        template_id: EMAILJS_CONFIG.templateId.trim(),
        user_id: EMAILJS_CONFIG.publicKey.trim(),
        template_params: {
          to_email: toEmail,
          to_name: toName,
          otp_code: otpCode,
          email: toEmail,
          name: toName,
          passcode: otpCode,
          time: expiresTime
        }
      })
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        sentReal: false,
        error: `Không gửi được email qua EmailJS (${res.status}). ${text || 'Kiểm tra lại EmailConfig.js.'}`
      };
    }

    return { ok: true, sentReal: true };
  } catch {
    return {
      ok: false,
      sentReal: false,
      error: 'Không kết nối được dịch vụ gửi mail. Kiểm tra kết nối mạng rồi thử lại.'
    };
  }
}
