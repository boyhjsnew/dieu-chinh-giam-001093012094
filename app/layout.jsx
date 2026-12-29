import "./globals.css";
export const metadata = {
  title: "M-invoice | Điều chỉnh hóa đơn hàng loạt",
  description:
    "Nhập Excel, kiểm tra dữ liệu và tạo hóa đơn điều chỉnh từ hệ thống khác.",
};
export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
