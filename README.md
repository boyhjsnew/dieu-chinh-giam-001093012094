# M-invoice — Điều chỉnh hóa đơn từ hệ thống khác

Project **Next.js độc lập**, không phụ thuộc source hoặc cấu hình của user-tra-cuu.

## Mở và chạy trên Cursor

1. Giải nén `minvoice-external-adjustment.zip` vào thư mục riêng, ví dụ `Documents/React/minvoice-external-adjustment`.
2. Cursor → **File → Open Folder** → chọn đúng thư mục có `package.json`.
3. Mở Terminal trong Cursor và chạy:

```sh
npm ci
npm run dev
```

4. Mở **http://localhost:3002**.

Yêu cầu Node.js từ 20.9 trở lên, khuyến nghị Node.js LTS. Cần mạng khi cài dependencies và đăng nhập/gọi API thật. Nếu chạy ở bản source đã cài sẵn dependencies trong `/tmp/minvoice-external-adjustment`, chỉ cần `npm run dev`. Chuyển source vào thư mục lâu dài để tránh bị dọn dữ liệu tạm.

## Sử dụng

- Đăng nhập bằng MST (giữ dấu gạch ngang chi nhánh), tài khoản, mật khẩu và mã đơn vị (mặc định `VP`).
- Cả đăng nhập và điều chỉnh đều dùng **`https://{MST}.minvoice.app`**.
- Tải file mẫu. Nhập dữ liệu thật vào sheet **Điều chỉnh**, giữ nguyên tên sheet và tên các cột. Sheet **Ví dụ (không gửi)** chỉ để tham khảo.
- Một dòng là một mặt hàng. Cột K **Số đơn hàng (*)** được gửi vào `so_benh_an`. Các dòng cùng số đơn hàng được ghép thành một hóa đơn, kể cả khi không liền nhau. Thông tin đầu phiếu phải giống nhau trên các dòng này.
- Không yêu cầu ID hóa đơn gốc. Điền ngày, mẫu số, ký hiệu và số hóa đơn gốc.
- MST, số hóa đơn gốc, mẫu số, tài khoản ngân hàng, mã hàng và số đơn hàng phải là **Text** để giữ số 0 đầu. Nếu Excel đã lưu thành số, đổi định dạng và nhập lại nội dung; chỉ đổi định dạng không khôi phục được số 0 đã mất.
- Chọn hoặc kéo thả file Excel để tự động kiểm tra dữ liệu. Lỗi hiển thị theo dòng Excel, số đơn hàng, trường và nội dung. Có thể tải danh sách lỗi CSV.
- Khi dữ liệu hợp lệ, xem trước nội dung, tích xác nhận, nhấn **Gửi**.
- Theo dõi kết quả từng hóa đơn và tải Excel kết quả. API từ chối sẽ hiển thị mã và thông báo API.

## Quy tắc xử lý

- JSON có `isOtherSystem: true`, `details: [{ data: [...] }]` và các trường `relatedInvoice…` như mẫu đã cung cấp.
- Tổng chiết khấu, tiền trước thuế, tiền thuế và tổng tiền đầu phiếu cộng từ các dòng hàng. Tiền tệ VND, tỷ giá 1.
- Thuế suất: `0`, `5`, `8`, `10`, `-1` (KCT), `-2` (KKKNT), `-3` (khác). Dung sai kiểm tra tiền là 1 đồng mỗi dòng; số âm dùng cho điều chỉnh giảm.
- MST người mua 10/13 số có kiểm tra số kiểm tra; số định danh 12 số chỉ kiểm tra định dạng. Email tùy chọn, hỗ trợ mọi tên miền, chỉ kiểm tra định dạng một địa chỉ; không xác minh được hộp thư có tồn tại.
- Hệ thống tự gửi `relatedInvoiceProperty = 2` (điều chỉnh). Loại hóa đơn `relatedInvoiceType` cố định là 1 (hóa đơn điện tử NĐ123, NĐ70).
- Giới hạn 10 MB / 10.000 dòng / 1.000 hóa đơn mỗi file; dung lượng XLSX sau giải nén tối đa 100 MB.
- Không tự ký hoặc gọi API phát hành riêng. Kết quả “thành công” là thành công theo API DieuChinh.

## Kết quả và chống gửi lặp

- Gửi tuần tự từng hóa đơn, hiển thị tiến độ. Giữ tab mở khi chạy.
- Khi tạm dừng, yêu cầu đang gửi được chờ hoàn tất; các hóa đơn còn lại chưa được gửi.
- Đăng nhập lại hoặc tải lại trang khôi phục lượt xử lý gần nhất của cùng tài khoản và đơn vị. Không có worker chạy nền khi tab đóng.
- Payload giống hệt đã thành công sẽ không gửi lại. Các kết quả timeout, lỗi 5xx, mất kết nối hoặc phản hồi không rõ được ghi **Cần đối chiếu**, không tự retry.
- Nếu API đã từ chối rõ, có thể upload file đã sửa, kiểm tra và xác nhận một lượt mới. Khi phiên hết hạn, tải kết quả rồi đăng xuất/đăng nhập để tiếp tục các hóa đơn chưa gửi.
- Chống lặp dựa trên nội dung payload và dữ liệu đã lưu. Đây không phải khóa idempotency của API upstream: sửa nội dung hoặc mất dữ liệu lưu có thể tạo yêu cầu mới. Hóa đơn chưa rõ kết quả phải đối chiếu trên phần mềm hóa đơn trước khi xử lý tiếp.

## Production

```sh
npm run build
npm start
```

- Không cần đặt `SESSION_SECRET`. Mỗi lần build tạo khóa ngẫu nhiên riêng trong mã máy chủ. Giữ kín thư mục `.next/server`. Người dùng cần đăng nhập lại sau khi triển khai bản mới. Nếu cần giữ phiên, có thể cấu hình `SESSION_SECRET` ngẫu nhiên ít nhất 32 ký tự. Dev tự tạo khóa trong `.data`.
- Trên Vercel, mặc định lưu tạm trong `/tmp/minvoice-adjustment`. Các phiên bản máy chủ có thể không thấy dữ liệu của nhau. Không đảm bảo khôi phục hoặc chống gửi trùng giữa các lần gọi. Tải kết quả ngay và đối chiếu trước khi gửi lại.
- Token nằm trong cookie mã hóa HttpOnly / SameSite Strict, cookie Secure ở production. Không lưu mật khẩu.
- Deploy một Node.js server có HTTPS và volume lưu bền vững cho `DATA_DIR`. `.data` chứa dữ liệu hóa đơn khách hàng, job và dấu gửi; cần giữ quyền truy cập hạn chế, sao lưu phù hợp. Không commit hoặc đưa thư mục này vào ZIP source.
- Không dùng ổ đĩa tạm của serverless cho production; muốn scale nhiều máy cần thay filesystem ledger/lock bằng DB và cơ chế khóa dùng chung.
- Nếu có reverse proxy, chuyển tiếp đúng Host/protocol để kiểm tra Origin hoạt động chính xác. Cấu hình giới hạn request body ở proxy phù hợp 10 MB.
- Route gửi chỉ chấp nhận job đã kiểm tra, phiên hợp lệ và xác nhận; token không đưa về JavaScript của trang. Không dùng token cố định trong project cũ.
- Login nhận token từ `token`, `access_token`, `data.token`, `data.access_token` hoặc `Token`. Nếu API thực tế dùng cấu trúc khác, cập nhật `lib/upstream.mjs` theo phản hồi thực tế.

## Kiểm thử

```sh
npm test
npm run build
npm run format:check
```

Test bao phủ đọc file mẫu, validation, tổng tiền, gom nhóm, trường định danh, loại bỏ dữ liệu ví dụ, cookie/phiên, máy chủ `.app`, phân loại phản hồi, chống trùng, đồng thời, khôi phục lượt gửi và thao tác giao diện. Toàn bộ kiểm thử API dùng phản hồi giả lập, không tạo hóa đơn thật.

Chưa xác nhận tích hợp live bằng tài khoản khách hàng; cần UAT đăng nhập và đối chiếu phản hồi API trên môi trường được phép trước khi giao khách sử dụng thật. Môi trường xây dựng hiện chặn mở cổng TCP local, nên đã kiểm thử component bằng JSDOM thay cho kiểm tra trình duyệt live.
