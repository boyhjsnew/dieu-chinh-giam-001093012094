# Tool điều chỉnh hóa đơn ngoài hệ thống — 2026-12-28

Next.js độc lập trong customer-adjustment-tool; tham chiếu nghiệp vụ project React hiện tại, không sửa project gốc. Khách đăng nhập MST/tài khoản/mật khẩu/đơn vị (VP), chỉ dùng minvoice.app theo xác nhận của người dùng. Giữ dấu gạch ngang MST. Login JSON theo curl đã cung cấp. Cookie phiên mã hóa HttpOnly, token chỉ phía server, không lưu mật khẩu. Không dùng token cố định trong project cũ.

Excel một dòng/mặt hàng; mã nhóm xác định hóa đơn điều chỉnh. Lặp thông tin đầu phiếu trên các dòng, chặn thông tin đầu phiếu mâu thuẫn. Bắt buộc các thông tin hóa đơn gốc; isOtherSystem=true, details=[{data:lines}]. Giữ relatedInvoiceProperty=1, relatedInvoiceType=1 theo JSON mẫu; để trong file cho phép cấu hình rõ. Không cần ID gốc. Kiểm tra định dạng MST người mua (10/13 số có checksum; 12 số định danh không kiểm tra checksum), email tùy chọn, ngày Excel/ISO/dd-MM-yyyy, số âm phục vụ giảm, tổng tiền đầu phiếu lấy tổng dòng. Chặn công thức và file quá giới hạn. Chỉ gửi khi toàn bộ file hợp lệ.

Giao diện tiếng Việt xanh dương: Đăng nhập → Upload/tải mẫu → Xem trước/lỗi từng dòng → Nút xác nhận tạo hóa đơn → Tiến độ/kết quả. Báo lỗi API theo hóa đơn và các dòng nguồn; xuất kết quả Excel. File mẫu có sheet hướng dẫn và dữ liệu ví dụ đánh dấu phải thay.

Gọi DieuChinh tuần tự qua server cùng domain đăng nhập. Lưu job/kết quả riêng theo tenant/tài khoản trên đĩa; khóa gửi và dấu vân tay payload tránh gửi lặp. Lưu trạng thái đang gửi trước gọi API. Timeout, HTTP 5xx, mất kết nối, phản hồi không JSON/code không xác định: UNKNOWN, không tự retry. Chỉ lỗi bị từ chối rõ mới có thể tạo lượt thử mới. Bản local cần giữ tab trong lúc chạy, có thể tiếp tục các hóa đơn chưa gửi khi mở lại; không có worker nền. Một server Node + volume bền vững khi triển khai. Không gọi API tạo hóa đơn thật trong kiểm thử.

Chọn Next.js full-stack thay vì gọi trực tiếp từ browser để giữ token khỏi JavaScript và tránh CORS. Không thay thế ứng dụng React hiện tại. Không ký/phát hành hàng loạt ngoài API DieuChinh.
